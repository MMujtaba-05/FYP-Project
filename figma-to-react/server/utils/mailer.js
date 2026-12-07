const nodemailer = require('nodemailer');

// Outgoing email over SMTP (Gmail app password, Brevo, Mailtrap, your hosting provider ...).
// Configure SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / MAIL_FROM in .env.
// Without SMTP settings, emails are printed to the server console instead (handy in development).

let transporter = null;

const isMailConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const getTransporter = () => {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT) || 587;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465, // 465 = implicit TLS; 587 upgrades with STARTTLS
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
};

/**
 * Sends an email. Resolves { sent: true } when delivered to the SMTP server,
 * { sent: false, logged: true } when SMTP is not configured (printed to the console).
 * Throws when SMTP is configured but delivery fails.
 */
// options.quiet: when SMTP isn't configured, skip silently instead of printing the email
// (used for routine emails such as notifications and login alerts)
const sendMail = async ({ to, subject, text, html }, { quiet = false } = {}) => {
  if (!isMailConfigured()) {
    if (!quiet && process.env.NODE_ENV !== 'test') {
      console.log(`[Mail] SMTP not configured — would send to ${to}\n  Subject: ${subject}\n  ${text.replace(/\n/g, '\n  ')}`);
    }
    return { sent: false, logged: true };
  }
  await getTransporter().sendMail({
    from: process.env.MAIL_FROM || `MCM Mirpur <${process.env.SMTP_USER}>`,
    to,
    subject,
    text,
    html,
  });
  return { sent: true };
};

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const passwordResetEmail = ({ name, resetUrl, minutes }) => ({
  subject: 'Reset your MCM Mirpur password',
  text:
    `Assalam-o-Alaikum ${name},\n\n` +
    `We received a request to reset the password for your MCM Mirpur complaint portal account.\n\n` +
    `Open this link to choose a new password (valid for ${minutes} minutes):\n${resetUrl}\n\n` +
    `If you did not request this, you can ignore this email — your password will not change.\n\n` +
    `Municipal Corporation Mirpur`,
  html: `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0b1f3a">
      <h2 style="color:#003178">MCM Mirpur — password reset</h2>
      <p>Assalam-o-Alaikum ${escapeHtml(name)},</p>
      <p>We received a request to reset the password for your complaint portal account.</p>
      <p style="margin:28px 0">
        <a href="${escapeHtml(resetUrl)}" style="background:#003178;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Choose a new password</a>
      </p>
      <p style="font-size:13px;color:#555">This link is valid for ${minutes} minutes. If you did not request it, ignore this email — your password will not change.</p>
      <p style="font-size:13px;color:#555">Municipal Corporation Mirpur</p>
    </div>`,
});

const portalUrl = () => (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim().replace(/\/$/, '');

const layout = (heading, bodyHtml) => `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0b1f3a">
      <h2 style="color:#003178">${escapeHtml(heading)}</h2>
      ${bodyHtml}
      <p style="font-size:12px;color:#777;margin-top:28px">Municipal Corporation Mirpur · You can change email preferences in Settings on the portal.</p>
    </div>`;

const loginAlertEmail = ({ name, ip, userAgent, at }) => {
  const when = at.toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' });
  const device = (userAgent || 'Unknown device').slice(0, 160);
  return {
    subject: 'New sign-in to your MCM Mirpur account',
    text:
      `Assalam-o-Alaikum ${name},\n\nYour account was just signed in to.\n\nTime: ${when} (PKT)\nIP address: ${ip}\nDevice: ${device}\n\n` +
      `If this was you, no action is needed. If not, reset your password immediately at ${portalUrl()}/forgot-password — ` +
      `that also signs out every other session.\n\nMunicipal Corporation Mirpur`,
    html: layout(
      'New sign-in to your account',
      `<p>Assalam-o-Alaikum ${escapeHtml(name)}, your account was just signed in to.</p>
       <p style="font-size:13px"><b>Time:</b> ${escapeHtml(when)} (PKT)<br><b>IP address:</b> ${escapeHtml(ip)}<br><b>Device:</b> ${escapeHtml(device)}</p>
       <p style="font-size:13px">Not you? <a href="${escapeHtml(portalUrl())}/forgot-password">Reset your password</a> — this also signs out every other session.</p>`
    ),
  };
};

// Email copy of an in-app notification (status changes on a citizen's report, new tasks for workers …)
const notificationEmail = ({ name, title, message, ticketId, link }) => ({
  subject: `${title}${ticketId ? ` — ${ticketId}` : ''}`,
  text: `Assalam-o-Alaikum ${name},\n\n${message}\n\nOpen the portal: ${link}\n\nMunicipal Corporation Mirpur`,
  html: layout(
    title,
    `<p>Assalam-o-Alaikum ${escapeHtml(name)},</p><p>${escapeHtml(message)}</p>
     <p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#003178;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:bold">Open MCM portal</a></p>`
  ),
});

module.exports = { sendMail, isMailConfigured, passwordResetEmail, loginAlertEmail, notificationEmail, portalUrl };
