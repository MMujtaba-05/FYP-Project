import { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { handleImageError } from '../../utils/imageUpload';
import SeverityVote from '../../components/common/SeverityVote';
import {
  Search,
  Clock,
  MapPin,
  Calendar,
  MessageSquare,
  Star,
  XCircle,
  Check,
  ShieldCheck,
  RefreshCw,
  Bell,
  Camera
} from 'lucide-react';
import {
  getTickets,
  resolveTicket,
  reopenTicket,
  mapTicketForTracking,
  isAwaitingCitizenVerification,
  getCitizenNotifications,
  markNotificationsReadForTicket,
  TICKETS_UPDATED_EVENT,
  NOTIFICATIONS_UPDATED_EVENT,
  STATUS_REPORTED,
  STATUS_ASSIGNED,
  STATUS_IN_PROGRESS,
  STATUS_AWAITING_VERIFICATION,
  STATUS_RESOLVED,
  STATUS_HELP_PENDING,
  STATUS_DELAYED,
  isMyReport,
  fetchTicketById,
  getTicketById
} from '../../utils/ticketState';

const PIPELINE_STEPS = [STATUS_REPORTED, STATUS_ASSIGNED, STATUS_IN_PROGRESS, STATUS_AWAITING_VERIFICATION, STATUS_RESOLVED];

// Map odd statuses (DELAYED, HELP PENDING) onto pipeline step index for progress bar
// Progress bar pipeline indicator ke liye ticket status ko sequential index (0-4) me convert karta hai
const getPipelineStepIndex = (status) => {
  const idx = PIPELINE_STEPS.indexOf(status);
  if (idx >= 0) return idx;
  if (status === STATUS_HELP_PENDING || status === STATUS_DELAYED) return 1;
  return 2;
};

// Lookup dict of live tickets (from the API-backed store) keyed by uppercase ID
const buildReportDict = () => {
  const dict = {};
  getTickets().forEach((t) => {
    dict[t.id.toUpperCase()] = mapTicketForTracking(t);
  });
  return dict;
};

// Citizen tracking detail view component
export default function TrackReport() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // Deep-linked ID (router state or ?id= so refresh/bookmarks work), else the citizen's most recent report
  const initialId = (
    location.state?.trackingId ||
    searchParams.get('id') ||
    getTickets().find(isMyReport)?.id ||
    ''
  ).toUpperCase();

  // 'idle' | 'searching' (asking the server for an ID not in the cache)
  const [lookupStatus, setLookupStatus] = useState('idle');

  // Shown after the citizen sends a fix back to the crew
  const [reopenNotice, setReopenNotice] = useState('');

  // The citizen's own reports, for the quick-pick list when nothing is selected
  const [myReports, setMyReports] = useState(() => getTickets().filter(isMyReport));

  // Search input state
  const [searchId, setSearchId] = useState(initialId);

  // Active searched report metadata object state
  const [activeReport, setActiveReport] = useState(null);

  // Form submit track toggle state
  const [, setHasSearched] = useState(false);

  // Error alert message string state
  const [errorMsg, setErrorMsg] = useState('');

  // Sync timestamp indicator state
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  // Verification request banner trigger notification object state
  const [pendingAlert, setPendingAlert] = useState(null);

  // Citizen star rating count state
  const [rating, setRating] = useState(0);

  // Star cursor hover selection count state
  const [hoverRating, setHoverRating] = useState(0);

  // Citizen text feedback review comment state
  const [feedbackText, setFeedbackText] = useState('');

  // Submit button loader spinner toggle
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [reopening, setReopening] = useState(false);

  // Shows a report from the live cache; returns false when it is not cached
  const showCachedReport = useCallback((key, resetFeedback) => {
    const dict = buildReportDict();
    if (!dict[key]) return false;
    setActiveReport(dict[key]);
    setErrorMsg('');
    setHasSearched(true);
    setLookupStatus('idle');
    setLastSyncedAt(new Date());

    const unread = getCitizenNotifications().find(
      (n) => !n.read && n.ticketId?.toUpperCase() === key && n.type === 'verification_required'
    );
    setPendingAlert(unread || null);

    if (resetFeedback) {
      setRating(0);
      setFeedbackText('');
      setReopenNotice('');
    }
    return true;
  }, []);

  // Specific ticket search and load operations handle helper
  const loadReportById = useCallback(
    (id, { resetFeedback = false } = {}) => {
      const key = id.trim().toUpperCase();
      if (!key) return false;
      if (showCachedReport(key, resetFeedback)) return true;

      // Not in the local cache yet — ask the server before reporting "not found"
      setLookupStatus('searching');
      setErrorMsg('');
      setPendingAlert(null);
      fetchTicketById(key).then((t) => {
        if (t && showCachedReport(key, resetFeedback)) return;
        setLookupStatus('idle');
        setActiveReport(null);
        setHasSearched(true);
        setErrorMsg(
          `No report matches "${key}". Check the ticket ID on your confirmation receipt (e.g. MCM-2026-12345).`
        );
      });
      return false;
    },
    [showCachedReport]
  );

  // Keep ?id= in the address bar in sync so refresh and shared links reopen the same report
  useEffect(() => {
    const id = activeReport?.trackingId;
    if (id && searchParams.get('id') !== id) setSearchParams({ id }, { replace: true, state: location.state });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeReport?.trackingId]);

  // Quick-pick list stays current with polling
  useEffect(() => {
    const sync = () => setMyReports(getTickets().filter(isMyReport));
    window.addEventListener(TICKETS_UPDATED_EVENT, sync);
    return () => window.removeEventListener(TICKETS_UPDATED_EVENT, sync);
  }, []);

  const openReport = (id) => {
    setSearchId(id);
    loadReportById(id, { resetFeedback: true });
  };

  // React routing state updates trigger page transitions
  // Initial load once
  useEffect(() => {
    if (initialId) loadReportById(initialId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live refresh whenever the store syncs with the API (polling every few seconds)
  useEffect(() => {
    const refresh = () => {
      if (activeReport?.trackingId) loadReportById(activeReport.trackingId);
    };
    window.addEventListener(TICKETS_UPDATED_EVENT, refresh);
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, refresh);
    return () => {
      window.removeEventListener(TICKETS_UPDATED_EVENT, refresh);
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, refresh);
    };
  }, [activeReport?.trackingId, loadReportById]);

  // Route state tracking parameter listener
  useEffect(() => {
    if (location.state?.trackingId) {
      const id = location.state.trackingId.toUpperCase();
      setSearchId(id);
      loadReportById(id, { resetFeedback: true });
    }
  }, [location.state?.trackingId, loadReportById]);

  // Form search box query submission handler
  const handleSearch = (e) => {
    e.preventDefault();
    loadReportById(searchId, { resetFeedback: true });
  };

  // Resolution approval form submission and ticket resolution state update trigger
  const handleConfirmResolution = async () => {
    if (!rating) {
      alert('Please select a star rating to confirm the quality of work.');
      return;
    }
    if (!activeReport?.trackingId) return;
    setSubmittingFeedback(true);
    const updated = await resolveTicket(activeReport.trackingId, rating, feedbackText);
    setSubmittingFeedback(false);
    if (!updated) return; // error toast already shown
    markNotificationsReadForTicket(activeReport.trackingId);
    setActiveReport(mapTicketForTracking(updated));
    setPendingAlert(null);
  };

  // Reopens ticket when citizen rejects work quality
  const handleNotFixedYet = async () => {
    if (!activeReport?.trackingId || reopening) return;
    const confirmReopen = window.confirm(
      "Are you sure this issue is not fixed? We'll notify the maintenance team and move the ticket back to In Progress."
    );
    if (!confirmReopen) return;

    const reason = window.prompt('Briefly describe what is still wrong (optional):');
    if (reason === null) return; // cancelled
    setReopening(true);
    const updated = await reopenTicket(activeReport.trackingId, reason.trim() || 'Citizen reported issue is still active.');
    setReopening(false);
    if (!updated) return;
    markNotificationsReadForTicket(activeReport.trackingId);
    setActiveReport(mapTicketForTracking(updated));
    setRating(0);
    setFeedbackText('');
    setPendingAlert(null);
    setReopenNotice(`Sent back to ${updated.assignedWorker || 'the field crew'}. You'll be asked to verify again once a new after-work photo is uploaded.`);
  };

  const activeStepIdx = activeReport ? getPipelineStepIndex(activeReport.status) : 0;
  // Full ticket from the live store (priority, vote counts, my vote) for the community priority card
  const rawTicket = activeReport ? getTicketById(activeReport.trackingId) : null;
  // Only the citizen who filed the report can approve or reject the fix
  const needsVerification =
    activeReport && isAwaitingCitizenVerification(activeReport.status) && isMyReport(activeReport);
  const displayStatus = needsVerification ? 'AWAITING YOUR VERIFICATION' : activeReport?.status;

  return (
    <div className="flex-1 w-full bg-brand-bg min-h-full overflow-y-auto px-4 py-6 sm:px-6 sm:py-8 select-none">
      <div className="max-w-[1300px] mx-auto space-y-6">
        <div className="bg-white border border-ui-border/20 rounded-2xl p-5 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="leading-tight">
            <h1 className="text-xl font-black text-brand-dark tracking-tight">Track Incident</h1>
            <p className="text-xs text-ui-placeholder font-bold">
              Live updates every few seconds
              {lastSyncedAt && (
                <span className="text-brand-blue ml-1">
                  · synced {lastSyncedAt.toLocaleTimeString()}
                </span>
              )}
            </p>
          </div>
          <form onSubmit={handleSearch} className="flex gap-2 w-full md:w-auto max-w-md flex-1">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ui-placeholder" size={15} />
              <input
                type="text"
                placeholder="Enter Ticket ID (e.g. MCM-92831)..."
                value={searchId}
                onChange={(e) => setSearchId(e.target.value)}
                className="w-full bg-ui-inputBg/40 border border-transparent focus:border-brand-blue/30 focus:bg-white text-brand-dark pl-10 pr-4 py-2.5 rounded-xl text-xs outline-none transition-all placeholder:text-ui-placeholder font-bold"
              />
            </div>
            <button
              type="submit"
              className="bg-brand-blue hover:bg-blue-800 text-white font-extrabold text-xs px-5 py-2.5 rounded-xl transition-all shadow-md shrink-0"
            >
              SEARCH
            </button>
          </form>
        </div>

        {pendingAlert && activeReport && (
          <div className="bg-brand-lightBlue border border-brand-blue/25 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm animate-in fade-in duration-300">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-brand-blue text-white rounded-xl shrink-0">
                <Bell size={18} />
              </div>
              <div>
                <p className="text-xs font-black text-brand-dark">{pendingAlert.title}</p>
                <p className="text-[11px] text-ui-text font-semibold mt-0.5">{pendingAlert.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => markNotificationsReadForTicket(activeReport.trackingId)}
              className="text-[10px] font-bold text-brand-blue hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {lookupStatus === 'searching' && (
          <div className="bg-white border border-ui-border/20 text-brand-dark px-5 py-3 rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm">
            <RefreshCw className="text-brand-blue shrink-0 animate-spin" size={15} />
            <span>Looking up {searchId.trim().toUpperCase()}…</span>
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-950 px-5 py-3 rounded-xl text-xs font-bold flex items-center gap-2">
            <XCircle className="text-red-600 shrink-0" size={15} />
            <span>{errorMsg}</span>
          </div>
        )}

        {!activeReport && lookupStatus !== 'searching' && (
          <div className="bg-white rounded-3xl border border-ui-border/20 p-6 shadow-sm space-y-4">
            <span className="text-[10px] font-black text-ui-placeholder tracking-widest uppercase block border-b border-ui-border/10 pb-2">
              YOUR REPORTS
            </span>
            {myReports.length === 0 ? (
              <div className="text-center py-6 space-y-3">
                <p className="text-xs font-bold text-ui-placeholder">
                  You haven&apos;t filed any reports yet. Enter a ticket ID above, or file a new report.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/citizen/report')}
                  className="bg-brand-blue hover:bg-blue-800 text-white font-extrabold text-xs px-5 py-2.5 rounded-xl shadow-md"
                >
                  File a Report
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {myReports.slice(0, 8).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => openReport(t.id)}
                    className="text-left p-4 bg-ui-inputBg/40 hover:bg-ui-inputBg border border-ui-border/10 rounded-2xl flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-black text-brand-blue font-mono tracking-wider">{t.id}</span>
                      <p className="text-xs font-bold text-brand-dark truncate">{t.title}</p>
                    </div>
                    <span
                      className={`text-[9px] font-black px-2 py-1 rounded-md border uppercase tracking-wider shrink-0 ${
                        t.status === STATUS_RESOLVED
                          ? 'text-green-600 bg-green-50 border-green-200'
                          : isAwaitingCitizenVerification(t.status)
                            ? 'text-brand-blue bg-brand-lightBlue border-brand-blue/20'
                            : 'text-amber-600 bg-amber-50 border-amber-200'
                      }`}
                    >
                      {isAwaitingCitizenVerification(t.status) ? 'VERIFY NOW' : t.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {activeReport && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 space-y-6">
              <div className="bg-white rounded-3xl border border-ui-border/20 p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ui-border/10 pb-3">
                  <div className="space-y-1">
                    <span className="text-[10px] font-black text-brand-blue font-mono tracking-wider">
                      TICKET #{activeReport.trackingId}
                    </span>
                    <h2 className="text-xl font-black text-brand-dark tracking-tight leading-tight">
                      {activeReport.title}
                    </h2>
                  </div>
                  <span
                    className={`text-[10px] font-black px-3 py-1 rounded-md border tracking-wider uppercase ${
                      activeReport.status === STATUS_RESOLVED
                        ? 'text-green-600 bg-green-50 border-green-200'
                        : needsVerification
                          ? 'text-brand-blue bg-brand-lightBlue border-brand-blue/20 animate-pulse'
                          : 'text-amber-600 bg-amber-50 border-amber-200'
                    }`}
                  >
                    {displayStatus}
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-ui-placeholder font-semibold flex-wrap">
                    <Calendar size={14} className="text-brand-blue" />
                    <span>Reported on {activeReport.reportedDate}</span>
                    <span className="w-1 h-1 rounded-full bg-ui-border" />
                    <MapPin size={14} className="text-brand-blue" />
                    <span>{activeReport.location}</span>
                    {activeReport.assignedWorker !== 'Unassigned' && (
                      <>
                        <span className="w-1 h-1 rounded-full bg-ui-border" />
                        <span>Technician: {activeReport.assignedWorker}</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-ui-text leading-relaxed font-semibold bg-brand-bg/50 p-4 rounded-2xl border border-ui-border/10">
                    {activeReport.description}
                  </p>
                </div>
              </div>

              {/* Citizens' severity votes decide the priority; any citizen can vote or change their vote */}
              {rawTicket && (
                <div className="bg-white rounded-3xl border border-ui-border/20 p-6 shadow-sm space-y-3">
                  <span className="text-[10px] font-black text-ui-placeholder tracking-widest uppercase block border-b border-ui-border/10 pb-2">
                    COMMUNITY PRIORITY
                  </span>
                  <SeverityVote ticket={rawTicket} />
                  <p className="text-[10px] text-ui-placeholder font-semibold">
                    Priority is the average of every citizen&apos;s vote. Critical and urgent reports are dispatched first.
                  </p>
                </div>
              )}

              <div className="bg-white rounded-3xl border border-ui-border/20 p-6 shadow-sm space-y-5">
                <span className="text-[10px] font-black text-ui-placeholder tracking-widest uppercase block border-b border-ui-border/10 pb-2">
                  RESOLUTION PIPELINE
                </span>
                <div className="relative flex justify-between items-center w-full px-2">
                  <div className="absolute top-[18px] left-[5%] right-[5%] h-1 bg-ui-inputBg/50 z-0">
                    <div
                      className="bg-green-500 h-full rounded-full transition-all duration-700"
                      style={{ width: `${(activeStepIdx / (PIPELINE_STEPS.length - 1)) * 100}%` }}
                    />
                  </div>
                  {PIPELINE_STEPS.map((step, idx) => {
                    const isCompleted = idx < activeStepIdx;
                    const isActive = idx === activeStepIdx;
                    const label = step === STATUS_AWAITING_VERIFICATION ? 'VERIFY' : step;

                    return (
                      <div key={step} className="flex flex-col items-center z-10 relative max-w-[4.5rem]">
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-all duration-300 ${
                            isCompleted
                              ? 'bg-green-500 border-green-400 text-white shadow-sm'
                              : isActive
                                ? 'bg-white border-brand-blue text-brand-blue shadow-md scale-110'
                                : 'bg-white border-ui-border/60 text-ui-placeholder'
                          }`}
                        >
                          {isCompleted ? (
                            <Check size={14} className="stroke-[3]" />
                          ) : (
                            <span className="text-xs font-mono font-black">{idx + 1}</span>
                          )}
                        </div>
                        <span
                          className={`text-[8px] font-black tracking-wider mt-2.5 uppercase text-center leading-tight ${
                            isActive
                              ? 'text-brand-blue font-extrabold'
                              : isCompleted
                                ? 'text-green-600'
                                : 'text-ui-placeholder/80'
                          }`}
                        >
                          {label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white rounded-3xl border border-ui-border/20 p-6 shadow-sm space-y-4">
                <span className="text-[10px] font-black text-ui-placeholder tracking-widest uppercase block border-b border-ui-border/10 pb-2">
                  PHOTO VERIFICATION GRID
                </span>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="relative rounded-2xl overflow-hidden border border-ui-border/25 bg-black h-48 shadow-sm">
                    {activeReport.beforePhoto ? (
                      <a href={activeReport.beforePhoto} target="_blank" rel="noreferrer" title="Open full-size photo">
                        <img
                          src={activeReport.beforePhoto}
                          alt="Before repair"
                          onError={handleImageError}
                          className="w-full h-full object-cover opacity-80 hover:opacity-100 transition-opacity"
                        />
                      </a>
                    ) : (
                      <div className="h-full flex items-center justify-center text-ui-placeholder text-xs font-bold">
                        No before photo
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
                    <div className="absolute bottom-3 left-4 text-white">
                      <span className="text-[9px] font-black text-amber-300 bg-amber-500/20 border border-amber-400/30 px-2 py-0.5 rounded-md uppercase tracking-wider">
                        BEFORE
                      </span>
                      <h4 className="text-xs font-extrabold mt-1">Initial Citizen Submission</h4>
                    </div>
                  </div>

                  <div className="relative rounded-2xl overflow-hidden border border-ui-border/25 bg-black h-48 shadow-sm">
                    {activeReport.afterPhoto ? (
                      <>
                        <a href={activeReport.afterPhoto} target="_blank" rel="noreferrer" title="Open full-size photo">
                          <img
                            src={activeReport.afterPhoto}
                            alt="After repair"
                            onError={handleImageError}
                            className="w-full h-full object-cover opacity-85 hover:opacity-100 transition-opacity"
                          />
                        </a>
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
                        <div className="absolute bottom-3 left-4 text-white">
                          <span className="text-[9px] font-black text-green-300 bg-green-500/20 border border-green-400/30 px-2 py-0.5 rounded-md uppercase tracking-wider">
                            AFTER
                          </span>
                          <h4 className="text-xs font-extrabold mt-1">
                            {activeReport.assignedWorker} — Field Verification
                          </h4>
                        </div>
                        {needsVerification && (
                          <div className="absolute top-3 right-3 bg-brand-blue text-white text-[9px] font-black px-2 py-1 rounded-lg flex items-center gap-1 shadow-md">
                            <Camera size={10} />
                            NEW
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="h-full w-full bg-ui-inputBg/10 border-2 border-dashed border-ui-border/30 flex flex-col items-center justify-center text-center p-4">
                        <RefreshCw className="text-ui-placeholder mb-2 stroke-[1.5]" size={24} />
                        <span className="text-xs font-bold text-brand-dark">Awaiting After-Work Photo</span>
                        <p className="text-[10px] text-ui-placeholder font-medium max-w-xs mt-1">
                          You&apos;ll be notified when the technician uploads completion proof. The case won&apos;t close until you verify it.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-3xl border border-ui-border/20 p-6 shadow-sm space-y-6">
                <span className="text-[10px] font-black text-ui-placeholder tracking-widest uppercase block border-b border-ui-border/10 pb-2">
                  ACTIVITY LOG
                </span>
                <div className="relative border-l border-ui-border/40 pl-6 ml-3 space-y-6">
                  {activeReport.updates.map((update, idx) => (
                    <div key={`${update.time}-${idx}`} className="relative">
                      <div
                        className={`absolute -left-[29px] top-1.5 w-3.5 h-3.5 rounded-full border-2 bg-white flex items-center justify-center ${
                          update.type === 'citizen'
                            ? 'border-brand-blue bg-brand-lightBlue'
                            : 'border-green-500 bg-green-50'
                        }`}
                      >
                        <div
                          className={`w-1.5 h-1.5 rounded-full ${
                            update.type === 'citizen' ? 'bg-brand-blue' : 'bg-green-500'
                          }`}
                        />
                      </div>
                      <div className="bg-ui-inputBg/20 border border-ui-border/10 rounded-2xl p-4 leading-tight space-y-1.5">
                        <div className="flex justify-between items-center">
                          <span className="text-[9px] font-black font-mono text-brand-blue">{update.time}</span>
                          <span
                            className={`text-[8px] font-black px-2 py-0.5 rounded border uppercase tracking-wider ${
                              update.type === 'citizen'
                                ? 'text-brand-blue border-brand-blue/10 bg-brand-lightBlue/30'
                                : 'text-green-700 border-green-200 bg-green-50'
                            }`}
                          >
                            {update.type}
                          </span>
                        </div>
                        <h4 className="text-xs font-black text-brand-dark">{update.title}</h4>
                        <p className="text-xs text-ui-text leading-relaxed font-semibold italic">
                          &ldquo;{update.desc}&rdquo;
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 space-y-6">
              <div className="bg-white rounded-3xl border border-ui-border/20 p-5 shadow-sm space-y-5 relative overflow-hidden">
                {activeReport.status === STATUS_RESOLVED ? (
                  <div className="text-center py-6 space-y-4">
                    <div className="h-14 w-14 rounded-full bg-green-50 border border-green-200 text-green-600 flex items-center justify-center mx-auto shadow-md">
                      <ShieldCheck size={28} className="stroke-[2.5]" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-base font-black text-brand-dark">Resolution Confirmed</h3>
                      <p className="text-xs text-ui-text leading-relaxed font-medium">
                        Thank you! Your feedback helps the Municipal Corporation Mirpur maintain service standards.
                      </p>
                    </div>
                    {activeReport.rating > 0 && (
                      <div className="flex justify-center gap-1" aria-label={`Rated ${activeReport.rating} of 5`}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            size={18}
                            className={star <= activeReport.rating ? 'fill-amber-400 stroke-amber-500' : 'stroke-ui-border text-transparent'}
                          />
                        ))}
                      </div>
                    )}
                    <div className="text-[10px] font-black text-brand-blue bg-brand-lightBlue/40 border border-brand-blue/10 px-3 py-1.5 rounded-xl w-fit mx-auto">
                      STATUS: CASE CLOSED
                    </div>
                  </div>
                ) : needsVerification ? (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <span className="text-[10px] font-black text-ui-placeholder tracking-widest uppercase block border-b border-ui-border/10 pb-2 mb-1">
                        VERIFICATION REQUIRED
                      </span>
                      <h3 className="text-base font-black text-brand-dark">Confirm the Repair</h3>
                      <p className="text-xs text-ui-text leading-relaxed font-medium">
                        {activeReport.assignedWorker} uploaded an after-work photo. Review it above, then confirm or
                        report that the issue persists. The ticket cannot be closed until you verify.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-ui-placeholder uppercase tracking-wider">
                        RATE THE QUALITY OF WORK
                      </label>
                      <div className="flex gap-2">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setRating(star)}
                            onMouseEnter={() => setHoverRating(star)}
                            onMouseLeave={() => setHoverRating(0)}
                            className="p-1 rounded-lg transition-transform active:scale-90 hover:bg-brand-lightBlue/30 text-amber-400"
                          >
                            <Star
                              size={24}
                              className={
                                star <= (hoverRating || rating)
                                  ? 'fill-amber-400 stroke-amber-500'
                                  : 'stroke-ui-border text-transparent'
                              }
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-ui-placeholder uppercase tracking-wider">
                        COMMENT OR FEEDBACK
                      </label>
                      <textarea
                        value={feedbackText}
                        maxLength={1000}
                        onChange={(e) => setFeedbackText(e.target.value)}
                        placeholder="Tell us about your experience..."
                        rows={4}
                        className="w-full bg-ui-inputBg/40 border border-transparent focus:border-brand-blue/30 focus:bg-white text-brand-dark p-3.5 rounded-2xl text-xs outline-none transition-all placeholder:text-ui-placeholder font-bold"
                      />
                    </div>
                    <div className="space-y-3 pt-2">
                      <button
                        onClick={handleConfirmResolution}
                        disabled={submittingFeedback || !activeReport.afterPhoto}
                        className={`w-full py-3.5 rounded-2xl text-xs font-black tracking-widest uppercase transition-all shadow-md flex items-center justify-center gap-1.5 text-white ${
                          rating && activeReport.afterPhoto
                            ? 'bg-green-600 hover:bg-green-700 shadow-green-600/10 active:scale-97'
                            : 'bg-ui-border text-ui-placeholder cursor-not-allowed'
                        }`}
                      >
                        {submittingFeedback ? (
                          <span>SUBMITTING...</span>
                        ) : (
                          <>
                            <Check size={14} className="stroke-[3]" />
                            <span>Confirm & Resolve</span>
                          </>
                        )}
                      </button>
                      <button
                        onClick={handleNotFixedYet}
                        disabled={reopening || submittingFeedback}
                        className="w-full bg-white hover:bg-ui-inputBg/20 disabled:opacity-60 text-red-600 border border-red-200 hover:border-red-300 font-black text-xs py-3.5 rounded-2xl transition-all text-center"
                      >
                        {reopening ? 'Sending back to crew…' : <>It&apos;s Not Fixed Yet</>}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-6 space-y-4">
                    <div className="h-14 w-14 rounded-full bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto shadow-md">
                      <Clock size={28} className="stroke-[2.5] animate-spin" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-base font-black text-brand-dark">Tracking Active</h3>
                      <p className="text-xs text-ui-text leading-relaxed font-medium">
                        {isAwaitingCitizenVerification(activeReport.status) && !isMyReport(activeReport)
                          ? 'The technician has uploaded completion proof. Waiting for the citizen who filed this report to verify it.'
                          : "This page refreshes automatically. You'll get an in-app alert when the technician uploads after-work photos and your verification is needed."}
                      </p>
                    </div>
                    {reopenNotice && (
                      <p role="status" className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                        {reopenNotice}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="bg-gradient-to-br from-[#00173b] to-[#002b66] text-white border border-white/5 rounded-3xl p-5 shadow-md flex items-center justify-between">
                <div className="space-y-1">
                  <span className="text-[9px] font-black text-brand-midBlue uppercase tracking-widest block">
                    NEED ASSISTANCE?
                  </span>
                  <h4 className="text-xs font-black text-brand-lightBlue leading-tight">Contact a Specialist</h4>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    navigate('/support', {
                      state: {
                        category: 'complaint',
                        ticketId: activeReport?.trackingId || '',
                        subject: activeReport ? `Question about ${activeReport.trackingId}` : '',
                      },
                    })
                  }
                  title="Contact the municipal help desk"
                  aria-label="Contact a specialist"
                  className="w-10 h-10 rounded-xl bg-brand-blue hover:bg-blue-800 text-white flex items-center justify-center transition-colors shadow-sm shrink-0 border border-white/10"
                >
                  <MessageSquare size={16} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
