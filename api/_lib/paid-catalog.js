const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let cached = null;

function catalogKey() {
  const secret = process.env.FOODTRUTH_CATALOG_KEY || '';
  if (!secret) return null;
  return crypto.createHash('sha256').update(`foodtruth-catalog:${secret}`).digest();
}

function loadPaidCatalog() {
  if (cached) return cached;
  const key = catalogKey();
  if (!key) {
    const err = new Error('catalog is not configured');
    err.code = 'CATALOG_KEY_MISSING';
    throw err;
  }
  const packed = JSON.parse(fs.readFileSync(path.join(__dirname, 'paid-catalog.enc'), 'utf8'));
  const iv = Buffer.from(packed.iv, 'base64');
  const tag = Buffer.from(packed.tag, 'base64');
  const data = Buffer.from(packed.data, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  cached = JSON.parse(plain);
  return cached;
}

function paidCatalogOrNull() {
  try {
    return loadPaidCatalog();
  } catch (_) {
    return null;
  }
}

module.exports = {
  loadPaidCatalog,
  paidCatalogOrNull
};
