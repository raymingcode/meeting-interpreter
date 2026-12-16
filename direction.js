/** V2.1.4: validate that translated speech switches between Chinese and English. */
import { checkMixedTranslation } from './mixed-v257.js';
export function languageStats(text) {
  const value=String(text||'');
  const han=(value.match(/\p{Script=Han}/gu)||[]).length;
  const latin=(value.match(/\p{Script=Latin}/gu)||[]).length;
  const words=(value.match(/\p{Script=Latin}[\p{Script=Latin}'’-]*/gu)||[]).length;
  return {han,latin,words};
}

export function detectSourceLanguage(transcript, reported='unknown') {
  const {han,latin,words}=languageStats(transcript);
  // Functional Chinese words override incidental Latin product names.
  const grammar=/[的是在我你他們要會有與和對把將讓請可不做說聽講翻]/u.test(String(transcript||''));
  if(han>=2 && (grammar || han>=Math.max(3,words) || latin<=han*2)) return 'zh';
  if(latin>=2 && (han===0 || latin>han*3)) return 'en';
  if(han>0) return 'zh';
  return reported==='zh'||reported==='en'?reported:'unknown';
}

function normalize(text) {
  return String(text||'').normalize('NFKC').toLocaleLowerCase('en')
    .replace(/[\p{P}\p{S}\s]/gu,'');
}

// V2.5.4: the translation model occasionally explains itself ("Here, the transcript is Mandarin,
// so the translation should be…"). Such output must never be shown, recorded or spoken.
const META_EN=/\b(?:the (?:source|transcript|original|input|speaker)(?: text)? (?:is|was|appears|seems)\b|(?:the|this|my) translation (?:should|would|is|will)\b|dominant (?:clause|language|grammatical)|(?:chinese|mandarin|english)[- ]led\b|translat(?:e|ing) (?:it |this )?(?:into|to) (?:professional )?(?:english|chinese)\b|here(?:'s| is) the translation|as an interpreter|i (?:will|would|can|cannot|can't) translate)/i;
const META_ZH=/(?:原文(?:是|為|屬於)(?:中文|英文|華語)|這段(?:原文|逐字稿|內容)(?:是|為)|(?:翻譯|譯文)如下|以下(?:是|為)(?:翻譯|譯文)|應(?:該)?翻譯(?:成|為))/;
export function looksLikeMetaCommentary(translatedText) {
  const t=String(translatedText||'');
  return META_EN.test(t) || META_ZH.test(t);
}
export function checkLanguageDirection(sourceText, translatedText, reported='unknown', sourceOverride=null) {
  if(sourceOverride==='mixed') {
    // V2.5.7: bilingual segment translated sentence by sentence (zh->en, en->zh).
    if(looksLikeMetaCommentary(translatedText) && !looksLikeMetaCommentary(sourceText))
      return {ok:false,source:'mixed',target:'mixed',reason:'譯文混入翻譯模型的說明文字'};
    const mixed=checkMixedTranslation(sourceText,translatedText);
    return {...mixed,source:'mixed',target:'mixed'};
  }
  const source=['en','zh'].includes(sourceOverride)?sourceOverride:detectSourceLanguage(sourceText,reported);
  const target=source==='zh'?'en':source==='en'?'zh':null;
  const translation=String(translatedText||'').trim();
  if(!translation) return {ok:false,source,target,reason:'譯文為空'};
  if(normalize(sourceText)===normalize(translation))
    return {ok:false,source,target,reason:'譯文與原文相同'};
  if(!target) return {ok:false,source,target,reason:'原文無法判定中英文'};
  if(looksLikeMetaCommentary(translation) && !looksLikeMetaCommentary(sourceText))
    return {ok:false,source,target,reason:'譯文混入翻譯模型的說明文字'};
  const {han,latin}=languageStats(translation);
  if(target==='en') {
    // Permit one incidental Chinese character in a long English translation,
    // but reject mixed translations dominated by Chinese characters.
    if(latin===0 || (han>0 && han>Math.max(1,latin*.13)))
      return {ok:false,source,target,reason:'中文原文未譯成英文（譯文仍含過多中文）'};
  } else if(han===0) {
    return {ok:false,source,target,reason:'英文原文未譯成繁體中文'};
  }
  return {ok:true,source,target,reason:''};
}

export async function ensureOppositeLanguage(sourceText,first,repair,report=()=>{},sourceOverride=null) {
  if(!first?.complete) return first;
  let decision=first;
  let check=checkLanguageDirection(sourceText,decision.translation,decision.source_language,sourceOverride);
  if(check.ok) return {...decision,source_language:check.source};
  for(let attempt=1;attempt<=2;attempt++) {
    report(`語言方向檢查未通過：${check.reason}；重新翻譯 ${attempt}/2`);
    decision=await repair(check.target,check.reason,attempt);
    if(!decision?.complete){check={...check,ok:false,reason:'重譯沒有產出完整譯文'};continue;}
    check=checkLanguageDirection(sourceText,decision.translation,decision.source_language,sourceOverride);
    if(check.ok){report('中英翻譯方向驗證通過');return {...decision,source_language:check.source};}
  }
  throw new Error('中英方向檢查失敗，為避免原文重播，已保留待翻譯文字；請按「完成本段」重試');
}
