const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const User = require('../models/User');
const Ticket = require('../models/Ticket');
const Notification = require('../models/Notification');
const SupportRequest = require('../models/SupportRequest');
const { fileUrl, UPLOAD_DIR } = require('../middleware/uploadMiddleware');
const { ticketToClient, notificationToClient } = require('../utils/serializers');
const ErrorResponse = require('../utils/ErrorResponse');
const notify = require('../utils/notify');
const { sendMail, passwordResetEmail, loginAlertEmail } = require('../utils/mailer');

const SPECIALTY_DEPARTMENT = {
  'STREET LIGHT': 'Electrical',
  SEWERAGE: 'Plumbing',
  GARBAGE: 'Sanitation',
  'ROAD REPAIR': 'Road Works',
  'GENERAL MAINTENANCE': 'Sanitation',
};

const SPECIALTY_LABEL = {
  'STREET LIGHT': 'ELECTRICAL SPECIALIST',
  SEWERAGE: 'PLUMBING SPECIALIST',
  GARBAGE: 'SANITATION CREW',
  'ROAD REPAIR': 'HEAVY WORKS',
  'GENERAL MAINTENANCE': 'GENERAL MAINTENANCE',
};

const sendToken = (user, statusCode, res) => {
  res.status(statusCode).json({ success: true, token: user.getSignedJwtToken(), user: user.toPublic() });
};

// POST /api/auth/register
exports.register = async (req, res) => {
  const { name, email, password, cnic, phone, area, role = 'citizen', specialty } = req.body;

  if (!name || !email || !password) {
    throw new ErrorResponse('Name, email and password are required', 400);
  }
  if ([name, email, password].some((v) => typeof v !== 'string')) {
    throw new ErrorResponse('Name, email and password must be text', 400);
  }
  if (cnic && !/^\d{5}-\d{7}-\d$/.test(String(cnic).trim())) {
    throw new ErrorResponse('CNIC must be in the format 00000-0000000-0', 400);
  }
  if (phone && !/^\+?[\d\s-]{10,16}$/.test(String(phone).trim())) {
    throw new ErrorResponse('Please enter a valid phone number, e.g. +92 300 1234567', 400);
  }
  if (!['citizen', 'worker'].includes(role)) {
    throw new ErrorResponse('Only citizen or worker accounts can self-register', 400);
  }
  if (await User.exists({ email: String(email).toLowerCase().trim() })) {
    throw new ErrorResponse('An account with this email already exists', 400);
  }

  const data = { name, email, password, cnic, phone, area, role };

  if (role === 'worker') {
    const spec = User.SPECIALTIES.includes(specialty) ? specialty : 'GENERAL MAINTENANCE';
    data.title = 'Field Technician';
    data.workerDetails = {
      specialty: spec,
      department: SPECIALTY_DEPARTMENT[spec],
      roleLabel: SPECIALTY_LABEL[spec],
      approvalStatus: 'pending',
    };
  }

  const user = await User.create(data);

  if (role === 'worker') {
    await notify('admin', {
      ticketId: 'WORKER-APP',
      title: 'New field worker application',
      message: `${user.name} applied as ${data.workerDetails.roleLabel}. Review in Approvals.`,
      type: 'worker_application',
    });
    return res.status(201).json({
      success: true,
      pending: true,
      message: 'Application submitted. You can log in once an administrator approves your account.',
    });
  }

  sendToken(user, 201, res);
};

// POST /api/auth/login
exports.login = async (req, res) => {
  const { email, password, role } = req.body;
  if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
    throw new ErrorResponse('Please enter email and password', 400);
  }

  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+password');
  if (!user || !(await user.matchPassword(password))) {
    throw new ErrorResponse('Invalid email or password', 401);
  }

  if (role && user.role !== String(role).toLowerCase()) {
    throw new ErrorResponse(
      `This account is registered as ${user.role.toUpperCase()}. Select the ${user.role.toUpperCase()} identity to sign in.`,
      403
    );
  }

  if (user.role === 'worker') {
    const status = user.workerDetails?.approvalStatus;
    if (status === 'pending') throw new ErrorResponse('Your worker account is awaiting admin approval', 403);
    if (status === 'rejected') {
      throw new ErrorResponse('This worker account is not active. Please contact MCM administration.', 403);
    }
  }

  sendToken(user, 200, res);

  // "Login alerts" preference: tell the owner about every new sign-in (fire-and-forget, never blocks login)
  if (user.preferences?.security?.loginAlerts !== false) {
    sendMail(
      { to: user.email, ...loginAlertEmail({ name: user.name, ip: req.ip, userAgent: req.get('user-agent'), at: new Date() }) },
      { quiet: true }
    ).catch((err) => console.error(`[Mail Error] Login alert to ${user.email} failed: ${err.message}`));
  }
};

// GET /api/auth/me
exports.getMe = async (req, res) => {
  res.json({ success: true, user: req.user.toPublic() });
};

// POST /api/auth/forgot-password
// Emails a reset link (see utils/mailer.js). The response is identical whether or not the
// account exists, so the form can't be used to discover registered emails. In development
// the link is also returned in the response so you can test without an SMTP account.
exports.forgotPassword = async (req, res) => {
  const { email } = req.body;
  if (!email || typeof email !== 'string') throw new ErrorResponse('Please enter your email address', 400);

  const genericMessage = 'If an account exists for this email, a password reset link has been sent to it.';
  const user = await User.findOne({ email: email.toLowerCase().trim() });
  if (!user) return res.json({ success: true, message: genericMessage });

  const rawToken = user.getResetPasswordToken();
  await user.save({ validateBeforeSave: false });

  // CLIENT_URL may list several origins (comma-separated); links use the first one
  const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim().replace(/\/$/, '');
  const resetUrl = `${clientUrl}/reset-password/${rawToken}`;

  try {
    await sendMail({ to: user.email, ...passwordResetEmail({ name: user.name, resetUrl, minutes: 30 }) });
  } catch (err) {
    // Keep the generic answer (no account enumeration) but make the failure visible to the operator
    console.error(`[Mail Error] Password reset email to ${user.email} failed: ${err.message}`);
  }

  res.json({
    success: true,
    message: genericMessage,
    ...(process.env.NODE_ENV === 'development' ? { resetUrl } : {}),
  });
};

// PUT /api/auth/reset-password/:token
exports.resetPassword = async (req, res) => {
  const { password } = req.body;
  if (typeof password !== 'string' || password.length < 8) {
    throw new ErrorResponse('Password must be at least 8 characters', 400);
  }

  const hashed = crypto.createHash('sha256').update(req.params.token).digest('hex');
  const user = await User.findOne({
    resetPasswordToken: hashed,
    resetPasswordExpire: { $gt: Date.now() },
  }).select('+resetPasswordToken +resetPasswordExpire');

  if (!user) throw new ErrorResponse('Reset link is invalid or has expired', 400);

  user.password = password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  await user.save();

  res.json({ success: true, message: 'Password updated. You can now log in.' });
};

// PUT /api/auth/profile
exports.updateProfile = async (req, res) => {
  const allowed = ['name', 'phone', 'email', 'area', 'cnic'];
  const user = req.user;
  const { cnic, phone, name, email } = req.body;

  // Same format rules as registration
  if (name !== undefined && !String(name).trim()) throw new ErrorResponse('Name cannot be empty', 400);
  if (cnic && !/^\d{5}-\d{7}-\d$/.test(String(cnic).trim())) {
    throw new ErrorResponse('CNIC must be in the format 00000-0000000-0', 400);
  }
  if (phone && !/^\+?[\d\s-]{10,16}$/.test(String(phone).trim())) {
    throw new ErrorResponse('Please enter a valid phone number, e.g. +92 300 1234567', 400);
  }
  if (email && String(email).toLowerCase().trim() !== user.email) {
    const taken = await User.exists({ email: String(email).toLowerCase().trim(), _id: { $ne: user._id } });
    if (taken) throw new ErrorResponse('Another account already uses this email', 400);
  }

  for (const key of allowed) {
    if (req.body[key] !== undefined) user[key] = req.body[key];
  }
  await user.save();

  res.json({ success: true, user: user.toPublic() });
};

// PUT /api/auth/password
exports.updatePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword || typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    throw new ErrorResponse('Current and new password are required', 400);
  }
  if (newPassword.length < 8) {
    throw new ErrorResponse('New password must be at least 8 characters', 400);
  }

  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.matchPassword(currentPassword))) {
    throw new ErrorResponse('Current password is incorrect', 400); // 400, not 401: the session itself is valid
  }

  user.password = newPassword;
  await user.save();
  // All other sessions are now invalid; hand this device a fresh token so it stays signed in
  res.json({ success: true, message: 'Password updated. Other devices have been signed out.', token: user.getSignedJwtToken() });
};

// PUT /api/auth/preferences
exports.updatePreferences = async (req, res) => {
  const { privacy, security } = req.body;
  const user = req.user;
  // Only real, supported preferences are accepted; switches must be true/false
  const pickBooleans = (src, keys) => {
    const out = {};
    for (const k of keys) {
      if (src?.[k] === undefined) continue;
      if (typeof src[k] !== 'boolean') throw new ErrorResponse(`${k} must be true or false`, 400);
      out[k] = src[k];
    }
    return out;
  };

  Object.assign(user.preferences.privacy, pickBooleans(privacy, ['shareLocation', 'emailUpdates']));
  Object.assign(user.preferences.security, pickBooleans(security, ['loginAlerts']));
  if (security?.sessionTimeout !== undefined) {
    const minutes = String(security.sessionTimeout);
    if (!['15', '30', '60', '120'].includes(minutes)) throw new ErrorResponse('Auto logout must be 15, 30, 60 or 120 minutes', 400);
    user.preferences.security.sessionTimeout = minutes;
  }
  user.markModified('preferences');
  // Turning live GPS off also forgets the last shared position, so dispatch no longer sees it
  if (user.role === 'worker' && privacy?.shareLocation === false) {
    user.workerDetails.lastLocation = { lat: null, lng: null, accuracy: null, at: null };
    user.markModified('workerDetails');
  }
  await user.save();

  res.json({ success: true, preferences: user.preferences });
};

// Deletes a previously uploaded avatar file (ignores external URLs / missing files)
const removeAvatarFile = (url) => {
  if (!url || !url.startsWith('/uploads/')) return;
  fs.promises.unlink(path.join(UPLOAD_DIR, path.basename(url))).catch(() => {});
};

// POST /api/auth/avatar  (multipart: avatar)
exports.uploadAvatar = async (req, res) => {
  if (!req.file) throw new ErrorResponse('Please choose an image to upload', 400);
  const user = req.user;
  removeAvatarFile(user.avatarUrl);
  user.avatarUrl = fileUrl(req.file);
  await user.save();
  res.json({ success: true, user: user.toPublic() });
};

// DELETE /api/auth/avatar
exports.removeAvatar = async (req, res) => {
  const user = req.user;
  removeAvatarFile(user.avatarUrl);
  user.avatarUrl = null;
  await user.save();
  res.json({ success: true, user: user.toPublic() });
};

// GET /api/auth/export  -> JSON download of everything linked to the account
exports.exportMyData = async (req, res) => {
  const user = req.user;
  const ticketFilter =
    user.role === 'citizen' ? { citizen: user._id } : user.role === 'worker' ? { assignedWorker: user._id } : { _id: null };
  const [tickets, notifications, support] = await Promise.all([
    Ticket.find(ticketFilter).sort({ createdAt: -1 }),
    Notification.find({ recipient: user._id }).sort({ createdAt: -1 }),
    SupportRequest.find({ user: user._id }).sort({ createdAt: -1 }),
  ]);
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="mcms-my-data-${stamp}.json"`);
  res.send(
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        profile: user.toPublic(),
        tickets: tickets.map((t) => {
          const { hasUpvoted, ...rest } = ticketToClient(t);
          return rest;
        }),
        notifications: notifications.map((n) => notificationToClient(n, user)),
        supportRequests: support.map((s) => ({
          requestId: s.requestId,
          subject: s.subject,
          message: s.message,
          status: s.status,
          reply: s.reply,
          createdAt: s.createdAt,
        })),
      },
      null,
      2
    )
  );
};

// DELETE /api/auth/me  body: { password }
// Citizens' reports stay on record but are anonymised; a worker's open tasks go back to the queue.
exports.deleteAccount = async (req, res) => {
  const { password } = req.body || {};
  if (!password || typeof password !== 'string') throw new ErrorResponse('Please confirm with your password', 400);

  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.matchPassword(password))) throw new ErrorResponse('Password is incorrect', 400);

  if (user.role === 'admin' && (await User.countDocuments({ role: 'admin' })) <= 1) {
    throw new ErrorResponse('You are the only administrator — add another administrator (Settings → System) before deleting this account', 400);
  }

  if (user.role === 'citizen') {
    await Ticket.updateMany(
      { citizen: user._id },
      { $set: { citizen: null, citizenName: 'Former resident', citizenInitials: 'FR' } }
    );
  }

  if (user.role === 'worker') {
    await Ticket.updateMany({ 'claimRequests.worker': user._id }, { $pull: { claimRequests: { worker: user._id } } });
    const open = await Ticket.find({
      assignedWorker: user._id,
      status: { $in: ['ASSIGNED', 'IN PROGRESS', 'HELP PENDING', 'DELAYED'] },
    });
    for (const t of open) {
      t.status = 'REPORTED';
      t.assignedWorker = null;
      t.assignedWorkerName = 'Unassigned';
      t.workerInitials = '';
      t.updates.unshift({
        time: new Date(),
        type: 'system',
        title: 'Returned to dispatch queue',
        desc: 'The assigned technician left the workforce. Ticket awaits re-assignment.',
      });
      await t.save();
    }
    if (open.length) {
      await notify('admin', {
        ticketId: open[0].ticketId,
        title: 'Worker account closed',
        message: `${user.name} closed their account. ${open.length} open task(s) returned to the assignment queue.`,
        type: 'update',
      });
    }
  }

  removeAvatarFile(user.avatarUrl);
  await Promise.all([
    Notification.deleteMany({ recipient: user._id }),
    Notification.updateMany({ readBy: user._id }, { $pull: { readBy: user._id } }),
    SupportRequest.updateMany({ user: user._id }, { $set: { user: null } }),
  ]);
  await user.deleteOne();

  res.json({ success: true, message: 'Your account has been deleted.' });
};

// PUT /api/auth/location  body: { lat, lng, accuracy }  (workers)
// Stored only while "Share live GPS with dispatch" is enabled; used for routing and nearest-worker dispatch.
exports.updateLocation = async (req, res) => {
  const user = req.user;
  if (user.role !== 'worker') throw new ErrorResponse('Only field workers share a live location', 403);
  if (user.preferences?.privacy?.shareLocation === false) {
    return res.json({ success: true, stored: false, message: 'Location sharing is turned off in Settings' });
  }
  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new ErrorResponse('Invalid coordinates', 400);
  }
  const accuracy = Number(req.body.accuracy);
  user.workerDetails.lastLocation = {
    lat,
    lng,
    accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
    at: new Date(),
  };
  user.markModified('workerDetails');
  await user.save();
  res.json({ success: true, stored: true, lastLocation: user.workerDetails.lastLocation });
};

// PUT /api/auth/shift  body: { clockedIn: boolean }  (workers)
// Clocked-out workers show as "Away" and are skipped by auto-assign.
exports.updateShift = async (req, res) => {
  const user = req.user;
  if (user.role !== 'worker') throw new ErrorResponse('Only field workers have shifts', 403);
  const clockedIn = Boolean(req.body.clockedIn);
  user.workerDetails.shiftStartedAt = clockedIn ? new Date() : null;
  user.workerDetails.status = clockedIn ? 'Available' : 'Away';
  user.workerDetails.detail = clockedIn ? 'ON SHIFT' : 'OFF SHIFT';
  user.markModified('workerDetails');
  await user.save();
  res.json({ success: true, user: user.toPublic() });
};
