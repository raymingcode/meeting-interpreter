// V2.2 pure policy, shared between Mac and browser.
// V2.5 adds D 'advanced' (Advanced-like 逐段口譯). The default for unknown / old saved
// values stays 'hybrid' so existing users keep their habit; D is chosen explicitly.
export const INTERPRETATION_MODES=['sentence','live','hybrid','advanced'];
export function normalizeInterpretationMode(value) {
  return INTERPRETATION_MODES.includes(value)?value:'hybrid';
}
export function previewIntervalMs(mode) {
  if(mode==='live') return 2200;
  if(mode==='hybrid') return 3600;
  // sentence and advanced: never slice audio while the person is talking.
  return Number.POSITIVE_INFINITY;
}
// V2.5.4: fixed-interval preview commits are disabled for every mode (they split words and
// destroyed mixed-language context). Kept as a server-side guard against older cached pages.
export function canCommitPreview(_mode, _force, _requested, _audioBytes, _elapsedMs) {
  return false;
}
export function committedAction(preview,forced) {
  return forced?'final':preview?'preview':'final';
}
