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

async function sessionIsPaidFoodTruth(stripe, sessionId) {
  if (!sessionId || !/^cs_(test|live)_/.test(sessionId)) return null;
  const session = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ['line_items.data.price.product']
  });
  if (session.payment_status !== 'paid') return null;
  const items = session.line_items?.data || [];
  if (!items.some(lineMatchesFoodTruth)) return null;
  return session;
}

async function findPaidFoodTruthSessionByEmail(stripe, email) {
  const normalised = String(email || '').trim().toLowerCase();
  if (!normalised || !normalised.includes('@')) return null;

  const customers = await stripe.customers.list({ email: normalised, limit: 10 });
  for (const customer of customers.data) {
    const sessions = await stripe.checkout.sessions.list({
      customer: customer.id,
      limit: 20
    });
    for (const session of sessions.data) {
      const paid = await sessionIsPaidFoodTruth(stripe, session.id);
      if (paid) return paid;
    }
  }

  try {
    const searched = await stripe.checkout.sessions.search({
      query: `customer_details.email:'${normalised.replace(/'/g, "\\'")}' AND payment_status:'paid'`,
      limit: 10
    });
    for (const session of searched.data) {
      const paid = await sessionIsPaidFoodTruth(stripe, session.id);
      if (paid) return paid;
    }
  } catch (_) {
    // Search may be unavailable on some accounts; customer listing is the fallback.
  }
  return null;
}

module.exports = {
  stripeClient,
  sessionIsPaidFoodTruth,
  findPaidFoodTruthSessionByEmail,
  FOODTRUTH_PRODUCT_ID,
  FOODTRUTH_PRICE_ID
};
