import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  Check,
  Clock,
  Shield,
  MapPin,
  Play,
  AlertTriangle,
  Users,
  Wrench,
  CheckCircle2,
  Loader2,
  Navigation,
  RefreshCw,
  Crosshair,
  User as UserIcon,
  Cpu,
  HardHat,
  MessageSquare,
  XCircle,
} from 'lucide-react';
import {
  startTicket,
  completeTicket,
  escalateTicket,
  requestClaim,
  withdrawClaim,
  updateGear,
  isAssignedToMe,
  STATUS_IN_PROGRESS,
  STATUS_ASSIGNED,
  STATUS_DELAYED,
  STATUS_HELP_PENDING,
  STATUS_RESOLVED,
  isAwaitingCitizenVerification,
} from '../../utils/ticketState';
import { canWorkerClaimFromMap } from '../../utils/liveMapHelpers';
import { priorityOf } from '../../config/priority';
import useTickets from '../../hooks/useTickets';
import useDevicePosition from '../../hooks/useDevicePosition';
import { useAuth } from '../../context/AuthContext';
import { prepareImageForUpload, ACCEPT_ATTR, handleImageError } from '../../utils/imageUpload';
import { distanceMeters, formatDistance, formatDuration, getDevicePosition, toLatLng } from '../../utils/geo';
import {
  HELP_CATEGORIES,
  IMPEDIMENT_CATEGORIES,
  HELP_LABEL,
  IMPEDIMENT_LABEL,
  URGENCY_OPTIONS,
  helpResourcesFor,
  urgencyClass,
} from '../../config/fieldOps';
import McmLogo from '../../components/common/McmLogo';
import Modal, { FIELD_INPUT, FIELD_LABEL } from '../../components/common/Modal';
import RouteMap from '../../components/map/RouteMap';
import FieldRequestModal from '../../components/worker/FieldRequestModal';

// Same rule as the API: on site = within 150 m of the pin (+ device accuracy, capped at 100 m)
const ON_SITE_RADIUS_M = 150;
const onSite = (distanceM, accuracy) => distanceM <= ON_SITE_RADIUS_M + Math.min(accuracy || 0, 100);
const PHOTO_SKEW_MS = 5 * 60 * 1000;
const MIN_REASON = 15;

const formatStamp = (v) =>
  v ? new Date(v).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

const formatTimer = (totalSecs) => {
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  return [hrs, mins, secs].map((n) => n.toString().padStart(2, '0')).join(':');
};

const TIMELINE_STYLE = {
  citizen: { dot: 'bg-violet-50 border-violet-200 text-violet-600', Icon: UserIcon, label: 'Citizen' },
  worker: { dot: 'bg-green-50 border-green-200 text-green-600', Icon: HardHat, label: 'Field crew' },
  system: { dot: 'bg-brand-lightBlue/50 border-brand-blue/20 text-brand-blue', Icon: Cpu, label: 'Dispatch' },
};

// ---------------------------------------------------------------------------------------------
// Request Help dialog — help must name a concrete resource and give a real justification
// ---------------------------------------------------------------------------------------------
function RequestHelpModal({ ticket, onClose, onSubmit }) {
  const [category, setCategory] = useState('');
  const [resource, setResource] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [urgency, setUrgency] = useState('medium');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const suggestions = helpResourcesFor(category, ticket.category);
  const chosen = HELP_CATEGORIES.find((c) => c.value === category);

  const submit = async (e) => {
    e.preventDefault();
    if (!category) return setError('Choose what kind of help you need.');
    if (!resource.trim()) return setError('Specify the crew, machine or specialist you need.');
    if (reason.trim().length < MIN_REASON) return setError(`Explain why in at least ${MIN_REASON} characters — dispatch needs a solid reason to commit resources.`);
    setBusy(true);
    const ok = await onSubmit({ type: 'assistance', category, resource: resource.trim(), quantity: Number(quantity), urgency: category === 'medical' ? 'critical' : urgency, reason: reason.trim() });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal title="Request Help" subtitle={`${ticket.id} · the job pauses as HELP PENDING until you resume it`} icon={Users} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-xs font-bold px-3 py-2.5 rounded-xl">{error}</div>}
        <div>
          <span className={FIELD_LABEL}>What do you need?</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {HELP_CATEGORIES.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => {
                  setCategory(c.value);
                  setResource(helpResourcesFor(c.value, ticket.category)[0] || '');
                  if (c.value === 'medical') setUrgency('critical');
                }}
                className={`text-left px-3 py-2.5 rounded-xl border transition-all ${category === c.value ? 'bg-brand-blue border-brand-blue text-white' : 'bg-white border-ui-border/30 text-brand-dark hover:bg-ui-inputBg'}`}
              >
                <span className="text-[11px] font-black block">{c.label}</span>
              </button>
            ))}
          </div>
          {chosen && <p className="text-[10px] text-ui-text font-semibold mt-2">{chosen.hint}</p>}
        </div>
        {category && (
          <>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className={FIELD_LABEL} htmlFor="help-resource">Resource</label>
                <input id="help-resource" list="help-resources" maxLength={120} value={resource} onChange={(e) => setResource(e.target.value)} className={FIELD_INPUT} />
                <datalist id="help-resources">
                  {suggestions.map((s) => <option key={s} value={s} />)}
                </datalist>
              </div>
              <div>
                <label className={FIELD_LABEL} htmlFor="help-qty">Quantity</label>
                <input id="help-qty" type="number" min={1} max={10} value={quantity} onChange={(e) => setQuantity(e.target.value)} className={FIELD_INPUT} />
              </div>
            </div>
            <div>
              <span className={FIELD_LABEL}>Urgency</span>
              <div className="flex gap-2 flex-wrap">
                {URGENCY_OPTIONS.map((u) => (
                  <button key={u.value} type="button" disabled={category === 'medical'} onClick={() => setUrgency(u.value)}
                    className={`text-[10px] font-black px-3 py-1.5 rounded-lg border uppercase ${urgency === u.value ? u.cls + ' ring-2 ring-offset-1 ring-brand-blue/30' : 'bg-white border-ui-border/30 text-ui-placeholder'}`}>
                    {u.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
        <div>
          <label className={FIELD_LABEL} htmlFor="help-reason">Why is it needed? (what you found on site)</label>
          <textarea id="help-reason" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} className={`${FIELD_INPUT} resize-y`}
            placeholder="e.g. Drain is silted 20 m deep — rods cannot clear it, a jetting tanker is required." />
          <p className={`text-[10px] font-bold mt-1 ${reason.trim().length >= MIN_REASON ? 'text-green-600' : 'text-ui-placeholder'}`}>
            {reason.trim().length}/{MIN_REASON} characters minimum
          </p>
        </div>
        <button type="submit" disabled={busy} className="w-full bg-brand-blue hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-black py-3 rounded-xl">
          {busy ? 'Sending to dispatch…' : 'Send help request'}
        </button>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------
// Impediment dialog — something outside the crew's control is blocking the repair
// ---------------------------------------------------------------------------------------------
function ImpedimentModal({ ticket, onClose, onSubmit }) {
  const [category, setCategory] = useState('');
  const [hours, setHours] = useState(4);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!category) return setError('Choose what is blocking the work.');
    if (reason.trim().length < MIN_REASON) return setError(`Describe the impediment in at least ${MIN_REASON} characters.`);
    setBusy(true);
    const ok = await onSubmit({ type: 'impediment', category, expectedDelayHours: Number(hours), reason: reason.trim() });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal title="Report an Impediment" subtitle={`${ticket.id} · the job is marked DELAYED and the citizen is told about the delay`} icon={AlertTriangle} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-xs font-bold px-3 py-2.5 rounded-xl">{error}</div>}
        <div>
          <span className={FIELD_LABEL}>What is blocking the work?</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {IMPEDIMENT_CATEGORIES.map((c) => (
              <button key={c.value} type="button" onClick={() => setCategory(c.value)}
                className={`text-left text-[11px] font-bold px-3 py-2.5 rounded-xl border ${category === c.value ? 'bg-amber-500 border-amber-500 text-white' : 'bg-white border-ui-border/30 text-brand-dark hover:bg-ui-inputBg'}`}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className={FIELD_LABEL} htmlFor="imp-hours">Expected delay</label>
          <select id="imp-hours" value={hours} onChange={(e) => setHours(e.target.value)} className={`${FIELD_INPUT} cursor-pointer`}>
            {[1, 2, 4, 8, 12, 24, 48, 72].map((h) => <option key={h} value={h}>{h < 24 ? `${h} hour${h > 1 ? 's' : ''}` : `${h / 24} day${h > 24 ? 's' : ''}`}</option>)}
          </select>
        </div>
        <div>
          <label className={FIELD_LABEL} htmlFor="imp-reason">Details</label>
          <textarea id="imp-reason" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} className={`${FIELD_INPUT} resize-y`}
            placeholder="e.g. Gas line found directly above the sewer — SNGPL must mark it before digging." />
          <p className={`text-[10px] font-bold mt-1 ${reason.trim().length >= MIN_REASON ? 'text-green-600' : 'text-ui-placeholder'}`}>{reason.trim().length}/{MIN_REASON} characters minimum</p>
        </div>
        <button type="submit" disabled={busy} className="w-full bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-black py-3 rounded-xl">
          {busy ? 'Reporting…' : 'Report impediment & pause job'}
        </button>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------
// Worker Action View
// ---------------------------------------------------------------------------------------------
export default function ActionView() {
  const navigate = useNavigate();
  const location = useLocation();
  const ticketId = location.state?.ticketId || null;
  const allTickets = useTickets();
  const { user } = useAuth();
  const fileInputRef = useRef(null);
  const device = useDevicePosition({ share: true });

  // Deep-linked ticket, or the worker's current task — locked so the view does not jump after status changes
  const [lockedId] = useState(
    () =>
      ticketId ||
      (allTickets.find((t) => isAssignedToMe(t) && t.status === STATUS_IN_PROGRESS) ||
        allTickets.find((t) => isAssignedToMe(t) && [STATUS_ASSIGNED, STATUS_DELAYED, STATUS_HELP_PENDING].includes(t.status)))?.id ||
      null
  );
  const ticket = lockedId ? allTickets.find((t) => t.id === lockedId) || null : null;

  const mine = ticket ? isAssignedToMe(ticket) : false;
  const canClaim = ticket ? canWorkerClaimFromMap(ticket) : false;
  const inProgress = ticket?.status === STATUS_IN_PROGRESS;
  const canStart = mine && [STATUS_ASSIGNED, STATUS_DELAYED, STATUS_HELP_PENDING].includes(ticket?.status);
  const finished = ticket && (ticket.status === STATUS_RESOLVED || isAwaitingCitizenVerification(ticket.status));

  const [elapsed, setElapsed] = useState(0);
  const [afterPhotoUrl, setAfterPhotoUrl] = useState(null);
  const [afterPhotoFile, setAfterPhotoFile] = useState(null);
  const [photoCheck, setPhotoCheck] = useState(null); // { takenAt, gps, distanceM, gpsStatus, timeStatus }
  const [isCapturing, setIsCapturing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [dialog, setDialog] = useState(null); // 'help' | 'impediment' | 'gear-request'
  const [route, setRoute] = useState(null);
  const [notice, setNotice] = useState(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [gearSaving, setGearSaving] = useState(false);

  const target = useMemo(() => {
    if (!ticket) return null;
    const [lat, lng] = toLatLng(ticket.coordinates);
    return { lat, lng, label: ticket.location };
  }, [ticket]);

  // Live work timer from the server-recorded session start
  useEffect(() => {
    if (!inProgress || !ticket?.workStartedAt) {
      setElapsed(0);
      return undefined;
    }
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - new Date(ticket.workStartedAt)) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [inProgress, ticket?.workStartedAt]);

  // Preview object URL — revoked when replaced or on unmount
  const previewUrlRef = useRef(null);
  const setPreview = (url) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = url;
    setAfterPhotoUrl(url);
  };
  useEffect(() => () => previewUrlRef.current && URL.revokeObjectURL(previewUrlRef.current), []);

  const gear = ticket?.gearChecklist || [];
  const essentials = gear.filter((g) => g.essential);
  const missingEssentials = essentials.filter((g) => !g.checked);
  const openEscalation = (ticket?.escalations || []).find((e) => e.status !== 'resolved');

  const toggleGear = async (key) => {
    if (!mine || finished) return;
    const item = gear.find((g) => g.key === key);
    if (!item) return;
    // Send only the toggled item — the API merges by key, so quick successive taps
    // can't overwrite each other with a stale copy of the whole checklist
    setGearSaving(true);
    await updateGear(ticket.id, [{ key, checked: !item.checked }]);
    setGearSaving(false);
  };

  // Device GPS for a check-in / proof (never blocks the action when unavailable)
  const captureGps = async () => {
    try {
      return await getDevicePosition({ timeout: 8000 });
    } catch {
      return null;
    }
  };

  // Ask administration for this job; it becomes ours only once an admin approves
  const handleClaim = async () => {
    setClaiming(true);
    const requested = await requestClaim(ticket.id);
    setClaiming(false);
    if (requested) {
      setNotice({ type: 'success', text: `Request for ${ticket.id} sent to administration. You'll be notified when it is approved — then confirm your safety gear and start on site.` });
    }
  };

  const handleWithdraw = async () => {
    setClaiming(true);
    const done = await withdrawClaim(ticket.id);
    setClaiming(false);
    if (done) setNotice({ type: 'warn', text: `Your request for ${ticket.id} was withdrawn.` });
  };

  const handleStartWork = async () => {
    if (missingEssentials.length) {
      setNotice({ type: 'warn', text: `Confirm the essential safety gear first: ${missingEssentials.map((g) => g.label).join(', ')}.` });
      return;
    }
    setIsStarting(true);
    const fix = await captureGps();
    const started = await startTicket(ticket.id, fix ? { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy } : {});
    setIsStarting(false);
    if (!started) return;
    const d = started.startCheckIn?.distanceM;
    setNotice({
      type: d != null && onSite(d, started.startCheckIn?.accuracy) ? 'success' : 'warn',
      text:
        d == null
          ? 'Work session started. GPS was unavailable, so the check-in is recorded without a position.'
          : onSite(d, started.startCheckIn?.accuracy)
            ? `Work session started — GPS check-in confirmed on site (${formatDistance(d)} from the pin).`
            : `Work session started, but your GPS is ${formatDistance(d)} from the incident pin. Make sure you are at the right location.`,
    });
  };

  const handleEscalate = async (payload) => {
    const updated = await escalateTicket(ticket.id, payload);
    if (!updated) return false;
    setAfterPhotoFile(null);
    setPreview(null);
    setPhotoCheck(null);
    setNotice({
      type: 'warn',
      text:
        payload.type === 'assistance'
          ? 'Help request sent to dispatch. The job is paused as HELP PENDING — press "Resume Work Session" when help arrives.'
          : 'Impediment reported. Dispatch and the citizen were notified; the job is DELAYED until you resume it.',
    });
    return true;
  };

  // Camera photo + live GPS / timestamp verification
  const handlePhotoSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const takenAt = file.lastModified || Date.now(); // read before compression replaces the file
    setIsCapturing(true);
    const [result, fix] = await Promise.all([prepareImageForUpload(file), captureGps()]);
    setIsCapturing(false);
    if (result.error) {
      alert(result.error);
      return;
    }
    const distanceM = fix && target ? Math.round(distanceMeters(fix, target)) : null;
    const sessionStart = ticket.workStartedAt ? new Date(ticket.workStartedAt).getTime() : Date.now();
    const inSession = takenAt >= sessionStart - PHOTO_SKEW_MS && takenAt <= Date.now() + PHOTO_SKEW_MS;
    setAfterPhotoFile(result.file);
    setPreview(URL.createObjectURL(result.file));
    setPhotoCheck({
      takenAt,
      gps: fix,
      distanceM,
      gpsStatus: !fix ? 'unavailable' : onSite(distanceM, fix.accuracy) ? 'verified' : 'out_of_range',
      timeStatus: inSession ? 'synchronized' : 'stale',
    });
  };

  const handleRetakePhoto = () => {
    setAfterPhotoFile(null);
    setPreview(null);
    setPhotoCheck(null);
  };

  const handleCompleteTask = async () => {
    if (!afterPhotoFile || isSubmitting) return;
    if (photoCheck?.gpsStatus !== 'verified' || photoCheck?.timeStatus !== 'synchronized') {
      const issues = [
        photoCheck?.gpsStatus === 'unavailable' && 'GPS position is unavailable',
        photoCheck?.gpsStatus === 'out_of_range' && `you are ${formatDistance(photoCheck.distanceM)} from the incident pin`,
        photoCheck?.timeStatus === 'stale' && 'the photo was not taken during this work session',
      ].filter(Boolean);
      if (!window.confirm(`Verification warning: ${issues.join(' and ')}.\n\nSubmit anyway? The proof will be flagged for admin review.`)) return;
    }
    setIsSubmitting(true);
    const ok = await completeTicket(ticket.id, afterPhotoFile, {
      gps: photoCheck?.gps ? { lat: photoCheck.gps.lat, lng: photoCheck.gps.lng, accuracy: photoCheck.gps.accuracy } : null,
      photoTakenAt: photoCheck?.takenAt,
    });
    setIsSubmitting(false);
    if (!ok) return;
    setShowSuccessModal(true);
    setTimeout(() => {
      setShowSuccessModal(false);
      navigate('/worker/tasks');
    }, 2500);
  };

  // Priority decided by citizens' severity votes
  const priority = {
    CRITICAL: { label: 'Critical', banner: 'CRITICAL — IMMEDIATE RESPONSE REQUIRED', cls: 'bg-red-600 border-red-500/30 text-red-100' },
    URGENT: { label: 'Urgent', banner: 'URGENT — WITHIN 24 HOURS', cls: 'bg-orange-500 border-orange-400/30 text-white' },
    MODERATE: { label: 'Moderate', banner: 'MODERATE PRIORITY', cls: 'bg-amber-500 border-amber-400/30 text-white' },
    MINOR: { label: 'Minor', banner: 'MINOR PRIORITY', cls: 'bg-brand-blue border-white/20 text-white' },
  }[priorityOf(ticket)];

  if (!ticket) {
    return (
      <div className="min-h-screen w-full bg-brand-bg flex flex-col items-center justify-center p-8 text-center gap-4">
        <AlertTriangle size={40} className="text-brand-blue" />
        <h2 className="text-lg font-black text-brand-dark">No active task selected</h2>
        <p className="text-sm text-ui-text max-w-md">Open a task from your Task List or claim one on the Live Map, then return here to start field work.</p>
        <button type="button" onClick={() => navigate('/worker/tasks')} className="bg-brand-blue text-white font-bold text-sm px-6 py-3 rounded-xl shadow-md">
          Go to Task List
        </button>
      </div>
    );
  }

  // Live verification values: after submission show the server's record, before it the local check
  const proof = ticket.completionProof;
  const gpsBadge = proof
    ? { verified: ['VERIFIED', 'ok'], out_of_range: ['OUT OF RANGE', 'warn'], unavailable: ['NO GPS', 'warn'] }[proof.gpsStatus]
    : photoCheck
      ? { verified: ['VERIFIED', 'ok'], out_of_range: ['OUT OF RANGE', 'warn'], unavailable: ['NO GPS', 'warn'] }[photoCheck.gpsStatus]
      : ['PENDING', 'idle'];
  const timeBadge = proof
    ? { synchronized: ['SYNCHRONIZED', 'ok'], stale: ['OUTSIDE SESSION', 'warn'], unknown: ['UNKNOWN', 'warn'] }[proof.timeStatus]
    : photoCheck
      ? { synchronized: ['SYNCHRONIZED', 'ok'], stale: ['OUTSIDE SESSION', 'warn'] }[photoCheck.timeStatus]
      : ['PENDING', 'idle'];
  const badgeCls = (k) => (k === 'ok' ? 'text-green-600 bg-green-50' : k === 'warn' ? 'text-amber-700 bg-amber-50' : 'text-ui-placeholder bg-white/60');
  const gpsDetail = proof?.gps
    ? `${formatDistance(proof.gps.distanceM)} from pin · ±${proof.gps.accuracy ?? '?'} m`
    : photoCheck?.gps
      ? `${formatDistance(photoCheck.distanceM)} from pin · ±${photoCheck.gps.accuracy} m`
      : null;
  const timeDetail = proof
    ? `Photo ${formatStamp(proof.photoTakenAt)} · synced ${formatStamp(proof.submittedAt)}`
    : photoCheck
      ? `Photo ${formatStamp(photoCheck.takenAt)} · session from ${formatStamp(ticket.workStartedAt)}`
      : null;

  const groups = gear.reduce((acc, g) => ({ ...acc, [g.group]: [...(acc[g.group] || []), g] }), {});
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&origin=${device.origin.lat},${device.origin.lng}&destination=${target.lat},${target.lng}&travelmode=driving`;

  return (
    <div className="min-h-screen w-full bg-brand-bg font-sans flex flex-col relative">
      <header className="h-16 bg-white border-b border-ui-border/20 flex items-center justify-between px-6 shrink-0 z-20 shadow-sm">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate('/worker/tasks')} className="h-10 w-10 rounded-xl bg-ui-inputBg/40 hover:bg-ui-inputBg text-brand-dark flex items-center justify-center transition-all border border-ui-border/10" title="Back to Task List">
            <ArrowLeft size={16} className="stroke-[2.5]" />
          </button>
          <McmLogo className="h-10 w-10" />
          <div className="leading-tight">
            <h1 className="text-sm font-black text-brand-blue tracking-wider uppercase">MCM MIRPUR</h1>
            <p className="text-[10px] font-extrabold text-ui-placeholder tracking-widest uppercase">WORKER ACTION VIEW</p>
          </div>
        </div>
        <div className="hidden md:flex items-center gap-3 bg-brand-lightBlue/40 border border-brand-blue/10 px-4 py-1.5 rounded-xl">
          <span className="text-xs font-mono font-black text-brand-blue">Task ID: {ticket.id}</span>
          <span className="h-3 w-px bg-brand-blue/20" />
          <span className="text-[10px] font-black text-brand-dark uppercase">{ticket.status}</span>
          <span className="h-3 w-px bg-brand-blue/20" />
          <span className="flex items-center gap-1 text-[10px] font-black text-red-600 uppercase">
            <AlertTriangle size={11} className="fill-red-100" />
            Priority: {priority.label}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block leading-none">
            <p className="text-xs font-extrabold text-brand-dark">{user?.name}</p>
            <p className="text-[10px] text-ui-placeholder font-bold">{user?.title || 'Field Technician'}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-[#00173b] text-white flex items-center justify-center font-black text-xs shadow-md border border-white/10">{user?.initials}</div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1300px] mx-auto px-4 py-6 sm:px-6 sm:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 space-y-6">
            {/* Hero */}
            <div className="bg-gradient-to-br from-brand-blue via-brand-dark to-brand-dark rounded-3xl p-6 relative overflow-hidden shadow-md text-white border border-white/5">
              <div className="absolute inset-0 bg-[#001f4d] bg-[radial-gradient(#ffffff_1.2px,transparent_1.2px)] [background-size:20px_20px] opacity-10" />
              <div className="relative z-10 space-y-3">
                <div className="flex flex-wrap gap-2">
                  <span className={`inline-flex items-center gap-1 text-[9px] font-black tracking-widest uppercase px-3 py-1 rounded-md border ${priority.cls}`}>
                    <AlertTriangle size={11} />
                    <span>{priority.banner}</span>
                  </span>
                  <span className="text-[9px] font-black tracking-widest uppercase px-3 py-1 rounded-md bg-white/10 border border-white/15">{ticket.category}</span>
                  <span className="text-[9px] font-black tracking-widest uppercase px-3 py-1 rounded-md bg-white/10 border border-white/15">{ticket.upvotes} citizen vote{ticket.upvotes === 1 ? '' : 's'} · {priorityOf(ticket)}</span>
                </div>
                <h2 className="text-2xl font-black tracking-tight">{ticket.title}</h2>
                <p className="text-brand-lightBlue/80 text-xs font-semibold leading-relaxed max-w-2xl">{ticket.description}</p>
                <p className="text-[10px] text-brand-lightBlue/70 font-bold">Reported by {ticket.citizenName} on {ticket.reportedDate}</p>
              </div>
            </div>

            {/* Route to incident */}
            <div className="bg-white rounded-3xl border border-ui-border/20 shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-ui-border/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Navigation size={15} className="text-brand-blue" />
                  <span className="text-[10px] font-black text-ui-placeholder tracking-widest uppercase">Route to Incident</span>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={device.refresh} className="text-[10px] font-black text-brand-blue bg-brand-lightBlue/50 hover:bg-brand-lightBlue px-2.5 py-1 rounded-lg flex items-center gap-1">
                    <RefreshCw size={11} className={device.status === 'locating' ? 'animate-spin' : ''} /> My location
                  </button>
                  <a href={directionsUrl} target="_blank" rel="noreferrer" className="text-[10px] font-black text-white bg-brand-blue hover:bg-blue-800 px-2.5 py-1 rounded-lg flex items-center gap-1">
                    <Navigation size={11} /> Turn-by-turn
                  </a>
                </div>
              </div>
              <div className="relative h-72">
                <RouteMap origin={device.origin} target={target} onRoute={setRoute} />
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-ui-border/10 border-t border-ui-border/10 text-center">
                <div className="p-3">
                  <span className="text-[9px] font-black text-ui-placeholder uppercase tracking-wider block">From</span>
                  <span className="text-[11px] font-extrabold text-brand-dark">{device.origin.kind === 'gps' ? 'Your location' : 'MCM Depot'}</span>
                </div>
                <div className="p-3">
                  <span className="text-[9px] font-black text-ui-placeholder uppercase tracking-wider block">Distance</span>
                  <span className="text-[11px] font-extrabold text-brand-dark">{route ? formatDistance(route.distanceM) : '…'}</span>
                </div>
                <div className="p-3">
                  <span className="text-[9px] font-black text-ui-placeholder uppercase tracking-wider block">Drive time</span>
                  <span className="text-[11px] font-extrabold text-brand-dark">{route ? formatDuration(route.durationS) : '…'}</span>
                </div>
                <div className="p-3">
                  <span className="text-[9px] font-black text-ui-placeholder uppercase tracking-wider block">Route</span>
                  <span className="text-[11px] font-extrabold text-brand-dark">{route ? (route.source === 'road' ? 'Road network' : 'Straight line') : '…'}</span>
                </div>
              </div>
              {device.origin.kind === 'depot' && (
                <p className="px-5 py-2.5 text-[10px] font-bold text-amber-800 bg-amber-50 border-t border-amber-100">
                  {device.status === 'outside'
                    ? 'Your device is outside Mirpur city, so the route starts from the MCM Works Depot (Sector F-1).'
                    : device.status === 'locating'
                      ? 'Getting your location…'
                      : `GPS unavailable (${device.error || 'permission needed'}). Route shown from the MCM Works Depot.`}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Case timeline */}
              <div className="bg-white rounded-3xl border border-ui-border/20 p-5 shadow-sm flex flex-col">
                <div className="flex justify-between items-center mb-4 pb-2 border-b border-ui-border/10">
                  <span className="text-[10px] font-black text-ui-placeholder tracking-widest uppercase">CASE TIMELINE</span>
                  <span className="text-[9px] font-bold text-brand-blue bg-brand-lightBlue px-2 py-0.5 rounded-md">{ticket.updates?.length || 0} UPDATES</span>
                </div>
                <ol className="space-y-4 max-h-80 overflow-y-auto pr-1 relative">
                  {(ticket.updates || []).map((u, i) => {
                    const s = TIMELINE_STYLE[u.type] || TIMELINE_STYLE.system;
                    return (
                      <li key={i} className="flex gap-3">
                        <div className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 border ${s.dot}`}>
                          <s.Icon size={12} />
                        </div>
                        <div className="leading-tight min-w-0">
                          <p className="text-xs font-bold text-brand-dark">{u.title}</p>
                          <p className="text-[10px] text-ui-text font-medium mt-0.5">{u.desc}</p>
                          <p className="text-[9px] font-black text-ui-placeholder mt-1 uppercase tracking-wide">
                            {formatStamp(u.timestamp)} · {s.label}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>

              {/* Incident location */}
              <div className="bg-white rounded-3xl border border-ui-border/20 overflow-hidden shadow-sm flex flex-col">
                <div className="relative bg-brand-dark overflow-hidden h-44">
                  <img src={ticket.beforePhoto} alt="Reported issue" onError={handleImageError} className="w-full h-full object-cover" />
                  <span className="absolute top-3 left-3 text-[9px] font-black bg-black/60 text-white px-2 py-1 rounded-md tracking-wider">CITIZEN PHOTO (BEFORE)</span>
                </div>
                <div className="p-4 border-t border-ui-border/20 bg-ui-inputBg/30 space-y-2 flex-1">
                  <span className="text-[9px] font-black text-ui-placeholder tracking-widest uppercase">INCIDENT LOCATION (AS PINNED BY CITIZEN)</span>
                  <h4 className="text-xs font-extrabold text-brand-dark">{ticket.location}</h4>
                  <div className="grid grid-cols-2 gap-2 text-[10px] font-bold">
                    <div className="bg-white rounded-lg px-2.5 py-1.5 border border-ui-border/10">
                      <span className="text-ui-placeholder block text-[9px] uppercase">GPS</span>
                      <span className="font-mono text-brand-blue">{target.lat.toFixed(5)}, {target.lng.toFixed(5)}</span>
                    </div>
                    <div className="bg-white rounded-lg px-2.5 py-1.5 border border-ui-border/10">
                      <span className="text-ui-placeholder block text-[9px] uppercase">Zone</span>
                      <span className="text-brand-dark">{ticket.municipalZone}</span>
                    </div>
                  </div>
                  {device.position && (
                    <p className="text-[10px] font-bold text-ui-text flex items-center gap-1">
                      <Crosshair size={11} className="text-brand-blue" /> You are {formatDistance(distanceMeters(device.position, target))} away (±{device.position.accuracy} m)
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Photo verification */}
            <div className="bg-white rounded-3xl border border-ui-border/20 p-6 shadow-sm">
              <div className="flex flex-col md:flex-row gap-6 items-stretch">
                <div className="flex-1 bg-ui-inputBg/30 border border-ui-border/20 rounded-2xl p-5 flex flex-col justify-between items-center text-center min-h-[200px] relative overflow-hidden">
                  {isCapturing ? (
                    <div className="flex-1 flex flex-col items-center justify-center space-y-3">
                      <Loader2 size={32} className="text-brand-blue animate-spin" />
                      <p className="text-xs font-bold text-brand-blue animate-pulse">Preparing photo & reading GPS…</p>
                    </div>
                  ) : afterPhotoUrl || ticket.afterPhoto ? (
                    <div className="w-full h-full flex flex-col justify-between">
                      <div className="relative rounded-xl overflow-hidden h-40 border border-ui-border/20 bg-black">
                        <img src={afterPhotoUrl || ticket.afterPhoto} alt="After-work proof" onError={handleImageError} className="w-full h-full object-cover" />
                        <div className="absolute top-2 right-2 bg-green-600 text-white p-1 rounded-full shadow-md">
                          <Check size={12} className="stroke-[3]" />
                        </div>
                      </div>
                      {afterPhotoUrl && !finished && (
                        <button onClick={handleRetakePhoto} disabled={isSubmitting} className="text-[10px] font-black text-red-600 uppercase tracking-wider hover:underline mt-2 text-center">
                          Retake Photo
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col justify-between w-full">
                      <div className="flex-1 flex flex-col items-center justify-center py-4">
                        <div className="h-12 w-12 rounded-2xl bg-brand-lightBlue/60 text-brand-blue flex items-center justify-center shadow-sm mb-3">
                          <Camera size={22} className="stroke-[2]" />
                        </div>
                        <h4 className="text-xs font-bold text-brand-dark">No Verification Photo</h4>
                        <p className="text-[10px] text-ui-placeholder font-medium max-w-xs mt-1">
                          {inProgress ? 'Take a photo of the completed repair from the same angle as the citizen photo.' : 'Start the work session to enable the camera.'}
                        </p>
                      </div>
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={!inProgress}
                        className={`w-full py-2.5 rounded-xl text-xs font-black tracking-wider transition-all border flex items-center justify-center gap-1.5 ${
                          inProgress ? 'bg-brand-blue hover:bg-blue-800 text-white shadow-md border-transparent' : 'bg-ui-inputBg/40 border-ui-border/20 text-ui-placeholder cursor-not-allowed'
                        }`}
                      >
                        <Camera size={14} />
                        <span>LAUNCH CAMERA</span>
                      </button>
                      <input ref={fileInputRef} type="file" accept={ACCEPT_ATTR} capture="environment" className="hidden" onChange={handlePhotoSelected} />
                    </div>
                  )}
                </div>
                <div className="flex-1 flex flex-col justify-between py-1">
                  <div className="space-y-3">
                    <h3 className="text-sm font-black text-brand-dark">Mark Done (Photo Verification)</h3>
                    <p className="text-xs text-ui-text leading-relaxed font-medium">
                      The after-work photo is checked against your live GPS position (must be within {ON_SITE_RADIUS_M} m of the citizen&apos;s pin) and the
                      camera timestamp (must be taken during this work session). Failed checks are flagged for admin review.
                    </p>
                  </div>
                  <div className="space-y-2 mt-4">
                    <div className="p-2.5 bg-ui-inputBg/30 border border-ui-border/10 rounded-xl">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-extrabold text-ui-placeholder uppercase tracking-wider">GPS Verification</span>
                        <div className={`flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-md ${badgeCls(gpsBadge[1])}`}>
                          {gpsBadge[1] === 'warn' ? <XCircle size={12} /> : <CheckCircle2 size={12} />}
                          <span>{gpsBadge[0]}</span>
                        </div>
                      </div>
                      {gpsDetail && <p className="text-[10px] font-semibold text-ui-text mt-1">{gpsDetail}</p>}
                    </div>
                    <div className="p-2.5 bg-ui-inputBg/30 border border-ui-border/10 rounded-xl">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-extrabold text-ui-placeholder uppercase tracking-wider">Timestamp Synchronization</span>
                        <div className={`flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-md ${badgeCls(timeBadge[1])}`}>
                          <Clock size={12} />
                          <span>{timeBadge[0]}</span>
                        </div>
                      </div>
                      {timeDetail && <p className="text-[10px] font-semibold text-ui-text mt-1">{timeDetail}</p>}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Escalation history */}
            {(ticket.escalations || []).length > 0 && (
              <div className="bg-white rounded-3xl border border-ui-border/20 p-5 shadow-sm space-y-3">
                <span className="text-[10px] font-black text-ui-placeholder tracking-widest uppercase block border-b border-ui-border/10 pb-2">HELP REQUESTS & IMPEDIMENTS</span>
                {[...ticket.escalations].reverse().map((e) => (
                  <div key={e.id} className="rounded-2xl border border-ui-border/15 p-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${e.type === 'assistance' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                        {e.type === 'assistance' ? HELP_LABEL[e.category] || 'Help' : 'Impediment'}
                      </span>
                      <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${urgencyClass(e.urgency)}`}>{e.urgency}</span>
                      <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${e.status === 'resolved' ? 'bg-green-50 text-green-700 border-green-200' : e.status === 'acknowledged' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-red-50 text-red-700 border-red-200'}`}>{e.status}</span>
                      <span className="text-[9px] font-bold text-ui-placeholder ml-auto">{formatStamp(e.createdAt)}</span>
                    </div>
                    <p className="text-xs font-bold text-brand-dark">
                      {e.type === 'assistance' ? `${e.quantity} × ${e.resource}` : `${IMPEDIMENT_LABEL[e.category] || e.resource} · ~${e.expectedDelayHours}h delay`}
                    </p>
                    <p className="text-[11px] text-ui-text">{e.reason}</p>
                    {e.adminResponse && (
                      <p className="text-[11px] text-indigo-800 bg-indigo-50 rounded-lg px-2.5 py-1.5 flex gap-1.5">
                        <MessageSquare size={12} className="shrink-0 mt-0.5" /> <span><strong>Dispatch:</strong> {e.adminResponse}</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 space-y-6">
            {/* Execution panel */}
            <div className="bg-white rounded-3xl border border-ui-border/20 p-5 shadow-sm space-y-5">
              <div className="pb-2 border-b border-ui-border/10 flex justify-between items-center">
                <span className="text-[10px] font-black text-ui-placeholder tracking-widest uppercase">EXECUTION PANEL</span>
                {inProgress && (
                  <span className="flex items-center gap-1 text-[10px] font-mono font-black text-red-600 animate-pulse bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-md">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                    <span>{formatTimer(elapsed)}</span>
                  </span>
                )}
              </div>

              {canClaim && !ticket.myClaimPending && (
                <div className="space-y-2">
                  <button onClick={handleClaim} disabled={claiming} className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-xs py-4 rounded-2xl shadow-md flex items-center justify-center gap-2">
                    <Check size={14} />
                    <span>{claiming ? 'SENDING REQUEST…' : 'REQUEST THIS TASK'}</span>
                  </button>
                  <p className="text-[10px] text-center font-bold text-ui-placeholder">Administration approves the request before the job becomes yours.</p>
                </div>
              )}

              {canClaim && ticket.myClaimPending && (
                <div className="rounded-2xl bg-sky-50 border border-sky-200 p-4 space-y-2">
                  <p className="text-xs font-black text-sky-900">Request sent — awaiting admin approval</p>
                  <p className="text-[11px] font-semibold text-sky-900/80">You&apos;ll get a notification when administration approves or declines it.</p>
                  <button type="button" onClick={handleWithdraw} disabled={claiming} className="text-[11px] font-black text-red-600 hover:underline disabled:opacity-60">
                    Withdraw request
                  </button>
                </div>
              )}

              {canStart && (
                <div className="space-y-2">
                  <button
                    onClick={handleStartWork}
                    disabled={isStarting}
                    className={`w-full font-black text-xs py-4 rounded-2xl transition-all shadow-md active:scale-95 flex items-center justify-center gap-2 text-white disabled:opacity-60 ${missingEssentials.length ? 'bg-slate-400' : 'bg-brand-blue hover:bg-blue-800 shadow-brand-blue/20'}`}
                  >
                    <Play size={14} className="fill-white" />
                    <span>{isStarting ? 'CHECKING IN…' : ticket.status === STATUS_ASSIGNED ? 'START WORK SESSION' : 'RESUME WORK SESSION'}</span>
                  </button>
                  <p className="text-[10px] text-center font-bold text-ui-placeholder">
                    {missingEssentials.length
                      ? `Confirm ${missingEssentials.length} essential gear item${missingEssentials.length > 1 ? 's' : ''} below to unlock.`
                      : 'Your GPS position is recorded as the on-site check-in.'}
                  </p>
                </div>
              )}

              {inProgress && mine && (
                <div className="space-y-3">
                  <button
                    onClick={handleCompleteTask}
                    disabled={!afterPhotoFile || isSubmitting}
                    className={`w-full py-4 rounded-2xl text-xs font-black tracking-widest uppercase transition-all shadow-md flex items-center justify-center gap-2 text-white ${
                      afterPhotoFile ? 'bg-green-600 hover:bg-green-700' : 'bg-slate-300 cursor-not-allowed'
                    }`}
                  >
                    <CheckCircle2 size={15} className="stroke-[2.5]" />
                    <span>{isSubmitting ? 'UPLOADING…' : 'SUBMIT RESOLUTION'}</span>
                  </button>
                  {!afterPhotoFile && <div className="text-[10px] text-ui-placeholder text-center font-bold">📸 Take the after-work photo to enable submission.</div>}
                </div>
              )}

              {finished && (
                <div className="rounded-2xl bg-green-50 border border-green-200 p-4 text-xs font-bold text-green-800 flex gap-2">
                  <CheckCircle2 size={16} className="shrink-0" />
                  <span>{ticket.status === STATUS_RESOLVED ? `Resolved — citizen rated ${ticket.rating}/5.` : 'Proof submitted — waiting for the citizen to verify the repair.'}</span>
                </div>
              )}

              {!mine && !canClaim && !finished && (
                <div className="rounded-2xl bg-ui-inputBg/50 border border-ui-border/20 p-4 text-xs font-bold text-ui-text">This task is assigned to {ticket.assignedWorker}. View only.</div>
              )}

              {mine && !finished && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    onClick={() => setDialog('help')}
                    disabled={!inProgress}
                    title={inProgress ? 'Ask dispatch for crew, machinery, a specialist or safety support' : openEscalation ? 'Waiting on your previous request — resume to raise another' : 'Start the work session on site first'}
                    className={`py-3 px-2 rounded-xl text-[10px] font-black tracking-wider transition-all border flex flex-col items-center justify-center gap-1.5 ${
                      ticket.status === STATUS_HELP_PENDING ? 'bg-green-50 border-green-200 text-green-700' : inProgress ? 'bg-white border-ui-border/20 text-brand-dark hover:bg-ui-inputHover' : 'bg-ui-inputBg/40 border-ui-border/10 text-ui-placeholder cursor-not-allowed'
                    }`}
                  >
                    <Users size={14} className={ticket.status === STATUS_HELP_PENDING ? 'text-green-600' : 'text-brand-blue'} />
                    <span>{ticket.status === STATUS_HELP_PENDING ? 'HELP REQUESTED ✓' : 'REQUEST HELP'}</span>
                  </button>
                  <button
                    onClick={() => setDialog('impediment')}
                    disabled={!inProgress}
                    title={inProgress ? 'Report something blocking the repair' : 'Start the work session on site first'}
                    className={`py-3 px-2 rounded-xl text-[10px] font-black tracking-wider transition-all border flex flex-col items-center justify-center gap-1.5 ${
                      ticket.status === STATUS_DELAYED ? 'bg-amber-50 border-amber-200 text-amber-700' : inProgress ? 'bg-white border-ui-border/20 text-brand-dark hover:bg-ui-inputHover' : 'bg-ui-inputBg/40 border-ui-border/10 text-ui-placeholder cursor-not-allowed'
                    }`}
                  >
                    <AlertTriangle size={14} className={ticket.status === STATUS_DELAYED ? 'text-amber-500' : 'text-ui-danger'} />
                    <span>{ticket.status === STATUS_DELAYED ? 'FLAGGED ✓' : 'IMPEDIMENT'}</span>
                  </button>
                </div>
              )}

              <div className="border-t border-ui-border/15 pt-4 mt-2">
                <span className="text-[9px] font-black text-ui-placeholder tracking-widest uppercase block mb-3">ASSIGNED TECHNICIAN</span>
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-full bg-brand-blue text-white font-bold text-xs flex items-center justify-center border-2 border-white shadow-sm">
                    {ticket.workerInitials || (mine ? user?.initials : '—')}
                  </div>
                  <div className="leading-tight">
                    <p className="text-xs font-extrabold text-brand-dark">{ticket.assignedWorker}</p>
                    <p className="text-[10px] font-bold text-ui-placeholder">
                      {ticket.startCheckIn ? `Checked in ${formatStamp(ticket.startCheckIn.at)} · ${formatDistance(ticket.startCheckIn.distanceM)} from pin` : user?.workerDetails?.department ? `${user.workerDetails.department} division` : 'Field crew'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Required gear */}
            <div className="bg-white rounded-3xl border border-ui-border/20 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-ui-border/10 pb-2">
                <span className="text-[10px] font-black text-ui-placeholder tracking-widest uppercase">REQUIRED GEAR · {ticket.category}</span>
                <span className={`text-[9px] font-black px-2 py-0.5 rounded-md ${missingEssentials.length ? 'bg-amber-50 text-amber-700' : 'bg-green-50 text-green-700'}`}>
                  {essentials.length - missingEssentials.length}/{essentials.length} ESSENTIAL {gearSaving && '· SAVING'}
                </span>
              </div>
              <p className="text-[10px] font-semibold text-ui-text -mt-1">
                Tick each item you have with you. <strong>Essential</strong> safety items must be confirmed before the work session can start.
              </p>
              {Object.entries(groups).map(([group, items]) => (
                <div key={group} className="space-y-2">
                  <span className="text-[9px] font-black text-ui-placeholder uppercase tracking-wider">{group}</span>
                  {items.map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => toggleGear(g.key)}
                      disabled={!mine || finished}
                      className="w-full flex items-center justify-between p-2.5 bg-ui-inputBg/20 hover:bg-ui-inputBg/40 border border-ui-border/10 rounded-xl transition-all text-left disabled:cursor-default"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`p-1.5 rounded-lg ${g.essential ? 'bg-red-50 text-red-600' : 'bg-brand-lightBlue text-brand-blue'}`}>
                          {g.essential ? <Shield size={13} /> : <Wrench size={13} />}
                        </div>
                        <span className="text-[11px] font-bold text-brand-dark leading-tight">{g.label}</span>
                        {g.essential && <span className="text-[8px] font-black text-red-600 uppercase shrink-0">Essential</span>}
                      </div>
                      {g.checked ? <CheckCircle2 size={16} className="text-green-600 stroke-[3] shrink-0" /> : <div className="h-4 w-4 rounded border-2 border-ui-border/60 shrink-0" />}
                    </button>
                  ))}
                </div>
              ))}
              {mine && !finished && (
                <button
                  type="button"
                  onClick={() => setDialog('gear-request')}
                  className="w-full text-[10px] font-black text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 py-2.5 rounded-xl flex items-center justify-center gap-1.5"
                >
                  <Wrench size={12} /> Missing or broken gear? Request it
                </button>
              )}
            </div>

            <div className="bg-white rounded-3xl border border-ui-border/20 p-5 shadow-sm flex items-center gap-3">
              <MapPin size={16} className="text-brand-blue shrink-0" />
              <p className="text-[10px] font-bold text-ui-text">
                Location sharing {user?.preferences?.privacy?.shareLocation === false ? 'is off — dispatch cannot see your position. Turn it on in System Settings → Privacy.' : 'is on — dispatch sees your last position for nearest-crew assignment.'}
              </p>
            </div>
          </div>
        </div>
      </main>

      {notice && (
        <div role="status" className={`fixed top-20 left-1/2 -translate-x-1/2 z-40 max-w-xl w-[92%] border text-xs font-bold px-4 py-3 rounded-xl shadow-lg flex items-start gap-3 ${notice.type === 'success' ? 'bg-green-50 border-green-200 text-green-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
          {notice.type === 'success' ? <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-green-600" /> : <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-600" />}
          <span className="flex-1">{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">×</button>
        </div>
      )}

      {dialog === 'help' && <RequestHelpModal ticket={ticket} onClose={() => setDialog(null)} onSubmit={handleEscalate} />}
      {dialog === 'impediment' && <ImpedimentModal ticket={ticket} onClose={() => setDialog(null)} onSubmit={handleEscalate} />}
      {dialog === 'gear-request' && (
        <FieldRequestModal
          kind="equipment"
          defaults={{ ticketId: ticket.id, item: (missingEssentials[0] || gear.find((g) => !g.checked))?.label || '', issueType: 'new_required' }}
          onClose={() => setDialog(null)}
        />
      )}

      {showSuccessModal && (
        <div className="fixed inset-0 z-50 bg-[#071E27]/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-8 border border-ui-border/20 shadow-2xl text-center space-y-4">
            <div className="w-16 h-16 bg-green-50 text-green-600 border border-green-200 rounded-full flex items-center justify-center mx-auto shadow-md">
              <CheckCircle2 size={36} className="stroke-[2.5] animate-bounce" />
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-black text-brand-dark">Submitted for Verification</h3>
              <p className="text-xs text-ui-text leading-relaxed font-semibold">
                Your after-work photo was uploaded with its GPS and timestamp checks. Ticket #{ticket.id} is now awaiting the citizen&apos;s confirmation.
              </p>
            </div>
            <div className="flex items-center justify-center gap-1.5 text-[10px] font-black text-brand-blue bg-brand-lightBlue/50 px-3 py-1.5 rounded-xl w-fit mx-auto border border-brand-blue/10">
              <Loader2 size={12} className="animate-spin" />
              <span>RETURNING TO TASK LIST...</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
