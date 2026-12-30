import { iconSvg } from './icons.js';

// Both native option dialogs and form sheets use the same two snap points.
function addSheetHandle(dialog) {
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'sheet-handle';
  let start, dragged = false;
  function expand(value) {
    dialog.classList.toggle('sheet-expanded', value);
    handle.setAttribute('aria-expanded', String(value));
    handle.setAttribute('aria-label', value ? 'Venster verkleinen' : 'Venster vergroten');
  }
  expand(false);
  handle.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    start = {id:event.pointerId, y:event.clientY};
    dragged = false;
    handle.setPointerCapture(start.id);
  };
  handle.onpointermove = event => {
    if (start?.id !== event.pointerId || Math.abs(start.y - event.clientY) < 20) return;
    dragged = true;
    expand(event.clientY < start.y);
  };
  const toggle = () => expand(!dialog.classList.contains('sheet-expanded'));
  handle.onpointerup = event => {
    if (start?.id !== event.pointerId || event.pointerType !== 'touch') return;
    if (!dragged) toggle();
    // A touch release can be followed by a synthetic click.
    dragged = true;
  };
  handle.onlostpointercapture = () => { start = null; };
  handle.onclick = event => {
    if (!dragged || !event.detail) toggle();
  };
  dialog.prepend(handle);
}

// Keep the native select as the form control and the sole source of options.
let picker = null;
function canPick(field) {
  return field instanceof HTMLSelectElement && !field.multiple && field.size <= 1 &&
    !field.matches(':disabled') && field.options.length && typeof HTMLDialogElement !== 'undefined';
}
function openOptions(field) {
  if (picker?.open) return;
  const options = [...field.options].filter(option => !option.hidden && !option.closest('optgroup[hidden]'));
  if (!options.length) return;
  const long = options.length >= 12;
  const dialog = document.createElement('dialog');
  const caption = field.labels?.[0]?.firstChild;
  const label = field.getAttribute('aria-label') || (caption !== field && caption?.textContent.trim()) || 'Kies een optie';
  dialog.sourceField = field;
  dialog.className = long ? 'option-picker option-sheet' : 'option-picker option-menu';
  dialog.setAttribute('aria-label', label);
  dialog.innerHTML = (long ? `
    <header><strong></strong><button type="button" class="icon-button" aria-label="Keuzelijst sluiten">${iconSvg('close')}</button></header>
    <div class="search-field">${iconSvg('search')}<input type="search" aria-label="Zoeken" placeholder="Zoeken…" autofocus><button class="icon-button" type="button" aria-label="Zoekopdracht wissen">${iconSvg('close')}</button></div>` : '') +
    '<div class="option-list"></div><p role="status" hidden>Geen resultaten</p>';
  const list = dialog.querySelector('.option-list');
  const search = dialog.querySelector('input');
  const empty = dialog.querySelector('p');
  let selected;
  for (const option of options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'option-row';
    button.disabled = option.matches(':disabled');
    button.textContent = option.label;
    button.setAttribute('aria-pressed', String(option.selected));
    if (option.selected) {
      selected = button;
      button.insertAdjacentHTML('beforeend',iconSvg('check'));
    }
    button.onclick = () => {
      dialog.close();
      if (!canPick(field) || option.selected || !field.contains(option)) return;
      field.selectedIndex = option.index;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      field.dispatchEvent(new Event('change',{bubbles:true}));
    };
    list.append(button);
  }
  const choices = () => [...list.querySelectorAll('button:enabled:not([hidden])')];
  if (search) {
    dialog.dataset.overlay = 'standard';
    addSheetHandle(dialog);
    dialog.querySelector('strong').textContent = label;
    dialog.querySelector('header button').onclick = () => dialog.close();
    search.nextElementSibling.onclick = () => {
      search.value = '';
      search.dispatchEvent(new Event('input'));
      search.focus();
    };
    search.oninput = () => {
      const term = search.value.toLocaleLowerCase('nl').trim();
      for (const button of list.children) button.hidden = !button.textContent.toLocaleLowerCase('nl').includes(term);
      empty.hidden = !!list.querySelector('button:not([hidden])');
      list.scrollTop = 0;
    };
  }
  dialog.onkeydown = event => {
    const items = choices();
    if (!items.length) return;
    if (event.key === 'Enter' && event.target === search) {
      event.preventDefault();
      items[0].click();
    } else if (['ArrowDown','ArrowUp'].includes(event.key)) {
      event.preventDefault();
      const index = items.indexOf(event.target);
      const next = event.key === 'ArrowDown' ? index + 1 : index <= 0 ? items.length - 1 : index - 1;
      items[next % items.length].focus();
    }
  };
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  };
  function position() {
    if (long) return;
    const rect = field.getBoundingClientRect();
    const width = Math.min(innerWidth - 16, Math.max(rect.width, 200));
    const below = innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const up = below < Math.min(320, options.length * 44 + 10) && above > below;
    dialog.style.width = width + 'px';
    dialog.style.left = Math.max(8,Math.min(rect.left,innerWidth - width - 8)) + 'px';
    dialog.style.maxHeight = Math.max(44,up ? above : below) + 'px';
    dialog.style.top = up ? 'auto' : rect.bottom + 4 + 'px';
    dialog.style.bottom = up ? innerHeight - rect.top + 4 + 'px' : 'auto';
  }
  field.focus({preventScroll:true});
  picker = dialog;
  document.body.append(dialog);
  dialog.onclose = () => {
    window.removeEventListener('resize',position);
    dialog.remove();
    if (picker === dialog) picker = null;
    fitOverlay();
    update();
  };
  position();
  window.addEventListener('resize',position);
  dialog.showModal();
  fitOverlay();
  (search || (selected?.disabled ? null : selected) || choices()[0])?.focus({preventScroll:true});
  selected?.scrollIntoView({block:'nearest'});
}
document.addEventListener('mousedown',event => {
  if (event.button === 0 && canPick(event.target)) event.preventDefault();
},true);
document.addEventListener('click',event => {
  if (!canPick(event.target)) return;
  event.preventDefault();
  openOptions(event.target);
},true);
document.addEventListener('keydown',event => {
  if (picker?.open) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      picker.close();
    }
    return;
  }
  if (canPick(event.target) && ['Enter',' ','F4'].includes(event.key)) {
    event.preventDefault();
    openOptions(event.target);
  }
},true);

// Adds keyboard behavior to the existing dialogs; all close/save handlers remain authoritative.
const modalSelector = '.modal-backdrop.open > .modal, #u4ImportModalRoot.open > .u4-import-modal, .u4-match-dialog, .u4-validation-dialog';
const focusSelector = 'button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),a[href],summary,[tabindex]:not([tabindex="-1"])';
const visible = element => element.isConnected && element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden';
const focusable = dialog => [...dialog.querySelectorAll(focusSelector)].filter(element => visible(element) && !element.closest('[inert]'));
const fields = dialog => JSON.stringify([...dialog.querySelectorAll('input,select,textarea')].map(field => [field.id || field.name, field.type === 'checkbox' || field.type === 'radio' ? field.checked : field.value]));
let active = null, lastOutside = null, pendingRestore = null, sequence = 0;
const sessions = new WeakMap(), inerted = new Map();
// Native forms and click-to-save editors both report invalid fields here.
const fieldErrors = new WeakMap();
let firstInvalid = null;
function fieldMessage(field) {
  const {validity, type} = field;
  if (validity.customError) return field.validationMessage;
  if (validity.badInput) return type === 'number' ? 'Vul een geldig getal in.' : 'Controleer de invoer.';
  if (validity.valueMissing) {
    if (type === 'select-one') return 'Maak een keuze.';
    if (type === 'date') return 'Vul een datum in.';
    if (type === 'month') return 'Kies een maand.';
    if (type === 'file') return 'Kies een bestand.';
    if (type === 'email') return 'Vul een e-mailadres in.';
    if (type === 'password') return 'Vul een wachtwoord in.';
    if (type === 'url') return 'Vul een link in.';
    if (field.closest('.field-unit')?.dataset.unit === '€') return 'Vul een bedrag in.';
    if (field.closest('.field-unit')?.dataset.unit === '%') return 'Vul een percentage in.';
    return 'Vul dit veld in.';
  }
  if (validity.typeMismatch) return type === 'email' ? 'Vul een geldig e-mailadres in.' : 'Vul een geldige link in.';
  if (validity.tooShort) return 'Gebruik minimaal ' + field.minLength + ' tekens.';
  if (validity.stepMismatch && field.step === '0.01') return 'Gebruik maximaal twee decimalen.';
  return field.validationMessage;
}
function clearFieldError(field) {
  const error = fieldErrors.get(field);
  if (!error) return;
  const ids = (field.getAttribute('aria-describedby') || '').split(' ').filter(id => id !== error.id);
  if (ids.length) field.setAttribute('aria-describedby', ids.join(' '));
  else field.removeAttribute('aria-describedby');
  field.removeAttribute('aria-invalid');
  error.remove();
  fieldErrors.delete(field);
}
document.addEventListener('invalid', event => {
  const field = event.target;
  if (!field.matches('input:not([type=checkbox],[type=radio]),select,textarea')) return;
  event.preventDefault();
  let error = fieldErrors.get(field);
  if (!error) {
    error = document.createElement('span');
    error.className = 'field-error';
    error.id = 'finize-field-error-' + (++sequence);
    // Keep the description out of the wrapping label's accessible name.
    error.setAttribute('aria-hidden', 'true');
    (field.closest('.field-unit') || field).after(error);
    field.setAttribute('aria-describedby', [field.getAttribute('aria-describedby'), error.id].filter(Boolean).join(' '));
    fieldErrors.set(field, error);
  }
  field.setAttribute('aria-invalid', 'true');
  error.textContent = fieldMessage(field);
  if (firstInvalid) return;
  firstInvalid = field;
  requestAnimationFrame(() => {
    firstInvalid = null;
    if (!field.isConnected || !fieldErrors.has(field)) return;
    for (let parent = field.closest('details'); parent; parent = parent.parentElement?.closest('details')) parent.open = true;
    if (!visible(field)) return;
    field.focus({preventScroll:true});
    field.scrollIntoView({block:'center', inline:'nearest'});
  });
}, true);
for (const type of ['input', 'change']) {
  document.addEventListener(type, event => {
    if (fieldErrors.has(event.target) && event.target.validity.valid) clearFieldError(event.target);
  });
}
document.addEventListener('reset', event => {
  for (const field of event.target.elements) clearFieldError(field);
});

function openerSelector(element) {
  if (!element) return null;
  if (element.id) return `#${CSS.escape(element.id)}`;
  for (const attribute of ['data-open-income-overview','data-open-owner-variable','data-open-goal-editor','data-personal-saving-edit','data-u3-planning-owner','data-open-personal-transaction','data-open-joint-transaction','data-tab','data-p3-info','data-p3-action']) {
    if (element.hasAttribute(attribute)) return `[${attribute}="${CSS.escape(element.getAttribute(attribute))}"]`;
  }
  if (element.matches('.ux-card-primary')) {
    for (const attribute of ['data-open-income-overview','data-u5-select-goal','data-edit-joint-transaction','data-edit-personal-transaction']) {
      const card=element.closest(`[${attribute}]`);
      if (card) return `[${attribute}="${CSS.escape(card.getAttribute(attribute))}"] > .ux-card-primary`;
    }
  }
  return null;
}

function unlock() {
  for (const [element, wasInert] of inerted) element.inert = wasInert;
  inerted.clear();
}
function lock(dialog) {
  // Inert siblings along the ancestor path, including other open dialog roots.
  for (let branch = dialog; branch.parentElement; branch = branch.parentElement) {
    for (const sibling of branch.parentElement.children) {
      if (sibling === branch || ['SCRIPT','STYLE','LINK'].includes(sibling.tagName)) continue;
      inerted.set(sibling, sibling.inert); sibling.inert = true;
    }
    if (branch.parentElement === document.body) break;
  }
}
function closeButton(dialog) {
  return [...dialog.querySelectorAll('button')].find(button => !button.disabled && visible(button) &&
    (/^(sluiten|annuleren)$/i.test(button.textContent.trim()) || button.getAttribute('aria-label') === 'Sluiten'));
}
function allowClose(dialog) {
  const session = sessions.get(dialog);
  // Import editors already preserve their concepts through their own close handlers.
  if (!session?.edited || dialog.closest('#u4ImportModalRoot') || fields(dialog) === session.initial) return true;
  if (!confirm('Je hebt wijzigingen die nog niet zijn opgeslagen. Sluiten zonder opslaan?')) return false;
  session.initial = fields(dialog); session.edited = false;
  return true;
}
// On phones the keyboard can shrink the visual viewport without changing dvh.
function fitOverlay() {
  const view = window.visualViewport;
  const root = document.documentElement.style;
  if ((!active && !picker?.open) || !view || view.scale !== 1 || view.height >= innerHeight - 1) {
    root.removeProperty('--visible-height');
    root.removeProperty('--keyboard-offset');
    return;
  }
  root.setProperty('--visible-height', view.height + 'px');
  root.setProperty('--keyboard-offset', Math.max(0,innerHeight - view.height - view.offsetTop) + 'px');
}
window.visualViewport?.addEventListener('resize', fitOverlay);
window.visualViewport?.addEventListener('scroll', fitOverlay);

function prepareForm(dialog) {
  const head = dialog.firstElementChild;
  const close = [...head.querySelectorAll('button')].find(button => /^sluiten$/i.test(button.textContent.trim()));
  if (close) {
    close.setAttribute('aria-label','Sluiten');
    close.classList.remove('text-button','ghost');
    close.classList.add('icon-button');
    close.innerHTML = iconSvg('close');
  }
  if (!dialog.matches('.modal')) return;
  dialog.dataset.overlay = dialog.matches('.transaction-entry-menu') ? 'compact' :
    dialog.matches('.income-sheet,.budget-transactions-modal,.u2-process-modal,.u3-admin-modal:has(> .p3-allowance-grid)') ? 'standard' : 'full';
  head.classList.add('overlay-header');
  const body = document.createElement('div');
  body.className = 'overlay-content';
  const actions = dialog.lastElementChild;
  if (actions.matches('.modal-actions,.joint-variable-editor-actions,.fixed-editor-actions')) {
    actions.classList.add('overlay-actions');
  }
  // Retain original controls, event listeners and the browser's form state.
  const focused = document.activeElement;
  while (head.nextElementSibling && !head.nextElementSibling.matches('.overlay-actions')) {
    body.append(head.nextElementSibling);
  }
  head.after(body);
  if (body.contains(focused)) focused.focus({preventScroll:true});
  if (dialog.dataset.overlay === 'standard') addSheetHandle(dialog);
}

function update() {
  if (picker?.open) {
    if (visible(picker.sourceField)) return;
    picker.close();
  }
  const dialogs = [...document.querySelectorAll(modalSelector)].filter(visible);
  const next = dialogs.at(-1) || null;
  if (next === active) {
    // Some existing close handlers redraw the dashboard and load its cards asynchronously.
    if (!next && pendingRestore) {
      const target=[...document.querySelectorAll(pendingRestore.selector)].find(visible);
      if (target) { pendingRestore=null; target.focus({preventScroll:true}); }
      else if (performance.now()>pendingRestore.until) pendingRestore=null;
    }
    return;
  }
  const previous = active, oldSession = previous && sessions.get(previous);
  unlock(); active = next;
  fitOverlay();
  if (!next) {
    const replacement = oldSession?.openerSelector && [...document.querySelectorAll(oldSession.openerSelector)].find(visible);
    const target = oldSession?.opener?.isConnected ? oldSession.opener : replacement ||
      [...document.querySelectorAll('button')].find(button => visible(button) && oldSession?.openerLabel && button.getAttribute('aria-label') === oldSession.openerLabel);
    if (target && visible(target) && !target.closest('[inert]')) target.focus({ preventScroll: true });
    else if (previous) {
      if (oldSession?.openerSelector) pendingRestore={selector:oldSession.openerSelector,until:performance.now()+2000};
      [...document.querySelectorAll('.tab-btn.active,.bottom-nav-btn.active')].find(visible)?.focus({ preventScroll: true });
    }
    return;
  }
  pendingRestore=null;
  let informationOpener = null;
  for (const panel of document.querySelectorAll('[popover]')) {
    const nativeOpen = typeof panel.hidePopover === 'function' && panel.matches(':popover-open');
    if (next.contains(panel) || !nativeOpen && panel.dataset.open !== 'true') continue;
    const control = panel.id && document.querySelector(`[aria-controls="${CSS.escape(panel.id)}"]`);
    if (panel.contains(lastOutside)) informationOpener = control;
    if (nativeOpen) panel.hidePopover();
    else delete panel.dataset.open;
    control?.setAttribute('aria-expanded','false');
  }
  if (!sessions.has(next)) {
    prepareForm(next);
    const focused = document.activeElement;
    const opener = informationOpener || (!next.contains(focused) && focused !== document.body ? focused : lastOutside);
    sessions.set(next, { opener, openerSelector:openerSelector(opener), openerLabel:opener?.getAttribute('aria-label'),
      initial: fields(next), edited: false });
    // Adding or removing a budget category redraws the entire form.
    if (previous?.matches('.joint-variable-fullscreen-editor') && next.matches('.joint-variable-fullscreen-editor')) {
      sessions.set(next, {...oldSession, edited:true});
    }
  }
  next.setAttribute('role', 'dialog'); next.setAttribute('aria-modal', 'true');
  if (!next.hasAttribute('aria-label') && !next.hasAttribute('aria-labelledby')) {
    const heading = next.querySelector('h1,h2,h3');
    if (heading) { heading.id ||= `finize-dialog-title-${++sequence}`; next.setAttribute('aria-labelledby',heading.id); }
    else next.setAttribute('aria-label','Finize venster');
  }
  lock(next);
  if (oldSession?.opener && next.contains(oldSession.opener) && visible(oldSession.opener)) oldSession.opener.focus({ preventScroll:true });
  if (!next.contains(document.activeElement)) {
    const initial = focusable(next).find(element => element.matches('input:not([type="checkbox"]):not([type="file"]),select,textarea')) || focusable(next).find(element => !element.matches('.sheet-handle'));
    if (initial) {
      initial.focus({ preventScroll: true });
      const body = initial.closest('.overlay-content');
      if (body && initial.getBoundingClientRect().bottom > body.getBoundingClientRect().bottom) {
        initial.scrollIntoView({block:'nearest'});
      }
    }
    else { next.tabIndex = -1; next.focus({ preventScroll: true }); }
  }
}
document.addEventListener('focusin', event => {
  if (picker?.open || event.target.closest('.remove-confirm,.form-sheet')) return;
  // Existing open handlers may focus the dialog before the observer runs.
  // Do not mistake that first internal focus for the element that opened it.
  if (!active && !event.target.closest(modalSelector)) lastOutside = event.target;
  else if (active && !active.contains(event.target)) (focusable(active)[0] || active).focus({ preventScroll:true });
});
document.addEventListener('pointerdown',()=>{pendingRestore=null;},true);
for (const type of ['input','change']) document.addEventListener(type, event => {
  if (active?.contains(event.target)) sessions.get(active).edited = true;
}, true);
document.addEventListener('click', event => {
  if (!active || event.target.closest('.remove-confirm,.form-sheet')) return;
  const button = event.target.closest('button');
  const isClose = button && active.contains(button) &&
    (button.matches('[data-u3-back-planning],[data-budget-back]') || /^(sluiten|annuleren)$/i.test(button.textContent.trim()) || button.getAttribute('aria-label') === 'Sluiten');
  const isBackdrop = event.target === active.parentElement;
  if ((isClose || isBackdrop) && !allowClose(active)) { event.preventDefault(); event.stopImmediatePropagation(); }
}, true);
document.addEventListener('keydown', event => {
  if (picker?.open || event.target.closest?.('.remove-confirm,.form-sheet') || !active || event.defaultPrevented) return;
  if (event.key === 'Escape') {
    // Reuse the existing button, including its draft preservation and validation behavior.
    const button = closeButton(active);
    if (button) { event.preventDefault(); event.stopImmediatePropagation(); button.click(); }
    return;
  }
  if (event.key !== 'Tab') return;
  const items = focusable(active), first = items[0], last = items.at(-1);
  if (!first) { event.preventDefault(); active.focus(); return; }
  if (!active.contains(document.activeElement) || event.shiftKey && document.activeElement === first || !event.shiftKey && document.activeElement === last) {
    event.preventDefault(); (event.shiftKey ? last : first).focus();
  }
}, true);
new MutationObserver(update).observe(document.body, { subtree:true, childList:true, attributes:true, attributeFilter:['class','hidden'] });
update();
