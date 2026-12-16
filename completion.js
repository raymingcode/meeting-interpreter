/**
 * Conservative recovery for fully transcribed Chinese utterances.
 * Called ONLY after the first semantic gate returned complete=false.
 * It never bypasses an explicitly open-ended sentence.
 */
export function hasChineseSpeech(text) {
  const value = String(text || '');
  const han = value.match(/\p{Script=Han}/gu) || [];
  // Product names and technical English terms are allowed inside Chinese speech.
  return han.length >= 5;
}

export function hasOpenChineseSyntax(text) {
  const value = String(text || '').trim().replace(/[。！？?!．.\s]+$/gu, '').trim();
  if (!value) return true;
  // Short connective fragments require subsequent speech.
  if (/(?:如果|假如|假設|倘若|因為|由於|雖然|但是|不過|而且|所以|例如|比如|以及|或者|跟|和|與|或|在|把|被|對|給|的|之|從|向|將|要|會|需要)$/u.test(value)) return true;
  // Opening conditional clause without a main clause.
  if (/^(?:如果|假如|假設|倘若|只要|除非|雖然|因為|由於)/u.test(value)) {
    if (!/[，,；;]/u.test(value)) return true;
    const end = value.split(/[，,；;]/u).slice(1).join('');
    if (end.length < 5) return true;
  }
  return false;
}

export function confidentChineseEnding(text) {
  const value=String(text || '').trim();
  if (!hasChineseSpeech(value) || hasOpenChineseSyntax(value)) return false;
  if (/[。！？?!．.]$/u.test(value)) return true;
  // Transcription sometimes omits terminal punctuation. Only treat an independent,
  // reasonably long Chinese clause as likely complete if a main predicate follows
  // a clause boundary. Otherwise defer to the semantic gate / manual button.
  const chineseCount=(value.match(/\p{Script=Han}/gu)||[]).length;
  if (chineseCount < 12 || !/[，,；;]/u.test(value)) return false;
  const tail=value.split(/[，,；;]/u).at(-1);
  return tail.length >= 7 && /(?:要|將|會|已|希望|認為|可以|需要|應該|正在|討論|完成|安排|確認|決定|進行|提供|合作|改善|開發|計畫|支持|同意|會議|報告|分析)/u.test(tail);
}

// ---------------------------------------------------------------------------
// V2.5 D mode: strict local "open syntax" check, run BEFORE the semantic-gate API.
// It only ever HOLDS text (never translates or completes it), so it is deliberately
// narrow: just unmistakable trailing connectors / open subordinate clauses.
// ---------------------------------------------------------------------------
const EN_OPEN_TAIL = new Set([
  'and','or','but','because','cause','so','if','when','whenever','while','although','though',
  'unless','until','since','whereas','that','which','who','whom','whose','where',
  'to','of','for','with','from','in','on','at','by','about','into','onto','through','than',
  'the','a','an','my','our','your','their','his','her','its','this','these','those',
  'is','are','was','were','will','would','should','can','could','must','shall','might',
  'have','has','had','be','been','being','not','also','including','between','both','either',
  'neither','like','such','as','then','plus','versus','vs','per','via'
]);
const EN_OPEN_PHRASES = /\b(?:such as|as well as|in order to|so that|rather than|not only|as long as|even if|even though|in addition to|due to|according to)$/i;
const EN_SUBORDINATE_START = /^(?:if|when|whenever|although|though|because|unless|while|since|once|before|after|as long as|even if|even though|whereas|in case)\b/i;
const ZH_OPEN_TAIL = /(?:如果|假如|假設|倘若|只要|除非|因為|由於|雖然|但是|可是|不過|而且|並且|所以|因此|然後|接著|例如|比如|包括|以及|或者|還是|和|與|跟|及|把|被|對於|關於|為了|讓|使|就是說|也就是)$/u;
const ZH_SUBORDINATE_START = /^(?:如果|假如|假設|倘若|只要|除非|雖然|因為|由於)/u;

const trimEnd = text => String(text || '').replace(/\s+$/u, '');

/** True if the transcript visibly trails off: "...", "…", "——", or a trailing comma / colon. */
export function hasTrailingContinuationMark(text) {
  return /(?:\.\.\.|…+|——|--|[,，、:：;；])$/u.test(trimEnd(text));
}

/** English: trailing conjunction/preposition/article, or an opening subordinate clause with no main clause. */
export function hasOpenEnglishSyntax(text) {
  const raw = trimEnd(text);
  if (!raw) return false;
  if (hasTrailingContinuationMark(raw)) return true;
  const closed = /[.!?。！？]["'”’)]*$/u.test(raw);
  if (closed) return false;
  const body = raw.replace(/["'”’)]+$/u, '').trim();
  if (EN_OPEN_PHRASES.test(body)) return true;
  const last = (body.match(/[A-Za-z']+$/) || [''])[0].toLowerCase();
  if (EN_OPEN_TAIL.has(last)) return true;
  // "If we continue with the development of this product" — no comma, no main clause, no full stop.
  return EN_SUBORDINATE_START.test(body) && !/[,，;；]/u.test(body);
}

/** Chinese: trailing connective, or an opening conditional/causal clause without its main clause. */
export function hasOpenChineseTail(text) {
  const raw = trimEnd(text);
  if (!raw) return false;
  if (hasTrailingContinuationMark(raw)) return true;
  const closed = /[。！？?!]$/u.test(raw);
  const body = raw.replace(/[。！？?!．.\s]+$/u, '');
  if (!closed && ZH_OPEN_TAIL.test(body)) return true;
  if (ZH_SUBORDINATE_START.test(body)) {
    if (!/[，,；;]/u.test(body)) return !closed;
    if (body.split(/[，,；;]/u).slice(1).join('').length < 3) return true;
  }
  return false;
}

/**
 * Mixed zh/en: judged by the script of the LAST spoken word, e.g.
 * "我們下週要 review the" → English tail "the" → open;  "We need to discuss 因為" → open.
 */
export function hasOpenTrailingSyntax(text) {
  const raw = trimEnd(text);
  if (!raw) return false;
  if (hasTrailingContinuationMark(raw)) return true;
  const core = raw.replace(/[\s.!?。！？"'”’)]+$/u, '');
  const lastChar = core.slice(-1);
  if (/\p{Script=Han}/u.test(lastChar)) return hasOpenChineseTail(raw);
  if (!/[A-Za-z']/.test(lastChar)) return false;
  if (/\p{Script=Han}/u.test(raw)) {
    // Chinese sentence ending with an English term: "如果我們用 PAA" is still an open 如果-clause.
    if (hasOpenChineseTail(raw.replace(/[A-Za-z0-9'\s.-]+$/u, ''))) return !/[。！？?!.]$/u.test(raw);
    // Otherwise only the trailing English words count: "我們下週要 review the" → open.
    if (/[.!?]$/.test(raw)) return false;
    const tail = (raw.match(/[A-Za-z][A-Za-z' ]*$/) || [''])[0].trim().toLowerCase();
    const last = (tail.match(/[a-z']+$/) || [''])[0];
    return EN_OPEN_TAIL.has(last) || EN_OPEN_PHRASES.test(tail);
  }
  return hasOpenEnglishSyntax(raw);
}

/**
 * translate({ forced, secondOpinion }): returns parsed gate response.
 * The first failed gate is retained for obvious fragments. Chinese utterances
 * get one clearer second opinion; only very confidently closed Chinese clauses
 * can be forcibly translated after TWO negative gate decisions.
 */
export async function recoverChineseGate(text, first, translate, report=()=>{}) {
  if (first.complete || !hasChineseSpeech(text) || hasOpenChineseSyntax(text)) return first;
  report('原文為中文，開始二次確認句子是否完整');
  const second = await translate({forced:false,secondOpinion:true});
  if (second.complete) {
    report('二次檢查判定語句完整，開始顯示翻譯');
    return second;
  }
  if (!confidentChineseEnding(text)) {
    report('語意仍未完整，保留原文，等待後續語音或「完成本段」');
    return second;
  }
  report('偵測到完整中文陳述句，補救第一次誤判，正在產生英文譯文');
  return await translate({forced:true,secondOpinion:false});
}
