const assert = require('assert');
const { sealRestorePayload, restoreCodeMac } = require('../api/_lib/http');
const { resetRestoreStoreForTests, isRestoreChallengeBlocked } = require('../api/_lib/restore-store');

process.env.FOODTRUTH_UNLOCK_HMAC_SECRET = 'test-restore-hmac-secret';
delete process.env.FOODTRUTH_CATALOG_KEY;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;

function stub(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports
  };
}

stub('../api/_lib/stripe-foodtruth', {
  stripeClient: () => ({}),
  sessionIsPaidFoodTruth: async () => ({ id: 'cs_test_paid' })
});

const restoreVerify = require('../api/restore-verify');
const verifySession = require('../api/verify-session');

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(key, value) { this.headers[key] = value; },
    end(body) { this.body = body || ''; }
  };
}

async function post(handler, body) {
  const res = mockRes();
  await handler({
    method: 'POST',
    headers: { origin: 'https://cyberbob4269.github.io' },
    body
  }, res);
  return { status: res.statusCode, data: JSON.parse(res.body || '{}') };
}

function restoreBody() {
  const email = 'buyer@example.com';
  const token = 'mailbox-restore-token-value';
  const nonce = 'nonce-catalog-load';
  return {
    email,
    token,
    challenge: sealRestorePayload({
      typ: 'restore',
      email,
      nonce,
      codeMac: restoreCodeMac(email, token, nonce),
      sid: 'cs_test_paid',
      exp: Date.now() + 15 * 60 * 1000
    }),
    nonce
  };
}

async function run() {
  resetRestoreStoreForTests();
  const body = restoreBody();

  const missingCatalog = await post(restoreVerify, body);
  assert.equal(missingCatalog.status, 503, 'catalogue failure returns 503');
  assert.equal(missingCatalog.data.token, undefined);
  assert.equal(await isRestoreChallengeBlocked(body.nonce, Date.now() + 60000), false, 'restore link stays usable after catalogue failure');

  const paidButNoCatalog = await post(verifySession, { session_id: 'cs_test_paid' });
  assert.equal(paidButNoCatalog.status, 503, 'paid session with catalogue error returns 503');
  assert.equal(paidButNoCatalog.data.error, 'Unlock verification is not configured');
  assert.notEqual(paidButNoCatalog.status, 402);

  console.log('restore catalogue failure checks passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
