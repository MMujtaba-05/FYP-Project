import { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import {
  User,
  Lock,
  Bell,
  Shield,
  ArrowLeft,
  Eye,
  EyeOff,
  Check,
  Star,
  ExternalLink,
  XCircle,
  CheckCircle2,
  AlertTriangle,
  ClipboardList,
  LifeBuoy,
  HardHat,
  Server,
  Wrench,
  Truck,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { updateProfile, updatePassword, uploadAvatar, removeAvatar, downloadMyData, deleteAccount, shareLocation, getAdmins, createAdmin } from '../api/authService';
import { getMySupportRequests } from '../api/supportService';
import { getSystemOverview, downloadAuditExport } from '../api/statsService';
import { getDevicePosition } from '../utils/geo';
import SupportForm from '../components/common/SupportForm';
import FieldRequestModal from '../components/worker/FieldRequestModal';
import MirpurMap from '../components/map/MirpurMap';
import { getErrorMessage, resolveImageUrl } from '../api/axios';
import { prepareImageForUpload, handleImageError } from '../utils/imageUpload';
import {
  getActiveRole,
  getNotificationsForRole,
  getCitizenNotifications,
  markNotificationRead,
  markNotificationsReadForTicket,
  NOTIFICATIONS_UPDATED_EVENT,
  getPrivacyPrefs,
  savePrivacyPrefs,
  getSecurityPrefs,
  saveSecurityPrefs,
  getTicketById,
  resolveTicket,
  reopenTicket,
  isAwaitingCitizenVerification,
  markAllNotificationsRead,
} from '../utils/ticketState';

// Tabs per role: citizens manage their account; workers and admins get system settings
const TABS_BY_ROLE = {
  citizen: [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'security', label: 'Security', icon: Lock },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'privacy', label: 'Privacy & Data', icon: Shield },
    { id: 'support', label: 'Help & Requests', icon: LifeBuoy },
  ],
  worker: [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'field', label: 'Field Profile', icon: HardHat },
    { id: 'security', label: 'Security', icon: Lock },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'privacy', label: 'Privacy & Location', icon: Shield },
    { id: 'support', label: 'My Requests', icon: LifeBuoy },
  ],
  admin: [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'system', label: 'System Overview', icon: Server },
    { id: 'security', label: 'Security', icon: Lock },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'privacy', label: 'Privacy & Data', icon: Shield },
  ],
};

const ROLE_LABELS = { admin: 'ADMINISTRATOR', worker: 'FIELD TECHNICIAN', citizen: 'CITIZEN' };
const CARD = 'bg-white rounded-2xl shadow-sm border border-ui-border/30 p-8';
const INPUT_CLS = 'w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-xl px-4 py-3 text-xs text-brand-dark outline-none font-bold shadow-sm';
const LABEL_CLS = 'block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-2';

const InfoTile = ({ label, value, mono }) => (
  <div className="bg-ui-inputBg/40 rounded-xl px-4 py-3 border border-ui-border/10">
    <span className="text-[9px] font-black text-ui-placeholder uppercase tracking-wider block">{label}</span>
    <span className={`text-xs font-extrabold text-brand-dark ${mono ? 'font-mono' : ''}`}>{value || '—'}</span>
  </div>
);

const formatUptime = (s) => {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};

// Worker: read-only roster details, shift and location sharing
function FieldProfilePanel({ user }) {
  const wd = user?.workerDetails || {};
  const [sharing, setSharing] = useState(false);
  const [note, setNote] = useState('');
  const loc = wd.lastLocation && Number.isFinite(wd.lastLocation.lat) ? wd.lastLocation : null;

  const shareNow = async () => {
    setSharing(true);
    setNote('');
    try {
      const fix = await getDevicePosition();
      const res = await shareLocation({ lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy });
      setNote(
        res.stored
          ? `Shared: ${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)} (±${fix.accuracy} m)${fix.inside ? '' : ' — note: this position is outside Mirpur city'}`
          : res.message
      );
    } catch (err) {
      setNote(err.message || getErrorMessage(err));
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className={CARD}>
        <h2 className="text-xl font-bold text-brand-dark mb-1">Field Profile</h2>
        <p className="text-xs text-ui-text font-medium mb-6">Your roster record as managed by MCM administration. Contact your supervisor to change department or shift.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <InfoTile label="Employee ID" value={wd.employeeId} mono />
          <InfoTile label="Approval" value={wd.approvalStatus ? wd.approvalStatus.toUpperCase() : ''} />
          <InfoTile label="Department" value={wd.department} />
          <InfoTile label="Specialty" value={wd.specialty} />
          <InfoTile label="Role" value={wd.roleLabel} />
          <InfoTile label="Scheduled shift" value={wd.shift} />
          <InfoTile label="Duty status" value={wd.shiftStartedAt ? `On shift since ${new Date(wd.shiftStartedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Clocked out (Away)'} />
          <InfoTile label="Max concurrent tasks" value={wd.maxTasks ?? 4} />
        </div>
      </div>
      <div className={CARD}>
        <h3 className="text-sm font-black text-brand-dark mb-1">Live location for dispatch</h3>
        <p className="text-xs text-ui-text font-medium mb-4">
          Used for nearest-crew assignment and your route to incidents. Shared automatically from the field screens while
          &quot;Share live GPS with dispatch&quot; is on (Privacy & Location).
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <InfoTile label="Last shared position" value={loc ? `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}` : 'Not shared yet'} mono />
          <InfoTile label="Shared at" value={loc?.at ? new Date(loc.at).toLocaleString() : ''} />
        </div>
        <button type="button" onClick={shareNow} disabled={sharing} className="bg-brand-blue text-white text-xs font-bold px-5 py-2.5 rounded-xl disabled:opacity-60">
          {sharing ? 'Locating…' : 'Share my location now'}
        </button>
        {note && <p className="text-[11px] font-bold text-ui-text mt-3">{note}</p>}
      </div>
    </div>
  );
}

// Citizen / worker: own help-desk requests (and new ones)
function SupportPanel({ role }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const load = useCallback(async () => {
    try {
      setRequests(await getMySupportRequests());
    } catch {
      /* shown as empty */
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      {role === 'worker' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button type="button" onClick={() => setModal('equipment')} className="text-left bg-amber-50 border border-amber-200 rounded-2xl p-5 hover:bg-amber-100 transition-colors">
            <Wrench size={18} className="text-amber-700 mb-2" />
            <p className="text-sm font-black text-amber-900">Report equipment issue</p>
            <p className="text-[11px] font-semibold text-amber-800">Broken, missing or new equipment</p>
          </button>
          <button type="button" onClick={() => setModal('fleet')} className="text-left bg-indigo-50 border border-indigo-200 rounded-2xl p-5 hover:bg-indigo-100 transition-colors">
            <Truck size={18} className="text-indigo-700 mb-2" />
            <p className="text-sm font-black text-indigo-900">Fleet operations help</p>
            <p className="text-[11px] font-semibold text-indigo-800">Vehicle / machinery dispatch, breakdown, fuel</p>
          </button>
        </div>
      )}
      <div className={CARD}>
        <h2 className="text-xl font-bold text-brand-dark mb-1">{role === 'worker' ? 'My requests to management' : 'My help-desk requests'}</h2>
        <p className="text-xs text-ui-text font-medium mb-5">Replies from the municipal help desk appear here and as notifications.</p>
        {loading ? (
          <p className="text-xs font-bold text-ui-placeholder">Loading…</p>
        ) : requests.length === 0 ? (
          <p className="text-xs font-bold text-ui-placeholder">You have not sent any requests yet.</p>
        ) : (
          <ul className="space-y-3">
            {requests.map((r) => (
              <li key={r.id} className="rounded-xl border border-ui-border/20 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-mono text-brand-blue">{r.requestId}</span>
                  <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded border bg-brand-lightBlue/40 text-brand-blue border-brand-blue/10">{r.categoryLabel}</span>
                  <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${r.status === 'resolved' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>{r.status}</span>
                  <span className="text-[10px] text-ui-placeholder font-bold ml-auto">{new Date(r.createdAt).toLocaleString()}</span>
                </div>
                <p className="text-sm font-bold text-brand-dark mt-1.5">{r.subject}</p>
                <p className="text-xs text-ui-text mt-0.5">{r.message}</p>
                {r.reply && <p className="text-xs text-green-800 bg-green-50 rounded-lg px-3 py-2 mt-2"><strong>Help desk:</strong> {r.reply}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className={CARD}>
        <h3 className="text-sm font-black text-brand-dark mb-4">{role === 'worker' ? 'Other question for the help desk' : 'Contact the help desk'}</h3>
        <SupportForm onSubmitted={load} defaults={{ category: role === 'worker' ? 'general' : 'complaint' }} />
      </div>
      {modal && <FieldRequestModal kind={modal} onClose={() => { setModal(null); load(); }} />}
    </div>
  );
}

// Admin: list administrators and add new ones (admins can't self-register)
function AdministratorsCard() {
  const [admins, setAdmins] = useState([]);
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { type, text }

  const load = useCallback(async () => {
    try {
      setAdmins(await getAdmins());
    } catch (err) {
      setResult({ type: 'error', text: getErrorMessage(err, 'Could not load administrators') });
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) {
      setResult({ type: 'error', text: 'Enter the new administrator’s name and email.' });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const res = await createAdmin({ name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined });
      setResult({
        type: 'success',
        text: `${res.admin.name} added. Temporary password: ${res.temporaryPassword}${res.emailed ? ' (also emailed to them)' : ' — hand it over securely; email is not configured'}. They should change it after signing in.`,
      });
      setForm({ name: '', email: '', phone: '' });
      load();
    } catch (err) {
      setResult({ type: 'error', text: getErrorMessage(err, 'Could not add the administrator') });
    } finally {
      setBusy(false);
    }
  };

  const input = 'w-full bg-ui-inputBg rounded-xl px-3.5 py-2.5 text-xs font-semibold text-brand-dark outline-none border border-transparent focus:border-brand-blue';
  return (
    <div className={CARD}>
      <h3 className="text-sm font-black text-brand-dark mb-1">Administrators</h3>
      <p className="text-xs text-ui-text font-medium mb-4">
        Admin accounts can only be created here by an existing administrator. Keep at least two so the portal is never locked out.
      </p>
      <ul className="divide-y divide-ui-border/10 mb-5">
        {admins.map((a) => (
          <li key={a._id} className="py-2 flex items-center justify-between gap-3 text-xs">
            <span className="font-bold text-brand-dark">{a.name}</span>
            <span className="text-ui-placeholder font-semibold truncate">{a.email}</span>
          </li>
        ))}
      </ul>
      {result && (
        <p role="status" className={`text-xs font-bold rounded-xl px-3 py-2 mb-3 border ${result.type === 'error' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-green-50 border-green-200 text-green-800'}`}>
          {result.text}
        </p>
      )}
      <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-4 gap-2">
        <input aria-label="Full name" placeholder="Full name" maxLength={100} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={input} />
        <input aria-label="Email" type="email" placeholder="Email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className={input} />
        <input aria-label="Phone (optional)" placeholder="Phone (optional)" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className={input} />
        <button type="submit" disabled={busy} className="bg-brand-blue hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-black rounded-xl py-2.5">
          {busy ? 'Adding…' : 'Add administrator'}
        </button>
      </form>
    </div>
  );
}

// Admin: live system status, service area and data actions
function SystemPanel() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const load = useCallback(async () => {
    try {
      setError('');
      setData(await getSystemOverview());
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load the system overview'));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const exportAudit = async () => {
    setExporting(true);
    try {
      await downloadAuditExport();
    } catch (err) {
      alert(getErrorMessage(err, 'Export failed'));
    } finally {
      setExporting(false);
    }
  };

  if (error) return <div className={`${CARD} text-sm font-bold text-red-700`}>{error}</div>;
  if (!data) return <div className={`${CARD} text-xs font-bold text-ui-placeholder`}>Loading system overview…</div>;
  const { server, counts, serviceArea } = data;
  const b = serviceArea.bounds;

  return (
    <div className="space-y-6">
      <AdministratorsCard />
      <div className={CARD}>
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-xl font-bold text-brand-dark">System Overview</h2>
            <p className="text-xs text-ui-text font-medium">Live status of the MCMS API and database.</p>
          </div>
          <button type="button" onClick={load} className="text-[10px] font-black text-brand-blue bg-brand-lightBlue/40 px-3 py-1.5 rounded-lg">Refresh</button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <InfoTile label="API status" value="Online" />
          <InfoTile label="Database" value={`${server.database} (${server.dbState})`} />
          <InfoTile label="Uptime" value={formatUptime(server.uptimeSeconds)} />
          <InfoTile label="Environment" value={server.environment} />
          <InfoTile label="Node.js" value={server.node} mono />
          <InfoTile label="Server time" value={new Date(server.time).toLocaleString()} />
        </div>
      </div>
      <div className={CARD}>
        <h3 className="text-sm font-black text-brand-dark mb-4">Records</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <InfoTile label="Citizens" value={counts.citizens} />
          <InfoTile label="Field workers (approved)" value={counts.workers} />
          <InfoTile label="Administrators" value={counts.admins} />
          <InfoTile label="Tickets (open / total)" value={`${counts.openTickets} / ${counts.tickets}`} />
          <InfoTile label="Open escalations" value={counts.openEscalations} />
          <InfoTile label="Open support requests" value={counts.openSupport} />
        </div>
        <div className="flex flex-wrap gap-2 mt-5">
          <button type="button" onClick={() => navigate('/admin/approvals')} className="text-[11px] font-black text-white bg-brand-blue px-4 py-2 rounded-xl">
            Review {counts.pendingWorkers} pending worker{counts.pendingWorkers === 1 ? '' : 's'}
          </button>
          <button type="button" onClick={() => navigate('/admin/support')} className="text-[11px] font-black text-brand-blue border border-brand-blue/20 px-4 py-2 rounded-xl">
            Open Support Inbox
          </button>
          <button type="button" onClick={exportAudit} disabled={exporting} className="text-[11px] font-black text-brand-blue border border-brand-blue/20 px-4 py-2 rounded-xl">
            {exporting ? 'Exporting…' : 'Download audit export (JSON)'}
          </button>
        </div>
      </div>
      <div className={CARD}>
        <h3 className="text-sm font-black text-brand-dark mb-1">Service area</h3>
        <p className="text-xs text-ui-text font-medium mb-4">
          {serviceArea.name}. Complaints and map pins are only accepted inside this boundary on every portal.
        </p>
        <div className="relative h-56 rounded-xl overflow-hidden border border-ui-border/20 mb-4">
          <MirpurMap className="absolute inset-0" layer="street" interactive={false} zoom={12} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <InfoTile label="South" value={`${b.minLat}° N`} mono />
          <InfoTile label="North" value={`${b.maxLat}° N`} mono />
          <InfoTile label="West" value={`${b.minLng}° E`} mono />
          <InfoTile label="East" value={`${b.maxLng}° E`} mono />
        </div>
        <p className="text-[11px] font-bold text-ui-placeholder mt-3">Route fallback origin: {serviceArea.depot.label}</p>
      </div>
    </div>
  );
}

// Profile card data from the authenticated user
const buildProfile = (user) => {
  const parts = (user?.name || '').trim().split(/\s+/);
  return {
    name: user?.name || '',
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' '),
    email: user?.email || '',
    phone: user?.phone || '',
    initials: user?.initials || '',
    roleLabel: ROLE_LABELS[user?.role] || 'CITIZEN',
  };
};

// Reusable settings toggle row
function ToggleRow({ label, description, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-ui-border/10 last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-brand-dark">{label}</p>
        {description && <p className="text-[10px] text-ui-text font-medium mt-0.5">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
          checked ? 'bg-brand-blue' : 'bg-ui-border/60'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

// Inline citizen verification — approve/reject without leaving settings
function CitizenVerificationCard({ notification, onResolved }) {
  const navigate = useNavigate();
  const ticket = getTicketById(notification.ticketId);
  const canVerify = ticket && isAwaitingCitizenVerification(ticket.status);
  // While awaiting verification, show the ticket's *current* proof — an older alert may carry a
  // photo the citizen already rejected
  const afterPhoto = (canVerify && ticket.afterPhoto) || notification.afterPhoto || ticket?.afterPhoto;
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [expanded, setExpanded] = useState(!notification.read);
  const [submitting, setSubmitting] = useState(false);

  const handleConfirm = async () => {
    if (!rating) {
      alert('Please select a star rating before confirming.');
      return;
    }
    setSubmitting(true);
    const ok = await resolveTicket(notification.ticketId, rating, feedback);
    setSubmitting(false);
    if (!ok) return; // error toast already shown
    markNotificationsReadForTicket(notification.ticketId, 'citizen');
    onResolved();
  };

  const handleReject = async () => {
    const reason = window.prompt('Briefly describe what is still wrong (optional):');
    if (reason === null) return; // cancelled
    const ok = await reopenTicket(notification.ticketId, reason);
    if (!ok) return;
    markNotificationsReadForTicket(notification.ticketId, 'citizen');
    onResolved();
  };

  return (
    <div
      className={`rounded-2xl border overflow-hidden transition-all ${
        !notification.read
          ? 'border-brand-blue/30 bg-brand-lightBlue/10 shadow-sm'
          : 'border-ui-border/20 bg-white'
      }`}
    >
      <div className="p-4 flex gap-4">
        {afterPhoto ? (
          <div className="shrink-0 w-24 h-24 rounded-xl overflow-hidden border border-ui-border/20 relative">
            <img src={afterPhoto} alt="After work" onError={handleImageError} className="w-full h-full object-cover" />
            <span className="absolute bottom-1 left-1 text-[8px] font-black bg-green-600/90 text-white px-1.5 py-0.5 rounded">
              AFTER
            </span>
          </div>
        ) : (
          <div className="shrink-0 w-24 h-24 rounded-xl bg-ui-inputBg flex items-center justify-center border border-dashed border-ui-border/30">
            <AlertTriangle size={20} className="text-ui-placeholder" />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div>
              {!notification.read && (
                <span className="text-[9px] font-black text-brand-blue bg-brand-lightBlue px-2 py-0.5 rounded uppercase tracking-wider">
                  Action required
                </span>
              )}
              <h3 className="text-sm font-black text-brand-dark mt-1">{notification.title}</h3>
              <p className="text-[11px] text-ui-text font-medium mt-0.5">{notification.message}</p>
              <p className="text-[9px] font-mono text-ui-placeholder mt-1">{notification.ticketId}</p>
            </div>
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="text-[10px] font-bold text-brand-blue hover:underline shrink-0"
            >
              {expanded ? 'Collapse' : 'Expand'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            <button
              type="button"
              onClick={() => {
                markNotificationRead(notification.id, 'citizen');
                navigate('/citizen/track', { state: { trackingId: notification.ticketId } });
              }}
              className="inline-flex items-center gap-1.5 text-[10px] font-black text-brand-blue bg-white border border-brand-blue/20 px-3 py-1.5 rounded-lg hover:bg-brand-lightBlue/30 transition-colors"
            >
              <ExternalLink size={12} />
              View Full Report
            </button>
          </div>
        </div>
      </div>

      {expanded && canVerify && (
        <div className="px-4 pb-4 pt-0 border-t border-ui-border/10 space-y-3">
          <p className="text-[10px] font-black text-ui-placeholder uppercase tracking-wider pt-3">
            Verify completion from this notification
          </p>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setRating(star)}
                onMouseEnter={() => setHoverRating(star)}
                onMouseLeave={() => setHoverRating(0)}
                className="p-0.5"
              >
                <Star
                  size={22}
                  className={
                    star <= (hoverRating || rating)
                      ? 'fill-amber-400 stroke-amber-500'
                      : 'stroke-ui-border text-transparent'
                  }
                />
              </button>
            ))}
          </div>
          <textarea
            value={feedback}
            maxLength={1000}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Optional feedback..."
            rows={2}
            className="w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-xl px-3 py-2 text-xs font-bold text-brand-dark outline-none"
          />
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              disabled={submitting || !afterPhoto}
              onClick={handleConfirm}
              className="flex-1 flex items-center justify-center gap-1.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-[10px] font-black py-2.5 rounded-xl uppercase tracking-wider"
            >
              <CheckCircle2 size={14} />
              {submitting ? 'Submitting...' : 'Approve & Resolve'}
            </button>
            <button
              type="button"
              onClick={handleReject}
              className="flex-1 flex items-center justify-center gap-1.5 bg-white border border-red-200 text-red-600 text-[10px] font-black py-2.5 rounded-xl uppercase tracking-wider hover:bg-red-50"
            >
              <XCircle size={14} />
              Reject — Not Fixed
            </button>
          </div>
        </div>
      )}

      {expanded && !canVerify && ticket?.status === 'RESOLVED' && (
        <div className="px-4 pb-4 text-[10px] font-bold text-green-700 flex items-center gap-1">
          <Check size={12} /> Already verified and closed.
        </div>
      )}
    </div>
  );
}

function NotificationList({ role, onRefresh }) {
  const navigate = useNavigate();
  const notifications = role === 'citizen' ? getCitizenNotifications() : getNotificationsForRole(role);

  const iconForType = (type) => {
    if (type === 'verification_required') return CameraIcon;
    if (type === 'task_assigned' || type === 'new_report') return ClipboardList;
    if (type === 'assigned' || type === 'in_progress') return Bell;
    if (type === 'reopened') return AlertTriangle;
    if (type === 'resolved') return CheckCircle2;
    return Bell;
  };

  const emptyCopy = {
    citizen: 'When a technician submits an after-work photo, your verification alert will appear here.',
    worker: 'New assignments and citizen feedback updates will show up here.',
    admin: 'System alerts for new reports, verifications, and escalations appear here.',
  };

  if (notifications.length === 0) {
    return (
      <div className="text-center py-12 px-4">
        <Bell size={32} className="mx-auto text-ui-placeholder/40 mb-3" />
        <p className="text-sm font-bold text-brand-dark">No notifications yet</p>
        <p className="text-xs text-ui-text font-medium mt-1 max-w-sm mx-auto">{emptyCopy[role]}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-black text-ui-placeholder uppercase tracking-wider">
          {notifications.filter((n) => !n.read).length} unread
        </p>
        <button
          type="button"
          onClick={() => {
            markAllNotificationsRead();
            onRefresh();
          }}
          className="text-[10px] font-bold text-brand-blue hover:underline"
        >
          Mark all read
        </button>
      </div>

      {notifications.map((n) => {
        // Verification cards get full inline approve UI
        if (role === 'citizen' && n.type === 'verification_required') {
          return <CitizenVerificationCard key={n.id} notification={n} onResolved={onRefresh} />;
        }

        const Icon = iconForType(n.type);
        // Deep-link varies by role and notification type
        const linkPath =
          role === 'citizen'
            ? '/citizen/track'
            : role === 'worker'
              ? '/worker/tasks'
              : '/admin/assignments';

        return (
          <div
            key={n.id}
            className={`rounded-2xl border p-4 flex gap-3 ${
              !n.read ? 'border-brand-blue/20 bg-brand-lightBlue/5' : 'border-ui-border/20 bg-white'
            }`}
          >
            {n.afterPhoto ? (
              <img
                src={n.afterPhoto}
                alt=""
                onError={handleImageError}
                className="w-16 h-16 rounded-lg object-cover shrink-0 border border-ui-border/10"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-ui-inputBg flex items-center justify-center shrink-0">
                <Icon size={18} className="text-brand-blue" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              {!n.read && (
                <span className="text-[8px] font-black text-brand-blue uppercase">New</span>
              )}
              <h3 className="text-xs font-black text-brand-dark">{n.title}</h3>
              <p className="text-[11px] text-ui-text font-medium mt-0.5">{n.message}</p>
              {n.ticketId && (
                <p className="text-[9px] font-mono text-ui-placeholder mt-1">{n.ticketId}</p>
              )}
              <div className="flex gap-2 mt-2">
                {n.ticketId && (
                  <button
                    type="button"
                    onClick={() => {
                      markNotificationRead(n.id, role);
                      const isTicket = /^(MCM|MIR)-/i.test(n.ticketId || '');
                      if (role === 'citizen') {
                        navigate(isTicket ? linkPath : '/settings', { state: isTicket ? { trackingId: n.ticketId } : { tab: 'support' } });
                      } else if (role === 'admin' && (n.type === 'new_report' || n.type === 'claim_request')) {
                        navigate('/admin/assignments', { state: { assignIssueId: n.ticketId } });
                      } else if (role === 'worker' && n.type === 'claim_rejected') {
                        navigate('/worker/map');
                      } else if (role === 'admin' && n.type === 'worker_application') {
                        navigate('/admin/approvals');
                      } else if (role === 'admin' && n.type === 'support_request') {
                        navigate('/admin/support');
                      } else if (role === 'admin') {
                        navigate('/admin/audit', { state: { openTicketId: n.ticketId } });
                      } else if (isTicket) {
                        navigate('/worker/action', { state: { ticketId: n.ticketId } });
                      } else {
                        navigate('/settings', { state: { tab: 'support' } });
                      }
                      onRefresh();
                    }}
                    className="text-[10px] font-black text-brand-blue hover:underline inline-flex items-center gap-1"
                  >
                    <ExternalLink size={10} />
                    {role === 'admin' && (n.type === 'new_report' || n.type === 'claim_request') ? 'Open Assignments' : role === 'worker' && n.type === 'claim_rejected' ? 'Find another job' : 'Open'}
                  </button>
                )}
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => {
                      markNotificationRead(n.id, role);
                      onRefresh();
                    }}
                    className="text-[10px] font-bold text-ui-placeholder hover:text-brand-dark"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CameraIcon(props) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

// Role-aware account settings — profile/security/notifications/privacy tabs
export default function Settings() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, updateUser, logout } = useAuth();
  const activeRole = user?.role || getActiveRole();
  const profile = buildProfile(user);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const avatarInputRef = useRef(null);

  // Profile photo: POST /api/auth/avatar
  const handleAvatarSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarBusy(true);
    const prepared = await prepareImageForUpload(file);
    if (prepared.error) {
      setAvatarBusy(false);
      alert(prepared.error);
      return;
    }
    try {
      updateUser(await uploadAvatar(prepared.file));
    } catch (err) {
      alert(getErrorMessage(err, 'Could not upload the photo'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    try {
      updateUser(await removeAvatar());
    } catch (err) {
      alert(getErrorMessage(err, 'Could not remove the photo'));
    } finally {
      setAvatarBusy(false);
    }
  };

  // GET /api/auth/export -> JSON download
  const handleExportData = async () => {
    setExporting(true);
    try {
      await downloadMyData();
    } catch (err) {
      alert(getErrorMessage(err, 'Could not export your data'));
    } finally {
      setExporting(false);
    }
  };

  // DELETE /api/auth/me — confirmed with the account password
  const handleDeleteAccount = async () => {
    const consequences =
      activeRole === 'citizen'
        ? 'Your reports stay on the municipal record but will no longer show your name.'
        : activeRole === 'worker'
          ? 'Any open tasks assigned to you will go back to the dispatch queue.'
          : 'You will lose administrator access.';
    if (!window.confirm(`Permanently delete your account?\n\n${consequences}\n\nThis cannot be undone.`)) return;
    const password = window.prompt('Enter your password to confirm account deletion:');
    if (!password) return;
    setDeleting(true);
    try {
      await deleteAccount(password);
      logout();
      navigate('/login', { replace: true });
    } catch (err) {
      alert(getErrorMessage(err, 'Could not delete the account'));
      setDeleting(false);
    }
  };

  const tabs = TABS_BY_ROLE[activeRole] || TABS_BY_ROLE.citizen;
  const isSystem = activeRole !== 'citizen';
  const [activeTab, setActiveTab] = useState(() =>
    tabs.some((t) => t.id === location.state?.tab) ? location.state.tab : 'profile'
  );
  const [notifTick, setNotifTick] = useState(0);
  const [privacy, setPrivacy] = useState(() => getPrivacyPrefs(activeRole));
  const [security, setSecurity] = useState(() => getSecurityPrefs(activeRole));
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });

  const refreshNotifications = useCallback(() => setNotifTick((t) => t + 1), []);

  // Reload prefs when role changes (e.g. user switched account in same browser)
  useEffect(() => {
    setPrivacy(getPrivacyPrefs(activeRole));
    setSecurity(getSecurityPrefs(activeRole));
  }, [activeRole]);

  useEffect(() => {
    if (location.state?.tab) setActiveTab(location.state.tab);
  }, [location.state?.tab]);

  useEffect(() => {
    const onUpdate = () => refreshNotifications();
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdate);
  }, [refreshNotifications]);

  const prefsHint = useMemo(() => {
    switch (activeRole) {
      case 'admin':
        return 'Receive alerts for new citizen reports, pending verifications, and audit flags.';
      case 'worker':
        return 'Get notified when tasks are assigned, citizens approve work, or cases reopen.';
      default:
        return 'Stay updated on assignments, field progress, and when verification is required.';
    }
  }, [activeRole]);

  const handleBack = () => {
    if (activeRole === 'admin') navigate('/admin');
    else if (activeRole === 'worker') navigate('/worker');
    else navigate('/citizen');
  };

  // PUT /api/auth/profile
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = `${form.get('firstName') || ''} ${form.get('lastName') || ''}`.trim();
    if (!name) {
      alert('Name cannot be empty.');
      return;
    }
    setSavingProfile(true);
    try {
      const payload = { name, email: form.get('email'), phone: String(form.get('phone') || '').trim() };
      if (form.has('cnic')) payload.cnic = String(form.get('cnic') || '').trim();
      if (form.has('area')) payload.area = String(form.get('area') || '').trim();
      const updated = await updateProfile(payload);
      updateUser(updated);
      alert('Profile updated successfully!');
    } catch (err) {
      alert(getErrorMessage(err, 'Could not update profile'));
    } finally {
      setSavingProfile(false);
    }
  };

  // PUT /api/auth/password
  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!passwords.current || !passwords.next) {
      alert('Enter your current and new password.');
      return;
    }
    if (passwords.next.length < 8) {
      alert('New password must be at least 8 characters.');
      return;
    }
    if (passwords.next !== passwords.confirm) {
      alert('New passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await updatePassword(passwords.current, passwords.next);
      alert(res.message || 'Password updated successfully!');
      setPasswords({ current: '', next: '', confirm: '' });
    } catch (err) {
      alert(getErrorMessage(err, 'Could not update password'));
    } finally {
      setSavingPassword(false);
    }
  };

  // Confirm only after the server stored the change; on failure the store shows an error toast
  // and the form is reset to what is actually saved
  const handleSavePrivacy = async (e) => {
    e.preventDefault();
    const saved = await savePrivacyPrefs(activeRole, privacy);
    if (saved) alert('Privacy preferences saved.');
    else setPrivacy(getPrivacyPrefs(activeRole));
  };

  // Instant-save controls: flip immediately, revert if the server refuses
  const saveSecurityNow = async (patch) => {
    setSecurity((s) => ({ ...s, ...patch }));
    const saved = await saveSecurityPrefs(activeRole, patch);
    if (!saved) setSecurity(getSecurityPrefs(activeRole));
  };

  return (
    <div className="p-8 max-w-4xl mx-auto w-full space-y-6">
      <button
        onClick={handleBack}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-ui-border/20 text-xs font-bold text-ui-text hover:bg-ui-inputBg hover:text-brand-dark transition-all active:scale-95 shadow-sm"
      >
        <ArrowLeft size={14} className="stroke-[2.5]" />
        <span>{activeRole === 'citizen' ? 'Back to Dashboard' : 'Back to Console'}</span>
      </button>

      <div className="mb-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-dark mb-1 tracking-tight">{isSystem ? 'System Settings' : 'Account Settings'}</h1>
        <p className="text-sm text-ui-text font-medium">
          {activeRole === 'admin'
            ? 'Your administrator profile, live system status, security and notification preferences.'
            : activeRole === 'worker'
              ? 'Your profile, field roster details, location sharing, requests to management and alerts.'
              : 'Manage your profile, security, notifications, privacy and help-desk requests.'}
        </p>
      </div>

      <div className="flex flex-col md:flex-row gap-8">
        <div className="w-full md:w-64 shrink-0">
          <div className="bg-white rounded-2xl shadow-sm border border-ui-border/30 overflow-hidden flex flex-col">
            {tabs.map(({ id, label, icon: Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`px-6 py-4 text-left font-bold flex items-center gap-3 transition-colors ${
                    isActive
                      ? 'text-brand-blue bg-brand-lightBlue/30 border-l-4 border-brand-blue'
                      : 'text-ui-text hover:bg-gray-50 border-l-4 border-transparent'
                  }`}
                >
                  <Icon size={18} />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 space-y-6">
          {activeTab === 'profile' && (
            <div className="bg-white rounded-2xl shadow-sm border border-ui-border/30 p-8">
              <h2 className="text-xl font-bold text-brand-dark mb-6">Public Profile</h2>
              <div className="flex items-center gap-6 mb-8">
                {user?.avatarUrl ? (
                  <img
                    src={resolveImageUrl(user.avatarUrl)}
                    alt={profile.name}
                    className="h-20 w-20 rounded-full object-cover shadow-md border-2 border-white"
                  />
                ) : (
                  <div className="h-20 w-20 rounded-full bg-brand-blue text-white flex items-center justify-center text-2xl font-black shadow-md border-2 border-white/20 select-none">
                    {profile.initials}
                  </div>
                )}
                <div>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleAvatarSelected}
                  />
                  <div className="flex flex-wrap gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={avatarBusy}
                      className="bg-ui-inputBg text-brand-blue font-bold px-4 py-2 rounded-lg text-xs hover:bg-ui-inputHover transition-colors border border-ui-border/10 disabled:opacity-60"
                    >
                      {avatarBusy ? 'Uploading…' : user?.avatarUrl ? 'Change Photo' : 'Upload Photo'}
                    </button>
                    {user?.avatarUrl && (
                      <button
                        type="button"
                        onClick={handleRemoveAvatar}
                        disabled={avatarBusy}
                        className="text-ui-danger font-bold px-3 py-2 rounded-lg text-xs hover:bg-red-50 disabled:opacity-60"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-ui-placeholder font-bold uppercase tracking-wider">
                    {profile.roleLabel} PROFILE
                  </p>
                </div>
              </div>
              <form className="space-y-5" onSubmit={handleSaveProfile}>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-2">
                      FIRST NAME
                    </label>
                    <input
                      type="text"
                      name="firstName"
                      required
                      defaultValue={profile.firstName}
                      className="w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-xl px-4 py-3 text-xs text-brand-dark outline-none font-bold shadow-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-2">
                      LAST NAME
                    </label>
                    <input
                      type="text"
                      name="lastName"
                      defaultValue={profile.lastName}
                      className="w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-xl px-4 py-3 text-xs text-brand-dark outline-none font-bold shadow-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-2">
                    EMAIL ADDRESS
                  </label>
                  <input
                    type="email"
                    name="email"
                    required
                    defaultValue={profile.email}
                    className="w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-xl px-4 py-3 text-xs text-brand-dark outline-none font-bold shadow-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={LABEL_CLS}>PHONE NUMBER</label>
                    <input type="tel" name="phone" defaultValue={profile.phone} placeholder="+92 300 1234567" className={INPUT_CLS} />
                  </div>
                  {activeRole !== 'admin' && (
                    <div>
                      <label className={LABEL_CLS}>CNIC</label>
                      <input name="cnic" defaultValue={user?.cnic || ''} placeholder="00000-0000000-0" pattern="\d{5}-\d{7}-\d" title="Format: 00000-0000000-0" className={INPUT_CLS} />
                    </div>
                  )}
                </div>
                <div>
                  <label className={LABEL_CLS}>{activeRole === 'admin' ? 'OFFICE' : activeRole === 'worker' ? 'HOME AREA' : 'RESIDENTIAL SECTOR / AREA'}</label>
                  <input name="area" defaultValue={user?.area || ''} placeholder={activeRole === 'admin' ? 'e.g. MCM Head Office, Sector F-1' : 'e.g. Sector F-1, Mirpur'} className={INPUT_CLS} />
                </div>
                <p className="text-[10px] font-bold text-ui-placeholder">
                  Member since {user?.createdAt ? new Date(user.createdAt).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}
                </p>
                <div className="pt-4 flex justify-between items-center border-t border-ui-border/20">
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      navigate('/login', { replace: true });
                    }}
                    className="text-xs font-extrabold text-ui-danger hover:underline"
                  >
                    Logout Session
                  </button>
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="bg-brand-blue text-white font-bold py-2.5 px-6 rounded-xl shadow-[0_4px_14px_rgba(0,49,120,0.3)] hover:bg-blue-800 transition-all active:scale-95 text-xs disabled:opacity-60"
                  >
                    {savingProfile ? 'Saving…' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'field' && activeRole === 'worker' && <FieldProfilePanel user={user} />}
          {activeTab === 'support' && activeRole !== 'admin' && <SupportPanel role={activeRole} />}
          {activeTab === 'system' && activeRole === 'admin' && <SystemPanel />}

          {activeTab === 'security' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl shadow-sm border border-ui-border/30 p-8">
                <h2 className="text-xl font-bold text-brand-dark mb-2">Password & Authentication</h2>
                <p className="text-xs text-ui-text font-medium mb-6">
                  Update your portal password, sign-in alerts and auto logout for {profile.roleLabel} access.
                </p>
                <form className="space-y-4" onSubmit={handleChangePassword}>
                  <div>
                    <label className="block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-2">
                      CURRENT PASSWORD
                    </label>
                    <div className="relative">
                      <input
                        type={showCurrentPw ? 'text' : 'password'}
                        value={passwords.current}
                        onChange={(e) => setPasswords((p) => ({ ...p, current: e.target.value }))}
                        className="w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-xl px-4 py-3 pr-10 text-xs text-brand-dark outline-none font-bold shadow-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-ui-placeholder"
                      >
                        {showCurrentPw ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-2">
                      NEW PASSWORD
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPw ? 'text' : 'password'}
                        value={passwords.next}
                        onChange={(e) => setPasswords((p) => ({ ...p, next: e.target.value }))}
                        className="w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-xl px-4 py-3 pr-10 text-xs text-brand-dark outline-none font-bold shadow-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-ui-placeholder"
                      >
                        {showNewPw ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-2">
                      CONFIRM NEW PASSWORD
                    </label>
                    <input
                      type="password"
                      value={passwords.confirm}
                      onChange={(e) => setPasswords((p) => ({ ...p, confirm: e.target.value }))}
                      className="w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-xl px-4 py-3 text-xs text-brand-dark outline-none font-bold shadow-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="bg-brand-blue text-white font-bold py-2.5 px-6 rounded-xl text-xs hover:bg-blue-800 transition-all disabled:opacity-60"
                  >
                    {savingPassword ? 'Updating…' : 'Update Password'}
                  </button>
                </form>
              </div>

              <div className="bg-white rounded-2xl shadow-sm border border-ui-border/30 p-8">
                <h3 className="text-sm font-black text-brand-dark mb-4">Session & Alerts</h3>
                <ToggleRow
                  label="Login alerts"
                  description="Email me every time my account is signed in to, with the time, IP address and device."
                  checked={security.loginAlerts}
                  onChange={(v) => saveSecurityNow({ loginAlerts: v })}
                />
                <p className="text-[10px] text-ui-placeholder font-semibold py-2">
                  Changing your password signs out all your other devices.
                </p>
                <div className="pt-3">
                  <label className="block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-2">
                    AUTO LOGOUT AFTER (MINUTES)
                  </label>
                  <select
                    value={security.sessionTimeout}
                    onChange={(e) => saveSecurityNow({ sessionTimeout: e.target.value })}
                    className="w-full bg-ui-inputBg rounded-xl px-4 py-3 text-xs font-bold text-brand-dark outline-none border border-transparent focus:border-brand-blue"
                  >
                    <option value="15">15</option>
                    <option value="30">30</option>
                    <option value="60">60</option>
                    <option value="120">120</option>
                  </select>
                  <p className="text-[10px] text-ui-placeholder font-semibold mt-2">Changes save automatically.</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'notifications' && (
            <div className="bg-white rounded-2xl shadow-sm border border-ui-border/30 p-8">
              <h2 className="text-xl font-bold text-brand-dark mb-2">Notifications</h2>
              <p className="text-xs text-ui-text font-medium mb-6">{prefsHint}</p>
              <NotificationList key={notifTick} role={activeRole} onRefresh={refreshNotifications} />
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="bg-white rounded-2xl shadow-sm border border-ui-border/30 p-8">
              <h2 className="text-xl font-bold text-brand-dark mb-2">Privacy & Data</h2>
              <p className="text-xs text-ui-text font-medium mb-6">
                Control how your {profile.roleLabel} data is used within the Mirpur Municipal portal.
              </p>
              <form onSubmit={handleSavePrivacy}>
                {activeRole === 'citizen' && (
                  <ToggleRow
                    label="Auto-detect my location when reporting"
                    description="Uses your device GPS to pin new reports. Turn off to always pick the spot on the map yourself."
                    checked={privacy.shareLocation}
                    onChange={(v) => setPrivacy((p) => ({ ...p, shareLocation: v }))}
                  />
                )}
                {activeRole === 'worker' && (
                  <ToggleRow
                    label="Share live GPS with dispatch"
                    description="Lets dispatch route the nearest crew to new jobs. Turning it off also deletes your last shared position."
                    checked={privacy.shareLocation}
                    onChange={(v) => setPrivacy((p) => ({ ...p, shareLocation: v }))}
                  />
                )}
                {activeRole !== 'admin' && (
                  <ToggleRow
                    label="Email notifications"
                    description={
                      activeRole === 'worker'
                        ? 'Email me when I am assigned a task, a citizen verifies my work, or dispatch replies.'
                        : 'Email me when my report is assigned, worked on, needs my verification, or is closed.'
                    }
                    checked={privacy.emailUpdates}
                    onChange={(v) => setPrivacy((p) => ({ ...p, emailUpdates: v }))}
                  />
                )}
                {activeRole === 'admin' && (
                  <p className="text-[11px] text-ui-text font-medium py-2">
                    Admin alerts appear in the Notifications tab. Audit exports always record which administrator created them.
                  </p>
                )}

                <div className="mt-6 p-4 rounded-xl bg-ui-inputBg/50 border border-ui-border/10">
                  <h3 className="text-xs font-black text-brand-dark mb-1">Your data</h3>
                  <p className="text-[10px] text-ui-text font-medium mb-3">
                    Download everything linked to your account, or permanently delete it.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleExportData}
                      disabled={exporting}
                      className="text-[10px] font-black text-brand-blue border border-brand-blue/20 px-3 py-2 rounded-lg hover:bg-brand-lightBlue/20"
                    >
                      {exporting ? 'Preparing…' : 'Export My Data'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteAccount}
                      disabled={deleting}
                      className="text-[10px] font-black text-ui-danger border border-red-200 px-3 py-2 rounded-lg hover:bg-red-50"
                    >
                      {deleting ? 'Deleting…' : 'Delete My Account'}
                    </button>
                  </div>
                </div>

                <div className="pt-6 flex justify-end">
                  <button
                    type="submit"
                    className="bg-brand-blue text-white font-bold py-2.5 px-6 rounded-xl text-xs hover:bg-blue-800 transition-all"
                  >
                    Save Privacy Settings
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
