const crypto = require('crypto');
const User = require('../models/User');
const Ticket = require('../models/Ticket');
const ErrorResponse = require('../utils/ErrorResponse');
const notify = require('../utils/notify');
const { workerToRoster, applicantToClient } = require('../utils/serializers');
const { workerLoads } = require('./ticketController');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MAX_TASKS_LIMIT = 20;
const SHIFT_PATTERN = /^([01]\d|2[0-3]):[0-5]\d - ([01]\d|2[0-3]):[0-5]\d$/;

const DEPT_SPECIALTY = {
  Sanitation: 'GARBAGE',
  Electrical: 'STREET LIGHT',
  Plumbing: 'SEWERAGE',
  'Road Works': 'ROAD REPAIR',
};

const nextEmployeeId = async () => {
  for (let i = 0; i < 10; i += 1) {
    const id = `MIR-${Math.floor(1000 + Math.random() * 9000)}`;
    if (!(await User.exists({ 'workerDetails.employeeId': id }))) return id;
  }
  return `MIR-${Date.now().toString().slice(-6)}`;
};

// GET /api/workers?dept=&status=&search=
exports.getWorkers = async (req, res) => {
  const { dept, status, search } = req.query;
  const filter = { role: 'worker', 'workerDetails.approvalStatus': 'approved' };
  if (dept && dept !== 'ALL') filter['workerDetails.department'] = new RegExp(`^${escapeRegex(String(dept))}$`, 'i');

  const [workers, loads] = await Promise.all([User.find(filter).sort({ name: 1 }), workerLoads()]);
  let roster = workers.map((w) => workerToRoster(w, loads.get(String(w._id)) || 0));

  if (status && status !== 'ALL') roster = roster.filter((w) => w.status.toLowerCase() === String(status).toLowerCase());
  if (search) {
    const q = String(search).toLowerCase();
    roster = roster.filter((w) => [w.name, w.id, w.dept].some((v) => String(v).toLowerCase().includes(q)));
  }

  const summary = {
    total: roster.length,
    onTask: roster.filter((w) => w.status === 'On Task').length,
    available: roster.filter((w) => w.status === 'Available').length,
    away: roster.filter((w) => w.status === 'Away').length,
  };

  res.json({ success: true, count: roster.length, summary, workers: roster });
};

// POST /api/workers  body: { name, email, phone, employeeId, dept, specialty, shift, detail, password? }
// Admin-created workers are approved immediately. If no password is given a
// temporary one is generated and returned once so the admin can hand it over.
exports.createWorker = async (req, res) => {
  const { name, email, phone, employeeId, dept = 'Sanitation', specialty, shift, detail, password } = req.body;
  if (!name || !email || typeof name !== 'string' || typeof email !== 'string') {
    throw new ErrorResponse('Worker name and email are required', 400);
  }
  if (await User.exists({ email: email.toLowerCase().trim() })) {
    throw new ErrorResponse('An account with this email already exists', 400);
  }
  if (employeeId && !/^[A-Z0-9-]{3,20}$/i.test(String(employeeId))) {
    throw new ErrorResponse('Worker ID may only contain letters, numbers and dashes (3–20 characters)', 400);
  }
  if (shift && !SHIFT_PATTERN.test(String(shift).trim())) throw new ErrorResponse('Shift must look like 08:00 - 16:00', 400);

  if (employeeId && (await User.exists({ 'workerDetails.employeeId': employeeId }))) {
    throw new ErrorResponse(`Worker ID ${employeeId} is already in use`, 400);
  }

  const department = User.DEPARTMENTS.includes(dept) ? dept : 'Sanitation';
  const spec = User.SPECIALTIES.includes(specialty) ? specialty : DEPT_SPECIALTY[department];
  const tempPassword = password || `mcm-${crypto.randomBytes(4).toString('hex')}`;

  const worker = await User.create({
    name,
    email,
    phone,
    password: tempPassword,
    role: 'worker',
    title: 'Field Technician',
    workerDetails: {
      employeeId: employeeId || (await nextEmployeeId()),
      department,
      specialty: spec,
      roleLabel: `${department.toUpperCase()} TECHNICIAN`,
      shift: shift || '08:00 - 16:00',
      detail: detail || 'MOBILE PATROL',
      approvalStatus: 'approved',
    },
  });

  res.status(201).json({
    success: true,
    worker: workerToRoster(worker, 0),
    ...(password ? {} : { temporaryPassword: tempPassword }),
  });
};

// PUT /api/workers/:id  body: { status, shift, detail, dept, specialty, maxTasks }
exports.updateWorker = async (req, res) => {
  const worker = await User.findOne({ _id: req.params.id, role: 'worker' });
  if (!worker) throw new ErrorResponse('Worker not found', 404);

  const { status, shift, detail, dept, specialty, maxTasks } = req.body;
  const wd = worker.workerDetails;
  // "On Task" is derived from live assignments, so admins only choose Available or Away
  if (status !== undefined) {
    if (!['Available', 'Away'].includes(status)) throw new ErrorResponse('Status must be Available or Away', 400);
    wd.status = status;
    wd.detail = status === 'Away' ? 'OFF SHIFT' : wd.detail === 'OFF SHIFT' ? 'ON SHIFT' : wd.detail;
  }
  if (shift !== undefined) {
    if (!SHIFT_PATTERN.test(String(shift).trim())) throw new ErrorResponse('Shift must look like 08:00 - 16:00', 400);
    wd.shift = String(shift).trim();
  }
  if (detail !== undefined && String(detail).trim() && status !== 'Away') wd.detail = String(detail).trim().slice(0, 40).toUpperCase();
  if (dept !== undefined) {
    if (!User.DEPARTMENTS.includes(dept)) throw new ErrorResponse(`Department must be one of: ${User.DEPARTMENTS.join(', ')}`, 400);
    wd.department = dept;
  }
  if (specialty !== undefined) {
    if (!User.SPECIALTIES.includes(specialty)) throw new ErrorResponse('Unknown specialty', 400);
    wd.specialty = specialty;
  }
  if (maxTasks !== undefined) {
    const n = Number(maxTasks);
    if (!Number.isInteger(n) || n < 1 || n > MAX_TASKS_LIMIT) {
      throw new ErrorResponse(`Max tasks must be a whole number from 1 to ${MAX_TASKS_LIMIT}`, 400);
    }
    wd.maxTasks = n;
  }
  worker.markModified('workerDetails');
  await worker.save();

  const loads = await workerLoads();
  res.json({ success: true, worker: workerToRoster(worker, loads.get(String(worker._id)) || 0) });
};

// GET /api/workers/approvals?status=pending
exports.getApplicants = async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const applicants = await User.find({ role: 'worker', 'workerDetails.approvalStatus': status }).sort({ createdAt: -1 });
  res.json({ success: true, count: applicants.length, applicants: applicants.map(applicantToClient) });
};

const setApproval = (approved) => async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, role: 'worker' });
  if (!user) throw new ErrorResponse('Applicant not found', 404);

  user.workerDetails.approvalStatus = approved ? 'approved' : 'rejected';
  if (approved && !user.workerDetails.employeeId) user.workerDetails.employeeId = await nextEmployeeId();
  user.markModified('workerDetails');
  await user.save();

  // A worker who is no longer approved cannot log in, so their open jobs go back to dispatch
  let returned = 0;
  if (!approved) {
    const open = await Ticket.find({
      assignedWorker: user._id,
      status: { $in: ['ASSIGNED', 'IN PROGRESS', 'HELP PENDING', 'DELAYED'] },
    });
    for (const t of open) {
      t.status = 'REPORTED';
      t.assignedWorker = null;
      t.assignedWorkerName = 'Unassigned';
      t.workerInitials = '';
      t.workStartedAt = null;
      t.startCheckIn = null;
      t.gearChecklist = [];
      t.updates.unshift({
        time: new Date(),
        type: 'system',
        title: 'Returned to dispatch queue',
        desc: 'The assigned technician was removed from the active roster. Ticket awaits re-assignment.',
      });
      await t.save();
    }
    returned = open.length;
    // Their pending job requests are withdrawn too
    await Ticket.updateMany({ 'claimRequests.worker': user._id }, { $pull: { claimRequests: { worker: user._id } } });
    if (returned) {
      await notify('admin', {
        ticketId: open[0].ticketId,
        title: 'Open tasks returned to queue',
        message: `${user.name} was removed from the roster. ${returned} open task(s) need re-assignment.`,
        type: 'update',
      });
    }
  }

  res.json({
    success: true,
    returnedTasks: returned,
    message: approved
      ? `${user.name} approved and added to the roster`
      : `${user.name}'s application was rejected${returned ? ` — ${returned} open task(s) returned to the queue` : ''}`,
  });
};

// PUT /api/workers/approvals/:id/approve
exports.approveApplicant = setApproval(true);
// PUT /api/workers/approvals/:id/reject
exports.rejectApplicant = setApproval(false);
