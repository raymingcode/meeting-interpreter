// V2.5.7: segments that contain whole sentences in BOTH languages (e.g. a Chinese speaker quoting
// an English clip, or two speakers in one segment) are translated sentence by sentence:
// Chinese sentences -> English, English sentences -> Traditional Chinese, order preserved.
// A Chinese sentence with embedded English terms/short phrases is NOT mixed: it stays one direction.

const EN_FUNCTION = /\b(?:i|we|you|they|he|she|it|the|a|an|this|that|these|those|there|is|are|was|were|be|been|do|does|did|should|would|could|can|will|have|has|had|to|of|in|on|for|with|from|because|if|when|and|but|so|our|your|their|my|not|what|how|why)\b/i;
const ZH_GRAMMAR = /[的是在我你他她們了要會有和對把將讓請可不這那就也都說還沒很嗎呢吧]/u;
// A run of Latin words (digits allowed) separated by spaces / light punctuation.
const EN_RUN = /[A-Za-z][A-Za-z0-9'’\-]*(?:[\s,.;:!?"“”()]+[A-Za-z0-9][A-Za-z0-9'’\-]*)*[.!?]?/g;

const words = (s) => (String(s).match(/[A-Za-z][A-Za-z'’\-]*/g) || []).length;
const hanCount = (s) => (String(s).match(/\p{Script=Han}/gu) || []).length;

function isEnglishSentence(s) { return words(s) >= 5 && EN_FUNCTION.test(s); }
function isChineseSentence(s) { return hanCount(s) >= 6 && ZH_GRAMMAR.test(s); }

/** Split text into ordered language runs; returns null unless both languages have a full sentence. */
export function mixedPlan(text) {
  const s = String(text || '');
  if (!hanCount(s) || words(s) < 5) return null;
  const runs = [];
  let last = 0;
  for (const m of s.matchAll(EN_RUN)) {
    if (!isEnglishSentence(m[0])) continue;
    // Only a run that STARTS a sentence counts (text start, sentence punctuation, or the 2+ spaces the
    // recogniser leaves at a speaker/language turn). "所以我們 plan to start…" stays one Chinese sentence.
    const before = s.slice(0, m.index);
    if (before.trim() && !/[。！？.!?；;…]\s*$/.test(before) && !/\s{2,}$/.test(before)) continue;
    if (m.index > last) runs.push({ text: s.slice(last, m.index), lang: 'zh' });
    runs.push({ text: m[0], lang: 'en' });
    last = m.index + m[0].length;
  }
  if (last < s.length) runs.push({ text: s.slice(last), lang: 'zh' });
  // Chinese pieces that are not a real sentence (e.g. "啦", "我覺得") fold into their neighbour.
  const merged = [];
  for (const run of runs) {
    const piece = { ...run, text: run.text };
    if (piece.lang === 'zh' && !isChineseSentence(piece.text) && merged.length) { merged[merged.length - 1].text += piece.text; continue; }
    if (merged.length && merged[merged.length - 1].lang === piece.lang) { merged[merged.length - 1].text += piece.text; continue; }
    merged.push(piece);
  }
  if (merged.length && merged[0].lang === 'zh' && !isChineseSentence(merged[0].text) && merged[1]) {
    merged[1].text = merged[0].text + merged[1].text; merged.shift();
  }
  const plan = merged.map((r) => ({ text: r.text.trim(), lang: r.lang, translate_to: r.lang === 'zh' ? 'English' : 'Traditional Chinese (Taiwan)' }))
    .filter((r) => r.text);
  const hasZh = plan.some((r) => r.lang === 'zh' && isChineseSentence(r.text));
  const hasEn = plan.some((r) => r.lang === 'en');
  return hasZh && hasEn ? plan : null;
}

export const MIXED_INSTRUCTION = 'MIXED-LANGUAGE SEGMENT: this transcript contains whole sentences in BOTH Chinese and English (mixed_sentences gives a suggested split). Translate SENTENCE BY SENTENCE, keeping the original order: every Chinese sentence into natural English, every English sentence into natural Traditional Chinese (Taiwan). Decide each sentence by its grammar; a Chinese sentence with embedded English terms or short phrases is Chinese and is translated whole into English (and vice versa). Never leave a sentence untranslated and never copy a source sentence. Set source_language to "mixed".';

const norm = (t) => String(t || '').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]/gu, '');

/** Validation for a mixed segment: every full source sentence must have been translated. */
export function checkMixedTranslation(sourceText, translatedText, plan = mixedPlan(sourceText)) {
  const translation = String(translatedText || '').trim();
  if (!translation) return { ok: false, reason: '譯文為空' };
  if (norm(sourceText) === norm(translation)) return { ok: false, reason: '譯文與原文相同' };
  const out = norm(translation);
  for (const run of plan || []) {
    const key = norm(run.text);
    const long = run.lang === 'en' ? words(run.text) >= 5 : hanCount(run.text) >= 6;
    if (long && key.length >= 12 && out.includes(key)) return { ok: false, reason: `雙語段有句子未翻譯：「${run.text.slice(0, 30)}」` };
  }
  // Volume check (catches a lightly paraphrased but untranslated sentence): English sentences must
  // come back as Chinese characters, Chinese sentences as English words.
  const enWords = (plan || []).filter((r) => r.lang === 'en').reduce((n, r) => n + words(r.text), 0);
  const zhHan = (plan || []).filter((r) => r.lang === 'zh').reduce((n, r) => n + hanCount(r.text), 0);
  if (enWords && hanCount(translation) < Math.max(4, enWords * 0.6)) return { ok: false, reason: '雙語段的英文句沒有翻成中文' };
  if (zhHan && words(translation) < Math.max(3, zhHan * 0.25)) return { ok: false, reason: '雙語段的中文句沒有翻成英文' };
  return { ok: true, reason: '' };
}
