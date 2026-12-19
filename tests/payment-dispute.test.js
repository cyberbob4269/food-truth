const assert = require('assert');
const { paymentStillValid } = require('../api/_lib/stripe-foodtruth');

function mockStripe(charge, disputes = {}) {
  return {
    paymentIntents: {
      retrieve: async () => ({ latest_charge: charge })
    },
    disputes: {
      retrieve: async (id) => {
        if (!disputes[id]) throw new Error('missing dispute');
        return disputes[id];
      }
    }
  };
}

function paidCharge(extra = {}) {
  return {
    status: 'succeeded',
    refunded: false,
    amount_refunded: 0,
    disputed: false,
    ...extra
  };
}

async function run() {
  const session = { payment_intent: 'pi_test' };

  assert.equal(await paymentStillValid(mockStripe(paidCharge({
    disputed: true,
    dispute: { id: 'dp_open', status: 'needs_response' }
  })), session), false, 'open dispute blocks unlock');

  assert.equal(await paymentStillValid(mockStripe(paidCharge({
    disputed: true,
    dispute: { id: 'dp_lost', status: 'lost' }
  })), session), false, 'lost dispute blocks unlock');

  assert.equal(await paymentStillValid(mockStripe(paidCharge({
    disputed: true,
    dispute: { id: 'dp_won', status: 'won' }
  })), session), true, 'won dispute allows unlock');

  assert.equal(await paymentStillValid(mockStripe(paidCharge({
    disputed: true,
    dispute: { id: 'dp_warning', status: 'warning_closed' }
  })), session), true, 'warning-closed dispute allows unlock');

  assert.equal(await paymentStillValid(mockStripe(paidCharge({
    disputed: true,
    dispute: 'dp_won'
  }), { dp_won: { id: 'dp_won', status: 'won' } }), session), true, 'won dispute id is retrieved');

  assert.equal(await paymentStillValid(mockStripe(paidCharge({
    refunded: true,
    amount_refunded: 399
  })), session), false, 'refund still blocks unlock');

  console.log('payment dispute checks passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
