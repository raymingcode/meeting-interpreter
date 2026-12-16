import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewSource,previewDelayMs} from '../preview-helpers-v221.js';
test('partial ASR text can generate a preview even before a final transcript',()=>{
  assert.equal(previewSource('', ['今天下午','要開會']),'今天下午 要開會');
});
test('previous committed segments and new deltas form a growing live preview',()=>{
  assert.equal(previewSource('今天下午',[]), '今天下午');
  assert.equal(previewSource('今天下午',['我們要討論新產品']), '今天下午 我們要討論新產品');
});
test('preview pace differs between live and hybrid modes',()=>{
  assert.equal(previewDelayMs('live',1000,2000),1200);
  assert.equal(previewDelayMs('hybrid',1000,2000),2600);
  assert.equal(previewDelayMs('live',1000,5000),0);
});
test('continuous speaking no longer drops result because source text grows',()=>{
  const src=readFileSync(new URL('../server.js',import.meta.url),'utf8');
  assert.ok(!src.includes('if (revision===previewRevision && pendingText.endsWith(snapshot))'));
  assert.ok(src.includes('revision!==previewRevision'));
  assert.ok(src.includes('scheduleProvisional(); // V2.2.1'));
  assert.ok(src.includes('V2.2.1_PREVIEW_RELIABILITY'));
});
test('preview subtitles cannot be recorded or spoken automatically',()=>{
  const src=readFileSync(new URL('../server.js',import.meta.url),'utf8');
  assert.ok(src.includes("if(committedAction(wasPreview,wasForced)==='preview')"));
  assert.ok(src.includes("send({type:'preview_translation'"));
  assert.ok(src.includes("if(clientMode==='voice') queueVoice"));
});
