// Shapes database documents into the exact objects the React frontend expects.
const { checklistFor } = require('./gear');
const { priorityOf } = require('./priority');

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const clock = (d) => {
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${String(h).padStart(2, '0')}:${m} ${ampm}`;
};

// 'JUST NOW' | 'TODAY, 10:45 AM' | 'OCT 25, 02:15 PM'
const formatUpdateTime = (date) => {
  const d = new Date(date);
  const now = new Date();
  if (now - d < 60 * 1000) return 'JUST NOW';
  if (d.toDateString() === now.toDateString()) return `TODAY, ${clock(d)}`;
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${clock(d)}`;
};

// 'Nov 15, 2026'
const formatReportedDate = (date) =>
  new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const initialsOf = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

// When a resolved ticket was closed. Older tickets (before resolvedAt existed) fall back to the
// closing entry in their audit trail, then to the last update time.
const resolvedAtOf = (t) => {
  if (t.status !== 'RESOLVED') return null;
  if (t.resolvedAt) return t.resolvedAt;
  const closing = (t.updates || []).find((u) => u.title === 'Citizen Confirmed Resolution' || u.title === 'Closed by Administration');
  return closing?.time || t.updatedAt || null;
};

const gpsToClient = (g) =>
  g && Number.isFinite(g.lat)
    ? { lat: g.lat, lng: g.lng, accuracy: g.accuracy ?? null, distanceM: g.distanceM ?? null, at: g.at }
    : null;

// Citizens see full detail only for their own reports. On other people's reports the reporter's
// identity and internal field data (worker GPS fixes, escalations, gear) are withheld; the public
// details (issue, location pin, status, photos, timeline) stay visible for the map and upvotes.
// Staff (workers, admins) and internal callers (no viewer, e.g. exports) get everything.
const isPrivateFor = (t, viewer) =>
  Boolean(viewer && viewer.role === 'citizen' && String(t.citizen || '') !== String(viewer._id));

const redactForPublic = (c) => ({
  ...c,
  citizenId: null,
  citizenName: 'Resident',
  initials: 'R',
  startCheckIn: null,
  completionProof: null,
  gearChecklist: [],
  escalations: [],
  claimRequests: [],
  claimRequestCount: 0,
});

const ticketToClient = (t, viewer) => {
  const full = ticketToClientFull(t, viewer);
  return isPrivateFor(t, viewer) ? redactForPublic(full) : full;
};

const ticketToClientFull = (t, viewer) => {
  const upvotedBy = (t.upvotedBy || []).map(String);
  const proof = t.completionProof;
  const prio = priorityOf(t);
  const viewerId = viewer ? String(viewer._id) : null;
  const myVote = viewerId ? (t.severityVotes || []).find((v) => String(v.user) === viewerId)?.level || null : null;
  const claims = (t.claimRequests || []).map((c) => ({
    workerId: String(c.worker),
    workerName: c.workerName,
    note: c.note || '',
    at: c.at,
  }));
  return {
    priority: prio.label, // 'CRITICAL' | 'URGENT' | 'MODERATE' | 'MINOR' — decided by citizen votes
    priorityScore: prio.score,
    severityVotes: prio.tally,
    myVote,
    // Admins (and internal callers) see every pending job request; a worker only learns about their own
    claimRequests: !viewer || viewer.role === 'admin' ? claims : [],
    claimRequestCount: claims.length,
    myClaimPending: Boolean(viewerId && claims.some((c) => c.workerId === viewerId)),
    _id: t._id,
    id: t.ticketId,
    title: t.title,
    description: t.description,
    category: t.category,
    location: t.location,
    coordinates: { lat: t.coordinates?.lat, lng: t.coordinates?.lng },
    municipalZone: t.municipalZone,
    reportedDate: t.reportedDate || formatReportedDate(t.createdAt),
    status: t.status,
    upvotes: t.upvotes,
    hasUpvoted: viewer ? upvotedBy.includes(String(viewer._id)) : false,
    citizenId: t.citizen ? String(t.citizen) : null,
    citizenName: t.citizenName,
    initials: t.citizenInitials || initialsOf(t.citizenName),
    assignedWorker: t.assignedWorkerName || 'Unassigned',
    assignedWorkerId: t.assignedWorker ? String(t.assignedWorker) : null,
    workerInitials: t.workerInitials || '',
    beforePhoto: t.beforePhoto,
    afterPhoto: t.afterPhoto,
    rating: t.rating,
    feedbackText: t.feedbackText,
    workStartedAt: t.workStartedAt || null,
    resolvedAt: resolvedAtOf(t),
    startCheckIn: gpsToClient(t.startCheckIn),
    completionProof: proof
      ? {
          gps: gpsToClient(proof.gps),
          gpsStatus: proof.gpsStatus,
          photoTakenAt: proof.photoTakenAt,
          submittedAt: proof.submittedAt,
          timeStatus: proof.timeStatus,
        }
      : null,
    gearChecklist: checklistFor(t.category, t.gearChecklist),
    escalations: (t.escalations || []).map((e) => ({
      id: String(e._id),
      type: e.type,
      category: e.category,
      resource: e.resource,
      quantity: e.quantity,
      urgency: e.urgency,
      expectedDelayHours: e.expectedDelayHours,
      reason: e.reason,
      raisedByName: e.raisedByName,
      status: e.status,
      adminResponse: e.adminResponse,
      createdAt: e.createdAt,
      respondedAt: e.respondedAt,
      resolvedAt: e.resolvedAt,
    })),
    updates: (t.updates || []).map((u) => ({
      time: u.formattedTime || formatUpdateTime(u.time),
      timestamp: u.time,
      type: u.type,
      title: u.title,
      desc: u.desc,
    })),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
};

// Roster row used by AssignmentConsole and WorkerManagement.
// `tasks` is the live count of open tickets assigned to this worker.
const workerToRoster = (u, tasks = 0) => {
  const wd = u.workerDetails || {};
  let status = wd.status || 'Available';
  if (status !== 'Away') status = tasks > 0 ? 'On Task' : 'Available';
  return {
    _id: u._id,
    id: wd.employeeId || String(u._id).slice(-6).toUpperCase(),
    name: u.name,
    initials: initialsOf(u.name),
    email: u.email,
    phone: u.phone || '',
    cnic: u.cnic || '',
    dept: wd.department,
    specialty: wd.specialty,
    role: wd.roleLabel,
    status,
    shift: wd.shift,
    detail: tasks > 0 ? `${tasks} ACTIVE TASK${tasks > 1 ? 'S' : ''}` : wd.detail,
    tasks,
    maxTasks: wd.maxTasks ?? 4,
    approvalStatus: wd.approvalStatus,
    lastLocation: Number.isFinite(wd.lastLocation?.lat) ? wd.lastLocation : null,
    createdAt: u.createdAt,
  };
};

const timeAgo = (date) => {
  const s = Math.floor((Date.now() - new Date(date)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

const applicantToClient = (u) => ({
  _id: u._id,
  id: u.workerDetails?.employeeId || `REQ-${String(u._id).slice(-4).toUpperCase()}`,
  name: u.name,
  email: u.email,
  specialty: u.workerDetails?.specialty || 'GENERAL MAINTENANCE',
  department: u.workerDetails?.department,
  cnic: u.cnic || '—',
  contact: u.phone || '—',
  area: u.area || '',
  appliedAt: u.createdAt,
  applied: timeAgo(u.createdAt),
  initials: initialsOf(u.name),
  detailCode: u.workerDetails?.roleLabel || 'FIELD TECHNICIAN',
});

// Personal notifications use their own `read` flag. Role-wide ones (recipient null, e.g. admin
// alerts) are shared by every user of the role, so each user's read state lives in `readBy`.
// (`read: true` on a role-wide notification is legacy data and still counts as read.)
const notificationToClient = (n, viewer) => ({
  id: String(n._id),
  ticketId: n.ticketId,
  title: n.title,
  message: n.message,
  type: n.type,
  afterPhoto: n.afterPhoto,
  read:
    Boolean(n.read) ||
    Boolean(!n.recipient && viewer && (n.readBy || []).some((id) => String(id) === String(viewer._id))),
  createdAt: n.createdAt,
});

module.exports = {
  ticketToClient,
  workerToRoster,
  applicantToClient,
  notificationToClient,
  formatReportedDate,
  initialsOf,
};
