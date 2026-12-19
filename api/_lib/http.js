const crypto = require('crypto');

const ALLOWED_ORIGINS = new Set([
  'https://cyberbob4269.github.io'
]);

const rateBuckets = new Map();

function requestOrigin(req) {
  return String(req.headers.origin || '');
}

function isAllowedOrigin(req) {
  const origin = requestOrigin(req);
  if (!origin) return true;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  const host = String(req.headers.host || '');
  try {
    const url = new URL(origin);
    return url.host === host;
  } catch (_) {
    return false;
  }
}

function applyCors(req, res) {
  const origin = requestOrigin(req);
  if (origin && isAllowedOrigin(req)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '600');
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') return resolve(req.body);
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 20000) {
        reject(new Error('payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch (err) { reject(err); }
    });
    req.on('error', reject);
  });
}

function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  const bucket = rateBuckets.get(key) || [];
  const recent = bucket.filter(ts => now - ts < windowMs);
  if (recent.length >= limit) {
    rateBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  return true;
}

function hmacSecret() {
  return process.env.FOODTRUTH_UNLOCK_HMAC_SECRET || '';
}

function signPayload(payload) {
  const secret = hmacSecret();
  if (!secret) throw new Error('missing hmac secret');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

const RESTORE_SEAL_BYTES = 2048;

function sealBytes(plain) {
  const secret = hmacSecret();
  if (!secret) throw new Error('missing hmac secret');
  const key = crypto.createHash('sha256').update(`foodtruth-seal:${secret}`).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function sealPayload(payload) {
  return sealBytes(Buffer.from(JSON.stringify(payload), 'utf8'));
}

function sealRestorePayload(payload) {
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  if (json.length > RESTORE_SEAL_BYTES) throw new Error('restore payload too large');
  const padded = Buffer.alloc(RESTORE_SEAL_BYTES, 0x20);
  json.copy(padded);
  return sealBytes(padded);
}

function unsealPayload(token) {
  const secret = hmacSecret();
  if (!secret || !token) return null;
  try {
    const raw = Buffer.from(String(token), 'base64url');
    if (raw.length < 29) return null;
    const key = crypto.createHash('sha256').update(`foodtruth-seal:${secret}`).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const payload = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function restoreCodeMac(email, code, nonce) {
  const secret = hmacSecret();
  if (!secret) throw new Error('missing hmac secret');
  return crypto.createHmac('sha256', secret).update(`${email}|${code}|${nonce}`).digest('hex');
}

function verifySignedPayload(token) {
  const secret = hmacSecret();
  if (!secret || !token || !token.includes('.')) return null;
  const [body, sig] = String(token).split('.');
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function bearerToken(req) {
  const header = String(req.headers.authorization || '');
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

function handleOptions(req, res) {
  applyCors(req, res);
  if (!isAllowedOrigin(req)) {
    send(res, 403, { error: 'Origin not allowed' });
    return true;
  }
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

module.exports = {
  applyCors,
  send,
  readJson,
  clientIp,
  rateLimit,
  signPayload,
  verifySignedPayload,
  sealPayload,
  sealRestorePayload,
  unsealPayload,
  restoreCodeMac,
  bearerToken,
  handleOptions,
  isAllowedOrigin
};
