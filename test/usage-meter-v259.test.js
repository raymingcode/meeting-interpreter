import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ratesFromEnv, costOfResponses, costOfRealtime, costOfAudioBytes, createUsageMeter, parseBalanceInput } from '../usage-meter-v259.js';

const rates = ratesFromEnv({});
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('responses usage cost uses input, cached and output prices', () => {
  close(costOfResponses({ input_tokens: 1_000_000, input_tokens_details: { cached_tokens: 0 }, output_tokens: 0 }, rates), rates.translateIn);
  close(costOfResponses({ input_tokens: 1000, input_tokens_details: { cached_tokens: 1000 }, output_tokens: 1000 }, rates), (1000 * rates.translateCached + 1000 * rates.translateOut) / 1e6);
  assert.equal(costOfResponses(undefined, rates), 0);
});

test('realtime usage cost separates audio and text tokens', () => {
  const u = { input_tokens: 100, output_tokens: 500, input_token_details: { text_tokens: 100, audio_tokens: 0 }, output_token_details: { text_tokens: 50, audio_tokens: 450 } };
  close(costOfRealtime(u, rates), (100 * rates.speakTextIn + 50 * rates.speakTextOut + 450 * rates.speakAudioOut) / 1e6);
});

test('audio bytes cost is per minute of 24 kHz PCM16', () => {
  close(costOfAudioBytes(48000 * 60, rates), rates.transcribePerMin);
});

test('env overrides prices; bad values fall back to defaults', () => {
  const r = ratesFromEnv({ PRICE_TRANSCRIBE_PER_MIN: '0.01', PRICE_TRANSLATE_INPUT_PER_M: 'abc' });
  assert.equal(r.transcribePerMin, 0.01);
  assert.equal(r.translateIn, rates.translateIn);
});

test('meter tracks today, month and balance; persists across restarts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meter-'));
  const file = path.join(dir, 'ledger.json');
  let t = new Date(2026, 11, 16, 10, 0, 0);
  const m = createUsageMeter({ file, rates, now: () => t, saveDelayMs: 1 });
  m.addAudioBytes(48000 * 60 * 10); // 10 minutes
  const tenMin = 10 * rates.transcribePerMin;
  assert.equal(m.summary().balance, null);
  m.setBalance(20);
  m.addAudioBytes(48000 * 60 * 10);
  let s = m.summary();
  close(s.today, Math.round(2 * tenMin * 10000) / 10000);
  close(s.balance.spent, Math.round(tenMin * 10000) / 10000);
  close(s.balance.remaining, Math.round((20 - tenMin) * 10000) / 10000);
  m.flush();
  t = new Date(2026, 11, 17, 9, 0, 0);
  const m2 = createUsageMeter({ file, rates, now: () => t });
  s = m2.summary();
  assert.equal(s.today, 0);
  close(s.month, Math.round(2 * tenMin * 10000) / 10000);
  assert.equal(s.balance.amount, 20);
  assert.equal(m2.setBalance(null).balance, null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('balance input validation', () => {
  assert.deepEqual(parseBalanceInput(25.5), { ok: true, amount: 25.5 });
  assert.deepEqual(parseBalanceInput('$1,200.00'), { ok: true, amount: 1200 });
  assert.deepEqual(parseBalanceInput(null), { ok: true, amount: null });
  assert.equal(parseBalanceInput(-1).ok, false);
  assert.equal(parseBalanceInput('abc').ok, false);
  assert.equal(parseBalanceInput(1e9).ok, false);
});
