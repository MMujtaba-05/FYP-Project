import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { 
  MapPin, 
  ThumbsUp, 
  Clock, 
  Play, 
  Navigation, 
  FileText, 
  CheckCircle,
  ExternalLink,
  RefreshCw
} from 'lucide-react';
import { 
  getTickets, 
  requestClaim,
  TICKETS_UPDATED_EVENT,
  STATUS_ASSIGNED,
  STATUS_IN_PROGRESS,
  STATUS_AWAITING_VERIFICATION,
  STATUS_RESOLVED,
  STATUS_HELP_PENDING,
  STATUS_DELAYED,
  isAssignedToMe,
  refreshTickets
} from '../../utils/ticketState';
import { canWorkerClaimFromMap } from '../../utils/liveMapHelpers';
import { priorityOf, priorityStyle, byPriority } from '../../config/priority';
import useDevicePosition from '../../hooks/useDevicePosition';
import { distanceMeters, formatDistance, toLatLng } from '../../utils/geo';
import FieldRequestModal from '../../components/worker/FieldRequestModal';

// Remaining time in today's shift from the roster shift string ('08:00 - 16:00') and clock-in state
const shiftRemaining = (user) => {
  const wd = user?.workerDetails;
  if (!wd?.shiftStartedAt) return { label: 'OFF SHIFT', sub: 'Clock in from the Overview page' };
  const [, end] = String(wd.shift || '08:00 - 16:00').split('-').map((s) => s.trim());
  const [h, m] = (end || '16:00').split(':').map(Number);
  const endAt = new Date();
  endAt.setHours(h, m || 0, 0, 0);
  const mins = Math.round((endAt - Date.now()) / 60000);
  if (mins <= 0) return { label: 'OVERTIME', sub: `Shift ended at ${end}` };
  return { label: `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`, sub: `Shift ${wd.shift} · ends ${end}` };
};

// Tabbed task inbox — new, in progress, completed
// Worker ke assigned aur active tasks ko list ke roop me tab layout me dikhata hai
export default function TaskList() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = (searchParams.get('q') || '').trim().toLowerCase();
  // Header search (?q=) narrows every tab
  const matchesQuery = (t) =>
    !query || [t.id, t.title, t.location, t.category, t.municipalZone].some((v) => String(v || '').toLowerCase().includes(query));

  const device = useDevicePosition({ share: true });
  const awayFrom = (t) => {
    const [lat, lng] = toLatLng(t.coordinates);
    return formatDistance(distanceMeters(device.origin, { lat, lng }));
  };
  const [fleetOpen, setFleetOpen] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 60000);
    return () => clearInterval(t);
  }, []);
  const remaining = shiftRemaining(user);

  // Active tab selection (new, progress, completed)
  const [activeTab, setActiveTab] = useState('new');

  // Consolidated tickets list state
  const [tickets, setTickets] = useState(() => getTickets());

  // Toast status alert box state
  const [toast, setToast] = useState(null);

  // Tickets refresh load helper function
  const loadTickets = () => {
    setTickets(getTickets());
  };

  // Live polling updates keep tasks queue updated
  useEffect(() => {
    loadTickets();
    const refresh = () => loadTickets();
    window.addEventListener(TICKETS_UPDATED_EVENT, refresh);
    return () => window.removeEventListener(TICKETS_UPDATED_EVENT, refresh);
  }, []);

  // Show notification banner
  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // New queue: my assigned work + claimable unassigned reports
  const newTasks = tickets.filter(matchesQuery).filter((t) => {
    if (isAssignedToMe(t)) {
      return [STATUS_ASSIGNED, STATUS_HELP_PENDING, STATUS_DELAYED].includes(t.status);
    }
    return canWorkerClaimFromMap(t);
  });
  const inProgressTasks = tickets.filter(matchesQuery).filter(
    (t) => isAssignedToMe(t) && t.status === STATUS_IN_PROGRESS
  );
  const completedTasks = tickets.filter(matchesQuery).filter(
    (t) =>
      isAssignedToMe(t) &&
      (t.status === STATUS_AWAITING_VERIFICATION || t.status === STATUS_RESOLVED)
  );

  // Spotlight the most serious job (priority decided by citizens' severity votes)
  const urgentTask = [...newTasks].sort(byPriority)[0] || null;
  const queuedTasks = newTasks.filter(t => t !== urgentTask);

  // Own task → open the field view (route, safety gear, GPS check-in).
  // Open job → request it; administration approves before it becomes ours.
  const handleStartTask = async (ticketId) => {
    const ticket = tickets.find((t) => t.id === ticketId);
    if (ticket && !isAssignedToMe(ticket)) {
      if (ticket.myClaimPending) {
        showToast(`Your request for ${ticketId} is awaiting admin approval.`);
        return;
      }
      const requested = await requestClaim(ticketId);
      if (requested) showToast(`Request for ${ticketId} sent — you'll be notified when administration approves it.`);
      return;
    }
    navigate('/worker/action', { state: { ticketId } });
  };

  // Completion proof redirect to action panel
  const handleSubmitProof = (ticketId) => {
    navigate('/worker/action', { state: { ticketId } });
    showToast('Upload after-work photo in Action View to send for citizen verification.');
  };

  // Priority badge — decided by citizens' severity votes
  const priorityColor = (t) => priorityStyle(t).chip;
  const priorityLabel = (t) => (t.myClaimPending && !isAssignedToMe(t) ? `${priorityOf(t)} · REQUESTED` : priorityOf(t));

  return (
    <div className="flex-1 w-full bg-brand-bg min-h-full overflow-y-auto px-4 py-6 sm:px-8">
      {toast && (
        <div className={`fixed top-20 right-6 z-50 flex items-center gap-3 px-5 py-3 rounded-xl shadow-xl border text-xs font-bold transition-all ${
          toast.type === 'error' 
            ? 'bg-red-600 text-white border-red-700' 
            : 'bg-brand-dark text-white border-white/10'
        }`}>
          <span className="h-2 w-2 rounded-full bg-green-400 animate-ping" />
          {toast.msg}
        </div>
      )}

      <div className="max-w-[1300px] mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-white border border-ui-border/20 rounded-2xl p-5 shadow-sm">
          <div>
            <h1 className="text-xl font-black text-brand-dark tracking-tight">Field Operations</h1>
            <p className="text-xs text-ui-placeholder font-bold flex items-center gap-1.5 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-brand-blue" />
              <span>{user?.workerDetails?.department || 'Field'} division · Mirpur, AJK</span>
            </p>
            {query && (
              <p className="text-[11px] font-bold text-brand-blue mt-1.5 flex items-center gap-2">
                Showing results for &ldquo;{searchParams.get('q')}&rdquo;
                <button type="button" onClick={() => setSearchParams({})} className="underline text-ui-placeholder hover:text-brand-dark">
                  Clear
                </button>
              </p>
            )}
          </div>
          <div className="flex items-center gap-3 mt-4 sm:mt-0 pt-4 sm:pt-0 border-t sm:border-t-0 border-ui-border/10">
            <button
              onClick={refreshTickets}
              className="p-2 rounded-xl bg-ui-inputBg hover:bg-brand-lightBlue text-ui-placeholder hover:text-brand-blue transition-all"
              title="Refresh tasks"
            >
              <RefreshCw size={14} />
            </button>
            <div className="text-right">
              <p className="text-xs font-black text-brand-dark">{user?.name}</p>
              <p className="text-[10px] text-ui-placeholder font-extrabold uppercase tracking-wide">{user?.title || 'Field Technician'}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-brand-blue text-white flex items-center justify-center font-bold text-sm shadow-md">
              {user?.initials}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between bg-white border border-ui-border/20 rounded-2xl p-2 shadow-sm">
          <div className="flex gap-1 sm:gap-1.5 flex-1 sm:max-w-md">
            <button
              onClick={() => setActiveTab('new')}
              className={`flex-1 min-w-0 whitespace-nowrap py-2 sm:py-2.5 px-1.5 sm:px-4 rounded-xl text-[10px] sm:text-xs font-black tracking-wide sm:tracking-wider transition-all flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 ${
                activeTab === 'new'
                  ? 'bg-[#00173b] text-white shadow-sm'
                  : 'text-ui-placeholder hover:bg-ui-inputBg/30 hover:text-brand-dark'
              }`}
            >
              <span>NEW TASKS</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-extrabold ${
                activeTab === 'new' ? 'bg-white/10 text-white' : 'bg-ui-inputBg text-brand-dark'
              }`}>
                {newTasks.length}
              </span>
            </button>
            <button
              onClick={() => setActiveTab('progress')}
              className={`flex-1 min-w-0 whitespace-nowrap py-2 sm:py-2.5 px-1.5 sm:px-4 rounded-xl text-[10px] sm:text-xs font-black tracking-wide sm:tracking-wider transition-all flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 ${
                activeTab === 'progress'
                  ? 'bg-[#00173b] text-white shadow-sm'
                  : 'text-ui-placeholder hover:bg-ui-inputBg/30 hover:text-brand-dark'
              }`}
            >
              <span>IN PROGRESS</span>
              {inProgressTasks.length > 0 && (
                <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-extrabold ${
                  activeTab === 'progress' ? 'bg-white/10 text-white' : 'bg-amber-100 text-amber-700'
                }`}>{inProgressTasks.length}</span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('completed')}
              className={`flex-1 min-w-0 whitespace-nowrap py-2 sm:py-2.5 px-1.5 sm:px-4 rounded-xl text-[10px] sm:text-xs font-black tracking-wide sm:tracking-wider transition-all flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 ${
                activeTab === 'completed'
                  ? 'bg-[#00173b] text-white shadow-sm'
                  : 'text-ui-placeholder hover:bg-ui-inputBg/30 hover:text-brand-dark'
              }`}
            >
              <span>COMPLETED</span>
              {completedTasks.length > 0 && (
                <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-extrabold ${
                  activeTab === 'completed' ? 'bg-white/10 text-white' : 'bg-green-100 text-green-700'
                }`}>{completedTasks.length}</span>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-8 space-y-6">
            {activeTab === 'new' && (
              <>
                {newTasks.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-ui-border/20 p-12 text-center shadow-sm flex flex-col items-center gap-4">
                    <CheckCircle size={48} className="text-green-400 stroke-[1.5]" />
                    <div>
                      <h3 className="font-bold text-brand-dark text-sm">All caught up!</h3>
                      <p className="text-xs text-ui-placeholder mt-1">No new tasks in your queue right now.</p>
                    </div>
                  </div>
                ) : (
                  <>
                    {urgentTask && (
                      <div className="bg-white border-2 border-red-200/80 rounded-3xl p-6 shadow-sm relative overflow-hidden flex flex-col justify-between group transition-all hover:border-red-300">
                        <div className="absolute right-0 top-0">
                          <div className="bg-red-600 text-white font-extrabold text-[9px] tracking-widest px-4 py-1.5 rounded-bl-2xl uppercase">
                            {priorityLabel(urgentTask)}
                          </div>
                        </div>
                        <div className="space-y-4">
                          <div className="space-y-1">
                            <span className="text-[10px] font-black text-red-600 font-mono tracking-wider">{urgentTask.id}</span>
                            <h2 className="text-xl font-black text-brand-dark group-hover:text-brand-blue transition-colors leading-tight">
                              {urgentTask.title}
                            </h2>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ui-placeholder font-semibold pt-1">
                              <span className="flex items-center gap-1">
                                <MapPin size={13} className="text-brand-blue shrink-0" />
                                <span>{urgentTask.location}</span>
                              </span>
                              <span className="hidden sm:block w-1.5 h-1.5 rounded-full bg-ui-border/60" />
                              <span className="flex items-center gap-1.5">
                                <ThumbsUp size={12} className="text-brand-blue" />
                                <span>{urgentTask.upvotes} citizen vote{urgentTask.upvotes === 1 ? '' : 's'}</span>
                              </span>
                              <span className="hidden sm:block w-1.5 h-1.5 rounded-full bg-ui-border/60" />
                              <span className="flex items-center gap-1">
                                <Navigation size={12} className="text-brand-blue" />
                                <span>{awayFrom(urgentTask)} {device.origin.kind === 'gps' ? 'away' : 'from depot'}</span>
                              </span>
                            </div>
                          </div>
                          <p className="text-xs text-ui-text leading-relaxed font-medium">
                            {urgentTask.description}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 pt-6 border-t border-ui-border/10 mt-6">
                          <button
                            onClick={() => handleStartTask(urgentTask.id)}
                            className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-5 py-3 rounded-xl transition-all shadow-md active:scale-[0.97] flex items-center gap-2"
                          >
                            <Play size={12} className="fill-white" />
                            <span>{isAssignedToMe(urgentTask) ? 'Start Task' : urgentTask.myClaimPending ? 'Awaiting approval' : 'Request this job'}</span>
                          </button>
                          <button
                            onClick={() => navigate('/worker/action', { state: { ticketId: urgentTask.id } })}
                            className="bg-ui-inputBg/50 hover:bg-ui-inputBg text-brand-dark font-bold text-xs px-5 py-3 rounded-xl transition-all active:scale-[0.97] flex items-center gap-2"
                          >
                            <Navigation size={12} className="text-brand-blue" />
                            <span>View Details</span>
                          </button>
                        </div>
                      </div>
                    )}
                    {queuedTasks.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {queuedTasks.map(task => (
                          <div key={task.id} className="bg-white border border-ui-border/20 rounded-2xl p-5 shadow-sm flex flex-col justify-between hover:border-brand-blue/30 transition-all">
                            <div className="space-y-3">
                              <div className="flex items-center justify-between">
                                <span className="text-[9px] font-black text-ui-placeholder font-mono">{task.id}</span>
                                <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded border tracking-wider uppercase ${priorityColor(task)}`}>
                                  {priorityLabel(task)}
                                </span>
                              </div>
                              <div className="space-y-1">
                                <h3 className="text-sm font-bold text-brand-dark">{task.title}</h3>
                                <p className="text-xs text-ui-text leading-relaxed font-medium line-clamp-3">
                                  {task.description}
                                </p>
                              </div>
                            </div>
                            <div className="pt-4 border-t border-ui-border/10 mt-4 flex items-center justify-between">
                              <div className="flex flex-col text-[10px] text-ui-placeholder font-semibold">
                                <span className="flex items-center gap-1">
                                  <MapPin size={11} className="text-brand-blue shrink-0" />
                                  <span className="truncate max-w-[120px]">{task.location}</span>
                                </span>
                                <span className="mt-0.5">{task.upvotes} vote{task.upvotes === 1 ? '' : 's'} · {awayFrom(task)} {device.origin.kind === 'gps' ? 'away' : 'from depot'}</span>
                              </div>
                              <button 
                                onClick={() => navigate('/worker/action', { state: { ticketId: task.id } })}
                                className="bg-brand-lightBlue/60 hover:bg-brand-lightBlue text-brand-blue text-xs font-bold px-4 py-2 rounded-xl transition-all"
                              >
                                View Details
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {activeTab === 'progress' && (
              <div className="space-y-6">
                {inProgressTasks.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-ui-border/20 p-12 text-center shadow-sm flex flex-col items-center gap-4">
                    <Clock size={48} className="text-brand-blue stroke-[1.5]" />
                    <div>
                      <h3 className="font-bold text-brand-dark text-sm">No active tasks</h3>
                      <p className="text-xs text-ui-placeholder mt-1">Start a task from the New Tasks tab to see it here.</p>
                    </div>
                  </div>
                ) : (
                  inProgressTasks.map(task => (
                    <div key={task.id} className="bg-white border-2 border-brand-blue/30 rounded-3xl p-6 shadow-sm flex flex-col justify-between hover:border-brand-blue transition-all">
                      <div className="space-y-3">
                        <div className="flex justify-between items-center">
                          <span className="text-[10px] font-black text-brand-blue font-mono">{task.id}</span>
                          <span className="text-[9px] font-black tracking-widest text-brand-blue bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-md animate-pulse">
                            IN PROGRESS
                          </span>
                        </div>
                        <h3 className="text-lg font-black text-brand-dark">{task.title}</h3>
                        <p className="text-xs text-ui-text leading-relaxed font-medium">
                          {task.description}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-6 border-t border-ui-border/10 mt-6">
                        <div className="flex gap-4 text-xs text-ui-placeholder font-bold">
                          <span className="flex items-center gap-1">
                            <MapPin size={13} className="text-brand-blue" />
                            <span className="truncate max-w-[140px]">{task.location}</span>
                          </span>
                          <span>{task.upvotes} Upvotes</span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleSubmitProof(task.id)}
                            className="bg-green-500 hover:bg-green-600 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition-all shadow-md flex items-center gap-1.5"
                          >
                            <CheckCircle size={12} className="stroke-[2.5]" />
                            <span>Submit Proof</span>
                          </button>
                          <button
                            onClick={() => navigate('/worker/action', { state: { ticketId: task.id } })}
                            className="bg-brand-blue hover:bg-blue-800 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-all shadow-md"
                          >
                            Resume Action
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'completed' && (
              <div className="space-y-6">
                {completedTasks.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-ui-border/20 p-12 text-center shadow-sm flex flex-col items-center gap-4">
                    <FileText size={48} className="text-ui-placeholder stroke-[1.5]" />
                    <div>
                      <h3 className="font-bold text-brand-dark text-sm">No completed tasks yet</h3>
                      <p className="text-xs text-ui-placeholder mt-1">Completed tasks will appear here after you mark them as done.</p>
                    </div>
                  </div>
                ) : (
                  completedTasks.map(task => (
                    <div key={task.id} className="bg-white border border-green-200 rounded-3xl p-6 shadow-sm opacity-90 flex flex-col justify-between hover:border-green-300 transition-all">
                      <div className="space-y-3">
                        <div className="flex justify-between items-center">
                          <span className="text-[10px] font-black text-ui-placeholder font-mono">{task.id}</span>
                          <span className={`text-[9px] font-black tracking-widest px-2.5 py-0.5 rounded-md border ${
                            task.status === STATUS_RESOLVED 
                              ? 'text-green-700 bg-green-50 border-green-200'
                              : 'text-blue-700 bg-blue-50 border-blue-200'
                          }`}>
                            {task.status}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-ui-placeholder line-through">{task.title}</h3>
                        <p className="text-xs text-ui-text leading-relaxed font-medium">
                          {task.description}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-6 border-t border-ui-border/10 mt-6">
                        <div className="flex gap-4 text-xs text-ui-placeholder font-bold">
                          <span className="flex items-center gap-1">
                            <MapPin size={13} />
                            <span className="truncate max-w-[140px]">{task.location}</span>
                          </span>
                          <span>{task.upvotes} Upvotes</span>
                        </div>
                        <div className="flex items-center gap-1 text-xs font-bold text-green-600">
                          <CheckCircle size={14} className="stroke-[2.5]" />
                          <span>{task.status === STATUS_RESOLVED ? 'Resolved' : 'Done — Pending Citizen Confirm'}</span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white border border-ui-border/20 rounded-3xl p-6 shadow-sm space-y-6">
              <div className="space-y-1">
                <span className="text-[9px] font-black text-ui-placeholder tracking-widest uppercase">SHIFT SUMMARY</span>
                <h4 className="text-base font-black text-brand-dark">Live Task Status</h4>
              </div>
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3.5 bg-ui-inputBg/35 border border-ui-border/10 rounded-2xl">
                  <div className="space-y-0.5">
                    <span className="text-[9px] font-extrabold text-ui-placeholder uppercase tracking-wider">REMAINING HOURS</span>
                    <p className="text-xl font-black text-brand-dark tracking-tight font-mono">{remaining.label}</p>
                    <p className="text-[9px] font-bold text-ui-placeholder">{remaining.sub}</p>
                  </div>
                  <Clock className="text-brand-blue" size={22} />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3.5 bg-red-50 border border-red-100 rounded-2xl">
                    <span className="text-[9px] font-extrabold text-red-600 uppercase tracking-wider block">NEW</span>
                    <span className="text-2xl font-black text-brand-dark">{newTasks.length}</span>
                  </div>
                  <div className="p-3.5 bg-brand-lightBlue/30 border border-brand-blue/5 rounded-2xl">
                    <span className="text-[9px] font-extrabold text-brand-blue uppercase tracking-wider block">ACTIVE</span>
                    <span className="text-2xl font-black text-brand-dark">{inProgressTasks.length}</span>
                  </div>
                  <div className="p-3.5 bg-green-50 border border-green-100 rounded-2xl">
                    <span className="text-[9px] font-extrabold text-green-700 uppercase tracking-wider block">DONE</span>
                    <span className="text-2xl font-black text-brand-dark">{completedTasks.length}</span>
                  </div>
                </div>
                <div className="border-t border-ui-border/15 pt-4">
                  <div className="bg-[#fffbeb] border border-amber-200/50 rounded-2xl p-4 text-[11px] text-amber-900 leading-relaxed font-semibold">
                    {newTasks.length > 0 
                      ? `"${newTasks[0].title}" is your highest priority task right now.`
                      : '"Great work! All current tasks are under control."'
                    }
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-gradient-to-br from-[#00173b] to-[#002b66] text-white border border-white/5 rounded-3xl p-5 shadow-md flex items-center justify-between gap-3">
              <div className="space-y-1">
                <h4 className="text-xs font-black text-brand-lightBlue">Fleet Operations Help</h4>
                <p className="text-[10px] text-brand-midBlue font-semibold leading-snug">
                  Municipal vehicles &amp; machinery — request a tanker, loader or roller at your site, report a breakdown, fuel or crew transport.
                </p>
              </div>
              <button
                onClick={() => setFleetOpen(true)}
                title="Request fleet operations help"
                aria-label="Request fleet operations help"
                className="w-10 h-10 rounded-xl bg-brand-blue hover:bg-blue-800 text-white flex items-center justify-center transition-colors shadow-sm shrink-0 border border-white/10"
              >
                <ExternalLink size={16} />
              </button>
            </div>
            {fleetOpen && <FieldRequestModal kind="fleet" onClose={() => setFleetOpen(false)} />}
          </div>
        </div>
      </div>
    </div>
  );
}
