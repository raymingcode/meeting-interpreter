import test from 'node:test';
import assert from 'node:assert/strict';
import {checkLanguageDirection,looksLikeMetaCommentary} from '../direction.js';
import {readFileSync} from 'node:fs';
const src='我們這週的 CMP slurry 測試結果在 MLCC 的 reliability test 上表現很好，所以下個月會開始 mass production。';
test('V2.5.4: model self-explanations are rejected and trigger the existing re-translation',()=>{
  const leaked='We’re open to translating Chinese-led speech into English when the dominant clause is Chinese. Here, the transcript is Mandarin, so the translation should be in professional English: “Our CMP slurry test results were very good.”';
  assert.equal(looksLikeMetaCommentary(leaked),true);
  const r=checkLanguageDirection(src,leaked,'zh');
  assert.equal(r.ok,false);assert.match(r.reason,/說明文字/);
  assert.equal(checkLanguageDirection(src,'This week’s CMP slurry test results performed very well in the MLCC reliability test, so mass production will start next month.','zh').ok,true);
  assert.equal(checkLanguageDirection('The supplier confirmed the results.','原文為英文，翻譯如下：供應商確認了結果。','en').ok,false);
  assert.equal(checkLanguageDirection('The supplier confirmed the results.','供應商已確認結果。','en').ok,true);
});
test('V2.5.4: genuine speech about translation is not blocked',()=>{
  const s='Please make sure the translation is reviewed by legal before we send it.';
  const t='請確保翻譯在寄出前經過法務審閱。';
  assert.equal(checkLanguageDirection(s,t,'en').ok,true);
  const s2='We need the English-led version of the contract and the Chinese-led one.';
  assert.equal(checkLanguageDirection(s2,'我們需要以英文為主的合約版本和以中文為主的版本。','en').ok,true);
});
test('V2.5.6: final and preview translation both use interpreter-style fluency rules',()=>{
  const src=readFileSync(new URL('../server.js',import.meta.url),'utf8');
  assert.match(src,/const INTERPRETER_STYLE_V256 = \[/);
  assert.match(src,/\.\.\.INTERPRETER_STYLE_V256,/);
  assert.match(src,/INTERPRETER_STYLE_V256\.join\(' '\)/);
  assert.match(src,/keep ONLY the corrected version/);
  assert.match(src,/Keep EVERY fact, number/);
});
