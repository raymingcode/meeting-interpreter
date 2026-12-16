import test from 'node:test';
import assert from 'node:assert/strict';
import { joinSegments, extractOutputText, parseDecision, remainingAfterTranslation, safeGlossary } from '../core.js';

test('segments join across speech pauses', () => {
  assert.equal(joinSegments('But he is', 'a leader for China.'), 'But he is a leader for China.');
  assert.equal(joinSegments('您好', '您好'), '您好');
  assert.equal(joinSegments('明天', '，開會'), '明天，開會');
});
test('model output extraction', () => {
  assert.equal(extractOutputText({output:[{content:[{type:'output_text', text:'{"complete":true}'}]}]}),'{"complete":true}');
});
test('semantic response parses complete and incomplete', () => {
  assert.equal(parseDecision('{"complete":false,"source_language":"en","translation":"","reason":"trailing and"}').complete,false);
  assert.equal(parseDecision('```json\n{"complete":true,"source_language":"zh","translation":"We cooperate.","reason":""}\n```').translation, 'We cooperate.');
  assert.throws(() => parseDecision('{"complete":true,"source_language":"zh","translation":""}'));
});
test('translation should not drop new text arriving during fetch', () => {
  assert.equal(remainingAfterTranslation('Hello world. Next sentence', 'Hello world.'), 'Next sentence');
});
test('glossary truncation and normalization', () => {
  assert.equal(safeGlossary('PAA\r\nMLCC'), 'PAA\nMLCC');
  assert.equal(safeGlossary('x'.repeat(5000)).length, 4000);
});
