// V2.5.9: local cost ESTIMATE from the usage numbers OpenAI returns on every call, plus a manually
// entered prepaid balance. Works without an admin key. Prices are per 1M tokens (USD) and can be
// overridden in .env; they are estimates; the OpenAI dashboard is the source of truth.
import fs from 'node:fs';

const num = (v, d) => { const n = Number(v); return v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? n : d; };

export function ratesFromEnv(env = process.env) {
  return {
    translateIn: num(env.PRICE_TRANSLATE_INPUT_PER_M, 0.75),
    translateCached: num(env.PRICE_TRANSLATE_CACHED_PER_M, 0.075),
    translateOut: num(env.PRICE_TRANSLATE_OUTPUT_PER_M, 4.5),
    speakTextIn: num(env.PRICE_SPEAK_TEXT_INPUT_PER_M, 0.6),
    speakAudioIn: num(env.PRICE_SPEAK_AUDIO_INPUT_PER_M, 10),
    speakTextOut: num(env.PRICE_SPEAK_TEXT_OUTPUT_PER_M, 2.4),
    speakAudioOut: num(env.PRICE_SPEAK_AUDIO_OUTPUT_PER_M, 20),
    transcribePerMin: num(env.PRICE_TRANSCRIBE_PER_MIN, 0.006)
  };
}

const n0 = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

/** Responses API usage → USD. */
export function costOfResponses(usage, r) {
  if (!usage) return 0;
  const input = n0(usage.input_tokens), cached = Math.min(input, n0(usage.input_tokens_details?.cached_tokens)), output = n0(usage.output_tokens);
  return ((input - cached) * r.translateIn + cached * r.translateCached + output * r.translateOut) / 1e6;
}

/** Realtime response.done usage → USD. */
export function costOfRealtime(usage, r) {
  if (!usage) return 0;
  const i = usage.input_token_details || {}, o = usage.output_token_details || {};
  const inAudio = n0(i.audio_tokens), outAudio = n0(o.audio_tokens);
  const inText = i.text_tokens !== undefined ? n0(i.text_tokens) : Math.max(0, n0(usage.input_tokens) - inAudio);
  const outText = o.text_tokens !== undefined ? n0(o.text_tokens) : Math.max(0, n0(usage.output_tokens) - outAudio);
  return (inText * r.speakTextIn + inAudio * r.speakAudioIn + outText * r.speakTextOut + outAudio * r.speakAudioOut) / 1e6;
}

/** PCM16 mono 24 kHz bytes streamed to transcription → USD. */
export function costOfAudioBytes(bytes, r, bytesPerSecond = 48000) {
  return n0(bytes) / bytesPerSecond / 60 * r.transcribePerMin;
}

export const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function createUsageMeter({ file = '', rates = ratesFromEnv(), now = () => new Date(), saveDelayMs = 5000 } = {}) {
  const state = { balance: null, days: {} };
  if (file) {
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (saved && typeof saved.days === 'object' && saved.days) {
        for (const [k, v] of Object.entries(saved.days)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && n0(v)) state.days[k] = Number(v);
      }
      const b = saved?.balance;
      if (b && Number.isFinite(Number(b.amount))) state.balance = { amount: Number(b.amount), setAt: String(b.setAt || ''), spent: n0(b.spent) };
    } catch { /* first run or unreadable: start empty */ }
  }
  let timer = null;
  function save() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!file) return;
    const keys = Object.keys(state.days).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 62))) delete state.days[k];
    try { fs.writeFileSync(file + '.tmp', JSON.stringify(state)); fs.renameSync(file + '.tmp', file); } catch { /* best effort */ }
  }
  function dirty() { if (!timer && file) { timer = setTimeout(save, saveDelayMs); timer.unref?.(); } }
  function add(usd) {
    if (!(usd > 0)) return;
    const day = localDay(now());
    state.days[day] = (state.days[day] || 0) + usd;
    if (state.balance) state.balance.spent += usd;
    dirty();
  }
  function summary() {
    const day = localDay(now()), prefix = day.slice(0, 8);
    let month = 0;
    for (const [k, v] of Object.entries(state.days)) if (k.startsWith(prefix)) month += v;
    const b = state.balance;
    return {
      today: r4(state.days[day] || 0), month: r4(month),
      balance: b ? { amount: b.amount, setAt: b.setAt, spent: r4(b.spent), remaining: r4(b.amount - b.spent) } : null
    };
  }
  return {
    rates,
    addResponses: (usage) => add(costOfResponses(usage, rates)),
    addRealtime: (usage) => add(costOfRealtime(usage, rates)),
    addAudioBytes: (bytes) => add(costOfAudioBytes(bytes, rates)),
    /** amount: USD number to set (spend since then starts from 0), or null to clear. */
    setBalance(amount) {
      state.balance = amount === null ? null : { amount: r4(amount), setAt: now().toISOString(), spent: 0 };
      save();
      return summary();
    },
    summary,
    flush: save
  };
}

/** Validate a balance coming from the browser: null clears, else 0..100000 USD. */
export function parseBalanceInput(value) {
  if (value === null || value === '') return { ok: true, amount: null };
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(n) || n < 0 || n > 100000) return { ok: false };
  return { ok: true, amount: n };
}
