const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const SPECIALTIES = ['STREET LIGHT', 'SEWERAGE', 'GARBAGE', 'ROAD REPAIR', 'GENERAL MAINTENANCE'];
const DEPARTMENTS = ['Sanitation', 'Electrical', 'Plumbing', 'Road Works'];

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Please enter full name'],
      maxlength: [100, 'Name is too long (max 100 characters)'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Please enter email address'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email address'],
    },
    password: {
      type: String,
      required: [true, 'Please enter password'],
      minlength: [8, 'Password must be at least 8 characters'],
      select: false, // Never returned by default
    },
    role: {
      type: String,
      enum: ['citizen', 'worker', 'admin'],
      default: 'citizen',
    },
    cnic: { type: String, trim: true }, // e.g. '37405-1234567-1'
    phone: { type: String, trim: true },
    area: { type: String, trim: true, maxlength: [120, 'Area is too long'] }, // Residential sector
    title: { type: String, trim: true, maxlength: 80 }, // Display title, e.g. 'Lead Technician'
    avatarUrl: { type: String, default: null }, // /uploads/avatar-*.png

    // Field worker specific attributes
    workerDetails: {
      employeeId: { type: String, trim: true }, // e.g. 'MIR-8829'
      specialty: { type: String, enum: SPECIALTIES, default: 'GENERAL MAINTENANCE' },
      department: { type: String, enum: DEPARTMENTS, default: 'Sanitation' },
      roleLabel: { type: String, default: 'FIELD TECHNICIAN' }, // e.g. 'ELECTRICAL SPECIALIST'
      status: {
        type: String,
        enum: ['Available', 'In Field', 'On Task', 'Away'],
        default: 'Available',
      },
      detail: { type: String, default: 'MOBILE PATROL' },
      shift: { type: String, default: '08:00 - 16:00' },
      shiftStartedAt: { type: Date, default: null }, // set while clocked in
      // Last device position shared by the worker (only when "Share live GPS" is on)
      lastLocation: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null },
        accuracy: { type: Number, default: null },
        at: { type: Date, default: null },
      },
      maxTasks: { type: Number, default: 4 },
      approvalStatus: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'approved',
      },
    },

    // User settings & preferences
    // Every preference here changes real behaviour:
    //  shareLocation – workers: live GPS sent to dispatch; citizens: GPS auto-pin when reporting
    //  emailUpdates  – email copies of personal notifications (when SMTP is configured)
    //  loginAlerts   – email on every new sign-in
    //  sessionTimeout – minutes of inactivity before the web app signs out
    preferences: {
      privacy: {
        shareLocation: { type: Boolean, default: true },
        emailUpdates: { type: Boolean, default: true },
      },
      security: {
        loginAlerts: { type: Boolean, default: true },
        sessionTimeout: { type: String, enum: ['15', '30', '60', '120'], default: '30' },
      },
    },

    // Citizen anti-spam record (see utils/reportGuard.js).
    //  submissions    – when each report was filed (last 24 h kept); withdrawing a report doesn't reset the limits
    //  spamStrikes    – when an admin removed one of their reports as fake / spam
    //  suspendedUntil – reporting is blocked until this moment (too many strikes)
    reporting: {
      submissions: [{ type: Date }],
      spamStrikes: [{ type: Date }],
      suspendedUntil: { type: Date, default: null },
    },

    // Login tokens issued before this moment are rejected (password changed/reset → other sessions end)
    passwordChangedAt: { type: Date, default: null },
    resetPasswordToken: { type: String, select: false },
    resetPasswordExpire: { type: Date, select: false },
  },
  { timestamps: true }
);

// Hash password whenever it is set or changed
UserSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  if (!this.isNew) this.passwordChangedAt = new Date();
});

// JWT iat is in whole seconds; a token from the same second as the change is still accepted
UserSchema.methods.tokenIssuedBeforePasswordChange = function tokenIssuedBeforePasswordChange(iat) {
  return Boolean(this.passwordChangedAt && iat < Math.floor(this.passwordChangedAt.getTime() / 1000));
};

UserSchema.methods.matchPassword = function matchPassword(entered) {
  return bcrypt.compare(entered, this.password);
};

UserSchema.methods.getSignedJwtToken = function getSignedJwtToken() {
  return jwt.sign({ id: this._id, role: this.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || '30d',
  });
};

// Creates a reset token; stores only its hash. Returns the raw token.
UserSchema.methods.getResetPasswordToken = function getResetPasswordToken() {
  const raw = crypto.randomBytes(20).toString('hex');
  this.resetPasswordToken = crypto.createHash('sha256').update(raw).digest('hex');
  this.resetPasswordExpire = Date.now() + 30 * 60 * 1000; // 30 minutes
  return raw;
};

UserSchema.virtual('initials').get(function initials() {
  return (this.name || '')
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
});

// Safe public representation sent to the frontend
UserSchema.methods.toPublic = function toPublic() {
  return {
    _id: this._id,
    id: this._id,
    name: this.name,
    email: this.email,
    role: this.role,
    initials: this.initials,
    cnic: this.cnic || '',
    phone: this.phone || '',
    area: this.area || '',
    title: this.title || '',
    avatarUrl: this.avatarUrl || null,
    workerDetails: this.role === 'worker' ? this.workerDetails : undefined,
    reporting:
      this.role === 'citizen'
        ? {
            suspendedUntil: this.reporting?.suspendedUntil && this.reporting.suspendedUntil > new Date() ? this.reporting.suspendedUntil : null,
            spamStrikes: (this.reporting?.spamStrikes || []).filter((d) => Date.now() - new Date(d) < 30 * 24 * 3600 * 1000).length,
          }
        : undefined,
    preferences: this.preferences,
    createdAt: this.createdAt,
  };
};

UserSchema.statics.SPECIALTIES = SPECIALTIES;
UserSchema.statics.DEPARTMENTS = DEPARTMENTS;

module.exports = mongoose.model('User', UserSchema);
