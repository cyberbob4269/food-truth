const crypto = require('crypto');

const RESTORE_ATTEMPT_LIMIT = 5;
const RESTORE_LOOKUP_WINDOW_SEC = 15 * 60;
const RESTORE_LOOKUP_EMAIL_LIMIT = 3;
const RESTORE_LOOKUP_GLOBAL_LIMIT = 40;

const memory = new Map();

function redisConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ''), token };
}

function ttlSeconds(exp) {
  return Math.max(1, Math.ceil((Number(exp) - Date.now()) / 1000));
}

function memoryEntry(nonce, exp) {
  const now = Date.now();
  const current = memory.get(nonce);
  if (current && current.exp > now) return current;
  const next = { failures: 0, used: false, exp: Number(exp) || now };
  memory.set(nonce, next);
  return next;
}

async function redisCommand(config, command) {
  const res = await fetch(config.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(command)
  });
  if (!res.ok) throw new Error('restore store unavailable');
  const body = await res.json();
  if (body?.error) throw new Error('restore store unavailable');
  return body?.result;
}

function redisKeys(nonce) {
  return {
    failures: `foodtruth:restore:fail:${nonce}`,
    used: `foodtruth:restore:used:${nonce}`
  };
}

async function readState(nonce, exp) {
  const config = redisConfig();
  if (!config) {
    const entry = memoryEntry(nonce, exp);
    return { failures: entry.failures, used: entry.used };
  }
  const keys = redisKeys(nonce);
  const [failures, used] = await Promise.all([
    redisCommand(config, ['GET', keys.failures]),
    redisCommand(config, ['GET', keys.used])
  ]);
  return {
    failures: Number(failures || 0),
    used: used === '1'
  };
}

async function isRestoreChallengeBlocked(nonce, exp) {
  if (!nonce) return true;
  const state = await readState(nonce, exp);
  return state.used || state.failures >= RESTORE_ATTEMPT_LIMIT;
}

async function recordRestoreFailure(nonce, exp) {
  if (!nonce) return RESTORE_ATTEMPT_LIMIT;
  const config = redisConfig();
  if (!config) {
    const entry = memoryEntry(nonce, exp);
    entry.failures += 1;
    return entry.failures;
  }
  const keys = redisKeys(nonce);
  const failures = Number(await redisCommand(config, ['INCR', keys.failures]) || 0);
  await redisCommand(config, ['EXPIRE', keys.failures, ttlSeconds(exp)]);
  return failures;
}

async function consumeRestoreChallenge(nonce, exp) {
  if (await isRestoreChallengeBlocked(nonce, exp)) return false;
  const config = redisConfig();
  if (!config) {
    const entry = memoryEntry(nonce, exp);
    if (entry.used || entry.failures >= RESTORE_ATTEMPT_LIMIT) return false;
    entry.used = true;
    return true;
  }
  const keys = redisKeys(nonce);
  const set = await redisCommand(config, ['SET', keys.used, '1', 'NX', 'EX', ttlSeconds(exp)]);
  return set === 'OK';
}

async function allowRestoreLookup(email) {
  const config = redisConfig();
  if (!config) return false;
  const emailHash = crypto.createHash('sha256').update(String(email || '')).digest('hex');
  const emailKey = `foodtruth:restore:lookup:email:${emailHash}`;
  const globalKey = 'foodtruth:restore:lookup:global';
  const emailCount = Number(await redisCommand(config, ['INCR', emailKey]) || 0);
  if (emailCount === 1) await redisCommand(config, ['EXPIRE', emailKey, RESTORE_LOOKUP_WINDOW_SEC]);
  const globalCount = Number(await redisCommand(config, ['INCR', globalKey]) || 0);
  if (globalCount === 1) await redisCommand(config, ['EXPIRE', globalKey, RESTORE_LOOKUP_WINDOW_SEC]);
  return emailCount <= RESTORE_LOOKUP_EMAIL_LIMIT && globalCount <= RESTORE_LOOKUP_GLOBAL_LIMIT;
}

function resetRestoreStoreForTests() {
  memory.clear();
}

module.exports = {
  RESTORE_ATTEMPT_LIMIT,
  isRestoreChallengeBlocked,
  recordRestoreFailure,
  consumeRestoreChallenge,
  resetRestoreStoreForTests,
  redisConfig,
  allowRestoreLookup
};
