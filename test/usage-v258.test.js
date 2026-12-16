import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {summarizeCosts,createUsageService} from '../usage-v258.js';
const now=new Date('2026-12-15T03:00:00Z');
const day=(d)=>Date.UTC(2026,11,d)/1000;
const bucket=(d,items)=>({object:'bucket',start_time:day(d),end_time:day(d+1),results:items.map(([line_item,value])=>({object:'organization.costs.result',line_item,amount:{value,currency:'usd'}}))});
test('V2.5.8: month-to-date, today, top items and budget remaining',()=>{
  const s=summarizeCosts([{start_time:Date.UTC(2026,10,30)/1000,results:[{amount:{value:99,currency:'usd'}}]},bucket(1,[['transcribe',1.5],['translate',0.25]]),bucket(15,[['transcribe',0.5],['tts',0.125]])],now,10);
  assert.equal(s.monthToDate,2.375,'previous month excluded');
  assert.equal(s.today,0.625);
  assert.deepEqual(s.topItems[0],{name:'transcribe',amount:2});
  assert.equal(s.remaining,7.625);
  assert.equal(summarizeCosts([],now,null).remaining,null);
});
test('V2.5.8: not configured without admin key; pages followed; cached; key never in output',async()=>{
  assert.deepEqual(await createUsageService({adminKey:''}).get(),{configured:false});
  const calls=[];
  const fake=async(url,opts)=>{calls.push({url,auth:opts.headers.Authorization});
    const page2=url.includes('page=p2');
    return {ok:true,status:200,json:async()=>page2?{data:[bucket(15,[['tts',1]])],has_more:false}:{data:[bucket(14,[['transcribe',2]])],has_more:true,next_page:'p2'}};};
  const svc=createUsageService({adminKey:'sk-admin-SECRET123',budgetUsd:'20',projectId:'proj_abc',fetchImpl:fake});
  const u=await svc.get({now});
  assert.equal(u.monthToDate,3);assert.equal(u.today,1);assert.equal(u.remaining,17);assert.equal(u.projectScoped,true);
  assert.equal(calls.length,2);
  assert.match(calls[0].url,/start_time=\d+/);assert.match(calls[0].url,/project_ids=proj_abc/);assert.match(calls[0].url,/group_by=line_item/);
  assert.equal(calls[0].auth,'Bearer sk-admin-SECRET123');
  await svc.get({now});assert.equal(calls.length,2,'second call served from cache');
  assert.doesNotMatch(JSON.stringify(u),/SECRET123/);
});
test('V2.5.8: errors are explained, keep last numbers when stale, never leak key',async()=>{
  let fail=false;
  const fake=async()=>fail?{ok:false,status:401,json:async()=>({error:{message:'bad key sk-admin-SECRET123'}})}:{ok:true,status:200,json:async()=>({data:[bucket(15,[['tts',1]])],has_more:false})};
  const svc=createUsageService({adminKey:'sk-admin-SECRET123',fetchImpl:fake});
  await svc.get({now});fail=true;
  const u=await svc.get({now,force:true});
  assert.equal(u.stale,true);assert.equal(u.monthToDate,1);assert.match(u.error,/管理員金鑰/);
  assert.doesNotMatch(JSON.stringify(u),/SECRET123/);
  const fresh=createUsageService({adminKey:'sk-admin-x',fetchImpl:fake});
  assert.match((await fresh.get({now})).error,/管理員金鑰/);
});
test('V2.5.8: page wiring keeps CSP (external script) and server route requires login',()=>{
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(html,/id="usage-chip"/);assert.match(html,/id="usage-panel"/);assert.match(html,/src="\/usage-view-v258\.js"/);
  const s=readFileSync(new URL('../server.js',import.meta.url),'utf8');
  assert.ok(s.indexOf("pathname==='/api/usage'")>s.indexOf('if(!loggedIn(req)) {'),'usage route is after the login check');
  assert.match(s,/OPENAI_ADMIN_KEY/);
});
