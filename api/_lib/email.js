const nodemailer = require('nodemailer');

function restoreAppUrl() {
  return String(process.env.FOODTRUTH_APP_URL || 'https://cyberbob4269.github.io/food-truth/').replace(/\/?$/, '/');
}

function restoreLink(email, token, challenge) {
  const url = new URL(restoreAppUrl());
  url.searchParams.set('restore_email', email);
  url.searchParams.set('restore_token', token);
  url.searchParams.set('restore_challenge', challenge);
  return url.toString();
}

async function sendRestoreEmail(to, token, challenge) {
  const from = process.env.FOODTRUTH_RESTORE_FROM_EMAIL;
  const link = restoreLink(to, token, challenge);
  const subject = 'Your Food Truth restore link';
  const text = [
    'Use this single-use link to restore Food Truth on this device:',
    link,
    '',
    `Or paste this restore token: ${token}`,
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
