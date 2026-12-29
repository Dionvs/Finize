import { ACCOUNT_OWNERS, accountIsArchived, availableAccountProfiles } from '../core/account-profiles.mjs';
import { renderLiquiditySettings, bindLiquiditySettings, prepareMobileSettings } from './liquidity-settings.mjs';

const escape = value => String(value ?? '').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const labels = {payment:'Betaalrekening',savings:'Spaarrekening'};
const statuses = {confirmed:'Bevestigd',provisional:'Voorlopig',incomplete:'Onvolledig',unknown:'Onbekend'};
const euro = value => value === null ? 'Onbekend' : new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(value/100);
const readableIban = value => String(value || '').replace(/\s/g,'').replace(/(.{4})/g,'$1 ').trim();
const maskedIban = value => value ? `${String(value).replace(/\s/g,'').slice(0,4)} •••• ${String(value).replace(/\s/g,'').slice(-4)}` : 'Rekeningkenmerk ontbreekt';

function openAccountForm(panel,form,title,cancel){
  const backdrop=document.createElement('div');
  backdrop.className='modal-backdrop open';
  const actions=form.querySelector('.bank-account-actions');
  const body=document.createElement('div');
  body.className='recurring-fields';
  actions.remove();
  body.append(...form.childNodes);
  form.className='modal account-editor';
  form.setAttribute('role','dialog');
  form.setAttribute('aria-modal','true');
  form.setAttribute('aria-label',title);
  form.innerHTML=`<header><h2>${title.replace('rekeninginstellingen','rekening&shy;instellingen')}</h2><button type="button" class="ghost">Sluiten</button></header>`;
  form.querySelector('button').onclick=cancel;
  actions.className='modal-actions';
  const save=actions.querySelector('[type=submit]');
  save.textContent='Opslaan';
  if(!actions.querySelector('[data-account-cancel]')){
    actions.insertAdjacentHTML('beforeend','<button type="button" class="ghost">Annuleren</button>');
    actions.lastElementChild.onclick=cancel;
  }
  actions.append(save);
  form.append(body,actions);
  backdrop.append(form);
  panel.append(backdrop);
}

export function createBankAccountsUI({iconSvg,bindSettingsMonthPicker,ensureMonthAvailable,getState,getProjection=()=>null,getScope,getSelectedMonth,readOverview,readBudgetProposal,balances,save,ownerLabel,activeOwner,ownerKeys=()=>ACCOUNT_OWNERS,onOpen,hasConflict,openConflicts}) {
  let selected = '', settingsMonth=null, showArchived = false, editing = false;
  const overviewButton = () => '<button type="button" class="ghost" data-accounts-back>← Bankrekeningen</button>';
  function open(id='') { selected=id;settingsMonth=null;editing=false;onOpen('navigate'); }
  function render() { return '<section class="bank-accounts" data-bank-accounts aria-label="Bankrekeningen"><p role="status">Bankrekeningen laden…</p></section>'; }
  async function bind(container) {
    const panel=container.querySelector('[data-bank-accounts]');
    if(!panel)return;
    const household=getScope();
    const stillOpen=()=>panel.isConnected&&container.classList.contains('active');
    const ensureScope=()=>{if(household!==getScope())throw new Error('Het huishouden is gewijzigd. Open Bankrekeningen opnieuw.');};
    const projection=getProjection(selected);
    const profile=projection?.profile||(getState().accountProfiles||[]).find(row=>row.id===selected);
    const bindConflicts=()=>{if(hasConflict?.()){panel.insertAdjacentHTML('afterbegin','<div role="status"><p>Er is een synchronisatieconflict. Beide versies zijn bewaard.</p><button type="button" class="ghost" data-accounts-conflicts>Synchronisatieconflicten bekijken</button></div>');panel.querySelector('[data-accounts-conflicts]').onclick=openConflicts;}};
    const back=`<button type="button" class="ghost" data-accounts-settings>← ${window.innerWidth<768?'Profiel':'Instellingen'}</button>`;
    if(editing){ renderForm(panel,profile,ensureScope,stillOpen);return; }
    if(profile){
      const mobile=window.innerWidth<768;
      const month=mobile&&settingsMonth?.household===household?settingsMonth.month:getSelectedMonth();
      panel.innerHTML=`${overviewButton()}<div class="bank-accounts-heading"><h2>${escape(profile.name)}</h2><span>${accountIsArchived(profile)?'Gearchiveerd':'Actief'}</span></div>
        <section class="card bank-account-details"><div class="card-head"><h3>Rekeninggegevens</h3></div><dl class="u6-settings-list">
        <div><dt>Bank</dt><dd>${escape(profile.bank || 'Onbekend')}</dd></div><div><dt>IBAN / kenmerk</dt><dd>${escape(readableIban(profile.identifier))}</dd></div>
        <div><dt>Eigenaar</dt><dd>${escape(ownerLabel(profile.accountOwner))}</dd></div><div><dt>Type</dt><dd>${labels[profile.accountType] || 'Nog niet ingesteld'}</dd></div></dl>
        <div class="bank-account-actions"><button type="button" class="ghost" data-account-edit>Rekening bewerken</button><button type="button" class="ghost" data-account-status>${accountIsArchived(profile)?'Rekening heractiveren':'Rekening archiveren'}</button></div>
        <p role="alert" data-account-error></p><div data-account-archive-confirm hidden><p>De rekening blijft met alle historie bewaard. Voor nieuwe imports en banksaldo’s moet je haar eerst heractiveren.</p><button type="button" class="ghost" data-account-archive>Bevestig archiveren</button><button type="button" class="ghost" data-account-archive-cancel>Annuleren</button></div></section>
        ${mobile?'<div class="bank-account-actions"><div data-liquidity-month></div><button type="button" class="ghost" data-open-liquidity>Bankrekeninginstellingen</button></div>':renderLiquiditySettings(profile,month)}${globalThis.FinizeBank?.render(profile)||''}${balances.render()}`;
      globalThis.FinizeBank?.bind(panel,profile);
      panel.querySelector('[data-accounts-back]').onclick=()=>open();
      panel.querySelector('[data-account-edit]').onclick=()=>{editing=true;onOpen('navigate');};
      const statusCommand={type:accountIsArchived(profile)?'reactivate':'archive',id:profile.id,expectedProfile:structuredClone(profile),operationId:crypto.randomUUID(),createdAt:new Date().toISOString()};
      let busy=false;
      const changeStatus=async()=>{
        if(busy)return;busy=true;panel.querySelectorAll('button').forEach(button=>button.disabled=true);
        try{ensureScope();await save(statusCommand);ensureScope();if(stillOpen())onOpen();}
        catch(error){panel.querySelector('[data-account-error]').textContent=error.message;if(error.commitOutcome!=='uncertain'){busy=false;panel.querySelectorAll('button').forEach(button=>button.disabled=false);}}
      };
      panel.querySelector('[data-account-status]').onclick=()=>accountIsArchived(profile)?changeStatus():panel.querySelector('[data-account-archive-confirm]').hidden=false;
      panel.querySelector('[data-account-archive]').onclick=changeStatus;
      panel.querySelector('[data-account-archive-cancel]').onclick=()=>panel.querySelector('[data-account-archive-confirm]').hidden=true;
      const settings={iconSvg,save,ensureScope,onOpen:()=>{if(stillOpen())onOpen();},month,readBudgetProposal,scope:household};
      const launcher=panel.querySelector('[data-open-liquidity]');
      if(launcher){
        bindSettingsMonthPicker(panel.querySelector('[data-liquidity-month]'),'Planningsmaand',month,async selectedMonth=>{
          const previous=settingsMonth;
          launcher.disabled=true;
          settingsMonth={household,month:selectedMonth};
          try{
            await ensureMonthAvailable(selectedMonth,true);
            ensureScope();
          }catch(error){
            settingsMonth=previous;
            throw error;
          }finally{launcher.disabled=false;}
        });
        launcher.onclick=()=>{
          if(!stillOpen()||panel.querySelector('[data-liquidity-form]'))return;
          const formMonth=settingsMonth?.household===household?settingsMonth.month:month;
          const template=document.createElement('template');
          template.innerHTML=renderLiquiditySettings(profile,formMonth);
          const form=template.content.querySelector('form');
          prepareMobileSettings(form,profile,formMonth);
          openAccountForm(panel,form,'Bankrekeninginstellingen',()=>form.parentElement.remove());
          bindLiquiditySettings(panel,profile,{...settings,month:formMonth});
        };
      }else bindLiquiditySettings(panel,profile,settings);
      bindConflicts();await balances.bind(panel,null,profile.id,projection);
      return;
    }
    const overview=await readOverview();
    if(!panel.isConnected||household!==getScope())return;
    selected='';
    const profiles=showArchived?overview.profiles:availableAccountProfiles(overview.profiles);
    panel.innerHTML=`${back}<div class="bank-accounts-heading"><h2>Bankrekeningen</h2><button type="button" class="primary" data-account-add>Bankrekening toevoegen</button></div>
      <label class="bank-account-archive-filter"><input type="checkbox" data-accounts-archived ${showArchived?'checked':''}> Toon gearchiveerde rekeningen</label>
      ${!profiles.length?'<p class="hint">Nog geen actieve bankrekeningen. Voeg je eerste bankrekening toe.</p>':''}
      ${ACCOUNT_OWNERS.map(owner=>{const rows=profiles.filter(row=>row.accountOwner===owner);return rows.length?`<section class="bank-account-group"><h3>${escape(ownerLabel(owner))}</h3><div class="bank-account-list">${rows.map(row=>{
        const projection=overview.balances[row.id];
        return `<button type="button" class="card bank-account-row" data-account-open="${escape(row.id)}"><span><strong>${escape(row.name || 'Bankrekening')}</strong><span>${escape(row.bank || 'Bank onbekend')} · ${escape(maskedIban(row.identifier))}</span><span>${labels[row.accountType] || 'Type nog niet ingesteld'} · ${accountIsArchived(row)?'Gearchiveerd':'Actief'}</span></span><span class="bank-account-row-balance"><strong>${euro(projection.balanceCents)}</strong><span>${projection.checkpoint?statuses[projection.status]:'Nog geen saldo-ijkpunt'}</span></span></button>`;
      }).join('')}</div></section>`:'';}).join('')}`;
    panel.querySelector('[data-accounts-settings]').onclick=()=>{selected='';onOpen('settings');};
    panel.querySelector('[data-account-add]').onclick=()=>{selected='';editing=true;onOpen('navigate');};
    panel.querySelector('[data-accounts-archived]').onchange=event=>{showArchived=event.target.checked;onOpen();};
    panel.querySelectorAll('[data-account-open]').forEach(button=>button.onclick=()=>open(button.dataset.accountOpen));
    bindConflicts();
  }
  function renderForm(panel,profile,ensureScope,stillOpen) {
    const option=(value,label,current)=>`<option value="${value}" ${value===current?'selected':''}>${escape(label)}</option>`;
    panel.innerHTML=`${overviewButton()}<section class="card bank-account-details"><h2>${profile?'Rekening bewerken':'Bankrekening toevoegen'}</h2>
      <form class="bank-account-form" data-account-form><div class="bank-account-fields">
      <label>Rekeningnaam<input name="name" maxlength="100" required value="${escape(profile?.name || '')}"></label>
      <label>Banknaam (optioneel)<input name="bank" maxlength="100" value="${escape(profile?.bank || '')}"></label>
      <label class="bank-account-iban-field">IBAN<input name="identifier" required autocomplete="off" spellcheck="false" value="${escape(profile?.identifier || '')}"></label>
      <label>Eigenaar<select name="accountOwner" required>${!profile?'<option value="">Kies eigenaar</option>':''}${ownerKeys().map(owner=>option(owner,ownerLabel(owner),profile?.accountOwner || (ownerKeys().length===1?ownerKeys()[0]:''))).join('')}</select></label>
      <label>Rekeningtype<select name="accountType" required>${!profile?.accountType?'<option value="">Kies rekeningtype</option>':''}${Object.entries(labels).map(([type,label])=>option(type,label,profile?.accountType)).join('')}</select></label></div>
      <p class="hint">Wijzig een IBAN alleen om een invoerfout te herstellen. Een andere fysieke bankrekening voeg je als nieuwe rekening toe. Bij bestaande historie kunnen IBAN en eigenaar niet worden gewijzigd.</p>
      <p role="alert" data-account-error></p><div class="bank-account-actions"><button type="submit" class="primary">Rekening opslaan</button><button type="button" class="ghost" data-account-cancel>Annuleren</button></div></form></section>`;
    const form=panel.querySelector('form'), operationId=crypto.randomUUID(),id=profile?.id || 'account-'+crypto.randomUUID(),createdAt=new Date().toISOString();
    let locked=false, uncertain=false;
    const cancel=()=>{if(!locked){editing=false;onOpen();}};
    panel.querySelector('[data-accounts-back]').onclick=cancel;
    panel.querySelector('[data-account-cancel]').onclick=cancel;
    if(window.innerWidth<768){
      if(!profile&&ownerKeys().includes(activeOwner?.()))form.elements.accountOwner.value=activeOwner();
      openAccountForm(panel,form,profile?'Rekening bewerken':'Bankrekening toevoegen',cancel);
    }
    form.elements.name.focus();
    form.onsubmit=async event=>{
      event.preventDefault();if(locked||!form.reportValidity())return;
      const values=Object.fromEntries(new FormData(form));
      locked=true;panel.querySelectorAll('button,input,select').forEach(element=>element.disabled=true);
      const feedback=panel.querySelector('[data-account-error]');feedback.textContent='';
      try{
        ensureScope();
        await save({type:profile?'update':'create',id,values,operationId,createdAt,expectedProfile:profile?structuredClone(profile):null});
        ensureScope();
        if(panel.isConnected){selected=id;editing=false;}
        if(stillOpen())onOpen();
      }
      catch(error){uncertain=error.commitOutcome==='uncertain';feedback.textContent=uncertain?'Opslaguitkomst onzeker. Herlaad de app voordat je opnieuw probeert.':error.message;}
      finally{if(form.isConnected&&!uncertain){locked=false;panel.querySelectorAll('button,input,select').forEach(element=>element.disabled=false);}}
    };
  }
  return {open,render,bind,selectedId:()=>selected};
}
