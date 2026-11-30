import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ACCOUNT_CONTEXTS as books} from '../../src/core/transaction-model.mjs';

export function assignmentHash(plan) {
  return createHash('sha256').update(JSON.stringify(plan)).digest('hex');
}

export function applyApprovedAssignments(state, headers, plan) {
  const input=structuredClone(state);
  const imports=new Map(headers.map(row=>[row.id,structuredClone(row)]));
  const take=(entries,label)=>{
    const values=new Map(entries);
    assert.equal(values.size,entries.length,'Dubbele toewijzing: '+label);
    return values;
  };
  const owner=role=>{
    assert(books.includes(role),'Ongeldige boekbestemming.');
    return role;
  };
  assert.equal(input.meta?.revision,plan.revision,'De financiële revisie wijkt af.');
  assert.equal(plan.choices?.orphanSavings,'archive');
  assert.equal(plan.choices?.unknownDeletions,'archive-if-unreferenced');
  const proofs=take(plan.proofOwners,'verwijderbewijs');
  const fixed=take(plan.recognitionFromFixed,'vaste last');
  const choices=take(plan.selectedRuleDestinations,'herkenning');
  for(const proof of input.importDeletionProofs||[]){
    const header=imports.get(proof.id);
    assert(header?.lifecycle==='deleted'&&header.version===proof.version&&header.operationId===proof.operationId,'Verwijderbewijs of importheader wijkt af.');
    if(!proofs.has(proof.id))continue;
    const role=owner(proofs.get(proof.id));
    assert([proof.accountOwner,header.accountOwner].every(value=>!value||value===role),'Bewezen eigenaar wijkt af.');
    proof.accountOwner=header.accountOwner=role;
    proofs.delete(proof.id);
  }
  for(const rule of input.recognitionRules||[]){
    if(!fixed.has(rule.id))continue;
    assert(!choices.has('H|'+rule.id),'Herkenningsregel heeft meerdere opdrachten.');
    const role=owner(fixed.get(rule.id));
    assert(!rule.account||rule.account===role,'Herkenningsregel wijst naar een ander boek.');
    rule.account=role;
    fixed.delete(rule.id);
  }
  for(const [prefix,field,key] of [['I','bankImportRules','match'],['H','recognitionRules','id']]){
    input[field]=(input[field]||[]).flatMap(row=>{
      const id=prefix+'|'+row[key];
      if(!choices.has(id))return [row];
      const roles=choices.get(id);
      assert(Array.isArray(roles)&&roles.length&&new Set(roles).size===roles.length,'Ongeldige lijst boekbestemmingen.');
      choices.delete(id);
      return roles.map((role,index)=>({
        ...row,account:owner(role),
        ...(prefix==='I'?{accountOwner:role}:index?{id:row.id+'-'+role}:{})
      }));
    });
  }
  assert(!proofs.size&&!fixed.size&&!choices.size,'Een goedgekeurde toewijzing ontbreekt in de bron.');
  const ruleIds=(input.recognitionRules||[]).map(r=>r.id);
  assert.equal(new Set(ruleIds).size,ruleIds.length,'Dubbele herkenningsregel na toewijzing.');
  return {input,headers:[...imports.values()]};
}
