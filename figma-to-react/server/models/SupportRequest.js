const mongoose = require('mongoose');

// Help-desk messages from the public Support / Contact pages and in-app "get help" buttons.
const SupportRequestSchema = new mongoose.Schema(
  {
    requestId: { type: String, required: true, unique: true }, // e.g. 'SUP-48213'
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // null = anonymous visitor
    role: { type: String, enum: ['citizen', 'worker', 'admin', 'guest'], default: 'guest' },
    name: { type: String, required: [true, 'Please enter your name'], trim: true, maxlength: 120 },
    email: {
      type: String,
      required: [true, 'Please enter your email'],
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email address'],
    },
    phone: { type: String, trim: true, default: '' },
    category: {
      type: String,
      enum: ['general', 'account', 'complaint', 'equipment', 'fleet', 'feedback', 'city_hall'],
      default: 'general',
    },
    // Structured fields for field-worker requests
    // equipment: { item, issueType: broken|new_required|maintenance|lost, urgency }
    // fleet:     { vehicle, need: breakdown|dispatch|fuel|transport, urgency, location }
    details: {
      item: { type: String, trim: true, default: '' },
      issueType: { type: String, trim: true, default: '' },
      urgency: { type: String, enum: ['', 'low', 'medium', 'high', 'critical'], default: '' },
      vehicle: { type: String, trim: true, default: '' },
      need: { type: String, trim: true, default: '' },
      location: { type: String, trim: true, default: '' },
    },
    subject: { type: String, required: [true, 'Please enter a subject'], trim: true, maxlength: 160 },
    message: { type: String, required: [true, 'Please enter a message'], trim: true, maxlength: 4000 },
    ticketId: { type: String, uppercase: true, trim: true, default: '' },
    status: { type: String, enum: ['open', 'resolved'], default: 'open', index: true },
    reply: { type: String, trim: true, default: '', maxlength: [4000, 'Reply is too long (max 4000 characters)'] },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SupportRequest', SupportRequestSchema);
