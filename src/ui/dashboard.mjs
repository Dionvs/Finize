// P3 is presentation only. P2 owns every liquidity amount and event.
import {shiftLiquidityDay} from '../core/daily-liquidity.mjs';
import {explainLiquidityReasons} from './liquidity-explanations.mjs';
import {recapAvailable} from '../core/month-recap.mjs';
import {openMonthRecap} from './month-recap.mjs';
import {budgetProposalDismissed,dismissBudgetProposal} from './liquidity-settings.mjs';
const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const money = cents => Number.isSafeInteger(cents) ? new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(cents/100) : '—';
const date = value => value ? new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z')) : 'Datum onbekend';
const status = value => ({projected:'Prognose',confirmed:'Bevestigd',provisional:'Voorlopig',incomplete:'Onvolledig',unknown:'Onbekend',actual:'Werkelijk',planned:'Gepland'}[value] || 'Onbekend');
// Derived presentation shares; the two amounts are always supplied by V117.
function allowanceExplanation(data,eur){
  if(!data.explanation)return '';
  const {month,division,calculation,plan,total,active}=data.explanation;
  const amount=plan.allowance;
  const title=`<strong>${escape(month)}</strong>`+(amount?`
    <p>${amount.adjusted?'Alleen deze maand':amount.mode==='fixed'?'Vast zakgeld':'Maximaal zakgeld'} · ${eur(amount.requested)}<br>
    Beschikbaar na basisinleg · ${eur(amount.available)}<br>
    Basisinleg · ${eur(amount.baseSaving)}<br>
    Extra naar gezamenlijke spaardoelen · ${eur(amount.extraSaving)}
    ${amount.deficit?`<br><strong>Tekort · ${eur(amount.deficit)}</strong>`:''}</p>`:'');
  if(active<2)return title+(active===1?'<p>Het enige actieve lid krijgt het volledige zakgeld.</p>':'<p>Deze maand zijn er geen actieve leden.</p>');
  const percentage=value=>value.toLocaleString('nl-NL',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
  if(division.method==='percent'){
    return title+`<p>Vrije percentages van ${eur(total)}</p>`+data.allowances.map((person,index)=>
      `<p>${escape(person.name)} · ${percentage(index?100-division.firstPercent:division.firstPercent)} · ${eur(person.amount)}</p>`).join('');
  }
  if(!calculation)return title+'<p>De oude standaard gebruikt de inkomensverhouding vóór aftrek van de 50/50-lasten.</p>';
  const {income,equal,remaining,ratio,reserves,amounts,otherFixed,jointIncome,noPositiveIncome}=calculation;
  const row=(label,values,format=eur)=>`<div class="allowance-step"><span>${label}</span>${values.map(value=>`<strong>${format(value)}</strong>`).join('')}</div>`;
  const deduction=value=>eur(-value || 0);
  const firstPercent=Math.round(ratio*10000)/100;
  const explanation=noPositiveIncome?'Er is geen positief inkomen over. Overige reserveringen worden gelijk verdeeld.':
    remaining.some(amount=>amount<0)?'Het tekort na de 50/50-lasten blijft bij die persoon. Alleen positief resterend inkomen telt mee voor de overige reserveringen.':
    'Na aftrek van de 50/50-lasten bepaalt het resterende inkomen de verdeelsleutel.';
  return `<div class="allowance-steps">
    ${title}<p>${explanation}</p>
    ${row('Meetellend netto inkomen',income.map((amount,index)=>[data.allowances[index].name,amount]),([name,amount])=>escape(name)+'<br>'+eur(amount))}
    ${row('Lasten 50/50',equal,deduction)}
    ${row('Resterend inkomen',remaining)}
    ${row('Verdeelsleutel',[firstPercent,100-firstPercent],percentage)}
    ${row('Overige lasten, budgetten en sparen',reserves,deduction)}
    ${calculation.deficits?row('Nog te dekken tekort',calculation.deficits):''}
    ${row(amounts.some(value=>value<0)?'Zakgeld of tekort':'Zakgeld',amounts)}
    ${calculation.retainedFraction===null?'':`<p>Beiden houden ${percentage(calculation.retainedFraction*100)} van hun resterende inkomen over.</p>`}
    <p><strong>${total<0?'Totaal tekort':'Totaal zakgeld'} · ${eur(Math.abs(total))}</strong></p>
    <details><summary>Opbouw overige reserveringen</summary>
      <p>Overige vaste lasten · ${eur(otherFixed)}<br>Budgetten · ${eur(plan.budgetReserve)}<br>Geplande spaarinleg · ${eur(plan.savingsReserve)}<br>Meetellende gezamenlijke inkomsten · ${deduction(jointIncome)}</p>
    </details>
  </div>`;
}

export function allowanceShare(amount,distribution){
  const total=distribution.reduce((sum,value)=>sum+value,0);
  return total>0&&distribution.every(value=>value>=0)?amount/total*100:null;
}
export function forecastPeriod(p){
  if(!p?.horizon?.endDate)return `Prognoseperiode onbekend${p?` · ${status(p.status)}`:''}`;
  const dated=value=>new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z'));
  const start=p.displayStartDate || p.asOfDate;
  const from=start.slice(0,4)===p.horizon.endDate.slice(0,4)?date(start):dated(start);
  return `${from} – ${dated(p.horizon.endDate)} · ${p.horizon.kind==='allowance-window'?'Zakgeldprognose tot einde maand':['manual','month-limit'].includes(p.horizon.kind)?'Einddatum inbegrepen':p.horizon.boundary==='end-of-day'?'Tot volgend salaris · Einddatum inbegrepen':'Tot vóór volgend salaris'}`;
}
export function pointMeaning(events,isMinimum,historical=false){
  const income=events.some(e=>e.amountCents>0),expense=events.some(e=>e.amountCents<0);
  return {income,expense,isMinimum,label:[isMinimum?(historical?'Laagste bekende saldo':'Laagste prognose'):'',income?'Inkomst':'',expense?'Uitgave':'',!income&&!expense?'Saldopunt zonder concrete betaling':''].filter(Boolean).join(' · ')};
}
export function horizonEnd(filter,today,custom){
  if(filter==='salary')return undefined;
  if(filter==='7'||filter==='14')return shiftLiquidityDay(today,Number(filter)-1);
  if(filter==='month'){const d=new Date(today+'T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+1,0);return d.toISOString().slice(0,10);}
  return custom || undefined;
}
export const horizonStart=(filter,today)=>filter==='month'?today.slice(0,7)+'-01':today;
export function dashboardPeriod({month,today,filter='month',custom=''}){
  const first=month+'-01',last=horizonEnd('month',first);
  const anchor=today.slice(0,7)===month?today:first;
  const startDate=filter==='month'?first:anchor;
  if(filter==='custom'&&(!/^\d{4}-\d{2}-\d{2}$/.test(custom)||custom<startDate||custom>last||new Date(custom+'T12:00:00Z').toISOString().slice(0,10)!==custom))throw new Error('Kies een einddatum binnen de geselecteerde maand, vanaf '+date(startDate)+'.');
  const endDate=filter==='salary'?undefined:filter==='month'?last:filter==='custom'?custom:[horizonEnd(filter,anchor),last].sort()[0];
  return {startDate,endDate,currentCashBasis:true,salaryOnly:false,incomeOnly:filter==='salary',includeReceipt:filter==='salary',horizonReferenceDate:anchor,horizonLimitDate:filter==='salary'?undefined:last,minDate:anchor,maxDate:last};
}
// Unknown calendar days belong on the axis, but never become zero balances.
export function chartDays(p){
  if(!p?.horizon?.endDate)return [];
  const known=new Map(p.days.map(day=>[day.date,day])),days=[];
  const observed=new Map((p.reconciliations||[]).map(row=>[row.date,row.observedCents]));
  const current=p.chartObservation||p.currentBalance;
  if(current?.source==='external')observed.set(current.asOfDate,current.balanceCents);
  else if(current?.checkpoint)observed.set(current.checkpoint.asOfDate,current.checkpoint.amountCents);
  for(let date=p.displayStartDate || p.asOfDate;date<=p.horizon.endDate;date=shiftLiquidityDay(date,1)){
    const day=known.get(date)||{date,openingBalanceCents:null,expectedBalanceCents:null,mutationCents:null,eventIds:[]};
    const amount=observed.get(date)??day.observedBalanceCents;
    const measured=date<=p.asOfDate&&Number.isSafeInteger(amount);
    days.push({...day,measured,displayBalanceCents:measured?amount:day.expectedBalanceCents});
  }
  return days;
}
export function chartSegments(days,today){const index=days.findIndex(d=>d.date>=today);return {past:days.filter(d=>d.date<today),future:index<0?[]:days.slice(index)};}
export function primaryAccount(profiles,owner){
  const matches=profiles.filter(p=>p.status!=='archived'&&p.accountOwner===owner&&p.accountType==='payment'&&p.liquidity?.primaryForOwner);
  return matches.length===1?matches[0]:null;
}
// This list shows upcoming recurring plans; bank history stays in the chart.
function chartPaymentEvents(p){return (p?.events||[]).filter(e=>e.accountProfileId===p.accountProfileId&&['actual','provisional','planned'].includes(e.status)&&(p.displayStartDate?e.date>=p.displayStartDate:e.date>p.asOfDate)&&e.date<=p.horizon.endDate).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));}
export function paymentEvents(p){
  if(!p?.horizon?.endDate)return [];
  const start=p.displayStartDate||p.asOfDate.slice(0,7)+'-01';
  // A reconstructed chart and the forward reservation can describe the same occurrence.
  const paid=new Set((p.paidFixed||[]).filter(row=>!row.accountProfileId||row.accountProfileId===p.accountProfileId).map(row=>row.id));
  const open=new Map();
  for(const event of p.events||[]){
    if(event.accountProfileId!==p.accountProfileId||!['fixed','income','salary','allowance'].includes(event.type))continue;
    if(event.type==='fixed'&&paid.has(event.occurrenceId))continue;
    const overdue=event.warnings?.includes('overdue-unmatched-plan');
    const due=event.date||(overdue&&event.plannedDate);
    if(!due||due<start||due>p.horizon.endDate)continue;
    if(event.replacedBy?.length||event.status==='replaced'){
      open.set(event.id,null);
      continue;
    }
    if(open.get(event.id)===null)continue;
    if(event.status!=='planned'&&!(overdue&&event.status==='reservation'))continue;
    open.set(event.id,{...event,date:due});
  }
  return [...open.values()].filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
export function liquidityView(p){return {free:p.freeAfterObligationsCents??p.indicativeFreeAfterObligationsCents,indicative:p.freeAfterObligationsCents==null,savings:p.savingsGoalCents,balance:(p.externalCurrentBalance || p.currentBalance || p.opening).balanceCents,minimum:p.minimumBalanceCents,minimumDate:p.minimumDate,buffer:p.bufferCents};}
export function savingsNote(p){
  const s=p.softSavings;
  const planned=`<span data-p3-savings-plan>Gepland sparen: ${money(s?.goalCents??p.savingsGoalCents)}</span>`;
  if(!s||s.status==='none')return planned;
  if(s.status==='unknown')return planned+'<span data-p3-savings-unknown>Spaarruimte nog niet betrouwbaar vast te stellen.</span>';
  if(!s.remainingGoalCents)return planned+'<span>Spaardoel al gerealiseerd.</span>';
  const room=`<span data-p3-savings-room>Ruimte boven spaardoel: ${money(s.headroomCents)}</span>`;
  const warning=!s.warning?'':s.shortfallCents>0?'<span data-p3-savings-warning>Het spaardoel lijkt al niet volledig haalbaar. Extra uitgaven kunnen dit verder verlagen.</span>':`<span data-p3-savings-warning>Boven ${money(s.headroomCents)} extra uitgaven kan je geplande spaardoel in gevaar komen.</span>`;
  return planned+room+warning;
}
export function yearView(year,getMonth){
  const months=Array.from({length:12},(_,i)=>{const key=`${year}-${String(i+1).padStart(2,'0')}`;try{const m=getMonth(key);const values=[m.income?.total,m.fixedExpenses,m.variableExpenses?.total,m.savings];if(!values.every(Number.isFinite))return {key,missing:true};return {key,income:Math.round(values[0]*100),spent:Math.round((values[1]+values[2])*100),saving:Math.round(values[3]*100)};}catch{return {key,missing:true};}});
  const known=months.filter(m=>!m.missing),total=field=>known.length?known.reduce((sum,m)=>sum+m[field],0):null;
  return {months,count:known.length,income:total('income'),spent:total('spent'),saving:total('saving'),average:known.length?Math.round(total('spent')/known.length):null};
}
const head=(title,action='')=>`<div class="p3-head"><h2>${title}</h2>${action}</div>`;
const action=(name,label='Bekijk alles')=>`<button type="button" class="p3-link" data-p3-action="${name}">${label}<span aria-hidden="true"> ›</span></button>`;
const meter=(value,label)=>`<progress max="100" value="${Math.max(0,Math.min(100,value))}" aria-label="${escape(label)}"></progress>`;
const goalDateFormat=new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
function goalDate(value){
  const day=new Date(value+'T12:00:00Z');
  return Number.isFinite(day.getTime())?goalDateFormat.format(day):'';
}
function goalProgress(item){
  const percentage=Math.max(0,Math.min(100,item.voortgang*100));
  return `<span class="progress-track" aria-hidden="true"><span class="progress-fill" style="width:${percentage}%"></span></span>`;
}
export function mobileGoalRow(item,deps,favorite=true){
  const goal=item.doel,end=goalDate(goal.doeldatum);
  return `<button type="button" class="p3-favorite" ${favorite?'data-p3-action="favorite"':''} data-goal-id="${escape(goal.id)}">
    ${deps.goalIcon(goal)}
    <span class="p3-favorite-copy">
      <span class="p3-favorite-line"><strong>${escape(goal.naam||'Spaardoel')} <span aria-hidden="true">›</span></strong><span>${favorite&&deps.month?.()<deps.today?.()?.slice(0,7)?'Geplande inleg':'Inleg deze maand'}</span></span>
      <span class="p3-favorite-line"><span>${deps.eur(goal.algespaard)} / ${deps.eur(goal.doelbedrag)}</span><b class="${item.werkelijkeInleg>0?'':'is-zero'}">${item.werkelijkeInleg==null?'—':deps.eur(item.werkelijkeInleg)}</b></span>
      ${goalProgress(item)}
      ${end?`<span class="p3-favorite-meta"><time datetime="${escape(goal.doeldatum)}">${end}</time>${item.benodigdPerMaand==null?'':`<span>Nodig per maand ${deps.eur(item.benodigdPerMaand)}</span>`}</span>`:''}
    </span>
  </button>`;
}
// Alleen de zichtbare rijen bepalen de lijsthoogte, ook bij meerregelige tekst.
export function dashboardRows(rows,limit){
  if(rows.length<=limit)return rows.join('');
  return rows.slice(0,limit).join('')+'<div class="p3-more-rows">'+rows.slice(limit).join('')+'</div>';
}
function favoritesHtml(items,deps,mobile){
  const actionLink=action('goals',mobile?'Bekijk alles':'Bekijk alle spaardoelen');
  const title=(mobile?deps.iconSvg('piggy'):'')+'Favoriete spaardoelen';
  const rows=mobile?items.map(item=>mobileGoalRow(item,deps)):items.slice(0,2).map(({doel,voortgang})=>
    `<div class="p3-goal">${deps.goalIcon(doel)}<div><strong>${escape(doel.naam)}</strong><span>${deps.eur(doel.algespaard)} van ${deps.eur(doel.doelbedrag)}</span>${meter(voortgang*100,doel.naam)}</div><span aria-hidden="true">›</span></div>`);
  const list=dashboardRows(rows,3);
  return `<section class="p3-goals">${head(title,mobile?actionLink:'')}<div class="p3-goal-list">${list||'<p class="p3-empty">Nog geen favoriete spaardoelen.</p>'}</div>${mobile?'':actionLink}</section>`;
}
function goalDetailsHtml(item,deps){
  const goal=item.doel,eur=deps.eur,end=goalDate(goal.doeldatum);
  const line=(label,value)=>`<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`;
  const children=(goal.subdoelen||[]).map(child=>line(child.naam||'Subdoel',eur(child.gespaard)+' / '+eur(child.doelbedrag))).join('');
  return `<div class="u3-admin-head"><h2 id="favoriteTitle">${escape(goal.naam||'Spaardoel')}</h2><button type="button" class="text-button" data-u3-close>Sluiten</button></div>
    <div class="p3-favorite-total">${deps.goalIcon(goal)}<strong>${eur(goal.algespaard)}</strong><span>van ${eur(goal.doelbedrag)}</span>${goalProgress(item)}</div>
    ${item.onvoldoendeVasteInleg?'<p class="u2-warning">Er is deze maand onvoldoende spaargeld voor alle vaste inleggen.</p>':''}
    <dl>
      ${line(deps.month()<deps.today().slice(0,7)?'Geplande inleg':'Inleg deze maand',eur(item.werkelijkeInleg))}
      ${line('Vaste inleg',eur(Number(goal.vasteInleg)||0))}
      ${line('Einddatum',end||'Geen einddatum')}
      ${item.benodigdPerMaand==null?'':line('Nodig per maand',eur(item.benodigdPerMaand))}
      ${line('Nog te sparen',eur(item.nogTeGaan))}
    </dl>
    ${children?`<h3>Subdoelen</h3><dl>${children}</dl>`:''}
    <button type="button" class="ghost" data-edit-favorite>${deps.iconSvg('edit')} Bewerken</button>`;
}
const budgetPercent=new Intl.NumberFormat('nl-NL',{style:'percent',maximumFractionDigits:1});
export function budgetRowsHtml(usage,deps,editing=false){
  if(!usage)return '';
  const row=({id,label,amount,budget})=>{
    const ratio=deps.budgetStatus(amount,budget).ratio;
    const value=budget>0?budgetPercent.format(ratio):'';
    const width=Math.min(100,Math.max(0,ratio*100));
    const amounts=budget>0?`${deps.eur(amount)} / ${deps.eur(budget)}`:deps.eur(amount);
    return `<button type="button" class="p3-budget-row${ratio>1?' is-over':''}" ${editing?'data-variable-edit':'data-p3-action="budget"'} data-budget-id="${escape(id)}" data-category="${escape(label)}">
      <span class="p3-budget-icon" aria-hidden="true">${deps.iconSvg(budget==null?'more':deps.categoryIconName(label))}</span>
      <span class="p3-budget-copy">
        <span class="p3-budget-line"><span>${escape(label)}</span><strong>${amounts}</strong></span>
        ${value?`<span class="progress-track" aria-hidden="true"><span class="progress-fill" style="width:${width}%"></span></span>`:''}
      </span>
      ${value?`<span class="p3-percent">${value}</span>`:''}
    </button>`;
  };
  const rows=usage.rows.map(row);
  if(usage.unassignedAmount!=null)rows.push(row({label:'Ongecategoriseerd',amount:usage.unassignedAmount}));
  return (editing?rows.join(''):dashboardRows(rows,4))||'<p class="p3-empty">Nog geen budgetten voor deze maand.</p>';
}
function paymentsHead(iconSvg,mobile){
  return mobile?head(`<button type="button" class="p3-all-payments" data-p3-action="payments">${iconSvg('calendar')}Komende betalingen</button>`,action('fixed','Vaste lasten')):
    head('Komende betalingen',action('payments','Bekijk alles'));
}
function paymentsHtml(p,deps){
  const mobile=matchMedia('(max-width:767px)').matches;
  return paymentEvents(p).map(e=>{
    const title=deps.eventLabel(e),open=deps.canOpenEvent(e);
    const icon=e.amountCents>0?'download':/energie|stroom/i.test(title)?'bolt':/zorg|verzekering/i.test(title)?'heart':/internet|simpel|mobiel/i.test(title)?'internet':'wallet';
    const [day,month]=date(e.date).split(' ');
    const category=mobile&&deps.paymentCategory(e);
    const subtitle=mobile?({fixed:category?'Vaste last '+category.toLocaleLowerCase('nl-NL'):'Vaste last',income:'Inkomsten',salary:'Inkomsten',allowance:e.amountCents>0?'Ontvangst':'Overboeking'})[e.type]:'Openstaand';
    const amount=mobile?money(Math.abs(e.amountCents)):(e.amountCents>0?'+ ':'')+money(e.amountCents);
    const row=`<time datetime="${e.date}"${e.date<p.asOfDate?' class="is-overdue"':''}>${mobile?`${day}<small>${month}</small>`:date(e.date)}</time>
      ${mobile?'':`<span class="p3-event-icon ${e.amountCents<0?'out':'in'}" aria-hidden="true">${deps.iconSvg(icon)}</span>`}
      <span class="p3-payment-copy"><strong>${escape(title)}</strong><small>${escape(subtitle)}${e.dateQuality==='estimated'?' · Geschat':''}</small></span>
      <strong class="${e.amountCents>0?'p3-positive':''}">${mobile?`<span class="sr-only">${e.amountCents<0?'Af':'Bij'} </span>`:''}${amount}</strong>`;
    return open?`<li><button type="button" class="p3-payment p3-payment-button" data-p3-event="${escape(e.id)}">${row}</button></li>`:`<li class="p3-payment">${row}</li>`;
  }).join('')||'<li class="p3-empty">Geen openstaande vaste betalingen of inkomsten binnen deze periode.</li>';
}
function chartMinimumHtml(day, historical, buffer){
  if(!day) return '';
  const balance = day.displayBalanceCents;
  const tone = balance < 0 ? 'negative' : balance < buffer ? 'low' : 'safe';
  const difference = balance - buffer;
  const comparison = difference === 0 ? 'Op buffer' : money(Math.abs(difference)) + (difference < 0 ? ' onder buffer' : ' boven buffer');
  return `<div class="p3-chart-minimum ${tone}">
    <span>${historical ? 'Laagste bekende saldo' : 'Laagste verwachte saldo'} · ${date(day.date)}</span>
    <strong>${money(balance)}</strong>
    <small>Buffer ${money(buffer)} · ${balance < 0 ? 'Negatief saldo' : comparison}</small>
  </div>`;
}
export function chartHtml(p,width=720,compact=false){
  width=Math.max(210,width);const plotStart=76,plotEnd=width-24;
  if(p&&!p.horizon.endDate)return '<p class="p3-empty">Een betrouwbaar volgend salaris- of zakgeldmoment ontbreekt. Kies een andere periode of controleer de inkomensplanning bij Bankrekeningen.</p>';
  if(!p)return '<p class="p3-empty">Een bruikbaar beginsaldo ontbreekt. Stel een saldo-ijkpunt in.</p>';
  const days=chartDays(p),known=days.filter(d=>Number.isSafeInteger(d.displayBalanceCents)),values=known.map(d=>d.displayBalanceCents),lo=Math.min(0,p.bufferCents,...values),hi=Math.max(p.bufferCents,...values,100),range=hi-lo||1;
  const chartHeight=compact?(known.length?166:38):width>=440?205:245,baseline=chartHeight-(compact?28:40);
  const x=i=>plotStart+i*(plotEnd-plotStart)/Math.max(1,days.length-1),y=v=>baseline-12-(v-lo)/range*(baseline-44);
  const segments=chartSegments(known,p.asOfDate),pathFor=rows=>rows.map((d,i)=>`${i?'L':'M'}${x(days.indexOf(d)).toFixed(2)},${y(d.displayBalanceCents).toFixed(2)}`).join(' ');
  const segment=(rows,kind)=>{if(!rows.length)return '';const lineRows=kind==='history'&&segments.future.length?[...rows,segments.future[0]]:rows;const path=pathFor(lineRows),from=x(days.indexOf(lineRows[0])),to=x(days.indexOf(lineRows.at(-1)));return `<path d="${path} L${to},${y(0)} L${from},${y(0)} Z" class="p3-area p3-${kind}"/><path d="${path}" class="p3-line p3-${kind}" data-from="${rows[0].date}" data-to="${rows.at(-1).date}"/>`;};
  const todayIndex=days.findIndex(d=>d.date===p.asOfDate),today=segments.past.length&&todayIndex>=0?`<line class="p3-today" x1="${x(todayIndex)}" x2="${x(todayIndex)}" y1="28" y2="${baseline}"/><text class="p3-today-label" x="${Math.max(plotStart,Math.min(plotEnd-48,x(todayIndex)+5))}" y="20">Vandaag</text>`:'';
  const divisions = compact ? 2 : 3;
  const ticks = Array.from({length:divisions+1}, (_,i)=>lo+range*i/divisions)
    .filter(v=>Math.abs(y(v)-y(0)) >= 16)
    .map(v=>{
      const yy = y(v);
      const label = money(range < 1000 ? Math.round(v) : Math.round(v/100)*100).replace(',00','');
      return `<line x1="${plotStart}" x2="${plotEnd}" y1="${yy}" y2="${yy}" class="p3-gridline"/><text x="${plotStart-5}" y="${yy+4}" text-anchor="end">${label}</text>`;
    }).join('');
  const zero = `<line class="p3-zero-line" x1="${plotStart}" x2="${plotEnd}" y1="${y(0)}" y2="${y(0)}"/><text x="${plotStart-5}" y="${y(0)+4}" text-anchor="end">€ 0</text>`;
  const buffer = p.bufferCents > 0 ? `<line x1="${plotStart}" x2="${plotEnd}" y1="${y(p.bufferCents)}" y2="${y(p.bufferCents)}" class="p3-buffer-line"/>` : '';
  const labels=[...new Set([0,Math.floor((days.length-1)/2),days.length-1])].map(i=>`<text x="${x(i)}" y="${chartHeight-11}" text-anchor="${i===0?'start':i===days.length-1?'end':'middle'}">${date(days[i].date)}</text>`).join('');
  const historical = p.horizon.endDate < p.asOfDate;
  const minimum = (historical ? segments.past : segments.future).reduce((lowest,day)=>!lowest||day.displayBalanceCents<lowest.displayBalanceCents?day:lowest,null);
  const minimumDate = minimum?.date;
  const events=chartPaymentEvents(p),points=days.map((d,i)=>({d,i,events:events.filter(e=>e.date===d.date)})).filter(({d,i,events})=>Number.isSafeInteger(d.displayBalanceCents)&&(events.length||d.date===minimumDate||d===known[0]||i===days.length-1));
  const markers=points.map(({d,i,events})=>{
    const meaning=pointMeaning(events,d.date===minimumDate,historical),cx=x(i),cy=y(d.displayBalanceCents);
    const dot=meaning.income?'p3-income':meaning.expense?'p3-expense':'p3-neutral';
    // Bij kleine saldi wijst de ruit naar het exacte lijnpunt zonder door nul te steken.
    const nearZero = meaning.isMinimum && Math.abs(cy-y(0)) < 10;
    const markerY = nearZero ? cy + (d.displayBalanceCents < 0 ? 11 : -11) : cy;
    const pointer = nearZero
      ? `<line class="p3-min-pointer" x1="${cx}" x2="${cx}" y1="${cy}" y2="${markerY}"/>`
      : '';
    const diamond = meaning.isMinimum
      ? `<rect class="p3-min" x="${cx-4}" y="${markerY-4}" width="8" height="8" rx="1" transform="rotate(45 ${cx} ${markerY})"/>`
      : '';
    return `<g role="button" tabindex="0" data-p3-point="${d.date}" aria-label="${meaning.isMinimum?'Minimum · ':''}${date(d.date)}: ${money(d.displayBalanceCents)} · ${meaning.label}" aria-pressed="false"><circle class="p3-hit" cx="${cx}" cy="${cy}" r="22" fill="transparent"/>${pointer}${diamond}<circle cx="${cx}" cy="${markerY}" r="${meaning.isMinimum?2:4}" class="${dot}"/>${meaning.income&&meaning.expense?`<circle cx="${cx}" cy="${markerY}" r="8" class="p3-mixed"/>`:''}${meaning.isMinimum&&!compact?`<text class="p3-min-label" x="${Math.max(plotStart,Math.min(plotEnd-6,cx))}" y="${Math.max(15,Math.min(cy,markerY)-16)}" text-anchor="${cx>(plotStart+plotEnd)/2?'end':'start'}">Minimum · ${date(d.date)}</text>`:''}</g>`;
  }).join('');
  const unknown=days.filter(d=>!Number.isSafeInteger(d.displayBalanceCents));
  const gap=unknown.length?`<p class="p3-caption" data-p3-unknown-days>${date(unknown[0].date)} – ${date(unknown.at(-1).date)}: saldo onbekend.<span class="p3-wide"> Een bruikbaar beginsaldo ontbreekt voor deze dagen; de lijn begint bij het eerste bekende saldo.</span></p>`:'';
  return `<div class="p3-chart">${gap}<svg viewBox="0 0 ${width} ${chartHeight}" role="group" aria-label="Verwachte saldo-ontwikkeling; selecteer een dag voor bedragen en gebeurtenissen">${known.length?ticks+zero+buffer:''}${segment(segments.past,'history')}${segment(segments.future,'future')}${today}${markers}${labels}</svg>${chartMinimumHtml(minimum,historical,p.bufferCents)}<div class="p3-chart-legend">${segments.past.length?'<span class="p3-history-key p3-wide"><i aria-hidden="true">━</i> Verstreken dagen</span>':''}<span class="p3-wide">━ Vandaag en toekomst</span><span class="p3-mobile">━ Saldo</span><span class="p3-income-key">● Inkomsten</span><span class="p3-expense-key">● Uitgaven</span><span>◇ Minimum</span>${buffer?'<span class="p3-buffer-key">┄ Buffer</span>':''}</div><div class="p3-chart-controls"><label class="p3-day-select">Bekijk een dag <select data-p3-day aria-label="Dag in saldo-ontwikkeling">${days.map(d=>`<option value="${d.date}">${date(d.date)}${Number.isSafeInteger(d.displayBalanceCents)?'':' · onbekend'}</option>`).join('')}</select></label><div class="p3-point-detail" data-p3-point-detail aria-live="polite" hidden></div></div></div>`;
}
const info=(key,title,content,buttonLabel='ⓘ')=>`<button type="button" class="p3-info-button" data-p3-info="${key}" aria-label="Uitleg over ${escape(title)}" aria-controls="p3-info-${key}" aria-expanded="false">${buttonLabel}</button><div class="p3-info-popover" id="p3-info-${key}" popover="auto" role="dialog" aria-modal="false" aria-label="${escape(title)}" data-p3-info-panel="${key}"><div class="p3-info-heading"><strong>${title}</strong><button type="button" class="text-button small" data-p3-close-info="${key}" aria-label="Sluiten · uitleg over ${escape(title)}">Sluiten</button></div>${content}</div>`;
const savingDate=value=>value?new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z')):'maandultimo';
const calculationHelp=p=>{const s=p.monthEndSavings;return s?`${p.forecastNotice?`<p>${escape(p.forecastNotice)}</p>`:''}<p>Het maximaal over te boeken bedrag op ${savingDate(s.transferDate)}. Dit is geen geld dat vandaag vrij besteedbaar is.</p>${p.externalCurrentBalance?.source==='external'?'<p>De berekening gebruikt de laatst ontvangen ING-stand met de resterende planning en budgetten. Geïmporteerde bankboekingen worden niet opnieuw op die stand toegepast.</p>':'<p>De berekening gebruikt het vastgelegde saldo en de aanwezige transacties. Werk zelf je bank bij op de laatste dag van de maand. Onbevestigde bankdekking is informatief en houdt het bedrag niet tegen.</p>'}<p>Gepland sparen: ${money(s.plannedCents)}<br>Extra ruimte: ${money(s.extraCents)}</p><p>Verwacht eindsaldo: ${money(s.expectedEndBalanceCents)}<br>Nodig vanaf volgende maand: ${money(s.requiredOpeningCents)}<br>Inclusief ingestelde buffer: ${money(s.bufferCents??p.bufferCents)}.</p><p>Alleen de volledige volgende kalendermaand telt mee (tot en met ${date(s.assessmentEndDate)}). Salarissen en vaste lasten tellen op hun ingestelde betaaldatums. Budget vóór inkomen: ${money(s.budgetBeforeIncomeCents ?? 0)}. ${s.firstIncomeDate?`Eerste salaris of zakgeld: ${date(s.firstIncomeDate)}.`:'Geen eerste inkomensdag bekend; de budgetruimte wordt vanaf de 1e gereserveerd.'} ${(s.appliedBudgetBeforeIncomeCents ?? 0)<(s.budgetBeforeIncomeCents ?? 0)?`Het maandbudget is lager; toegepast: ${money(s.appliedBudgetBeforeIncomeCents)}.`:''} Dit bedrag is onderdeel van het variabele maandbudget en telt mee bij het benodigde beginsaldo op de 1e. Bij inkomen op de 1e is er geen voorafgaande budgetperiode. Het nog benodigde deel wordt vanaf de 1e meegerekend; de rest van het variabele maandbudget wordt alleen op de laatste kalenderdag afgetrokken. Concrete budgetbetalingen verlagen de resterende pot en tellen niet dubbel mee. De simulatie begint bij € 0; het benodigde beginsaldo is de ingestelde rekeningbuffer min de laagste cumulatieve kasstroom (inclusief het startpunt € 0). Veilig te sparen is het verwachte eindsaldo min dit beginsaldo, met minimaal € 0. De buffer telt precies één keer mee. De dagelijkse budgetspreiding voor Laagste prognose blijft ongewijzigd. Gepland sparen en Extra ruimte zijn alleen een vergelijking; de bestaande planning wordt niet automatisch gewijzigd.</p>`:'';};
function qualityHelp(p){
  const reasons=explainLiquidityReasons({...p,reasons:[...p.reasons,...(p.monthEndSavings?.reasons||[])]});
  return reasons.length?`<p>${status(p.status)}. De onderstaande punten zijn door de huidige prognose vastgesteld.</p>${reasons.map(r=>`<section data-p3-reason="${escape(r.code)}"><strong>${escape(r.problem)}</strong><p>${escape(r.why)}</p><p><b>Wat kun je doen?</b> ${escape(r.solution)}</p>${action(r.action,r.action==='balance'?'Saldo controleren':r.action==='payments'?'Betalingen bekijken':r.action==='data'?'Data & back-up openen':r.action==='accounts'?'Bankrekeningen openen':r.action==='budgets'?'Overzicht openen':'Prognose instellen')}<details><summary>Technische details</summary><p>${escape(r.detail)} (${escape(r.code)})</p></details></section>`).join('')}`:`<p>${status(p.status)}. Er zijn voor deze prognose geen aanvullende oorzaken gemeld. Een prognose blijft een verwachting; bedragen en betaalmomenten kunnen veranderen.</p>`;
}
export function bufferWarningHtml(w,label,iconSvg,saving){
  const month=saving?.month;
  if(!w||w.kind==='none')return '';
  const hard=w.kind==='hard',unknown=['unknown','uncertain'].includes(w.kind);
  const selected=hard?w.hard:w.inclusive;
  const outsideMonth=month && selected?.date && !selected.date.startsWith(month+'-');
  if(w.kind==='soft' && outsideMonth)return '';
  const when=outsideMonth ? savingDate(selected.date)+' '+selected.date.slice(0,4) : date(selected?.date);
  const fixed=hard && w.obligations?.some(e=>e.type==='fixed' && e.date<=selected.date);
  let conflict='';
  if(hard && selected.shortfallCents>0 && saving?.nextMonth && selected.date.startsWith(saving.nextMonth+'-')
    && (saving.safeCents ?? saving.indicativeCents)>0){
    conflict=saving.bufferCents!==w.bufferCents
      ? `Veilig te sparen rekent met ${money(saving.bufferCents)} buffer. Voor deze rekening geldt ${money(w.bufferCents)}.`
      : 'De spaarprognose en de buffercontrole spreken elkaar tegen. Controleer het startsaldo en de geplande betalingen.';
  }
  const title=unknown?'Buffer nog onzeker':`${hard?'':'Mogelijk '}${money(selected.shortfallCents)} onder buffer`;
  const cause=unknown?'Controleer openstaande verplichtingen':hard?(fixed?'Vaste lasten':'Zonder geschatte budgetuitgaven'):(w.uncertain?'Budgetuitgaven · verplichtingen onzeker':'Verwachte budgetuitgaven');
  const line=(name,value)=>`<div><dt>${name}</dt><dd>${value}</dd></div>`;
  const uncertain=w.uncertain?'<p>Er zijn onzekere of ongedateerde verplichtingen. Of alle vaste lasten gedekt zijn, is nog niet bevestigd.</p>':!hard&&!unknown?'<p>De vaste lasten en overige verplichtingen blijven volgens deze prognose boven de buffer.</p>':'';
  const obligations=(w.obligations||[]).slice(0,5).map(e=>`<li>${escape(label(e))} · ${date(e.date)} <strong>${money(-e.amountCents)}</strong></li>`).join('');
  const pending=(w.uncertainties||[]).map(e=>`<li>Onzeker: ${escape(label({...e,type:e.planningSourceId?'fixed':e.type}))} <strong>${money(e.amountCents)}</strong> · betaaldatum of afwikkeling onbekend</li>`).join('');
  return `<details class="p3-buffer-warning ${hard?'is-hard':'is-soft'}" data-p3-buffer-warning="${w.kind}"><summary aria-expanded="false"><span class="p3-buffer-icon" aria-hidden="true">${iconSvg(hard?'warning':'info')}</span><span class="p3-buffer-copy"><strong>${title}</strong><small>${cause}${selected?` · ${when}`:''}</small>${conflict?`<small data-p3-savings-conflict>${conflict}</small>`:''}</span><span class="p3-buffer-chevron" aria-hidden="true">⌄</span></summary><div class="p3-buffer-detail">${unknown?'':`<dl>${line('Minimum zonder geschatte budgetuitgaven',`${money(w.hard.balanceCents)} · ${date(w.hard.date)}`)}${line('Minimum inclusief budgetuitgaven',`${money(w.inclusive.balanceCents)} · ${date(w.inclusive.date)}`)}${line(`Zonder budget op ${date(w.inclusive.date)}`,money(w.hardBalanceAtInclusiveCents))}${line('Ingestelde buffer',money(w.bufferCents))}${line('Tekort zonder budgetuitgaven',money(w.hard.shortfallCents))}${line('Tekort inclusief budgetuitgaven',money(w.inclusive.shortfallCents))}${line(`Geschatte budgetuitgaven t/m ${date(w.inclusive.date)}`,money(w.budgetEffectCents))}${line(`Extra tekort door budget op ${date(w.inclusive.date)}`,money(w.additionalShortfallCents))}</dl><p>Budgetuitgaven zijn geschat en geen geplande bankafschrijving. De tekorten zijn twee vergelijkingen en worden niet bij elkaar opgeteld.</p>`}${uncertain}${obligations||pending?`<ul>${obligations}${(w.obligations||[]).length>5?`<li>En ${w.obligations.length-5} andere verplichtingen in deze periode.</li>`:''}${pending}</ul>`:''}</div></details>`;
}
export function bindBufferWarning(root,signal){
  root.addEventListener('toggle',e=>{
    if(e.target.matches?.('[data-p3-buffer-warning]'))e.target.querySelector('summary').setAttribute('aria-expanded',String(e.target.open));
  },{capture:true,...(signal?{signal}:{})});
}
function recapAction(iconSvg){
  return `<button type="button" class="p3-recap-link" data-p3-action="recap" aria-label="Bekijk maandrecap" hidden>${iconSvg('calendar')}<span class="p3-wide">Bekijk maandrecap</span><span class="p3-mobile">Maandrecap</span> <span aria-hidden="true">›</span></button>`;
}
export function loadingSkeleton(kind,label,rows=1){
  const line='<span class="skeleton-line" aria-hidden="true"></span>';
  return `<span class="ui-skeleton skeleton-${kind}" role="status"><span class="sr-only">${escape(label)}</span>${line.repeat(rows)}</span>`;
}

function balanceHtml(balance,iconSvg,bankMarkup='',hasRecap=false,pending=false,closingLabel=''){
  const balanceTime=new Intl.DateTimeFormat('nl-NL',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Amsterdam'});
  const type=balance?.balanceType==='expected'?'Verwacht banksaldo':balance?.balanceType==='available'?'Beschikbaar banksaldo':'Geboekt banksaldo';
  const fetchedAt=new Date(balance?.fetchedAt);
  const balanceSub=balance?.source==='external'
    ?`${type} · ${escape(balance.providerType)} · ${date(balance.asOfDate)}${Number.isFinite(fetchedAt.getTime())?' · opgehaald '+escape(balanceTime.format(fetchedAt)):''}`
    :`Reconstructie · ${status(balance?.status)}`;
  return `<div class="p3-savings-balance"><button type="button" data-p3-action="balance"><span>${closingLabel||'Huidig saldo'}</span><strong>${pending&&!balance?loadingSkeleton('amount','Saldo laden'):balance?.balanceCents==null?'Saldo onbekend':money(balance.balanceCents)}</strong><span class="p3-balance-arrow" aria-hidden="true">›</span></button><small class="${balance?.source==='external'||balance?.status==='confirmed'?'p3-extra':''}">${balance&&!closingLabel?balanceSub:''}</small><span class="p3-balance-sync" data-p3-balance-sync role="status" hidden></span>${hasRecap?recapAction(iconSvg):''}${bankMarkup?`<details class="p3-bank-detail"><summary>Bankstatus</summary>${bankMarkup}</details>`:''}</div>`;
}
function historicalOutlook(recap,iconSvg,bankMarkup,pending=false){
  const {balance,space,shortage}=recap?.savingsEstimate??recap?.savings??{};
  const planning=recap?.balanceStatus==='planning';
  const label=planning?'Planningssaldo':'Eindsaldo';
  const amount=shortage>0?shortage:space;
  const title=shortage>0?'Tekort bij maandafsluiting':'Historische spaarruimte';
  const detail=recap?.savingsEstimate?'Indicatie · gereconstrueerd':
    balance==null?'Eindsaldo niet bevestigd':space==null?'Planning niet te bevestigen':
    planning?'Op basis van de voorlopige bankstand':'Bij maandafsluiting';
  return `<section class="p3-savings-card">
    <div class="p3-savings-main"><div class="p3-savings-copy${space>0?'':' is-neutral'}">
      <h2><span class="p3-mobile">${iconSvg('piggy')}</span>${title}</h2>
      <strong class="p3-savings-amount">${pending?loadingSkeleton('amount','Maandafsluiting laden'):money(amount)}</strong>
      <span class="p3-savings-date">${pending?'':detail}</span>
    </div><img class="p3-savings-art" src="dashboard-house.webp" alt="" aria-hidden="true"></div>
    ${balanceHtml(pending?null:{balanceCents:balance},iconSvg,bankMarkup,true,pending,label)}
  </section>`;
}
function outlookHtml(p,profile,label,iconSvg,bankMarkup='',hasRecap=false,localBalance=null){
  if(!profile)return `<p class="p3-empty">Kies de primaire betaalrekening voor deze context. Er wordt geen willekeurige rekening gebruikt.</p>${action('accounts','Rekening instellen')}`;
  if(!p)return `<section class="p3-savings-card"><div class="p3-savings-main"><div class="p3-savings-copy is-neutral"><h2><span class="p3-mobile">${iconSvg('piggy')}</span>Veilig te sparen</h2><strong class="p3-savings-amount">${loadingSkeleton('amount','Vooruitblik laden')}</strong></div></div>${balanceHtml(localBalance,iconSvg,bankMarkup,hasRecap,true)}</section>`;
  const saving=p.monthEndSavings,amount=saving?.safeCents??saving?.indicativeCents??null;
  const balance=p.externalCurrentBalance || p.currentBalance || p.opening;
  const reasons=explainLiquidityReasons({reasons:(saving?.reasons||[]).filter(r=>r.severity==='incomplete')});
  return `<section class="p3-savings-card"><div class="p3-savings-main"><div class="p3-savings-copy${amount>0?'':' is-neutral'}"><h2><span class="p3-mobile">${iconSvg('piggy')}</span>Veilig te sparen</h2><strong class="p3-savings-amount">${amount===null?'—':money(amount)}</strong><span class="p3-savings-date${amount!==null&&saving.status!=='provisional'?' p3-extra':''}">${amount===null?'Bedrag niet vast te stellen':`Op ${savingDate(saving.transferDate)}${saving.status==='provisional'?' · Indicatie':''}`}</span>${info('free','Veilig te sparen',calculationHelp(p)+qualityHelp(p),'Bekijk berekening →')}</div><img class="p3-savings-art" src="dashboard-house.webp" alt="" aria-hidden="true"></div>${balanceHtml(balance,iconSvg,bankMarkup,hasRecap)}</section>${bufferWarningHtml(p.bufferWarning,label,iconSvg,saving)}${amount===null?`<div class="p3-warning" role="status">Spaarbedrag nog niet te berekenen.${reasons.length?`<ul>${reasons.map(r=>`<li>${escape(r.problem)} ${escape(r.solution)}</li>`).join('')}</ul>`:''}</div>`:''}<div class="p3-outlook-footer"><span class="p3-account-name">Rekening: ${escape(profile.name)}</span>${p.reasons.length?action('settings',p.reasons.some(r=>r.code==='missing-reliable-horizon')?'Salarisdatum instellen':'Prognose instellen'):''}</div>`;
}
function chartStatsHtml(p,iconSvg){
  if(!p)return '';
  const v=liquidityView(p);
  return `<div class="p3-chart-stat"><span class="p3-chart-stat-icon" aria-hidden="true">${iconSvg('download')}</span><span><small>Minimum tot volgend inkomen</small><strong>${money(v.minimum)}</strong></span>${info('minimum','Laagste saldo tot volgend inkomen',`<p>Het laagste verwachte saldo vanaf vandaag tot vlak vóór je volgende salaris- of zakgeldontvangst, inclusief je huidige saldo. Deze KPI verandert niet wanneer je de grafiekperiode wisselt.</p>${qualityHelp(p)}`)}</div><div class="p3-chart-stat"><span class="p3-chart-stat-icon" aria-hidden="true">${iconSvg('shield')}</span><span><small>Buffer</small><strong>${money(v.buffer)}</strong></span>${info('buffer','Buffer',`<p>De buffer is de veiligheidsmarge die je op deze rekening wilt houden. Veilig te sparen op maandultimo beschermt deze marge. Je buffer is geen aparte bankboeking.</p>${action('settings','Buffer instellen')}`)}</div>`;
}
function yearHtml(year,getMonth){
  const v=yearView(year,getMonth),max=Math.max(1,...v.months.filter(m=>!m.missing).flatMap(m=>[m.income,m.spent]));
  return `${head(`Jaaroverzicht ${year}`,`<label class="p3-year-select">Jaar <select data-p3-year>${Array.from({length:11},(_,i)=>year-5+i).map(y=>`<option ${y===year?'selected':''}>${y}</option>`).join('')}</select></label>`)}<p class="p3-caption">Huishouden · bestaande maandprojecties${v.count<12?` · Onvolledig: ${v.count} van 12 maanden beschikbaar`:''}. Open en toekomstige maanden zijn prognoses.</p><div class="p3-year-body"><div class="p3-year-kpis">${[['Totaal besteed',v.spent],['Totaal inkomen',v.income],['Totaal gespaard',v.saving],['Gemiddeld per maand',v.average]].map(([title,value])=>`<div><span>${title}</span><strong>${money(value)}</strong></div>`).join('')}</div><div class="p3-year-chart"><div class="p3-chart-legend"><span class="p3-year-income-key"><i aria-hidden="true">■</i> Inkomsten</span><span class="p3-year-expense-key"><i aria-hidden="true">■</i> Uitgaven</span></div><div class="p3-year-bars">${v.months.map(m=>`<div tabindex="0" role="img" aria-label="${m.key}: ${m.missing?'Niet beschikbaar':`inkomen ${money(m.income)}, uitgaven ${money(m.spent)}`}" title="${m.key}: ${m.missing?'Niet beschikbaar':`inkomen ${money(m.income)}, uitgaven ${money(m.spent)}`}"><div class="p3-bar-pair">${m.missing?'<span>—</span>':`<i style="height:${Math.max(0,m.income/max*100)}%"></i><i style="height:${Math.max(0,m.spent/max*100)}%"></i>`}</div><span>${new Intl.DateTimeFormat('nl-NL',{month:'short',timeZone:'UTC'}).format(new Date(m.key+'-01T12:00:00Z'))}</span></div>`).join('')}</div></div></div>`;
}
export function createDashboard(deps){
  let controller=null,chartObserver=null,chartFrame=0,recapTimer=0,selectedDay=null,lastChartWidth=0;
  let outlookBasis=null,chartMarkup='',lowerMarkup='';
  let generation=0,projection=null,filter='month',custom='',context='gezamenlijk',year=null,localPerson='dion',selectedMonth=null;
  try{const pref=JSON.parse(localStorage.getItem('finize-dashboard-context')||'null');if(['month','7','14','custom','salary'].includes(pref?.filter))filter=pref.filter;if(pref?.month===deps.month())custom=pref.custom || '';else filter='month';if(filter==='custom'){try{dashboardPeriod({month:deps.month(),today:deps.today(),filter,custom});}catch{custom='';filter='month';}}}catch{}
  function owner(){return deps.navigationContext().owner;}
  function savePreference(){try{localStorage.setItem('finize-dashboard-context',JSON.stringify({context,person:localPerson,filter,custom,month:deps.month()}));}catch{}}
  let lastSummary=null;
  function renderLower(root,data=deps.summary(owner())){
    const metrics=root.querySelector('[data-p3-metrics]');
    const showAllowance=owner()==='gezamenlijk';
    const metric=(action,title,amount)=>`<button type="button" data-p3-action="${action}"><span>${title} <span aria-hidden="true">›</span></span><strong>${Number.isFinite(amount)?deps.eur(amount):'—'}</strong></button>`;
    const figures=[
      data.income===null?'':metric('income','Inkomsten',data.mobileIncome),
      metric('expenses','Uitgaven',data.expenses),
      showAllowance?metric('distribution','Zakgeld',data.allowances.reduce((sum,row)=>sum+row.amount,0)):''
    ].join('');
    if(metrics.innerHTML!==figures)metrics.innerHTML=figures;
    const budgets=root.querySelector('[data-p3-budgets]');
    const usage=data.mobileBudgets;
    const total=root.querySelector('[data-budget-total]');
    const spent=usage?.rows.reduce((sum,row)=>sum+row.amount,usage.unassignedAmount??0);
    total.textContent=Number.isFinite(spent)&&Number.isFinite(data.budget)?`${deps.eur(spent)} / ${deps.eur(data.budget)}`:'';
    const budgetRows=budgetRowsHtml(usage,deps);
    if(budgets.innerHTML!==budgetRows)budgets.innerHTML=budgetRows;
    lastSummary=data;
    const favorites=data.goals.filter(g=>g.doel.favoriet);
    const help=showAllowance && !matchMedia('(max-width:767px)').matches?allowanceExplanation(data,deps.eur):'';
    const amount=showAllowance && data.explanation?.plan.allowance;
    const notice=amount && (amount.deficit || amount.adjusted) ? `<div class="u2-warning" role="status">
      <strong>${amount.deficit?'Tekort van '+deps.eur(amount.deficit):'Zakgeld aangepast'} · ${escape(data.explanation.month)}</strong>
      ${amount.deficit?'<span>Er is te weinig ruimte voor het vaste zakgeld en de geplande spaarinleg.</span>':''}
      ${data.explanation.editable?action('edit-allowance','Deze maand aanpassen'):''}
    </div>`:'';
    const markup=`${notice}<section class="p3-allowance">${head('Zakgeld',help?info('allowance','de zakgeldberekening',help):'')}${data.retainedJointIncome?`<p class="p3-caption" data-p3-retained-income>${deps.eur(data.retainedJointIncome)} inkomen blijft bij gezamenlijk.</p>`:''}<div class="p3-allowance-grid">${data.allowances.map(p=>{const share=allowanceShare(p.amount,data.allowanceDistribution);return `<div class="p3-allowance-row"><span>${escape(p.name)}</span><strong>${deps.eur(p.amount)}</strong><small>${share===null?'Verdeling niet beschikbaar':new Intl.NumberFormat('nl-NL',{maximumFractionDigits:1}).format(share)+'% van het zakgeld'}</small></div>`;}).join('')}</div>${action('allowance','Hoe is dit verdeeld?')}</section>${favoritesHtml(favorites,deps,matchMedia('(max-width:767px)').matches)}`;
    if(lowerMarkup===markup)return;
    const target=root.querySelector('[data-p3-summary]');
    target.innerHTML=markup;
    lowerMarkup=markup;
    if(deps.book?.()==='personal'&&!deps.hasHousehold())target.querySelector('.p3-allowance')?.remove();
  }
  function showDay(root,day){
    if(!projection){selectedDay=day;return;}
    const d=chartDays(projection).find(d=>d.date===day);if(!d)return;
    selectedDay=day;root.querySelectorAll('g[data-p3-point]').forEach(point=>point.setAttribute('aria-pressed',String(point.dataset.p3Point===day)));
    if(!root.querySelector('[data-p3-day]'))return;
    root.querySelector('[data-p3-day]').value=day;
    const detail=root.querySelector('[data-p3-point-detail]');detail.hidden=false;detail.removeAttribute('data-hover-detail');detail.removeAttribute('data-hover-tooltip');detail.removeAttribute('style');
    const signed=value=>(value>0?'+ ':'')+money(value);
    if(!Number.isSafeInteger(d.displayBalanceCents)){detail.innerHTML=`<div class="p3-detail-heading"><strong>${date(day)} ${day.slice(0,4)}</strong><button type="button" class="text-button small" data-p3-close-detail aria-label="Sluiten · datumdetails">Sluiten</button></div><p>Saldo onbekend: er is voor deze dag geen bruikbaar beginsaldo. Er wordt geen saldo teruggerekend uit een later ijkpunt.</p>${action('balance','Saldo controleren')}`;return;}
    const rows=projection.events.filter(e=>d.eventIds.includes(e.id));
    const replaced=e=>(e.replacedPlans || []).map(plan=>` (planning ${money(Math.abs(plan.amountCents))} vervangen)`).join('');
    detail.innerHTML=`<div class="p3-detail-heading"><strong>${date(day)} ${day.slice(0,4)}</strong><button type="button" class="text-button small" data-p3-close-detail aria-label="Sluiten · datumdetails">Sluiten</button></div>${d.measured?`<strong>Bekend saldo: ${money(d.displayBalanceCents)}</strong><details><summary>Onderliggende prognose</summary>`:''}<span>Berekend beginsaldo: ${money(d.openingBalanceCents)}</span><ul>${rows.map(e=>`<li>${escape(e.type==='balance-basis'?'Actuele saldobasis':e.type==='checkpoint'?'Handmatig saldo-ijkpunt':deps.eventLabel(e))}: <strong>${signed(e.amountCents)}</strong>${escape(replaced(e))} <span>(${e.type==='balance-basis'?'Aansluiting van historisch model op actueel saldo · alleen in deze grafiek':e.type==='checkpoint'?('Saldo ingesteld op '+money(e.observedBalanceCents)):e.type==='bank'?(e.status==='provisional'?'Voorlopig verwerkt · geboekt, nog nakijken':'Werkelijk'):e.type==='fixed'?'Geplande vaste last':e.type==='allowance'||e.type==='internal-transfer'?'Geplande interne overboeking':'Geplande inkomsten'})</span></li>`).join('')||(d.estimatedBudgetCents?'':'<li>Geen mutaties</li>')}${d.estimatedBudgetCents?`<li>Geschatte resterende budgetuitgaven: <strong>${signed(-d.estimatedBudgetCents)}</strong></li>`:''}</ul><span>Totaal mutaties: ${signed(d.mutationCents)}</span><strong>Berekend eindsaldo: ${money(d.expectedBalanceCents)}</strong><span>${d.checkpointId?'Saldo-ijkpunt aan het einde van deze dag · beginsaldo onbekend':'Berekend uit planning en beschikbare bankboekingen'} · ${status(projection.status)}</span>${d.measured?'</details>':''}`;
  }
  function chartDay(e,touch=null){
    const svg=e.target.closest('[data-p3-chart] svg');
    if(!svg||!projection)return;
    const point=e.target.closest('[data-p3-point]');
    if(point&&!touch&&!e.target.matches('.p3-hit'))return point.dataset.p3Point;
    if(point&&e.type==='click'&&!e.detail)return point.dataset.p3Point;
    const transform=svg.getScreenCTM();
    if(!transform)return;
    const {clientX,clientY}=touch||e;
    const {x,y}=new DOMPoint(clientX,clientY).matrixTransform(transform.inverse());
    // Transparent 44px targets overlap on a dense chart. Resolve by distance,
    // independent of SVG drawing order. Keep the whole time axis selectable.
    if(point&&e.target.matches('.p3-hit')){
      let nearest=point,distance=Infinity;
      for(const hit of svg.querySelectorAll('.p3-hit')){
        const dx=x-hit.cx.baseVal.value,dy=y-hit.cy.baseVal.value;
        const squared=dx*dx+dy*dy;
        if(squared<distance){distance=squared;nearest=hit.parentElement;}
      }
      return nearest.dataset.p3Point;
    }
    const days=chartDays(projection);
    const index=Math.round(Math.max(0,Math.min(1,(x-76)/(svg.viewBox.baseVal.width-100)))*(days.length-1));
    return days[index]?.date;
  }
  function unmount(){
    ++generation;controller?.abort();clearTimeout(recapTimer);chartObserver?.disconnect();chartObserver=null;lastSummary=null;
    if(chartFrame)cancelAnimationFrame(chartFrame);chartFrame=0;lastChartWidth=0;projection=null;outlookBasis=null;chartMarkup='';lowerMarkup='';
  }
  function drawChart(root,force=false){
    const host=root.querySelector('[data-p3-chart]');
    if(!host||!root.isConnected||!projection)return;
    const width=host.getBoundingClientRect().width;
    if(width<=0||!force&&Math.abs(width-lastChartWidth)<.5)return;
    const focused=document.activeElement,focusDay=host.contains(focused)?focused.dataset?.p3Point:null;
    const focusSelect=host.contains(focused)&&focused.matches('[data-p3-day]');
    lastChartWidth=width;
    const html=chartHtml(projection,width,matchMedia('(max-width:767px)').matches);
    if(chartMarkup===html){
      if(selectedDay&&host.querySelector('[data-p3-point-detail]')?.hidden)showDay(root,selectedDay);
      return;
    }
    host.innerHTML=html;chartMarkup=html;
    const days=chartDays(projection);if(days.some(day=>day.date===selectedDay))showDay(root,selectedDay);
    if(focusDay)[...host.querySelectorAll('[data-p3-point]')].find(point=>point.dataset.p3Point===focusDay)?.focus({preventScroll:true});
    else if(focusSelect)host.querySelector('[data-p3-day]')?.focus({preventScroll:true});
  }
  function observeChart(root){
    const schedule=()=>{if(chartFrame)return;chartFrame=requestAnimationFrame(()=>{chartFrame=0;drawChart(root);});};
    if(typeof ResizeObserver==='function'){chartObserver=new ResizeObserver(schedule);chartObserver.observe(root.querySelector('[data-p3-chart]'));}
    else window.addEventListener('resize',schedule,{signal:controller.signal});
  }
  function updateRecapLink(root) {
    clearTimeout(recapTimer);
    const button=root.querySelector('[data-p3-action="recap"]');
    if(!button)return;
    button.hidden=!recapAvailable(deps.month());
    if(button.hidden)recapTimer=setTimeout(()=>updateRecapLink(root),60000-Date.now()%60000+25);
  }
  function showOutlookError(root,message,profile=primaryAccount(deps.profiles(),owner())){
    const outlook=root.querySelector('[data-p3-outlook-content]');
    outlook.innerHTML=message;
    if(profile&&deps.recap){
      outlook.insertAdjacentHTML('beforeend',`<section class="p3-savings-card p3-recap-fallback">
        <div class="p3-savings-balance"><button type="button" data-p3-action="balance">
        <span>Huidig saldo</span><strong>Open saldobeheer</strong><span class="p3-balance-arrow" aria-hidden="true">›</span>
        </button>${recapAction(deps.iconSvg)}</div></section>`);
    }
    updateRecapLink(root);
  }
  function updateOutlook(outlook,html){
    const template=document.createElement('template');
    template.innerHTML=html;
    const card=outlook.firstElementChild,next=template.content.firstElementChild;
    const balance=card?.querySelector('.p3-savings-balance'),nextBalance=next?.querySelector('.p3-savings-balance');
    if(!balance||!nextBalance){outlook.replaceChildren(template.content);return;}
    const main=card.querySelector('.p3-savings-main'),nextMain=next.querySelector('.p3-savings-main');
    const panel=main?.querySelector('#p3-info-free'),nextPanel=nextMain?.querySelector('#p3-info-free');
    if(panel&&nextPanel){
      main.querySelector('.p3-savings-copy').className=nextMain.querySelector('.p3-savings-copy').className;
      for(const selector of ['.p3-savings-amount','.p3-savings-date']){
        const target=main.querySelector(selector),source=nextMain.querySelector(selector);
        target.className=source.className;
        if(target.textContent!==source.textContent)target.textContent=source.textContent;
        if(target.dataset.beforeBankUpdate!==undefined)target.dataset.beforeBankUpdate=source.textContent;
      }
      if(panel.innerHTML!==nextPanel.innerHTML)panel.innerHTML=nextPanel.innerHTML;
    }else if(main?.outerHTML!==nextMain?.outerHTML){
      main?.remove();
      if(nextMain)card.prepend(nextMain);
    }
    patchBalance(balance,nextBalance);
    for(const selector of ['[data-p3-buffer-warning]','.p3-warning','.p3-outlook-footer']){
      const current=outlook.querySelector(':scope > '+selector),incoming=template.content.querySelector(selector);
      if(!incoming){current?.remove();continue;}
      if(current?.open&&current.dataset.p3BufferWarning===incoming.dataset.p3BufferWarning)incoming.open=true;
      if(current?.outerHTML===incoming.outerHTML)continue;
      if(current)current.replaceWith(incoming);
      else if(selector==='.p3-outlook-footer')outlook.append(incoming);
      else if(selector==='.p3-warning')outlook.insertBefore(incoming,outlook.querySelector(':scope > .p3-outlook-footer'));
      else card.after(incoming);
    }
  }
  function patchBalance(section,next){
    for(const selector of ['button[data-p3-action="balance"] span:first-child','button[data-p3-action="balance"] strong',':scope > small']){
      const current=section.querySelector(selector),incoming=next.querySelector(selector);
      if(current&&incoming)current.className=incoming.className;
      if(current&&incoming&&current.innerHTML!==incoming.innerHTML)current.replaceChildren(...incoming.childNodes);
    }
    for(const selector of ['[data-p3-action="recap"]','.p3-bank-detail']){
      const current=section.querySelector(selector),incoming=next.querySelector(selector);
      if(!current&&incoming)section.append(incoming);
      if(current&&!incoming)current.remove();
    }
  }
  function updateBankSync(root,profile=primaryAccount(deps.profiles(),owner())){
    const icon=root.querySelector('[data-p3-balance-sync]');
    if(!icon)return;
    const preview=profile&&deps.latestBankObservations?.(profile.id);
    const latest=preview&&deps.localBalance(profile.id,deps.today(),preview);
    if(latest&&deps.month()>=deps.today().slice(0,7)){
      const host=icon.closest('.p3-savings-balance');
      const next=document.createElement('template');
      next.innerHTML=balanceHtml(latest,deps.iconSvg,deps.bankMarkup?.(profile)||'',!!deps.recap);
      patchBalance(host,next.content.firstElementChild);
      if(projection?.accountProfileId===profile.id&&latest.asOfDate===projection.asOfDate){
        projection={...projection,chartObservation:latest};
        drawChart(root,true);
      }
    }
    const status=root.querySelector('.account-bank')?null:profile&&deps.bankSyncStatus?.(profile.id);
    const savingStatus = root.querySelector('.p3-savings-date');
    if(savingStatus){
      const message = status === 'refreshing' ? ' · Bankgegevens worden bijgewerkt' :
        status === 'failed' ? ' · Bankgegevens konden niet volledig worden bijgewerkt' : '';
      savingStatus.classList.toggle("has-bank-message",!!message);
      const original = savingStatus.dataset.beforeBankUpdate ?? savingStatus.textContent;
      savingStatus.dataset.beforeBankUpdate = original;
      if(savingStatus.textContent !== original+message) savingStatus.textContent = original+message;
    }
    const message=status==='refreshing'?'Banksaldo wordt bijgewerkt':status==='failed'?'Banksaldo kon niet opnieuw worden bevestigd':'';
    if(icon.getAttribute('aria-label')!==message){
      icon.setAttribute('aria-label',message);
      icon.title=message;
      icon.textContent=status==='failed'?'Niet opnieuw bevestigd':'';
    }
    icon.hidden=!message;
    icon.classList.toggle('is-syncing',status==='refreshing');
  }
  function showBudgetNotice(root,profile,month,scope,proposal){
    const host=root.querySelector('[data-p3-budget-proposal]');
    if(!host)return;
    const visible=profile&&month===deps.today().slice(0,7)&&proposal?.significant&&!budgetProposalDismissed(scope,profile,month,proposal);
    host.hidden=!visible;
    if(!visible){host.replaceChildren();return;}
    host.innerHTML=`<strong>Budget vóór inkomen: nieuw voorstel</strong><p class="p3-caption">Op basis van de laatste drie volledige maanden: ${money(proposal.proposedCents)} in plaats van ${money(proposal.currentCents)}.</p><div class="bank-account-actions">${action('settings','Bekijk voorstel')}<button type="button" class="p3-link" data-p3-dismiss-budget>Niet nu</button></div>`;
    host.querySelector('[data-p3-dismiss-budget]').onclick=()=>{dismissBudgetProposal(scope,profile,month,proposal);host.hidden=true;host.replaceChildren();};
  }
  async function load(root,retry=0,refresh=false){
    const token=++generation;
    if(!refresh)projection=null;
    const profile=primaryAccount(deps.profiles(),owner());
    const outlook=root.querySelector('[data-p3-outlook-content]');
    const error=root.querySelector('[data-p3-projection-error]');
    const chart=root.querySelector('[data-p3-chart]');
    const stats=root.querySelector('[data-p3-chart-stats]');
    const payments=root.querySelector('[data-p3-payments]');
    const periodLabel=root.querySelector('[data-p3-period]');
    const asOfDate=deps.today(),month=deps.month(),candidate=deps.state(),scope=deps.scope(),balanceBasis=deps.balanceBasis();
    const historical=profile&&month<asOfDate.slice(0,7);
    const initialProposal=profile&&month===asOfDate.slice(0,7)&&!deps.hasPreview?.()?deps.budgetProposal?.(profile,month):null;
    showBudgetNotice(root,profile,month,scope,initialProposal);
    const keepView=refresh&&profile&&outlookBasis?.accountProfileId===profile.id&&outlookBasis.scope===scope
      &&outlookBasis.month===month&&outlookBasis.asOfDate===asOfDate;
    if(keepView)error.textContent='Prognose wordt bijgewerkt. De getoonde bedragen kunnen nog afwijken.';
    const retain=profile&&outlookBasis?.state===candidate&&outlookBasis?.accountProfileId===profile.id
      &&outlookBasis.scope===scope&&outlookBasis.month===month&&outlookBasis.asOfDate===asOfDate&&outlookBasis.balanceBasis===balanceBasis;
    const key=!historical&&profile&&{scope,accountProfileId:profile.id,month,kind:'dashboard',
      variant:deps.projectionVariant?.(owner(),asOfDate,filter,custom)||JSON.stringify([owner(),asOfDate,filter,custom])};
    const current=()=>token===generation&&root.isConnected&&deps.scope()===scope&&deps.month()===month;
    if(!retain&&!keepView){
      outlookBasis=null;
      const local=profile&&deps.localBalance?.(profile.id,asOfDate);
      updateOutlook(outlook,historical?historicalOutlook(null,deps.iconSvg,'',true):outlookHtml(null,profile,deps.eventLabel,deps.iconSvg,'',!!deps.recap,local));
      updateRecapLink(root);
      stats.replaceChildren();
    }
    if(!keepView){
      error.textContent='';
      chartMarkup='';
      lastChartWidth=0;
      chart.innerHTML=loadingSkeleton('chart','Saldo-ontwikkeling laden');
      payments.innerHTML='<li>'+loadingSkeleton('rows','Betalingen laden',4)+'</li>';
      periodLabel.textContent='Prognoseperiode laden…';
    }
    function failed(message){
      error.textContent=message;
      if(keepView)return;
      if(outlook.querySelector('.ui-skeleton')){
        outlook.querySelector('.p3-savings-main')?.replaceChildren();
        const balance=outlook.querySelector('.p3-savings-balance strong .ui-skeleton');
        if(balance)balance.replaceWith('Saldo onbekend');
      }
      for(const field of root.querySelectorAll('[data-p3-metrics],[data-p3-budgets],[data-p3-summary]')){
        if(field.querySelector('.ui-skeleton'))field.replaceChildren();
      }
      periodLabel.textContent=forecastPeriod(null);
      chart.innerHTML=chartHtml(null);
      payments.innerHTML='<li class="p3-empty">Betalingen konden niet worden geladen.</li>';
    }
    if(key&&deps.readProjection&&!deps.latestBankObservations?.(profile.id)?.length){
      const recorded=await deps.readProjection(key).catch(()=>null);
      if(!current())return;
      if(recorded?.status==='verified'&&recorded.result&&candidate===deps.state()&&balanceBasis===deps.balanceBasis()){
        const {kpis,chart,summary}=recorded.result;
        projection={...chart,paidFixed:summary.paidFixed};
        outlookBasis={state:candidate,scope,accountProfileId:profile.id,month,asOfDate,balanceBasis,kpis};
        updateOutlook(outlook,outlookHtml(kpis,profile,deps.eventLabel,deps.iconSvg,deps.bankMarkup?.(profile)||'',!!deps.recap));
        updateRecapLink(root);
        updateBankSync(root,profile);
        deps.bindBank?.(outlook,profile);
        renderLower(root,summary);
        const nextStats=chartStatsHtml(kpis,deps.iconSvg);
        if(stats.innerHTML!==nextStats)stats.innerHTML=nextStats;
        error.textContent='';
        periodLabel.textContent=forecastPeriod(chart);
        drawChart(root,true);
        const nextPayments=paymentsHtml(projection,deps);
        if(payments.innerHTML!==nextPayments)payments.innerHTML=nextPayments;
        showBudgetNotice(root,profile,month,scope,deps.hasPreview?.()?recorded.result.budgetProposal:initialProposal);
        return;
      }
    }
    if(deps.hasPreview?.()){
      try{
        await deps.loadBook();
        if(current()){
          renderLower(root);
          return load(root,retry,refresh);
        }
      }catch(problem){
        if(current())failed(keepView
          ? 'Prognose niet bijgewerkt. De getoonde bedragen kunnen afwijken. Open het dashboard opnieuw.'
          : problem.message);
      }
      return;
    }
    const local=!historical&&keepView&&deps.localBalance?.(profile.id,asOfDate);
    if(local){
      const next=document.createElement('template');
      next.innerHTML=balanceHtml(local,deps.iconSvg,deps.bankMarkup?.(profile)||'',!!deps.recap);
      patchBalance(outlook.querySelector('.p3-savings-balance'),next.content.firstElementChild);
    }
    updateBankSync(root,profile);
    if(!profile){
      periodLabel.textContent=forecastPeriod(null);
      chart.innerHTML=chartHtml(null);
      payments.innerHTML='<li class="p3-empty">Stel eerst je rekening in.</li>';
      return;
    }
    try{
      const period=dashboardPeriod({month,today:asOfDate,filter,custom});
      const accountProfileId=profile.id;
      const showKpis=basis=>{
        outlookBasis=basis;
        const {kpis}=basis;
        const bank=deps.bankMarkup?.(profile)||'';
        updateOutlook(outlook,historical?historicalOutlook(basis.recap,deps.iconSvg,bank):
          outlookHtml(kpis,profile,deps.eventLabel,deps.iconSvg,bank,!!deps.recap));
        updateRecapLink(root);
        updateBankSync(root,profile);
        const nextStats=chartStatsHtml(kpis,deps.iconSvg);
        if(stats.innerHTML!==nextStats)stats.innerHTML=nextStats;
        deps.bindBank?.(outlook,profile);
      };
      let basis=retain&&!refresh&&outlookBasis.dashboardImports?outlookBasis:null;
      if(!basis){
        const projectionInput=key&&await deps.captureProjectionInput?.().catch(()=>null);
        const imports=projectionInput?.imports??await deps.readImports();
        if(!current())return;
        if(candidate!==deps.state()||balanceBasis!==deps.balanceBasis()){
          if(retry<1)return load(root,retry+1,refresh);
          throw new Error('De gegevens wijzigden tijdens het laden.');
        }
        const balance=deps.selectBalance(accountProfileId,asOfDate,imports);
        const dashboardImports={state:candidate,imports,accountProfileId,asOfDate,balance,forecasts:new Map()};
        if(balance&&!historical){
          const host=outlook.querySelector('.p3-savings-balance');
          const next=document.createElement('template');
          next.innerHTML=balanceHtml(balance,deps.iconSvg,deps.bankMarkup?.(profile)||'',!!deps.recap);
          if(host)patchBalance(host,next.content.firstElementChild);
          updateRecapLink(root);
          await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
          if(!current())return;
        }
        const recap=historical?await deps.recap(profile,month,new Date(),{readOnly:true}):null;
        const kpis=historical?null:await deps.project({accountProfileId,asOfDate,incomeKpis:true,monthEndSavingsMonth:month,withFinancialBasis:true,dashboardImports});
        if(!current())return;
        if(!candidate?.__finizePartialHistory&&(candidate!==deps.state()||balanceBasis!==deps.balanceBasis())){
          if(retry<1)return load(root,retry+1,refresh);
          throw new Error('De gegevens wijzigden tijdens het berekenen.');
        }
        basis={state:deps.state(),scope,accountProfileId,month,asOfDate,balanceBasis:deps.balanceBasis(),recap,kpis,dashboardImports,projectionInput};
        if(!keepView)showKpis(basis);
      }
      const p=await deps.project({accountProfileId,asOfDate,withFinancialBasis:true,chartOnly:true,dashboardImports:basis.dashboardImports,...period});
      if(!current())return;
      if(basis.state!==deps.state()||basis.balanceBasis!==deps.balanceBasis()||(!historical&&basis.kpis.financialBasis!==p.financialBasis)){
        if(retry<1)return load(root,retry+1,refresh);
        if(!keepView)outlookBasis=null;
        throw new Error('De gegevens wijzigden tijdens het berekenen. Open het dashboard opnieuw.');
      }
      if(keepView)showKpis(basis);
      projection={...p,paidFixed:lastSummary?.paidFixed};
      updateBankSync(root,profile);
      error.textContent='';
      periodLabel.textContent=forecastPeriod(p);
      drawChart(root,true);
      const nextPayments=paymentsHtml(projection,deps);
      if(payments.innerHTML!==nextPayments)payments.innerHTML=nextPayments;
      const budgetProposal=month===asOfDate.slice(0,7)?candidate===deps.state()?initialProposal:deps.budgetProposal?.(profile,month):null;
      showBudgetNotice(root,profile,month,scope,budgetProposal);
      if(key&&basis.projectionInput&&basis.kpis.financialBasis===basis.projectionInput.basis.sha256){
        const summary=deps.summary(owner());
        const display=Object.fromEntries(p.events.map(event=>[event.id,{
          label:deps.eventLabel(event),canOpen:deps.canOpenEvent(event),...(event.type==='fixed'?{category:deps.paymentCategory(event)}:{})
        }]));
        deps.saveProjection?.(key,{kpis:basis.kpis,chart:p,summary,profile,display,budgetProposal:budgetProposal??null},basis.projectionInput);
      }
    }catch(e){
      if(!current())return;
      if(keepView){
        error.textContent='Prognose niet bijgewerkt. De getoonde bedragen kunnen afwijken. Open het dashboard opnieuw.';
        return;
      }
      if((outlookBasis?.state!==deps.state()||outlookBasis?.balanceBasis!==deps.balanceBasis())
        &&(candidate!==deps.state()||balanceBasis!==deps.balanceBasis())){
        outlookBasis=null;
        showOutlookError(root,'',profile);
        stats.innerHTML='';
      }
      failed(e.message);
    }
  }
  return {unmount,refresh(root){
    if(!controller||controller.signal.aborted||selectedMonth!==deps.month()||!root?.querySelector('[data-p3-outlook-content]'))return false;
    renderLower(root);
    if(filter!=='custom'||custom)void load(root,0,true);
    return true;
  },mount(root){
    unmount();controller=new AbortController();const signal=controller.signal;
    bindBufferWarning(root,signal);
    const mobile=matchMedia('(max-width:767px)');
    if(mobile.matches){filter='month';custom='';}
    mobile.addEventListener('change',event=>{
      if(lastSummary)renderLower(root,lastSummary);
      const list=root.querySelector('[data-p3-payments]');
      list.previousElementSibling.outerHTML=paymentsHead(deps.iconSvg,event.matches);
      if(projection)list.innerHTML=paymentsHtml(projection,deps);
      if(!event.matches||filter==='month'&&!custom)return;
      // A smaller viewport changes the horizon, not the selected date.
      const focused=document.activeElement;
      const focusDay=focused?.dataset?.p3Point;
      const focusSelect=focused?.matches('[data-p3-day]');
      filter='month';custom='';
      root.querySelector('[data-p3-filter]').value=filter;
      root.querySelector('[data-p3-custom]').value='';
      root.querySelector('.p3-custom').hidden=true;
      const update=load(root);
      const request=generation;
      void update.then(()=>{
        if(request!==generation||!root.isConnected||document.activeElement!==document.body)return;
        const target=focusDay?root.querySelector(`[data-p3-point="${focusDay}"]`):
          focusSelect?root.querySelector('[data-p3-day]'):null;
        target?.focus({preventScroll:true});
      });
    },{signal});
    const selection=deps.navigationContext();
    context=selection.personal?'persoonlijk':'gezamenlijk';
    localPerson=selection.person;
    const month=deps.month();if(selectedMonth!==null&&selectedMonth!==month){filter='month';custom='';selectedDay=null;savePreference();}selectedMonth=month;const bounds=dashboardPeriod({month,today:deps.today()});root.classList.add('p3-dashboard');root.insertAdjacentHTML('beforeend',`<div class="p3-surface">${root.querySelector(".account-header")?"":deps.accountSelector()}<div class="p3-overview"><div data-p3-outlook><div data-p3-outlook-content style="display:contents"></div><div class="feedback" data-tone="danger" data-p3-projection-error role="alert"></div><div class="p3-panel" data-p3-budget-proposal role="status" hidden></div></div><section class="p3-chart-section">${head('Saldo-ontwikkeling',info('chart','Saldo-ontwikkeling','<p><span class="p3-wide">Oranje toont het verleden, groen vandaag en de toekomst. </span><span class="p3-mobile">De blauwe lijn toont het saldo. De ruit markeert het minimum en de stippellijn de buffer.</span> Kies een dag voor bedragen en betalingen.</p>'))}<div class="p3-period-controls"><button type="button" class="p3-mobile" data-p3-details aria-expanded="false">Grafiekdetails <span aria-hidden="true">⌄</span></button><label class="p3-filter-select"><span class="p3-wide">Periode</span> <select data-p3-filter aria-label="Prognoseperiode">${[['month','Deze maand'],['7','7 dagen'],['14','14 dagen'],['custom','Eigen datum'],['salary','Volgend salaris']].map(([value,title])=>`<option value="${value}" ${filter===value?'selected':''}>${title}</option>`).join('')}</select></label><label class="p3-custom" ${filter==='custom'?'':'hidden'}>Tot en met <input type="date" data-p3-custom min="${bounds.minDate}" max="${bounds.maxDate}" value="${custom}" required></label></div><p class="p3-period" data-p3-period aria-live="polite"></p><div data-p3-chart></div><div class="p3-chart-stats" data-p3-chart-stats></div></section><div class="p3-mobile" data-p3-metrics></div></div><section class="p3-payments-section">${paymentsHead(deps.iconSvg,mobile.matches)}<ul class="p3-payments" data-p3-payments tabindex="0" aria-label="Toekomstige vaste betalingen en inkomsten"></ul></section><section class="p3-budgets-section">
      ${head(deps.iconSvg('handCoins')+'Budgetten<span data-budget-total></span>',action('edit-budgets','Wijzigen'))}
      <div data-p3-budgets></div>
    </section><div class="p3-summary" data-p3-summary></div></div>`);
    root.querySelector('.p3-person')?.toggleAttribute('hidden',context==='gezamenlijk');
    const isInfoOpen=panel=>typeof panel.showPopover==='function'?panel.matches(':popover-open'):panel.dataset.open==='true';
    const closeInfo=panel=>{if(!panel)return;const key=panel.dataset.p3InfoPanel;if(typeof panel.hidePopover==='function'){if(isInfoOpen(panel))panel.hidePopover();}else{delete panel.dataset.open;}root.querySelector(`[data-p3-info="${key}"]`)?.setAttribute('aria-expanded','false');};
    root.addEventListener('toggle',e=>{if(e.target.matches('[data-p3-info-panel]'))root.querySelector(`[data-p3-info="${e.target.dataset.p3InfoPanel}"]`)?.setAttribute('aria-expanded',String(e.newState==='open'));},{capture:true,signal});
    root.addEventListener('click',e=>{
      const button=e.target.closest('[data-p3-info]'),close=e.target.closest('[data-p3-close-info]');
      if(close){const panel=root.querySelector(`#p3-info-${close.dataset.p3CloseInfo}`);closeInfo(panel);root.querySelector(`[data-p3-info="${close.dataset.p3CloseInfo}"]`)?.focus();return;}
      if(!button)return;e.preventDefault();const panel=root.querySelector(`#p3-info-${button.dataset.p3Info}`);
      if(isInfoOpen(panel)){closeInfo(panel);return;}
      root.querySelectorAll('[data-p3-info-panel]').forEach(closeInfo);
      if(typeof panel.showPopover==='function')panel.showPopover();else panel.dataset.open='true';button.setAttribute('aria-expanded','true');
      const anchor=button.getBoundingClientRect(),box=panel.getBoundingClientRect();
      panel.style.left=Math.max(12,Math.min(innerWidth-box.width-12,anchor.left))+'px';panel.style.top=Math.max(12,Math.min(innerHeight-box.height-12,anchor.bottom+8))+'px';
    },{signal});
    root.addEventListener('keydown',e=>{if(e.key!=='Escape')return;const open=[...root.querySelectorAll('[data-p3-info-panel]')].find(isInfoOpen);if(open){e.preventDefault();e.stopImmediatePropagation();closeInfo(open);root.querySelector(`[data-p3-info="${open.dataset.p3InfoPanel}"]`)?.focus();}},{signal});
    document.addEventListener('click',e=>{root.querySelectorAll('[data-p3-info-panel][data-open]').forEach(panel=>{if(!panel.contains(e.target)&&!e.target.closest('[data-p3-info]'))closeInfo(panel);});},{signal});
    window.addEventListener('finize:bank-sync-status',()=>updateBankSync(root),{signal});
    if(!deps.hasPreview?.())renderLower(root);
    else{
      root.querySelector('[data-p3-metrics]').innerHTML=loadingSkeleton('metrics','Maandbedragen laden',3);
      root.querySelector('[data-budget-total]').textContent='';
      root.querySelector('[data-p3-budgets]').innerHTML=loadingSkeleton('rows','Budgetten laden',3);
      root.querySelector('[data-p3-summary]').innerHTML=loadingSkeleton('rows','Spaardoelen laden',2);
    }
    observeChart(root);void load(root);
    const hideHover=()=>{
      const detail=root.querySelector('[data-p3-point-detail][data-hover-detail]');if(!detail)return;
      detail.hidden=true;detail.removeAttribute('data-hover-detail');detail.removeAttribute('data-hover-tooltip');detail.removeAttribute('style');
      root.querySelectorAll('[data-p3-point]').forEach(point=>point.setAttribute('aria-pressed','false'));
    };
    root.addEventListener('pointermove',e=>{
      if(e.pointerType!=='mouse'||e.buttons)return;const day=e.target.closest('[data-p3-point]')&&chartDay(e);if(!day){hideHover();return;}
      if(day!==selectedDay||root.querySelector('[data-p3-point-detail]')?.hidden)showDay(root,day);
      const detail=root.querySelector('[data-p3-point-detail]');
      detail?.setAttribute('data-hover-detail','');
      if(innerWidth>=768&&detail){
        detail.setAttribute('data-hover-tooltip','');const chart=detail.closest('.p3-chart').getBoundingClientRect();
        detail.style.maxWidth=Math.max(44,Math.min(innerWidth-16,chart.width-16))+'px';detail.style.maxHeight=Math.max(44,Math.min(innerHeight-16,chart.height-16))+'px';
        const box=detail.getBoundingClientRect();detail.style.left=Math.max(8,chart.left+8,Math.min(innerWidth-box.width-8,chart.right-box.width-8,e.clientX+16))+'px';detail.style.top=Math.max(8,chart.top+8,Math.min(innerHeight-box.height-8,chart.bottom-box.height-8,e.clientY+16))+'px';
      }
    },{signal});
    root.addEventListener('pointerout',e=>{if(e.pointerType==='mouse'&&e.target.closest('[data-p3-point]')!==e.relatedTarget?.closest?.('[data-p3-point]'))hideHover();},{signal});
    root.addEventListener('keydown',e=>{if(e.key==='Escape'){const detail=root.querySelector('[data-p3-point-detail]');if(detail)detail.hidden=true;}const point=e.target.closest('g[data-p3-point]');if(point&&['Enter',' '].includes(e.key)){e.preventDefault();showDay(root,point.dataset.p3Point);}},{signal});
    // Android may shift the synthetic click to a nearby visible marker. Use
    // the original coordinates only if this gesture actually produced a click.
    let chartTouch=null;
    root.addEventListener('pointerup',e=>{
      chartTouch=e.pointerType==='touch'&&e.target.closest('[data-p3-chart] svg')
        ? {pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY}:null;
    },{signal});
    root.addEventListener('click',e=>{
      const touch=chartTouch?.pointerId===e.pointerId?chartTouch:null;
      chartTouch=null;
      const day=chartDay(e,touch);
      if(day)showDay(root,day);
      if(e.target.closest('[data-p3-close-detail]')){root.querySelector('[data-p3-point-detail]').hidden=true;selectedDay=null;root.querySelectorAll('[data-p3-point]').forEach(p=>p.setAttribute('aria-pressed','false'));}const button=e.target.closest('button');if(!button)return;if(button.hasAttribute('data-p3-details')){button.setAttribute('aria-expanded',String(button.getAttribute('aria-expanded')!=='true'));return;}if(button.dataset.p3Context){if(deps.book?.() && context!==button.dataset.p3Context){deps.changeBook(button.dataset.p3Context);return;}context=button.dataset.p3Context;deps.rememberOwner(context==='persoonlijk'?localPerson:'gezamenlijk');deps.updateMobileBank();savePreference();root.querySelectorAll('[data-p3-context]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.p3Context===context)));const person=root.querySelector('.p3-person');if(person)person.hidden=context==='gezamenlijk';renderLower(root);load(root);}if(button.dataset.p3Event){const event=paymentEvents(projection).find(e=>e.id===button.dataset.p3Event);if(event)deps.openEvent(event);}if(button.dataset.p3Point)showDay(root,button.dataset.p3Point);if(button.dataset.p3Action){const profile=primaryAccount(deps.profiles(),owner());switch(button.dataset.p3Action){case 'recap':{const month=deps.month(),now=new Date();if(profile&&deps.recap&&recapAvailable(month,now))void openMonthRecap({profile,month,now,trigger:button,deps,escape,money});break;}case 'income':deps.income(owner(),button);break;
      case 'expenses':deps.expenses(owner());break;
      case 'favorite':{
        const item=lastSummary?.goals.find(g=>g.doel.id===button.dataset.goalId&&g.doel.favoriet);
        if(item)deps.goalDetails(owner(),item.doel.id,goalDetailsHtml(item,deps),button);
        break;
      }
      case 'edit-allowance':deps.editAllowance();break;
      case 'edit-budgets':deps.editBudgets(owner());break;
      case 'budget':deps.budgetTransactions(button.dataset.category,owner(),button.dataset.budgetId);break;
      case 'distribution':{
        const details=root.querySelector('.p3-allowance')?.cloneNode(true);
        details?.querySelector('.p3-head')?.remove();
        details?.querySelector('[data-p3-action="allowance"]')?.remove();
        if(!details)break;
        const help=lastSummary && allowanceExplanation(lastSummary,deps.eur);
        const toggle=help?'<button type="button" class="text-button allowance-info" data-p3-event="explain" aria-label="Uitleg over de zakgeldberekening" aria-expanded="false" aria-controls="allowance-explanation">ⓘ</button>':'';
        const content=help?`<div id="allowance-explanation" hidden>${help}</div>`:'';
        deps.modal(details.innerHTML+content,(_,trigger)=>{
          const panel=trigger.closest('[role="dialog"]').querySelector('#allowance-explanation');
          panel.hidden=!panel.hidden;
          trigger.setAttribute('aria-expanded',String(!panel.hidden));
        },'Zakgeldverdeling',toggle);
        break;
      }
      case 'balance':deps.balance(profile?.id);break;case 'settings':profile?deps.settings(profile.id):deps.balance();break;case 'accounts':deps.balance();break;case 'fixed':deps.fixed(owner());break;case 'payments':{
        const heading=mobile.matches?'':`<h2>Betalingen binnen je prognoseperiode</h2><p>${date(projection?.displayStartDate || projection?.asOfDate)} tot en met ${date(projection?.horizon?.endDate)}</p>`;
        const rows=projection?paymentsHtml(projection,deps):'<li>Stel eerst je prognose in.</li>';
        deps.modal(`${heading}<ul class="p3-payments">${rows}</ul>`,id=>{
          const event=paymentEvents(projection).find(e=>e.id===id);
          if(event)deps.openEvent(event);
        },mobile.matches?'Komende betalingen · '+deps.monthLabel():undefined);
        break;
      }
      case 'goals':deps.navigate('spaardoelen');break;default:deps.navigate(owner());}}},{signal});
    root.addEventListener('change',e=>{if(e.target.matches('[data-p3-custom]')&&custom!==e.target.value){custom=e.target.value;savePreference();load(root);}if(e.target.matches('[data-p3-person]')){localPerson=e.target.value;deps.rememberOwner(localPerson);deps.updateMobileBank();savePreference();renderLower(root);load(root);}if(e.target.matches('[data-p3-filter]')){filter=e.target.value;savePreference();root.querySelector('.p3-custom').hidden=filter!=='custom';if(filter==='custom'&&!custom){++generation;projection=null;root.querySelector('[data-p3-period]').textContent='Kies een einddatum';root.querySelector('[data-p3-projection-error]').textContent='Kies een einddatum voor je prognose.';root.querySelector('[data-p3-chart]').innerHTML=chartHtml(null);root.querySelector('[data-p3-payments]').innerHTML='<li class="p3-empty">Kies eerst een einddatum.</li>';root.querySelector('[data-p3-custom]').focus();}else load(root);}if(e.target.matches('[data-p3-day]'))showDay(root,e.target.value);if(e.target.matches('[data-p3-year]')){year=Number(e.target.value);root.querySelector('[data-p3-year-panel]').innerHTML=yearHtml(year,deps.getMonth);}},{signal});
  }};
}
