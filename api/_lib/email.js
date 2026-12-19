const nodemailer = require('nodemailer');
const { isAllowedOrigin } = require('./http');

const PAGES_APP_URL = 'https://cyberbob4269.github.io/food-truth/';

function normalizeAppUrl(value) {
  return String(value || '').trim().replace(/\/?$/, '/');
}

function httpsAppUrl(value) {
  try {
    const url = new URL(normalizeAppUrl(value));
    if (url.protocol !== 'https:') return '';
    return normalizeAppUrl(url.toString());
  } catch (_) {
    return '';
  }
}

function restoreAppUrl(req) {
  const override = httpsAppUrl(process.env.FOODTRUTH_APP_URL || '');
  if (override) return override;

  const origin = String(req?.headers?.origin || '').trim();
  if (origin && req && isAllowedOrigin(req)) {
    try {
      const url = new URL(origin);
      if (url.hostname === 'cyberbob4269.github.io') return PAGES_APP_URL;
      return `https://${url.host}/`;
    } catch (_) {}
  }

  const host = String(req?.headers?.host || '').trim();
  if (!origin && host) {
    if (host === 'cyberbob4269.github.io') return PAGES_APP_URL;
    return `https://${host}/`;
  }

  return PAGES_APP_URL;
}

function restoreLink(email, token, challenge, req) {
  const url = new URL(restoreAppUrl(req));
  url.searchParams.set('restore_email', email);
  url.searchParams.set('restore_token', token);
  url.searchParams.set('restore_challenge', challenge);
  return url.toString();
}

async function sendRestoreEmail(to, token, challenge, req) {
  const from = process.env.FOODTRUTH_RESTORE_FROM_EMAIL;
  const link = restoreLink(to, token, challenge, req);
  const subject = 'Your Food Truth restore link';
  const text = [
    'Open this single-use restore link to unlock Food Truth on this device:',
    link,
    '',
    'If the link does not open, paste the full restore link into Food Truth. A token on its own is not enough.',
    'The link expires in 15 minutes. If you did not ask for this, you can ignore this email.'
  ].join('\n');
  if (!from) throw new Error('email is not configured');

  if (process.env.RESEND_API_KEY) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ from, to: [to], subject, text })
    });
    if (!res.ok) throw new Error('email send failed');
    return;
  }

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: String(process.env.SMTP_SECURE || '') === '1',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
    await transporter.sendMail({ from, to, subject, text });
    return;
  }

  throw new Error('email is not configured');
}

module.exports = { sendRestoreEmail, restoreLink, restoreAppUrl };
