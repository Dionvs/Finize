import { csvFileDigest } from './import-identity.mjs';
import { cloneState as clone } from '../core/state.js';

export const CLOUD_STORAGE_VERSION=2;
export const CLOUD_READ_CONCURRENCY=4;
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);

export function hashText(value){
  let hash=2166136261;
  for(const char of String(value||'')){hash^=char.charCodeAt(0);hash=Math.imul(hash,16777619);}
  return (hash>>>0).toString(16).padStart(8,'0');
}

export function chunkRows(rows,maxBytes=700000){
  const chunks=[];let current=[];let bytes=2;
  (rows||[]).forEach(row=>{
    const size=new TextEncoder().encode(JSON.stringify(row)).length+1;
    if(current.length&&(bytes+size>maxBytes||current.length>=200)){chunks.push(current);current=[];bytes=2;}
    current.push(row);bytes+=size;
  });
  if(current.length)chunks.push(current);
  return chunks;
}

export function canonicalValue(value){
  if(Array.isArray(value))return value.map(canonicalValue);
  if(plain(value))return Object.keys(value).sort().reduce((result,key)=>{result[key]=canonicalValue(value[key]);return result;},{});
  return value;
}

export function rowsChecksum(rows){
  return hashText(JSON.stringify(canonicalValue(rows||[])));
}

export function buildCloudImportEnvelope(record){
  if(!plain(record)||!record.id)throw new Error('Importrecord mist een ID.');
  const rows=Array.isArray(record.rows)?record.rows:[];
  const chunks=chunkRows(rows);
  const header=clone(record);
  delete header.rows;
  delete header.rawText;delete header.originalCsv;delete header.confirmedBatch;
  header.storageVersion=CLOUD_STORAGE_VERSION;
  header.rowCount=rows.length;
  header.chunkCount=chunks.length;
  header.rowsChecksum=rowsChecksum(rows);header.rowsSha256=csvFileDigest(JSON.stringify(canonicalValue(rows)));
  header.syncedAt=new Date().toISOString();
  header.generation=record.operationId||'';
  const sourceText=typeof record.originalCsv==='string'?record.originalCsv:'';const sourceChunks=[];let sourcePart='';for(const char of sourceText){if(sourcePart.length>=100000){sourceChunks.push(sourcePart);sourcePart='';}sourcePart+=char;}if(sourcePart)sourceChunks.push(sourcePart);header.sourceChunkCount=sourceChunks.length;
  return {header,chunks:chunks.map((chunk,index)=>({index,generation:header.generation,rows:clone(chunk)})),sourceChunks};
}

export function cloudImportError(code,message){
  const error=new Error(message);error.code=code;return error;
}


export function assembleCloudImport(header,chunks,expectedId=''){
  if(!plain(header)||!header.id)throw cloudImportError('cloud-invalid','De cloudkopie heeft geen geldig import-ID.');
  if(expectedId&&String(header.id)!==String(expectedId))throw cloudImportError('cloud-invalid','De cloudkopie hoort bij een andere import.');
  const chunkCount=Number(header.chunkCount);
  const rowCount=Number(header.rowCount);
  if(!Number.isInteger(chunkCount)||chunkCount<0||!Number.isInteger(rowCount)||rowCount<0){
    throw cloudImportError('cloud-invalid','De cloudkopie bevat ongeldige aantallen.');
  }
  if(!Array.isArray(chunks)||chunks.length!==chunkCount){
    throw cloudImportError('cloud-incomplete','Niet alle importdelen zijn in de cloud beschikbaar.');
  }
  const byIndex=new Map();
  chunks.forEach(chunk=>{
    if(header.generation&&chunk.generation!==header.generation)throw cloudImportError('cloud-incomplete','Importdelen horen bij verschillende versies.');
    if(!plain(chunk)||!Number.isInteger(Number(chunk.index))||!Array.isArray(chunk.rows)){
      throw cloudImportError('cloud-invalid','Een importdeel in de cloud is beschadigd.');
    }
    const index=Number(chunk.index);
    if(index<0||index>=chunkCount||byIndex.has(index)){
      throw cloudImportError('cloud-incomplete','De importdelen zijn dubbel of niet aaneengesloten.');
    }
    byIndex.set(index,chunk.rows);
  });
  const rows=[];
  for(let index=0;index<chunkCount;index++){
    if(!byIndex.has(index))throw cloudImportError('cloud-incomplete','Een importdeel ontbreekt in de cloud.');
    rows.push(...clone(byIndex.get(index)));
  }
  if(rows.length!==rowCount)throw cloudImportError('cloud-incomplete','Het aantal bankregels in de cloudkopie klopt niet.');
  if(Number(header.storageVersion)>=CLOUD_STORAGE_VERSION&&!header.rowsChecksum){
    throw cloudImportError('cloud-invalid','De cloudkopie mist de vereiste controlecode.');
  }
  if(header.rowsChecksum&&rowsChecksum(rows)!==String(header.rowsChecksum)){
    throw cloudImportError('cloud-checksum','De controlecode van de cloudkopie klopt niet.');
  }
  if(header.rowsSha256&&header.rowsSha256!==csvFileDigest(JSON.stringify(canonicalValue(rows))))throw cloudImportError('cloud-checksum','Importinhoud wijkt af van de SHA-256-controlecode.');
  const record=clone(header);
  delete record.rawText;delete record.rowCount;delete record.chunkCount;delete record.rowsChecksum;
  record.rows=rows;
  return record;
}


export async function readImportChunks(header,id,readChunk){
  const count=Number(header?.chunkCount);
  const sourceCount=Number(header?.sourceChunkCount ?? 0);
  if(!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(sourceCount)||sourceCount<0)
    throw cloudImportError('cloud-invalid','De cloudkopie bevat geen geldige importindeling.');
  const chunkIds=Array.from({length:count},(_,index)=>(header.generation?header.generation+'-':'')+String(index).padStart(4,'0'));
  const sourceIds=Array.from({length:sourceCount},(_,index)=>header.generation+'-source-'+index);
  const chunks=await mapWithConcurrency(chunkIds,CLOUD_READ_CONCURRENCY,async key=>{
    const chunk=await readChunk(key);
    if(!chunk)throw cloudImportError('cloud-incomplete','Een importdeel ontbreekt in de cloud.');
    return chunk;
  });
  const source=await mapWithConcurrency(sourceIds,CLOUD_READ_CONCURRENCY,async (key,index)=>{
    const chunk=await readChunk(key);
    if(!chunk)throw cloudImportError('cloud-incomplete','Een deel van de oorspronkelijke CSV ontbreekt in de cloud.');
    if(chunk.generation!==header.generation || chunk.index!==index || typeof chunk.text!=='string')
      throw cloudImportError('cloud-invalid','De oorspronkelijke CSV bevat een beschadigd deel.');
    return chunk.text;
  });
  const record=assembleCloudImport(header,chunks,id);
  if(sourceCount){
    record.originalCsv=source.join('');
    if(header.fileDigest&&csvFileDigest(record.originalCsv)!==header.fileDigest)
      throw cloudImportError('cloud-checksum','Originele CSV-controlecode wijkt af.');
  }
  return record;
}

export async function mapWithConcurrency(values,limit,mapper){
  const result=new Array(values.length);let cursor=0;
  async function worker(){
    while(cursor<values.length){
      const index=cursor++;
      result[index]=await mapper(values[index],index);
    }
  }
  await Promise.all(Array.from({length:Math.min(Math.max(1,limit),values.length||1)},worker));
  return result;
}
