import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUDIO_TYPES = {'audio/webm':'.webm','audio/mp4':'.m4a','audio/ogg':'.ogg'};
const AUDIO_MAX_BYTES=2*1024*1024*1024;
export class StoreError extends Error {constructor(status,message){super(message);this.status=status;}}
function requireId(id){if(!ID.test(String(id)))throw new StoreError(400,'無效的會議或錄音 ID');return id;}
function safeName(value){return String(value||'').trim().replace(/[\r\n\t]/g,' ').slice(0,110);}
function atomicJSON(p,data){const temp=p+'.tmp-'+crypto.randomBytes(4).toString('hex');fs.writeFileSync(temp,JSON.stringify(data,null,2),{mode:0o600});fs.renameSync(temp,p);}
function mimeBase(mime){return String(mime||'').toLowerCase().split(';')[0].trim();}
function normalEvent(value){return {
  eventId: crypto.randomUUID(), at:new Date().toISOString(),kind:value.kind,
  source:String(value.source||'').slice(0,25000), target:String(value.target||'').slice(0,25000),
  language: ['zh','en','mixed','unknown'].includes(value.language)?value.language:'unknown',
  itemId:String(value.itemId||'').slice(0,110), origin:value.origin==='manual'?'manual':'asr',
  relatedTo:String(value.relatedTo||'').slice(0,110)
};}
export class MeetingStore {
  constructor(root){this.root=path.resolve(root);fs.mkdirSync(this.root,{recursive:true,mode:0o700});try{fs.chmodSync(this.root,0o700);}catch{}}
  dir(id){return path.join(this.root,requireId(id));}
  metaPath(id){return path.join(this.dir(id),'meeting.json');}
  get(id){try{const m=JSON.parse(fs.readFileSync(this.metaPath(id),'utf8'));return m;}catch(error){if(error?.code==='ENOENT')throw new StoreError(404,'找不到會議');throw error;}}
  list(){return fs.readdirSync(this.root,{withFileTypes:true}).filter(x=>x.isDirectory()&&ID.test(x.name)).map(x=>{try{return this.get(x.name);}catch{return null;}}).filter(Boolean).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,250);}
  create(name){const id=crypto.randomUUID(),now=new Date().toISOString();fs.mkdirSync(this.dir(id),{mode:0o700});const m={id,name:safeName(name)||'未命名會議',createdAt:now,endedAt:null,parts:[],bytes:0};atomicJSON(this.metaPath(id),m);fs.writeFileSync(path.join(this.dir(id),'events.jsonl'),'',{mode:0o600});return m;}
  end(id){const m=this.get(id);m.endedAt=m.endedAt||new Date().toISOString();atomicJSON(this.metaPath(id),m);return m;}
  requireOpen(id){const m=this.get(id);if(m.endedAt)throw new StoreError(409,'這場會議已結束，不可繼續寫入');return m;}
  append(id,value){const m=this.get(id);if(m.endedAt && Date.now()-Date.parse(m.endedAt)>5*60_000)throw new StoreError(409,'會議已結束超過五分鐘');if(!['transcript','translation'].includes(value?.kind))throw new StoreError(400,'紀錄類型錯誤');const e=normalEvent(value);if(!e.source.trim())throw new StoreError(400,'原文不可空白');fs.appendFileSync(path.join(this.dir(id),'events.jsonl'),JSON.stringify(e)+'\n',{encoding:'utf8',mode:0o600});return e;}
  readEvents(id){this.get(id);const text=fs.readFileSync(path.join(this.dir(id),'events.jsonl'),'utf8');return text.split('\n').filter(Boolean).map((line)=>{try{return JSON.parse(line);}catch{return null;}}).filter(Boolean);}
  rows(id){const all=this.readEvents(id), correction=new Map();for(const e of all)if(e.kind==='correction')correction.set(e.relatedTo,e);
    return all.filter(x=>x.kind==='transcript'||x.kind==='translation').map(e=>{
      const patch=correction.get(e.eventId);
      return {...e,source:patch?.source??e.source,target:patch?.target??e.target,
        corrected:!!patch,originalSource:e.source,originalTarget:e.target};
    });
  }
  correct(id,eventId,body){this.get(id);if(!ID.test(String(eventId)))throw new StoreError(400,'紀錄 ID 錯誤');const row=this.rows(id).find(e=>e.eventId===eventId);if(!row)throw new StoreError(404,'找不到這段紀錄');const source=String(body?.source??row.source).trim(),target=String(body?.target??row.target).trim();if(!source||source.length>25000||target.length>25000)throw new StoreError(400,'校正內容長度不正確');const patch={eventId:crypto.randomUUID(),at:new Date().toISOString(),kind:'correction',relatedTo:eventId,source,target,language:row.language};fs.appendFileSync(path.join(this.dir(id),'events.jsonl'),JSON.stringify(patch)+'\n',{encoding:'utf8',mode:0o600});return {...row,source,target,corrected:true};}
  newPart(id,mime){const m=this.requireOpen(id);const key=mimeBase(mime),ext=AUDIO_TYPES[key];if(!ext)throw new StoreError(415,'瀏覽器錄音格式不支援');const part={id:crypto.randomUUID(),mime:key,filename:'audio-'+Date.now()+'-'+crypto.randomBytes(3).toString('hex')+ext,
     createdAt:new Date().toISOString(),endedAt:null,nextIndex:0,bytes:0};m.parts.push(part);atomicJSON(this.metaPath(id),m);fs.writeFileSync(path.join(this.dir(id),part.filename),Buffer.alloc(0),{mode:0o600});return part;}
  part(id,partId){requireId(partId);const m=this.get(id),p=m.parts.find(x=>x.id===partId);if(!p)throw new StoreError(404,'找不到錄音片段');return {m,p};}
  addAudio(id,partId,index,data){const {m,p}=this.part(id,partId);if(m.endedAt||p.endedAt)throw new StoreError(409,'錄音已結束');if(!Number.isSafeInteger(index)||index<0)throw new StoreError(400,'音訊分段序號錯誤');if(index<p.nextIndex)return {duplicate:true,part:p};if(index!==p.nextIndex)throw new StoreError(409,`音訊分段順序錯誤，應為 ${p.nextIndex}`);
    if(!Buffer.isBuffer(data)||data.length===0||data.length>5*1024*1024)throw new StoreError(413,'錄音分段大小超出限制');
    if(m.bytes+data.length>AUDIO_MAX_BYTES)throw new StoreError(413,'單場會議錄音上限 2 GB');
    fs.appendFileSync(path.join(this.dir(id),p.filename),data);p.bytes+=data.length;p.nextIndex++;m.bytes+=data.length;atomicJSON(this.metaPath(id),m);return {duplicate:false,part:p};
  }
  finishPart(id,partId){const {m,p}=this.part(id,partId);if(!p.endedAt){p.endedAt=new Date().toISOString();atomicJSON(this.metaPath(id),m);}return p;}
  remove(id){const m=this.get(id);if(!m.endedAt)throw new StoreError(409,'請先結束會議再刪除');fs.rmSync(this.dir(id),{recursive:true,force:false});return true;}
  audioFile(id,partId){const {p}=this.part(id,partId);return {part:p,file:path.join(this.dir(id),p.filename)};}
}
