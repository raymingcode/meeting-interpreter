// V2.5.5: the transcription model writes Mandarin in Simplified characters even when asked for
// zh-TW. Convert every recognised Chinese text to Traditional Chinese with Taiwan phrasing
// (OpenCC cn -> twp, e.g. 软件→軟體, 内存→記憶體) before it is shown, judged, translated or saved.
// If the library is missing (e.g. `npm install` not yet run after an update) text passes through.
let convert = (s) => s;
let available = false;
try {
  const mod = await import('opencc-js');
  const OpenCC = mod.default || mod;
  convert = OpenCC.Converter({ from: 'cn', to: 'twp' });
  available = true;
} catch (error) {
  console.warn('opencc-js 未安裝，中文字幕將維持辨識原樣（請執行 npm install）：', error?.message || error);
}
const HAN = /\p{Script=Han}/u;
export function toTaiwanTraditional(text) {
  const s = String(text ?? '');
  if (!s || !HAN.test(s)) return s;
  try { return convert(s); } catch { return s; }
}
export const zhTwAvailable = () => available;
