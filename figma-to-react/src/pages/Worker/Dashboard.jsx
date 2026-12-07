import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Marker } from 'react-leaflet';
import MirpurMap, { FitPoints, createIssueIcon, createPositionIcon } from '../../components/map/MirpurMap';
import FieldRequestModal from '../../components/worker/FieldRequestModal';
import useDevicePosition from '../../hooks/useDevicePosition';
import { distanceMeters, formatDistance, toLatLng } from '../../utils/geo';
import { JOB_MINUTES } from '../../config/fieldOps';
import { updateShift } from '../../api/authService';
import { getErrorMessage } from '../../api/axios';
import { 
  Clock, 
  MapPin, 
  AlertTriangle, 
  Compass, 
  Play, 
  MessageSquare,
  Check
} from 'lucide-react';
import useTickets from '../../hooks/useTickets';
import { useAuth } from '../../context/AuthContext';
import {
  requestClaim,
  isAssignedToMe,
  STATUS_ASSIGNED,
  STATUS_IN_PROGRESS,
  STATUS_AWAITING_VERIFICATION,
  STATUS_RESOLVED,
  STATUS_HELP_PENDING,
  STATUS_DELAYED
} from '../../utils/ticketState';
import { canWorkerClaimFromMap } from '../../utils/liveMapHelpers';
import { isCritical, byPriority } from '../../config/priority';

// Worker home — shift timer, task summary, zone stats
// Worker ka home/dashboard screen jahan shift timer aur schedule show hota hai
export default function WorkerDashboard() {
  const navigate = useNavigate();
  const liveTickets = useTickets();
  const { user, updateUser } = useAuth();
  const department = user?.workerDetails?.department || 'Field';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
  const newCount = liveTickets.filter(
    (t) =>
      (isAssignedToMe(t) &&
        [STATUS_ASSIGNED, STATUS_HELP_PENDING, STATUS_DELAYED].includes(t.status)) ||
      canWorkerClaimFromMap(t)
  ).length;
  const inProgressCount = liveTickets.filter(
    (t) => isAssignedToMe(t) && t.status === STATUS_IN_PROGRESS
  ).length;
  const doneCount = liveTickets.filter(
    (t) =>
      isAssignedToMe(t) &&
      (t.status === STATUS_AWAITING_VERIFICATION || t.status === STATUS_RESOLVED)
  ).length;

  // Shift clock persisted on the server (clocked-out workers show as "Away" to dispatch)
  const shiftStartedAt = user?.workerDetails?.shiftStartedAt;
  const isClockedIn = Boolean(shiftStartedAt);
  const elapsed = () => (shiftStartedAt ? Math.max(0, Math.floor((Date.now() - new Date(shiftStartedAt)) / 1000)) : 0);
  const [seconds, setSeconds] = useState(elapsed);
  const [shiftBusy, setShiftBusy] = useState(false);

  useEffect(() => {
    setSeconds(elapsed());
    if (!isClockedIn) return undefined;
    const interval = setInterval(() => setSeconds(elapsed()), 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shiftStartedAt]);

  const handleToggleShift = async () => {
    setShiftBusy(true);
    try {
      updateUser(await updateShift(!isClockedIn));
    } catch (err) {
      alert(getErrorMessage(err, 'Could not update your shift'));
    } finally {
      setShiftBusy(false);
    }
  };

  // Emergency = the most serious job (citizens voted CRITICAL) this worker can act on, not yet started
  const emergency = useMemo(
    () =>
      liveTickets
        .filter(
          (t) =>
            isCritical(t) &&
            (canWorkerClaimFromMap(t) || (isAssignedToMe(t) && [STATUS_ASSIGNED, STATUS_HELP_PENDING, STATUS_DELAYED].includes(t.status)))
        )
        .sort(byPriority)[0] || null,
    [liveTickets]
  );
  const [responding, setResponding] = useState(false);
  const [respondNote, setRespondNote] = useState('');

  // Own job → open it. Open job → request it (administration approves before it becomes ours).
  const handleRespond = async () => {
    if (!emergency) return;
    if (isAssignedToMe(emergency)) {
      navigate('/worker/action', { state: { ticketId: emergency.id } });
      return;
    }
    if (emergency.myClaimPending) {
      setRespondNote(`Your request for ${emergency.id} is awaiting admin approval.`);
      return;
    }
    setResponding(true);
    const requested = await requestClaim(emergency.id, 'Responding to critical alert');
    setResponding(false);
    if (requested) setRespondNote(`Request for ${emergency.id} sent — you'll be notified as soon as administration approves it.`);
  };

  // Seconds ko format karke HH:MM:SS me return karne wala helper function
  const formatTime = (totalSecs) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Device position (shared with dispatch when enabled) — the schedule route starts here
  const device = useDevicePosition({ share: true });
  const [equipmentOpen, setEquipmentOpen] = useState(false);

  // Logged-in worker ke assigned tickets
  const myAssignedTickets = useMemo(() => liveTickets.filter(isAssignedToMe), [liveTickets]);

  // Today's schedule: work finished today, the active job, then open jobs ordered as a
  // nearest-next route from the worker's position with travel (≈22 km/h) + on-site time ETAs.
  const tasks = useMemo(() => {
    const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    const point = (t) => {
      const [lat, lng] = toLatLng(t.coordinates);
      return { lat, lng };
    };
    const today = new Date().toDateString();
    const isDone = (t) => t.status === STATUS_AWAITING_VERIFICATION || t.status === STATUS_RESOLVED;
    const doneAt = (t) => t.completionProof?.submittedAt || t.updatedAt;

    const completed = myAssignedTickets
      .filter((t) => isDone(t) && new Date(doneAt(t)).toDateString() === today)
      .sort((a, b) => new Date(doneAt(a)) - new Date(doneAt(b)))
      .map((t) => ({ t, status: 'COMPLETED', at: new Date(doneAt(t)).getTime(), legM: null }));

    const active = myAssignedTickets.filter((t) => t.status === STATUS_IN_PROGRESS);
    let cursor = device.origin;
    let clockMs = Date.now();
    const activeRows = active.map((t) => {
      const started = t.workStartedAt ? new Date(t.workStartedAt).getTime() : Date.now();
      clockMs = Math.max(clockMs, started + (JOB_MINUTES[t.category] || 60) * 60000);
      cursor = point(t);
      return { t, status: 'ACTIVE', at: started, legM: null };
    });

    // Greedy nearest-neighbour route over the remaining open jobs
    const open = myAssignedTickets.filter((t) => [STATUS_ASSIGNED, STATUS_HELP_PENDING, STATUS_DELAYED].includes(t.status));
    const upcoming = [];
    while (open.length) {
      let best = 0;
      let bestD = Infinity;
      open.forEach((t, i) => {
        const d = distanceMeters(cursor, point(t));
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      const [t] = open.splice(best, 1);
      const travelMs = ((bestD * 1.3) / (22000 / 3600)) * 1000;
      const eta = clockMs + travelMs;
      upcoming.push({ t, status: t.status === STATUS_ASSIGNED ? 'UPCOMING' : t.status, at: eta, legM: bestD * 1.3 });
      clockMs = eta + (JOB_MINUTES[t.category] || 60) * 60000;
      cursor = point(t);
    }

    return [...completed, ...activeRows, ...upcoming].map(({ t, status, at, legM }) => ({
      id: t.id,
      time: clock(at),
      title: t.title,
      status,
      desc: `${t.location}. ${t.description.slice(0, 80)}${t.description.length > 80 ? '…' : ''}`,
      duration: `${JOB_MINUTES[t.category] || 60} MINS ON SITE`,
      distance: legM == null ? (status === 'COMPLETED' ? 'DONE' : 'ON SITE') : `${formatDistance(legM).toUpperCase()} DRIVE`,
    }));
  }, [myAssignedTickets, device.origin]);

  // Mini zone map: my open jobs + my position
  const zonePins = useMemo(
    () =>
      myAssignedTickets
        .filter((t) => [STATUS_ASSIGNED, STATUS_IN_PROGRESS, STATUS_HELP_PENDING, STATUS_DELAYED].includes(t.status))
        .map((t) => ({ id: t.id, position: toLatLng(t.coordinates), zone: t.municipalZone, active: t.status === STATUS_IN_PROGRESS })),
    [myAssignedTickets]
  );
  const busiestZone = useMemo(() => {
    const counts = zonePins.reduce((acc, p) => ({ ...acc, [p.zone]: (acc[p.zone] || 0) + 1 }), {});
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  }, [zonePins]);
  const pinIcon = useMemo(() => createIssueIcon({ colorClass: 'bg-violet-600' }), []);
  const activeIcon = useMemo(() => createIssueIcon({ colorClass: 'bg-brand-blue', active: true }), []);
  const meIcon = useMemo(() => createPositionIcon(device.origin.kind === 'gps' ? 'gps' : 'depot'), [device.origin.kind]);

  return (
    <div className="flex-1 w-full bg-brand-bg min-h-full overflow-y-auto px-4 py-6 sm:px-6 sm:py-8">
      <div className="max-w-[1300px] mx-auto space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-6 bg-gradient-to-br from-brand-blue via-brand-dark to-brand-dark rounded-3xl p-6 relative overflow-hidden shadow-md flex flex-col justify-between min-h-[180px] border border-white/5">
            <div className="absolute inset-0 bg-[#001f4d] bg-[radial-gradient(#ffffff_1.2px,transparent_1.2px)] [background-size:20px_20px] opacity-10" />
            <div className="relative z-10 space-y-1">
              <span className="inline-flex items-center gap-1.5 text-[9px] font-extrabold text-white tracking-widest uppercase bg-brand-blue px-2.5 py-0.5 rounded-md border border-white/10">
                <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                <span>ACTIVE DUTY</span>
              </span>
              <h2 className="text-2xl font-black text-white tracking-tight pt-1">
                {greeting}, {user?.name}.
              </h2>
              <p className="text-brand-lightBlue/80 text-xs font-semibold leading-relaxed max-w-md">
                The {department} division has {newCount} task{newCount === 1 ? '' : 's'} pending assignment or action for you.
              </p>
            </div>
            <div className="relative z-10 flex gap-3 pt-4">
              <button 
                onClick={() => navigate('/worker/tasks')}
                className="bg-brand-blue hover:bg-blue-800 text-white font-bold text-xs px-5 py-3 rounded-xl transition-all shadow-md active:scale-95 flex items-center gap-1.5"
              >
                <span>Start Next Task</span>
                <Play size={12} className="fill-white" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-3 bg-white rounded-3xl border border-ui-border/20 p-6 flex flex-col justify-between shadow-sm relative overflow-hidden">
            <div className="space-y-1">
              <span className="text-[9px] font-extrabold text-ui-placeholder tracking-widest uppercase">CURRENT SHIFT</span>
              <div className="text-3xl font-black text-brand-dark font-mono tracking-tight tabular-nums">
                {isClockedIn ? formatTime(seconds) : 'CLOCKED OUT'}
              </div>
              <div className={`flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-md w-fit ${isClockedIn ? 'text-green-600 bg-green-50' : 'text-ui-placeholder bg-ui-inputBg'}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${isClockedIn ? 'bg-green-500 animate-pulse' : 'bg-ui-border'}`} />
                <span>{isClockedIn ? `Since ${new Date(shiftStartedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Off shift — shown as Away to dispatch'}</span>
              </div>
            </div>
            <button
              onClick={handleToggleShift}
              disabled={shiftBusy}
              className={`w-full py-3 rounded-xl text-xs font-extrabold transition-all border active:scale-95 mt-4 ${
                isClockedIn
                  ? 'bg-red-50 border-red-200 text-red-600 hover:bg-red-100'
                  : 'bg-green-50 border-green-200 text-green-600 hover:bg-green-100'
              }`}
            >
              {shiftBusy ? 'SAVING…' : isClockedIn ? 'CLOCK OUT' : 'CLOCK IN'}
            </button>
          </div>

          <div className="lg:col-span-3 bg-white rounded-3xl border border-ui-border/20 p-6 flex flex-col justify-between shadow-sm">
            <div className="space-y-1">
              <span className="text-[9px] font-extrabold text-ui-placeholder tracking-widest uppercase">TASK QUOTA</span>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-black text-brand-dark">
                  {doneCount + inProgressCount > 0 ? Math.round((doneCount / (doneCount + inProgressCount + newCount)) * 100) : 0}%
                </span>
                <span className="text-[10px] text-ui-placeholder font-bold">completed</span>
              </div>
              <div className="w-full bg-ui-inputBg h-2.5 rounded-full overflow-hidden mt-3 border border-ui-border/10">
                <div 
                  className="bg-brand-blue h-full rounded-full transition-all duration-500" 
                  style={{ width: `${doneCount + inProgressCount > 0 ? Math.round((doneCount / (doneCount + inProgressCount + newCount)) * 100) : 0}%` }} 
                />
              </div>
            </div>
            <div className="flex justify-between items-center text-[10px] font-bold text-ui-text border-t border-ui-border/20 pt-4 mt-2">
              <span className="text-ui-placeholder">Completed vs Total</span>
              <span className="text-brand-dark font-black">{doneCount} / {doneCount + inProgressCount + newCount} Tasks</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 bg-white rounded-3xl border border-ui-border/20 p-6 shadow-sm space-y-6">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-lg font-black text-brand-dark">Today&apos;s Schedule</h3>
                <p className="text-xs text-ui-placeholder">
                  Nearest-next route from {device.origin.kind === 'gps' ? 'your location' : 'the MCM depot'} with live ETAs (click a card to act)
                </p>
              </div>
              <button 
                onClick={() => navigate('/worker/map')}
                className="text-xs font-bold text-brand-blue hover:underline flex items-center gap-1"
              >
                <span>View Route Map</span>
                <Compass size={14} className="stroke-[2.5]" />
              </button>
            </div>
            <div className="relative border-l border-ui-border/40 pl-6 ml-4 space-y-6">
              {tasks.length === 0 && (
                <p className="text-xs font-bold text-ui-placeholder py-6">
                  No jobs scheduled for you yet. Accept a citizen report from the Task List or the Live Map.
                </p>
              )}
              {tasks.map((task) => (
                <div 
                  key={task.id} 
                  className="relative group cursor-pointer" 
                  onClick={() => navigate('/worker/action', { state: { ticketId: task.id } })}
                >
                  <div className={`absolute -left-[31px] top-1.5 w-4 h-4 rounded-full border-2 bg-white flex items-center justify-center transition-all ${
                    task.status === 'ACTIVE' 
                      ? 'border-brand-blue scale-110 shadow-sm shadow-brand-blue/30' 
                      : task.status === 'COMPLETED'
                        ? 'border-green-500 bg-green-500'
                        : 'border-ui-border'
                  }`}>
                    {task.status === 'COMPLETED' && <Check size={10} className="text-white stroke-[3]" />}
                    {task.status === 'ACTIVE' && <div className="w-1.5 h-1.5 bg-brand-blue rounded-full animate-ping" />}
                  </div>
                  <div className="bg-ui-inputBg/50 hover:bg-ui-inputBg border border-ui-border/10 rounded-2xl p-4 transition-all hover:scale-[1.01]">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-black font-mono text-brand-blue">{task.time}</span>
                        <h4 className={`text-xs font-bold text-brand-dark ${task.status === 'COMPLETED' ? 'line-through text-ui-placeholder' : ''}`}>
                          {task.title}
                        </h4>
                      </div>
                      <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded border uppercase tracking-wider ${
                        task.status === 'ACTIVE'
                          ? 'text-brand-blue bg-blue-50 border-blue-200'
                          : task.status === 'COMPLETED'
                            ? 'text-green-600 bg-green-50 border-green-200'
                            : task.status === STATUS_HELP_PENDING || task.status === STATUS_DELAYED
                              ? 'text-amber-700 bg-amber-50 border-amber-200'
                              : 'text-ui-placeholder bg-white border-ui-border/40'
                      }`}>
                        {task.status}
                      </span>
                    </div>
                    <p className="text-xs text-ui-text leading-relaxed mb-3">
                      {task.desc}
                    </p>
                    <div className="flex gap-4 border-t border-ui-border/20 pt-3 text-[10px] font-bold text-ui-placeholder">
                      <span className="flex items-center gap-1">
                        <Clock size={12} />
                        {task.duration}
                      </span>
                      <span className="flex items-center gap-1">
                        <MapPin size={12} />
                        {task.distance}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div className={`rounded-3xl border p-5 shadow-sm space-y-4 transition-all relative overflow-hidden ${
              !emergency
                ? 'bg-green-50 border-green-200'
                : 'bg-red-50 border-red-200 text-red-950'
            }`}>
              {emergency && <div className="absolute right-0 top-0 w-24 h-24 bg-red-400/10 rounded-full blur-2xl animate-pulse" />}
              <div className="flex items-center gap-2">
                <AlertTriangle size={18} className={!emergency ? 'text-green-500' : 'text-red-500 animate-bounce'} />
                <span className={`text-[10px] font-black tracking-widest uppercase ${!emergency ? 'text-green-600' : 'text-red-600'}`}>
                  {!emergency ? 'NO ACTIVE EMERGENCIES' : 'EMERGENCY ALERT'}
                </span>
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-brand-dark leading-tight">
                  {emergency ? emergency.title : 'All urgent reports are covered'}
                </h4>
                <p className="text-[11px] text-ui-text leading-relaxed">
                  {emergency
                    ? `${emergency.location} · citizens voted CRITICAL (${emergency.upvotes} vote${emergency.upvotes === 1 ? '' : 's'}) · ${
                        isAssignedToMe(emergency) ? 'assigned to you' : emergency.myClaimPending ? 'your request awaits approval' : 'unassigned — you can request it'
                      }`
                    : 'No job that citizens rated CRITICAL is waiting for you right now.'}
                </p>
                {respondNote && <p role="status" className="text-[11px] font-bold text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-2 py-1.5">{respondNote}</p>}
              </div>
              {emergency && (
                <button
                  onClick={handleRespond}
                  disabled={responding || (emergency.myClaimPending && !isAssignedToMe(emergency))}
                  className="w-full bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold text-xs py-2.5 rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5"
                >
                  <span>
                    {responding
                      ? 'Sending request…'
                      : isAssignedToMe(emergency)
                        ? 'Open Task'
                        : emergency.myClaimPending
                          ? 'Awaiting admin approval'
                          : 'Request this job'}
                  </span>
                </button>
              )}
            </div>
            <div 
              className="bg-white rounded-3xl border border-ui-border/20 overflow-hidden shadow-sm flex flex-col justify-between cursor-pointer hover:border-brand-blue/30 transition-all"
              onClick={() => navigate('/worker/map')}
            >
              <div className="p-4 border-b border-ui-border/20 bg-ui-inputBg/50 flex justify-between items-center">
                <span className="text-[9px] font-extrabold text-ui-placeholder tracking-widest uppercase">ACTIVE ZONE MAP</span>
                <span className="text-[9px] font-black text-brand-blue truncate ml-2">
                  {busiestZone ? busiestZone.replace(/^Zone \d+\s*-\s*/, '') : 'No open jobs'} · {zonePins.length} job{zonePins.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="relative h-44 bg-brand-dark overflow-hidden">
                <MirpurMap className="absolute inset-0 pointer-events-none" layer="street" interactive={false} zoom={13}>
                  <FitPoints points={[...zonePins.map((p) => p.position), [device.origin.lat, device.origin.lng]]} padding={24} maxZoom={15} />
                  {zonePins.map((p) => (
                    <Marker key={p.id} position={p.position} icon={p.active ? activeIcon : pinIcon} />
                  ))}
                  <Marker position={[device.origin.lat, device.origin.lng]} icon={meIcon} />
                </MirpurMap>
              </div>
              <div className="px-4 py-2 text-[10px] font-bold text-ui-placeholder flex items-center gap-1.5">
                <MapPin size={11} className="text-brand-blue" />
                {device.origin.kind === 'gps' ? 'Blue dot = you' : 'D = MCM depot (your GPS is off or outside Mirpur)'} · purple = your open jobs
              </div>
            </div>
            <div className="bg-gradient-to-br from-[#fff7ed] to-[#fffbeb] rounded-3xl border border-amber-200/50 p-5 shadow-sm flex items-center justify-between">
              <div className="space-y-1">
                <h4 className="text-xs font-black text-amber-900">Equipment Issue?</h4>
                <p className="text-[10px] text-amber-800 font-semibold leading-snug">Report broken, missing or new equipment to management</p>
              </div>
              <button
                type="button"
                onClick={() => setEquipmentOpen(true)}
                aria-label="Report an equipment issue"
                title="Report an equipment issue to management"
                className="w-10 h-10 rounded-xl bg-amber-500 hover:bg-amber-600 text-white flex items-center justify-center transition-colors shadow-sm shrink-0"
              >
                <MessageSquare size={16} />
              </button>
            </div>
            {equipmentOpen && <FieldRequestModal kind="equipment" onClose={() => setEquipmentOpen(false)} />}
          </div>
        </div>
      </div>
    </div>
  );
}
