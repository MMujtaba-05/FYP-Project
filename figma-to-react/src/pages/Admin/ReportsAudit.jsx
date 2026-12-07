import { useState, useMemo, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Search, CheckCircle, RefreshCw, X, FileSpreadsheet, Eye } from 'lucide-react';
import { 
  getTickets,
  STATUS_RESOLVED,
  STATUS_ASSIGNED,
  STATUS_IN_PROGRESS,
  STATUS_DELAYED,
  STATUS_HELP_PENDING,
  TICKETS_UPDATED_EVENT,
  refreshTickets,
  remindWorker,
  respondEscalation,
  resolveTicket,
  reopenTicket,
  deleteTicket,
  isAwaitingCitizenVerification
} from '../../utils/ticketState';
import { handleImageError } from '../../utils/imageUpload';
import { priorityOf } from '../../config/priority';
import { HELP_LABEL, IMPEDIMENT_LABEL, urgencyClass } from '../../config/fieldOps';

// Lookup table to replace massive nested ternary statements for status badges
const STATUS_BADGE_CLASSES = {
  [STATUS_RESOLVED]: 'bg-green-50 text-ui-success border border-green-200',
  [STATUS_IN_PROGRESS]: 'bg-blue-50 text-blue-600 border border-blue-200',
  [STATUS_ASSIGNED]: 'bg-indigo-50 text-indigo-600 border border-indigo-200',
  [STATUS_DELAYED]: 'bg-red-50 text-ui-danger border border-red-200',
  [STATUS_HELP_PENDING]: 'bg-amber-50 text-amber-600 border border-amber-200',
  'AWAITING VERIFICATION': 'bg-teal-50 text-teal-600 border border-teal-200',
  REPORTED: 'bg-gray-50 text-gray-600 border border-gray-200'
};

// One worker escalation with an inline dispatch response box
function EscalationRow({ ticketId, escalation: e }) {
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!reply.trim()) return;
    setBusy(true);
    const ok = await respondEscalation(ticketId, e.id, reply.trim());
    setBusy(false);
    if (ok) setReply('');
  };
  return (
    <div className="rounded-lg border border-ui-border/15 p-3 space-y-1.5 bg-white">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded border ${e.type === 'assistance' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
          {e.type === 'assistance' ? HELP_LABEL[e.category] || 'Help' : 'Impediment'}
        </span>
        <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded border ${urgencyClass(e.urgency)}`}>{e.urgency}</span>
        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded border bg-gray-50 text-gray-600 border-gray-200">{e.status}</span>
        <span className="text-[9px] font-bold text-ui-placeholder ml-auto">{new Date(e.createdAt).toLocaleString()}</span>
      </div>
      <p className="font-extrabold text-brand-dark">
        {e.type === 'assistance' ? `${e.quantity} × ${e.resource}` : `${IMPEDIMENT_LABEL[e.category] || e.resource} · ~${e.expectedDelayHours}h`}
      </p>
      <p className="text-[11px] text-ui-text">{e.reason}</p>
      <p className="text-[10px] text-ui-placeholder font-bold">Raised by {e.raisedByName}</p>
      {e.adminResponse ? (
        <p className="text-[11px] text-indigo-800 bg-indigo-50 rounded px-2 py-1"><strong>Dispatch:</strong> {e.adminResponse}</p>
      ) : (
        e.status !== 'resolved' && (
          <div className="flex gap-2 pt-1">
            <input
              value={reply}
              onChange={(ev) => setReply(ev.target.value)}
              placeholder="e.g. Road roller dispatched, ETA 30 min"
              maxLength={1000}
              className="flex-1 bg-ui-inputBg rounded-lg px-2.5 py-1.5 text-[11px] font-semibold outline-none border border-transparent focus:border-brand-blue"
            />
            <button type="button" onClick={send} disabled={busy || !reply.trim()} className="bg-brand-blue disabled:opacity-50 text-white text-[10px] font-black px-3 rounded-lg">
              {busy ? '…' : 'Respond'}
            </button>
          </div>
        )
      )}
    </div>
  );
}

// RFC 4180 CSV cell: quote when needed and double embedded quotes.
// Text typed by citizens is neutralised so Excel can't run it as a formula (CSV injection,
// e.g. a description starting with "=HYPERLINK(...)").
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Full ticket audit table with tabs for delayed/help-pending cases
// Municipal corporation ke tickets ke details, status audits aur logs table layout me control karta hai
export default function ReportsAudit() {
  // Tab selector status (ALL, DELAYED, HELP)
  const [activeTab, setActiveTab] = useState('ALL');

  // Audit search box input text query state
  const [searchQuery, setSearchQuery] = useState('');

  // Pagination current index page state
  const [currentPage, setCurrentPage] = useState(1);

  // SLA alert banner display toggler state
  const [showAlert, setShowAlert] = useState(true);

  // Right-side detail drawer — stores the ID so the drawer re-renders with live data on every poll
  const [selectedTicketId, setSelectedTicketId] = useState(null);
  const [reminding, setReminding] = useState(false);
  const [reminderNote, setReminderNote] = useState('');
  const location = useLocation();

  // Consolidated ticket store state
  const [rawTickets, setRawTickets] = useState(() => getTickets());

  // Manual refresh pulls fresh data from the API
  const loadTickets = () => {
    refreshTickets();
  };

  // Stay in sync with the store (polling + mutations)
  useEffect(() => {
    const sync = () => setRawTickets(getTickets());
    sync();
    window.addEventListener(TICKETS_UPDATED_EVENT, sync);
    return () => window.removeEventListener(TICKETS_UPDATED_EVENT, sync);
  }, []);

  // Map raw tickets to the table schema; priority is decided by citizens' severity votes
  const tickets = useMemo(() => {
    return rawTickets.map(t => {
      const priority = priorityOf(t);

      return {
        id: t.id,
        citizen: t.citizenName || 'Anonymous',
        citizenId: t.citizenId || null, // null once the citizen deleted their account (no one to warn)
        initials: t.initials || 'A',
        sector: t.location?.split(',')[0] || t.location || 'Mirpur Central',
        category: t.category,
        worker: t.assignedWorker || 'Unassigned',
        status: t.status,
        date: t.reportedDate || '—',
        description: t.description || 'No description provided.',
        location: t.location || '',
        zone: t.municipalZone || '',
        upvotes: t.upvotes || 0,
        rating: t.rating || 0,
        beforePhoto: t.beforePhoto || null,
        afterPhoto: t.afterPhoto || null,
        updates: t.updates || [],
        escalations: t.escalations || [],
        completionProof: t.completionProof || null,
        startCheckIn: t.startCheckIn || null,
        priority
      };
    });
  }, [rawTickets]);

  // Tab specific query filters
  const filteredTickets = useMemo(() => {
    return tickets.filter(ticket => {
      if (activeTab === 'DELAYED' && ticket.status !== STATUS_DELAYED) return false;
      if (activeTab === 'HELP' && ticket.status !== STATUS_HELP_PENDING) return false;
      
      const query = searchQuery.toLowerCase();
      return (
        ticket.id.toLowerCase().includes(query) ||
        ticket.citizen.toLowerCase().includes(query) ||
        ticket.category.toLowerCase().includes(query) ||
        ticket.sector.toLowerCase().includes(query) ||
        ticket.worker.toLowerCase().includes(query) ||
        ticket.status.toLowerCase().includes(query)
      );
    });
  }, [tickets, activeTab, searchQuery]);

  const itemsPerPage = 5;
  const totalPages = Math.ceil(filteredTickets.length / itemsPerPage);

  // Stay on a valid page when the result set shrinks (e.g. tickets resolved during polling)
  useEffect(() => {
    if (currentPage > Math.max(totalPages, 1)) setCurrentPage(Math.max(totalPages, 1));
  }, [currentPage, totalPages]);

  const selectedTicket = selectedTicketId ? tickets.find((t) => t.id === selectedTicketId) || null : null;
  const setSelectedTicket = (t) => setSelectedTicketId(t ? t.id : null);

  // Pagination slices
  const paginatedTickets = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredTickets.slice(start, start + itemsPerPage);
  }, [filteredTickets, currentPage]);

  const handleAction = (ticket) => {
    setReminderNote('');
    setSelectedTicket(ticket);
  };

  // Deep link (e.g. from Support Inbox): open that ticket's detail view
  useEffect(() => {
    const id = location.state?.openTicketId;
    if (!id) return;
    const match = tickets.find((t) => t.id.toUpperCase() === String(id).toUpperCase());
    if (match) setSelectedTicket(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state?.openTicketId, tickets.length]);

  // Notifies the assigned worker and records it in the ticket's audit trail
  const handleSendReminder = async () => {
    if (!selectedTicket) return;
    setReminding(true);
    const updated = await remindWorker(selectedTicket.id);
    setReminding(false);
    if (updated) setReminderNote(`Reminder sent to ${updated.assignedWorker} and logged on ${updated.id}.`);
  };

  // Admin overrides for tickets that would otherwise be stuck
  const [adminBusy, setAdminBusy] = useState(false);
  const awaitingVerification = selectedTicket && isAwaitingCitizenVerification(selectedTicket.status);

  // Citizen unresponsive (or account deleted): close it after reviewing the proof
  const handleAdminClose = async () => {
    const note = window.prompt(
      `Close ${selectedTicket.id} on the citizen's behalf?\n\nThe citizen and worker are notified; no rating is recorded. Optional note for the record:`
    );
    if (note === null) return;
    setAdminBusy(true);
    const updated = await resolveTicket(selectedTicket.id, 0, note.trim());
    setAdminBusy(false);
    if (updated) setReminderNote(`${updated.id} closed and logged in the audit trail.`);
  };

  // Proof doesn't show a proper repair: send it back to the crew
  const handleAdminRework = async () => {
    const reason = window.prompt(`Send ${selectedTicket.id} back for rework? Tell the crew what is wrong:`);
    if (reason === null) return;
    if (!reason.trim()) {
      alert('Please give the crew a reason so they know what to fix.');
      return;
    }
    setAdminBusy(true);
    const updated = await reopenTicket(selectedTicket.id, `Administration: ${reason.trim()}`);
    setAdminBusy(false);
    if (updated) setReminderNote(`${updated.id} sent back — status ${updated.status}.`);
  };

  // Duplicate / out-of-scope / filed by mistake — no penalty for the citizen
  const handleAdminDelete = async () => {
    if (!window.confirm(`Permanently delete ${selectedTicket.id}? Use this for duplicates, out-of-scope reports or reports filed by mistake. The citizen is told, without a warning. This cannot be undone.`)) return;
    setAdminBusy(true);
    const ok = await deleteTicket(selectedTicket.id);
    setAdminBusy(false);
    if (ok) setSelectedTicket(null);
  };

  // Deliberately fake / spam — the reporter gets a warning; 3 in 30 days suspend reporting for 7 days
  const handleAdminSpam = async () => {
    if (!window.confirm(`Remove ${selectedTicket.id} as FAKE / SPAM?\n\nThe citizen receives a warning. After 3 warnings in 30 days their reporting is suspended for 7 days. This cannot be undone.`)) return;
    setAdminBusy(true);
    const result = await deleteTicket(selectedTicket.id, { spam: true });
    setAdminBusy(false);
    if (result) {
      setSelectedTicket(null);
      if (result.message) setReminderNote(result.message);
    }
  };

  const canRemind =
    selectedTicket &&
    selectedTicket.worker !== 'Unassigned' &&
    !['RESOLVED', 'AWAITING VERIFICATION'].includes(selectedTicket.status);

  const delayedCount = tickets.filter(t => t.status === STATUS_DELAYED).length;
  const helpCount = tickets.filter(t => t.status === STATUS_HELP_PENDING).length;
  const resolvedCount = tickets.filter(t => t.status === STATUS_RESOLVED).length;
  const resolutionRate = tickets.length > 0 ? Math.round((resolvedCount / tickets.length) * 100) : 0;

  // Build CSV blob data and trigger auto-download in browser
  const handleExportCSV = () => {
    const headers = ['Ticket ID', 'Citizen', 'Category', 'Assigned Worker', 'Status', 'Date', 'Priority', 'Upvotes', 'Rating', 'Zone', 'Location', 'Description'];
    const rows = tickets.map(t => [
      t.id,
      t.citizen,
      t.category,
      t.worker,
      t.status,
      t.date,
      t.priority,
      t.upvotes,
      t.rating || '',
      t.zone,
      t.location,
      t.description
    ]);
    const csvContent = [headers, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
    // BOM so Excel opens UTF-8 text (e.g. Urdu names) correctly
    const blob = new Blob(['﻿' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `MCMS_Audit_Report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full max-w-7xl mx-auto space-y-8 animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-dark tracking-tight">Audit Console</h1>
          <p className="text-sm text-ui-text font-medium mt-1">Real-time oversight and administrative verification of all municipal activities.</p>
        </div>
        <button 
          onClick={handleExportCSV}
          className="flex items-center gap-2 bg-white hover:bg-ui-inputHover text-brand-blue border border-brand-blue/20 hover:border-brand-blue/40 px-5 py-2.5 rounded-xl font-bold text-xs shadow-sm transition-all"
        >
          <FileSpreadsheet size={14} />
          EXPORT CSV
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-ui-border/20 shadow-sm flex flex-col justify-between">
          <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">DELAYED RESPONSES</span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-brand-dark">{delayedCount.toString().padStart(2, '0')}</span>
            <span className="text-[10px] font-bold text-ui-danger bg-red-50 px-2 py-0.5 rounded-full">Requires Dispatch</span>
          </div>
        </div>
        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-ui-border/20 shadow-sm flex flex-col justify-between">
          <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">HELP REQUESTS PENDING</span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-brand-dark">{helpCount.toString().padStart(2, '0')}</span>
            <span className="text-[10px] font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">High Alert</span>
          </div>
        </div>
        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-ui-border/20 shadow-sm flex flex-col justify-between">
          <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">ACTIVE TRACKED</span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-brand-dark">{(tickets.length - resolvedCount).toString().padStart(2, '0')}</span>
            <span className="text-[10px] font-bold text-brand-blue bg-brand-lightBlue px-2 py-0.5 rounded-full">In Queue/Field</span>
          </div>
        </div>
        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-ui-border/20 shadow-sm flex flex-col justify-between">
          <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">RESOLUTION RATE</span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-brand-dark">{resolutionRate}%</span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${resolutionRate >= 60 ? 'text-ui-success bg-green-50' : resolutionRate >= 30 ? 'text-amber-600 bg-amber-50' : 'text-ui-danger bg-red-50'}`}>
              {resolutionRate >= 60 ? 'On target' : resolutionRate >= 30 ? 'Below target' : 'SLA at risk'}
            </span>
          </div>
        </div>
      </div>

      {showAlert && (
        <div className="bg-[#e9f3ff] border border-brand-blue/10 p-5 rounded-2xl flex items-start gap-4 relative shadow-sm">
          <div className="p-2 bg-white text-brand-blue rounded-xl shrink-0 mt-0.5 shadow-sm">
            <CheckCircle size={18} />
          </div>
          <div className="space-y-1 pr-8">
            <h4 className="text-sm font-black text-brand-dark uppercase tracking-wider">SYSTEM PERFORMANCE - Service Level Monitoring</h4>
            <p className="text-xs text-ui-text font-medium leading-relaxed">
              Global response times are calculated live from citizen and technician updates. High-priority zones require additional worker allocation to meet service level thresholds.
            </p>
          </div>
          <button 
            onClick={() => setShowAlert(false)} 
            className="absolute top-4 right-4 p-1 hover:bg-white/50 rounded-lg text-ui-placeholder hover:text-brand-dark transition-colors"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-ui-border/20 shadow-sm overflow-hidden flex flex-col">
        <div className="p-6 border-b border-ui-border/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-brand-dark">Complaint Audit Log</h2>
            <p className="text-xs text-ui-placeholder font-medium mt-0.5 font-bold">Real-time oversight of all municipal activities</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={loadTickets}
              className="p-2 bg-ui-inputBg hover:bg-ui-inputHover text-ui-placeholder hover:text-brand-dark rounded-xl transition-all border border-ui-border/15"
              title="Refresh Audit Logs"
            >
              <RefreshCw size={14} />
            </button>
            <div className="bg-ui-inputBg/30 p-1 rounded-xl flex gap-1 border border-ui-border/20">
              <button
                onClick={() => { setActiveTab('ALL'); setCurrentPage(1); }}
                className={`px-3.5 py-1.5 rounded-lg text-[10px] font-extrabold tracking-wider uppercase transition-all ${
                  activeTab === 'ALL' ? 'bg-white text-brand-blue shadow-sm' : 'text-ui-placeholder hover:text-brand-dark'
                }`}
              >
                All Categories
              </button>
              <button
                onClick={() => { setActiveTab('DELAYED'); setCurrentPage(1); }}
                className={`px-3.5 py-1.5 rounded-lg text-[10px] font-extrabold tracking-wider uppercase transition-all ${
                  activeTab === 'DELAYED' ? 'bg-white text-ui-danger shadow-sm' : 'text-ui-placeholder hover:text-brand-dark'
                }`}
              >
                Delayed ({delayedCount})
              </button>
              <button
                onClick={() => { setActiveTab('HELP'); setCurrentPage(1); }}
                className={`px-3.5 py-1.5 rounded-lg text-[10px] font-extrabold tracking-wider uppercase transition-all ${
                  activeTab === 'HELP' ? 'bg-white text-amber-600 shadow-sm' : 'text-ui-placeholder hover:text-brand-dark'
                }`}
              >
                Help Pending ({helpCount})
              </button>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ui-placeholder" size={14} />
              <input 
                type="text" 
                placeholder="Search audit logs..." 
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="bg-white border border-ui-border/40 focus:border-brand-blue pl-9 pr-4 py-2 rounded-xl text-xs outline-none transition-all placeholder:text-ui-placeholder font-semibold w-full sm:w-56 shadow-sm"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-ui-inputBg/20 text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase border-b border-ui-border/10">
                <th className="py-4 px-6">Ticket ID</th>
                <th className="py-4 px-6">Citizen</th>
                <th className="py-4 px-6">Category</th>
                <th className="py-4 px-6">Assigned Worker</th>
                <th className="py-4 px-6">Status</th>
                <th className="py-4 px-6">Date</th>
                <th className="py-4 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border/10">
              {paginatedTickets.length > 0 ? (
                paginatedTickets.map((t) => (
                  <tr key={t.id} className="hover:bg-ui-inputBg/10 transition-colors">
                    <td className="py-4 px-6 font-black text-brand-dark text-xs">
                      #{t.id}
                    </td>
                    <td className="py-4 px-6">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-full bg-brand-lightBlue text-brand-blue flex items-center justify-center font-bold text-xs shrink-0 shadow-sm border border-brand-blue/10">
                          {t.initials}
                        </div>
                        <div>
                          <div className="font-extrabold text-brand-dark text-xs">{t.citizen}</div>
                          <div className="text-[10px] text-ui-placeholder font-bold">{t.sector}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-6 text-xs font-bold text-ui-text uppercase">
                      {t.category}
                    </td>
                    <td className="py-4 px-6">
                      {t.worker === 'Unassigned' ? (
                        <span className="text-[10px] font-black text-ui-danger bg-red-50 border border-red-200 px-2 py-0.5 rounded-md tracking-wider">
                          UNASSIGNED
                        </span>
                      ) : (
                        <div className="font-semibold text-brand-dark text-xs">{t.worker}</div>
                      )}
                    </td>
                    <td className="py-4 px-6">
                      <span className={`text-[10px] font-black px-2.5 py-1 rounded-md tracking-wider ${STATUS_BADGE_CLASSES[t.status] || 'bg-amber-50 text-amber-600 border border-amber-200'} ${t.status === STATUS_DELAYED ? 'animate-pulse' : ''}`}>
                        {t.status}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-xs font-semibold text-ui-placeholder">
                      {t.date}
                    </td>
                    <td className="py-4 px-6 text-right">
                      <button 
                        onClick={() => handleAction(t)}
                        className="p-1.5 hover:bg-ui-inputBg/40 text-brand-blue rounded-lg transition-colors inline-flex items-center gap-1.5 text-[10px] font-extrabold tracking-wider"
                      >
                        <Eye size={12} />
                        VIEW
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-xs font-bold text-ui-placeholder">
                    No matching audit records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 0 && (
          <div className="p-4 border-t border-ui-border/10 bg-ui-inputBg/5 flex items-center justify-between">
            <span className="text-[11px] font-extrabold text-ui-placeholder uppercase">
              Showing {(currentPage - 1) * itemsPerPage + 1}-{Math.min(currentPage * itemsPerPage, filteredTickets.length)} of {filteredTickets.length} entries
            </span>
            <div className="flex items-center gap-1">
              {Array.from({ length: totalPages }).map((_, i) => (
                <button
                  key={i}
                  onClick={() => setCurrentPage(i + 1)}
                  className={`w-7 h-7 rounded-lg text-xs font-bold transition-all border ${
                    currentPage === i + 1
                      ? 'bg-brand-blue text-white border-transparent shadow-sm'
                      : 'bg-white text-brand-dark border-ui-border/20 hover:bg-ui-inputHover'
                  }`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {selectedTicket && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex justify-end animate-fade-in">
          <div className="w-full max-w-md bg-white h-full shadow-2xl p-6 flex flex-col justify-between gap-4 animate-slide-left">
            <div className="space-y-6 overflow-y-auto min-h-0 flex-1 pr-1">
              <div className="flex items-center justify-between border-b border-ui-border/10 pb-4">
                <div>
                  <div className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">TICKET DETAILS</div>
                  <h3 className="text-lg font-black text-brand-dark mt-0.5">#{selectedTicket.id}</h3>
                </div>
                <button 
                  onClick={() => setSelectedTicket(null)}
                  className="p-1 hover:bg-ui-inputHover text-ui-placeholder hover:text-brand-dark rounded-lg transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="flex items-center justify-between bg-ui-inputBg/10 p-4 rounded-xl border border-ui-border/10">
                <span className="text-xs font-bold text-ui-text">Current Status</span>
                <span className={`text-[10px] font-black px-2.5 py-1 rounded-md tracking-wider ${STATUS_BADGE_CLASSES[selectedTicket.status] || 'bg-amber-50 text-amber-600 border border-amber-200'}`}>
                  {selectedTicket.status}
                </span>
              </div>
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">Citizen</span>
                    <p className="font-extrabold text-brand-dark">{selectedTicket.citizen}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">Location</span>
                    <p className="font-extrabold text-brand-dark">{selectedTicket.sector}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">Category</span>
                    <p className="font-extrabold text-brand-dark uppercase">{selectedTicket.category}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">Date Submitted</span>
                    <p className="font-extrabold text-brand-dark">{selectedTicket.date}</p>
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">Assigned Crew Member</span>
                  <p className="font-extrabold text-brand-dark">{selectedTicket.worker}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">Description</span>
                  <p className="text-ui-text font-medium leading-relaxed bg-ui-inputBg/10 p-3 rounded-lg border border-ui-border/10">
                    {selectedTicket.description}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">Photo Evidence</span>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { label: 'BEFORE', src: selectedTicket.beforePhoto, empty: 'No photo' },
                      { label: 'AFTER', src: selectedTicket.afterPhoto, empty: 'Awaiting proof' },
                    ].map((p) => (
                      <div key={p.label} className="relative h-28 rounded-lg overflow-hidden border border-ui-border/10 bg-ui-inputBg/10">
                        {p.src ? (
                          <a href={p.src} target="_blank" rel="noreferrer" title="Open full-size photo">
                            <img src={p.src} alt={`${p.label} photo`} onError={handleImageError} className="w-full h-full object-cover" />
                          </a>
                        ) : (
                          <div className="h-full flex items-center justify-center text-[10px] font-bold text-ui-placeholder">{p.empty}</div>
                        )}
                        <span className="absolute top-1.5 left-1.5 text-[9px] font-black bg-white/90 text-brand-dark px-1.5 py-0.5 rounded tracking-wider pointer-events-none">{p.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
                {selectedTicket.completionProof && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">Completion Proof Checks</span>
                    <div className="grid grid-cols-2 gap-2">
                      <div className={`p-2.5 rounded-lg border ${selectedTicket.completionProof.gpsStatus === 'verified' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                        <p className="text-[9px] font-black uppercase">GPS</p>
                        <p className="font-extrabold">{{ verified: 'Verified on site', out_of_range: 'Out of range', unavailable: 'Unavailable' }[selectedTicket.completionProof.gpsStatus]}</p>
                        {selectedTicket.completionProof.gps && <p className="text-[10px] font-bold">{selectedTicket.completionProof.gps.distanceM} m from pin</p>}
                      </div>
                      <div className={`p-2.5 rounded-lg border ${selectedTicket.completionProof.timeStatus === 'synchronized' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                        <p className="text-[9px] font-black uppercase">Timestamp</p>
                        <p className="font-extrabold">{{ synchronized: 'Synchronized', stale: 'Outside session', unknown: 'Unknown' }[selectedTicket.completionProof.timeStatus]}</p>
                        <p className="text-[10px] font-bold">{new Date(selectedTicket.completionProof.submittedAt).toLocaleString()}</p>
                      </div>
                    </div>
                  </div>
                )}
                {selectedTicket.escalations.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">Help Requests & Impediments</span>
                    {[...selectedTicket.escalations].reverse().map((e) => (
                      <EscalationRow key={e.id} ticketId={selectedTicket.id} escalation={e} />
                    ))}
                  </div>
                )}
                {selectedTicket.updates.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">Latest Activity</span>
                    <ul className="space-y-2 bg-ui-inputBg/10 p-3 rounded-lg border border-ui-border/10">
                      {selectedTicket.updates.slice(0, 5).map((u, i) => (
                        <li key={i} className="leading-tight">
                          <p className="font-extrabold text-brand-dark">{u.title}</p>
                          <p className="text-[10px] text-ui-text">{u.desc}</p>
                          <p className="text-[10px] font-bold text-ui-placeholder uppercase">{u.timestamp ? new Date(u.timestamp).toLocaleString() : u.time} · {u.type}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
            {reminderNote && (
              <p role="status" className="text-xs font-bold text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2">{reminderNote}</p>
            )}
            {awaitingVerification && (
              <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3 space-y-2">
                <p className="text-[11px] font-bold text-teal-900">
                  Waiting for the citizen to verify. If they don&apos;t respond (or their account was deleted), review the proof and decide here.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={handleAdminClose} disabled={adminBusy} className="text-[11px] font-black bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white px-3 py-2 rounded-lg">
                    Close on citizen&apos;s behalf
                  </button>
                  <button type="button" onClick={handleAdminRework} disabled={adminBusy} className="text-[11px] font-black bg-white border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 px-3 py-2 rounded-lg">
                    Send back for rework
                  </button>
                </div>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-x-4 gap-y-1">
              <button type="button" onClick={handleAdminDelete} disabled={adminBusy} className="text-[10px] font-black text-red-500 hover:text-red-700 hover:underline disabled:opacity-50">
                Delete (duplicate / mistake)
              </button>
              {selectedTicket.citizenId && (
                <button type="button" onClick={handleAdminSpam} disabled={adminBusy} className="text-[10px] font-black text-red-700 hover:text-red-900 hover:underline disabled:opacity-50">
                  Remove as fake / spam (warn citizen)
                </button>
              )}
            </div>
            <div className="border-t border-ui-border/10 pt-4 flex gap-3">
              <button
                onClick={handleSendReminder}
                disabled={!canRemind || reminding}
                title={canRemind ? 'Notify the assigned worker' : 'Only open tickets with an assigned worker can be reminded'}
                className="flex-1 bg-brand-blue hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs py-3 rounded-xl shadow-sm transition-all"
              >
                {reminding ? 'Sending…' : 'Send Crew Reminder'}
              </button>
              <button 
                onClick={() => setSelectedTicket(null)}
                className="flex-1 bg-ui-inputBg/40 hover:bg-ui-inputBg/70 text-brand-dark font-bold text-xs py-3 rounded-xl transition-all"
              >
                Close View
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
