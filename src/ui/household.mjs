// Uses the existing settings card and form controls on both layouts.
export function householdControls({linked,full,editable,division}) {
  const mode=division?.amountMode??'automatic';
  const percent=division?.method==='percent';
  const first=percent?division.firstPercent:50, second=Math.round((100-first)*100)/100;
  return `
    ${!linked ? '<button type="button" class="primary" data-house-action="create">Huishouden aanmaken</button><label>Uitnodigingslink<input type="url" data-house-link required></label><button type="button" class="ghost" data-house-action="join">Aansluiten bij huishouden</button><div data-house-inbox></div>' : ''}
    ${linked && !full ? '<button type="button" class="ghost" data-house-action="link">Uitnodigingslink maken</button><label hidden data-house-result>Uitnodigingslink<input readonly data-house-url></label><button type="button" class="ghost" data-house-action="copy" hidden>Link kopiëren</button><label>E-mailadres van partner<input type="email" data-house-email required></label><button type="button" class="primary" data-house-action="email">Partner uitnodigen</button>' : ''}
    ${editable ? `<label>Gezamenlijk zakgeld per maand<select data-house-amount-mode>
      <option value="automatic">Automatisch</option>
      <option value="fixed" ${mode==='fixed'?'selected':''}>Vast zakgeld</option>
      <option value="maximum" ${mode==='maximum'?'selected':''}>Maximaal zakgeld</option>
    </select></label>
    <div data-house-amount-field ${mode==='automatic'?'hidden':''}>
      <label><span data-house-amount-label></span><span class="field-unit" data-unit="€"><input data-house-amount type="number" step="0.01" min="0" inputmode="decimal" required value="${division?.amountCents===undefined?'':(division.amountCents/100).toFixed(2)}"></span></label>
    </div>
    <p class="hint" data-house-amount-hint></p>
    <label>Zakgeldverdeling<select data-house-method><option value="standard">Standaardverdeling</option><option value="percent" ${percent?'selected':''}>Vrije percentages</option></select></label>
    <p class="hint" data-house-standard ${percent?'hidden':''}>${!percent && division?.calculationVersion!==2?'Voor deze maand geldt nog de oude standaard. ':''}Bij opslaan worden vanaf de gekozen maand eerst de 50/50-lasten afgetrokken. Het resterende inkomen bepaalt de verhouding, zonder minimum.</p>
    <div data-house-percent ${percent?'':'hidden'}><label><span data-first-name></span><span class="field-unit" data-unit="%"><input type="number" step="0.01" min="0" max="100" data-first required value="${first}"></span></label>
    <label><span data-second-name></span><span class="field-unit" data-unit="%"><input type="number" step="0.01" min="0" max="100" data-second required value="${second}"></span></label>
    <p>Bij deze methode heeft de individuele vaste lastenverdeling geen invloed op het uiteindelijke zakgeld.</p></div>
    <button type="button" class="primary" data-house-action="division">Verdeling opslaan</button>` : ''}
    <p role="status" data-house-status></p>`;
}

export function bindHouseholdControls(root,{auth,linked,month,names,saveDivision,onJoined}) {
  const find=selector=>root.querySelector(selector);
  const status=find('[data-house-status]');
  const method=find('[data-house-method]');
  const mode=find('[data-house-amount-mode]');
  const amount=find('[data-house-amount]');
  const first=find('[data-first]'),second=find('[data-second]');
  if(method){
    const updateAmount=()=>{
      amount.disabled=mode.value==='automatic';
      find('[data-house-amount-field]').hidden=amount.disabled;
      find('[data-house-amount-label]').textContent=mode.value==='fixed'?'Vast bedrag samen':'Maximum samen';
      find('[data-house-amount-hint]').textContent={
        automatic:'Alles wat na de geplande reserveringen overblijft wordt zakgeld.',
        fixed:'Het overschot gaat naar de gezamenlijke spaardoelen. Bij een tekort blijven zakgeld en spaarinleg staan. Je kunt die maand apart aanpassen.',
        maximum:'Jullie krijgen samen maximaal dit bedrag. Alles daarboven gaat naar de gezamenlijke spaardoelen.'
      }[mode.value];
    };
    mode.onchange=updateAmount;
    updateAmount();
    find('[data-first-name]').textContent=names[0];
    find('[data-second-name]').textContent=names[1];
    method.onchange=()=>{
      find('[data-house-percent]').hidden=method.value!=='percent';
      find('[data-house-standard]').hidden=method.value==='percent';
    };
    for(const [edited,other] of [[first,second],[second,first]]) edited.oninput=()=>{
      if(edited.value!=='' && edited.validity.valid){
        other.value=Math.round((100-edited.valueAsNumber)*100)/100;
        if(other.hasAttribute('aria-invalid'))other.dispatchEvent(new Event('change',{bubbles:true}));
      }
    };
  }
  const link=find('[data-house-link]');
  if(link && /^#uitnodiging=[\w-]{43}$/.test(location.hash))link.value=location.href;
  const inbox=find('[data-house-inbox]');
  if(inbox && auth.invitations)auth.invitations().then(rows=>{
    for(const invitation of rows){
      const button=document.createElement('button');
      button.type='button';button.className='ghost';button.dataset.houseAction='accept';
      button.dataset.id=invitation.id;button.textContent='Uitnodiging van '+invitation.senderName+' accepteren';
      inbox.append(button);
    }
  }).catch(()=>{status.textContent='Uitnodigingen konden niet worden geladen.';});
  root.addEventListener('click',async event=>{
    const button=event.target.closest('[data-house-action]');
    if(!button || button.disabled)return;
    button.disabled=true;
    try{
      switch(button.dataset.houseAction){
        case 'create': await auth.household('create');onJoined();break;
        case 'accept': await auth.household('accept',{id:button.dataset.id});onJoined();break;
        case 'join': {
          if(!link.reportValidity())return;
          let url;
          try{url=new URL(link.value);}catch{}
          if(!url || url.origin!==location.origin || url.pathname.replace(/\/index\.html$/,'/')!==location.pathname.replace(/\/index\.html$/,'/') || !/^#uitnodiging=[\w-]{43}$/.test(url.hash))throw new Error('Vul een geldige Finize-uitnodigingslink in.');
          await auth.household('accept',{token:url.hash.split('=')[1]});onJoined();break;
        }
        case 'link': {
          const {token}=await auth.household('invite');
          const url=new URL(location.pathname,location.origin);url.hash='uitnodiging='+token;
          find('[data-house-url]').value=url.href;find('[data-house-result]').hidden=false;
          find('[data-house-action="copy"]').hidden=false;break;
        }
        case 'copy': await navigator.clipboard.writeText(find('[data-house-url]').value);status.textContent='Link gekopieerd.';break;
        case 'email': {
          const email=find('[data-house-email]');
          if(!email.reportValidity())return;
          await auth.household('invite',{email:email.value.trim()});
          status.textContent='Als dit adres bij een Finize-account hoort, staat de uitnodiging klaar.';break;
        }
        case 'division':
          if(method.value==='percent' && [first,second].map(field=>field.reportValidity()).includes(false))return;
          if(method.value==='percent' && Math.round((first.valueAsNumber+second.valueAsNumber)*100)!==10000)throw new Error('De percentages moeten samen 100% zijn.');
          if(!amount.disabled && !amount.reportValidity())return;
          await saveDivision(month,method.value,first.valueAsNumber,mode.value,amount.valueAsNumber);
          if(method.value==='standard')find('[data-house-standard]').textContent='Na aftrek van de 50/50-lasten bepaalt het resterende inkomen de verhouding, zonder minimum.';
          status.textContent='Verdeling opgeslagen vanaf '+month+'.';break;
      }
    }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
  });
}
