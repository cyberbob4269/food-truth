const assert = require('assert');
const { sealPayload, restoreCodeMac } = require('../api/_lib/http');
const { resetRestoreStoreForTests, RESTORE_ATTEMPT_LIMIT } = require('../api/_lib/restore-store');
const restoreRequest = require('../api/restore-request');
const restoreVerify = require('../api/restore-verify');

process.env.FOODTRUTH_UNLOCK_HMAC_SECRET = 'test-restore-hmac-secret';

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(key, value) { this.headers[key] = value; },
    end(body) { this.body = body || ''; }
  };
}

function mockReq(body) {
  return {
    method: 'POST',
    headers: { origin: 'https://cyberbob4269.github.io' },
    body
  };
}

function parse(res) {
  return JSON.parse(res.body || '{}');
}

async function post(handler, body) {
  const res = mockRes();
  await handler(mockReq(body), res);
  return { status: res.statusCode, data: parse(res) };
}

async function run() {
  resetRestoreStoreForTests();

  const buyer = await post(restoreRequest, { email: 'buyer@example.com' });
  const stranger = await post(restoreRequest, { email: 'nobody@example.com' });
  assert.equal(buyer.status, 200);
  assert.equal(stranger.status, 200);
  assert.deepEqual(Object.keys(buyer.data).sort(), Object.keys(stranger.data).sort());
  assert.equal(buyer.data.ok, true);
  assert.equal(stranger.data.ok, true);
  assert.equal(buyer.data.message, stranger.data.message);
  assert.equal(typeof buyer.data.challenge, 'string');
  assert.equal(typeof stranger.data.challenge, 'string');
  assert.equal(buyer.data.token, undefined);
  assert.equal(buyer.data.sid, undefined);
  assert.equal(buyer.data.code, undefined);

  const email = 'buyer@example.com';
  const token = 'mailbox-restore-token-value';
  const nonce = 'nonce-attempt-limit';
  const challenge = sealPayload({
    typ: 'restore',
    email,
    nonce,
    codeMac: restoreCodeMac(email, token, nonce),
    sid: 'cs_test_restore',
    exp: Date.now() + 15 * 60 * 1000
  });

  for (let i = 0; i < RESTORE_ATTEMPT_LIMIT; i += 1) {
    const failed = await post(restoreVerify, { email, token: `wrong-token-${i}`, challenge });
    assert.equal(failed.status, 401, `failed attempt ${i + 1} is rejected`);
  }

  const afterLimit = await post(restoreVerify, { email, token, challenge });
  assert.equal(afterLimit.status, 401, 'challenge is rejected after the attempt limit');
  assert.equal(afterLimit.data.token, undefined);

  console.log('restore attempt checks passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
