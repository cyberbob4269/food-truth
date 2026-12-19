const assert = require('assert');
const { paymentStillValid } = require('../api/_lib/stripe-foodtruth');

function mockStripe(charge, disputes = [], extras = {}) {
  const retrieveCalls = [];
  return {
    retrieveCalls,
    paymentIntents: {
      retrieve: async (id, params) => {
        retrieveCalls.push({ id, params });
        return { latest_charge: charge };
      }
    },
    disputes: {
      list: async (params) => {
        extras.listCalls = extras.listCalls || [];
        extras.listCalls.push(params);
        if (typeof extras.listImpl === 'function') return extras.listImpl(params);
        const data = disputes.filter((dispute) => {
          if (params.charge && dispute.charge && dispute.charge !== params.charge) return false;
          if (params.payment_intent && dispute.payment_intent && dispute.payment_intent !== params.payment_intent) return false;
          return true;
        });
        return { data, has_more: false };
      },
      retrieve: async () => {
        throw new Error('dispute lookup must list disputes, not read charge.dispute');
      }
    }
  };
}

function paidCharge(extra = {}) {
  return {
    id: 'ch_test',
    status: 'succeeded',
    refunded: false,
    amount_refunded: 0,
    disputed: false,
    ...extra
  };
}

async function run() {
  const session = { payment_intent: 'pi_test' };

  const openStripe = mockStripe(paidCharge({
    disputed: true,
    dispute: { id: 'dp_ignored', status: 'won' }
  }), [{ id: 'dp_open', status: 'needs_response', charge: 'ch_test' }]);
  assert.equal(await paymentStillValid(openStripe, session), false, 'open dispute blocks unlock');
  assert.deepEqual(openStripe.retrieveCalls[0].params, { expand: ['latest_charge'] });

  assert.equal(await paymentStillValid(mockStripe(paidCharge({
    disputed: true
  }), [{ id: 'dp_lost', status: 'lost', charge: 'ch_test' }]), session), false, 'lost dispute blocks unlock');

  assert.equal(await paymentStillValid(mockStripe(paidCharge({
    disputed: true
  }), [{ id: 'dp_won', status: 'won', charge: 'ch_test' }]), session), true, 'won dispute allows unlock');

  assert.equal(await paymentStillValid(mockStripe(paidCharge({
    disputed: true
  }), [{ id: 'dp_warning', status: 'warning_closed', charge: 'ch_test' }]), session), true, 'warning-closed dispute allows unlock');

  assert.equal(await paymentStillValid(mockStripe(paidCharge({
    disputed: true
  }), []), session), false, 'disputed charge with no listed dispute stays locked');

  const listExtras = {};
  const listedStripe = mockStripe(paidCharge({ disputed: true }), [
    { id: 'dp_won', status: 'won', charge: 'ch_test', payment_intent: 'pi_test' }
  ], listExtras);
  assert.equal(await paymentStillValid(listedStripe, session), true, 'won dispute is read from disputes.list');
  assert.equal(listExtras.listCalls[0].charge, 'ch_test');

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
