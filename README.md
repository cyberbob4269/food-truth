# Food Truth

**UK supermarket food intelligence** — quick, research-backed buy/avoid verdicts on everyday products, additives, and misleading labels.

**Live app:** [https://cyberbob4269.github.io/food-truth/](https://cyberbob4269.github.io/food-truth/)

## What it is

Food Truth helps UK shoppers see what is worth buying, what to avoid, and why — with clearer alternatives in mainstream supermarkets. The tone is direct and consumer-facing.

## Freemium

- **Free:** staple categories (dairy milk, bread, cheddar, eggs, butter).
- **Full unlock:** £3.99 one-off payment unlocks every category and product guide on your device.

Purchase via Stripe; also listed on the [Netwrx Solutions shop](https://shop.netwrxsolutions.com/).

## How it is built

The public app lives in `index.html`. Free staple categories stay in that file. Paid verdicts are stored encrypted in `api/_lib/paid-catalog.enc` and decrypted only inside the API with `FOODTRUTH_CATALOG_KEY`. Set `FOODTRUTH_API_BASE` in `index.html` to the Vercel origin when the page itself is hosted on GitHub Pages.

Restore uses a single-use email link. The link prefers the request origin when that origin is allowed, so GitHub Pages and same-origin Vercel both work. Optional `FOODTRUTH_APP_URL` overrides that origin. GitHub Pages restore still calls the configured `FOODTRUTH_API_BASE`. Restore lookups require shared storage: `KV_REST_API_URL` and `KV_REST_API_TOKEN`, or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. If that store is missing, restore lookup fails closed and does not query Stripe.

GitHub Pages currently publishes the repository root. Do not merge this branch onto the live Pages site until Pages publishes only the public frontend and no longer serves `api/` or catalogue files. Earlier commits on this branch still contain the plaintext catalogue in git history.

## Publisher

Developed by **Netwrx Solutions Limited** · brand **Skunk Foundry**.
