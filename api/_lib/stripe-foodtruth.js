const Stripe = require('stripe');

const FOODTRUTH_PRODUCT_ID = 'prod_Ut6PW2XiksNAUg';
const FOODTRUTH_PRICE_ID = 'price_1TtKCRDHa6mDnQGTRr1jbbVX';

function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  return new Stripe(key);
}

function lineMatchesFoodTruth(item) {
  const priceId = item?.price?.id || item?.price;
  const productId = item?.price?.product?.id || item?.price?.product;
  return priceId === FOODTRUTH_PRICE_ID || productId === FOODTRUTH_PRODUCT_ID;
}

const DISPUTE_ALLOWS_UNLOCK = new Set(['won', 'warning_closed']);

async function listChargeDisputes(stripe, charge, paymentIntentId) {
  const disputes = [];
  let startingAfter;
  for (;;) {
    const params = { limit: 100 };
    if (charge.id) params.charge = charge.id;
    else if (paymentIntentId) params.payment_intent = paymentIntentId;
    else return null;
    if (startingAfter) params.starting_after = startingAfter;
    const page = await stripe.disputes.list(params);
    const batch = page?.data || [];
    disputes.push(...batch);
    if (!page?.has_more || !batch.length) break;
    startingAfter = batch[batch.length - 1].id;
  }
  return disputes;
}

async function disputeBlocksUnlock(stripe, charge, paymentIntentId) {
  if (!charge.disputed) return false;
  const disputes = await listChargeDisputes(stripe, charge, paymentIntentId);
  if (!disputes || !disputes.length) return true;
  return disputes.some((dispute) => !DISPUTE_ALLOWS_UNLOCK.has(dispute?.status));
}

async function paymentStillValid(stripe, session) {
  const paymentIntentId = typeof session.payment_intent === 'string'
    ? session.payment_intent
    : session.payment_intent?.id;
  if (!paymentIntentId) return false;
  const intent = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ['latest_charge'] });
  const charge = intent.latest_charge;
  if (!charge || typeof charge === 'string') return false;
  if (charge.refunded || Number(charge.amount_refunded || 0) > 0) return false;
  if (await disputeBlocksUnlock(stripe, charge, paymentIntentId)) return false;
  if (charge.status && charge.status !== 'succeeded') return false;
  return true;
}

async function sessionIsPaidFoodTruth(stripe, sessionId) {
  if (!sessionId || !/^cs_(test|live)_/.test(sessionId)) return null;
  const session = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ['line_items.data.price.product']
  });
  if (session.payment_status !== 'paid') return null;
  const items = session.line_items?.data || [];
  if (!items.some(lineMatchesFoodTruth)) return null;
  if (!(await paymentStillValid(stripe, session))) return null;
  return session;
}

function sessionEmail(session) {
  return String(session.customer_details?.email || session.customer_email || '').trim().toLowerCase();
}

async function findPaidFoodTruthSessionByEmail(stripe, email) {
  const normalised = String(email || '').trim().toLowerCase();
  if (!normalised || !normalised.includes('@')) return null;

  const customers = await stripe.customers.list({ email: normalised, limit: 10 });
  for (const customer of customers.data) {
    const sessions = await stripe.checkout.sessions.list({ customer: customer.id, limit: 20 });
    for (const session of sessions.data) {
      const paid = await sessionIsPaidFoodTruth(stripe, session.id);
      if (paid) return paid;
    }
  }

  let searched;
  try {
    searched = await stripe.checkout.sessions.search({
      query: `customer_details.email:'${normalised.replace(/'/g, "\\'")}' AND payment_status:'paid'`,
      limit: 10
    });
  } catch (err) {
    const unavailable = new Error('stripe search unavailable');
    unavailable.code = 'STRIPE_SEARCH_UNAVAILABLE';
    throw unavailable;
  }

  for (const session of searched.data || []) {
    const paid = await sessionIsPaidFoodTruth(stripe, session.id);
    if (paid && (!sessionEmail(session) || sessionEmail(session) === normalised)) return paid;
  }
  return null;
}

module.exports = {
  stripeClient,
  paymentStillValid,
  sessionIsPaidFoodTruth,
  findPaidFoodTruthSessionByEmail,
  FOODTRUTH_PRODUCT_ID,
  FOODTRUTH_PRICE_ID
};
