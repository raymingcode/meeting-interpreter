import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mixedPlan,checkMixedTranslation} from '../mixed-v257.js';
import {checkLanguageDirection} from '../direction.js';
test('V2.5.7: only whole sentences in both languages make a segment bilingual',()=>{
  assert.equal(mixedPlan('我們這週的 CMP slurry 測試結果在 MLCC 的 reliability test 上表現很好，所以下個月會開始 mass production。'),null,'Chinese with English terms');
  assert.equal(mixedPlan('這週測試結果很好，所以我們 plan to start mass production next month 這樣子。'),null,'intra-sentence code switch');
  assert.equal(mixedPlan('我覺得 the defect rate is high 啦'),null);
  assert.equal(mixedPlan('So basically what we saw is that the viscosity drifts after two weeks.'),null,'English only');
  const p=mixedPlan('We need to finish the validation this week. 好，那我們下週再來討論細節。');
  assert.deepEqual(p.map(r=>r.lang),['en','zh']);
  const q=mixedPlan('我們說，這就是這個材料。 If we take that as the example, what is the model?  人工智慧證明要更積極更優雅別人才覺得');
  assert.deepEqual(q.map(r=>r.lang),['zh','en','zh']);
});
test('V2.5.7: bilingual validation rejects any sentence left untranslated',()=>{
  const src='We need to finish the validation this week. 好，那我們下週再來討論細節。';
  assert.equal(checkMixedTranslation(src,'我們這週需要完成驗證。Okay, let’s discuss the details next week.').ok,true);
  assert.equal(checkMixedTranslation(src,'We need to finish the validation this week. Okay, let’s discuss the details next week.').ok,false);
  assert.equal(checkMixedTranslation(src,'我們這週需要完成驗證。好，那我們下週再來討論細節。').ok,false);
  assert.equal(checkLanguageDirection(src,'我們這週需要完成驗證。Okay, let’s discuss the details next week.','mixed','mixed').ok,true);
  assert.equal(checkLanguageDirection(src,'Here is the translation: 我們這週需要完成驗證。','mixed','mixed').ok,false);
});
test('V2.5.7: final translation, preview and direction retry all use the bilingual path',()=>{
  const s=readFileSync(new URL('../server.js',import.meta.url),'utf8');
  assert.match(s,/const plan = mixedPlan\(transcript\)/);
  assert.match(s,/\.\.\.\(plan \? \[MIXED_INSTRUCTION\] : \[\]\)/);
  assert.match(s,/targetOverride==='mixed'/);
  assert.match(s,/mixedPlan\(snapshot\)\?'mixed':sourceLanguageV23\(snapshot,speakerProfile\)\);/);
  assert.match(s,/const lang=mixedPlan\(text\)\?'mixed'/);
});
test('V2.5.7: a paraphrased but untranslated English sentence is caught',()=>{
  const src='你是不需要，他可以寫出大段的論證。Australia也覺得就是跟不同一樣的  There are a lot of these categories, you know, like watching these ten plus million lines of verified proofs that machines can just spit out in a few hours, right?';
  const leaked='You don’t need it; he can write long, substantial arguments. Australia also feels that it’s just different.\nThere are a lot of these categories, like looking at these more than ten million lines of verified proofs that machines can just spit out in a few hours, right?';
  assert.equal(checkMixedTranslation(src,leaked).ok,false);
  assert.equal(checkMixedTranslation(src,'You don’t need it; he can write long arguments. Australia also feels it’s different. 這類東西有很多，像是看著機器在幾小時內就產出上千萬行經過驗證的證明，對吧？').ok,true);
});
