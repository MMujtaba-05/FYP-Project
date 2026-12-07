// Citizen-decided priority. Citizens vote how serious a problem is; the server averages the votes
// into ticket.priority. This module is the single place the UI reads priority labels and colours.

export const SEVERITY_LEVELS = [
  {
    value: 'minor',
    label: 'Minor',
    priority: 'MINOR',
    hint: 'Inconvenient but harmless — can wait a few days.',
    chip: 'bg-blue-50 text-blue-700 border-blue-200',
    solid: 'bg-blue-500 text-white',
    pin: 'bg-blue-500',
    bar: 'border-l-blue-500',
  },
  {
    value: 'moderate',
    label: 'Moderate',
    priority: 'MODERATE',
    hint: 'Affects daily life — should be fixed within 2–3 days.',
    chip: 'bg-amber-50 text-amber-700 border-amber-200',
    solid: 'bg-amber-500 text-white',
    pin: 'bg-amber-500',
    bar: 'border-l-amber-500',
  },
  {
    value: 'urgent',
    label: 'Urgent',
    priority: 'URGENT',
    hint: 'Serious disruption or health risk — needs action within 24 hours.',
    chip: 'bg-orange-50 text-orange-700 border-orange-200',
    solid: 'bg-orange-500 text-white',
    pin: 'bg-orange-500',
    bar: 'border-l-orange-500',
  },
  {
    value: 'critical',
    label: 'Critical',
    priority: 'CRITICAL',
    hint: 'Danger to life or property (live wire, open manhole, flooding) — immediate response.',
    chip: 'bg-red-50 text-red-700 border-red-200',
    solid: 'bg-red-600 text-white',
    pin: 'bg-red-500',
    bar: 'border-l-red-500',
  },
];

const BY_PRIORITY = Object.fromEntries(SEVERITY_LEVELS.map((l) => [l.priority, l]));
const RANK = { MINOR: 1, MODERATE: 2, URGENT: 3, CRITICAL: 4 };

// Tickets from before severity voting only carry an upvote count
const legacyPriority = (upvotes = 0) => (upvotes >= 40 ? 'CRITICAL' : upvotes >= 20 ? 'URGENT' : upvotes >= 10 ? 'MODERATE' : 'MINOR');

/** 'CRITICAL' | 'URGENT' | 'MODERATE' | 'MINOR' */
export const priorityOf = (ticket) => (ticket?.priority && BY_PRIORITY[ticket.priority] ? ticket.priority : legacyPriority(ticket?.upvotes));

/** Style/label bundle for a ticket's priority */
export const priorityStyle = (ticket) => BY_PRIORITY[priorityOf(ticket)];

/** Sort helper: most serious first, then most votes */
export const byPriority = (a, b) =>
  (b.priorityScore ?? RANK[priorityOf(b)]) - (a.priorityScore ?? RANK[priorityOf(a)]) || (b.upvotes || 0) - (a.upvotes || 0);

export const isHighPriority = (ticket) => ['CRITICAL', 'URGENT'].includes(priorityOf(ticket));
export const isCritical = (ticket) => priorityOf(ticket) === 'CRITICAL';
