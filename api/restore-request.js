const crypto = require('crypto');
const { handleOptions, send, readJson, clientIp, rateLimit, sealPayload, restoreCodeMac } = require('./_lib/http');
const { stripeClient, findPaidFoodTruthSessionByEmail } = require('./_lib/stripe-foodtruth');
const { sendRestoreEmail } = require('./_lib/email');

const GENERIC = {
  ok: true,
  message: 'If that email has a Food Truth purchase, we sent a restore link.'
};

function newRestoreToken() {
  return crypto.randomBytes(32).toString('base64url');
}

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!rateLimit(`restore:${clientIp(req)}`, 5, 15 * 60 * 1000)) {
    return send(res, 429, { error: 'Too many attempts. Try again later.' });
  }

  let body;
  try { body = await readJson(req); }
  catch (_) { return send(res, 400, { error: 'Invalid JSON' }); }

  const email = String(body.email || '').trim().toLowerCase();
  const nonce = crypto.randomBytes(16).toString('hex');
  const decoyToken = newRestoreToken();
  let token = decoyToken;
  let sid = '';
  let shouldEmail = false;

  const stripe = stripeClient();
  if (stripe && process.env.FOODTRUTH_UNLOCK_HMAC_SECRET && email.includes('@')) {
    try {
      const session = await findPaidFoodTruthSessionByEmail(stripe, email);
      if (session) {
        token = newRestoreToken();
        sid = session.id;
        shouldEmail = true;
      }
    } catch (_) {
      token = decoyToken;
      sid = '';
      shouldEmail = false;
    }
  }

  let challenge = '';
  try {
    challenge = sealPayload({
      typ: 'restore',
      email,
      nonce,
      codeMac: restoreCodeMac(email, token, nonce),
      sid,
      exp: Date.now() + 15 * 60 * 1000
    });
  } catch (_) {
    challenge = '';
    shouldEmail = false;
  }

  if (shouldEmail && challenge) {
    try {
      await sendRestoreEmail(email, token, challenge, req);
    } catch (_) {
      // Keep the public response identical if mail delivery fails.
    }
  }

  return send(res, 200, { ...GENERIC, challenge });
};
