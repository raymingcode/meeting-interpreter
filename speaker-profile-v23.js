/** V2.3 speaker-language profile. Hints are NOT a guarantee of accent recognition. */
export const SPEAKER_PROFILES = Object.freeze(['auto','english-id','zh-first']);
export function normalizeSpeakerProfile(value) {
  return SPEAKER_PROFILES.includes(value) ? value : 'auto';
}
export function transcriptionHintsV23(profile, glossary='', model='gpt-live-transcribe') {
  const selected=normalizeSpeakerProfile(profile);
  const common='Professional meeting between Mandarin Chinese and English speakers. Both languages may appear within a single utterance. Keep the original spoken language; do not translate during transcription. Preserve numbers, abbreviations, company names, and specialized terminology. Only include words actually heard.';
  const accent='A participant speaks ENGLISH with an INDONESIAN ACCENT. This is English speech, NOT Bahasa Indonesia. Recognize English words, even with Indonesian pronunciation; preserve Mandarin phrases when spoken. Do not invent missing words.';
  const chinese='The speaker primarily uses Mandarin Chinese and may insert English product names, chemical names, or English clauses. Preserve any English actually spoken.';
  const hints=String(glossary||'').split(/\r?\n/).map(s=>s.trim())
    .filter(s=>s.length>0 && s.length<=80 && !/[<>\r\n]/.test(s)).slice(0,25);
  return {
    model,
    languages:['en','zh-tw'],
    prompt:[common, selected==='english-id'?accent:selected==='zh-first'?chinese:'English may be spoken with an Indonesian accent; this remains English, not Indonesian.'].join(' '),
    keywords:hints,
    delay:selected==='english-id'?'medium':'low'
  };
}
export function contextForTranslationV23(profile) {
  const selected=normalizeSpeakerProfile(profile);
  return {
    profile:selected,
    accent_context:selected==='english-id'?'Indonesian-accented English, not Bahasa Indonesia':'English may have Indonesian pronunciation',
    code_switching:'Preserve the source speech accurately; choose target by the dominant spoken clause, not by product names or speaker nationality. English-led statement => Traditional Chinese (Taiwan); Mandarin-led statement => English.'
  };
}
export function sourceLanguageV23(text, profile='auto') {
  const s=String(text||'').trim();
  const han=(s.match(/\p{Script=Han}/gu)||[]).length;
  const enWords=(s.match(/\b[A-Za-z][A-Za-z'’-]*\b/g)||[]);
  const count=enWords.length;
  if(!han) return count?'en':'unknown';
  if(!count) return 'zh';
  // Distinguish genuine English grammar from isolated acronyms/names.
  const englishClause=/\b(?:i|we|you|they|he|she|the|this|that|there|is|are|was|were|should|would|could|can|will|want|need|have|has|for|with|from|because|if|when|our|your|please|review|discuss|think)\b/i.test(s);
  const chineseClause=/(?:我們|你們|他們|今天|明天|這個|那個|這些|產品|配方|我們要|可以|需要|請問|請|應該|因為|所以|如果|但是|還是|已經|的是|的|要|會|我|你|這)/u.test(s);
  const trimmed=s.replace(/^(?:well|okay|ok|yeah|yes|so|uh|um)[,，\s]+/i,'').trim();
  const beginsHan=/^\p{Script=Han}/u.test(trimmed);
  const beginsEnglish=/^[A-Za-z]/.test(trimmed);
  if(beginsHan && chineseClause) return 'zh';
  if(beginsEnglish && englishClause && count>=3) return 'en';
  if(chineseClause && han>=3 && count<=5) return 'zh';
  if(englishClause && count>=4) return 'en';
  if(profile==='zh-first' && han>=2) return 'zh';
  if(profile==='english-id' && count>=2 && han<8) return 'en';
  if(han>=Math.max(3,count*2)) return 'zh';
  if(count>=Math.max(3,han)) return 'en';
  return beginsHan?'zh':'en';
}
