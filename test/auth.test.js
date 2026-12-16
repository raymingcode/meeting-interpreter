import test from 'node:test';
import assert from 'node:assert/strict';
import {SessionStore,cookieValue,passwordEquals,sameOrigin,createLoginLimiter} from '../auth.js';

test('new session works, revoke invalidates, unknown value rejected',()=>{
  const s=new SessionStore();
  const a=s.create();
  assert.equal(a.length,43);
  assert.equal(s.check(a),true);
  assert.equal(s.check(a.slice(0,-1)+'x'),false);
  s.revoke(a);
  assert.equal(s.check(a),false);
});
test('expired sessions are invalid and cleaned',()=>{
  const s=new SessionStore({ttlMs:-1});
  const t=s.create();
  assert.equal(s.check(t),false);
  s.cleanup();
  assert.equal(s.sessions.size,0);
});
test('cookie parser does not accept a different key',()=>{
  assert.equal(cookieValue('x=1; interpreter_session=abc; z=3'),'abc');
  assert.equal(cookieValue('interpreter_session2=no'),'');
});
test('constant-time hashed password comparison accepts only exact strings',()=>{
  assert.equal(passwordEquals('long-pass','long-pass'),true);
  assert.equal(passwordEquals('long-pass','long-PASS'),false);
  assert.equal(passwordEquals(null,'long-pass'),false);
});
test('same-origin rejects cross-origin, missing and malformed origins',()=>{
  const make=origin=>({headers:{origin,host:'secure.example.com'}});
  assert.equal(sameOrigin(make('https://secure.example.com')),true);
  assert.equal(sameOrigin(make('https://other.example.com')),false);
  assert.equal(sameOrigin(make('https://secure.example.com.evil.test')),false);
  assert.equal(sameOrigin(make(undefined)),false);
});
test('login limiter blocks after configured failures and clears',()=>{
  const l=createLoginLimiter(3,60000);
  assert.equal(l.isBlocked('x'),false);
  l.fail('x');l.fail('x');l.fail('x');
  assert.equal(l.isBlocked('x'),true);
  l.clear('x');
  assert.equal(l.isBlocked('x'),false);
});
