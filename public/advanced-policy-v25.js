// V2.5 D · Advanced-like 逐段口譯 — pure policy shared by the Mac server and the browser.
// No DOM, no network, no API key: every rule here is unit-tested in test/advanced-v25.test.js.

export const ADVANCED_MODE = 'advanced';
export const ADVANCED_SILENCE_MS = 3000;          // D default
export const ADVANCED_MIN_SILENCE_MS = 2000;      // D may be shortened down to 2.0 s
export const ADVANCED_SPECULATE_MS = 1200;
export const ADVANCED_STALL_MS = 4000;            // held text with no continuation for 4 s more → translate as 「完成本段」        // start ASR + gate in the background after 1.2 s of silence

/** D silence: its own setting, 2.0–3.0 s (default 3.0). Invalid → 3.0. */
export function clampAdvancedSilenceMs(value) {
  const ms = Number(value);
  if (!Number.isFinite(ms)) return ADVANCED_SILENCE_MS;
  return Math.min(ADVANCED_SILENCE_MS, Math.max(ADVANCED_MIN_SILENCE_MS, Math.round(ms / 100) * 100));
}

/** D uses its own 2.0–3.0 s setting; A/B/C keep the user's slider value. */
export function effectiveSilenceMs(mode, sliderMs, advancedMs = ADVANCED_SILENCE_MS) {
  if (mode === ADVANCED_MODE) return clampAdvancedSilenceMs(advancedMs);
  const value = Number(sliderMs);
  return Number.isFinite(value) && value >= 1000 ? value : ADVANCED_SILENCE_MS;
}

/**
 * Speculative pre-processing (D only): once silence reaches 1.2 s the segment is committed
 * so recognition and the semantic gate run DURING the rest of the pause. Nothing is shown
 * or spoken until the full silence is reached; if the speaker resumes, the result is dropped.
 */
export function shouldSpeculate(mode, silentMs, silenceMs, alreadySpeculated) {
  return mode === ADVANCED_MODE && !alreadySpeculated && silentMs >= ADVANCED_SPECULATE_MS && silentMs < silenceMs;
}

/**
 * V2.5.4: NO mode slices audio at fixed intervals any more. Cutting every 2.2/3.6 s split words
 * and hid the surrounding language from the recogniser, which wrecked mixed Chinese/English.
 * Live captions now come from the streaming transcription deltas of one continuous buffer.
 */
export function sendsMidUtteranceSlices(_mode) {
  return false;
}

/** Long monologue guard: only after this much continuous speech may a segment be closed early… */
export const LONG_UTTERANCE_MS = 20000;
/** …and only at a natural breath (this much quiet), never in the middle of a word. */
export const BREATH_PAUSE_MS = 500;
export function shouldBreathCommit(utteranceMs, quietMs, speculated = false) {
  return !speculated && utteranceMs >= LONG_UTTERANCE_MS && quietMs >= BREATH_PAUSE_MS && quietMs < ADVANCED_SPECULATE_MS;
}

/** D mode never shows provisional (mid-speech) translations. */
export function showsProvisionalTranslation(mode) {
  return mode === 'live' || mode === 'hybrid';
}

/**
 * Half-duplex "不搶話" rule: in D mode a finished translation is spoken only while the
 * speaker is NOT talking. Other modes keep their V2.4 behaviour (play immediately).
 */
export function canStartVoice(mode, speakerTalking) {
  return mode !== ADVANCED_MODE || !speakerTalking;
}

/** Interpreter states shown in the D-mode status strip. */
export const INTERPRETER_STATES = {
  idle: '尚未開始收音',
  listening: '正在聆聽講者',
  waiting: '等待語句結束',
  checking: '語意完整性檢查',
  holding: '語意未完成，保留原文等待後續',
  translating: '方向驗證・定稿中',
  speaking: '播放翻譯語音',
  error: '處理失敗，已保留原文'
};
export const STATE_STEPS = ['listening', 'waiting', 'checking', 'translating', 'speaking'];

export function normalizeInterpreterState(value) {
  return Object.hasOwn(INTERPRETER_STATES, value) ? value : 'idle';
}

/**
 * Quality metrics for one connection (V2.5 acceptance indicators).
 * - 搶話率 interruptRate: translations/voice started while the speaker was still talking.
 * - 漏譯率 missRate: recognised (non-empty) segments that were discarded or failed without a translation.
 * - 方向錯誤率 directionRate: completed translations whose first draft had the wrong language direction.
 */
export function createMetrics() {
  return {
    segments: 0,          // non-empty recognised segments (ASR finals + manual text)
    translatedSegments: 0,// segments covered by an official translation
    missedSegments: 0,    // segments discarded (清除) or abandoned after an error
    translations: 0,      // official translations produced
    gateRuns: 0,          // semantic-gate API calls
    gateWhileTalking: 0,  // gate runs that started while the speaker was talking (should be 0 in D)
    localHolds: 0,        // held locally because the transcript ends with open syntax
    stallFinalized: 0,    // held segments auto-finished after ADVANCED_STALL_MS of further silence
    voiceStarts: 0,
    voiceWhileTalking: 0, // voice started while the speaker was talking (should be 0 in D)
    directionRetries: 0,  // translations whose first draft failed the zh<->en check
    directionFailures: 0  // translations abandoned because the direction never became valid
  };
}

const ratio = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);

export function summarizeMetrics(m) {
  return {
    ...m,
    interruptRate: ratio(m.gateWhileTalking + m.voiceWhileTalking, m.gateRuns + m.voiceStarts),
    missRate: ratio(m.missedSegments, m.segments),
    directionRate: ratio(m.directionRetries + m.directionFailures, m.translations + m.directionFailures)
  };
}

export function formatMetrics(summary) {
  return [
    `辨識段 ${summary.segments}`,
    `已譯段 ${summary.translatedSegments}`,
    `搶話率 ${summary.interruptRate}%`,
    `漏譯率 ${summary.missRate}%`,
    `方向錯誤率 ${summary.directionRate}%`,
    `本機保留 ${summary.localHolds}`,
    `逾時自動完成 ${summary.stallFinalized||0}`
  ].join('｜');
}
