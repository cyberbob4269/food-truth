const crypto = require('crypto');
const { handleOptions, send, readJson, clientIp, rateLimit, signPayload } = require('./_lib/http');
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
  const decoyCode = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const challengeBase = {
    typ: 'restore',
    email,
    codeHash: crypto.createHash('sha256').update(decoyCode).digest('hex'),
    sid: '',
    exp: Date.now() + 15 * 60 * 1000
  };

  const stripe = stripeClient();
  if (stripe && process.env.FOODTRUTH_UNLOCK_HMAC_SECRET && email.includes('@')) {
    try {
      const session = await findPaidFoodTruthSessionByEmail(stripe, email);
      if (session) {
        const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
        challengeBase.codeHash = crypto.createHash('sha256').update(code).digest('hex');
        challengeBase.sid = session.id;
        await sendRestoreEmail(email, code);
      }
    } catch (_) {
      // Keep the public response identical whether lookup or email fails.
    }
  }

  let challenge = '';
  try { challenge = signPayload(challengeBase); } catch (_) { challenge = ''; }
  return send(res, 200, { ...GENERIC, challenge });
};
