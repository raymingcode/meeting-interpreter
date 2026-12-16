import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeInterpretationMode,previewIntervalMs,canCommitPreview,committedAction} from '../public/mode-policy-v22.js';
test('mode selection validates input and has independent latency policies',()=>{
  assert.equal(normalizeInterpretationMode('garbage'),'hybrid');
  assert.equal(normalizeInterpretationMode('sentence'),'sentence');
  assert.equal(previewIntervalMs('sentence'),Infinity);
  assert.equal(previewIntervalMs('live'),2200);
  assert.equal(previewIntervalMs('hybrid'),3600);
});
test('short or forged preview cannot trigger excessive realtime commits',()=>{
  assert.equal(canCommitPreview('hybrid',false,true,71999,3000),false);
  assert.equal(canCommitPreview('live',false,true,72000,1999),false);
  assert.equal(canCommitPreview('live',false,true,72000,2200),false,'V2.5.4: fixed-interval slices disabled');
  assert.equal(canCommitPreview('sentence',false,true,96000,9000),false);
  assert.equal(canCommitPreview('live',true,true,96000,9000),false);
});
test('interim transcription must not finalize the semantic gate',()=>{
  assert.equal(committedAction(true,false),'preview');
  assert.equal(committedAction(true,true),'final');
  assert.equal(committedAction(false,false),'final');
});
test('V2.1.4 safety and replay handlers remain available',()=>{
  const src=readFileSync(new URL('../server.js',import.meta.url),'utf8');
  assert.match(src,/ensureOppositeLanguage/);
  assert.match(src,/replay_translation/);
  assert.match(src,/wasPreview/);
  assert.match(src,/committedAction\(wasPreview,wasForced\)/);
  assert.match(src,/if\(clientMode==='voice'\) queueVoice/);
});
test('browser exposes all three mode choices and still offers output/replay',()=>{
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  for(const mode of ['sentence','live','hybrid']) assert.match(html,new RegExp('data-interpretation="'+mode+'"'));
  assert.match(html,/id="replay-btn"/);
  assert.match(html,/data-mode="text"/);
  assert.match(html,/data-mode="voice"/);
  assert.match(html,/id="finish-btn"/);
});
