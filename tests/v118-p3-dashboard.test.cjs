const {test}=require('node:test'),assert=require('node:assert/strict');
const {horizonEnd,primaryAccount,paymentEvents,liquidityView,yearView,money,allowanceShare,forecastPeriod,pointMeaning}=require('../src/ui/dashboard.mjs');
const {projectDailyLiquidity}=require('../src/core/daily-liquidity.mjs');
function projection(extra={}){return projectDailyLiquidity({accountProfileId:'joint',asOfDate:'2026-10-14',opening:{balanceCents:100000,status:'confirmed',quality:{}},horizon:{endDate:'2026-10-27'},events:[],reservations:[],savingsPlans:[{amountCents:45000}],bufferCents:20000,requiredMonths:[],reasons:[],...extra});}
test('P3 vrijwaarde exact P2, spaardoel informatief, saldo minimum datum buffer exact',()=>{const p=projection(),v=liquidityView(p);assert.equal(v.free,p.freeAfterObligationsCents);assert.equal(v.free,80000);assert.equal(v.savings,45000);assert.equal(v.balance,100000);assert.equal(v.minimum,p.minimumBalanceCents);assert.equal(v.minimumDate,p.minimumDate);assert.equal(v.buffer,20000);assert.equal(v.indicative,false);});
for(const [filter,expected] of [['salary',undefined],['7','2026-10-20'],['14','2026-10-27'],['month','2026-10-31'],['custom','2026-11-03']])test('P3 horizon '+filter,()=>assert.equal(horizonEnd(filter,'2026-10-14','2026-11-03'),expected));
test('P3 horizon kalenderdag over DST en jaargrens',()=>{assert.equal(horizonEnd('14','2026-10-24'),'2026-11-06');assert.equal(horizonEnd('month','2026-12-30'),'2026-12-31');});
test('P3 salaris binnen handmatige horizon en vervangen plan/reservering buiten lijst',()=>{const p=projection({events:[{id:'salary',type:'salary',status:'planned',date:'2026-10-25',amountCents:250000,accountProfileId:'joint'},{id:'old',status:'replaced',date:'2026-10-20',amountCents:250000,accountProfileId:'joint'},{id:'budget',status:'reservation',date:'2026-10-20',amountCents:-50000,accountProfileId:'joint'},{id:'other',status:'planned',date:'2026-10-20',amountCents:50,accountProfileId:'personal'}]});assert.deepEqual(paymentEvents(p).map(e=>e.id),['salary']);});
test('P3 onbekend is geen nul en voorlopige vrijwaarde krijgt indicatie',()=>{const p=projection({opening:{balanceCents:null,quality:{}}});assert.equal(liquidityView(p).balance,null);assert.equal(liquidityView(p).free,null);assert.equal(money(null),'—');const provisional=projection({reasons:[{code:'awaiting-review',severity:'provisional'}]});assert.equal(liquidityView(provisional).free,provisional.indicativeFreeAfterObligationsCents);assert.equal(liquidityView(provisional).indicative,true);});
test('P3 negatieve prognose blijft negatief en persoonlijke buffer nul blijft nul',()=>{const p=projection({opening:{balanceCents:-100,quality:{}},bufferCents:0});assert.equal(liquidityView(p).minimum,-100);assert.equal(liquidityView(p).buffer,0);assert.match(money(-100),/-/);});
test('P3 kiest alleen unieke actieve primaire rekening van juiste eigenaar',()=>{const profiles=[{id:'a',accountOwner:'gezamenlijk',accountType:'payment',liquidity:{primaryForOwner:true}},{id:'b',accountOwner:'dion',accountType:'payment',liquidity:{primaryForOwner:true}}];assert.equal(primaryAccount(profiles,'dion').id,'b');assert.equal(primaryAccount(profiles,'dara'),null);assert.equal(primaryAccount([...profiles,{...profiles[0],id:'c'}],'gezamenlijk'),null);assert.equal(primaryAccount([{...profiles[0],status:'archived'}],'gezamenlijk'),null);});
test('P3 jaarcijfers behouden bestaande bronbetekenis en gemiddeld besteed',()=>{const v=yearView(2026,()=>({income:{total:2500},fixedExpenses:1000,variableExpenses:{total:500},savings:200}));assert.deepEqual([v.income,v.spent,v.saving,v.average],[3000000,1800000,240000,150000]);assert.equal(v.count,12);});
test('P3 ontbrekende historische maand wordt niet nul en gemiddelde telt beschikbare maanden',()=>{const v=yearView(2026,key=>{if(key.endsWith('02'))throw Error('period-incomplete');return {income:{total:100},fixedExpenses:40,variableExpenses:{total:10},savings:5};});assert.equal(v.count,11);assert.equal(v.average,5000);assert.equal(v.months[1].missing,true);const unknown=yearView(2026,()=>({}));assert.equal(unknown.income,null);assert.equal(unknown.average,null);});
test('P3 presentatieselectors veranderen bronprojectie niet',()=>{const p=projection(),before=JSON.stringify(p);liquidityView(p);paymentEvents(p);assert.equal(JSON.stringify(p),before);});
test('P3 herstel gezamenlijke noemer houdt beide persoonlijke aandelen en bedragen intact',()=>{const amounts=[1166.58,1433.23],before=JSON.stringify(amounts);assert.equal(allowanceShare(amounts[0],amounts),amounts[0]/(amounts[0]+amounts[1])*100);assert.equal(allowanceShare(amounts[1],amounts),amounts[1]/(amounts[0]+amounts[1])*100);assert.equal(JSON.stringify(amounts),before);assert.equal(Math.round(allowanceShare(amounts[0],amounts)*10)/10,44.9);assert.equal(Math.round(allowanceShare(amounts[1],amounts)*10)/10,55.1);});
test('P3 herstel nul en tekort houden bestaande presentatiebehandeling',()=>{for(const values of [[0,0],[-5,10],[10,-5],[-5,-10]])for(const amount of values)assert.equal(allowanceShare(amount,values),null);assert.equal(allowanceShare(0,[0,100]),0);assert.equal(allowanceShare(100,[0,100]),100);});
test('P3 herstel periode uit P2, inclusieve handmatige grens en onbekende horizon',()=>{const p=projection();assert.match(forecastPeriod(p),/14 okt – 27 okt 2026/);assert.match(forecastPeriod(p),/vóór volgend salaris/);p.horizon.kind='manual';assert.match(forecastPeriod(p),/Einddatum inbegrepen/);p.horizon.endDate=null;assert.match(forecastPeriod(p),/onbekend/);assert.doesNotMatch(forecastPeriod(p),/27 okt/);p.asOfDate='2026-12-30';p.horizon.endDate='2027-01-03';assert.match(forecastPeriod(p),/30 dec 2026 – 3 jan 2027/);});
test('P3 herstel neutraal minimum inkomen en uitgave benoemen uitsluitend concrete gebeurtenissen',()=>{assert.equal(pointMeaning([],false).label,'Saldopunt zonder concrete betaling');assert.equal(pointMeaning([],true).label,'Laagste prognose · Saldopunt zonder concrete betaling');assert.equal(pointMeaning([{amountCents:-100}],true).label,'Laagste prognose · Uitgave');assert.equal(pointMeaning([{amountCents:200},{amountCents:-100}],false).label,'Inkomst · Uitgave');assert.equal(pointMeaning([],false).expense,false);});


test('betalingskaart toont openstaande vaste plannen binnen rekening en periode',()=>{
 const row={id:'future-fixed',accountProfileId:'joint',type:'fixed',status:'planned',date:'2026-10-20',amountCents:-100};
 const p={accountProfileId:'joint',asOfDate:'2026-10-14',displayStartDate:'2026-10-01',horizon:{endDate:'2026-10-31'},events:[
  row,...[
   {id:'past',date:'2026-10-13'}, {id:'today',date:'2026-10-14'}, {id:'outside',date:'2026-11-01'},
   {id:'actual',type:'bank',status:'actual'}, {id:'provisional',type:'bank',status:'provisional'},
   {id:'replaced',status:'replaced'}, {id:'reservation',status:'reservation'}, {id:'undated',date:null},
   {id:'other-account',accountProfileId:'personal'}, {id:'transfer',type:'internal-transfer'},
   {id:'income',type:'income'}, {id:'salary',type:'salary'}, {id:'allowance',type:'allowance'}
  ].map(extra=>({...row,...extra}))
 ]};
 const before=JSON.stringify(p);
 assert.deepEqual(paymentEvents(p).map(e=>e.id),['past','today','allowance','future-fixed','income','salary']);
 assert.equal(JSON.stringify(p),before);
 assert.deepEqual(paymentEvents({...p,displayStartDate:'2026-10-21'}),[]);
 assert.deepEqual(paymentEvents({...p,asOfDate:'2026-11-01'}),paymentEvents(p));
 assert.deepEqual(paymentEvents({...p,horizon:{endDate:null}}),[]);
 assert.deepEqual(paymentEvents(null),[]);
});

test('Grafiek houdt nul, buffer en laagste zichtbare prognose apart',()=>{
  const {chartHtml}=require('../src/ui/dashboard.mjs');
  for(const [amount,bufferCents,tone] of [[14088,20000,'low'],[1,20000,'low'],[0,20000,'low'],[-1,20000,'negative'],[0,0,'safe'],[20000,20000,'safe']]){
    const p={asOfDate:'2027-01-03',displayStartDate:'2027-01-02',horizon:{endDate:'2027-01-04'},bufferCents,
      days:[-20000,513423,amount].map((expectedBalanceCents,i)=>({date:'2027-01-0'+(i+2),expectedBalanceCents}))};
    const html=chartHtml(p,335,true);
    assert.ok(html.includes('p3-chart-minimum '+tone));
    assert.ok(html.includes('Laagste verwachte saldo · 4 jan'));
    assert.ok(html.includes('<strong>'+money(amount)+'</strong>'));
    assert.equal(html.includes('p3-buffer-line'),bufferCents>0);
    const zero=Number(html.match(/class="p3-zero-line"[^>]* y1="([^"]+)"/)[1]);
    const marker=Number(html.match(/data-p3-point="2027-01-04"[^>]*><circle[^>]* cy="([^"]+)"/)[1]);
    assert.equal(Math.sign(zero-marker),Math.sign(amount));
    if(amount===14088) assert.ok(html.includes(money(5912)+' onder buffer'));
    assert.match(chartHtml({...p,asOfDate:'2027-02-01'}),/Laagste bekende saldo · 2 jan/);
  }
});

test('Minimumruit blijft aan de juiste kant van nul en wijst naar het echte saldo',()=>{
  const {chartHtml}=require('../src/ui/dashboard.mjs');
  for(const [width,compact] of [[320,true],[390,true],[720,false]]){
    for(const amount of [14088,1,0,-1,-14088,200000]){
      const p={asOfDate:'2027-01-03',displayStartDate:'2027-01-03',horizon:{endDate:'2027-01-04'},bufferCents:20000,
        days:[513423,amount].map((expectedBalanceCents,i)=>({date:'2027-01-0'+(i+3),expectedBalanceCents}))};
      const html=chartHtml(p,width,compact);
      const zero=Number(html.match(/class="p3-zero-line"[^>]* y1="([^"]+)"/)[1]);
      const point=Number(html.match(/data-p3-point="2027-01-04"[^>]*><circle[^>]* cy="([^"]+)"/)[1]);
      const center=Number(html.match(/class="p3-min"[^>]* y="([^"]+)"/)[1])+4;
      assert.equal(Math.sign(zero-point),Math.sign(amount));
      assert.ok(amount<0 ? center-7>zero : center+7<zero);
      if(amount===200000) assert.equal(center,point);
      else assert.ok(html.includes('class="p3-min-pointer"') && html.includes('y1="'+point+'" y2="'+center+'"'));
    }
  }
});

test('handmatig betaald geldt alleen voor de gekoppelde termijn en rekening',()=>{
 const event={id:'fixed:x',occurrenceId:'x',accountProfileId:'joint',type:'fixed',status:'planned',date:'2026-10-25'};
 const p={accountProfileId:'joint',asOfDate:'2026-10-14',horizon:{endDate:'2026-10-31'},events:[event]};
 assert.equal(paymentEvents({...p,paidFixed:[{id:'x',accountProfileId:'personal'}]}).length,1);
 assert.equal(paymentEvents({...p,paidFixed:[{id:'x',accountProfileId:'joint'}]}).length,0);
 assert.equal(paymentEvents({...p,paidFixed:[]}).length,1);
});
