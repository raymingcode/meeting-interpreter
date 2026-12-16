import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeInterpretationMode,previewIntervalMs,canCommitPreview,INTERPRETATION_MODES} from '../public/mode-policy-v22.js';
import {ADVANCED_SILENCE_MS,ADVANCED_SPECULATE_MS,ADVANCED_STALL_MS,clampAdvancedSilenceMs,shouldSpeculate,effectiveSilenceMs,sendsMidUtteranceSlices,showsProvisionalTranslation,canStartVoice,
  normalizeInterpreterState,createMetrics,summarizeMetrics,formatMetrics,STATE_STEPS,INTERPRETER_STATES} from '../public/advanced-policy-v25.js';
import {hasOpenEnglishSyntax,hasOpenChineseTail,hasOpenTrailingSyntax,hasTrailingContinuationMark} from '../completion.js';
import {checkLanguageDirection} from '../direction.js';
import {sourceLanguageV23} from '../speaker-profile-v23.js';

const read=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');

// ---- Phase 1: D mode added without changing A/B/C ----
test('D advanced mode is selectable while the old default and A/B/C policies are unchanged',()=>{
  assert.deepEqual(INTERPRETATION_MODES,['sentence','live','hybrid','advanced']);
  assert.equal(normalizeInterpretationMode('advanced'),'advanced');
  assert.equal(normalizeInterpretationMode(null),'hybrid','old users keep their previous default');
  assert.equal(normalizeInterpretationMode('bogus'),'hybrid');
  assert.equal(previewIntervalMs('live'),2200);
  assert.equal(previewIntervalMs('hybrid'),3600);
  assert.equal(previewIntervalMs('sentence'),Infinity);
  assert.equal(previewIntervalMs('advanced'),Infinity);
});
test('D never commits mid-utterance audio slices or provisional translations',()=>{
  assert.equal(canCommitPreview('advanced',false,true,500000,60000),false);
  assert.equal(canCommitPreview('live',false,true,72000,2200),false,'V2.5.4: B no longer cuts audio');
  assert.equal(canCommitPreview('hybrid',false,true,72000,2200),false,'V2.5.4: C no longer cuts audio');
  assert.equal(sendsMidUtteranceSlices('advanced'),false);
  assert.equal(sendsMidUtteranceSlices('sentence'),false);
  assert.equal(sendsMidUtteranceSlices('live'),false);
  assert.equal(sendsMidUtteranceSlices('hybrid'),false);
  assert.equal(showsProvisionalTranslation('advanced'),false);
  assert.equal(showsProvisionalTranslation('hybrid'),true);
});

// ---- Phase 2: fixed 3 s silence + semantic double check ----
test('D defaults to 3,000 ms, can be shortened to 2.0 s, never below; A/B/C keep the slider value',()=>{
  assert.equal(clampAdvancedSilenceMs(2500),2500);
  assert.equal(clampAdvancedSilenceMs(1000),2000);
  assert.equal(clampAdvancedSilenceMs(6000),3000);
  assert.equal(clampAdvancedSilenceMs('abc'),3000);
  assert.equal(effectiveSilenceMs('advanced',6000,2000),2000);
  assert.equal(effectiveSilenceMs('hybrid',4500,2000),4500);
  assert.equal(ADVANCED_SILENCE_MS,3000);
  assert.equal(effectiveSilenceMs('advanced',6000),3000);
  assert.equal(effectiveSilenceMs('advanced',2000),3000);
  assert.equal(effectiveSilenceMs('hybrid',4500),4500);
  assert.equal(effectiveSilenceMs('sentence',undefined),3000);
});
test('pauses of 1 s and 2 s do not end a D segment; 3 s does',()=>{
  const ends=pauseMs=>pauseMs>=effectiveSilenceMs('advanced',2000);
  assert.equal(ends(1000),false);
  assert.equal(ends(2000),false);
  assert.equal(ends(2999),false);
  assert.equal(ends(3000),true);
});
test('English that stops at "because" / a connector is held, complete sentences are not',()=>{
  for(const s of ['We cannot ship this week because','I think we should and','The yield depends on the',
    'If we continue with the development of this product','We need data such as','Let me explain...','The three options are:'])
    assert.equal(hasOpenEnglishSyntax(s),true,s);
  for(const s of ['We cannot ship this week because the supplier is late.','The meeting is over.',
    'If we continue, we will win.','Thank you','That is what I meant.','We tested the new PAA slurry'])
    assert.equal(hasOpenEnglishSyntax(s),false,s);
});
test('Chinese "如果我們要……" and trailing connectives are held; finished statements are not',()=>{
  for(const s of ['如果我們要……','如果我們要','因為供應商','我們需要討論價格和','雖然今天要開會，','例如'])
    assert.equal(hasOpenChineseTail(s),true,s);
  for(const s of ['今天下午三點，我們要討論新產品開發計畫。','這個方案很好','如果今天下雨，我們就改期。','謝謝大家'])
    assert.equal(hasOpenChineseTail(s),false,s);
});
test('mixed zh/en is judged by the language of the trailing words',()=>{
  assert.equal(hasOpenTrailingSyntax('我們下週要 review the'),true);
  assert.equal(hasOpenTrailingSyntax('我們今天討論 PAA 的製程和'),true);
  assert.equal(hasOpenTrailingSyntax('如果我們用 PAA'),true);
  assert.equal(hasOpenTrailingSyntax('我們今天討論 PAA'),false);
  assert.equal(hasOpenTrailingSyntax('We will finalize the CMP slurry 規格。'),false);
  assert.equal(hasOpenTrailingSyntax('The supplier said 因為'),true);
  assert.equal(hasOpenTrailingSyntax(''),false);
  assert.equal(hasTrailingContinuationMark('Well,'),true);
});

// ---- direction + accent (reused V2.3/V2.4 logic must still hold for D) ----
test('direction: Chinese → English, English → Traditional Chinese, echo rejected',()=>{
  assert.equal(checkLanguageDirection('我們今天要討論新產品。','We will discuss the new product today.').ok,true);
  assert.equal(checkLanguageDirection('We will discuss the product.','我們將討論這個產品。').ok,true);
  assert.equal(checkLanguageDirection('我們今天要討論新產品。','我們今天要討論新產品。').ok,false);
  assert.equal(checkLanguageDirection('We will discuss it.','We will discuss it.').ok,false);
});
test('Indonesian-accented English profile still treats speech as English, not Bahasa',()=>{
  assert.equal(sourceLanguageV23('We will send the sample to the lab tomorrow','english-id'),'en');
});

test('speculative pre-processing starts at 1.2 s of silence, once per pause, only in D',()=>{
  assert.equal(ADVANCED_SPECULATE_MS,1200);
  assert.equal(ADVANCED_STALL_MS,4000);
  assert.equal(shouldSpeculate('advanced',1199,3000,false),false);
  assert.equal(shouldSpeculate('advanced',1200,3000,false),true);
  assert.equal(shouldSpeculate('advanced',1500,3000,true),false,'only once per pause');
  assert.equal(shouldSpeculate('advanced',3000,3000,false),false,'at full silence use the normal commit');
  assert.equal(shouldSpeculate('hybrid',1500,3000,false),false);
  assert.equal(shouldSpeculate('sentence',1500,3000,false),false);
});

// ---- Phase 3: half-duplex playback ----
test('不搶話: D holds voice while the speaker is talking, other modes are unchanged',()=>{
  assert.equal(canStartVoice('advanced',true),false);
  assert.equal(canStartVoice('advanced',false),true);
  assert.equal(canStartVoice('hybrid',true),true);
  assert.equal(canStartVoice('sentence',true),true);
});
test('interpreter states are a closed set mapped to the five-step strip',()=>{
  assert.deepEqual(STATE_STEPS,['listening','waiting','checking','translating','speaking']);
  for(const step of STATE_STEPS) assert.ok(INTERPRETER_STATES[step]);
  assert.equal(normalizeInterpreterState('<img onerror=x>'),'idle');
  assert.equal(normalizeInterpreterState('holding'),'holding');
});
test('quality metrics: 搶話率, 漏譯率, 方向錯誤率',()=>{
  const m=createMetrics();
  assert.deepEqual(summarizeMetrics(m).interruptRate,0);
  m.segments=10;m.missedSegments=1;m.translations=8;m.directionRetries=2;m.gateRuns=8;m.voiceStarts=8;m.voiceWhileTalking=1;
  const s=summarizeMetrics(m);
  assert.equal(s.missRate,10);
  assert.equal(s.directionRate,25);
  assert.equal(s.interruptRate,6.3);
  assert.match(formatMetrics(s),/搶話率 6\.3%｜漏譯率 10%｜方向錯誤率 25%/);
  assert.match(formatMetrics(s),/逾時自動完成 0/);
});

// ---- wiring checks (server + browser) ----
test('server wires D: no provisional translation, local hold before the API, deferred gate and voice',()=>{
  const src=read('../server.js');
  assert.match(src,/showsProvisionalTranslation\(clientInterpretationMode\)/);
  assert.match(src,/isAdvanced\(\) && !thisForced && !skipLocalHold && hasOpenTrailingSyntax\(snapshot\)/);
  assert.match(src,/isAdvanced\(\) && !thisForced && talking\(\)/);
  assert.match(src,/canStartVoice\(clientInterpretationMode,speakerActive\(\)\)/);
  assert.match(src,/message\.type==='finalize'/);
  assert.match(src,/input_audio_buffer\.clear/,'trailing silence is dropped, never transcribed');
  assert.match(src,/speechPhase==='pausing' && pendingText===snapshot\) prepared=\{snapshot,decision\}/);
  assert.match(src,/next==='talking'\)\{clearHoldTimer\(\);prepared=null;/,'resumed speech discards the speculative result');
  assert.match(src,/function openWarmSpeaker/);
  assert.match(src,/END-OF-TURN CONTEXT/,'the gate knows the speaker already paused');
  assert.match(src,/metrics\.stallFinalized\+\+;[\s\S]{0,200}processPending\(true\)/,'stalled holds are finished like 完成本段');
  assert.match(src,/setInterp\('holding',`\$\{ADVANCED_STALL_MS\/1000\} 秒內無接續將自動翻譯`\);\n\s*armHoldRecheck\(snapshot\)/);
  assert.match(src,/message\.type==='activity'/);
  assert.match(src,/turn_detection:null/,'transcription session keeps client-controlled commits');
  assert.match(src,/ensureOppositeLanguage/);
  assert.match(src,/metrics\.missedSegments\+=pendingSegments/);
});
test('browser wires D: fixed silence, no slices, activity before commit, text+voice, 4 mode buttons',()=>{
  const app=read('../public/app.js'),html=read('../public/index.html'),css=read('../public/style.css');
  assert.match(app,/effectiveSilenceMs\(state\.interpretationMode,state\.sliderSilenceMs,state\.advancedSilenceMs\)/);
  assert.match(app,/sendActivity\(false,'pausing'\);\n\s*send\(\{type:'commit',force:false,preview:false,speculative:true\}\)/);
  assert.match(app,/send\(\{type:'finalize'\}\)/);
  assert.match(app,/sendsMidUtteranceSlices\(state\.interpretationMode\)/);
  assert.match(app,/sendActivity\(false\);\n\s*send\(\{type:'commit',force:false,preview:false\}\)/);
  assert.match(app,/sendActivity\(false\);\n\s*send\(\{type:'commit',force:true\}\)/);
  assert.match(app,/setMode\('voice'\)/);
  for(const mode of ['sentence','live','hybrid','advanced']) assert.match(html,new RegExp('data-interpretation="'+mode+'"'));
  for(const id of ['advanced-panel','advanced-state','advanced-metrics','stop-voice-btn','silence-note','finish-btn','finish-pending-btn','replay-btn'])
    assert.match(html,new RegExp('id="'+id+'"'));
  assert.match(css,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css,/\.advanced-steps li\.active/);
});

test('V2.5.4: no fixed-interval audio slicing; long monologue closes only at a breath',async()=>{
  const {shouldBreathCommit,LONG_UTTERANCE_MS,BREATH_PAUSE_MS}=await import('../public/advanced-policy-v25.js');
  for(const m of ['sentence','live','hybrid','advanced']) assert.equal(sendsMidUtteranceSlices(m),false,m);
  assert.equal(LONG_UTTERANCE_MS,20000);
  assert.equal(shouldBreathCommit(19999,800),false,'short utterances are never cut');
  assert.equal(shouldBreathCommit(25000,0),false,'never mid-word (no quiet)');
  assert.equal(shouldBreathCommit(25000,BREATH_PAUSE_MS-1),false);
  assert.equal(shouldBreathCommit(25000,BREATH_PAUSE_MS),true);
  assert.equal(shouldBreathCommit(25000,700,true),false,'not after a speculative commit');
  assert.equal(shouldBreathCommit(25000,ADVANCED_SPECULATE_MS),false,'the normal pause path takes over');
  const app=read('../public/app.js');
  assert.doesNotMatch(app,/previewIntervalMs\(state\.interpretationMode\)/);
});
