// V2.2.1 - pure helpers shared by preview tests. No API key or private data.
export function previewSource(pending,partialTexts,maxChars=1800) {
  const joined=[pending,...partialTexts].filter(x=>typeof x==='string' && x.trim()).map(x=>x.trim()).join(' ').trim();
  return joined.slice(-maxChars).trim();
}
export function previewDelayMs(mode,lastStarted,now) {
  const ms=mode==='live'?2200:3600;
  return Math.max(0,lastStarted+ms-now);
}
