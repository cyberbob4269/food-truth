const { loadPaidCatalog } = require('./_lib/paid-catalog');
const { handleOptions, send, readJson, clientIp, rateLimit, signPayload } = require('./_lib/http');
const { stripeClient, sessionIsPaidFoodTruth } = require('./_lib/stripe-foodtruth');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!rateLimit(`verify:${clientIp(req)}`, 20, 15 * 60 * 1000)) {
    return send(res, 429, { error: 'Too many attempts. Try again later.' });
  }

  const stripe = stripeClient();
  if (!stripe || !process.env.FOODTRUTH_UNLOCK_HMAC_SECRET) {
    return send(res, 503, { error: 'Unlock verification is not configured' });
  }

  let body;
  try { body = await readJson(req); }
  catch (_) { return send(res, 400, { error: 'Invalid JSON' }); }

  let session;
  try {
    session = await sessionIsPaidFoodTruth(stripe, String(body.session_id || ''));
  } catch (_) {
    return send(res, 402, { error: 'Payment could not be verified' });
  }
  if (!session) return send(res, 402, { error: 'Payment could not be verified' });

  let paid;
  try { paid = loadPaidCatalog(); }
  catch (_) { return send(res, 503, { error: 'Unlock verification is not configured' }); }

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
