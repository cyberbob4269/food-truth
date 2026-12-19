const crypto = require('crypto');
const paid = require('./_lib/paid-catalog');
const { handleOptions, send, readJson, clientIp, rateLimit, signPayload, verifySignedPayload } = require('./_lib/http');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!rateLimit(`restore-verify:${clientIp(req)}`, 10, 15 * 60 * 1000)) {
    return send(res, 429, { error: 'Too many attempts. Try again later.' });
  }

  let body;
  try { body = await readJson(req); }
  catch (_) { return send(res, 400, { error: 'Invalid JSON' }); }

  const payload = verifySignedPayload(String(body.challenge || ''));
  const email = String(body.email || '').trim().toLowerCase();
  const code = String(body.code || '').trim();
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  if (!payload || payload.typ !== 'restore' || payload.email !== email || payload.codeHash !== codeHash || !payload.sid) {
    return send(res, 401, { error: 'That code could not be verified' });
  }

  const token = signPayload({
    typ: 'unlock',
    sid: payload.sid,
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
