import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { MeetingStore, StoreError } from '../meeting-store.js';
import {csv,txt,srt,docx,xlsx,makeZip,printHTML} from '../office-exports.js';

test('create meeting / write final ASR and translations / correct text without losing original / delete',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'meeting-v24-'));
 try{const st=new MeetingStore(tmp),m=st.create('測試會議'),id=m.id;
 assert.equal(st.list()[0].id,id);
 const a=st.append(id,{kind:'transcript',source:'Today we discussed MLCC',language:'en',itemId:'x1'});
 const b=st.append(id,{kind:'translation',source:'Today we discussed MLCC',target:'今天我們討論 MLCC',language:'en'});
 const revised=st.correct(id,b.eventId,{target:'今天我們討論了 MLCC'});
 assert.equal(revised.target,'今天我們討論了 MLCC');
 const rows=st.rows(id);assert.equal(rows.length,2);assert.equal(rows[0].source,'Today we discussed MLCC');
 assert.equal(rows[1].target,'今天我們討論了 MLCC');assert.equal(rows[1].originalTarget,'今天我們討論 MLCC');
 assert.ok(st.readEvents(id).some(x=>x.kind==='correction'));
 const p=st.newPart(id,'audio/webm;codecs=opus');
 assert.equal(st.addAudio(id,p.id,0,Buffer.from('DATA')).duplicate,false);
 assert.equal(st.addAudio(id,p.id,0,Buffer.from('DATA')).duplicate,true);
 assert.throws(()=>st.addAudio(id,p.id,2,Buffer.from('BAD')),(e)=>e.status===409);
 assert.equal(st.addAudio(id,p.id,1,Buffer.from('123')).part.bytes,7);
 st.finishPart(id,p.id);
 assert.equal(fs.readFileSync(st.audioFile(id,p.id).file,'utf8'),'DATA123');
 assert.equal(st.end(id).endedAt!==null,true);
 assert.throws(()=>st.newPart(id,'audio/mp4'),(e)=>e.status===409);
 assert.equal(st.remove(id),true);assert.equal(st.list().length,0);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});

test('exports contain Chinese and protect against CSV formula injection',()=>{
 const m={name:'中英會議',createdAt:'2026-11-25T10:00:00Z',endedAt:'2026-11-25T10:30:00Z'};
 const rows=[{kind:'transcript',source:'=HYPERLINK("bad")',target:'',language:'en',at:'2026-11-25T10:00:10Z'},
 {kind:'translation',source:'Indonesian accented English',target:'印尼口音英文',language:'en',at:'2026-11-25T10:00:15Z'}];
 assert.ok(csv(rows).includes("'=HYPERLINK"));
 assert.ok(txt(m,rows).includes('印尼口音英文'));
 assert.ok(srt(m,rows).includes('00:00:15,000'));
 assert.ok(printHTML(m,rows).includes('列印／另存 PDF'));
 const d=docx(m,rows),x=xlsx(m,rows);
 assert.equal(d.subarray(0,2).toString(),'PK');assert.equal(x.subarray(0,2).toString(),'PK');
});

test('invalid meeting ID rejected and no path traversal',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'meeting-v24-'));
 try{const st=new MeetingStore(tmp);assert.throws(()=>st.get('../.env'),(e)=>e.status===400);assert.throws(()=>st.get('00000000-0000-0000-0000-000000000001'),(e)=>e.status===404);}finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
