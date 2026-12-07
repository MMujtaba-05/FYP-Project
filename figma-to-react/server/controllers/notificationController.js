const Notification = require('../models/Notification');
const ErrorResponse = require('../utils/ErrorResponse');
const { notificationToClient } = require('../utils/serializers');

// Notifications visible to the logged-in user: role-wide ones plus those addressed to them.
const visibleTo = (user) => ({
  targetRole: user.role,
  $or: [{ recipient: null }, { recipient: user._id }],
});

// Unread for this user: personal ones with read=false, role-wide ones they haven't read yet
const unreadFor = (user) => ({
  targetRole: user.role,
  $or: [
    { recipient: user._id, read: false },
    { recipient: null, read: false, readBy: { $ne: user._id } },
  ],
});

// Marks every notification matching `extra` as read for this user
const markReadFor = async (user, extra = {}) => {
  const [personal, shared] = await Promise.all([
    Notification.updateMany({ targetRole: user.role, recipient: user._id, read: false, ...extra }, { $set: { read: true } }),
    Notification.updateMany(
      { targetRole: user.role, recipient: null, read: false, readBy: { $ne: user._id }, ...extra },
      { $addToSet: { readBy: user._id } }
    ),
  ]);
  return personal.modifiedCount + shared.modifiedCount;
};

// GET /api/notifications?limit=50
exports.getNotifications = async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const [list, unreadCount] = await Promise.all([
    Notification.find(visibleTo(req.user)).sort({ createdAt: -1 }).limit(limit),
    Notification.countDocuments(unreadFor(req.user)),
  ]);
  res.json({ success: true, unreadCount, notifications: list.map((n) => notificationToClient(n, req.user)) });
};

// PUT /api/notifications/:id/read
exports.markRead = async (req, res) => {
  const n = await Notification.findOne({ _id: req.params.id, ...visibleTo(req.user) });
  if (!n) throw new ErrorResponse('Notification not found', 404);
  if (n.recipient) n.read = true;
  else if (!n.readBy.some((id) => String(id) === String(req.user._id))) n.readBy.push(req.user._id);
  await n.save();
  res.json({ success: true, notification: notificationToClient(n, req.user) });
};

// PUT /api/notifications/ticket/:ticketId/read
exports.markTicketRead = async (req, res) => {
  const updated = await markReadFor(req.user, { ticketId: String(req.params.ticketId).toUpperCase() });
  res.json({ success: true, updated });
};

// PUT /api/notifications/read-all
exports.markAllRead = async (req, res) => {
  const updated = await markReadFor(req.user);
  res.json({ success: true, updated });
};
