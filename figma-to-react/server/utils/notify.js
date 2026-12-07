const Notification = require('../models/Notification');
const User = require('../models/User');
const { sendMail, isMailConfigured, notificationEmail, portalUrl } = require('./mailer');

// Where the email's button takes each role
const linkFor = (role, ticketId) => {
  const base = portalUrl();
  const isTicket = /^(MCM|MIR)-/i.test(ticketId || '');
  if (role === 'citizen' && isTicket) return `${base}/citizen/track?id=${encodeURIComponent(ticketId)}`;
  if (role === 'worker') return `${base}/worker/tasks`;
  return `${base}/settings`;
};

// Emails a personal notification to its recipient when they opted in ("Email notifications" in
// Settings) and SMTP is configured. Never throws: email is a best-effort extra on top of in-app alerts.
const emailCopy = async (notification) => {
  try {
    if (!notification.recipient || !isMailConfigured()) return;
    const user = await User.findById(notification.recipient).select('name email preferences');
    if (!user || user.preferences?.privacy?.emailUpdates === false) return;
    await sendMail(
      {
        to: user.email,
        ...notificationEmail({
          name: user.name,
          title: notification.title,
          message: notification.message,
          ticketId: notification.ticketId,
          link: linkFor(notification.targetRole, notification.ticketId),
        }),
      },
      { quiet: true }
    );
  } catch (err) {
    console.error(`[Mail Error] Notification email failed: ${err.message}`);
  }
};

// Creates an in-app notification. `recipient` null = every user with targetRole.
// Personal notifications are also emailed (in the background) to users who opted in.
const notify = async (targetRole, { recipient = null, ticketId, title, message, type = 'update', afterPhoto = null }) => {
  const n = await Notification.create({ targetRole, recipient, ticketId, title, message, type, afterPhoto });
  emailCopy(n); // not awaited: a slow mail server must never delay the API response
  return n;
};

module.exports = notify;
