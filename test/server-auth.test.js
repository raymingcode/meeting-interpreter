import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import net from 'node:net';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
// Node fetch deliberately overrides Host. Raw HTTP request mimics a loopback
// reverse proxy preserving the browser-facing HTTPS Host and Origin headers.
async function proxyRequest(port, method, route, headers={}, body='') {
  const payload=Buffer.from(body);
  return await new Promise((resolve,reject)=>{
    const req=http.request({hostname:'127.0.0.1',port,path:route,method,headers:{...headers,'Content-Length':payload.length}},res=>{
      const chunks=[];
      res.on('data',part=>chunks.push(part));
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString('utf8')}));
    });
    req.on('error',reject);
    req.end(payload);
  });
}

async function availablePort(){
  const server=net.createServer();
  await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).on('error',reject));
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}
async function waitReady(url,child){
  for(let i=0;i<55;i++){
    if(child.exitCode!==null)throw new Error(`server exited with status ${child.exitCode}`);
    try{const r=await fetch(url+'/api/health');if(r.ok)return;}catch{}
    await new Promise(r=>setTimeout(r,60));
  }
  throw new Error('test server did not start');
}

test('local and Tailscale HTTPS authentication and session flow', {timeout:12000}, async()=>{
  const port=await availablePort(),base=`http://127.0.0.1:${port}`;
  const child=spawn(process.execPath,['server.js'],{
    cwd:root,stdio:'ignore',env:{...process.env,NODE_ENV:'test',RENDER:'',HOST:'127.0.0.1',PORT:String(port),
      OPENAI_API_KEY:'sk-fake-test-key-only',APP_PASSWORD:'test-unique-password-at-least-16'}
  });
  try{
    await waitReady(base,child);
    let r=await fetch(base+'/',{redirect:'manual'});
    assert.equal(r.status,302);
    assert.equal(r.headers.get('location'),'/login');
    r=await fetch(base+'/login');
    assert.equal(r.status,200);
    assert.match(await r.text(),/安全登入/);
    r=await fetch(base+'/api/health');
    assert.deepEqual(await r.json(),{status:'ok'});
    r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({password:'this-is-not-the-password'})});
    assert.equal(r.status,401);
    r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:'https://attacker.invalid','Content-Type':'application/json'},body:JSON.stringify({password:'test-unique-password-at-least-16'})});
    assert.equal(r.status,403);
    r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({password:'test-unique-password-at-least-16'})});
    assert.equal(r.status,200);
    const cookie=r.headers.get('set-cookie');
    assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);
    assert.doesNotMatch(cookie,/; Secure/); // Local HTTP remains usable.
    const session=cookie.split(';')[0];
    r=await fetch(base+'/',{headers:{Cookie:session}});assert.equal(r.status,200);
    assert.match(await r.text(),/開始口譯/);
    r=await fetch(base+'/api/session',{headers:{Cookie:session}});
    assert.equal((await r.json()).authenticated,true);
    // Simulate Tailscale Serve forwarding HTTPS while backend is HTTP on loopback.
    const tailHost='my-mac.example-tailnet.ts.net';
    const tailOrigin='https://'+tailHost;
    let remote=await proxyRequest(port,'POST','/api/login',{Host:tailHost,Origin:tailOrigin,'Content-Type':'application/json'},JSON.stringify({password:'test-unique-password-at-least-16'}));
    assert.equal(remote.status,200);
    assert.match(remote.headers['set-cookie'][0],/; Secure/);
    const remoteSession=remote.headers['set-cookie'][0].split(';')[0];
    remote=await proxyRequest(port,'GET','/api/session',{Host:tailHost,Cookie:remoteSession});
    assert.equal(JSON.parse(remote.body).authenticated,true);
    remote=await proxyRequest(port,'POST','/api/login',{Host:tailHost,Origin:'https://another-mac.invalid','Content-Type':'application/json'},JSON.stringify({password:'test-unique-password-at-least-16'}));
    assert.equal(remote.status,403);
    remote=await proxyRequest(port,'POST','/api/logout',{Host:tailHost,Origin:tailOrigin,Cookie:remoteSession});
    assert.equal(remote.status,200);
    assert.match(remote.headers['set-cookie'][0],/; Secure/);
    remote=await proxyRequest(port,'GET','/api/session',{Host:tailHost,Cookie:remoteSession});
    assert.equal(JSON.parse(remote.body).authenticated,false);
    r=await fetch(base+'/api/logout',{method:'POST',headers:{Cookie:session,Origin:base}});
    assert.equal(r.status,200);
    r=await fetch(base+'/api/session',{headers:{Cookie:session}});
    assert.equal((await r.json()).authenticated,false);
  }finally{
    child.kill();
    await new Promise(resolve=>{if(child.exitCode!==null)resolve();else child.once('exit',resolve);});
  }
});
