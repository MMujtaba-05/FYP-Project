const mongoose = require('mongoose');

const STATUSES = [
  'REPORTED',
  'ASSIGNED',
  'IN PROGRESS',
  'AWAITING VERIFICATION',
  'RESOLVED',
  'HELP PENDING',
  'DELAYED',
];
const CATEGORIES = ['STREET LIGHT', 'SEWERAGE', 'GARBAGE', 'ROAD REPAIR'];

const UpdateHistorySchema = new mongoose.Schema({
  time: { type: Date, default: Date.now },
  formattedTime: { type: String }, // Optional fixed label (used by seed data)
  type: { type: String, enum: ['system', 'citizen', 'worker'], default: 'system' },
  title: { type: String, required: true },
  desc: { type: String, required: true },
});

// GPS fix captured from the worker's device (start-of-work check-in, completion proof)
const GpsFixSchema = new mongoose.Schema(
  {
    lat: Number,
    lng: Number,
    accuracy: Number, // metres reported by the device
    distanceM: Number, // distance from the incident pin
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const CompletionProofSchema = new mongoose.Schema(
  {
    gps: { type: GpsFixSchema, default: null },
    gpsStatus: { type: String, enum: ['verified', 'out_of_range', 'unavailable'], default: 'unavailable' },
    photoTakenAt: { type: Date, default: null }, // camera file timestamp
    submittedAt: { type: Date, default: Date.now }, // server receipt time
    timeStatus: { type: String, enum: ['synchronized', 'stale', 'unknown'], default: 'unknown' },
  },
  { _id: false }
);

const GearItemSchema = new mongoose.Schema({ key: String, checked: Boolean }, { _id: false });

const SeverityVoteSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    level: { type: String, enum: ['minor', 'moderate', 'urgent', 'critical'], required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const ClaimRequestSchema = new mongoose.Schema(
  {
    worker: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    workerName: { type: String, default: '' },
    note: { type: String, default: '', maxlength: 300 },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

// Worker escalations: extra help (crew / machinery / specialist ...) or a site impediment
const EscalationSchema = new mongoose.Schema({
  type: { type: String, enum: ['assistance', 'impediment'], required: true },
  category: { type: String, required: true }, // e.g. 'machinery', 'road_blocked'
  resource: { type: String, default: '', maxlength: 120 }, // e.g. 'Suction / jetting tanker'
  quantity: { type: Number, default: 1 },
  urgency: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
  expectedDelayHours: { type: Number, default: 0 },
  reason: { type: String, required: true, maxlength: [1000, 'Reason is too long (max 1000 characters)'] },
  raisedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  raisedByName: { type: String, default: '' },
  status: { type: String, enum: ['open', 'acknowledged', 'resolved'], default: 'open' },
  adminResponse: { type: String, default: '', maxlength: [1000, 'Response is too long (max 1000 characters)'] },
  createdAt: { type: Date, default: Date.now },
  respondedAt: { type: Date, default: null },
  resolvedAt: { type: Date, default: null },
});

const TicketSchema = new mongoose.Schema(
  {
    ticketId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      index: true, // e.g. 'MCM-2026-92831' or 'MIR-8842'
    },
    title: { type: String, required: [true, 'Please provide a title'], trim: true, maxlength: [200, 'Title is too long (max 200 characters)'] },
    description: { type: String, required: [true, 'Please provide issue details'], trim: true, maxlength: [2000, 'Description is too long (max 2000 characters)'] },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: { values: CATEGORIES, message: 'Invalid category: {VALUE}' },
    },
    location: { type: String, required: [true, 'Location address is required'], trim: true, maxlength: [300, 'Address is too long'] },
    coordinates: {
      // Defaults: centre of Mirpur, Azad Jammu & Kashmir
      lat: { type: String, default: '33.1486' },
      lng: { type: String, default: '73.7482' },
    },
    municipalZone: { type: String, default: 'Zone 04 - Mirpur Central' },
    reportedDate: { type: String }, // Display date, e.g. 'Oct 24, 2026'
    status: { type: String, enum: STATUSES, default: 'REPORTED', index: true },

    // Citizen who filed the complaint
    citizen: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    citizenName: { type: String, default: 'Citizen' },
    citizenInitials: { type: String, default: '' },

    // Assigned field worker
    assignedWorker: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    assignedWorkerName: { type: String, default: 'Unassigned' },
    workerInitials: { type: String, default: '' },

    // Photo proofs (absolute URL or /uploads/filename)
    beforePhoto: { type: String, default: null },
    afterPhoto: { type: String, default: null },
    // SHA-256 of the uploaded before photo — the same image can't be attached to two reports
    beforePhotoHash: { type: String, default: null },

    // Community feedback: `upvotes` = number of citizens who voted (residents affected)
    upvotes: { type: Number, default: 0 },
    upvotedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],

    // Citizen severity votes — they decide the priority (see utils/priority.js).
    // severityVotes holds one vote per user (so it can be changed); severityTally keeps the counts,
    // including anonymous historical votes imported with older tickets.
    severityVotes: [SeverityVoteSchema],
    severityTally: {
      minor: { type: Number, default: 0, min: 0 },
      moderate: { type: Number, default: 0, min: 0 },
      urgent: { type: Number, default: 0, min: 0 },
      critical: { type: Number, default: 0, min: 0 },
    },

    // Workers asking to take this job from the live map; an admin approves one of them
    claimRequests: [ClaimRequestSchema],

    // Citizen resolution rating & feedback
    rating: { type: Number, default: 0, min: 0, max: 5 },
    feedbackText: { type: String, default: '', maxlength: [1000, 'Feedback is too long (max 1000 characters)'] },

    // Field execution records
    workStartedAt: { type: Date, default: null }, // current work session start
    resolvedAt: { type: Date, default: null }, // when it was closed — resolved pins leave the live map 24 h later
    startCheckIn: { type: GpsFixSchema, default: null }, // worker GPS when the session started
    completionProof: { type: CompletionProofSchema, default: null },
    gearChecklist: [GearItemSchema],
    escalations: [EscalationSchema],

    // Audit trail, newest first
    updates: [UpdateHistorySchema],
  },
  { timestamps: true }
);

// Indexes for the queries the app runs constantly: "my reports", "my tasks" / worker load,
// newest-first lists and the incremental poll (?since=updatedAt)
TicketSchema.index({ citizen: 1, createdAt: -1 });
TicketSchema.index({ assignedWorker: 1, status: 1 });
TicketSchema.index({ createdAt: -1 });
TicketSchema.index({ updatedAt: -1 });
TicketSchema.index({ beforePhotoHash: 1 }); // duplicate-photo lookup on every new report

TicketSchema.statics.STATUSES = STATUSES;
TicketSchema.statics.CATEGORIES = CATEGORIES;

module.exports = mongoose.model('Ticket', TicketSchema);
