// Citizen-decided priority. Every citizen votes how serious a problem is; the report's priority is
// the average of all votes (minor = 1 … critical = 4), rounded half-up. The reporter's choice when
// filing counts as the first vote.

const LEVELS = ['minor', 'moderate', 'urgent', 'critical'];
const WEIGHT = { minor: 1, moderate: 2, urgent: 3, critical: 4 };

const emptyTally = () => ({ minor: 0, moderate: 0, urgent: 0, critical: 0 });

const tallyOf = (ticket) => {
  const t = ticket?.severityTally || {};
  return { minor: t.minor || 0, moderate: t.moderate || 0, urgent: t.urgent || 0, critical: t.critical || 0 };
};

// Older tickets filed before severity voting have only an upvote count
const legacyLevel = (upvotes = 0) => (upvotes >= 40 ? 'critical' : upvotes >= 20 ? 'urgent' : upvotes >= 10 ? 'moderate' : 'minor');

/** { level, label, score (1–4), votes, tally } for a ticket */
const priorityOf = (ticket) => {
  const tally = tallyOf(ticket);
  const votes = LEVELS.reduce((s, l) => s + tally[l], 0);
  if (!votes) {
    const level = legacyLevel(ticket?.upvotes);
    return { level, label: level.toUpperCase(), score: WEIGHT[level], votes: 0, tally };
  }
  const score = LEVELS.reduce((s, l) => s + tally[l] * WEIGHT[l], 0) / votes;
  const level = LEVELS[Math.min(3, Math.max(0, Math.floor(score + 0.5) - 1))];
  return { level, label: level.toUpperCase(), score: Math.round(score * 100) / 100, votes, tally };
};

const isLevel = (v) => LEVELS.includes(v);

module.exports = { LEVELS, WEIGHT, emptyTally, priorityOf, isLevel, legacyLevel };
