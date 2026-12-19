const paid = require('./_lib/paid-catalog');
const { handleOptions, send, bearerToken, verifySignedPayload } = require('./_lib/http');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });

  const payload = verifySignedPayload(bearerToken(req));
  if (!payload || payload.typ !== 'unlock') return send(res, 401, { error: 'Unlock required' });

  return send(res, 200, {
    categories: paid.categories,
    insights: paid.insights,
    didYouKnow: paid.didYouKnow,
    verdictBasis: paid.verdictBasis,
    shoppingGuidance: paid.shoppingGuidance
  });
};
