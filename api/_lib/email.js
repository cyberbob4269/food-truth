const nodemailer = require('nodemailer');

async function sendRestoreEmail(to, code) {
  const from = process.env.FOODTRUTH_RESTORE_FROM_EMAIL;
  const subject = 'Your Food Truth restore code';
  const text = `Your Food Truth restore code is ${code}. It expires in 15 minutes. If you did not ask for this, you can ignore this email.`;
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

module.exports = { sendRestoreEmail };
