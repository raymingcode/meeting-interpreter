import test from 'node:test';
import assert from 'node:assert/strict';
import {checkLanguageDirection,ensureOppositeLanguage} from '../direction.js';
test('English-led code switch can be validated as Chinese target',()=>{
 const src='We should review 這個配方 for the next trial';
 assert.equal(checkLanguageDirection(src,'我們應該在下一次試驗前檢視這個配方。','en','en').ok,true);
 assert.equal(checkLanguageDirection(src,'We should review 這個配方 for the next trial','en','en').ok,false);
});
test('Chinese-led code switch must not publish Chinese as translation',async()=>{
 const source='我們今天討論 PAA dispersion';
 let repairs=0;
 const decision=await ensureOppositeLanguage(source,{complete:true,source_language:'mixed',translation:source},async(t)=>{
  assert.equal(t,'en');repairs++;
  return {complete:true,source_language:'zh',translation:'Today we discuss PAA dispersion.'};
 },()=>{},'zh');
 assert.equal(repairs,1);
 assert.equal(decision.source_language,'zh');
});
