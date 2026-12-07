import { useState } from 'react';
import { SEVERITY_LEVELS, priorityStyle } from '../../config/priority';
import { voteTicket } from '../../utils/ticketState';

/**
 * Citizen severity vote: "How serious is this?" Minor / Moderate / Urgent / Critical.
 * The report's priority is the average of all citizens' votes. One vote per citizen, changeable.
 * compact: small chips for map popups and list cards.
 */
export default function SeverityVote({ ticket, compact = false, onVoted }) {
  const [busy, setBusy] = useState(null);
  const closed = ticket.status === 'RESOLVED';
  const style = priorityStyle(ticket);
  const tally = ticket.severityVotes || {};

  const cast = async (level, e) => {
    e?.stopPropagation();
    if (closed || busy || ticket.myVote === level) return;
    setBusy(level);
    const res = await voteTicket(ticket.id, level);
    setBusy(null);
    if (res) onVoted?.(res);
  };

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between gap-2">
        <span className={`font-black uppercase tracking-wider text-ui-placeholder ${compact ? 'text-[9px]' : 'text-[10px]'}`}>
          {closed ? 'Final priority' : ticket.myVote ? 'Your vote — tap to change' : 'How serious is it? Vote'}
        </span>
        <span className={`font-black px-2 py-0.5 rounded border ${style.chip} ${compact ? 'text-[9px]' : 'text-[10px]'}`} title={`${ticket.upvotes || 0} citizen vote(s)`}>
          {style.priority} · {ticket.upvotes || 0} vote{ticket.upvotes === 1 ? '' : 's'}
        </span>
      </div>
      {!closed && (
        <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Severity vote">
          {SEVERITY_LEVELS.map((l) => {
            const mine = ticket.myVote === l.value;
            return (
              <button
                key={l.value}
                type="button"
                role="radio"
                aria-checked={mine}
                title={l.hint}
                disabled={Boolean(busy)}
                onClick={(e) => cast(l.value, e)}
                className={`rounded-lg border font-black transition-all disabled:opacity-60 ${compact ? 'text-[9px] px-1 py-1' : 'text-[10px] px-1.5 py-1.5'} ${
                  mine ? `${l.solid} border-transparent ring-2 ring-offset-1 ring-brand-blue/30` : `${l.chip} hover:brightness-95`
                }`}
              >
                {busy === l.value ? '…' : l.label}
                <span className="block font-bold opacity-80">{tally[l.value] || 0}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
