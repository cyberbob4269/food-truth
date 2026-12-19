const crypto = require('crypto');
const { loadPaidCatalog } = require('./_lib/paid-catalog');
const { handleOptions, send, readJson, signPayload, unsealPayload, restoreCodeMac } = require('./_lib/http');
const { stripeClient, sessionIsPaidFoodTruth } = require('./_lib/stripe-foodtruth');
const { isRestoreChallengeBlocked, recordRestoreFailure, consumeRestoreChallenge } = require('./_lib/restore-store');

const FAIL = { error: 'That restore link could not be verified' };

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });

  let body;
  try { body = await readJson(req); }
  catch (_) { return send(res, 400, { error: 'Invalid JSON' }); }

  const payload = unsealPayload(String(body.challenge || ''));
  const email = String(body.email || '').trim().toLowerCase();
  const token = String(body.token || body.code || '').trim();
  if (!payload || payload.typ !== 'restore' || !payload.nonce) {
    return send(res, 401, FAIL);
  }

  try {
    if (await isRestoreChallengeBlocked(payload.nonce, payload.exp)) {
      return send(res, 401, FAIL);
    }
  } catch (_) {
    return send(res, 503, { error: 'Restore verification is temporarily unavailable' });
  }

  let expected = '';
  try { expected = restoreCodeMac(email, token, payload.nonce || ''); } catch (_) { expected = ''; }
  const macOk = expected && payload.codeMac && expected.length === payload.codeMac.length
    && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(payload.codeMac));
  if (payload.email !== email || !macOk || !payload.sid) {
    try { await recordRestoreFailure(payload.nonce, payload.exp); } catch (_) {
      return send(res, 503, { error: 'Restore verification is temporarily unavailable' });
    }
    return send(res, 401, FAIL);
  }

  const stripe = stripeClient();
  if (!stripe) return send(res, 503, { error: 'Unlock verification is not configured' });
  const session = await sessionIsPaidFoodTruth(stripe, payload.sid);
  if (!session) {
    try { await recordRestoreFailure(payload.nonce, payload.exp); } catch (_) {
      return send(res, 503, { error: 'Restore verification is temporarily unavailable' });
    }
    return send(res, 401, FAIL);
  }

  try {
    const consumed = await consumeRestoreChallenge(payload.nonce, payload.exp);
    if (!consumed) return send(res, 401, FAIL);
  } catch (_) {
    return send(res, 503, { error: 'Restore verification is temporarily unavailable' });
  }

  let paid;
  try { paid = loadPaidCatalog(); }
  catch (_) { return send(res, 503, { error: 'Unlock verification is not configured' }); }

  const unlock = signPayload({
    typ: 'unlock',
    sid: session.id,
    exp: Date.now() + 180 * 24 * 60 * 60 * 1000
  });
  return send(res, 200, {
    token: unlock,
    catalog: {
      categories: paid.categories,
      insights: paid.insights,
      didYouKnow: paid.didYouKnow,
      verdictBasis: paid.verdictBasis,
      shoppingGuidance: paid.shoppingGuidance
    }
  });
};
