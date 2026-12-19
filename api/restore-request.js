const crypto = require('crypto');
const { handleOptions, send, readJson, clientIp, rateLimit, sealPayload, restoreCodeMac } = require('./_lib/http');
const { stripeClient, findPaidFoodTruthSessionByEmail } = require('./_lib/stripe-foodtruth');
const { sendRestoreEmail } = require('./_lib/email');

const GENERIC = {
  ok: true,
  message: 'If that email has a Food Truth purchase, we sent a restore code.'
};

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
  const decoyCode = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  let code = decoyCode;
  let sid = '';

  const stripe = stripeClient();
  if (stripe && process.env.FOODTRUTH_UNLOCK_HMAC_SECRET && email.includes('@')) {
    try {
      const session = await findPaidFoodTruthSessionByEmail(stripe, email);
      if (session) {
        code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
        sid = session.id;
        await sendRestoreEmail(email, code);
      }
    } catch (_) {
      code = decoyCode;
      sid = '';
    }
  }

  let challenge = '';
  try {
    challenge = sealPayload({
      typ: 'restore',
      email,
      nonce,
      codeMac: restoreCodeMac(email, code, nonce),
      sid,
      exp: Date.now() + 15 * 60 * 1000
    });
  } catch (_) {
    challenge = '';
  }
  return send(res, 200, { ...GENERIC, challenge });
};
