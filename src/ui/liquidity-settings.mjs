import { iconSvg } from './icons.js';
import { liquidityBuffer, budgetBeforeIncome } from '../core/liquidity-settings.mjs';
import { decimalAmountToCents } from '../import/bank-input-contract.mjs';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dayOptions=day=>'<option value="">Niet ingesteld</option>'+[...Array.from({length:31},(_,i)=>i+1),'last'].map(value=>`<option value="${value}" ${value===day?'selected':''}>${value==='last'?'Laatste dag van de maand':'Dag '+value}</option>`).join('');
const personName=person=>globalThis.FinizeAccountView?.ownerLabel(person) || (person==='dion'?'Dion':'Dara');
const allowAllowance=()=>globalThis.FinizeAccountView?.book()!=='personal' || !!globalThis.FinizeAuth?.assignment?.householdId;
const euro=cents=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(cents/100);
const noticeKey=(scope,profile)=>'finize-budget-before-income-dismissed:'+JSON.stringify([scope,profile.id]);
const noticeValue=(month,proposal)=>JSON.stringify([month,proposal.proposedCents,proposal.currentCents]);
export function budgetProposalDismissed(scope,profile,month,proposal){
 try{return localStorage.getItem(noticeKey(scope,profile))===noticeValue(month,proposal);}catch{return false;}
}
export function dismissBudgetProposal(scope,profile,month,proposal){
 try{localStorage.setItem(noticeKey(scope,profile),noticeValue(month,proposal));}catch{}
}
function receiptHtml({kind='salary',person='dion',day=''}={}) {
 return `<fieldset data-income-receipt class="bank-account-fields"><legend>${globalThis.FinizeAccountView?.book()==='household'?'Geplande betaling':'Geplande ontvangst'}</legend><label>Soort inkomsten<select data-income-kind><option value="salary" ${kind==='salary'?'selected':''}>Salaris</option>${allowAllowance()?`<option value="allowance" ${kind==='allowance'?'selected':''}>Zakgeld</option>`:''}</select></label><label>Van wie<select data-income-person>${(globalThis.FinizeAccountView?.financialPeople() || ['dion','dara']).map(p=>`<option value="${p}" ${p===person?'selected':''}>${escape(personName(p))}</option>`).join('')}</select></label><label>Dag van de maand<select data-income-day ${kind==='salary'?`name="salary-${person}"`:''}>${dayOptions(day)}</select></label><button type="button" class="ghost" data-income-remove>Ontvangst verwijderen</button></fieldset>`;
}
export function renderLiquiditySettings(profile,month) {
 const config=profile.liquidity || {},joint=profile.accountOwner==='gezamenlijk';
 const receipts=['salary','allowance'].flatMap(kind=>Object.entries(config[kind==='salary'?'salaryDays':'allowanceDays'] || {}).map(([person,day])=>({kind,person,day})));
 if(!receipts.length)receipts.push({person:joint?'dion':profile.accountOwner});
 return `<section class="card liquidity-settings"><h3>Dagelijkse prognose</h3><form data-liquidity-form class="bank-account-form">
 <label class="bank-account-archive-filter"><input type="checkbox" name="primaryForOwner" ${config.primaryForOwner?'checked':''} ${profile.accountType!=='payment'?'disabled':''}> Gebruik deze betaalrekening voor de maandplanning van ${joint?'Gezamenlijk':escape(personName(profile.accountOwner))}</label>
 <p class="hint">Deze keuze koppelt vaste lasten en budgetten zonder eigen rekeningkeuze aan deze fysieke rekening.</p>
 <label>Veiligheidsbuffer<span class="field-unit" data-unit="€"><input name="buffer" type="number" min="0" step="0.01" required inputmode="decimal" value="${liquidityBuffer(profile)/100}"></span></label>
 <label>Budget vóór inkomen<span class="field-unit" data-unit="€"><input name="budgetBeforeIncome" type="number" min="0" step="0.01" required inputmode="decimal" aria-describedby="budget-before-income-hint budget-before-income-error" value="${budgetBeforeIncome(profile,month)/100}"></span></label>
 <p class="hint" id="budget-before-income-hint">Het deel van je maandbudget dat je tussen de 1e en je eerste salaris of zakgeld wilt kunnen gebruiken.</p>
 <p class="hint" role="alert" id="budget-before-income-error" hidden></p>
 ${profile.accountType==='payment'&&profile.status!=='archived'?'<div data-budget-proposal><p class="hint" role="status">Slim budgetvoorstel laden…</p></div>':''}
 <div data-income-receipts>${receipts.map(receiptHtml).join('')}</div><button type="button" class="ghost" data-income-add>Ontvangst toevoegen</button>
 <p class="hint">Kies per ontvangst salaris óf zakgeld, van wie en wanneer. ${globalThis.FinizeAccountView?.book()==='household'?'Zakgeld is een uitbetaling vanaf de gezamenlijke rekening.':'Zakgeld hoort op de persoonlijke betaalrekening van die persoon.'} Het bedrag volgt automatisch de bestaande maandberekening. In een kortere maand gebruiken we de laatste kalenderdag. Niet ingesteld betekent dat geen betaaldag bekend is. ${joint?'De standaardbuffer voor de primaire gezamenlijke betaalrekening is € 200.':''}</p>
 <p role="alert" data-liquidity-error></p><div class="bank-account-actions"><button class="primary" type="submit">Prognose-instellingen opslaan</button></div></form></section>`;
}
export function prepareMobileSettings(form,profile,month){
 const primary=form.querySelector('.bank-account-archive-filter');
 const receipts=form.querySelector('[data-income-receipts]');
 const add=form.querySelector('[data-income-add]');
 const extra=document.createElement('details');
 extra.className='u2-editor-details';
 extra.innerHTML='<summary>Extra instellingen</summary><div class="recurring-fields"></div>';
 extra.querySelector('div').append(primary,primary.nextElementSibling,receipts,add,add.nextElementSibling);
 form.querySelector('[data-liquidity-error]').before(extra);
 const context=document.createElement('p');
 context.className='hint';
 const date=new Date(month+'-01T12:00:00');
 context.textContent=profile.name+' · '+date.toLocaleDateString('nl-NL',{month:'long',year:'numeric'});
 form.prepend(context);
 form.elements.buffer.closest('label').firstChild.textContent='Buffer';
 form.elements.budgetBeforeIncome.closest('label').firstChild.textContent='Budget vóór eerste inkomen';
}
function adjustProposal(form,proposal,apply,reject){
 const dialog=document.createElement('dialog');
 dialog.className='form-sheet';
 dialog.setAttribute('aria-labelledby','proposal-title');
 dialog.innerHTML=`<form class="recurring-fields">
   <header><h2 id="proposal-title">Slim budgetvoorstel</h2><button type="button" class="icon-button" aria-label="Sluiten" data-close-proposal>${iconSvg('close')}</button></header>
   <label>Voorgesteld budget<span class="field-unit" data-unit="€"><input name="proposal" type="number" step="0.01" min="0" required inputmode="decimal" value="${proposal.proposedCents/100}"></span></label>
   <div class="proposal-amount"><span>Huidige instelling</span><strong>${euro(decimalAmountToCents(Number(form.elements.budgetBeforeIncome.defaultValue)))}</strong></div>
   <small>Na toepassen kun je het bedrag controleren en de instellingen opslaan.</small>
   <div class="modal-actions"><button type="button" class="ghost" data-budget-reject>Afwijzen</button><button type="submit" class="primary" data-budget-use>Toepassen</button></div>
 </form>`;
 const close=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();
 dialog.querySelector('[data-close-proposal]').onclick=close;
 dialog.querySelector('[data-budget-reject]').onclick=()=>{if(form.isConnected)reject();close();};
 dialog.querySelector('form').onsubmit=event=>{
   event.preventDefault();
   if(form.isConnected)apply(event.currentTarget.elements.proposal.value);
   close();
 };
 document.body.append(dialog);
 dialog.showModal();
}

export function bindLiquiditySettings(panel,profile,{save,ensureScope,onOpen,month,readBudgetProposal,scope}) {
 const form=panel.querySelector('[data-liquidity-form]');if(!form)return;
 const operationId=crypto.randomUUID(),createdAt=new Date().toISOString(),expectedProfile=structuredClone(profile);let busy=false;
 const markDraft=()=>{form.dataset.finizeDraft='';};
 form.addEventListener('input',markDraft);
 form.addEventListener('change',markDraft);
 const budgetError=form.querySelector('#budget-before-income-error');
 form.elements.budgetBeforeIncome.oninput=()=>{budgetError.textContent='';budgetError.hidden=true;form.elements.budgetBeforeIncome.removeAttribute('aria-invalid');};
 const proposalHost=form.querySelector('[data-budget-proposal]');
 if(proposalHost){
  const show=async()=>{
   let proposal=null;
   try{proposal=await readBudgetProposal?.(profile,month);ensureScope();}catch{}
   if(!form.isConnected)return;
   if(!proposal){proposalHost.innerHTML='<p class="hint" role="status">Nog geen betrouwbaar voorstel: drie volledige maanden met een bekende eerste ontvangst en voldoende uitgavenhistorie zijn nodig.</p>';return;}
   proposalHost.innerHTML=`<div class="p3-panel"><strong>Slim budgetvoorstel · ${euro(proposal.proposedCents)}</strong><p class="hint">Gemiddelde van de drie voorgaande volledige maanden vóór het eerste salaris of zakgeld, op basis van goedgekeurde reguliere budgetuitgaven.</p><details><summary>Bekijk berekening</summary><ul>${proposal.history.map(row=>`<li>${escape(row.month)}: ${euro(row.amountCents)} (vóór ${escape(row.receiptDate)})</li>`).join('')}</ul><p class="hint">Gemiddelde: ${euro(proposal.averageCents)}.${proposal.averageCents!==proposal.proposedCents?' Voorstel begrensd op het beschikbare maandbudget.':''}</p></details><div class="bank-account-actions"><button type="button" class="ghost" data-budget-use>Gebruik voorstel</button><button type="button" class="ghost" data-budget-reject>Niet nu</button></div><p class="hint" data-budget-proposal-status role="status"></p></div>`;
   if(busy)proposalHost.querySelectorAll('button').forEach(button=>button.disabled=true);
   const apply=value=>{
    form.elements.budgetBeforeIncome.value=value;
    form.elements.budgetBeforeIncome.dispatchEvent(new Event('input',{bubbles:true}));
    proposalHost.querySelector('[data-budget-proposal-status]').textContent='Voorstel ingevuld. Pas het eventueel aan en sla de prognose-instellingen op.';
   };
   const reject=()=>{
    dismissBudgetProposal(scope,profile,month,proposal);
    proposalHost.querySelector('[data-budget-proposal-status]').textContent='Melding voor dit voorstel verborgen. Je kunt het voorstel alsnog gebruiken.';
   };
   const use=proposalHost.querySelector('[data-budget-use]');
   const dismiss=proposalHost.querySelector('[data-budget-reject]');
   if(form.classList.contains('account-editor')){
     const heading=proposalHost.querySelector('strong');
     heading.textContent='Slim budgetvoorstel';
     heading.insertAdjacentHTML('afterend',`<div class="proposal-amount"><span>Voorgesteld budget</span><strong>${euro(proposal.proposedCents)}</strong></div>`);
     const details=proposalHost.querySelector('details');
     details.querySelector('summary').after(proposalHost.querySelector('.hint'));
     dismiss.remove();
     use.removeAttribute('data-budget-use');
     use.dataset.budgetAdjust='';
     use.textContent='Aanpassen';
     use.onclick=()=>adjustProposal(form,proposal,apply,reject);
   }else{
     use.onclick=()=>apply(String(proposal.proposedCents/100));
     dismiss.onclick=reject;
   }
  };
  void show();
 }
 form.elements.primaryForOwner.onchange=()=>{if(profile.accountOwner==='gezamenlijk')form.elements.buffer.value=form.elements.primaryForOwner.checked?'200':'0';};
 form.querySelector('[data-income-add]').onclick=()=>{markDraft();form.querySelector('[data-income-receipts]').insertAdjacentHTML('beforeend',receiptHtml({person:profile.accountOwner==='gezamenlijk'?'dion':profile.accountOwner}));form.querySelector('[data-income-receipt]:last-child [data-income-kind]').focus();};
 form.addEventListener('click',e=>{if(e.target.closest('[data-income-remove]')){markDraft();e.target.closest('[data-income-receipt]').remove();}});
 form.addEventListener('change',e=>{const row=e.target.closest('[data-income-receipt]');if(!row)return;const kind=row.querySelector('[data-income-kind]').value,person=row.querySelector('[data-income-person]').value;const day=row.querySelector('[data-income-day]');day.removeAttribute('name');if(kind==='salary')day.name='salary-'+person;});
 form.onsubmit=async event=>{
  event.preventDefault();if(busy||!form.reportValidity())return;
  const error=form.querySelector('[data-liquidity-error]');error.textContent='';
  try {
   const values={primaryForOwner:form.elements.primaryForOwner.checked,bufferCents:decimalAmountToCents(Number(form.elements.buffer.value)),budgetBeforeIncomeCents:decimalAmountToCents(Number(form.elements.budgetBeforeIncome.value)),salaryDays:{},allowanceDays:{}};
   for(const row of form.querySelectorAll('[data-income-receipt]')){
    const kind=row.querySelector('[data-income-kind]').value,person=row.querySelector('[data-income-person]').value,day=row.querySelector('[data-income-day]').value;
    if(!day)continue;
    if(kind==='allowance'&&((profile.accountOwner!==person && !(globalThis.FinizeAccountView?.book()==='household' && profile.accountOwner==='gezamenlijk'))||profile.accountType!=='payment'))throw new Error('Kies voor zakgeld de persoonlijke betaalrekening van '+personName(person)+'.');
    const target=values[kind==='allowance'?'allowanceDays':'salaryDays'];
    if(Object.hasOwn(target,person))throw new Error('Deze ontvangst staat tweemaal op dezelfde rekening. Verwijder de dubbele instelling.');
    target[person]=day==='last'?'last':Number(day);
   }
   busy=true;form.querySelectorAll('input,select,button').forEach(el=>el.disabled=true);
   ensureScope();await save({type:'liquidity-settings',id:profile.id,expectedProfile,values,month,operationId,createdAt});ensureScope();onOpen();
  }catch(failure){
   const extra=form.querySelector('details.u2-editor-details');
   if(extra&&failure.code!=='invalid-budget-before-income')extra.open=true;
   error.textContent=failure.commitOutcome==='uncertain'?'Opslaguitkomst onzeker. Herlaad de app voordat je opnieuw probeert.':failure.message;
   if(failure.code==='invalid-budget-before-income'){error.textContent='';budgetError.textContent=failure.message;budgetError.hidden=false;form.elements.budgetBeforeIncome.setAttribute('aria-invalid','true');}
   if(failure.commitOutcome!=='uncertain'){busy=false;form.querySelectorAll('input,select,button').forEach(el=>el.disabled=false);form.elements.primaryForOwner.disabled=profile.accountType!=='payment';}
  }
 };
}
