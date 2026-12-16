import test from 'node:test';
import assert from 'node:assert/strict';
import {detectSourceLanguage,checkLanguageDirection,ensureOppositeLanguage} from '../direction.js';

const decision=(translation,source_language='zh')=>({complete:true,translation,source_language,reason:''});
test('Chinese with scientific terms is still Chinese',()=>{
  assert.equal(detectSourceLanguage('我們今天討論 PAA-co-MA 和 MLCC 的 CMP Slurry 配方','en'),'zh');
  assert.equal(detectSourceLanguage('請確認 TiO2'), 'zh');
});
test('English with a Chinese name stays English',()=>{
  assert.equal(detectSourceLanguage('Our company will visit 台北 next week.', 'en'),'en');
});
test('reject Chinese repetition and accept English translation',()=>{
  const original='今天下午三點，我們要討論新產品開發計畫。';
  assert.equal(checkLanguageDirection(original, original,'en').ok,false);
  assert.equal(checkLanguageDirection(original,'We will discuss the new product development plan at three o’clock.','en').ok,true);
});
test('reject English repeat, permit Chinese translation with jargon',()=>{
  assert.equal(checkLanguageDirection('We need to review CMP slurry.', 'We need to review CMP slurry.','en').ok,false);
  assert.equal(checkLanguageDirection('We need to review CMP slurry.', '我們需要檢視 CMP slurry。','en').ok,true);
});
test('do not accept mostly Chinese output for Chinese speech',()=>{
  assert.equal(checkLanguageDirection('我想討論產品設計。','我們要 go discuss the product','zh').ok,false);
});
test('repair wrong-language first response',async()=>{
  let attempts=0;const logs=[];
  const d=await ensureOppositeLanguage('今天討論新產品開發',decision('今天討論新產品開發'),async(target)=>{
    attempts++; assert.equal(target,'en');return decision('Today we will discuss new product development.');
  },message=>logs.push(message));
  assert.equal(attempts,1);assert.equal(d.source_language,'zh');assert.equal(d.translation,'Today we will discuss new product development.');
  assert.equal(logs.length,2);
});
test('two failed repair attempts block the wrong-language translation',async()=>{
  let count=0;
  await assert.rejects(()=>ensureOppositeLanguage('今天討論新產品開發',decision('今天討論新產品開發'),async()=>{
    count++;return decision('今天討論新產品開發');
  }),/中英方向檢查失敗/);
  assert.equal(count,2);
});
test('do not retranslate incomplete utterances',async()=>{
  let n=0;const result=await ensureOppositeLanguage('如果今天', {complete:false,source_language:'zh',translation:''},async()=>{n++});
  assert.equal(result.complete,false);assert.equal(n,0);
});
