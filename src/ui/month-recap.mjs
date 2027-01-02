import { nextPlanningMonth } from '../core/planning-timeline.mjs';

const monthName = (month, long = false) => new Intl.DateTimeFormat('nl-NL', {
  month: 'long', ...(long ? {year: 'numeric'} : {}), timeZone: 'UTC'
}).format(new Date(month + '-01T12:00:00Z')).replace(/^./u, char => char.toUpperCase());
const ratio = (amount, maximum) => maximum > 0 ? Math.max(0, Math.min(100, 100 * amount / maximum)) : 0;
const arrow = direction => `<svg aria-hidden="true" viewBox="0 0 28 20" class="recap-arrow"><path d="${direction === 'back' ? 'M26 10H3m7-7-7 7 7 7' : 'M2 10h23m-7-7 7 7-7 7'}"/></svg>`;

function recapScenes(data, {escape, money, iconSvg, categoryIconName, goalIconName}, account) {
  const icon = name => `<span class="recap-icon">${iconSvg(name)}</span>`;
  const card = (contents, style = '') => `<article class="recap-card ${style}">${contents}</article>`;
  const note = message => `<p class="recap-note">${message}</p>`;
  const amount = value => `<strong class="recap-amount">${money(value)}</strong>`;
  const hero = (label, value, options = {}) => card(`
    ${options.icon ? icon(options.icon) : ''}<h2>${label}</h2>
    ${amount(value)}${options.text ? note(options.text) : ''}`, 'recap-hero ' + (options.style || ''));
  const bar = (value, maximum, style = '') => `<div class="recap-track" aria-hidden="true">
    <span class="${style}" style="--recap-share:${ratio(value, maximum)}%"></span></div>`;
  const line = (label, value) => `<div class="recap-line"><span>${label}</span><strong>${value}</strong></div>`;
  const empty = text => card(note(text));
  const month = monthName(data.month);
  const pending = data.actual?.pending ? note('Er zijn nog transacties die je moet nakijken.') : '';
  const compare = (dimension, average) => {
    const value = data.actual?.[dimension];
    if (value == null || average == null) return empty(
      (value == null ? 'Er zijn onvoldoende verwerkte gegevens voor deze maand.' : 'Er zijn geen eerdere maanden met vergelijkbare gegevens.') +
      (pending ? ' Er staan transacties bij Nakijken.' : '')
    );
    const difference = value - average;
    const maximum = Math.max(value, average, 1);
    const good = dimension === 'income' ? difference > 0 : difference < 0;
    return card(`
      ${note(`Vergeleken met ${data.comparisonCount === 1 ? '1 eerdere maand' : data.comparisonCount + ' eerdere maanden'}`)}
      <strong class="recap-subamount ${difference ? good ? 'recap-positive' : 'recap-negative' : ''}">
        ${difference === 0 ? 'Evenveel' : money(Math.abs(difference)) + (difference > 0 ? ' meer' : ' minder')}
      </strong>
      <div class="recap-chart">
        ${line(month, money(value))}${bar(value, maximum)}
        ${line('Gemiddeld', money(average))}${bar(average, maximum, 'recap-old')}
      </div>${pending}`);
  };
  const budgetKnown = data.budgets.length && data.budgets.every(row => row.used !== null);
  const budgetDifference = data.budgets.reduce((total, row) => total + row.limit - row.used, 0);
  const budgetScene = hero('Budgetten', budgetKnown ? Math.abs(budgetDifference) : null, {
    style: 'recap-dark', text: budgetKnown
      ? (budgetDifference > 0 ? 'minder uitgegeven dan begroot' : budgetDifference < 0 ? 'meer uitgegeven dan begroot' : 'precies volgens budget') +
        `<br>${data.budgets.filter(row => row.used <= row.limit).length} van ${data.budgets.length} budgetten binnen de limiet`
      : 'Voor deze maand is geen budgettotaal beschikbaar.'
  }) + data.budgets.map(({name, used, limit}) => {
    const difference = used === null ? null : limit - used;
    const tone = difference === null || difference === 0 ? '' : difference < 0 ? 'recap-negative' : 'recap-positive';
    return card(`<div class="recap-tile">${icon(categoryIconName(name))}
      <div><h3>${escape(name)}</h3>${note(used === null ? 'Budget ' + money(limit) : money(used) + ' van ' + money(limit))}</div>
      ${used !== null && limit > 0 ? `<strong class="${tone}">${Math.round(100 * used / limit)}%</strong>` : ''}
      </div>${used !== null ? bar(used, limit || Math.max(used, 1), difference < 0 ? 'recap-over' : '') : ''}
      <p class="recap-status ${tone}">${difference === null ? 'Besteding onbekend' : difference === 0 ? 'Exact binnen budget' :
        money(Math.abs(difference)) + (difference < 0 ? ' overschreden' : ' minder uitgegeven')}</p>`, 'recap-budget');
  }).join('') + pending;

  const {balance, required, space, shortage} = data.savingsEstimate ?? data.savings;
  const indication = data.savingsEstimate ? ' · indicatie' : '';
  const nextMonth = monthName(nextPlanningMonth(data.month)).toLowerCase();
  const hasShortage = shortage > 0;
  const dateTime = new Intl.DateTimeFormat('nl-NL', {dateStyle:'short',timeStyle:'short',timeZone:'Europe/Amsterdam'});
  const synced = data.syncedAt && Number.isFinite(Date.parse(data.syncedAt))
    ? 'Rekeningstand opgehaald op ' + dateTime.format(new Date(data.syncedAt))
    : 'Ophaaltijd rekeningstand onbekend.';
  const observation = data.balanceObservation;
  const activity = data.savingActivity;
  const goalMovements = data.savingsByGoal.map(({name, net, deposited, withdrawn}) => {
    const signed = (net > 0 ? '+ ' : net < 0 ? '− ' : '') + money(Math.abs(net));
    const details = deposited && withdrawn
      ? note(money(deposited) + ' ingelegd · ' + money(withdrawn) + ' opgenomen') : '';
    return `<div class="recap-movement">${line(escape(name), signed)}${details}</div>`;
  }).join('');
  const savingsActual = hero('Deze maand netto gespaard', activity?.net ?? null, {
    icon: 'target', text: 'Inleg minus opnames · verwerkte spaartransacties'
  }) + (activity ? card(`${line('Ingelegd', money(activity.deposited))}
    ${line('Opgenomen', money(activity.withdrawn))}
    ${data.current && space !== null && !hasShortage ? line('Totaal mogelijk deze maand', money(activity.net + space)) : ''}
    ${goalMovements ? `<section class="recap-movements"><h3>Per spaardoel</h3>${goalMovements}</section>` : ''}
    ${pending}`) : '');
  const savingsResult = hasShortage ? hero('Tekort voor ' + nextMonth + indication, shortage, {
    style: 'recap-shortage', icon: 'warning',
    text: data.savingsEstimate ? 'Geschat tekort inclusief de buffer.' : 'Dit bedrag kom je tekort om ' + nextMonth + ' rond te komen met behoud van je buffer.'
  }) : hero(data.current?'Daadwerkelijk beschikbaar om te sparen':'Historische spaarruimte' + indication, space, {
    style: 'recap-dark', icon: 'wallet',
    text: data.savingsEstimate ? 'Gereconstrueerd met de beschikbare planning voor ' + nextMonth + '.' : space === null ? 'De spaarruimte is niet vast te stellen.' :
      data.current ? 'Op basis van de laatst beschikbare rekeningstand.' :
        observation ? 'Op basis van de bankstand bij de maandgrens.' : 'Op basis van het eindsaldo van deze maand.'
  });
  const breakdown = card(`<h3>Zo is het opgebouwd</h3>
    ${line((data.balanceStatus === 'planning' ? 'Planningssaldo ' : 'Saldo ') + month.toLowerCase(), money(balance))}
    ${line('Nodig voor ' + nextMonth + indication, required === null ? money(null) : '− ' + money(required))}
    ${hasShortage ? line('Tekort', money(shortage)) : ''}
    ${!hasShortage && space !== null && balance > 0 ? `<div class="recap-stack" aria-hidden="true">
      <span class="recap-old" style="--recap-share:${ratio(required, balance)}%"></span>
      <span style="--recap-share:${ratio(space, balance)}%"></span></div>` : ''}
    ${note('Ongebruikt budget van deze maand wordt niet meer gereserveerd.')}
    ${data.current ? note(synced) : observation ? note('Bankstand ' + observation.providerType + ' · opgehaald op ' +
      dateTime.format(new Date(observation.fetchedAt))) : ''}
    ${data.messages.length ? `<details class="recap-quality" open><summary>Aandachtspunten bij deze berekening</summary>
      <ul>${data.messages.map(message => `<li>${escape(message)}</li>`).join('')}</ul></details>` : ''}`);

  const savingsScene = hasShortage ? savingsResult + breakdown + savingsActual : savingsActual + savingsResult + breakdown;
  const hasProposal = data.goals.some(row => row.next !== null);
  const proposed = data.goals.reduce((sum, row) => sum + (row.next || 0), 0);
  const allocation = !data.current ? hero('Ingelegd in ' + month.toLowerCase(),activity?.deposited ?? null,{
    text:activity?'Geboekte inleg vóór aftrek van opnames.':'De boekingen zijn niet volledig beschikbaar.'
  }) + data.savingsByGoal.filter(row => row.deposited > 0).map(row =>
    card(line(escape(row.name),money(row.deposited)))).join('') :
    card(`<h2>Te verdelen over spaardoelen</h2>
    ${amount(hasProposal ? proposed : null)}
    ${proposed > 0 ? `<div class="recap-stack recap-goal-stack" aria-hidden="true">${data.goals.filter(row => row.next > 0)
      .map(row => `<span style="--recap-share:${ratio(row.next, proposed)}%"></span>`).join('')}</div>` : ''}
    ${hasProposal && space > proposed ? note(money(space - proposed) + ' blijft onverdeeld.') : ''}
    `, 'recap-hero') + data.goals.map(({goal, paid, next}) => card(`<div class="recap-tile recap-goal">
      ${icon(goalIconName(goal))}<div><h3>${escape(goal.naam)}</h3>
      ${note('Nog over te maken')}</div>
      <strong class="recap-subamount">${money(next)}</strong></div>
      ${note('Deze maand ingelegd · ' + money(paid))}`
    )).join('') + (data.goals.length ? note('Advies · overboeken doe je zelf.') : empty('Er zijn geen spaardoelen voor deze rekening.'));

  const plan = data.remainingPlan;
  const remaining = plan ? hero('Nog inleggen voor ' + month.toLowerCase(),plan.proposed,{
    text:plan.reconstructed || data.savingsEstimate ? 'Indicatie op basis van de beschikbare planning.' : 'Verdeling bij de maandafsluiting.'
  }) + (plan.short ? note('De ruimte is kleiner dan de resterende vaste inleg. De verdeling is naar rato.') : '') +
    plan.rows.map(row => card(`<h3>${escape(row.name)}</h3>
      ${line('Al ingelegd',money(row.paid))}
      ${line('Nog inleggen',money(row.next))}`)).join('') +
    (plan.unassigned ? card(line('Onverdeeld',money(plan.unassigned))) : '') +
    note('Dit was de verdeling aan het einde van ' + month.toLowerCase() + '. Trek bedragen die je daarna al hebt overgemaakt zelf af.') : '';
  const impacts = data.goals.filter(row => row.impact).map(({goal, impact}) => {
    const name = escape(goal.naam);
    if (impact.reached) return card(`<h3>${name}</h3>${note('Doel bereikt.')}`);
    const {monthsEarlier, targetMonth, prediction, monthly} = impact;
    const timing = monthsEarlier > 0 ? `<strong class="recap-amount">${monthsEarlier} ${monthsEarlier === 1 ? 'maand' : 'maanden'}</strong><span class="recap-subamount">eerder</span>` :
      `<strong class="recap-subamount">${monthsEarlier === 0 ? 'Op doeldatum' : 'Na de doeldatum'}</strong>`;
    return card(`${icon('target')}<h2>Een blik vooruit · ${name}</h2>
      ${timing}${note('Bij een maandelijkse inleg van ' + money(monthly) + '.')}`, 'recap-hero recap-dark') +
      card(`<h3>Verwachte doeldatum</h3><div class="recap-dates">
        <div>${note('Ingestelde datum')}<strong>${monthName(targetMonth, true)}</strong></div>
        <span aria-hidden="true">→</span>
        <div>${note('Nieuwe verwachting')}<strong class="${monthsEarlier > 0 ? 'recap-positive' : ''}">${monthName(prediction, true)}</strong></div>
      </div>${note('Prognose bij gelijkblijvende inleg.')}`);
  }).join('');
  return [
    card(`<h2>Een terugblik op deze maand.</h2><div><span class="recap-kicker">Jouw maandrecap</span>
      <strong class="recap-amount">${month}</strong><span class="recap-intro-year">${data.month.slice(0, 4)}</span></div>
      ${note(account)}`, 'recap-hero recap-dark recap-intro'),
    hero(data.owner === 'gezamenlijk' ? 'Deze maand ontvingen jullie' : 'Deze maand ontvangen', data.actual?.income, {icon: 'download'}) +
      compare('income', data.averageIncome),
    hero('Deze maand uitgegeven', data.actual?.expense, {style: 'recap-neutral', icon: 'upload'}) +
      compare('expense', data.averageExpense),
    budgetScene, savingsScene, allocation,
    remaining || (impacts || card(`<h2>Een blik vooruit</h2>${note(data.current ? 'Er is geen spaardoel met voldoende gegevens voor een prognose.' :
      'De historische doeldatum en doelinstellingen zijn niet beschikbaar voor een prognose.')}`, 'recap-hero recap-dark')) +
      note('Dat was ' + month.toLowerCase() + '.')
  ];
}

export async function openMonthRecap({profile, month, now, trigger, deps, escape, money}) {
  if (document.querySelector('.finize-recap[open]')) return;
  const account = profile.accountOwner === 'gezamenlijk' ? 'Gezamenlijke rekening' : 'Persoonlijk · ' + deps.ownerLabel(profile.accountOwner);
  const dialog = document.createElement('dialog');
  dialog.className = 'finize-recap';
  dialog.setAttribute('aria-label', 'Maandrecap ' + monthName(month, true));
  dialog.innerHTML = `<header class="recap-header"><div class="recap-top">
    <span class="recap-brand">Finize.</span><span class="recap-context">${monthName(month, true)}<br>${escape(account)}</span>
    <button type="button" data-recap-close autofocus aria-label="Sluiten">${deps.iconSvg('close')}</button></div>
    <div class="recap-steps" role="status"></div></header>
    <section class="recap-stage" tabindex="0" aria-label="Tik of druk op Enter om verder te gaan">
      <p class="loading-skeleton" role="status">Maandrecap laden…</p></section>
    <footer class="recap-footer" hidden><button type="button" data-recap-back aria-label="Vorige scène">Terug${arrow('back')}</button>
      <span class="recap-hint"></span><button type="button" data-recap-skip>Overslaan${arrow('forward')}</button></footer>`;
  document.body.append(dialog);
  dialog.showModal();
  const stage = dialog.querySelector('.recap-stage');
  const steps = dialog.querySelector('.recap-steps');
  const back = dialog.querySelector('[data-recap-back]');
  const skip = dialog.querySelector('[data-recap-skip]');
  const hint = dialog.querySelector('.recap-hint');
  let scenes = [], index = 0, nextAt = 0, timer, gesture;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  dialog.querySelector('[data-recap-close]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    clearTimeout(timer);
    dialog.remove();
    (trigger.isConnected ? trigger : document.querySelector('[data-p3-action="recap"]'))?.focus();
  }, {once: true});

  let skipTo = 5;
  function render(backwards = false) {
    stage.innerHTML = `<div class="recap-scene${backwards ? ' recap-backwards' : ''}" data-scene="${index}">${scenes[index]}</div>`;
    stage.querySelectorAll('.recap-card').forEach((element, cardIndex) => {
      element.style.setProperty('--recap-delay', Math.min(cardIndex, 4) * 90 + 'ms');
    });
    stage.scrollTop = 0;
    steps.innerHTML = '<span class="recap-sr">Scène ' + (index + 1) + ' van ' + scenes.length + '</span>' +
      scenes.map((_, value) => `<i aria-hidden="true" data-step="${value < index ? 'done' : value === index ? 'current' : 'next'}"></i>`).join('');
    back.disabled = index === 0;
    skip.hidden = index >= skipTo;
    hint.textContent = index === 6 ? 'Tik om af te sluiten' : 'Tik om verder te gaan';
  }
  function go(target) {
    if (!scenes.length || performance.now() < nextAt || target < 0 || target === index) return;
    if (target === scenes.length) { dialog.close(); return; }
    const backwards = target < index;
    nextAt = performance.now() + (reduced.matches ? 180 : 550);
    const show = () => { index = target; render(backwards); };
    if (reduced.matches) show();
    else {
      const scene = stage.firstElementChild;
      scene.classList.toggle('recap-backwards', backwards);
      scene.classList.add('recap-leaving');
      timer = setTimeout(show, 200);
    }
  }
  back.onclick = () => go(index - 1);
  skip.onclick = () => { go(skipTo); stage.focus({preventScroll: true}); };
  stage.onpointerdown = event => { gesture = {x: event.clientX, y: event.clientY, scroll: stage.scrollTop}; };
  stage.onpointercancel = () => { gesture = null; };
  stage.onclick = event => {
    if (event.target.closest('button, a, summary, details') || getSelection()?.toString()) return;
    const start = gesture;
    gesture = null;
    if (event.detail === 0 || start && Math.hypot(event.clientX - start.x, event.clientY - start.y) <= 12 &&
      Math.abs(stage.scrollTop - start.scroll) <= 2) go(index + 1);
  };
  dialog.onkeydown = event => {
    if (event.repeat || event.target.closest('button, a, summary')) return;
    if (['Enter', 'ArrowRight', ' ', 'ArrowLeft'].includes(event.key)) {
      event.preventDefault();
      go(index + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  };
  try {
    const data = await deps.recap(profile, month, now);
    if (!dialog.open) return;
    if(data.remainingPlan){
      skip.firstChild.textContent='Naar verdeling';
      skipTo=6;
    }
    scenes = recapScenes(data, {...deps, escape, money}, escape(account));
    dialog.querySelector('.recap-footer').hidden = false;
    render();
    stage.focus({preventScroll: true});
  } catch {
    if (dialog.open) stage.innerHTML = '<p role="status">De maandrecap kon niet worden geladen. Sluit het venster en probeer opnieuw.</p>';
  }
}
