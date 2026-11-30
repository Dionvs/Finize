import {statSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {Firestore} from 'firebase-admin/firestore';
import {productionProject,rehearseHouseholdBooks,restoreStagedHousehold,switchHouseholdRecovery} from './rehearse-household-books.mjs';

const [mode,indexName,assignmentName]=process.argv.slice(2);
if(!['check','prepare','activate','cancel','readonly','resume'].includes(mode)||!indexName||!assignmentName||process.env.FIRESTORE_EMULATOR_HOST){
  throw Error('Gebruik check, prepare, activate, cancel, readonly of resume met het verzegelde back-upregister en de toewijzingen.');
}
const files=[resolve(indexName),resolve(assignmentName)];
const privateRoot=resolve(process.env.LOCALAPPDATA||'.','Finize-Migration-Backups');
if(!files.every(file=>file.toLowerCase().startsWith(privateRoot.toLowerCase()+'\\')&&file.endsWith('.dpapi')))throw Error('Gebruik uitsluitend de afgeschermde migratiemap.');
const readProtected=(name,gzip)=>JSON.parse(execFileSync('pwsh.exe',['-NoProfile','-NonInteractive','-Command',`
$ErrorActionPreference='Stop'
$buffer=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($env:FINIZE_SEALED_INPUT),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
${gzip?`$inputStream=[IO.MemoryStream]::new($buffer)
$zip=[IO.Compression.GZipStream]::new($inputStream,[IO.Compression.CompressionMode]::Decompress)
try {[Console]::Write([IO.StreamReader]::new($zip,[Text.Encoding]::UTF8).ReadToEnd())} finally {$zip.Dispose();$inputStream.Dispose()}`:
'[Console]::Write([Text.Encoding]::UTF8.GetString($buffer))'}`],
{env:{...process.env,FINIZE_SEALED_INPUT:name},windowsHide:true,encoding:'utf8'}));
const backup=readProtected(files[0],true),assignments=readProtected(files[1],false);
if(backup.project!==productionProject||backup.format!=='finize-firestore-logical-v1'||!backup.parts?.length||
  backup.parts.reduce((n,p)=>n+p.documents,0)!==backup.docs||
  backup.parts.some(p=>!/^gegevens-\d+$/.test(p.name)||!/^\w{64}$/.test(p.sha256)))
  throw Error('Het verzegelde register is geen volledig productieback-upregister.');
for(const part of backup.parts){
  if(!statSync(resolve(dirname(files[0]),part.name+'.json.gz.dpapi')).size)throw Error('Een versleuteld back-updeel ontbreekt.');
};

const require=createRequire(import.meta.url);
const cli=resolve(process.env.APPDATA||'.','npm/node_modules/firebase-tools/lib');
const {configstore}=require(resolve(cli,'configstore.js'));
const {clientId,clientSecret}=require(resolve(cli,'api.js'));
const refreshToken=configstore.get('tokens.refresh_token');
if(!refreshToken)throw Error('De bestaande Firebase CLI-aanmelding is vereist.');
const db=new Firestore({projectId:productionProject,preferRest:true,credentials:{
  type:'authorized_user',client_id:clientId(),client_secret:clientSecret(),refresh_token:refreshToken
}});
const approval={project:productionProject,backupReadTime:backup.readTime,assignments};
try{
  const links=(await db.collection('accountLinks').get()).docs.map(doc=>doc.data()).filter(row=>['dion','dara'].includes(row.role));
  if(links.length!==2||new Set(links.map(r=>r.role)).size!==2||links[0].householdId!==links[1].householdId)
    throw Error('De twee bestaande koppelingen zijn niet eenduidig.');
  const id=links[0].householdId;
  if(mode==='cancel'){
    await restoreStagedHousehold(db,id,{approval});
    console.log(JSON.stringify({phase:'cancelled'}));
  }else if(mode==='readonly'||mode==='resume'){
    const phase=await switchHouseholdRecovery(db,id,{approval,resume:mode==='resume'});
    console.log(JSON.stringify({phase}));
  }else{
    const source=(await db.doc('households/'+id+'/budgetState/current').get()).data();
    if(source?.syncVersion!==assignments.syncVersion)throw Error('De cloudversie is gewijzigd.');
    if(mode==='check')console.log(JSON.stringify({phase:'source-pinned',syncVersion:source.syncVersion}));
    else{
      const throughMonth=source.stateMeta?.selectedMonth||source.state?.meta?.selectedMonth;
      if(!throughMonth)throw Error('Maand van de gecontroleerde bron ontbreekt.');
      const result=await rehearseHouseholdBooks(db,id,{approval,throughMonth,stageOnly:mode==='prepare',activateOnly:mode==='activate'});
      console.log(JSON.stringify({phase:result.phase,checked:result.checked.length,archiveOnly:result.archiveOnly,activationNotBefore:result.activationNotBefore}));
    }
  }
}finally{await db.terminate();}
