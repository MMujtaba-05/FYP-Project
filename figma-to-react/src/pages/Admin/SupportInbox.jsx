import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Inbox, RefreshCw, CheckCircle2, RotateCcw, Mail, Phone, ExternalLink, Users, HardHat, Globe, Layers, Wrench, Truck } from 'lucide-react';
import { getSupportRequests, updateSupportRequest } from '../../api/supportService';
import { getErrorMessage } from '../../api/axios';
import { NOTIFICATIONS_UPDATED_EVENT, getNotificationsForRole } from '../../utils/ticketState';
import { urgencyClass } from '../../config/fieldOps';

const TABS = [
  { id: 'open', label: 'Open' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'all', label: 'All' },
];

// Who sent the request
const SOURCES = [
  { id: 'all', label: 'All', icon: Layers },
  { id: 'citizen', label: 'Citizens', icon: Users },
  { id: 'worker', label: 'Field Workers', icon: HardHat },
  { id: 'guest', label: 'Visitors', icon: Globe },
];

const CATEGORY_STYLE = {
  equipment: 'bg-amber-50 text-amber-800 border-amber-200',
  fleet: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  complaint: 'bg-red-50 text-red-700 border-red-200',
  account: 'bg-blue-50 text-blue-700 border-blue-200',
  feedback: 'bg-green-50 text-green-700 border-green-200',
};

// Help-desk inbox: citizen help requests, field-worker equipment / fleet reports and public enquiries
export default function SupportInbox() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('open');
  const [source, setSource] = useState('all');
  const [counts, setCounts] = useState({ all: 0, citizen: 0, worker: 0, guest: 0 });
  const [requests, setRequests] = useState([]);
  const [openCount, setOpenCount] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [reply, setReply] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const data = await getSupportRequests(tab, source);
      setRequests(data.requests);
      setOpenCount(data.openCount);
      setCounts(data.counts || {});
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err, 'Could not load support requests') });
    } finally {
      setLoading(false);
    }
  }, [tab, source]);

  useEffect(() => {
    load();
  }, [load]);

  // New requests raise an admin notification — refresh the inbox when one arrives
  useEffect(() => {
    const count = () => getNotificationsForRole().filter((n) => n.type === 'support_request').length;
    let seen = count();
    const onNotif = () => {
      const now = count();
      if (now !== seen) {
        seen = now;
        load(true);
      }
    };
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onNotif);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onNotif);
  }, [load]);

  const selected = requests.find((r) => r.id === selectedId) || null;
  useEffect(() => {
    setReply(selected?.reply || '');
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (status) => {
    if (!selected) return;
    setSaving(true);
    try {
      const { request: updated, emailedGuest } = await updateSupportRequest(selected.id, { reply, status });
      const action = status === 'resolved' ? 'marked resolved' : status === 'open' ? 'reopened' : 'reply saved';
      const delivery =
        updated.role !== 'guest'
          ? ' — requester notified in-app'
          : emailedGuest
            ? ` — reply emailed to ${updated.email}`
            : ` — email is not configured, so contact the guest directly (${updated.phone || updated.email})`;
      setBanner({ type: emailedGuest || updated.role !== 'guest' ? 'success' : 'warning', text: `${updated.requestId} ${action}${delivery}.` });
      await load();
      if (tab !== 'all' && status && status !== tab) setSelectedId(null);
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err, 'Could not update the request') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full max-w-7xl mx-auto space-y-6 animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-ui-border/20 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-dark tracking-tight">Support Inbox</h1>
          <p className="text-sm text-ui-text font-medium">{openCount} open request{openCount === 1 ? '' : 's'} from citizens, field workers and visitors.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => load()} title="Refresh" className="p-2.5 rounded-xl bg-ui-inputBg hover:bg-brand-lightBlue text-ui-placeholder hover:text-brand-blue border border-ui-border/10">
            <RefreshCw size={14} />
          </button>
          <div className="bg-ui-inputBg/30 p-1 rounded-xl flex gap-1 border border-ui-border/20">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => { setTab(t.id); setSelectedId(null); }}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${tab === t.id ? 'bg-white text-brand-blue shadow-sm' : 'text-ui-placeholder hover:text-brand-dark'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {SOURCES.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => { setSource(s.id); setSelectedId(null); }}
            className={`text-left p-4 rounded-2xl border transition-all ${source === s.id ? 'bg-brand-blue border-brand-blue text-white shadow-md' : 'bg-white border-ui-border/20 text-brand-dark hover:border-brand-blue/30'}`}
          >
            <div className="flex items-center justify-between">
              <s.icon size={16} className={source === s.id ? 'text-white' : 'text-brand-blue'} />
              <span className="text-2xl font-black">{counts[s.id] ?? 0}</span>
            </div>
            <span className={`text-[10px] font-extrabold uppercase tracking-wider ${source === s.id ? 'text-brand-lightBlue' : 'text-ui-placeholder'}`}>
              {s.label} · {tab === 'all' ? 'total' : tab}
            </span>
          </button>
        ))}
      </div>

      {banner && (
        <div role="status" className={`flex justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-bold ${banner.type === 'error' ? 'bg-red-50 border-red-200 text-red-700' : banner.type === 'warning' ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-green-50 border-green-200 text-green-800'}`}>
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss">×</button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-ui-border/20 shadow-sm overflow-hidden">
          {loading ? (
            <p className="p-8 text-center text-xs font-bold text-ui-placeholder">Loading…</p>
          ) : requests.length === 0 ? (
            <div className="p-10 text-center">
              <Inbox size={32} className="mx-auto text-ui-placeholder/50 mb-2" />
              <p className="text-sm font-bold text-brand-dark">No {tab === 'all' ? '' : tab} requests</p>
            </div>
          ) : (
            <ul className="divide-y divide-ui-border/10 max-h-[65vh] overflow-y-auto">
              {requests.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(r.id)}
                    className={`w-full text-left px-5 py-4 hover:bg-ui-inputBg/30 transition-colors ${selectedId === r.id ? 'bg-brand-lightBlue/30' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-brand-dark truncate">{r.subject}</span>
                      <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border shrink-0 ${r.status === 'resolved' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>{r.status}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded border ${r.role === 'worker' ? 'bg-slate-800 text-white border-slate-800' : r.role === 'citizen' ? 'bg-violet-50 text-violet-700 border-violet-200' : 'bg-gray-50 text-gray-600 border-gray-200'}`}>
                        {r.role === 'worker' ? 'Field worker' : r.role === 'guest' ? 'Visitor' : r.role}
                      </span>
                      <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded border ${CATEGORY_STYLE[r.category] || 'bg-brand-lightBlue/40 text-brand-blue border-brand-blue/10'}`}>{r.categoryLabel}</span>
                      {r.details?.urgency && <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded border ${urgencyClass(r.details.urgency)}`}>{r.details.urgency}</span>}
                    </div>
                    <p className="text-[11px] text-ui-placeholder mt-1">
                      {r.name} · {new Date(r.createdAt).toLocaleString()}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="lg:col-span-3 bg-white rounded-2xl border border-ui-border/20 shadow-sm p-6">
          {!selected ? (
            <p className="text-sm text-ui-placeholder text-center py-16">Select a request to read and reply.</p>
          ) : (
            <div className="space-y-5">
              <div>
                <p className="text-[11px] font-mono text-brand-blue">{selected.requestId}</p>
                <h2 className="text-xl font-black text-brand-dark">{selected.subject}</h2>
                <p className="text-xs text-ui-placeholder mt-1">{selected.categoryLabel} · received {new Date(selected.createdAt).toLocaleString()}</p>
              </div>
              <div className="flex flex-wrap gap-4 text-xs font-bold">
                <span className="text-brand-dark">{selected.name} ({selected.role})</span>
                <a href={`mailto:${selected.email}?subject=${encodeURIComponent(`Re: ${selected.subject} [${selected.requestId}]`)}`} className="inline-flex items-center gap-1 text-brand-blue hover:underline">
                  <Mail size={13} /> {selected.email}
                </a>
                {selected.phone && (
                  <a href={`tel:${selected.phone.replace(/\s+/g, '')}`} className="inline-flex items-center gap-1 text-brand-blue hover:underline">
                    <Phone size={13} /> {selected.phone}
                  </a>
                )}
                {selected.ticketId && /^(MCM|MIR)-/.test(selected.ticketId) && (
                  <button type="button" onClick={() => navigate('/admin/audit', { state: { openTicketId: selected.ticketId } })} className="inline-flex items-center gap-1 text-brand-blue hover:underline">
                    <ExternalLink size={13} /> Ticket {selected.ticketId}
                  </button>
                )}
              </div>
              {selected.details && (selected.details.item || selected.details.vehicle) && (
                <div className={`rounded-xl border p-4 grid grid-cols-2 gap-3 text-xs ${CATEGORY_STYLE[selected.category] || ''}`}>
                  <div className="col-span-2 flex items-center gap-2 font-black uppercase text-[10px] tracking-wider">
                    {selected.category === 'fleet' ? <Truck size={14} /> : <Wrench size={14} />}
                    {selected.category === 'fleet' ? 'Fleet operations request' : 'Equipment report'}
                  </div>
                  <div>
                    <span className="block text-[9px] font-black uppercase opacity-70">{selected.category === 'fleet' ? 'Vehicle / machinery' : 'Equipment'}</span>
                    <span className="font-bold">{selected.details.item || selected.details.vehicle}</span>
                  </div>
                  <div>
                    <span className="block text-[9px] font-black uppercase opacity-70">Issue</span>
                    <span className="font-bold">{selected.details.issueLabel || '—'}</span>
                  </div>
                  <div>
                    <span className="block text-[9px] font-black uppercase opacity-70">Urgency</span>
                    <span className="font-bold capitalize">{selected.details.urgency || '—'}</span>
                  </div>
                  {selected.details.location && (
                    <div>
                      <span className="block text-[9px] font-black uppercase opacity-70">Location</span>
                      <span className="font-bold">{selected.details.location}</span>
                    </div>
                  )}
                </div>
              )}
              <p className="text-sm text-brand-dark whitespace-pre-wrap bg-ui-inputBg/30 rounded-xl p-4 border border-ui-border/10">{selected.message}</p>
              <div>
                <label htmlFor="reply" className="block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-1.5">
                  Reply {selected.role === 'guest' ? '(guest — also email them using the link above)' : '(sent to the requester as an in-app notification)'}
                </label>
                <textarea id="reply" rows={4} maxLength={4000} value={reply} onChange={(e) => setReply(e.target.value)} className="w-full bg-ui-inputBg border border-transparent focus:border-brand-blue focus:bg-white rounded-xl px-4 py-3 text-sm outline-none resize-y" placeholder="Write a reply…" />
              </div>
              <div className="flex flex-wrap gap-2">
                {selected.status === 'open' ? (
                  <button type="button" disabled={saving} onClick={() => save('resolved')} className="inline-flex items-center gap-1.5 bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-xs font-bold px-5 py-2.5 rounded-xl">
                    <CheckCircle2 size={14} /> Reply &amp; resolve
                  </button>
                ) : (
                  <button type="button" disabled={saving} onClick={() => save('open')} className="inline-flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-bold px-5 py-2.5 rounded-xl">
                    <RotateCcw size={14} /> Reopen
                  </button>
                )}
                <button type="button" disabled={saving || !reply.trim()} onClick={() => save(undefined)} className="bg-brand-blue hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold px-5 py-2.5 rounded-xl">
                  Save reply only
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
