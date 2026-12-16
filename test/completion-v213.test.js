import test from 'node:test';
import assert from 'node:assert/strict';
import {hasChineseSpeech,hasOpenChineseSyntax,confidentChineseEnding,recoverChineseGate} from '../completion.js';

const rejected={complete:false,source_language:'zh',translation:'',reason:'waiting'};
const accepted={complete:true,source_language:'zh',translation:'We will discuss the new product development plan at 3 p.m.',reason:''};

test('Chinese utterance with punctuation is eligible for conservative fallback',()=>{
  assert.equal(confidentChineseEnding('今天下午三點，我們要討論新產品開發計畫。'),true);
});
test('Chinese utterance without punctuation with complete clause is also eligible',()=>{
  assert.equal(confidentChineseEnding('今天下午三點，我們要討論新產品開發計畫'),true);
});
test('mixed technical terms do not override Chinese identification',()=>{
  assert.equal(hasChineseSpeech('今天討論 PAA 的製程'),true);
});
test('unfinished Chinese connectors are never forced',()=>{
  for(const sentence of ['如果今天下雨', '因為', '我們要', '我們想要討論 PAA 和', '雖然今天要開會。']){
    assert.equal(hasOpenChineseSyntax(sentence),true,sentence);
    assert.equal(confidentChineseEnding(sentence),false,sentence);
  }
});
test('a first rejection gets a second opinion which may finish directly',async()=>{
  const calls=[];
  const result=await recoverChineseGate('我們今天要討論新產品開發計畫。', rejected,async x=>{calls.push(x);return accepted});
  assert.deepEqual(calls,[{forced:false,secondOpinion:true}]);
  assert.equal(result.translation,accepted.translation);
});
test('two rejections of a confident closed Chinese sentence permit safe forced translation',async()=>{
  const calls=[];
  const result=await recoverChineseGate('今天下午三點，我們要討論新產品開發計畫。',rejected,async x=>{
    calls.push(x);return x.forced?accepted:rejected;
  });
  assert.deepEqual(calls,[{forced:false,secondOpinion:true},{forced:true,secondOpinion:false}]);
  assert.equal(result.complete,true);
});
test('a clearly unfinished clause remains pending without calling API again',async()=>{
  let count=0;
  const result=await recoverChineseGate('如果今天下雨',rejected,async()=>{count++;return accepted});
  assert.equal(count,0);assert.equal(result.complete,false);
});
test('an uncertain Chinese fragment stays pending if both models reject',async()=>{
  let count=0;
  const result=await recoverChineseGate('今天我們討論開發',rejected,async()=>{count++;return rejected});
  assert.equal(count,1);assert.equal(result.complete,false);
});
test('English source is untouched by the Chinese fallback',async()=>{
  let count=0;
  await recoverChineseGate('If we went to Hollywood',rejected,async()=>{count++;return accepted});
  assert.equal(count,0);
});
