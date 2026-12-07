import {
  getTickets,
  isAwaitingCitizenVerification,
  isMyReport,
  isAssignedToMe,
  STATUS_REPORTED,
  STATUS_RESOLVED,
  STATUS_HELP_PENDING,
  STATUS_DELAYED
} from './ticketState';
import { toLatLng } from './geo';
import { priorityStyle } from '../config/priority';

// Live tickets from the API-backed store
export const getAllMapTickets = () => getTickets();

// Check karta hai agar ticket user ka report hai
export const isOwnCitizenReport = (ticket) => isMyReport(ticket);

// Check karta hai agar ticket unassigned hai
export const isUnassignedCitizenReport = (ticket) =>
  ticket.assignedWorker === 'Unassigned' || !ticket.assignedWorker;

// A worker may REQUEST a job that is waiting for dispatch and held by nobody (admin approves the request)
export const canWorkerClaimFromMap = (ticket) =>
  [STATUS_REPORTED, STATUS_HELP_PENDING, STATUS_DELAYED].includes(ticket.status) && isUnassignedCitizenReport(ticket);

const style = (priority, colors, extra = {}) => ({
  priority,
  priorityColor: colors.chip,
  badgeColor: colors.solid,
  borderColor: colors.bar,
  pinColor: colors.pin,
  pinRing: '',
  isOwnReport: false,
  isCitizenSubmission: false,
  canClaim: false,
  claimPending: false,
  ...extra,
});

const VIOLET = { chip: 'bg-violet-50 text-violet-800 border-violet-200', solid: 'bg-violet-600 text-white', bar: 'border-l-violet-500', pin: 'bg-violet-600' };
const EMERALD = { chip: 'bg-emerald-50 text-emerald-800 border-emerald-200', solid: 'bg-emerald-600 text-white', bar: 'border-l-emerald-500', pin: 'bg-emerald-500' };
const SKY = { chip: 'bg-sky-50 text-sky-800 border-sky-200', solid: 'bg-sky-600 text-white', bar: 'border-l-sky-500', pin: 'bg-sky-500' };
const GRAY = { chip: 'bg-gray-100 text-gray-700 border-gray-200', solid: 'bg-gray-500 text-white', bar: 'border-l-gray-400', pin: 'bg-gray-400' };

// Pin and badge styles per role. Priority colours come from the citizens' severity votes.
export const getMapIssueStyles = (ticket, { mode, highlightOwn = false }) => {
  const resolved = ticket.status === STATUS_RESOLVED || (mode !== 'worker' && isAwaitingCitizenVerification(ticket.status));
  if (resolved) return style('RESOLVED', GRAY);

  const isOwnReport = highlightOwn && isOwnCitizenReport(ticket);
  const isCitizenSubmission = ticket.status === STATUS_REPORTED;
  const prio = priorityStyle(ticket);

  if (mode === 'worker') {
    if (isAssignedToMe(ticket)) return style('MY TASK', VIOLET, { pinRing: 'ring-2 ring-violet-300 ring-offset-1' });
    if (ticket.myClaimPending) return style('REQUESTED', SKY, { pinRing: 'ring-2 ring-sky-300 ring-offset-1', claimPending: true });
    if (canWorkerClaimFromMap(ticket)) {
      return style(prio.priority, EMERALD, { pinRing: 'ring-2 ring-emerald-300 ring-offset-1', isCitizenSubmission: true, canClaim: true });
    }
  }

  if (isOwnReport) {
    return style(prio.priority, VIOLET, { pinRing: 'ring-2 ring-violet-300 ring-offset-1', isOwnReport: true, isCitizenSubmission });
  }

  return style(prio.priority, prio, { isCitizenSubmission });
};

// Ticket ko map format me transform karta hai
export const ticketToMapIssue = (ticket, mode) => {
  const styles = getMapIssueStyles(ticket, {
    mode,
    highlightOwn: mode === 'citizen',
  });

  return {
    id: ticket.id,
    ticket, // full ticket, used by the severity vote control
    title: ticket.title,
    desc: ticket.description,
    location: ticket.location,
    category: ticket.category,
    upvotes: ticket.upvotes,
    status: ticket.status,
    citizenName: ticket.citizenName,
    assignedWorker: ticket.assignedWorker || 'Unassigned',
    assignedToMe: isAssignedToMe(ticket),
    mine: isOwnCitizenReport(ticket),
    hasUpvoted: Boolean(ticket.hasUpvoted),
    myVote: ticket.myVote || null,
    claimRequestCount: ticket.claimRequestCount || 0,
    reportedDate: ticket.reportedDate,
    position: toLatLng(ticket.coordinates),
    ...styles,
  };
};

// Resolved reports stay on the live map for 24 hours after they are closed, then their pin is removed
// (same rule on the citizen, worker and admin maps). Unresolved reports always stay.
export const RESOLVED_PIN_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const isVisibleOnLiveMap = (ticket, now = Date.now()) => {
  if (ticket.status !== STATUS_RESOLVED) return true;
  const closedAt = new Date(ticket.resolvedAt || ticket.updatedAt || 0).getTime();
  return Number.isFinite(closedAt) && now - closedAt < RESOLVED_PIN_LIFETIME_MS;
};

// Map pins array build karta hai
export const buildMapIssues = (mode) =>
  getAllMapTickets()
    .filter((t) => isVisibleOnLiveMap(t))
    .map((t) => ticketToMapIssue(t, mode));
