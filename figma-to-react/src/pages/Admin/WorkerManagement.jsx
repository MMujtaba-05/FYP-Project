import { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { UserPlus, Search, Sparkles, MapPin, Sliders, Check, X, AlertCircle } from 'lucide-react';
import { getWorkers, createWorker, getPendingApprovals, approveWorker } from '../../api/workerService';
import { getErrorMessage } from '../../api/axios';
import { autoAssignTickets, getTickets, refreshTickets, TICKETS_UPDATED_EVENT } from '../../utils/ticketState';
import EditWorkerModal from '../../components/admin/EditWorkerModal';

// Worker roster backed by /api/workers; add-worker and AI dispatch call the server
// Municipal corporation ke workers registry aur dynamic roles list control karta hai
export default function WorkerManagement() {
  const navigate = useNavigate();

  // Active roster tab state (ACTIVE, ARCHIVE)
  const location = useLocation();
  const [activeTab, setActiveTab] = useState(location.state?.tab === 'ARCHIVE' ? 'ARCHIVE' : 'ACTIVE');
  const [archived, setArchived] = useState([]);
  const [restoringId, setRestoringId] = useState(null);

  // Department filter state (ALL, Sanitation, Plumbing, Electrical)
  const [deptFilter, setDeptFilter] = useState('ALL');

  // Search roster queries input text state
  const [searchQuery, setSearchQuery] = useState('');

  // Creation form modal overlay display toggler state
  const [isModalOpen, setIsModalOpen] = useState(false);

  // New worker details form parameters state
  const [newWorker, setNewWorker] = useState({
    name: '',
    email: '',
    id: '',
    dept: 'Sanitation',
    status: 'Active',
    shift: '08:00 - 16:00',
    detail: 'MOBILE PATROL'
  });

  // Workers directory from the database
  const [workers, setWorkers] = useState([]);
  const [summary, setSummary] = useState({ total: 0, onTask: 0, available: 0, away: 0 });
  const [isLoadingRoster, setIsLoadingRoster] = useState(true);
  const [banner, setBanner] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [tickets, setTickets] = useState(() => getTickets());
  const [editing, setEditing] = useState(null); // roster row being managed

  const loadRoster = useCallback(async () => {
    try {
      const data = await getWorkers();
      setWorkers(data.workers);
      setSummary(data.summary);
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err, 'Could not load the worker roster') });
    } finally {
      setIsLoadingRoster(false);
    }
  }, []);

  useEffect(() => {
    const onUpdate = () => setTickets(getTickets());
    window.addEventListener(TICKETS_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(TICKETS_UPDATED_EVENT, onUpdate);
  }, []);

  // Reload the roster (task counts, On Task / Available) whenever active assignments change —
  // e.g. a worker submits proof or another admin dispatches — instead of only on page load.
  const assignmentSignature = useMemo(
    () =>
      tickets
        .filter((t) => t.assignedWorkerId && (t.status === 'ASSIGNED' || t.status === 'IN PROGRESS'))
        .map((t) => `${t.id}:${t.assignedWorkerId}`)
        .sort()
        .join('|'),
    [tickets]
  );
  useEffect(() => {
    loadRoster();
  }, [loadRoster, assignmentSignature]);

  // Archive = rejected worker applications (can be restored)
  const loadArchive = useCallback(async () => {
    try {
      setArchived(await getPendingApprovals('rejected'));
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err, 'Could not load the archive') });
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'ARCHIVE') loadArchive();
  }, [activeTab, loadArchive]);

  const handleRestore = async (app) => {
    setRestoringId(app._id);
    try {
      await approveWorker(app._id);
      setBanner({ type: 'success', text: `${app.name} restored and added to the active roster.` });
      await Promise.all([loadArchive(), loadRoster()]);
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err, 'Could not restore the worker') });
    } finally {
      setRestoringId(null);
    }
  };

  // Resolution rate per municipal zone (live)
  const zoneAnalytics = useMemo(() => {
    const byZone = {};
    tickets.forEach((t) => {
      const z = t.municipalZone || 'Unzoned';
      byZone[z] = byZone[z] || { total: 0, resolved: 0, open: 0 };
      byZone[z].total += 1;
      if (t.status === 'RESOLVED') byZone[z].resolved += 1;
      else byZone[z].open += 1;
    });
    return Object.entries(byZone)
      .map(([zone, v]) => ({ zone, ...v, rate: Math.round((v.resolved / v.total) * 100) }))
      .sort((a, b) => a.zone.localeCompare(b.zone));
  }, [tickets]);

  // Busiest open-ticket zone for the density card
  const densityInsight = useMemo(() => {
    const open = tickets.filter((t) => !['RESOLVED', 'AWAITING VERIFICATION'].includes(t.status));
    const byZone = open.reduce((acc, t) => ({ ...acc, [t.municipalZone]: (acc[t.municipalZone] || 0) + 1 }), {});
    const [zone, count] = Object.entries(byZone).sort((a, b) => b[1] - a[1])[0] || [];
    return { zone, count: count || 0, open: open.length };
  }, [tickets]);

  const atCapacity = workers.filter((w) => w.tasks >= w.maxTasks);
  const deploymentRate = summary.total ? Math.round((summary.onTask / summary.total) * 100) : 0;

  // AI dispatch success toast toggler state
  const [dispatchSuccess, setDispatchSuccess] = useState(false);

  // AI dispatch loader toggler state
  const [isDispatching, setIsDispatching] = useState(false);

  // Submission handler for new worker form details
  const handleAddWorkerSubmit = async (e) => {
    e.preventDefault();
    if (!newWorker.name || !newWorker.email) {
      alert('Please fill out Name and Email.');
      return;
    }
    setIsSaving(true);
    try {
      const res = await createWorker({
        name: newWorker.name,
        email: newWorker.email,
        employeeId: newWorker.id || undefined,
        dept: newWorker.dept,
        shift: newWorker.shift,
        detail: newWorker.detail,
      });
      await loadRoster();
      setBanner({
        type: 'success',
        text: res.temporaryPassword
          ? `${res.worker.name} added (ID ${res.worker.id}). Temporary password: ${res.temporaryPassword}`
          : `${res.worker.name} added to the roster.`,
      });
    } catch (err) {
      alert(getErrorMessage(err, 'Could not add worker'));
      return;
    } finally {
      setIsSaving(false);
    }
    setIsModalOpen(false);
    setNewWorker({
      name: '',
      email: '',
      id: '',
      dept: 'Sanitation',
      status: 'Active',
      shift: '08:00 - 16:00',
      detail: 'MOBILE PATROL'
    });
  };

  // Runs the server auto-assign engine
  const handleInitializeAIQueue = async () => {
    setIsDispatching(true);
    const result = await autoAssignTickets();
    setIsDispatching(false);
    if (!result) return;
    await loadRoster();
    setBanner({
      type: 'success',
      text: `AI dispatch assigned ${result.assignedCount} report${result.assignedCount === 1 ? '' : 's'}${result.remaining ? ` (${result.remaining} waiting for free capacity)` : ''}.`,
    });
    setDispatchSuccess(true);
    setTimeout(() => setDispatchSuccess(false), 3000);
  };

  // Filters roster matching selected division and query strings
  const filteredWorkers = useMemo(() => {
    return workers.filter(w => {
      if (deptFilter !== 'ALL' && w.dept.toLowerCase() !== deptFilter.toLowerCase()) {
        return false;
      }
      const query = searchQuery.toLowerCase();
      return (
        w.name.toLowerCase().includes(query) ||
        w.id.toLowerCase().includes(query) ||
        w.dept.toLowerCase().includes(query)
      );
    });
  }, [workers, deptFilter, searchQuery]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full max-w-7xl mx-auto space-y-8 animate-fade-in relative">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-ui-border/20 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-dark tracking-tight">Worker Management</h1>
          <p className="text-sm text-ui-text font-medium">Manage municipality personnel, schedule shifts, and track operations.</p>
        </div>
        <div className="bg-ui-inputBg/30 p-1 rounded-xl flex gap-1 border border-ui-border/20 self-start">
          <button
            onClick={() => navigate('/admin/approvals')}
            className="px-4 py-2 rounded-lg text-xs font-bold text-ui-placeholder hover:text-brand-dark transition-all"
          >
            Queue
          </button>
          <button
            onClick={() => setActiveTab('ACTIVE')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'ACTIVE' ? 'bg-white text-brand-blue shadow-sm' : 'text-ui-placeholder hover:text-brand-dark'
            }`}
          >
            Active
          </button>
          <button
            onClick={() => setActiveTab('ARCHIVE')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'ARCHIVE' ? 'bg-white text-brand-blue shadow-sm' : 'text-ui-placeholder hover:text-brand-dark'
            }`}
          >
            Archive
          </button>
        </div>
      </div>

      {banner && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-bold ${
            banner.type === 'error' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-green-50 border-green-200 text-green-800'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss"><X size={14} /></button>
        </div>
      )}

      {activeTab === 'ACTIVE' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div className="grid grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-ui-border/20 shadow-sm">
                <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">TOTAL ACTIVE FORCE</span>
                <div className="text-2xl font-black text-brand-dark mt-1">{summary.total}</div>
                <span className="text-[9px] font-bold text-ui-success bg-green-50 px-1.5 py-0.5 rounded-full mt-1 inline-block">Approved field staff</span>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-ui-border/20 shadow-sm">
                <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">ON TASK</span>
                <div className="text-2xl font-black text-brand-blue mt-1">{summary.onTask}</div>
                <span className="text-[9px] font-bold text-ui-placeholder mt-1 inline-block">{deploymentRate}% Deployment Rate</span>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-ui-border/20 shadow-sm">
                <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">AVAILABLE</span>
                <div className="text-2xl font-black text-ui-success mt-1">{summary.available}</div>
                <span className="text-[9px] font-bold text-ui-success bg-green-50 px-1.5 py-0.5 rounded-full mt-1 inline-block">Standby Crew</span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-ui-border/20 shadow-sm overflow-hidden flex flex-col">
              <div className="p-6 border-b border-ui-border/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-black text-brand-dark uppercase tracking-wider">Personnel Directory</h3>
                  <p className="text-[11px] text-ui-placeholder font-medium mt-0.5">Filter by division or search active field agents</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="bg-ui-inputBg/30 p-1 rounded-xl flex flex-wrap gap-0.5 border border-ui-border/20">
                    {['ALL', 'Sanitation', 'Plumbing', 'Electrical', 'Road Works'].map((dept) => (
                      <button
                        key={dept}
                        onClick={() => setDeptFilter(dept)}
                        className={`px-3 py-1 rounded-lg text-[9px] font-extrabold tracking-wider uppercase transition-all ${
                          deptFilter === dept ? 'bg-white text-brand-blue shadow-sm' : 'text-ui-placeholder hover:text-brand-dark'
                        }`}
                      >
                        {dept}
                      </button>
                    ))}
                  </div>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ui-placeholder" size={13} />
                    <input 
                      type="text" 
                      placeholder="Search workers..." 
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="bg-white border border-ui-border/40 focus:border-brand-blue pl-9 pr-4 py-1.5 rounded-xl text-xs outline-none transition-all placeholder:text-ui-placeholder font-semibold w-44 shadow-sm"
                    />
                  </div>
                  <button
                    onClick={() => setIsModalOpen(true)}
                    className="bg-brand-blue hover:bg-blue-800 text-white font-bold text-xs px-3.5 py-1.5 rounded-xl shadow-sm flex items-center gap-1 transition-all"
                  >
                    <UserPlus size={13} />
                    Add Worker
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-ui-inputBg/20 text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase border-b border-ui-border/10">
                      <th className="py-4 px-6">Worker Info</th>
                      <th className="py-4 px-6">Schedule Shift</th>
                      <th className="py-4 px-6">Status</th>
                      <th className="py-4 px-6">Current Activity</th>
                      <th className="py-4 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ui-border/10">
                    {filteredWorkers.length > 0 ? (
                      filteredWorkers.map((w) => (
                        <tr key={w._id} className="hover:bg-ui-inputBg/10 transition-colors">
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-3">
                              <div className="h-8 w-8 rounded-full bg-brand-blue/10 text-brand-blue flex items-center justify-center font-bold text-xs shrink-0 shadow-sm border border-brand-blue/20">
                                {w.initials}
                              </div>
                              <div>
                                <div className="font-extrabold text-brand-dark text-xs">{w.name}</div>
                                <div className="text-[10px] text-ui-placeholder font-bold">ID: {w.id} • {w.dept} Dept.</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-6 text-xs font-bold text-brand-dark">
                            SHIFT: {w.shift}
                          </td>
                          <td className="py-4 px-6">
                            <span className={`text-[9px] font-black px-2 py-0.5 rounded tracking-widest ${
                              w.status === 'Available' 
                                ? 'bg-green-50 text-ui-success border border-green-200' 
                                : w.status === 'On Task' 
                                  ? 'bg-blue-50 text-brand-blue border border-brand-lightBlue' 
                                  : 'bg-amber-50 text-amber-600 border border-amber-200'
                            }`}>
                              {w.status === 'Available' ? 'ACTIVE' : w.status.toUpperCase()}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-xs font-bold text-ui-text">
                            {w.detail}
                            <span className="block text-[10px] text-ui-placeholder">{w.tasks}/{w.maxTasks} tasks</span>
                          </td>
                          <td className="py-4 px-6 text-right">
                            <button
                              type="button"
                              onClick={() => setEditing(w)}
                              className="text-[10px] font-black text-brand-blue bg-brand-lightBlue/50 hover:bg-brand-lightBlue px-3 py-1.5 rounded-lg"
                            >
                              Manage
                            </button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="5" className="py-12 text-center text-xs font-bold text-ui-placeholder">
                          {isLoadingRoster ? 'Loading roster…' : 'No workers match your filter choices.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="bg-white p-6 rounded-2xl border border-ui-border/20 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <MapPin className="text-brand-blue" size={18} />
                <h3 className="text-sm font-black text-brand-dark uppercase tracking-wider">LOCATION DENSITY</h3>
              </div>
              <p className="text-xs text-ui-text font-medium leading-relaxed">
                {densityInsight.zone
                  ? `${densityInsight.open} open tickets city-wide; the densest cluster is ${densityInsight.zone} with ${densityInsight.count}. Consider reallocating personnel there.`
                  : 'No open tickets right now — all reports are resolved or awaiting citizen sign-off.'}
              </p>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-ui-border/20 shadow-sm space-y-4">
              <div>
                <h3 className="text-sm font-black text-brand-dark uppercase tracking-wider flex items-center gap-2">
                  <Sparkles size={16} className="text-brand-blue animate-pulse" />
                  Quick Action
                </h3>
                <span className="text-[10px] text-ui-placeholder font-bold">Automated Dispatch</span>
              </div>
              <p className="text-xs text-ui-text font-medium leading-relaxed">
                Let the AI system distribute and assign the closest available worker based on complaint type and current GPS coordinates.
              </p>
              <button
                onClick={handleInitializeAIQueue}
                disabled={isDispatching}
                className={`w-full font-bold text-xs py-3 rounded-xl shadow-sm transition-all border flex items-center justify-center gap-2 ${
                  dispatchSuccess 
                    ? 'bg-ui-success text-white border-transparent'
                    : 'bg-brand-blue hover:bg-blue-800 text-white border-transparent'
                }`}
              >
                {isDispatching ? (
                  <span className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                ) : dispatchSuccess ? (
                  <Check size={14} />
                ) : null}
                {isDispatching ? 'Initializing AI Queue...' : dispatchSuccess ? 'AI Dispatch Running!' : 'Initialize AI Queue'}
              </button>
            </div>
            <div className="bg-red-50 p-6 rounded-2xl border border-red-100 shadow-sm flex items-start gap-4">
              <AlertCircle className="text-ui-danger shrink-0 mt-0.5" size={18} />
              <div className="space-y-1">
                <span className="text-[10px] font-black text-ui-danger tracking-wider uppercase">SYSTEM ALERT</span>
                <p className="text-xs text-brand-dark font-extrabold leading-tight">
                  {atCapacity.length
                    ? `${atCapacity.length} worker${atCapacity.length === 1 ? ' is' : 's are'} at full task capacity: ${atCapacity.map((w) => w.name).join(', ')}.`
                    : 'No workers are at full task capacity.'}
                </p>
                <button 
                  onClick={() => navigate('/admin/assignments')}
                  className="text-xs font-bold text-ui-danger hover:underline block pt-1.5"
                >
                  Open assignment console
                </button>
              </div>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-ui-border/20 shadow-sm space-y-4">
              <div>
                <h3 className="text-sm font-black text-brand-dark uppercase tracking-wider">Zone Analytics</h3>
                <p className="text-[10px] text-ui-placeholder font-bold">Resolution rate by municipal zone (live)</p>
              </div>
              <div className="space-y-3">
                {zoneAnalytics.length === 0 && <p className="text-xs text-ui-placeholder">No tickets yet.</p>}
                {zoneAnalytics.map((z) => (
                  <div key={z.zone} className="flex justify-between items-center text-xs gap-3">
                    <span className="font-extrabold text-brand-dark truncate">{z.zone.replace(/^Zone \d+ - /, '')}</span>
                    <div className="flex items-center gap-3 font-black shrink-0">
                      <span className="text-brand-dark">{z.rate}%</span>
                      <span className={`text-[10px] ${z.open === 0 ? 'text-ui-success' : z.open >= 3 ? 'text-ui-danger' : 'text-ui-placeholder'}`}>
                        {z.open} open
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-ui-border/20 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-ui-border/10 flex items-center gap-3">
            <Sliders className="text-ui-placeholder" size={18} />
            <div>
              <h3 className="text-sm font-black text-brand-dark uppercase tracking-wider">Archived Applications</h3>
              <p className="text-[11px] text-ui-placeholder font-medium">Rejected worker applications. Restore one to approve it and add the worker to the roster.</p>
            </div>
          </div>
          {archived.length === 0 ? (
            <p className="p-12 text-center text-xs font-bold text-ui-placeholder">No archived applications.</p>
          ) : (
            <ul className="divide-y divide-ui-border/10">
              {archived.map((app) => (
                <li key={app._id} className="px-6 py-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-full bg-ui-inputBg text-brand-dark flex items-center justify-center font-bold text-xs shrink-0">{app.initials}</div>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-brand-dark truncate">{app.name}</p>
                      <p className="text-[10px] text-ui-placeholder font-bold truncate">{app.detailCode} · {app.email} · applied {app.applied}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestore(app)}
                    disabled={restoringId === app._id}
                    className="bg-brand-blue hover:bg-blue-800 disabled:opacity-60 text-white font-black text-[10px] tracking-wider px-3 py-2 rounded-lg uppercase shrink-0"
                  >
                    {restoringId === app._id ? 'Restoring…' : 'Restore & approve'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {editing && (
        <EditWorkerModal
          worker={editing}
          onClose={() => setEditing(null)}
          onSaved={(updated) => {
            setEditing(null);
            setBanner({ type: 'success', text: `${updated.name} updated — ${updated.status}, shift ${updated.shift}, capacity ${updated.maxTasks}.` });
            loadRoster();
          }}
          onRemoved={(message) => {
            setEditing(null);
            setBanner({ type: 'success', text: message });
            loadRoster();
            refreshTickets(); // their open jobs went back to the queue
          }}
        />
      )}

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center animate-fade-in">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl border border-ui-border/20 animate-scale-up space-y-6">
            <div className="flex items-center justify-between border-b border-ui-border/10 pb-3">
              <h3 className="text-base font-black text-brand-dark uppercase tracking-wider">Add New Field Agent</h3>
              <button 
                onClick={() => setIsModalOpen(false)}
                className="p-1 hover:bg-ui-inputHover text-ui-placeholder hover:text-brand-dark rounded-lg transition-colors"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAddWorkerSubmit} className="space-y-4 text-xs font-bold text-ui-text">
              <div className="space-y-1.5">
                <label className="block tracking-wide uppercase text-[10px] text-ui-placeholder">Worker Full Name</label>
                <input 
                  type="text" 
                  required
                  placeholder="e.g. Tariq Mehmood"
                  value={newWorker.name}
                  onChange={(e) => setNewWorker({ ...newWorker, name: e.target.value })}
                  className="w-full bg-ui-inputBg/40 border border-transparent focus:border-brand-blue rounded-xl px-4 py-3 outline-none font-semibold text-brand-dark"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block tracking-wide uppercase text-[10px] text-ui-placeholder">Login Email</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. tariq.mehmood@mcmirpur.gov.pk"
                  value={newWorker.email}
                  onChange={(e) => setNewWorker({ ...newWorker, email: e.target.value })}
                  className="w-full bg-ui-inputBg/40 border border-transparent focus:border-brand-blue rounded-xl px-4 py-3 outline-none font-semibold text-brand-dark"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block tracking-wide uppercase text-[10px] text-ui-placeholder">Worker ID Code (optional — auto-generated)</label>
                <input
                  type="text"
                  placeholder="e.g. MIR-4429"
                  value={newWorker.id}
                  onChange={(e) => setNewWorker({ ...newWorker, id: e.target.value })}
                  className="w-full bg-ui-inputBg/40 border border-transparent focus:border-brand-blue rounded-xl px-4 py-3 outline-none font-semibold text-brand-dark"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block tracking-wide uppercase text-[10px] text-ui-placeholder">Department Division</label>
                  <select 
                    value={newWorker.dept}
                    onChange={(e) => setNewWorker({ ...newWorker, dept: e.target.value })}
                    className="w-full bg-ui-inputBg/40 border border-transparent focus:border-brand-blue rounded-xl px-3 py-3 outline-none font-bold text-brand-dark"
                  >
                    <option value="Sanitation">Sanitation</option>
                    <option value="Plumbing">Plumbing</option>
                    <option value="Electrical">Electrical</option>
                    <option value="Road Works">Road Works</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block tracking-wide uppercase text-[10px] text-ui-placeholder">Shift Hours</label>
                  <select 
                    value={newWorker.shift}
                    onChange={(e) => setNewWorker({ ...newWorker, shift: e.target.value })}
                    className="w-full bg-ui-inputBg/40 border border-transparent focus:border-brand-blue rounded-xl px-3 py-3 outline-none font-bold text-brand-dark"
                  >
                    <option value="08:00 - 16:00">08:00 - 16:00</option>
                    <option value="12:00 - 20:00">12:00 - 20:00</option>
                    <option value="16:00 - 00:00">16:00 - 00:00</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block tracking-wide uppercase text-[10px] text-ui-placeholder">Current Operational Detail</label>
                <input 
                  type="text" 
                  value={newWorker.detail}
                  onChange={(e) => setNewWorker({ ...newWorker, detail: e.target.value })}
                  className="w-full bg-ui-inputBg/40 border border-transparent focus:border-brand-blue rounded-xl px-4 py-3 outline-none font-semibold text-brand-dark"
                />
              </div>
              <div className="border-t border-ui-border/10 pt-4 flex gap-3">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 bg-brand-blue hover:bg-blue-800 disabled:opacity-60 text-white font-bold py-3 rounded-xl transition-all"
                >
                  {isSaving ? 'Saving…' : 'Create Worker Registry'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 bg-ui-inputBg/40 hover:bg-ui-inputBg/70 text-brand-dark py-3 rounded-xl transition-all"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
