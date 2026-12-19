const assert = require('assert');
const crypto = require('crypto');

process.env.KV_REST_API_URL = 'https://kv.example.test';
process.env.KV_REST_API_TOKEN = 'test-kv-token';

const store = new Map();
const calls = [];

global.fetch = async (_url, options) => {
  const command = JSON.parse(options.body);
  calls.push(command);
  const [op, key, value] = command;
  if (op === 'INCR') {
    const next = Number(store.get(key)?.value || 0) + 1;
    const current = store.get(key) || { value: 0, ttl: -1 };
    current.value = next;
    store.set(key, current);
    return { ok: true, json: async () => ({ result: next }) };
  }
  if (op === 'TTL') {
    const current = store.get(key);
    return { ok: true, json: async () => ({ result: current ? current.ttl : -2 }) };
  }
  if (op === 'EXPIRE') {
    const current = store.get(key) || { value: 0, ttl: -1 };
    current.ttl = Number(value);
    store.set(key, current);
    return { ok: true, json: async () => ({ result: 1 }) };
  }
  return { ok: false, json: async () => ({ error: 'unsupported' }) };
};

const { allowRestoreLookup } = require('../api/_lib/restore-store');

function emailKey(email) {
  const hash = crypto.createHash('sha256').update(email).digest('hex');
  return `foodtruth:restore:lookup:email:${hash}`;
}

async function run() {
  assert.equal(await allowRestoreLookup('not-an-email'), false, 'invalid emails are not looked up');
  assert.equal(calls.length, 0, 'invalid emails do not touch lookup counters');

  const buyer = 'buyer@example.com';
  store.set(emailKey(buyer), { value: 3, ttl: -1 });
  assert.equal(await allowRestoreLookup(buyer), false, 'buyer is limited inside the window');
  assert.ok(store.get(emailKey(buyer)).ttl > 0, 'missing TTL is repaired');

  store.set(emailKey(buyer), { value: 3, ttl: 0 });
  // Simulate the window ending by clearing the expired key before the next lookup.
  store.delete(emailKey(buyer));
  assert.equal(await allowRestoreLookup(buyer), true, 'later legitimate buyer can restore after the window');

  const other = 'other@example.com';
  assert.equal(await allowRestoreLookup(other), true, 'another buyer is not blocked by a different email');

  console.log('restore lookup window checks passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
