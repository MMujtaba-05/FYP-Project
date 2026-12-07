const mongoose = require('mongoose');

const NotificationSchema = new mongoose.Schema(
  {
    targetRole: { type: String, enum: ['citizen', 'worker', 'admin'], required: true },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null, // null = role-wide notification
    },
    ticketId: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    type: {
      type: String,
      enum: [
        'update',
        'assigned',
        'task_assigned',
        'in_progress',
        'verification_required',
        'verification_pending',
        'awaiting_citizen',
        'resolved',
        'reopened',
        'new_report',
        'worker_application',
        'support_request',
        'support_reply',
        'escalation',
        'escalation_response',
        'reminder',
        'claim_request',
        'claim_rejected',
      ],
      default: 'update',
    },
    afterPhoto: { type: String, default: null },
    read: { type: Boolean, default: false }, // personal notifications (recipient set)
    // Role-wide notifications: users who have read it, so one admin reading an alert
    // doesn't mark it read for every other admin
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

NotificationSchema.index({ targetRole: 1, recipient: 1, createdAt: -1 });
NotificationSchema.index({ ticketId: 1 });

module.exports = mongoose.model('Notification', NotificationSchema);
