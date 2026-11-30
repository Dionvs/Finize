const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8')+require('./helpers/runtime-source.cjs');
const sw=fs.readFileSync(path.join(root,'service-worker.js'),'utf8');
const progress=fs.readFileSync(path.join(root,'UPDATE-4-PROGRESS.md'),'utf8');

assert.match(html,/U3_SCHEMA_VERSION\s*=\s*CURRENT_SCHEMA_VERSION/);
assert.match(html,/Werkelijk inkomen aanpassen/);
assert.doesNotMatch(html,/id="u3CloseMonth"/);
assert.match(html,/window\.CloudAdapter\s*=\s*CloudAdapter/);
assert.match(html,/finize:cloud-connected/);
require('./helpers/release-shell.cjs').assertReleaseShell(fs.readFileSync(path.join(root,'index.html'),'utf8'),sw);
assert.match(sw,/\.\/app\.js/);
assert.match(sw,/\.\/app\.css/);
for(const file of ['update-4-datamodel.md','update-4-changelog.md','update-4-handmatig-testverslag.md']){
  assert.equal(fs.existsSync(path.join(root,'docs',file)),true,`${file} ontbreekt`);
}
assert.match(progress,/Fase 7/);
console.log('UPDATE4_FINAL_REGRESSION_OK');
