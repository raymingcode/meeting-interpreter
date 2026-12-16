import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const style=fs.readFileSync(new URL('../public/style.css',import.meta.url),'utf8');

test('semantic pending area has its own manually accessible finish-section control',()=>{
 const panel=html.split('id="pending-text"')[0];
 assert.match(panel,/待補完的句子/);
 assert.match(panel,/id="finish-pending-btn"/);
 assert.match(panel,/aria-describedby="pending-caption"/);
 assert.match(html,/id="finish-btn"/);
 assert.match(style,/\.pending-finish-btn/);
});
test('both finish controls invoke the same existing force-commit mechanism and track socket readiness',()=>{
 assert.match(app,/ui\.finish\.addEventListener\('click',finishSection\)/);
 assert.match(app,/ui\.finishPending\.addEventListener\('click',finishSection\)/);
 assert.match(app,/function finishSection\(\)\s*\{/);
 assert.match(app,/send\(\{type:'commit',force:true\}\)/);
 assert.match(app,/send\(\{type:'force'\}\)/);
 for(const state of ['!state.ready','false','true']) {
   assert.ok(app.includes(`ui.finishPending.disabled=${state};`));
 }
});
