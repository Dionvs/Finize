const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
  + require('./helpers/runtime-source.cjs')
  + fs.readFileSync(path.join(__dirname, '..', 'app.css'), 'utf8');

assert.equal((html.match(/<script\b/g) || []).length, (html.match(/<\/script>/g) || []).length, 'Ongebalanceerde script-tags');
assert.equal((html.match(/<details\b/g) || []).length, (html.match(/<\/details>/g) || []).length, 'Ongebalanceerde details-tags');
assert.doesNotMatch(
  html,
  /<details[^>]*>\s*<summary>\s*<span>\s*<\/span>[\s\S]*?<\/summary>\s*<div[^>]*>\s*<\/div>\s*<\/details>/,
  'Leeg accordeonblok gevonden'
);

for (const tab of ['dashboard', 'gezamenlijk', 'dion', 'dara', 'spaardoelen']) {
  assert.match(html, new RegExp(`data-tab="${tab}"`), `Navigatietab ${tab} ontbreekt`);
}

for (const id of ['tab-dashboard', 'tab-gezamenlijk', 'tab-dion', 'tab-dara', 'tab-spaardoelen']) {
  assert.match(html, new RegExp(`id="${id}"`), `Tabpaneel ${id} ontbreekt`);
}

assert.match(html, /function renderMobileTransactions\(tabId,owner\)/, 'Mobiele transacties ontbreken');
assert.match(html, /renderMobileLedger\(el,owner,accountMonthView\(owner\),mobileLedger\)/);
assert.doesNotMatch(html, /data-ledger-overview|data-ledger-back/);
assert.match(html, /function u3OpenPlanning\(owner='',\{includeIncome=false\}=\{\}\)/, 'Maandplanning ontbreekt');
assert.match(html, /u3OpenPlanning\('gezamenlijk',\{includeIncome:true\}\)/, 'Inkomstenoverzicht opent de maandplanning');
assert.match(html, /function u3OpenFixedOverview\(fixed,owner\)/, 'Rekeningoverzicht opent het beheer van vaste lasten');

console.log('UPDATE3_UI_STRUCTURE_OK');
