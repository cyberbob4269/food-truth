const { loadPaidCatalog } = require('./_lib/paid-catalog');
const { handleOptions, send, bearerToken, verifySignedPayload } = require('./_lib/http');
const { stripeClient, sessionIsPaidFoodTruth } = require('./_lib/stripe-foodtruth');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });

  const payload = verifySignedPayload(bearerToken(req));
  if (!payload || payload.typ !== 'unlock' || !payload.sid) return send(res, 401, { error: 'Unlock required' });

  const stripe = stripeClient();
  if (!stripe) return send(res, 503, { error: 'Unlock verification is not configured' });
  try {
    const session = await sessionIsPaidFoodTruth(stripe, payload.sid);
    if (!session) return send(res, 401, { error: 'Unlock required' });
  } catch (_) {
    return send(res, 503, { error: 'Unlock verification is temporarily unavailable' });
  }

  let paid;
  try { paid = loadPaidCatalog(); }
  catch (_) { return send(res, 503, { error: 'Unlock verification is not configured' }); }

  return send(res, 200, {
    categories: paid.categories,
    insights: paid.insights,
    didYouKnow: paid.didYouKnow,
    verdictBasis: paid.verdictBasis,
    shoppingGuidance: paid.shoppingGuidance
  });
};
