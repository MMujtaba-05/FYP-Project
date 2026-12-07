const crypto = require('crypto');
const User = require('../models/User');
const ErrorResponse = require('../utils/ErrorResponse');
const { sendMail, isMailConfigured, portalUrl } = require('../utils/mailer');

const toClient = (u) => ({ _id: u._id, name: u.name, email: u.email, phone: u.phone || '', createdAt: u.createdAt });

// GET /api/admins — administrators on the system
exports.getAdmins = async (req, res) => {
  const admins = await User.find({ role: 'admin' }).sort({ createdAt: 1 });
  res.json({ success: true, admins: admins.map(toClient) });
};

// POST /api/admins  body: { name, email, phone? }
// Admin accounts can't self-register; an existing admin creates them. A temporary password is
// generated, emailed when SMTP is configured, and returned once so it can be handed over.
exports.createAdmin = async (req, res) => {
  const { name, email, phone } = req.body;
  if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.trim()) {
    throw new ErrorResponse('Name and email are required', 400);
  }
  if (phone && !/^\+?[\d\s-]{10,16}$/.test(String(phone).trim())) {
    throw new ErrorResponse('Please enter a valid phone number, e.g. +92 300 1234567', 400);
  }
  if (await User.exists({ email: email.toLowerCase().trim() })) {
    throw new ErrorResponse('An account with this email already exists', 400);
  }

  const temporaryPassword = `mcm-${crypto.randomBytes(5).toString('hex')}`;
  const admin = await User.create({
    name: name.trim(),
    email,
    phone: phone ? String(phone).trim() : undefined,
    password: temporaryPassword,
    role: 'admin',
    title: 'Administrator',
  });

  let emailed = false;
  if (isMailConfigured()) {
    try {
      await sendMail({
        to: admin.email,
        subject: 'Your MCM Mirpur administrator account',
        text:
          `Assalam-o-Alaikum ${admin.name},\n\n${req.user.name} created an administrator account for you on the MCM Mirpur complaint portal.\n\n` +
          `Sign in: ${portalUrl()}/login\nEmail: ${admin.email}\nTemporary password: ${temporaryPassword}\n\n` +
          `Please change this password right away in Settings → Security.\n\nMunicipal Corporation Mirpur`,
      });
      emailed = true;
    } catch (err) {
      console.error(`[Mail Error] Admin invite to ${admin.email} failed: ${err.message}`);
    }
  }

  res.status(201).json({ success: true, admin: toClient(admin), temporaryPassword, emailed });
};
