import { useState, useMemo, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Sparkles, UserPlus, CheckCircle, Search, RefreshCw } from 'lucide-react';
import { getTickets, assignTicket, autoAssignTickets, refreshTickets, approveClaim, rejectClaim, TICKETS_UPDATED_EVENT } from '../../utils/ticketState';
import { getWorkers } from '../../api/workerService';
import { getErrorMessage } from '../../api/axios';
import { priorityOf, priorityStyle, byPriority } from '../../config/priority';

// Manual + auto worker dispatch console — ties into central ticket store
export default function AssignmentConsole() {
  const navigate = useNavigate();
  const location = useLocation();
  const [activeSubTab, setActiveSubTab] = useState('QUEUE');
  const [autoEngineActive, setAutoEngineActive] = useState(true);
  const [isAutoAssigning, setIsAutoAssigning] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedReportId, setSelectedReportId] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);
  const [toastType, setToastType] = useState('info');

  const [tickets, setTickets] = useState(() => getTickets());
  const [roster, setRoster] = useState([]);
  const [lastAutoRun, setLastAutoRun] = useState(null);

  // Task counts come from the live ticket store (polled every few seconds), so load bars stay
  // current when workers finish jobs or other admins dispatch — not just after this page acts.
  const workers = useMemo(() => {
    const loads = {};
    tickets.forEach((t) => {
      if (t.assignedWorkerId && (t.status === 'ASSIGNED' || t.status === 'IN PROGRESS')) {
        loads[t.assignedWorkerId] = (loads[t.assignedWorkerId] || 0) + 1;
      }
    });
    return roster.map((w) => {
      const tasks = loads[String(w._id)] || 0;
      const status = w.status === 'Away' ? 'Away' : tasks > 0 ? 'On Task' : 'Available';
      return { ...w, tasks, status };
    });
  }, [roster, tickets]);
  const setWorkers = setRoster;

  // Live worker roster with server-computed task loads
  const loadWorkers = async () => {
    try {
      const { workers: roster } = await getWorkers();
      setWorkers(roster);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not load workers'), 'error');
    }
  };

  const loadTickets = () => {
    refreshTickets();
    loadWorkers();
  };

  useEffect(() => {
    loadWorkers();
    const onUpdate = () => setTickets(getTickets());
    onUpdate();
    window.addEventListener(TICKETS_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(TICKETS_UPDATED_EVENT, onUpdate);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only load
  }, []);

  // Deep-link from live map "Dispatch" button pre-selects that ticket
  useEffect(() => {
    if (location.state?.assignIssueId) {
      const allTickets = getTickets();
      const id = location.state.assignIssueId;
      const match = allTickets.find(t => t.id === id || t.id === id.replace('MCM-', 'MIR-'));
      if (match && (match.status === 'REPORTED' || match.status === 'HELP PENDING' || match.status === 'DELAYED')) {
        setSelectedReportId(match.id);
        showToast(`Select a worker to assign "${match.title}"`, 'info');
      } else if (match) {
        showToast(
          `${match.id} is already ${match.status}${match.assignedWorker && match.assignedWorker !== 'Unassigned' ? ` with ${match.assignedWorker}` : ''}. Use the Audit console to send a reminder.`,
          'warning'
        );
      } else {
        showToast(`Ticket ${id} was not found — it may have been deleted.`, 'error');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per deep link
  }, [location.state]);

  const showToast = (msg, type = 'success') => {
    setToastType(type);
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Dispatch queue, ordered by citizen-voted priority (critical first), then most votes
  const unassignedTickets = useMemo(
    () =>
      tickets
        .filter(t => t.status === 'REPORTED' || t.status === 'HELP PENDING' || t.status === 'DELAYED')
        .sort(byPriority),
    [tickets]
  );

  // Auto-assign only dispatches tickets nobody holds and nobody has requested (requests wait for the admin)
  const autoAssignableCount = useMemo(
    () => unassignedTickets.filter((t) => !t.assignedWorkerId && !(t.claimRequests || []).length).length,
    [unassignedTickets]
  );

  // Jobs that field workers asked to take from the live map
  const claimTickets = useMemo(() => unassignedTickets.filter((t) => (t.claimRequests || []).length > 0), [unassignedTickets]);
  const [claimBusy, setClaimBusy] = useState(null);

  const handleApproveClaim = async (ticket, request) => {
    setClaimBusy(`${ticket.id}:${request.workerId}`);
    const updated = await approveClaim(ticket.id, request.workerId);
    setClaimBusy(null);
    if (!updated) return; // reason (e.g. worker at capacity) shown by the store's error toast
    loadWorkers();
    showToast(`Approved — ${ticket.id} is now assigned to ${request.workerName}.`, 'success');
  };

  const handleRejectClaim = async (ticket, request) => {
    const reason = window.prompt(`Decline ${request.workerName}'s request for ${ticket.id}? Optional reason for the worker:`);
    if (reason === null) return;
    setClaimBusy(`${ticket.id}:${request.workerId}`);
    const updated = await rejectClaim(ticket.id, request.workerId, reason.trim());
    setClaimBusy(null);
    if (updated) showToast(`Declined ${request.workerName}'s request for ${ticket.id}.`, 'warning');
  };

  // Drop a selection that another admin (or auto-assign) already dispatched
  useEffect(() => {
    if (selectedReportId && !unassignedTickets.some((t) => t.id === selectedReportId)) setSelectedReportId(null);
  }, [unassignedTickets, selectedReportId]);
  const handleWorkerClick = async (workerId) => {
    if (!selectedReportId) {
      showToast('First select an unassigned report from the list!', 'warning');
      return;
    }

    const report = tickets.find(r => r.id === selectedReportId);
    const worker = workers.find(w => w._id === workerId);
    if (!report || !worker) {
      setSelectedReportId(null);
      showToast('That report or worker is no longer available. The list has been refreshed.', 'warning');
      loadWorkers();
      return;
    }
    if (worker.status === 'Away') {
      showToast(`${worker.name} is marked Away and cannot take new tasks.`, 'warning');
      return;
    }

    // Local capacity check before calling assignTicket
    if (worker.tasks >= worker.maxTasks) {
      showToast(`Cannot assign: ${worker.name} is at full capacity (${worker.tasks}/${worker.maxTasks} Tasks)`, 'error');
      return;
    }

    const assigned = await assignTicket(selectedReportId, worker);
    if (!assigned) return; // error toast shown by the store
    loadWorkers();

    setSelectedReportId(null);
    showToast(`Assigned "${report.title}" to ${worker.name}.`, 'success');
  };
  // Match worker specialty to ticket category first, then any free slot
  // Server-side engine: specialty match first, then least-loaded worker with free capacity
  const handleAutoAssign = async () => {
    if (!autoEngineActive) {
      showToast('Auto-assign engine is paused. Toggle it on to run.', 'warning');
      return;
    }
    setIsAutoAssigning(true);
    const result = await autoAssignTickets();
    setIsAutoAssigning(false);
    if (!result) return;
    setLastAutoRun(new Date());
    loadWorkers();
    const { assignedCount, remaining } = result;
    showToast(
      `AI Engine: ${assignedCount} report${assignedCount !== 1 ? 's' : ''} auto-assigned${remaining ? ` — ${remaining} left (no free capacity)` : ''}.`,
      remaining && !assignedCount ? 'warning' : 'success'
    );
  };

  const filteredReports = useMemo(() => {
    return unassignedTickets.filter(r =>
      r.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (r.location || '').toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [unassignedTickets, searchQuery]);

  const assignedTickets = tickets.filter(t => t.status === 'ASSIGNED' || t.status === 'IN PROGRESS');
  const doneTickets = tickets.filter(t => t.status === 'RESOLVED');
  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full max-w-7xl mx-auto space-y-8 animate-fade-in relative">
      {toastMessage && (
        <div className={`fixed top-20 right-8 z-50 px-5 py-3 rounded-xl shadow-xl flex items-center gap-3 border text-xs font-bold transition-all ${
          toastType === 'error' ? 'bg-red-600 text-white border-red-700' :
          toastType === 'warning' ? 'bg-amber-500 text-white border-amber-600' :
          'bg-brand-dark text-white border-white/10'
        }`}>
          <div className="h-2 w-2 rounded-full bg-white/70 animate-ping" />
          <span>{toastMessage}</span>
          <button onClick={() => setToastMessage(null)} className="ml-2 hover:opacity-80">
            <XIcon />
          </button>
        </div>
      )}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-ui-border/20 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-dark tracking-tight">Admin Assignment Console</h1>
          <p className="text-sm text-ui-text font-medium">Coordinate field resources, assign incidents, and monitor engine dispatch statuses.</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadTickets}
            className="p-2.5 rounded-xl bg-ui-inputBg hover:bg-brand-lightBlue text-ui-placeholder hover:text-brand-blue transition-all border border-ui-border/10"
            title="Refresh"
          >
            <RefreshCw size={14} />
          </button>

          <div className="bg-ui-inputBg/30 p-1 rounded-xl flex gap-1 border border-ui-border/20">
            <button
              onClick={() => setActiveSubTab('QUEUE')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeSubTab === 'QUEUE' ? 'bg-white text-brand-blue shadow-sm' : 'text-ui-placeholder hover:text-brand-dark'
              }`}
            >
              Queue Manager
            </button>
            <button
              onClick={() => setActiveSubTab('METRICS')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeSubTab === 'METRICS' ? 'bg-white text-brand-blue shadow-sm' : 'text-ui-placeholder hover:text-brand-dark'
              }`}
            >
              Efficiency Metrics
            </button>
            <button
              onClick={() => navigate('/admin/audit')}
              className="px-4 py-2 rounded-lg text-xs font-bold text-ui-placeholder hover:text-brand-dark transition-all"
            >
              Audit Logs
            </button>
          </div>
        </div>
      </div>

      {activeSubTab === 'QUEUE' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white p-5 rounded-2xl border border-ui-border/20 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2 w-2">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${autoEngineActive ? 'bg-green-400' : 'bg-red-400'}`} />
                    <span className={`relative inline-flex rounded-full h-2 w-2 ${autoEngineActive ? 'bg-ui-success' : 'bg-ui-danger'}`} />
                  </span>
                  <div>
                    <div className="text-xs font-black text-brand-dark uppercase tracking-wider">AUTO-ASSIGN ENGINE</div>
                    <div className="text-[10px] text-ui-placeholder font-bold">{lastAutoRun ? `Last run: ${lastAutoRun.toLocaleTimeString()}` : 'Not run this session'}</div>
                  </div>
                </div>
                
                <button
                  onClick={() => setAutoEngineActive(!autoEngineActive)}
                  className={`w-10 h-5 rounded-full p-0.5 transition-colors duration-200 outline-none ${
                    autoEngineActive ? 'bg-brand-blue' : 'bg-ui-border'
                  }`}
                >
                  <div className={`bg-white w-4 h-4 rounded-full shadow transition-transform duration-200 ${
                    autoEngineActive ? 'translate-x-5' : 'translate-x-0'
                  }`} />
                </button>
              </div>
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <div className="relative flex-1 sm:flex-initial">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ui-placeholder" size={14} />
                  <input
                    type="text"
                    placeholder="Quick search Case ID..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="bg-white border border-ui-border/40 focus:border-brand-blue pl-9 pr-4 py-2 rounded-xl text-xs outline-none transition-all placeholder:text-ui-placeholder font-semibold w-full sm:w-48 shadow-sm"
                  />
                </div>

                <button
                  onClick={handleAutoAssign}
                  disabled={isAutoAssigning || autoAssignableCount === 0}
                  title="Dispatches unassigned reports. Escalated jobs (help pending / delayed) keep their worker — reassign those manually."
                  className="bg-brand-blue hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-xs px-4 py-2 rounded-xl shadow-sm hover:shadow flex items-center gap-1.5 transition-all shrink-0"
                >
                  {isAutoAssigning ? (
                    <span className="h-3 w-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Sparkles size={13} />
                  )}
                  {isAutoAssigning ? 'Running...' : `Auto-Assign (${autoAssignableCount})`}
                </button>
              </div>
            </div>
            {claimTickets.length > 0 && (
              <div className="bg-sky-50/70 border border-sky-200 rounded-2xl p-5 space-y-3">
                <div>
                  <h3 className="text-xs font-black text-sky-900 tracking-wider uppercase">
                    Worker job requests ({claimTickets.reduce((n, t) => n + t.claimRequests.length, 0)})
                  </h3>
                  <p className="text-[11px] text-sky-900/80 font-semibold">
                    Field workers asked to take these jobs from the live map. Approve one to assign it; the others are told automatically.
                  </p>
                </div>
                {claimTickets.map((t) => (
                  <div key={t.id} className="bg-white rounded-xl border border-sky-100 p-3 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-[9px] font-black px-2 py-0.5 rounded border ${priorityStyle(t).chip}`}>{priorityOf(t)}</span>
                      <span className="text-[10px] font-mono font-black text-brand-blue">{t.id}</span>
                      <span className="text-xs font-bold text-brand-dark truncate">{t.title}</span>
                    </div>
                    {t.claimRequests.map((c) => {
                      const w = workers.find((x) => String(x._id) === c.workerId);
                      const busy = claimBusy === `${t.id}:${c.workerId}`;
                      return (
                        <div key={c.workerId} className="flex flex-wrap items-center justify-between gap-2 border-t border-ui-border/10 pt-2">
                          <div className="min-w-0">
                            <p className="text-xs font-black text-brand-dark">
                              {c.workerName}
                              {w && (
                                <span className="text-[10px] font-bold text-ui-placeholder">
                                  {' '}· {w.specialty} · {w.tasks}/{w.maxTasks} tasks{w.specialty === t.category ? ' · specialty match' : ''}
                                </span>
                              )}
                            </p>
                            <p className="text-[10px] text-ui-placeholder font-semibold">
                              Requested {new Date(c.at).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}
                              {c.note && <span className="text-ui-text"> — “{c.note}”</span>}
                            </p>
                          </div>
                          <div className="flex gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleApproveClaim(t, c)}
                              className="text-[10px] font-black bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white px-3 py-1.5 rounded-lg"
                            >
                              {busy ? '…' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRejectClaim(t, c)}
                              className="text-[10px] font-black bg-white border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 px-3 py-1.5 rounded-lg"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-4">
              <h3 className="text-xs font-black text-ui-placeholder tracking-wider uppercase">
                Unassigned Reports ({unassignedTickets.length} pending) · most critical first
              </h3>

              {filteredReports.length > 0 ? (
                filteredReports.map((report) => {
                  const isSelected = selectedReportId === report.id;
                  const priorityLabel = priorityOf(report);
                  const priorityChip = `border ${priorityStyle(report).chip}`;
                  return (
                    <div
                      key={report.id}
                      onClick={() => {
                        setSelectedReportId(isSelected ? null : report.id);
                        if (!isSelected) showToast(`Selected "${report.title}". Choose a worker below.`, 'info');
                      }}
                      className={`p-5 bg-white rounded-2xl border transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between gap-4 ${
                        isSelected
                          ? 'border-brand-blue ring-2 ring-brand-blue/10 shadow-md scale-[1.01]'
                          : 'border-ui-border/20 hover:border-ui-border/55 shadow-sm hover:shadow'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={`text-[9px] font-black px-2 py-0.5 rounded tracking-widest ${priorityChip}`}>
                            {priorityLabel} #{report.id}
                          </span>
                          <span className="text-[10px] text-ui-placeholder font-bold">{report.reportedDate}</span>
                        </div>
                        <span className="text-[10px] font-extrabold text-brand-blue bg-brand-lightBlue/40 px-2 py-0.5 rounded-full">
                          {report.category}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <h4 className="text-sm font-black text-brand-dark">{report.title}</h4>
                        <p className="text-xs text-ui-text font-medium leading-relaxed">{report.description}</p>
                      </div>

                      <div className="flex justify-between items-center text-[10px] font-bold text-ui-placeholder pt-2 border-t border-ui-border/5">
                        <span><strong className="text-brand-dark">{report.location}</strong></span>
                        <span>{report.upvotes} upvotes</span>
                        {isSelected && (
                          <span className="text-brand-blue flex items-center gap-1 font-extrabold">
                            <span className="h-1.5 w-1.5 bg-brand-blue rounded-full animate-ping" />
                            AWAITING WORKER
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="bg-white p-12 rounded-2xl border border-ui-border/20 shadow-sm text-center">
                  <CheckCircle size={40} className="text-green-400 mx-auto mb-3 stroke-[1.5]" />
                  <div className="text-sm font-bold text-brand-dark">
                    {unassignedTickets.length === 0
                      ? 'All reports have been assigned to field personnel!'
                      : 'No reports match your search.'}
                  </div>
                  {unassignedTickets.length === 0 && (
                    <p className="text-xs text-ui-placeholder mt-1">Great job! The queue is clear.</p>
                  )}
                </div>
              )}
            </div>
          </div>
          {/* Sized to its content (no stretched white space) and sticky on desktop, so workers stay in
              view while you scroll the queue; a long roster scrolls inside the card */}
          <div className="lg:self-start lg:sticky lg:top-4">
            <div className="bg-white p-4 sm:p-6 rounded-2xl border border-ui-border/20 shadow-sm flex flex-col gap-5 lg:max-h-[calc(100vh-7rem)]">
              <div className="flex justify-between items-center border-b border-ui-border/10 pb-4">
                <div>
                  <h3 className="text-sm font-black text-brand-dark uppercase tracking-wider">Active Workers</h3>
                  <p className="text-[11px] text-ui-placeholder font-bold mt-0.5">{workers.filter(w => w.tasks < w.maxTasks).length} agents available for dispatch</p>
                </div>
                <button
                  onClick={() => navigate('/admin/approvals')}
                  className="bg-brand-blue/5 hover:bg-brand-blue/10 text-brand-blue p-2 rounded-xl transition-colors shrink-0 flex items-center gap-1.5 text-[10px] font-extrabold tracking-wider"
                >
                  <UserPlus size={12} />
                  RECRUIT
                </button>
              </div>

              <div className="space-y-3 lg:overflow-y-auto lg:min-h-0 lg:-mr-2 lg:pr-2">
                {workers.length === 0 && <p className="text-xs text-ui-placeholder font-semibold">Loading workers…</p>}
                {workers.map((w) => {
                  const hasTasksLeft = w.tasks < w.maxTasks;
                  const loadPct = Math.round((w.tasks / w.maxTasks) * 100);
                  return (
                    <div
                      key={w._id}
                      onClick={() => handleWorkerClick(w._id)}
                      className={`p-4 rounded-xl border transition-all flex flex-col gap-2 ${
                        selectedReportId
                          ? hasTasksLeft
                            ? 'border-brand-blue/30 bg-brand-lightBlue/10 hover:bg-brand-lightBlue/30 hover:scale-[1.02] cursor-pointer'
                            : 'border-ui-border/20 opacity-50 cursor-not-allowed'
                          : 'border-ui-border/10 hover:border-ui-border/30 cursor-default'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-brand-dark text-xs">{w.name}</span>
                            <span className={`w-1.5 h-1.5 rounded-full ${w.status === 'Available' ? 'bg-ui-success' : w.status === 'Away' ? 'bg-ui-border' : 'bg-amber-500'}`} />
                          </div>
                          <p className="text-[10px] text-ui-placeholder font-bold">{w.role}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className={`text-[11px] font-black ${w.tasks >= w.maxTasks ? 'text-ui-danger' : 'text-brand-dark'}`}>
                            {w.tasks}/{w.maxTasks}
                          </span>
                          <p className="text-[9px] text-ui-placeholder font-semibold">{w.status}</p>
                        </div>
                      </div>
                      <div className="w-full h-1.5 bg-ui-inputBg rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            loadPct >= 100 ? 'bg-red-500' : loadPct >= 75 ? 'bg-amber-500' : 'bg-green-500'
                          }`}
                          style={{ width: `${loadPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {selectedReportId && (
                <div className="p-3 bg-brand-blue/5 border border-brand-blue/10 rounded-xl text-center text-[11px] font-bold text-brand-blue animate-pulse">
                  Click on an available worker above to dispatch them.
                </div>
              )}
            </div>
          </div>

        </div>
      ) : (
        /* Efficiency Metrics view */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-3 grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Total Reports', val: tickets.length, color: 'text-brand-blue bg-brand-lightBlue/40', border: 'border-brand-blue/10' },
              { label: 'Unassigned', val: unassignedTickets.length, color: 'text-red-600 bg-red-50', border: 'border-red-100' },
              { label: 'In Progress', val: assignedTickets.length, color: 'text-amber-700 bg-amber-50', border: 'border-amber-100' },
              { label: 'Resolved', val: doneTickets.length, color: 'text-green-700 bg-green-50', border: 'border-green-100' },
            ].map(s => (
              <div key={s.label} className={`bg-white p-5 rounded-2xl border ${s.border} shadow-sm`}>
                <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md ${s.color}`}>{s.label}</span>
                <p className="text-3xl font-black text-brand-dark mt-2">{s.val}</p>
              </div>
            ))}
          </div>

          <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-ui-border/20 shadow-sm space-y-4">
            <h3 className="text-base font-black text-brand-dark">Worker Operational Loading</h3>
            <p className="text-xs text-ui-placeholder font-medium">Task occupancy and capacity ratio across municipal units</p>
            <div className="space-y-3">
              {workers.map(w => {
                const pct = Math.round((w.tasks / w.maxTasks) * 100);
                return (
                  <div key={w._id} className="space-y-1">
                    <div className="flex justify-between text-[10px] font-bold">
                      <span className="text-brand-dark">{w.name}</span>
                      <span className={pct >= 100 ? 'text-red-600' : pct >= 75 ? 'text-amber-600' : 'text-green-600'}>{pct}% loaded</span>
                    </div>
                    <div className="w-full h-2 bg-ui-inputBg rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${pct >= 100 ? 'bg-red-500' : pct >= 75 ? 'bg-amber-500' : 'bg-green-500'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-ui-border/20 shadow-sm space-y-4">
            <h3 className="text-base font-black text-brand-dark">Resolution Rate</h3>
            <p className="text-xs text-ui-placeholder font-medium">Percentage of total reports fully resolved</p>
            <div className="flex items-center justify-center py-6">
              <div className="relative w-32 h-32">
                <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                  <circle cx="60" cy="60" r="50" fill="none" stroke="#f0f4ff" strokeWidth="12" />
                  <circle
                    cx="60" cy="60" r="50" fill="none" stroke="#003178" strokeWidth="12"
                    strokeDasharray={`${2 * Math.PI * 50 * (doneTickets.length / Math.max(tickets.length, 1))} ${2 * Math.PI * 50}`}
                    strokeLinecap="round"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-black text-brand-dark">
                    {tickets.length > 0 ? Math.round((doneTickets.length / tickets.length) * 100) : 0}%
                  </span>
                  <span className="text-[9px] font-bold text-ui-placeholder uppercase tracking-wider">Resolved</span>
                </div>
              </div>
            </div>
          </div>

        </div>
      )}
    </div>
  );
}

function XIcon() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}
