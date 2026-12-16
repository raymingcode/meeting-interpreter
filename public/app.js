import { createRecordingManager } from './recording-v24.js';
import { normalizeInterpretationMode, previewIntervalMs } from './mode-policy-v22.js';
import { ADVANCED_MODE, effectiveSilenceMs, clampAdvancedSilenceMs, shouldSpeculate, sendsMidUtteranceSlices, shouldBreathCommit, INTERPRETER_STATES, STATE_STEPS, normalizeInterpreterState, formatMetrics } from './advanced-policy-v25.js';
const $ = id => document.getElementById(id);
const ui = {
  start:$('start-btn'), stop:$('stop-btn'), finish:$('finish-btn'), finishPending:$('finish-pending-btn'), replay:$('replay-btn'),
  preview:$('translation-preview'),previewStatus:$('preview-status'),previewDebug:$('preview-debug'),
  connection:$('connection-badge'), listenStatus:$('listen-status'),liveDot:$('live-dot'),
  level:$('level-fill'),levelValue:$('level-value'),partial:$('partial-text'),
  pending:$('pending-text'), gate:$('gate-status'), history:$('history-list'),
  export:$('export-btn'), clear:$('clear-btn'),silence:$('silence-range'),
  silenceLabel:$('silence-label'),threshold:$('threshold-range'),
  thresholdLabel:$('threshold-label'), glossary:$('glossary'),
  manual:$('manual-text'), test:$('test-btn'),forceText:$('force-text-btn'),
  clearPending:$('clear-pending-btn'),echoGuard:$('echo-guard'),
  voice:$('voice-select'),speaker:$('speaker-profile'),toast:$('toast'),logout:$('logout-btn'),
  advanced:$('advanced-panel'),advState:$('advanced-state'),advMetrics:$('advanced-metrics'),stopVoice:$('stop-voice-btn'),
  silenceNote:$('silence-note')
};
const state = {
  socket:null, connectPromise:null, connectResolve:null, connectReject:null, ready:false,
  capturing:false, mode:'text',voice:'marin',interpretationMode:'hybrid',previewAt:0,speakerProfile:'auto',
  stream:null,micContext:null,source:null,processor:null,silentGain:null,
  threshold:0.016,silenceMs:3000,
  highFrames:0,inUtterance:false,lastSpeechAt:0,preRoll:[],interpState:'idle',sliderSilenceMs:3000,advancedSilenceMs:3000,speculated:false,
  history:[],pending:'',
  outputContext:null,activeAudioSources:new Set(),nextAudioAt:0,playingVoice:false,voiceId:null,voiceAllowed:false,
  toastTimer:null,saveTimer:null,wakeLock:null
};

let recordingManager=null;
function displayToast(message,error=false) {
  ui.toast.textContent=message;
  ui.toast.classList.toggle('error',error);
  ui.toast.classList.add('visible');
  clearTimeout(state.toastTimer);
  state.toastTimer=setTimeout(()=>ui.toast.classList.remove('visible'),5200);
}
function send(data) {
  if(state.socket?.readyState===WebSocket.OPEN) state.socket.send(JSON.stringify(data));
}
// V2.5: report utterance start/end of the local 3 s VAD so the Mac never speaks over the speaker.
function sendActivity(speaking,phase='') {send({type:'activity',speaking:Boolean(speaking),...(phase?{phase}:{})});}
function renderInterpState(value,detail='') {
  const current=normalizeInterpreterState(value);
  state.interpState=current;
  if(!ui.advState) return;
  const index=STATE_STEPS.indexOf(current==='holding'?'checking':current==='error'?'checking':current);
  ui.advanced?.querySelectorAll('[data-step]').forEach(step=>{
    const i=STATE_STEPS.indexOf(step.dataset.step);
    step.classList.toggle('active',i===index);
    step.classList.toggle('done',index>=0 && i<index);
  });
  ui.advanced?.classList.toggle('holding',current==='holding');
  ui.advanced?.classList.toggle('failed',current==='error');
  const label=current==='idle'&&state.capturing?'正在聆聽（等待講者開口）':INTERPRETER_STATES[current];
  ui.advState.textContent=detail?`${label}：${detail}`:label;
}
function applySilencePolicy() {
  state.silenceMs=effectiveSilenceMs(state.interpretationMode,state.sliderSilenceMs,state.advancedSilenceMs);
  const locked=state.interpretationMode===ADVANCED_MODE;
  // D keeps its own 2.0–3.0 s setting; A/B/C keep the original 2.0–6.0 s slider.
  ui.silence.max=locked?'3':'6';
  ui.silence.value=String(state.silenceMs/1000);
  ui.silenceLabel.textContent=`${(state.silenceMs/1000).toFixed(1)} 秒`;
  if(ui.silenceNote) ui.silenceNote.hidden=!locked;
}
function sendConfig() {
  send({type:'config',mode:state.mode,interpretationMode:state.interpretationMode,voice:state.voice,glossary:ui.glossary.value,speakerProfile:state.speakerProfile});
}
function setConnection(text,cls='') {
  ui.connection.textContent='';
  const dot=document.createElement('i');
  ui.connection.append(dot,document.createTextNode(' '+text));
  ui.connection.className=`connection ${cls}`;
}
function setStatus(text) {
  ui.listenStatus.textContent=text;
  ui.gate.textContent=text;
}
function setCapturing(active) {
  state.capturing=active;
  ui.start.disabled=active;
  ui.stop.disabled=!active;
  ui.finish.disabled=!state.ready;
  ui.finishPending.disabled=!state.ready;
  ui.replay.disabled=!state.ready || !state.history.length;
  ui.liveDot.className=`live-dot ${active?'active':''}`;
}
function showPending(text) {
  state.pending=text;
  ui.pending.textContent=text||'目前沒有等待補完的內容。';
  ui.pending.classList.toggle('muted-text',!text);
}
function setMode(mode) {
  if(!['text','voice'].includes(mode))return;
  state.mode=mode;
  document.querySelectorAll('.mode-choice').forEach(button=>{
    const selected=button.dataset.mode===mode;
    button.classList.toggle('selected',selected);
    button.setAttribute('aria-checked',String(selected));
  });
  ui.voice.disabled=mode!=='voice';
  if(mode==='text') {
    stopVoicePlayback();
    send({type:'cancel_voice'});
  } else ensureOutputContext().catch(()=>displayToast('語音播放可能需要再次點擊啟用',true));
  sendConfig();
  try{localStorage.setItem('meeting-mode',mode);}catch{}
}

function setInterpretationMode(mode) {
  if(!['sentence','live','hybrid',ADVANCED_MODE].includes(mode)) return;
  if(state.interpretationMode===mode) return;
  state.interpretationMode=mode;
  document.querySelectorAll('[data-interpretation]').forEach(button=>{
    const selected=button.dataset.interpretation===mode;
    button.classList.toggle('selected',selected);
    button.setAttribute('aria-checked',String(selected));
  });
  const showPreview=mode==='live' || mode==='hybrid';
  ui.preview.closest('.preview-block').hidden=!showPreview;
  if(ui.advanced) ui.advanced.hidden=mode!==ADVANCED_MODE;
  ui.preview.textContent='正在等待可翻譯的即時片段…';
  ui.previewStatus.textContent=mode==='live'?'即時字幕 · 可修正':mode==='hybrid'?'混合式 · 確認後朗讀':mode===ADVANCED_MODE?'Advanced-like · 完整段落後翻譯並播放':'逐句完成後翻譯';
  applySilencePolicy();
  renderInterpState(state.interpState);
  state.previewAt=performance.now();
  sendConfig();
  try{localStorage.setItem('meeting-interpretation-mode',mode);}catch{}
}
function connect() {
  if(state.ready && state.socket?.readyState===WebSocket.OPEN) return Promise.resolve();
  if(state.connectPromise) return state.connectPromise;
  state.connectPromise=new Promise((resolve,reject)=>{
    state.connectResolve=resolve;state.connectReject=reject;
    setConnection('正在連線');
    const scheme=location.protocol==='https:'?'wss':'ws';
    const socket=new WebSocket(`${scheme}://${location.host}/ws`);
    state.socket=socket;
    const guard=setTimeout(()=>{
      if(!state.ready){reject(new Error('連線逾時，請檢查網路與 API 金鑰'));socket.close();state.connectPromise=null;}
    },20000);
    socket.onmessage=(message)=>{
      let event;
      try{event=JSON.parse(message.data);}catch{return;}
      if(event.type==='ready') {
        clearTimeout(guard);
        state.ready=true;
        setConnection('已連線','ready');
        ui.finish.disabled=false;
        ui.finishPending.disabled=false;
        ui.replay.disabled=!state.history.length;
        sendConfig();
        recordingManager?.restoreSession();
        setStatus(state.capturing?'正在聆聽…':'已連線，按「開始口譯」開啟麥克風');
        state.connectPromise=null;
        resolve();
        return;
      }
      onServerEvent(event);
    };
    socket.onerror=()=>{if(!state.ready){clearTimeout(guard);state.connectPromise=null;reject(new Error('無法連線至 Mac 口譯伺服器；請檢查 Tailscale VPN 與 Mac 是否開機'));}};
    socket.onclose=()=>{
      clearTimeout(guard);
      const wasReady=state.ready;
      state.ready=false;state.connectPromise=null;
      setConnection('連線中斷','error');
      ui.finish.disabled=true;
      ui.finishPending.disabled=true;
      ui.replay.disabled=true;
      if(!wasReady) reject(new Error('連線被關閉；請檢查 API 金鑰與伺服器紀錄'));
      if(state.capturing) stopCapture(false);
    };
  });
  return state.connectPromise;
}

function onServerEvent(event) {
  switch(event.type){
    case 'partial':
      ui.partial.textContent=event.text?.trim() || (state.capturing?'正在聆聽…':'等待麥克風輸入…');
      break;
    case 'preview_status':
      if(state.interpretationMode!=='sentence') ui.previewStatus.textContent=event.status || '正在處理即時字幕';
      break;
    case 'preview_debug': {
      const n=event.count||{};
      ui.previewDebug.textContent=[event.stage||'等待中',
        '語音分段 '+(n.commits||0),'轉錄增量 '+(n.deltas||0),'轉錄完成 '+(n.finals||0),
        '翻譯請求 '+(n.requests||0),'譯文更新 '+(n.shown||0),'錯誤 '+(n.errors||0)].join('｜');
      break;
    }
    case 'diagnostic':
      if(event.stage==='preview')ui.previewDebug.textContent='字幕錯誤：'+(event.message||'未知錯誤');
      break;
    case 'preview_translation':
      // Provisional text is never included in CSV or sent to text-to-speech.
      if(state.interpretationMode!=='sentence') {
        ui.preview.textContent=event.target || '正在等待可翻譯的即時片段…';
        ui.preview.classList.toggle('muted-text',!event.target);
      }
      break;
    case 'interp_state':
      renderInterpState(event.state,event.detail||'');
      break;
    case 'advanced_metrics':
      if(ui.advMetrics && event.summary) ui.advMetrics.textContent=formatMetrics(event.summary);
      break;
    case 'pending':
      showPending(event.text||'');
      if(event.text) setStatus('已記錄尚未完成的語句；等待後續內容');
      break;
    case 'status':
      setStatus(event.status || '處理中');
      break;
    case 'translation':
      state.history.unshift(event.item);
      state.history=state.history.slice(0,500);
      renderHistory();
      ui.replay.disabled=!state.ready || !state.history.length;
      ui.preview.textContent='正在等待可翻譯的即時片段…';
      ui.partial.textContent=state.capturing?'正在聆聽…':'等待麥克風輸入…';
      setStatus(state.capturing?'譯文已完成；繼續聆聽…':'譯文已完成');
      break;
    case 'voice_start':
      state.voiceAllowed=state.mode==='voice' || Boolean(event.manual);
      if(state.voiceAllowed){
        state.voiceId=event.id;state.playingVoice=true;
        state.nextAudioAt=0;
      }
      break;
    case 'voice_chunk':
      if(state.voiceAllowed && event.id===state.voiceId) playPCM(event.audio);
      break;
    case 'voice_done':
      if(event.id===state.voiceId) {
        const remaining=state.outputContext?Math.max(0,state.nextAudioAt-state.outputContext.currentTime):0;
        const finishingId=event.id;
        setTimeout(()=>{
          if(state.voiceId===finishingId){state.playingVoice=false;state.voiceId=null;}
        },Math.round(remaining*1000)+80);
      }
      break;
    case 'voice_reset':
      stopVoicePlayback();
      break;
    case 'voice_error':
      displayToast(`語音播放未完成：${event.message}`,true);
      break;
    case 'error':
      displayToast(event.message||'處理失敗',true);
      setStatus(event.message||'處理失敗');
      break;
  }
}

async function startCapture(){
  await connect();
  if(state.capturing)return;
  if(!navigator.mediaDevices?.getUserMedia)throw new Error('此瀏覽器不支援麥克風擷取。請使用 localhost 或 HTTPS。');
  if(navigator.wakeLock) {
    try{state.wakeLock=await navigator.wakeLock.request('screen');}catch{}
  }
  state.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
  const Context=window.AudioContext||window.webkitAudioContext;
  if(!Context)throw new Error('此瀏覽器不支援 Web Audio。');
  state.micContext=new Context();
  await state.micContext.audioWorklet.addModule('/capture-worklet.js');
  state.source=state.micContext.createMediaStreamSource(state.stream);
  state.processor=new AudioWorkletNode(state.micContext,'meeting-capture');
  state.silentGain=state.micContext.createGain();
  state.silentGain.gain.value=0;
  state.source.connect(state.processor);
  state.processor.connect(state.silentGain).connect(state.micContext.destination);
  state.processor.port.onmessage=({data})=>{
    if(data.type==='pcm')handleAudioChunk(data.samples,data.rms);
  };
  await state.micContext.resume();
  state.highFrames=0;state.inUtterance=false;state.preRoll=[];state.previewAt=0;
  setCapturing(true);
  await recordingManager?.onCaptureStart();
  setStatus('麥克風已開啟，等待說話者…');
}
function pushAudio(buffer) {
  if(state.socket?.readyState===WebSocket.OPEN && state.socket.bufferedAmount < 1_000_000) {
    state.socket.send(buffer);
  } else if(state.capturing) {
    displayToast('音訊傳輸速度不足。請檢查網路。',true);
  }
}
function handleAudioChunk(buffer,rms) {
  if(!state.capturing) return;
  const percentage=Math.min(100,Math.round(rms*1600));
  ui.level.style.width=`${percentage}%`;
  ui.levelValue.textContent=`${percentage}%`;
  if(state.playingVoice && ui.echoGuard.checked){
    state.preRoll=[];state.highFrames=0;
    return;
  }
  const now=performance.now();
  const above=rms >=state.threshold;
  state.highFrames=above?Math.min(15,state.highFrames+1):0;
  // Two consecutive 100 ms frames protect against short clicks.
  if(state.highFrames>=2){
    if(!state.inUtterance){
      state.inUtterance=true;
      state.previewAt=now;
      // Keep ~600 ms of pre-roll so the first syllable is not lost.
      for(const earlier of state.preRoll)pushAudio(earlier);
      state.preRoll=[];
      sendActivity(true);
      if(state.interpretationMode===ADVANCED_MODE) renderInterpState('listening');
    } else if(state.speculated) {
      // Speaker resumed within the pause: the speculative result is discarded on the Mac and
      // this continuation will be judged together with the earlier text at the next pause.
      state.speculated=false;
      sendActivity(true);
      renderInterpState('listening');
    }
    state.lastSpeechAt=now;
    ui.liveDot.className='live-dot speech';
    ui.listenStatus.textContent='正在聆聽發言…';
  }
  if(state.inUtterance){
    pushAudio(buffer);
    // V2.5.4: audio is never cut at fixed intervals (sendsMidUtteranceSlices(state.interpretationMode)
    // is false for every mode). Live captions stream from one continuous buffer, so the recogniser
    // keeps the context it needs for mixed Chinese/English. Only a very long monologue is closed
    // early, and only at a natural breath, never mid-word; the speaker is still marked as talking
    // so the semantic gate keeps waiting and joins the pieces.
    if(sendsMidUtteranceSlices(state.interpretationMode)) send({type:'commit',preview:true,force:false});
    else if(shouldBreathCommit(now-state.previewAt,now-state.lastSpeechAt,state.speculated)) {
      send({type:'commit',force:false,preview:false});
      state.previewAt=now;
    }
    if(!above){
      const remain=Math.max(0,state.silenceMs-(now-state.lastSpeechAt));
      if(remain>0)ui.listenStatus.textContent=`等待完整語句 · 靜音 ${((state.silenceMs-remain)/1000).toFixed(1)} / ${(state.silenceMs/1000).toFixed(1)} 秒`;
      if(remain>0 && state.interpretationMode===ADVANCED_MODE && now-state.lastSpeechAt>=400 && state.interpState!=='waiting') renderInterpState('waiting');
      if(shouldSpeculate(state.interpretationMode,now-state.lastSpeechAt,state.silenceMs,state.speculated)) {
        // D: commit now so recognition + semantic check run during the rest of the pause.
        state.speculated=true;
        sendActivity(false,'pausing');
        send({type:'commit',force:false,preview:false,speculative:true});
      }
    }
    if(now-state.lastSpeechAt>=state.silenceMs && state.speculated){
      // Full silence after a speculative commit: publish the prepared result, drop trailing silence.
      send({type:'finalize'});
      state.speculated=false;
      state.inUtterance=false;state.highFrames=0;state.preRoll=[];state.previewAt=0;
      ui.liveDot.className='live-dot active';
      setStatus(`已停頓 ${(state.silenceMs/1000).toFixed(1)} 秒，公布譯文…`);
    } else if(now-state.lastSpeechAt>=state.silenceMs){
      // Order matters: the Mac learns the speaker stopped BEFORE the full segment is committed.
      sendActivity(false);
      send({type:'commit',force:false,preview:false});
      state.inUtterance=false;state.highFrames=0;state.preRoll=[];state.previewAt=0;
      ui.liveDot.className='live-dot active';
      setStatus('已停頓 3 秒，等待轉錄與語意檢查…'.replace('3',String(state.silenceMs/1000)));
    }
  }else{
    state.preRoll.push(buffer);
    if(state.preRoll.length>6)state.preRoll.shift();
    if(!above && state.ready)ui.liveDot.className='live-dot active';
  }
}
function finishSection() {
  if(!state.ready){displayToast('請先按「開始口譯」連線',true);return;}
  if(state.inUtterance){
    state.speculated=false;
    sendActivity(false);
    send({type:'commit',force:true});
    state.inUtterance=false;
    state.preRoll=[];
    state.highFrames=0;
  }else send({type:'force'});
  setStatus('已手動完成本段，正在辨識／翻譯…');
  ui.liveDot.className=state.capturing?'live-dot active':'live-dot';
}
async function stopCapture(flush=true) {
  if(flush && state.inUtterance && state.ready)finishSection();
  state.capturing=false;
  try{await recordingManager?.onCaptureStop();}catch(error){displayToast('錄音封存失敗：'+error.message,true);}
  try{await state.wakeLock?.release();}catch{}
  state.wakeLock=null;
  try{state.processor?.port.close();}catch{}
  try{state.processor?.disconnect();state.source?.disconnect();state.silentGain?.disconnect();}catch{}
  for(const track of state.stream?.getTracks()||[])track.stop();
  try{await state.micContext?.close();}catch{}
  state.processor=null;state.source=null;state.stream=null;state.micContext=null;state.silentGain=null;
  if(state.inUtterance) sendActivity(false);
  state.speculated=false;
  state.inUtterance=false;state.preRoll=[];state.highFrames=0;
  setCapturing(false);
  renderInterpState('idle');
  ui.level.style.width='0%';ui.levelValue.textContent='0%';
  setStatus('收音已暫停；仍可進行文字測試或完成待補語句');
}

async function ensureOutputContext() {
  if(!state.outputContext || state.outputContext.state==='closed') {
    state.outputContext=new (window.AudioContext||window.webkitAudioContext)({sampleRate:24000});
  }
  if(state.outputContext.state==='suspended')await state.outputContext.resume();
  return state.outputContext;
}
function playPCM(base64) {
  if(!state.outputContext || state.outputContext.state==='closed'){
    ensureOutputContext().catch(()=>displayToast('瀏覽器阻止自動播放。請點擊「語音＋字幕」以允許播放。',true));
    return;
  }
  const ctx=state.outputContext;
  if(ctx.state!=='running')ctx.resume().catch(()=>{});
  const binary=atob(base64);
  const samples=Math.floor(binary.length/2);
  if(!samples)return;
  const pcm=ctx.createBuffer(1,samples,24000);
  const dst=pcm.getChannelData(0);
  for(let i=0;i<samples;i++) {
    const lo=binary.charCodeAt(i*2),hi=binary.charCodeAt(i*2+1);
    let val=(hi<<8)|lo;
    if(val & 0x8000)val-=65536;
    dst[i]=val/32768;
  }
  const source=ctx.createBufferSource();
  source.buffer=pcm;source.connect(ctx.destination);
  const at=Math.max(ctx.currentTime+0.12,state.nextAudioAt || 0);
  source.start(at);
  state.nextAudioAt=at+pcm.duration;
  state.activeAudioSources.add(source);
  source.onended=()=>{state.activeAudioSources.delete(source);try{source.disconnect();}catch{}};
}
function stopVoicePlayback() {
  state.playingVoice=false;state.voiceId=null;state.voiceAllowed=false;state.nextAudioAt=0;
  for(const source of state.activeAudioSources){try{source.stop();}catch{}}
  state.activeAudioSources.clear();
}

function renderHistory() {
  ui.history.replaceChildren();
  if(!state.history.length){
    const blank=document.createElement('div');blank.className='empty-state';
    const icon=document.createElement('div');icon.className='empty-icon';icon.textContent='“ ”';
    const title=document.createElement('strong');title.textContent='譯文將出現在這裡';
    const sub=document.createElement('span');sub.textContent='等候完整句子，再翻譯。';
    blank.append(icon,title,sub);ui.history.append(blank);return;
  }
  const fragment=document.createDocumentFragment();
  for(const item of state.history){
    const wrap=document.createElement('article');wrap.className='entry';
    const meta=document.createElement('div');meta.className='entry-meta';
    const tag=document.createElement('span');tag.className='entry-tag';
    tag.textContent=item.language==='en'?'EN → 中文':item.language==='zh'?'中文 → EN':'雙向翻譯';
    const stamp=document.createElement('span');stamp.textContent=new Date(item.at).toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
    meta.append(tag,stamp);
    const body=document.createElement('div');body.className='entry-main';
    function column(caption,value,cls=''){
      const el=document.createElement('div');el.className=`entry-col ${cls}`;
      const label=document.createElement('div');label.className='caption';label.textContent=caption;
      const text=document.createElement('p');text.textContent=value;
      el.append(label,text);return el;
    }
    body.append(column('SOURCE / 原文',item.source),column('TRANSLATION / 譯文',item.target,'translation'));
    const foot=document.createElement('div');foot.className='entry-bottom';
    const button=document.createElement('button');button.type='button';button.className='copy-btn';button.textContent='複製譯文 ↗';
    button.addEventListener('click',async()=>{
      try{await navigator.clipboard.writeText(item.target);displayToast('已複製譯文');}
      catch{displayToast('無法複製，請檢查瀏覽器權限',true);}
    });
    const repeat=document.createElement('button');repeat.type='button';repeat.className='copy-btn replay-entry';
    repeat.textContent='↻ 重說本段';repeat.setAttribute('aria-label','重說這段翻譯');
    repeat.addEventListener('click',()=>replayTranslation(item.id));
    foot.append(repeat,button);wrap.append(meta,body,foot);fragment.append(wrap);
  }
  ui.history.append(fragment);
}
async function replayTranslation(id) {
  const entry=state.history.find(x=>x.id===id);
  if(!entry) return displayToast('沒有可重說的譯文',true);
  try {
    // Must be called from button click to unlock mobile Safari/Chrome audio.
    await ensureOutputContext();
    await connect();
    stopVoicePlayback();
    send({type:'replay_translation',id:entry.id});
    setStatus('正在重說上一段譯文…');
  } catch(error) {displayToast(`無法重說：${error.message}`,true);}
}
function downloadCSV() {
  if(!state.history.length){displayToast('目前沒有可匯出的會議紀錄');return;}
  const esc=v=>{
    let txt=String(v??'');
    // Prevent formula injection when opened by spreadsheet software.
    if(/^[=+@-]/.test(txt))txt="'"+txt;
    return '"'+txt.replaceAll('"','""')+'"';
  };
  const rows=[['時間','原文語言','原文','譯文'], ...state.history.slice().reverse().map(x=>[x.at,x.language,x.source,x.target])];
  const csv='\ufeff'+rows.map(row=>row.map(esc).join(',')).join('\r\n');
  const object=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=object;a.download=`meeting-interpretation-${new Date().toISOString().slice(0,10)}.csv`;a.click();
  setTimeout(()=>URL.revokeObjectURL(object),2000);
}

recordingManager=createRecordingManager({
  state,connect,startCapture,stopCapture,send,toast:displayToast
});

// Bind UI controls.
ui.start.addEventListener('click',async()=>{
  ui.start.disabled=true;
  try{
    if(state.mode==='voice')await ensureOutputContext();
    await startCapture();
  }catch(error){
    await stopCapture(false);
    displayToast(`無法開始口譯：${error.message}`,true);
    setStatus('啟動失敗，請確認麥克風權限與 API 金鑰');
    ui.start.disabled=false;
  }
});
ui.stop.addEventListener('click',()=>stopCapture(true));
ui.finish.addEventListener('click',finishSection);
ui.finishPending.addEventListener('click',finishSection);
ui.replay.addEventListener('click',()=>{if(state.history.length) replayTranslation(state.history[0].id);});
for(const button of document.querySelectorAll('[data-interpretation]')){
  button.addEventListener('click',async()=>{
    const mode=button.dataset.interpretation;
    if(mode===ADVANCED_MODE && state.mode!=='voice'){
      // D outputs text + voice. The click is a user gesture, so audio can be unlocked here.
      try{await ensureOutputContext();setMode('voice');displayToast('D 模式：已切換為「語音＋字幕」輸出');}
      catch{displayToast('無法啟用語音輸出；仍可使用文字',true);}
    }
    setInterpretationMode(mode);
  });
}
ui.stopVoice?.addEventListener('click',()=>{
  stopVoicePlayback();
  send({type:'cancel_voice'});
  renderInterpState('idle');
  displayToast('已中斷本段語音播放；譯文文字仍保留');
});
for(const button of document.querySelectorAll('.mode-choice')){
  button.addEventListener('click',async()=>{
    if(button.dataset.mode==='voice'){
      try{await ensureOutputContext();}catch{displayToast('無法啟用語音輸出',true);}
    }
    setMode(button.dataset.mode);
  });
}
ui.voice.addEventListener('change',()=>{state.voice=ui.voice.value;sendConfig();});
ui.speaker.addEventListener('change',()=>{
  state.speakerProfile=ui.speaker.value;
  sendConfig();
  try{localStorage.setItem('meeting-speaker-profile-v23',state.speakerProfile);}catch{}
  displayToast('辨識偏好已更新，將套用到後續語音');
});
ui.silence.addEventListener('input',()=>{
  if(state.interpretationMode===ADVANCED_MODE){
    state.advancedSilenceMs=clampAdvancedSilenceMs(Number(ui.silence.value)*1000);
    try{localStorage.setItem('meeting-advanced-silence-ms',String(state.advancedSilenceMs));}catch{}
  } else state.sliderSilenceMs=Number(ui.silence.value)*1000;
  applySilencePolicy();
});
ui.threshold.addEventListener('input',()=>{
  state.threshold=Number(ui.threshold.value);
  const value=state.threshold;
  ui.thresholdLabel.textContent=value<=.012?'高':value<=.024?'中':'低';
});
ui.glossary.addEventListener('input',()=>{
  clearTimeout(state.saveTimer);
  state.saveTimer=setTimeout(()=>{
    sendConfig();
    try{localStorage.setItem('meeting-glossary',ui.glossary.value);}catch{}
  },450);
});
ui.test.addEventListener('click',async()=>{
  if(!ui.manual.value.trim())return displayToast('請先輸入測試文字');
  try{await connect();send({type:'text_input',text:ui.manual.value,force:false});ui.manual.value='';}
  catch(error){displayToast(error.message,true);}
});
ui.forceText.addEventListener('click',async()=>{
  try{await connect();
    if(ui.manual.value.trim()){send({type:'text_input',text:ui.manual.value,force:true});ui.manual.value='';}
    else finishSection();
  }catch(error){displayToast(error.message,true);}
});
ui.manual.addEventListener('keydown',event=>{
  if((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();ui.test.click();}
});
ui.clearPending.addEventListener('click',()=>{send({type:'clear_pending'});displayToast('已要求清除未翻譯的待補語句');});
ui.clear.addEventListener('click',()=>{
  if(!state.history.length)return;
  if(!window.confirm('確定清除目前網頁上的翻譯紀錄嗎？'))return;
  state.history=[];renderHistory();ui.replay.disabled=true;displayToast('已清除本頁翻譯紀錄');
});
ui.export.addEventListener('click',downloadCSV);
window.addEventListener('beforeunload',()=>{
  try{state.socket?.close();}catch{}
  for(const track of state.stream?.getTracks()||[])track.stop();
});
try{
  ui.glossary.value=localStorage.getItem('meeting-glossary')||'';
  const p=localStorage.getItem('meeting-speaker-profile-v23')||'auto';
  state.speakerProfile=['auto','english-id','zh-first'].includes(p)?p:'auto';
  ui.speaker.value=state.speakerProfile;
  const savedMode=localStorage.getItem('meeting-mode');
  setMode(savedMode==='voice'?'voice':'text');
  state.sliderSilenceMs=Number(ui.silence.value)*1000||3000;
  state.advancedSilenceMs=clampAdvancedSilenceMs(localStorage.getItem('meeting-advanced-silence-ms')??3000);
  const savedInterpretation=localStorage.getItem('meeting-interpretation-mode');
  state.interpretationMode=''; // force refresh UI and config even for default
  setInterpretationMode(normalizeInterpretationMode(savedInterpretation));
}catch{setMode('text');state.interpretationMode='';setInterpretationMode('hybrid');}
ui.voice.disabled=state.mode!=='voice';
ui.finish.disabled=true;
ui.finishPending.disabled=true;
ui.replay.disabled=true;
renderHistory();

// iOS / Android may suspend microphone capture when Safari/Chrome is backgrounded.
document.addEventListener('visibilitychange',()=>{
  if(document.hidden && state.capturing) {
    stopCapture(true).catch(()=>{});
    displayToast('切換到背景時已暫停收音；回到網頁後請按「開始口譯」。',true);
  }
});
ui.logout.addEventListener('click',async()=>{
  if(!window.confirm('確定登出？已保存至 Mac 的會議紀錄不會被刪除；目前正在錄音時將停止收音。'))return;
  await stopCapture(false);
  try{state.socket?.close();}catch{}
  try{await fetch('/api/logout',{method:'POST',credentials:'same-origin'});}catch{}
  window.location.replace('/login');
});
