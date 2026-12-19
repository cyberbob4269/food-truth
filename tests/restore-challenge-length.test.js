const assert = require('assert');
const { sealRestorePayload, restoreCodeMac } = require('../api/_lib/http');

process.env.FOODTRUTH_UNLOCK_HMAC_SECRET = 'test-restore-hmac-secret';

function challengeFor(sid) {
  const email = 'buyer@example.com';
  const token = 'a'.repeat(43);
  const nonce = 'b'.repeat(32);
  return sealRestorePayload({
    typ: 'restore',
    email,
    nonce,
    codeMac: restoreCodeMac(email, token, nonce),
    sid,
    exp: 1893456000000
  });
}

function run() {
  const purchase = challengeFor('cs_test_a1b2c3d4e5f6g7h8i9j0');
  const missing = challengeFor('');
  assert.equal(purchase.length, missing.length, 'purchase and non-purchase challenges have the same encoded length');
  assert.ok(purchase.length > 0);
  console.log('restore challenge length checks passed');
}

run();
