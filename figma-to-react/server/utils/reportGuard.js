// Anti-spam rules for citizen reports. Everything here is enforced on the server, so it can't be
// bypassed by editing the web app:
//  1. Volume     – max 10 reports per hour, 20 per day, and 5 waiting for dispatch at once.
//                  Counted from filings (User.reporting.submissions), so withdrawing reports and
//                  refiling doesn't reset the limits.
//  2. Photo      – the exact same image (SHA-256) can't be attached to two reports.
//  3. Location   – an open report of the same category within 50 m is a likely duplicate: the
//                  citizen's own one is refused; someone else's is offered for a vote instead.
//  4. Strikes    – an admin can remove a report as fake / spam; 3 strikes in 30 days suspend
//                  reporting for 7 days.
const crypto = require('crypto');
const fs = require('fs');
const Ticket = require('../models/Ticket');
const ErrorResponse = require('./ErrorResponse');
const { distanceMeters, parsePoint } = require('./geo');

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

const LIMITS = {
  PER_HOUR: 10,
  PER_DAY: 20,
  MAX_WAITING: 5, // REPORTED and not yet picked up by dispatch
  DUPLICATE_RADIUS_M: 50,
  STRIKES_TO_SUSPEND: 3,
  STRIKE_WINDOW_MS: 30 * DAY,
  SUSPENSION_MS: 7 * DAY,
};

const formatDate = (d) =>
  new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' });

const recentStrikes = (user, now = Date.now()) =>
  (user.reporting?.spamStrikes || []).filter((d) => now - new Date(d).getTime() < LIMITS.STRIKE_WINDOW_MS);

// Throws when this citizen may not file another report right now
const assertCanReport = async (user) => {
  const now = Date.now();
  const until = user.reporting?.suspendedUntil;
  if (until && new Date(until).getTime() > now) {
    throw new ErrorResponse(
      `Reporting is suspended until ${formatDate(until)} (PKT) because several of your reports were removed as fake or spam. Contact support if you think this is a mistake.`,
      403
    );
  }

  const filed = (user.reporting?.submissions || []).map((d) => new Date(d).getTime());
  if (filed.filter((t) => now - t < HOUR).length >= LIMITS.PER_HOUR) {
    throw new ErrorResponse(`You have filed ${LIMITS.PER_HOUR} reports in the last hour. Please wait a while before filing more.`, 429);
  }
  if (filed.filter((t) => now - t < DAY).length >= LIMITS.PER_DAY) {
    throw new ErrorResponse(`You have reached the limit of ${LIMITS.PER_DAY} reports per day. Please try again tomorrow.`, 429);
  }

  const waiting = await Ticket.countDocuments({ citizen: user._id, status: 'REPORTED', assignedWorker: null });
  if (waiting >= LIMITS.MAX_WAITING) {
    throw new ErrorResponse(
      `You already have ${waiting} reports waiting for the municipal team. You can file more once some of them are picked up — or vote on existing reports instead.`,
      429
    );
  }
};

// Remembers a successful filing (only the last 24 h are kept)
const recordSubmission = async (user) => {
  const now = Date.now();
  const kept = (user.reporting?.submissions || []).filter((d) => now - new Date(d).getTime() < DAY);
  user.set('reporting.submissions', [...kept, new Date(now)]);
  await user.save({ validateBeforeSave: false });
};

const hashFile = (filePath) =>
  new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(filePath)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject);
  });

// Rejects a photo that is already attached to another report. Returns the hash to store.
const assertNewPhoto = async (file) => {
  if (!file?.path) return null;
  const hash = await hashFile(file.path);
  const existing = await Ticket.findOne({ beforePhotoHash: hash }).select('ticketId');
  if (existing) {
    throw new ErrorResponse(
      `This exact photo is already attached to report ${existing.ticketId}. Please take a new photo of the problem — or vote on that report if it's the same issue.`,
      409,
      { duplicatePhotoOf: existing.ticketId }
    );
  }
  return hash;
};

// Open report of the same category within the duplicate radius.
// Own duplicate → always refused. Someone else's → refused unless the citizen confirms it's a different problem.
const assertNotDuplicate = async ({ user, category, point, confirmDifferent }) => {
  const open = await Ticket.find({ category, status: { $ne: 'RESOLVED' } }).select('ticketId title status coordinates citizen upvotes');
  let nearest = null;
  for (const t of open) {
    const p = parsePoint(t.coordinates?.lat, t.coordinates?.lng);
    if (!p) continue;
    const d = distanceMeters(point, p);
    if (d <= LIMITS.DUPLICATE_RADIUS_M && (!nearest || d < nearest.d)) nearest = { t, d };
  }
  if (!nearest) return;

  const mine = Boolean(nearest.t.citizen && String(nearest.t.citizen) === String(user._id));
  if (!mine && confirmDifferent) return;

  const duplicateOf = {
    id: nearest.t.ticketId,
    title: nearest.t.title,
    status: nearest.t.status,
    upvotes: nearest.t.upvotes,
    distanceM: Math.round(nearest.d),
    mine,
  };
  throw new ErrorResponse(
    mine
      ? `You already reported this problem (${nearest.t.ticketId}, ${duplicateOf.distanceM} m away). Track it instead of filing it again.`
      : `A ${category.toLowerCase()} problem was already reported ${duplicateOf.distanceM} m from this spot (${nearest.t.ticketId}). Add your vote to it, or confirm this is a different problem.`,
    409,
    { duplicateOf, canOverride: !mine }
  );
};

// Records a fake / spam strike. Returns { strikes, suspendedUntil }.
const recordStrike = async (citizen) => {
  const now = Date.now();
  const strikes = [...recentStrikes(citizen, now), new Date(now)];
  const suspendedUntil = strikes.length >= LIMITS.STRIKES_TO_SUSPEND ? new Date(now + LIMITS.SUSPENSION_MS) : citizen.reporting?.suspendedUntil || null;
  citizen.set('reporting.spamStrikes', strikes);
  citizen.set('reporting.suspendedUntil', suspendedUntil);
  await citizen.save({ validateBeforeSave: false });
  return { strikes: strikes.length, suspendedUntil: suspendedUntil && suspendedUntil.getTime() > now ? suspendedUntil : null };
};

module.exports = { LIMITS, assertCanReport, recordSubmission, assertNewPhoto, assertNotDuplicate, recordStrike, formatDate };
