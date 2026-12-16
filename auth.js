import crypto from 'node:crypto';

/** In-memory, expiring sessions; app is intentionally single-instance. */
export class SessionStore {
  constructor({ ttlMs = 12 * 60 * 60 * 1000 } = {}) {
    this.ttlMs = ttlMs;
    this.sessions = new Map();
  }
  create() {
    const value = crypto.randomBytes(32).toString('base64url');
    const hash = crypto.createHash('sha256').update(value).digest('hex');
    this.sessions.set(hash, Date.now() + this.ttlMs);
    return value;
  }
  check(value) {
    if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(value)) return false;
    const hash = crypto.createHash('sha256').update(value).digest('hex');
    const until = this.sessions.get(hash);
    if (!until) return false;
    if (until <= Date.now()) { this.sessions.delete(hash); return false; }
    return true;
  }
  revoke(value) {
    if (!value) return;
    this.sessions.delete(crypto.createHash('sha256').update(value).digest('hex'));
  }
  cleanup() {
    for (const [key, expires] of this.sessions) {
      if (expires <= Date.now()) this.sessions.delete(key);
    }
  }
}
export function cookieValue(header, name = 'interpreter_session') {
  for (const pair of String(header || '').split(';')) {
    const index = pair.indexOf('=');
    if (index < 0) continue;
    if (pair.slice(0,index).trim() === name) return pair.slice(index+1).trim();
  }
  return '';
}
export function passwordEquals(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string') return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a,b);
}
export function sameOrigin(req) {
  // A browser's Origin must match the canonical host it reached.
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (typeof origin !== 'string' || typeof host !== 'string') return false;
  try {
    const url = new URL(origin);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.host === host;
  } catch { return false; }
}
export function createLoginLimiter(maxAttempts = 6, windowMs = 15 * 60_000) {
  const attempts = new Map();
  return {
    isBlocked(ip) {
      const value=attempts.get(ip);
      if(!value) return false;
      if(Date.now()-value.start>windowMs){attempts.delete(ip);return false;}
      return value.count>=maxAttempts;
    },
    fail(ip) {
      const now=Date.now();
      const val=attempts.get(ip);
      if(!val || now-val.start>windowMs) attempts.set(ip,{start:now,count:1});
      else val.count++;
      if(attempts.size>4000) {
        for(const [k,v] of attempts) if(now-v.start>windowMs) attempts.delete(k);
      }
    },
    clear(ip){attempts.delete(ip);}
  };
}
