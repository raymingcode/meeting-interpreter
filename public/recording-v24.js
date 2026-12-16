// V2.4 Mac-local meeting recording and persistent transcript editor.
// MediaRecorder captures the raw microphone stream, independently of the VAD translation pipeline.
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeMessage=e=>e instanceof Error?e.message:String(e);
async function api(url,options={}){
 const res=await fetch(url,{credentials:'same-origin',cache:'no-store',...options,headers:{...((options.body instanceof Blob||options.body instanceof ArrayBuffer)?{}:{'Content-Type':'application/json'}),...options.headers}});
 let obj={};try{obj=await res.json();}catch{}if(!res.ok)throw new Error(obj.error||`HTTP ${res.status}`);return obj;
}
function chooseMime(){if(!window.MediaRecorder)return '';
 return ['audio/webm;codecs=opus','audio/mp4','audio/webm','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x))||'';
}
export function createRecordingManager({state,connect,startCapture,stopCapture,send,toast}){
 const ui={title:$('meeting-name'),start:$('meeting-start'),end:$('meeting-end'),resume:$('meeting-resume'),consent:$('meeting-consent'),status:$('meeting-status'),select:$('meeting-select'),open:$('meeting-open'),refresh:$('meeting-refresh'),detail:$('meeting-detail'),rows:$('meeting-rows'),parts:$('meeting-parts'),exports:$('meeting-exports'),remove:$('meeting-delete'),retry:$('meeting-retry')};
 let activeId=null,recorder=null,partId=null,partIndex=0,uploadChain=Promise.resolve(),failedChunks=[],uploadFailures=0;
 let recordedChunks=0,selectedId=null,closingRecorder=null;
 const partsAwaitingClose=new Set();
 function setStatus(msg,error=false){ui.status.textContent=msg;ui.status.classList.toggle('record-error',error);}
 function updateButtons(){ui.start.disabled=!!activeId;ui.end.disabled=!activeId;ui.resume.disabled=!!activeId;ui.retry.hidden=!failedChunks.length;}
 function restoreSession(){send({type:'meeting_session',id:activeId||null});}
 function bindSession(id){activeId=id||null;send({type:'meeting_session',id:activeId});updateButtons();try{activeId?sessionStorage.setItem('v24-active-meeting',activeId):sessionStorage.removeItem('v24-active-meeting');}catch{}}
 async function refresh(){try{const {meetings}=await api('/api/meetings');ui.select.replaceChildren();for(const m of meetings){const option=document.createElement('option');option.value=m.id;option.textContent=`${m.name} · ${m.createdAt.slice(0,16).replace('T',' ')}${m.endedAt?'（已完成）':'（進行中）'}`;ui.select.append(option);}if(selectedId&&meetings.some(x=>x.id===selectedId))ui.select.value=selectedId;else if(meetings.length)selectedId=ui.select.value=meetings[0].id;else{selectedId=null;ui.detail.textContent='尚無會議紀錄。';}return meetings;
 }catch(e){setStatus(`會議清單讀取失敗：${safeMessage(e)}`,true);return [];}}
 function ensureConsent(){if(!ui.consent.checked)throw new Error('錄音前請先確認已告知會議參與者並取得適用同意');if(!chooseMime())throw new Error('這個瀏覽器不支援錄音格式，請改用新版 Safari 或 Chrome');}
 async function start(){try{ensureConsent();await connect();if(!state.capturing)await startCapture();const name=ui.title.value.trim()||'中英雙向會議';const {meeting}=await api('/api/meetings',{method:'POST',body:JSON.stringify({name})});bindSession(meeting.id);selectedId=meeting.id;await startRecorder();await refresh();ui.select.value=meeting.id;setStatus('● 正在錄音並自動保存正式逐字稿／譯文');toast('會議錄音與文字保存已啟用');}
 catch(e){setStatus('無法開始會議錄音：'+safeMessage(e),true);toast(safeMessage(e),true);}}
 function enqueue(blob){if(!partId||!blob.size)return;const thisId=partId, meetingId=activeId,ix=partIndex++;recordedChunks++;
  uploadChain=uploadChain.then(async()=>{const response=await fetch(`/api/meetings/${meetingId}/parts/${thisId}/chunks?index=${ix}`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream'},body:blob});const msg=await response.json().catch(()=>({}));if(!response.ok)throw new Error(msg.error||'錄音分段傳送失敗');}).catch(error=>{failedChunks.push({meetingId,partId:thisId,index:ix,blob});uploadFailures++;setStatus('錄音上傳失敗：'+safeMessage(error)+'。請按「重傳失敗片段」，不要關閉網頁。',true);updateButtons();});
 }
 async function startRecorder(){if(!activeId||!state.stream)return;ensureConsent();if(recorder&&recorder.state!=='inactive')return;
  const mime=chooseMime(),{part}=await api(`/api/meetings/${activeId}/parts`,{method:'POST',body:JSON.stringify({mime})});partId=part.id;partIndex=0;
  recorder=new MediaRecorder(state.stream,{mimeType:mime,audioBitsPerSecond:96000});const ownRecorder=recorder;
  ownRecorder.addEventListener('dataavailable',e=>{if(e.data?.size)enqueue(e.data);});
  ownRecorder.addEventListener('error',e=>setStatus('瀏覽器錄音失敗：'+(e.error?.message||'unknown'),true));
  ownRecorder.start(2500);setStatus('● 正在錄音；檔案分段傳送到 Mac，本機保留原始麥克風音訊。');
 }
 async function stopRecorder(){if(!recorder||recorder.state==='inactive')return;if(closingRecorder)return closingRecorder;
  const stopping=recorder, oldPart=partId,meetingId=activeId;
  closingRecorder=(async()=>{await new Promise(resolve=>{const timeout=setTimeout(resolve,3500);stopping.addEventListener('stop',()=>{clearTimeout(timeout);resolve();},{once:true});try{stopping.requestData();stopping.stop();}catch{clearTimeout(timeout);resolve();}});
    await uploadChain;
    if(failedChunks.some(x=>x.partId===oldPart))partsAwaitingClose.add(`${meetingId}:${oldPart}`);
    else try{await api(`/api/meetings/${meetingId}/parts/${oldPart}/end`,{method:'POST'});}catch(e){setStatus('無法完成錄音封存：'+safeMessage(e),true);}
    recorder=null;partId=null;closingRecorder=null;
  })();return closingRecorder;
 }
 async function onCaptureStart(){if(activeId)try{await startRecorder();}catch(error){setStatus('錄音未開始：'+safeMessage(error),true);}}
 async function onCaptureStop(){await stopRecorder();if(activeId)setStatus('收音已暫停；會議紀錄仍保存在 Mac，可再按開始口譯繼續。');}
 async function end(){if(!activeId)return;try{if(state.capturing)await stopCapture(true);else await stopRecorder();if(failedChunks.length)throw new Error('還有失敗的錄音分段，請先按「重傳失敗片段」');const id=activeId;await api(`/api/meetings/${id}/end`,{method:'POST'});bindSession(null);selectedId=id;setStatus('會議已結束並保存在 Mac，可以校對、重聽或匯出。');await refresh();ui.select.value=id;await open(id);}catch(e){setStatus('結束會議失敗：'+safeMessage(e),true);}}
 async function resume(){try{ensureConsent();const id=ui.select.value;if(!id)throw new Error('請選擇尚未結束的會議');const {meeting}=await api(`/api/meetings/${id}`);if(meeting.endedAt)throw new Error('已完成的會議不可再開始收音');await connect();bindSession(id);selectedId=id;if(!state.capturing)await startCapture();else await onCaptureStart();setStatus('● 已繼續會議錄音與文字保存');}catch(e){setStatus('繼續會議失敗：'+safeMessage(e),true);}}
 async function retry(){if(!failedChunks.length)return;const remaining=[...failedChunks];failedChunks=[];for(const item of remaining){try{const r=await fetch(`/api/meetings/${item.meetingId}/parts/${item.partId}/chunks?index=${item.index}`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream'},body:item.blob});if(!r.ok){const d=await r.json().catch(()=>({}));throw Error(d.error||'上傳失敗');}}catch(e){failedChunks.push(item);}}
  for(const key of [...partsAwaitingClose]){if(failedChunks.some(x=>`${x.meetingId}:${x.partId}`===key))continue;const [meetingId,partId]=key.split(':');try{await api(`/api/meetings/${meetingId}/parts/${partId}/end`,{method:'POST'});partsAwaitingClose.delete(key);}catch(e){setStatus('錄音封存失敗：'+safeMessage(e),true);}}
  updateButtons();setStatus(failedChunks.length?`仍有 ${failedChunks.length} 個錄音分段待重傳（請保持此頁開啟）`:'錄音分段已重傳完成',!!failedChunks.length);
 }
 function renderRows(rows){ui.rows.replaceChildren();if(!rows.length){ui.rows.textContent='尚無正式轉錄或翻譯紀錄。';return;}
  for(const row of rows){const div=document.createElement('div');div.className='review-entry';const header=document.createElement('div');header.className='review-entry-meta';header.textContent=`${row.at.replace('T',' ').slice(0,19)}｜${row.kind==='transcript'?'原始語音轉錄（可能未譯）':'正式譯文'}｜${row.language}${row.corrected?'｜已校正':''}`;
    const source=document.createElement('textarea');source.rows=2;source.value=row.source;source.setAttribute('aria-label','原文校正');const target=document.createElement('textarea');target.rows=2;target.value=row.target;target.setAttribute('aria-label','譯文校正');
    const label1=document.createElement('label');label1.textContent='原文';const label2=document.createElement('label');label2.textContent='譯文（尚無可留空）';
    const save=document.createElement('button');save.className='tiny-button';save.textContent='儲存人工校正';save.addEventListener('click',async()=>{try{await api(`/api/meetings/${selectedId}/rows/${row.eventId}/correct`,{method:'POST',body:JSON.stringify({source:source.value,target:target.value})});toast('已保存校正，原版仍保留供稽核');await open(selectedId);}catch(e){toast(safeMessage(e),true);}});
    div.append(header,label1,source,label2,target,save);ui.rows.append(div);
  }
 }
 async function open(id=ui.select.value){if(!id)return;try{selectedId=id;const {meeting,rows}=await api(`/api/meetings/${id}`);ui.detail.textContent=`${meeting.name}｜建立 ${meeting.createdAt.slice(0,19).replace('T',' ')}｜${meeting.endedAt?'已結束':'進行中'}｜錄音 ${(meeting.bytes/1048576).toFixed(1)} MB｜${rows.length} 段文字`;
  renderRows(rows);ui.parts.replaceChildren();if(!meeting.parts.length)ui.parts.textContent='本場尚無音訊錄製（文字測試不會產生錄音）。';
  for(const part of meeting.parts){if(!part.bytes)continue;const wrap=document.createElement('div');wrap.className='recording-part';const name=document.createElement('span');name.textContent=`${part.createdAt.slice(11,19)}｜${part.mime}｜${(part.bytes/1024).toFixed(0)} KB`;
    const audio=document.createElement('audio');audio.controls=true;audio.preload='none';audio.src=`/api/meetings/${id}/parts/${part.id}/audio`;const download=document.createElement('a');download.href=audio.src;download.download=part.filename;download.textContent='下載原始錄音';wrap.append(name,audio,download);ui.parts.append(wrap);
  }
  ui.exports.replaceChildren();for(const [fmt,title] of [['docx','Word .docx'],['xlsx','Excel .xlsx'],['csv','CSV'],['txt','文字 .txt'],['srt','字幕 SRT（預估時間碼）'],['json','JSON 原始校正資料'],['print','列印／儲存 PDF']]){
    const a=document.createElement('a');a.className='tiny-button';a.textContent=title;a.href=`/api/meetings/${id}/export/${fmt}`;a.target=fmt==='print'?'_blank':'_self';if(fmt==='print')a.rel='noopener';ui.exports.append(a);
  }
  ui.remove.disabled=!meeting.endedAt;
 }catch(e){setStatus('讀取會議失敗：'+safeMessage(e),true);}}
 async function remove(){const id=ui.select.value;if(!id)return;if(!confirm('確定永久刪除此會議的所有錄音、逐字稿與人工校正紀錄？此動作無法復原。'))return;
  try{await api(`/api/meetings/${id}`,{method:'DELETE'});await refresh();ui.rows.replaceChildren();ui.parts.replaceChildren();ui.exports.replaceChildren();toast('已從 Mac 永久刪除該場會議');}catch(e){toast(safeMessage(e),true);}}
 ui.start.addEventListener('click',start);ui.end.addEventListener('click',end);ui.resume.addEventListener('click',resume);ui.retry.addEventListener('click',retry);ui.open.addEventListener('click',()=>open());ui.refresh.addEventListener('click',refresh);ui.remove.addEventListener('click',remove);
 ui.select.addEventListener('change',()=>{selectedId=ui.select.value;open();});
 window.addEventListener('beforeunload',event=>{if(recorder?.state==='recording'||failedChunks.length){event.preventDefault();event.returnValue='錄音仍在進行或有上傳失敗片段';}});
 updateButtons();refresh();
 return {onCaptureStart,onCaptureStop,bindSession,restoreSession,refresh,get activeId(){return activeId;},get recording(){return recorder?.state==='recording';}};
}
