const crypto = require('crypto');
const paid = require('./_lib/paid-catalog');
const { handleOptions, send, readJson, clientIp, rateLimit, signPayload, unsealPayload, restoreCodeMac } = require('./_lib/http');
const { stripeClient, sessionIsPaidFoodTruth } = require('./_lib/stripe-foodtruth');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!rateLimit(`restore-verify:${clientIp(req)}`, 10, 15 * 60 * 1000)) {
    return send(res, 429, { error: 'Too many attempts. Try again later.' });
  }

  let body;
  try { body = await readJson(req); }
  catch (_) { return send(res, 400, { error: 'Invalid JSON' }); }

  const payload = unsealPayload(String(body.challenge || ''));
  const email = String(body.email || '').trim().toLowerCase();
  const code = String(body.code || '').trim();
  let expected = '';
  try { expected = restoreCodeMac(email, code, payload?.nonce || ''); } catch (_) { expected = ''; }
  const macOk = payload && expected && payload.codeMac && expected.length === payload.codeMac.length
    && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(payload.codeMac));
  if (!payload || payload.typ !== 'restore' || payload.email !== email || !macOk || !payload.sid) {
    return send(res, 401, { error: 'That code could not be verified' });
  }

  const stripe = stripeClient();
  if (!stripe) return send(res, 503, { error: 'Unlock verification is not configured' });
  const session = await sessionIsPaidFoodTruth(stripe, payload.sid);
  if (!session) return send(res, 401, { error: 'That code could not be verified' });

  const token = signPayload({
    typ: 'unlock',
    sid: session.id,
    exp: Date.now() + 180 * 24 * 60 * 60 * 1000
  });
  return send(res, 200, {
    token,
    catalog: {
      categories: paid.categories,
      insights: paid.insights,
      didYouKnow: paid.didYouKnow,
      verdictBasis: paid.verdictBasis,
      shoppingGuidance: paid.shoppingGuidance
    }
  });
};
