const Ticket = require('../models/Ticket');
const User = require('../models/User');
const Notification = require('../models/Notification');
const ErrorResponse = require('../utils/ErrorResponse');
const notify = require('../utils/notify');
const { fileUrl, removeUploadedFile } = require('../middleware/uploadMiddleware');
const { ticketToClient, formatReportedDate, initialsOf } = require('../utils/serializers');
const { isInsideCity, distanceMeters, zoneForLatLng, parsePoint } = require('../utils/geo');
const { checklistFor, missingEssentials } = require('../utils/gear');
const { emptyTally, isLevel, priorityOf } = require('../utils/priority');
const { assertCanReport, recordSubmission, assertNewPhoto, assertNotDuplicate, recordStrike, formatDate, LIMITS } = require('../utils/reportGuard');

// A completion/check-in fix counts as "on site" within this radius (plus the device's own accuracy, capped)
const ON_SITE_RADIUS_M = 150;
const MAX_ACCURACY_ALLOWANCE_M = 100;
// Proof photos must be taken during the current work session (with a small clock-skew allowance)
const PHOTO_CLOCK_SKEW_MS = 5 * 60 * 1000;

const ticketPoint = (ticket) => parsePoint(ticket.coordinates?.lat, ticket.coordinates?.lng);

// Builds a GPS fix record from request fields; null when the device sent no usable position
const gpsFixFrom = (body, ticket) => {
  const p = parsePoint(body?.lat, body?.lng);
  if (!p) return null;
  const accuracy = Number(body.accuracy);
  const target = ticketPoint(ticket);
  return {
    lat: p.lat,
    lng: p.lng,
    accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
    distanceM: target ? Math.round(distanceMeters(p, target)) : null,
    at: new Date(),
  };
};

const isOnSite = (fix) =>
  fix &&
  fix.distanceM !== null &&
  fix.distanceM <= ON_SITE_RADIUS_M + Math.min(fix.accuracy || 0, MAX_ACCURACY_ALLOWANCE_M);

const formatMeters = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

// Statuses waiting for dispatch, and statuses that count toward a worker's load
const QUEUE_STATUSES = ['REPORTED', 'HELP PENDING', 'DELAYED'];
const ACTIVE_WORK_STATUSES = ['ASSIGNED', 'IN PROGRESS'];
const VERIFY_STATUSES = ['AWAITING VERIFICATION'];

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const findTicketOr404 = async (id) => {
  const ticket = await Ticket.findOne({ ticketId: String(id).trim().toUpperCase() });
  if (!ticket) throw new ErrorResponse(`Ticket ${id} not found`, 404);
  return ticket;
};

const addUpdate = (ticket, type, title, desc) => {
  ticket.updates.unshift({ time: new Date(), type, title, desc });
};

const generateTicketId = async () => {
  const year = new Date().getFullYear();
  for (let i = 0; i < 10; i += 1) {
    const id = `MCM-${year}-${Math.floor(10000 + Math.random() * 90000)}`;
    if (!(await Ticket.exists({ ticketId: id }))) return id;
  }
  throw new ErrorResponse('Could not allocate a ticket ID, please retry', 500);
};

const isOwner = (ticket, user) => ticket.citizen && String(ticket.citizen) === String(user._id);
const isAssignee = (ticket, user) => ticket.assignedWorker && String(ticket.assignedWorker) === String(user._id);

// Open task count per worker id
const workerLoads = async () => {
  const rows = await Ticket.aggregate([
    { $match: { status: { $in: ACTIVE_WORK_STATUSES }, assignedWorker: { $ne: null } } },
    { $group: { _id: '$assignedWorker', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.count]));
};

const approvedWorkerFilter = { role: 'worker', 'workerDetails.approvalStatus': 'approved' };

// Shared assignment logic used by manual assign, approved job requests and auto-assign
const applyAssignment = async (ticket, worker, actor, { approvedRequest = false } = {}) => {
  const previousWorker = ticket.assignedWorker && String(ticket.assignedWorker) !== String(worker._id) ? ticket.assignedWorker : null;
  const previousWorkerName = ticket.assignedWorkerName;
  // Once the job has an owner, every pending request is settled; the others hear it went elsewhere
  const otherRequesters = (ticket.claimRequests || []).filter((c) => String(c.worker) !== String(worker._id));
  ticket.claimRequests = [];
  ticket.status = 'ASSIGNED';
  ticket.assignedWorker = worker._id;
  ticket.assignedWorkerName = worker.name;
  ticket.workerInitials = initialsOf(worker.name);
  if (previousWorker) {
    // A new crew must confirm its own safety gear and check in afresh — nothing carries over
    ticket.gearChecklist = [];
    ticket.workStartedAt = null;
    ticket.startCheckIn = null;
  }
  addUpdate(
    ticket,
    'system',
    `Assigned to ${worker.name}`,
    approvedRequest
      ? `${worker.name} requested this job from the field map; administration approved the request.`
      : `Admin dispatched ticket to technician ${worker.name} in the field.`
  );
  await ticket.save();

  await Promise.all(
    otherRequesters.map((c) =>
      notify('worker', {
        recipient: c.worker,
        ticketId: ticket.ticketId,
        title: 'Job assigned to another worker',
        message: `${ticket.ticketId} was assigned to ${worker.name}, so your request for it is closed.`,
        type: 'claim_rejected',
      })
    )
  );

  await Promise.all([
    ticket.citizen &&
      notify('citizen', {
        recipient: ticket.citizen,
        ticketId: ticket.ticketId,
        title: 'Technician assigned',
        message: `${worker.name} has been assigned to your report ${ticket.ticketId}.`,
        type: 'assigned',
      }),
    notify('worker', {
      recipient: worker._id,
      ticketId: ticket.ticketId,
      title: approvedRequest ? 'Job request approved' : 'New task assigned',
      message: approvedRequest
        ? `Administration approved your request — ${ticket.ticketId}: ${ticket.title} is now yours. Confirm your safety gear and head to site.`
        : `You were dispatched to ${ticket.ticketId}: ${ticket.title}.`,
      type: 'task_assigned',
    }),
    previousWorker &&
      notify('worker', {
        recipient: previousWorker,
        ticketId: ticket.ticketId,
        title: 'Task reassigned',
        message: `${ticket.ticketId} was reassigned from you (${previousWorkerName}) to ${worker.name}. No further action needed.`,
        type: 'update',
      }),
  ]);
};

// POST /api/tickets  (multipart: beforePhoto file, or beforePhotoUrl string)
exports.createTicket = async (req, res) => {
  const { title, description, category, location, municipalZone, beforePhotoUrl } = req.body;
  let { lat, lng, coordinates } = req.body;

  if (coordinates && typeof coordinates === 'string') {
    try {
      ({ lat, lng } = JSON.parse(coordinates));
    } catch {
      /* ignore malformed coordinates; defaults apply */
    }
  } else if (coordinates && typeof coordinates === 'object') {
    ({ lat, lng } = coordinates);
  }

  if (!category) throw new ErrorResponse('Please choose a problem category', 400);
  if (!location) throw new ErrorResponse('Please pin the location of the issue', 400);
  if (!String(description || '').trim()) throw new ErrorResponse('Please describe the issue', 400);

  // The incident must be pinned inside Mirpur city (the municipal service area)
  const point = parsePoint(lat, lng);
  if (!point) throw new ErrorResponse('Please pin the exact location of the issue on the map', 400);
  if (!isInsideCity(point.lat, point.lng)) {
    throw new ErrorResponse('This location is outside Mirpur city. MCM can only accept complaints inside the city limits.', 400);
  }

  // Anti-spam (utils/reportGuard.js): suspension, hourly / daily limits, max reports waiting for dispatch
  const isCitizen = req.user.role === 'citizen';
  if (isCitizen) await assertCanReport(req.user);

  // In production citizens must upload a real photo file; photo links are only for admins and the test suite
  const urlAllowed = process.env.NODE_ENV !== 'production' || req.user.role === 'admin';
  const linkedPhoto = urlAllowed && beforePhotoUrl && /^https?:\/\//.test(beforePhotoUrl) ? beforePhotoUrl : null;
  const beforePhoto = fileUrl(req.file) || linkedPhoto;
  if (!beforePhoto) throw new ErrorResponse('A before photo of the issue is required', 400);

  // The reporter's own judgement of how serious it is counts as the first severity vote
  const severity = req.body.severity === undefined || req.body.severity === '' ? 'moderate' : String(req.body.severity).toLowerCase();
  if (!isLevel(severity)) throw new ErrorResponse('Severity must be minor, moderate, urgent or critical', 400);

  // The same image can't back two reports; a likely duplicate nearby is offered for a vote instead
  const beforePhotoHash = await assertNewPhoto(req.file);
  if (isCitizen) {
    const confirmDifferent = req.body.confirmDifferent === true || req.body.confirmDifferent === 'true';
    await assertNotDuplicate({ user: req.user, category, point, confirmDifferent });
  }

  const ticketId = await generateTicketId();
  const now = new Date();
  const ticket = await Ticket.create({
    severityVotes: [{ user: req.user._id, level: severity, at: now }],
    severityTally: { ...emptyTally(), [severity]: 1 },
    upvotes: 1,
    upvotedBy: [req.user._id],
    ticketId,
    title: String(title || `${category} - ${location}`).trim().slice(0, 200),
    description,
    category,
    location,
    coordinates: { lat: point.lat.toFixed(5), lng: point.lng.toFixed(5) },
    municipalZone: zoneForLatLng(point.lat, point.lng) || municipalZone,
    reportedDate: formatReportedDate(now),
    citizen: req.user._id,
    citizenName: req.user.name,
    citizenInitials: initialsOf(req.user.name),
    beforePhoto,
    beforePhotoHash,
    updates: [
      {
        time: now,
        type: 'system',
        title: 'Report Filed',
        desc: 'Complaint has been registered by citizen. Municipal Division is reviewing incident details.',
      },
    ],
  });
  if (isCitizen) await recordSubmission(req.user);

  await notify('admin', {
    ticketId,
    title: severity === 'critical' ? 'CRITICAL report filed' : 'New citizen report filed',
    message: `${ticket.category} — ${ticket.title} (${ticketId}), marked ${severity.toUpperCase()} by the reporter, needs review in Assignments.`,
    type: 'new_report',
  });

  res.status(201).json({ success: true, ticket: ticketToClient(ticket, req.user) });
};

// GET /api/tickets?status=&category=&zone=&search=&sort=&mine=true&assigned=me
exports.getTickets = async (req, res) => {
  const { status, category, zone, search, sort, mine, assigned } = req.query;
  const filter = {};

  if (status && status !== 'ALL') filter.status = { $in: String(status).split(',').map((s) => s.trim().toUpperCase()) };
  if (category && category !== 'ALL') filter.category = String(category).toUpperCase();
  if (zone) filter.municipalZone = new RegExp(escapeRegex(String(zone)), 'i');
  if (mine === 'true') filter.citizen = req.user._id;
  if (assigned === 'me') filter.assignedWorker = req.user._id;
  if (search) {
    const rx = new RegExp(escapeRegex(String(search)), 'i');
    filter.$or = [{ ticketId: rx }, { title: rx }, { description: rx }, { location: rx }, { category: rx }];
  }

  const sortBy =
    sort === 'upvotes' ? { upvotes: -1, createdAt: -1 } : sort === 'oldest' ? { createdAt: 1 } : { createdAt: -1 };

  // Incremental sync: ?since=<serverTime from the previous response> returns only tickets changed
  // after it, plus the full list of IDs so the client can drop deleted tickets.
  // The clock is taken before querying so nothing updated mid-request is missed next time.
  const serverTime = new Date().toISOString();
  const since = req.query.since ? new Date(String(req.query.since)) : null;
  if (since && !Number.isNaN(since.getTime())) {
    const [changed, ids] = await Promise.all([
      // 5 s overlap covers saves that were in flight when the previous poll ran (duplicates are harmless)
      Ticket.find({ ...filter, updatedAt: { $gt: new Date(since.getTime() - 5000) } }).sort(sortBy),
      Ticket.distinct('ticketId', filter),
    ]);
    return res.json({
      success: true,
      delta: true,
      serverTime,
      count: changed.length,
      ids,
      tickets: changed.map((t) => ticketToClient(t, req.user)),
    });
  }

  const tickets = await Ticket.find(filter).sort(sortBy);
  res.json({ success: true, serverTime, count: tickets.length, tickets: tickets.map((t) => ticketToClient(t, req.user)) });
};

// GET /api/tickets/:id
exports.getTicket = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
};

// POST /api/tickets/:id/vote  body: { level: 'minor' | 'moderate' | 'urgent' | 'critical' }  (citizens)
// Every citizen — including the reporter — has one severity vote per report and may change it.
// The votes decide the report's priority (average of all votes). Closed reports can't be voted on.
exports.voteTicket = async (req, res) => {
  const level = String(req.body.level || '').toLowerCase();
  if (!isLevel(level)) throw new ErrorResponse('Choose how serious it is: minor, moderate, urgent or critical', 400);
  const ticketId = String(req.params.id).trim().toUpperCase();
  const uid = req.user._id;
  const open = { status: { $ne: 'RESOLVED' } };

  // First vote by this citizen: one atomic update adds the vote, the count and the supporter
  let ticket = await Ticket.findOneAndUpdate(
    { ticketId, ...open, 'severityVotes.user': { $ne: uid } },
    {
      $push: { severityVotes: { user: uid, level, at: new Date() } },
      $inc: { upvotes: 1, [`severityTally.${level}`]: 1 },
      $addToSet: { upvotedBy: uid },
    },
    { new: true }
  );
  let changed = Boolean(ticket);

  if (!ticket) {
    const existing = await findTicketOr404(ticketId);
    if (existing.status === 'RESOLVED') throw new ErrorResponse('This report is already resolved', 400);
    const previous = existing.severityVotes.find((v) => String(v.user) === String(uid))?.level;
    if (previous && previous !== level) {
      // Changing an earlier vote: move it from the old level to the new one (only if it is still the old level)
      ticket = await Ticket.findOneAndUpdate(
        { ticketId, ...open, severityVotes: { $elemMatch: { user: uid, level: previous } } },
        {
          $set: { 'severityVotes.$.level': level, 'severityVotes.$.at': new Date() },
          $inc: { [`severityTally.${previous}`]: -1, [`severityTally.${level}`]: 1 },
        },
        { new: true }
      );
      changed = Boolean(ticket);
    }
    ticket = ticket || (await findTicketOr404(ticketId));
  }

  const prio = priorityOf(ticket);
  res.json({
    success: true,
    changed,
    myVote: level,
    priority: prio.label,
    upvotes: ticket.upvotes,
    ticket: ticketToClient(ticket, req.user),
  });
};

// Throws when a worker can't take one more task right now
const assertCanTakeTask = async (worker) => {
  if (worker.workerDetails?.status === 'Away') {
    throw new ErrorResponse(`${worker.name} is marked Away (off shift) and cannot take new tasks`, 400);
  }
  const current = (await workerLoads()).get(String(worker._id)) || 0;
  const max = worker.workerDetails?.maxTasks ?? 4;
  if (current >= max) throw new ErrorResponse(`${worker.name} is at full capacity (${current}/${max} tasks)`, 400);
};

// PUT /api/tickets/:id/assign  body: { workerId } or { workerName }  (admin)
// Workers don't assign themselves: they request a job (POST /:id/claim) and an admin approves it.
exports.assignTicket = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  const { workerId, workerName } = req.body;

  let worker = null;
  if (workerId) worker = await User.findOne({ _id: workerId, ...approvedWorkerFilter });
  else if (workerName) worker = await User.findOne({ name: workerName, ...approvedWorkerFilter });
  if (!worker) throw new ErrorResponse('Worker not found or not approved', 404);
  if (['RESOLVED', ...VERIFY_STATUSES].includes(ticket.status)) {
    throw new ErrorResponse(`Cannot assign a ticket that is ${ticket.status}`, 400);
  }

  if (isAssignee(ticket, worker) && ACTIVE_WORK_STATUSES.includes(ticket.status)) {
    return res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
  }

  await assertCanTakeTask(worker);
  await applyAssignment(ticket, worker, req.user);
  res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
};

// A job a worker may request from the live map: waiting for dispatch, nobody holding it
const isOpenForRequests = (ticket) => QUEUE_STATUSES.includes(ticket.status) && !ticket.assignedWorker;

// POST /api/tickets/:id/claim  body: { note? }  (worker)
// The worker asks to take this job; it is assigned only once an admin approves the request.
exports.requestClaim = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  if (!isOpenForRequests(ticket)) {
    throw new ErrorResponse(
      ticket.assignedWorker ? `This job is already assigned to ${ticket.assignedWorkerName}` : `This job is ${ticket.status} and can't be requested`,
      400
    );
  }
  if (ticket.claimRequests.some((c) => String(c.worker) === String(req.user._id))) {
    return res.json({ success: true, alreadyRequested: true, ticket: ticketToClient(ticket, req.user) });
  }
  await assertCanTakeTask(req.user);

  const note = String(req.body.note || '').trim().slice(0, 300);
  // Atomic push guarded against duplicates and against the job being assigned meanwhile
  const updated = await Ticket.findOneAndUpdate(
    { _id: ticket._id, assignedWorker: null, status: { $in: QUEUE_STATUSES }, 'claimRequests.worker': { $ne: req.user._id } },
    {
      $push: {
        claimRequests: { worker: req.user._id, workerName: req.user.name, note, at: new Date() },
        updates: {
          $each: [{ time: new Date(), type: 'worker', title: 'Job requested', desc: `${req.user.name} asked to take this job from the field map. Awaiting admin approval.` }],
          $position: 0,
        },
      },
    },
    { new: true }
  );
  if (!updated) throw new ErrorResponse('This job was just assigned or requested — refresh the map', 409);

  await notify('admin', {
    ticketId: ticket.ticketId,
    title: 'Worker requested a job',
    message: `${req.user.name} (${req.user.workerDetails?.specialty || 'field crew'}) asked to take ${ticket.ticketId}: ${ticket.title}.${note ? ` Note: "${note}"` : ''} Approve or decline in Assignments.`,
    type: 'claim_request',
  });
  res.status(201).json({ success: true, ticket: ticketToClient(updated, req.user) });
};

// DELETE /api/tickets/:id/claim  (worker) — withdraw a pending request
exports.withdrawClaim = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  const updated = await Ticket.findOneAndUpdate(
    { _id: ticket._id },
    { $pull: { claimRequests: { worker: req.user._id } } },
    { new: true }
  );
  res.json({ success: true, ticket: ticketToClient(updated, req.user) });
};

// PUT /api/tickets/:id/claim/:workerId/approve  (admin) — assigns the job to the requesting worker
exports.approveClaim = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  const request = ticket.claimRequests.find((c) => String(c.worker) === String(req.params.workerId));
  if (!request) throw new ErrorResponse('That worker has no pending request for this job', 404);
  if (!isOpenForRequests(ticket)) throw new ErrorResponse(`This job is already ${ticket.status}${ticket.assignedWorker ? ` with ${ticket.assignedWorkerName}` : ''}`, 400);
  const worker = await User.findOne({ _id: request.worker, ...approvedWorkerFilter });
  if (!worker) throw new ErrorResponse('That worker is no longer on the active roster', 400);
  await assertCanTakeTask(worker);

  await applyAssignment(ticket, worker, req.user, { approvedRequest: true });
  res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
};

// PUT /api/tickets/:id/claim/:workerId/reject  body: { reason? }  (admin)
exports.rejectClaim = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  const request = ticket.claimRequests.find((c) => String(c.worker) === String(req.params.workerId));
  if (!request) throw new ErrorResponse('That worker has no pending request for this job', 404);
  const reason = String(req.body.reason || '').trim().slice(0, 300);

  ticket.claimRequests = ticket.claimRequests.filter((c) => String(c.worker) !== String(req.params.workerId));
  addUpdate(ticket, 'system', 'Job request declined', `Administration declined ${request.workerName}'s request.${reason ? ` Reason: ${reason}` : ''}`);
  await ticket.save();
  await notify('worker', {
    recipient: request.worker,
    ticketId: ticket.ticketId,
    title: 'Job request declined',
    message: `Your request to take ${ticket.ticketId} was declined by administration.${reason ? ` Reason: ${reason}` : ''}`,
    type: 'claim_rejected',
  });
  res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
};

// POST /api/tickets/auto-assign
// Highest citizen-voted priority first; prefers specialty match, then nearest recent GPS, then lightest load.
// Only unassigned tickets are dispatched: HELP PENDING / DELAYED jobs keep their worker while the
// escalation is open, and moving them is a deliberate admin decision (manual assign).
exports.autoAssignTickets = async (req, res) => {
  // Citizen-voted priority first (critical → minor), then most votes, then oldest.
  // Jobs a worker has requested wait for the admin's approve/decline decision instead.
  const queue = (
    await Ticket.find({ status: { $in: QUEUE_STATUSES }, assignedWorker: null, 'claimRequests.0': { $exists: false } })
  ).sort((a, b) => priorityOf(b).score - priorityOf(a).score || b.upvotes - a.upvotes || a.createdAt - b.createdAt);
  const workers = await User.find({ ...approvedWorkerFilter, 'workerDetails.status': { $ne: 'Away' } });
  const loads = await workerLoads();

  const pool = workers.map((w) => {
    const loc = w.workerDetails?.lastLocation;
    return {
      doc: w,
      tasks: loads.get(String(w._id)) || 0,
      max: w.workerDetails?.maxTasks ?? 4,
      specialty: w.workerDetails?.specialty,
      // Only recent fixes (last 12h) are trusted for proximity
      position: loc && Number.isFinite(loc.lat) && Date.now() - new Date(loc.at) < 12 * 3600 * 1000 ? loc : null,
    };
  });

  // Specialty match first, then the closest worker with a recent GPS fix, then the lightest load
  const rank = (ticket) => {
    const target = ticketPoint(ticket);
    const dist = (p) => (target && p.position ? distanceMeters(target, p.position) : Infinity);
    return (a, b) =>
      Number(b.specialty === ticket.category) - Number(a.specialty === ticket.category) ||
      dist(a) - dist(b) ||
      a.tasks - b.tasks;
  };

  const assigned = [];
  for (const ticket of queue) {
    const free = pool.filter((p) => p.tasks < p.max).sort(rank(ticket));
    const best = free[0];
    if (!best) break;
    await applyAssignment(ticket, best.doc, req.user);
    best.tasks += 1;
    assigned.push(ticketToClient(ticket, req.user));
  }

  res.json({
    success: true,
    assignedCount: assigned.length,
    remaining: queue.length - assigned.length,
    tickets: assigned,
  });
};

// PUT /api/tickets/:id/start
exports.startTicket = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);

  if (req.user.role === 'worker' && !isAssignee(ticket, req.user)) {
    throw new ErrorResponse('You are not assigned to this ticket', 403);
  }
  if (ticket.status === 'IN PROGRESS') {
    return res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
  }
  if (!['ASSIGNED', 'DELAYED', 'HELP PENDING'].includes(ticket.status) || !ticket.assignedWorker) {
    throw new ErrorResponse(`Cannot start work on a ticket that is ${ticket.status}`, 400);
  }

  // Safety first: essential PPE / tools for this category must be confirmed before work starts
  if (req.user.role === 'worker') {
    const missing = missingEssentials(ticket.category, ticket.gearChecklist);
    if (missing.length) {
      throw new ErrorResponse(`Confirm the essential safety gear before starting: ${missing.map((g) => g.label).join(', ')}`, 400);
    }
  }

  const resuming = ['DELAYED', 'HELP PENDING'].includes(ticket.status);
  const fix = gpsFixFrom(req.body, ticket);
  ticket.status = 'IN PROGRESS';
  ticket.workStartedAt = new Date();
  ticket.startCheckIn = fix;

  // Resuming after an escalation closes it
  (ticket.escalations || []).forEach((e) => {
    if (e.status !== 'resolved') {
      e.status = 'resolved';
      e.resolvedAt = new Date();
    }
  });

  const where = fix
    ? isOnSite(fix)
      ? `GPS check-in confirmed on site (${formatMeters(fix.distanceM)} from the incident pin).`
      : `GPS check-in ${formatMeters(fix.distanceM)} from the incident pin — crew en route.`
    : 'GPS check-in unavailable on the device.';
  addUpdate(
    ticket,
    'worker',
    resuming ? 'Work Session Resumed' : 'Work Session Started',
    `${ticket.assignedWorkerName} ${resuming ? 'resumed' : 'started'} the repair. ${where}`
  );
  await ticket.save();

  if (ticket.citizen) {
    await notify('citizen', {
      recipient: ticket.citizen,
      ticketId: ticket.ticketId,
      title: 'Work in progress',
      message: `${ticket.assignedWorkerName} has started work on report ${ticket.ticketId}.`,
      type: 'in_progress',
    });
  }

  res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
};

// PUT /api/tickets/:id/complete  (multipart: afterPhoto file, or afterPhotoUrl string)
exports.completeTicket = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);

  if (req.user.role === 'worker' && !isAssignee(ticket, req.user)) {
    throw new ErrorResponse('You are not assigned to this ticket', 403);
  }
  if (ticket.status !== 'IN PROGRESS') {
    throw new ErrorResponse(
      ticket.status === 'ASSIGNED'
        ? 'Start the work session before submitting completion proof'
        : `Cannot complete a ticket that is ${ticket.status}`,
      400
    );
  }

  const { afterPhotoUrl } = req.body || {};
  const afterPhoto = fileUrl(req.file) || (afterPhotoUrl && /^https?:\/\//.test(afterPhotoUrl) ? afterPhotoUrl : null);
  if (!afterPhoto) throw new ErrorResponse('An after-work photo is required', 400);

  const workerName = ticket.assignedWorkerName || 'Field crew';

  // GPS verification: where was the device when the proof was submitted?
  const fix = gpsFixFrom(req.body, ticket);
  const gpsStatus = !fix ? 'unavailable' : isOnSite(fix) ? 'verified' : 'out_of_range';

  // Timestamp synchronization: the camera file time must fall inside the current work session
  const now = new Date();
  const taken = req.body.photoTakenAt ? new Date(Number(req.body.photoTakenAt) || req.body.photoTakenAt) : null;
  const validTaken = taken && !Number.isNaN(taken.getTime()) ? taken : null;
  const sessionStart = ticket.workStartedAt || ticket.updatedAt;
  let timeStatus = 'unknown';
  if (validTaken) {
    const inSession =
      validTaken.getTime() >= new Date(sessionStart).getTime() - PHOTO_CLOCK_SKEW_MS &&
      validTaken.getTime() <= now.getTime() + PHOTO_CLOCK_SKEW_MS;
    timeStatus = inSession ? 'synchronized' : 'stale';
  }

  ticket.status = 'AWAITING VERIFICATION';
  ticket.afterPhoto = afterPhoto;
  ticket.completionProof = { gps: fix, gpsStatus, photoTakenAt: validTaken, submittedAt: now, timeStatus };

  const gpsText =
    gpsStatus === 'verified'
      ? `GPS verified on site (${formatMeters(fix.distanceM)} from pin)`
      : gpsStatus === 'out_of_range'
        ? `GPS ${formatMeters(fix.distanceM)} away from the pin — flagged for review`
        : 'GPS unavailable — flagged for review';
  const timeText =
    timeStatus === 'synchronized' ? 'photo time synchronized' : timeStatus === 'stale' ? 'photo taken outside the work session' : 'photo time unknown';
  addUpdate(
    ticket,
    'worker',
    'After-Work Photo Uploaded',
    `${workerName} submitted verification photos (${gpsText}; ${timeText}). Please review and confirm the repair.`
  );
  await ticket.save();

  await Promise.all([
    ticket.citizen &&
      notify('citizen', {
        recipient: ticket.citizen,
        ticketId: ticket.ticketId,
        title: 'Review required — after-work photo uploaded',
        message: `${workerName} finished work on ${ticket.ticketId}. Review the after photo and confirm the repair.`,
        type: 'verification_required',
        afterPhoto,
      }),
    notify('admin', {
      ticketId: ticket.ticketId,
      title: gpsStatus === 'verified' && timeStatus !== 'stale' ? 'Awaiting citizen verification' : 'Completion proof flagged',
      message: `${workerName} submitted completion proof for ${ticket.ticketId} (${gpsText}; ${timeText}). Citizen sign-off pending.`,
      type: 'verification_pending',
      afterPhoto,
    }),
    ticket.assignedWorker &&
      notify('worker', {
        recipient: ticket.assignedWorker,
        ticketId: ticket.ticketId,
        title: 'Submitted for citizen approval',
        message: `After-work photo sent for ${ticket.ticketId}. Waiting for ${ticket.citizenName || 'citizen'} to verify.`,
        type: 'awaiting_citizen',
        afterPhoto,
      }),
  ]);

  res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
};

const assertCanVerify = (ticket, user) => {
  if (user.role !== 'admin' && !isOwner(ticket, user)) {
    throw new ErrorResponse('Only the citizen who filed this report can verify it', 403);
  }
  if (!VERIFY_STATUSES.includes(ticket.status)) {
    throw new ErrorResponse('This ticket is not awaiting verification', 400);
  }
};

// PUT /api/tickets/:id/resolve  body: { rating, feedbackText }
exports.resolveTicket = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  assertCanVerify(ticket, req.user);

  // The filing citizen must rate the work. An admin closing it on their behalf (citizen unresponsive
  // or account deleted) records no rating, so satisfaction stats only reflect real citizen ratings.
  const byAdmin = req.user.role === 'admin' && !isOwner(ticket, req.user);
  const feedback = String(req.body.feedbackText ?? req.body.feedback ?? '').trim().slice(0, 1000);
  const rating = byAdmin ? 0 : Number(req.body.rating);
  if (!byAdmin && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
    throw new ErrorResponse('Rating must be a whole number from 1 to 5', 400);
  }

  ticket.status = 'RESOLVED';
  ticket.resolvedAt = new Date();
  ticket.rating = rating;
  if (byAdmin) {
    addUpdate(ticket, 'system', 'Closed by Administration', feedback || 'Closed on the citizen’s behalf after reviewing the completion proof.');
  } else {
    ticket.feedbackText = feedback;
    addUpdate(ticket, 'citizen', 'Citizen Confirmed Resolution', `Rating: ${rating}/5 Stars. Feedback: "${feedback || 'None provided'}"`);
  }
  await ticket.save();

  await Promise.all([
    // Clear the filing citizen's "please verify" alerts (also when an admin closes it on their behalf)
    ticket.citizen &&
      Notification.updateMany(
        { targetRole: 'citizen', recipient: ticket.citizen, ticketId: ticket.ticketId },
        { $set: { read: true } }
      ),
    ticket.assignedWorker &&
      notify('worker', {
        recipient: ticket.assignedWorker,
        ticketId: ticket.ticketId,
        title: byAdmin ? 'Ticket closed by administration' : 'Citizen confirmed resolution',
        message: byAdmin
          ? `${ticket.ticketId} was closed by administration after reviewing your completion proof.`
          : `${ticket.citizenName || 'Citizen'} closed ${ticket.ticketId} with ${rating}/5 stars.`,
        type: 'resolved',
      }),
    // The citizen hears that their report was closed for them
    byAdmin &&
      ticket.citizen &&
      notify('citizen', {
        recipient: ticket.citizen,
        ticketId: ticket.ticketId,
        title: 'Report closed by the municipality',
        message: `${ticket.ticketId} was closed after the repair proof was reviewed. If the problem is still there, file a new report or contact support.`,
        type: 'resolved',
      }),
    notify('admin', {
      ticketId: ticket.ticketId,
      title: byAdmin ? 'Ticket closed by administration' : 'Ticket resolved by citizen',
      message: byAdmin ? `${ticket.ticketId} closed by ${req.user.name} on the citizen’s behalf.` : `${ticket.ticketId} marked RESOLVED with ${rating}/5 stars.`,
      type: 'resolved',
    }),
  ]);

  res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
};

// PUT /api/tickets/:id/reopen  body: { reason }
exports.reopenTicket = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  assertCanVerify(ticket, req.user);

  const reason = String(req.body.reason || '').trim().slice(0, 500);
  // If the technician has since left the workforce, the rework goes back to the dispatch queue
  const workerStillActive =
    ticket.assignedWorker && (await User.exists({ _id: ticket.assignedWorker, ...approvedWorkerFilter }));
  ticket.afterPhoto = null;
  ticket.completionProof = null;
  if (workerStillActive) {
    ticket.status = 'IN PROGRESS';
    ticket.workStartedAt = new Date();
  } else {
    ticket.status = 'REPORTED';
    ticket.assignedWorker = null;
    ticket.assignedWorkerName = 'Unassigned';
    ticket.workerInitials = '';
    ticket.workStartedAt = null;
    ticket.startCheckIn = null;
    ticket.gearChecklist = [];
  }
  addUpdate(
    ticket,
    'citizen',
    'Citizen Marked Unresolved',
    reason || 'Citizen reported that the issue is still active. Team re-dispatched.'
  );
  if (!workerStillActive) {
    addUpdate(ticket, 'system', 'Returned to dispatch queue', 'The original technician is no longer active. Ticket awaits re-assignment.');
  }
  await ticket.save();

  await Promise.all([
    ticket.assignedWorker &&
      notify('worker', {
        recipient: ticket.assignedWorker,
        ticketId: ticket.ticketId,
        title: 'Citizen rejected verification',
        message: `${ticket.citizenName || 'Citizen'} reported ${ticket.ticketId} is not fixed. Return to site.`,
        type: 'reopened',
      }),
    notify('admin', {
      ticketId: ticket.ticketId,
      title: 'Verification rejected — rework required',
      message: `${ticket.ticketId} reopened by citizen. Re-dispatch or escalate.`,
      type: 'reopened',
    }),
  ]);

  res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
};

// DELETE /api/tickets/:id  (admin, or the citizen who filed it)
exports.deleteTicket = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  if (req.user.role !== 'admin' && !isOwner(ticket, req.user)) {
    throw new ErrorResponse('You can only delete your own reports', 403);
  }
  // Citizens may withdraw a report only before dispatch picks it up; after that it is part of the audit record
  if (req.user.role !== 'admin' && (ticket.status !== 'REPORTED' || ticket.assignedWorker)) {
    throw new ErrorResponse(`Report ${ticket.ticketId} is already ${ticket.status} and can no longer be withdrawn`, 400);
  }

  // Earlier (rejected) proof photos are only referenced from this ticket's notifications
  const notifPhotos = await Notification.distinct('afterPhoto', { ticketId: ticket.ticketId });
  await Promise.all([ticket.deleteOne(), Notification.deleteMany({ ticketId: ticket.ticketId })]);
  new Set([ticket.beforePhoto, ticket.afterPhoto, ...notifPhotos]).forEach(removeUploadedFile);

  // Admin flagged it as fake / spam: the reporting citizen gets a strike (3 in 30 days = 7-day reporting suspension)
  let strike = null;
  const spam = req.user.role === 'admin' && (req.body.spam === true || req.body.spam === 'true');
  if (spam && ticket.citizen) {
    const reporter = await User.findOne({ _id: ticket.citizen, role: 'citizen' });
    if (reporter) strike = await recordStrike(reporter);
  }

  // When administration removes a report, the people involved hear about it instead of it silently vanishing
  if (req.user.role === 'admin') {
    const workerActive = ticket.assignedWorker && !['RESOLVED', ...VERIFY_STATUSES].includes(ticket.status);
    const citizenMessage = strike
      ? `Your report ${ticket.ticketId} was removed as fake or spam. This is warning ${strike.strikes} of ${LIMITS.STRIKES_TO_SUSPEND}.` +
        (strike.suspendedUntil
          ? ` Reporting is suspended until ${formatDate(strike.suspendedUntil)} (PKT).`
          : ` After ${LIMITS.STRIKES_TO_SUSPEND} warnings in 30 days, reporting is suspended for 7 days.`) +
        ' Contact support if you think this is a mistake.'
      : `Your report ${ticket.ticketId} was removed by the municipality (e.g. duplicate or outside MCM's scope). Contact support if you think this is a mistake.`;
    await Promise.all([
      ticket.citizen &&
        !isOwner(ticket, req.user) &&
        notify('citizen', {
          recipient: ticket.citizen,
          ticketId: ticket.ticketId,
          title: strike ? 'Report removed as fake / spam' : 'Report removed',
          message: citizenMessage,
          type: 'update',
        }),
      workerActive &&
        notify('worker', {
          recipient: ticket.assignedWorker,
          ticketId: ticket.ticketId,
          title: 'Task cancelled',
          message: `${ticket.ticketId} was removed by administration. No further work is needed.`,
          type: 'update',
        }),
    ]);
  }
  res.json({
    success: true,
    message: strike
      ? `Ticket ${ticket.ticketId} removed as spam — reporter warning ${strike.strikes}/${LIMITS.STRIKES_TO_SUSPEND}${strike.suspendedUntil ? ', reporting suspended for 7 days' : ''}`
      : `Ticket ${ticket.ticketId} deleted`,
    strike,
  });
};

exports.QUEUE_STATUSES = QUEUE_STATUSES;
exports.workerLoads = workerLoads;

// Allowed escalation categories. Help requests must name a concrete resource and justify it.
const HELP_CATEGORIES = {
  crew: 'Additional crew',
  machinery: 'Machinery / vehicle',
  specialist: 'Specialist technician',
  safety: 'Traffic police / site security',
  medical: 'Medical emergency',
};
const IMPEDIMENT_CATEGORIES = {
  road_blocked: 'Road blocked / heavy traffic',
  utility_clash: 'Utility clash (gas, power, telecom)',
  weather: 'Unsafe weather',
  access_denied: 'Access denied by property owner',
  material_shortage: 'Material / spare parts shortage',
  safety_hazard: 'Safety hazard on site',
  other: 'Other',
};
const URGENCIES = ['low', 'medium', 'high', 'critical'];
const MIN_REASON_LENGTH = 15;

// POST /api/tickets/:id/escalate
// assistance: { type, category, resource, quantity, urgency, reason } -> HELP PENDING
// impediment: { type, category, expectedDelayHours, reason }          -> DELAYED
// The worker stays assigned and resumes later with /start, which closes the escalation.
exports.escalateTicket = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  if (req.user.role === 'worker' && !isAssignee(ticket, req.user)) {
    throw new ErrorResponse('You are not assigned to this ticket', 403);
  }
  if (ticket.status !== 'IN PROGRESS') {
    throw new ErrorResponse(
      ticket.status === 'ASSIGNED'
        ? 'Start the work session on site before escalating — help and impediments are raised from the field'
        : `Cannot escalate a ticket that is ${ticket.status}`,
      400
    );
  }

  const type = req.body.type === 'impediment' ? 'impediment' : 'assistance';
  const category = String(req.body.category || '').trim();
  const reason = String(req.body.reason ?? req.body.note ?? '').trim();
  const urgency = URGENCIES.includes(req.body.urgency) ? req.body.urgency : 'medium';
  const who = ticket.assignedWorkerName || req.user.name;

  if (reason.length < MIN_REASON_LENGTH) {
    throw new ErrorResponse(`Please explain the reason in at least ${MIN_REASON_LENGTH} characters so dispatch can act on it`, 400);
  }

  let escalation;
  if (type === 'assistance') {
    if (!HELP_CATEGORIES[category]) throw new ErrorResponse('Choose what kind of help is needed', 400);
    const resource = String(req.body.resource || '').trim();
    if (!resource) throw new ErrorResponse('Specify the crew, machine or specialist you need', 400);
    const quantity = Math.round(Number(req.body.quantity) || 1);
    if (quantity < 1 || quantity > 10) throw new ErrorResponse('Quantity must be between 1 and 10', 400);
    // A medical emergency is always critical, whatever the worker picked
    escalation = { type, category, resource, quantity, urgency: category === 'medical' ? 'critical' : urgency, reason };
    ticket.status = 'HELP PENDING';
    addUpdate(
      ticket,
      'worker',
      `Help requested: ${HELP_CATEGORIES[category]}`,
      `${who} requested ${quantity} × ${resource} (${escalation.urgency} urgency). Reason: ${reason}`
    );
  } else {
    if (!IMPEDIMENT_CATEGORIES[category]) throw new ErrorResponse('Choose what is blocking the work', 400);
    const hours = Math.round(Number(req.body.expectedDelayHours) || 0);
    if (hours < 1 || hours > 168) throw new ErrorResponse('Expected delay must be between 1 and 168 hours', 400);
    escalation = { type, category, resource: IMPEDIMENT_CATEGORIES[category], expectedDelayHours: hours, urgency, reason };
    ticket.status = 'DELAYED';
    addUpdate(
      ticket,
      'worker',
      `Impediment: ${IMPEDIMENT_CATEGORIES[category]}`,
      `${who} paused work — expected delay ~${hours}h. Details: ${reason}`
    );
  }

  ticket.escalations.push({ ...escalation, raisedBy: req.user._id, raisedByName: who });
  ticket.workStartedAt = null;
  await ticket.save();

  const summary =
    type === 'assistance'
      ? `${escalation.quantity} × ${escalation.resource} (${escalation.urgency})`
      : `${escalation.resource}, ~${escalation.expectedDelayHours}h delay`;
  await Promise.all([
    notify('admin', {
      ticketId: ticket.ticketId,
      title: type === 'assistance' ? `Help requested — ${HELP_CATEGORIES[category]}` : 'Field impediment reported',
      message: `${who} on ${ticket.ticketId}: ${summary}. "${reason}"`,
      type: 'escalation',
    }),
    type === 'impediment' &&
      ticket.citizen &&
      notify('citizen', {
        recipient: ticket.citizen,
        ticketId: ticket.ticketId,
        title: 'Repair delayed',
        message: `Work on ${ticket.ticketId} is paused (${escalation.resource.toLowerCase()}), expected ~${escalation.expectedDelayHours}h. The municipal team has been informed.`,
        type: 'update',
      }),
  ]);

  res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
};

// PUT /api/tickets/:id/escalations/:escalationId  body: { response }  (admin)
// Dispatch acknowledges a help request / impediment and tells the worker what happens next.
exports.respondEscalation = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  const esc = ticket.escalations.id(req.params.escalationId);
  if (!esc) throw new ErrorResponse('Escalation not found', 404);
  const response = String(req.body.response || '').trim();
  if (!response) throw new ErrorResponse('Write a response for the field worker', 400);

  esc.adminResponse = response;
  esc.respondedAt = new Date();
  if (esc.status === 'open') esc.status = 'acknowledged';
  addUpdate(ticket, 'system', 'Dispatch responded', response);
  await ticket.save();

  if (ticket.assignedWorker) {
    await notify('worker', {
      recipient: ticket.assignedWorker,
      ticketId: ticket.ticketId,
      title: esc.type === 'assistance' ? 'Dispatch replied to your help request' : 'Dispatch replied to your impediment',
      message: response,
      type: 'escalation_response',
    });
  }
  res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
};

// PUT /api/tickets/:id/gear  body: { items: [{ key, checked }] }  (assigned worker / admin)
// Items are merged by key, so a client may send just the item it toggled. Quick successive taps
// arrive as concurrent requests, so each item is written with an atomic per-element update
// instead of read-modify-save of the whole array — concurrent taps can't overwrite or conflict.
exports.updateGear = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  if (req.user.role === 'worker' && !isAssignee(ticket, req.user)) {
    throw new ErrorResponse('You are not assigned to this ticket', 403);
  }
  const allowed = new Set(checklistFor(ticket.category).map((g) => g.key));
  const incoming = (Array.isArray(req.body.items) ? req.body.items : [])
    .map((g) => ({ key: String(g?.key), checked: Boolean(g?.checked) }))
    .filter((g) => allowed.has(g.key));

  for (const { key, checked } of incoming) {
    // Update the item if it is already stored…
    const r = await Ticket.updateOne({ _id: ticket._id, 'gearChecklist.key': key }, { $set: { 'gearChecklist.$.checked': checked } });
    // …otherwise append it (the filter makes the push a no-op if a concurrent request just added it)
    if (r.matchedCount === 0) {
      const pushed = await Ticket.updateOne(
        { _id: ticket._id, 'gearChecklist.key': { $ne: key } },
        { $push: { gearChecklist: { key, checked } } }
      );
      if (pushed.matchedCount === 0) {
        await Ticket.updateOne({ _id: ticket._id, 'gearChecklist.key': key }, { $set: { 'gearChecklist.$.checked': checked } });
      }
    }
  }

  const fresh = await Ticket.findById(ticket._id);
  res.json({ success: true, ticket: ticketToClient(fresh, req.user) });
};

exports.HELP_CATEGORIES = HELP_CATEGORIES;
exports.IMPEDIMENT_CATEGORIES = IMPEDIMENT_CATEGORIES;

// POST /api/tickets/:id/remind  (admin) — nudges the assigned worker
exports.remindWorker = async (req, res) => {
  const ticket = await findTicketOr404(req.params.id);
  if (!ticket.assignedWorker) throw new ErrorResponse('No worker is assigned to this ticket yet', 400);
  if (['RESOLVED', ...VERIFY_STATUSES].includes(ticket.status)) {
    throw new ErrorResponse(`Ticket is already ${ticket.status}`, 400);
  }

  addUpdate(ticket, 'system', 'Crew reminder sent', `Administration reminded ${ticket.assignedWorkerName} to prioritise this ticket.`);
  await ticket.save();
  await notify('worker', {
    recipient: ticket.assignedWorker,
    ticketId: ticket.ticketId,
    title: 'Reminder from administration',
    message: `Please prioritise ${ticket.ticketId}: ${ticket.title} (status: ${ticket.status}).`,
    type: 'reminder',
  });

  res.json({ success: true, ticket: ticketToClient(ticket, req.user) });
};
