const assert = require('assert');
const { restoreAppUrl, restoreLink } = require('../api/_lib/email');

function req(headers) {
  return { headers };
}

function run() {
  delete process.env.FOODTRUTH_APP_URL;

  assert.equal(
    restoreAppUrl(req({ origin: 'https://cyberbob4269.github.io', host: 'food-truth.vercel.app' })),
    'https://cyberbob4269.github.io/food-truth/',
    'GitHub Pages origin keeps the Pages app path'
  );

  assert.equal(
    restoreAppUrl(req({ origin: 'https://food-truth.vercel.app', host: 'food-truth.vercel.app' })),
    'https://food-truth.vercel.app/',
    'same-origin Vercel restore stays on the Vercel app'
  );

  assert.equal(
    restoreAppUrl(req({ origin: 'https://evil.example', host: 'food-truth.vercel.app' })),
    'https://cyberbob4269.github.io/food-truth/',
    'disallowed origins do not become restore links'
  );

  process.env.FOODTRUTH_APP_URL = 'https://unlock.example/food-truth';
  assert.equal(
    restoreAppUrl(req({ origin: 'https://food-truth.vercel.app', host: 'food-truth.vercel.app' })),
    'https://unlock.example/food-truth/',
    'FOODTRUTH_APP_URL overrides the request origin'
  );
  delete process.env.FOODTRUTH_APP_URL;

  const pagesLink = restoreLink(
    'buyer@example.com',
    'token-value',
    'challenge-value',
    req({ origin: 'https://cyberbob4269.github.io', host: 'food-truth.vercel.app' })
  );
  assert.ok(pagesLink.startsWith('https://cyberbob4269.github.io/food-truth/?'));
  assert.ok(pagesLink.includes('restore_challenge=challenge-value'));

  console.log('restore app url checks passed');
}

run();
