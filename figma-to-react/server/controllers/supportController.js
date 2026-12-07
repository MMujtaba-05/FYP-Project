const jwt = require('jsonwebtoken');
const SupportRequest = require('../models/SupportRequest');
const User = require('../models/User');
const ErrorResponse = require('../utils/ErrorResponse');
const notify = require('../utils/notify');
const { sendMail, isMailConfigured } = require('../utils/mailer');

const CATEGORY_LABEL = {
  general: 'General enquiry',
  account: 'Account & login',
  complaint: 'Complaint follow-up',
  equipment: 'Equipment issue',
  fleet: 'Fleet operations',
  feedback: 'Feedback',
  city_hall: 'City Hall contact',
};

const EQUIPMENT_ISSUES = { broken: 'Broken / damaged', new_required: 'New equipment required', maintenance: 'Needs maintenance', lost: 'Lost / stolen' };
const FLEET_NEEDS = { breakdown: 'Vehicle breakdown', dispatch: 'Vehicle / machinery dispatch', fuel: 'Fuel / maintenance', transport: 'Crew transport' };
const URGENCIES = ['low', 'medium', 'high', 'critical'];

// Inbox source groups: who sent the request
const SOURCE_ROLES = { citizen: ['citizen'], worker: ['worker'], guest: ['guest'], admin: ['admin'] };

const toClient = (r) => ({
  id: String(r._id),
  requestId: r.requestId,
  name: r.name,
  email: r.email,
  phone: r.phone,
  role: r.role,
  category: r.category,
  categoryLabel: CATEGORY_LABEL[r.category] || r.category,
  subject: r.subject,
  message: r.message,
  ticketId: r.ticketId,
  details: r.details
    ? {
        item: r.details.item || '',
        issueType: r.details.issueType || '',
        issueLabel: EQUIPMENT_ISSUES[r.details.issueType] || FLEET_NEEDS[r.details.need] || '',
        urgency: r.details.urgency || '',
        vehicle: r.details.vehicle || '',
        need: r.details.need || '',
        location: r.details.location || '',
      }
    : null,
  status: r.status,
  reply: r.reply,
  createdAt: r.createdAt,
  resolvedAt: r.resolvedAt,
});

// Optional auth: attach the user if a valid token is present, otherwise continue as guest
const optionalUser = async (req) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  try {
    const { id } = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    return await User.findById(id);
  } catch {
    return null;
  }
};

const newRequestId = async () => {
  for (let i = 0; i < 10; i += 1) {
    const id = `SUP-${Math.floor(10000 + Math.random() * 90000)}`;
    if (!(await SupportRequest.exists({ requestId: id }))) return id;
  }
  return `SUP-${Date.now().toString().slice(-7)}`;
};

// Validates the structured part of equipment / fleet requests (field workers only)
const buildDetails = (category, raw = {}, user) => {
  if (!['equipment', 'fleet'].includes(category)) return undefined;
  if (!user || !['worker', 'admin'].includes(user.role)) {
    throw new ErrorResponse('Equipment and fleet requests can only be sent by signed-in field staff', 403);
  }
  const urgency = URGENCIES.includes(raw.urgency) ? raw.urgency : 'medium';
  if (category === 'equipment') {
    const item = String(raw.item || '').trim();
    if (!item) throw new ErrorResponse('Name the equipment (e.g. "Gas detector", "Safety helmet")', 400);
    if (!EQUIPMENT_ISSUES[raw.issueType]) throw new ErrorResponse('Choose what is wrong with the equipment', 400);
    return { item, issueType: raw.issueType, urgency };
  }
  const vehicle = String(raw.vehicle || '').trim();
  if (!vehicle) throw new ErrorResponse('Choose the vehicle or machinery', 400);
  if (!FLEET_NEEDS[raw.need]) throw new ErrorResponse('Choose the kind of fleet help you need', 400);
  return { vehicle, need: raw.need, urgency, location: String(raw.location || '').trim() };
};

// POST /api/support  (public; logged-in users are linked automatically)
exports.createRequest = async (req, res) => {
  const user = await optionalUser(req);
  const { name, email, phone, subject, message, ticketId } = req.body;
  const category = CATEGORY_LABEL[req.body.category] ? req.body.category : 'general';
  const details = buildDetails(category, req.body.details, user);

  const request = await SupportRequest.create({
    requestId: await newRequestId(),
    user: user?._id || null,
    role: user?.role || 'guest',
    name: name || user?.name,
    email: email || user?.email,
    phone: phone || user?.phone || '',
    category,
    subject,
    message,
    ticketId: ticketId || '',
    ...(details ? { details } : {}),
  });

  const fromWorker = request.role === 'worker';
  await notify('admin', {
    ticketId: request.ticketId || request.requestId,
    title: fromWorker ? `Field worker request: ${CATEGORY_LABEL[request.category]}` : `Support request: ${CATEGORY_LABEL[request.category]}`,
    message: `${request.name} (${request.role})${details?.urgency ? ` · ${details.urgency} urgency` : ''} — "${request.subject}". Review in Support Inbox (${request.requestId}).`,
    type: 'support_request',
  });

  res.status(201).json({
    success: true,
    request: toClient(request),
    message: `Your request ${request.requestId} has been received. ${fromWorker ? 'Management has been notified.' : 'Our team will respond as soon as possible.'}`,
  });
};

// GET /api/support/mine  (logged-in user's own requests)
exports.getMyRequests = async (req, res) => {
  const list = await SupportRequest.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50);
  res.json({ success: true, requests: list.map(toClient) });
};

// GET /api/support?status=open|resolved|all&source=all|citizen|worker|guest  (admin)
exports.getRequests = async (req, res) => {
  const { status = 'open', source = 'all' } = req.query;
  const filter = status === 'all' ? {} : { status };
  if (SOURCE_ROLES[source]) filter.role = { $in: SOURCE_ROLES[source] };

  const statusFilter = status === 'all' ? {} : { status };
  const [list, openCount, bySource] = await Promise.all([
    SupportRequest.find(filter).sort({ createdAt: -1 }).limit(200),
    SupportRequest.countDocuments({ status: 'open' }),
    SupportRequest.aggregate([{ $match: statusFilter }, { $group: { _id: '$role', count: { $sum: 1 } } }]),
  ]);
  const counts = { all: 0, citizen: 0, worker: 0, guest: 0, admin: 0 };
  bySource.forEach((s) => {
    counts[s._id] = s.count;
    counts.all += s.count;
  });
  res.json({ success: true, openCount, counts, requests: list.map(toClient) });
};

// PUT /api/support/:id  body: { status: 'resolved' | 'open', reply }  (admin)
exports.updateRequest = async (req, res) => {
  const request = await SupportRequest.findById(req.params.id);
  if (!request) throw new ErrorResponse('Support request not found', 404);

  const { status, reply } = req.body;
  const previousReply = request.reply;
  const previousStatus = request.status;
  if (reply !== undefined) request.reply = String(reply).trim();
  if (status !== undefined && status !== 'resolved' && status !== 'open') {
    throw new ErrorResponse('Status must be open or resolved', 400);
  }
  if (status) {
    request.status = status;
    request.resolvedAt = status === 'resolved' ? (previousStatus === 'resolved' ? request.resolvedAt : new Date()) : null;
  }
  await request.save();

  // Tell the requester only when something they care about changed (new reply text, or just resolved)
  const replyChanged = Boolean(request.reply) && request.reply !== previousReply;
  const justResolved = request.status === 'resolved' && previousStatus !== 'resolved';
  if (replyChanged || justResolved) {
    const title = justResolved ? `Support request ${request.requestId} resolved` : `Reply to ${request.requestId}`;
    const message = request.reply || 'Your support request has been marked as resolved by the municipal help desk.';
    const owner = request.user ? await User.findById(request.user) : null;
    if (owner) {
      // Registered users: in-app notification (+ email if they opted in)
      await notify(owner.role, {
        recipient: owner._id,
        ticketId: request.ticketId || request.requestId,
        title,
        message,
        type: 'support_reply',
      });
    } else {
      // Guests have no inbox, so the reply goes to the email address they gave
      sendMail(
        {
          to: request.email,
          subject: `${title} — MCM Mirpur help desk`,
          text: `Assalam-o-Alaikum ${request.name},\n\nRegarding your request "${request.subject}" (${request.requestId}):\n\n${message}\n\nMunicipal Corporation Mirpur help desk`,
        },
        { quiet: true }
      ).catch((err) => console.error(`[Mail Error] Support reply to ${request.email} failed: ${err.message}`));
    }
  }

  res.json({ success: true, request: toClient(request), emailedGuest: !request.user && (replyChanged || justResolved) && isMailConfigured() });
};
