const assert = require('assert');
const fs = require('fs');
const path = require('path');

function run() {
  const root = path.join(__dirname, '..');
  const loader = fs.readFileSync(path.join(root, 'api/_lib/paid-catalog.js'), 'utf8');
  const enc = fs.readFileSync(path.join(root, 'api/_lib/paid-catalog.enc'), 'utf8');
  assert.equal(loader.includes('Salmonella'), false, 'loader does not contain paid verdicts');
  assert.equal(enc.includes('Salmonella'), false, 'encrypted catalogue is not plaintext');
  assert.equal(enc.includes('"reason"'), false, 'encrypted catalogue does not expose reason fields');
  const packed = JSON.parse(enc);
  assert.equal(packed.alg, 'aes-256-gcm');
  assert.ok(packed.iv && packed.tag && packed.data);
  console.log('encrypted catalogue checks passed');
}

run();
