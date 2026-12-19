const assert = require('assert');
const restoreRequest = require('../api/restore-request');
const { allowRestoreLookup } = require('../api/_lib/restore-store');

process.env.FOODTRUTH_UNLOCK_HMAC_SECRET = 'test-restore-hmac-secret';
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.STRIPE_SECRET_KEY;

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(key, value) { this.headers[key] = value; },
    end(body) { this.body = body || ''; }
  };
}

async function run() {
  assert.equal(await allowRestoreLookup('buyer@example.com'), false, 'missing shared store fails closed');

  const res = mockRes();
  await restoreRequest({
    method: 'POST',
    headers: { origin: 'https://cyberbob4269.github.io', 'x-forwarded-for': '203.0.113.9' },
    body: { email: 'buyer@example.com' }
  }, res);
  const data = JSON.parse(res.body || '{}');
  assert.equal(res.statusCode, 200);
  assert.equal(data.ok, true);
  assert.equal(data.message, 'If that email has a Food Truth purchase, we sent a restore link.');
  assert.equal(typeof data.challenge, 'string');
  assert.equal(data.sid, undefined);
  console.log('restore lookup limit checks passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
