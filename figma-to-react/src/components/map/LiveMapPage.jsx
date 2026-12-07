import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import MirpurMap, { createIssueIcon } from './MirpurMap';
import SeverityVote from '../common/SeverityVote';
import { useNavigate } from 'react-router-dom';
import {
  ThumbsUp,
  Info,
  ChevronRight,
  Plus,
  ArrowLeft,
  User,
  Briefcase,
  Map as MapIcon,
  PanelLeftClose,
  PanelLeftOpen,
  ListFilter,
  X,
} from 'lucide-react';
import {
  requestClaim,
  withdrawClaim,
  TICKETS_UPDATED_EVENT,
  STATUS_REPORTED,
  STATUS_HELP_PENDING,
  STATUS_DELAYED,
  STATUS_IN_PROGRESS,
  STATUS_RESOLVED,
} from '../../utils/ticketState';
import {
  buildMapIssues,
} from '../../utils/liveMapHelpers';

// Repeated styling strings for optimization
const TXT_XS_BOLD = 'text-[10px] font-bold';
const TEXT_BRAND_BLUE = 'text-[10px] font-bold text-brand-blue';
const BTN_ACTION_UNDERLINE = 'text-[10px] font-bold text-brand-blue hover:underline ml-auto';

// Width the report list panel covers on the left of the map (panel + its left margin)
const PANEL_OFFSET = 460;
const isSmallScreen = () => typeof window !== 'undefined' && window.innerWidth < 768;

// Pin click popup — role-specific actions (upvote, dispatch, claim)
// Map pin par click karne par jo detail box khulta hai use render karta hai
function IssuePopup({ issue, mode, onNavigateTrack, onDispatch, onClaimJob, onWithdrawClaim, onClose }) {
  return (
    <div className="w-full font-sans">
      <div className="flex justify-between items-start gap-2 mb-2">
        <span className={`${TXT_XS_BOLD} px-2 py-0.5 rounded border ${issue.priorityColor}`}>
          {issue.priority}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-ui-placeholder hover:text-brand-dark text-xs font-bold"
        >
          ×
        </button>
      </div>
      <p className="text-[9px] font-mono text-brand-blue mb-0.5">{issue.id}</p>
      <h4 className="font-bold text-sm text-brand-dark mb-1 leading-snug">{issue.title}</h4>
      <p className="text-xs text-ui-text line-clamp-3 mb-2">{issue.desc}</p>
      <div className="text-[10px] text-ui-placeholder space-y-0.5 mb-2">
        <p><strong className="text-brand-dark">Location:</strong> {issue.location}</p>
        <p><strong className="text-brand-dark">Category:</strong> {issue.category}</p>
        <p><strong className="text-brand-dark">Citizen:</strong> {issue.citizenName}</p>
        <p>
          <strong className="text-brand-dark">Status:</strong> {issue.status}
          {issue.assignedWorker !== 'Unassigned' && ` · ${issue.assignedWorker}`}
        </p>
      </div>
      {/* Every citizen votes how serious it is; the votes decide the priority */}
      {mode === 'citizen' && (
        <div className="border-t border-ui-border/10 pt-2 mb-2">
          <SeverityVote ticket={issue.ticket} compact />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-ui-border/10 pt-2">
        <span className="text-xs font-semibold text-ui-placeholder flex items-center gap-1" title="Citizen votes">
          <ThumbsUp size={12} /> {issue.upvotes}
        </span>
        {mode === 'citizen' && (
          <button
            type="button"
            onClick={() => onNavigateTrack(issue.id)}
            className={`${BTN_ACTION_UNDERLINE}`}
          >
            Track →
          </button>
        )}
        {mode === 'admin' &&
          (issue.status === STATUS_REPORTED ||
            issue.status === STATUS_HELP_PENDING ||
            issue.status === STATUS_DELAYED) && (
            <button
              type="button"
              onClick={() => onDispatch(issue.id)}
              className="text-[10px] font-extrabold text-brand-blue hover:underline ml-auto uppercase"
            >
              {issue.claimRequestCount ? `Review ${issue.claimRequestCount} request${issue.claimRequestCount > 1 ? 's' : ''} →` : 'Dispatch →'}
            </button>
          )}
        {mode === 'worker' && issue.canClaim && (
          <button
            type="button"
            onClick={() => onClaimJob(issue)}
            title="Ask administration to assign this job to you"
            className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg hover:bg-emerald-100 ml-auto"
          >
            Request this job
          </button>
        )}
        {mode === 'worker' && issue.claimPending && (
          <span className="ml-auto flex items-center gap-2">
            <span className="text-[10px] font-extrabold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-1 rounded-lg">Awaiting admin approval</span>
            <button type="button" onClick={() => onWithdrawClaim(issue)} className="text-[10px] font-bold text-red-500 hover:underline">
              Cancel
            </button>
          </span>
        )}
        {mode === 'worker' && !issue.canClaim && issue.status === STATUS_IN_PROGRESS && (
          <button
            type="button"
            onClick={() => onClaimJob(issue, true)}
            className={`${BTN_ACTION_UNDERLINE}`}
          >
            Open Task →
          </button>
        )}
      </div>
    </div>
  );
}

// Fits the map to all pins once, leaving room for the left sidebar
function FitToIssues({ issues, panelOffset }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || issues.length === 0) return;
    done.current = true;
    map.fitBounds(L.latLngBounds(issues.map((i) => i.position)), {
      paddingTopLeft: [panelOffset + 40, 60],
      paddingBottomRight: [60, 60],
      maxZoom: 15,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fit once, on first data
  }, [issues, map]);
  return null;
}

// When a report is selected (pin or sidebar card), fly to it and open its popup
function SelectionSync({ selectedId, issues, markerRefs, panelOffset }) {
  const map = useMap();
  useEffect(() => {
    if (!selectedId) return;
    const issue = issues.find((i) => i.id === selectedId);
    const marker = markerRefs.current[selectedId];
    if (!issue || !marker) return;
    // Visible area = map minus the part covered by the list panel
    const size = map.getSize();
    const visible = L.latLngBounds(
      map.containerPointToLatLng([Math.min(panelOffset, size.x - 80), 0]),
      map.containerPointToLatLng([size.x, size.y])
    ).pad(-0.1);
    if (!visible.contains(issue.position)) {
      const zoom = Math.max(map.getZoom(), 15);
      // Shift the target centre left by half the panel so the pin sits in the open area
      const shifted = map.unproject(map.project(issue.position, zoom).subtract([panelOffset / 2, 0]), zoom);
      map.flyTo(shifted, zoom, { duration: 0.6 });
    }
    marker.openPopup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);
  return null;
}

// Icon cache so markers only re-render when their look actually changes
const iconCache = new Map();
const iconFor = (issue, active) => {
  const pulse =
    issue.priority === 'CRITICAL' ? 'bg-red-400/30 animate-ping' : issue.canClaim ? 'bg-emerald-400/25 animate-pulse' : '';
  const key = [issue.pinColor, issue.pinRing, active, pulse].join('|');
  if (!iconCache.has(key)) {
    iconCache.set(key, createIssueIcon({ colorClass: issue.pinColor, ringClass: issue.pinRing, active, pulse }));
  }
  return iconCache.get(key);
};

// Shared live map — mode prop drives pin colors, actions, and sidebar copy
// Citizen, Worker ya Admin ke liye dynamic live map component
export default function LiveMapPage({
  mode,
  backPath,
  badgeLabel,
  title,
  subtitle,
  footerLabel,
  footerPath,
  footerIcon: FooterIcon = ChevronRight,
  listFilter = () => true,
}) {
  const navigate = useNavigate();

  // Map issues ki list state
  const [issues, setIssues] = useState(() => buildMapIssues(mode));

  // Selected pin ID state for showing popup
  const [selectedId, setSelectedId] = useState(null);

  // Hovered pin ID state
  const [hoveredId, setHoveredId] = useState(null);

  // Leaflet marker instances by ticket ID (to open popups from the sidebar)
  const markerRefs = useRef({});

  // All pins or active only toggle state
  const [showAllOnMap, setShowAllOnMap] = useState(true);

  // Success message toast notification state
  const [toast, setToast] = useState(null);

  // List panel and legend can be hidden so the whole map is free to drag (hidden by default on phones)
  const [panelOpen, setPanelOpen] = useState(() => !isSmallScreen());
  const [legendOpen, setLegendOpen] = useState(() => !isSmallScreen());
  const panelOffset = panelOpen && !isSmallScreen() ? PANEL_OFFSET : 0;

  // Ticket data load aur refresh karne ke liye helper function
  const refreshIssues = useCallback(() => {
    setIssues(buildMapIssues(mode));
  }, [mode]);

  // Ticket updates listen karne ke liye aur setInterval refresh lagane ke liye
  useEffect(() => {
    refreshIssues();
    const onUpdate = () => refreshIssues();
    // The store polls the API and fires TICKETS_UPDATED_EVENT when data changes
    window.addEventListener(TICKETS_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(TICKETS_UPDATED_EVENT, onUpdate);
  }, [refreshIssues]);

  // Notification toast dikhane ke liye helper
  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  // Resolved ko hide/show filter karne ke baad filtered map pins
  const mapPins = useMemo(
    () => (showAllOnMap ? issues : issues.filter((i) => i.priority !== STATUS_RESOLVED)),
    [issues, showAllOnMap]
  );

  // Sidebar me dikhne wali filtered reports list
  const sidebarIssues = useMemo(() => issues.filter(listFilter), [issues, listFilter]);

  const activePopupId = selectedId || hoveredId;

  // Worker asks administration for a job (it is assigned only after an admin approves);
  // openOnly = open a job that is already theirs
  const handleClaimJob = async (issue, openOnly = false) => {
    if (openOnly) {
      navigate('/worker/action', { state: { ticketId: issue.id } });
      return;
    }
    const requested = await requestClaim(issue.id);
    if (!requested) return;
    refreshIssues();
    showToast(`Request sent for ${issue.id}. You'll be notified when administration approves it.`);
  };

  const handleWithdrawClaim = async (issue) => {
    const done = await withdrawClaim(issue.id);
    if (!done) return;
    refreshIssues();
    showToast(`Request for ${issue.id} withdrawn.`);
  };

  // Priority colours are decided by citizens' severity votes
  const priorityLegend = [
    { color: 'bg-red-500', label: 'Critical — danger to life or property' },
    { color: 'bg-orange-500', label: 'Urgent — within 24 hours' },
    { color: 'bg-amber-500', label: 'Moderate — within 2–3 days' },
    { color: 'bg-blue-500', label: 'Minor — can wait' },
  ];
  const legendItems =
    mode === 'worker'
      ? [
          { color: 'bg-emerald-500', label: 'Open job — tap to request it' },
          { color: 'bg-sky-500', label: 'Requested — awaiting admin approval' },
          { color: 'bg-violet-600', label: 'Your assigned / in progress' },
          ...priorityLegend,
          { color: 'bg-gray-400', label: 'Completed / closed' },
        ]
      : [
          ...(mode === 'citizen' ? [{ color: 'bg-violet-600', label: 'Your reports' }] : []),
          ...priorityLegend,
          { color: 'bg-gray-400', label: 'Resolved / awaiting close' },
        ];

  return (
    <div className="flex-1 flex w-full relative overflow-hidden bg-[#e5e9f0]">
      {toast && (
        <div className="fixed top-20 right-6 z-[60] bg-brand-dark text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-xl border border-white/10">
          {toast}
        </div>
      )}

      <MirpurMap className="absolute inset-0" zoomOutLevels={2}>
        <FitToIssues issues={mapPins} panelOffset={panelOffset} />
        <SelectionSync selectedId={selectedId} issues={mapPins} markerRefs={markerRefs} panelOffset={panelOffset} />
        {mapPins.map((issue) => (
          <Marker
            key={issue.id}
            position={issue.position}
            icon={iconFor(issue, activePopupId === issue.id)}
            ref={(m) => {
              if (m) markerRefs.current[issue.id] = m;
              else delete markerRefs.current[issue.id];
            }}
            eventHandlers={{
              click: () => setSelectedId(issue.id),
              mouseover: () => setHoveredId(issue.id),
              mouseout: () => setHoveredId((prev) => (prev === issue.id ? null : prev)),
              popupclose: () => setSelectedId((prev) => (prev === issue.id ? null : prev)),
            }}
          >
            <Popup closeButton={false} maxWidth={300} minWidth={260} autoPanPaddingTopLeft={[panelOffset + 24, 24]}>
              <IssuePopup
                issue={issue}
                mode={mode}
                onNavigateTrack={(id) => navigate('/citizen/track', { state: { trackingId: id } })}
                onDispatch={(id) => navigate('/admin/assignments', { state: { assignIssueId: id } })}
                onClaimJob={handleClaimJob}
                onWithdrawClaim={handleWithdrawClaim}
                onClose={() => {
                  markerRefs.current[issue.id]?.closePopup();
                  setSelectedId(null);
                  setHoveredId(null);
                }}
              />
            </Popup>
          </Marker>
        ))}
      </MirpurMap>

      {!panelOpen && (
        <button
          type="button"
          onClick={() => setPanelOpen(true)}
          className="absolute top-4 left-4 z-20 bg-white/95 hover:bg-white backdrop-blur-xl text-brand-blue font-bold text-xs px-3.5 py-2.5 rounded-xl shadow-lg border border-ui-border/20 flex items-center gap-2"
          title="Show reports list"
        >
          <PanelLeftOpen size={16} />
          <span>Reports ({sidebarIssues.length})</span>
        </button>
      )}

      <div className={`absolute top-3 left-3 right-3 bottom-3 md:top-6 md:left-6 md:bottom-6 md:right-auto md:w-[420px] bg-white/95 ${panelOpen ? '' : 'hidden'} backdrop-blur-xl rounded-2xl shadow-[0_20px_40px_rgba(0,49,120,0.12)] z-20 flex flex-col border border-white/50 overflow-hidden`}>
        <div className="p-6 border-b border-ui-border/20 shrink-0 bg-white">
          <div className="flex items-center gap-2 mb-3">
            <button
              type="button"
              onClick={() => navigate(backPath)}
              className="p-1 rounded-lg bg-ui-inputBg hover:bg-ui-inputHover text-ui-text hover:text-brand-dark transition-all border border-ui-border/10"
            >
              <ArrowLeft size={16} className="stroke-[2.5]" />
            </button>
            <span className="text-[10px] font-extrabold text-brand-blue tracking-widest uppercase bg-brand-lightBlue px-2.5 py-0.5 rounded-full border border-brand-blue/10">
              {badgeLabel}
            </span>
            <span className="text-[10px] font-black text-brand-dark bg-ui-inputBg px-2 py-0.5 rounded-md border border-ui-border/15">
              {issues.length} in Mirpur
            </span>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              className="ml-auto p-1 rounded-lg bg-ui-inputBg hover:bg-ui-inputHover text-ui-text hover:text-brand-dark transition-all border border-ui-border/10"
              title="Hide list to see the full map"
            >
              <PanelLeftClose size={16} />
            </button>
          </div>
          <h2 className="text-2xl font-bold text-brand-dark mb-1 tracking-tight">{title}</h2>
          <p className="text-xs text-ui-placeholder leading-relaxed font-bold">{subtitle}</p>
          <div className="flex gap-2 mt-3">
            <button
              type="button"
              onClick={() => setShowAllOnMap(true)}
              className={`text-[10px] font-bold px-3 py-1 rounded-lg border ${showAllOnMap ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white text-ui-text border-ui-border/30'}`}
            >
              All pins ({issues.length})
            </button>
            <button
              type="button"
              onClick={() => setShowAllOnMap(false)}
              className={`text-[10px] font-bold px-3 py-1 rounded-lg border ${!showAllOnMap ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white text-ui-text border-ui-border/30'}`}
            >
              Active only
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-brand-bg/30">
          {sidebarIssues.length === 0 ? (
            <p className="text-xs text-ui-placeholder text-center py-8 font-semibold">No reports in this view.</p>
          ) : (
            sidebarIssues.map((issue) => (
              <div
                key={issue.id}
                role="button"
                tabIndex={0}
                onMouseEnter={() => setHoveredId(issue.id)}
                onMouseLeave={() => setHoveredId((prev) => (prev === issue.id && !selectedId ? null : prev))}
                onClick={() => {
                  setSelectedId(selectedId === issue.id ? null : issue.id);
                  if (isSmallScreen()) setPanelOpen(false);
                }}
                onKeyDown={(e) => e.key === 'Enter' && setSelectedId(issue.id)}
                className={`bg-white p-4 rounded-2xl shadow-sm border border-ui-border/20 border-l-4 ${issue.borderColor} cursor-pointer hover:shadow-md transition-all ${
                  activePopupId === issue.id ? 'ring-2 ring-brand-blue/35 shadow-md' : ''
                }`}
              >
                <div className="flex justify-between items-start mb-2 gap-2">
                  <span className={`${TXT_XS_BOLD} px-2 py-0.5 rounded border uppercase tracking-wider ${issue.priorityColor}`}>
                    {issue.priority}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {mode === 'admin' && issue.claimRequestCount > 0 && (
                      <span className="text-[9px] font-black text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded">
                        {issue.claimRequestCount} REQUEST{issue.claimRequestCount > 1 ? 'S' : ''}
                      </span>
                    )}
                    <span className={`${TEXT_BRAND_BLUE} bg-brand-lightBlue px-2 py-0.5 rounded-full flex items-center gap-0.5`} title="Citizen votes">
                      <ThumbsUp size={10} /> {issue.upvotes}
                    </span>
                  </div>
                </div>
                <p className="text-[9px] font-mono text-brand-blue mb-0.5">{issue.id}</p>
                <h3 className="font-bold text-brand-dark text-sm mb-1 leading-snug">{issue.title}</h3>
                <p className="text-xs text-ui-text line-clamp-2 mb-2">{issue.desc}</p>
                {mode === 'citizen' && issue.status !== 'RESOLVED' && (
                  <div className="mb-2">
                    <SeverityVote ticket={issue.ticket} compact />
                  </div>
                )}
                <div className="flex justify-between items-center text-[10px] text-ui-placeholder border-t border-ui-border/10 pt-2 gap-2">
                  <span className="flex items-center gap-1 min-w-0">
                    <Info size={11} className="shrink-0" />
                    <span className="truncate">
                      {issue.status}
                      {issue.isOwnReport && mode === 'citizen' && ' · Yours'}
                    </span>
                  </span>
                  {mode === 'worker' && issue.canClaim && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleClaimJob(issue);
                      }}
                      className="font-bold text-emerald-700 shrink-0 hover:underline"
                    >
                      Request job
                    </button>
                  )}
                  {mode === 'worker' && issue.claimPending && (
                    <span className="font-bold text-sky-700 shrink-0">Awaiting approval</span>
                  )}
                  {mode === 'worker' && !issue.canClaim && issue.assignedToMe && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleClaimJob(issue, true);
                      }}
                      className="font-bold text-brand-blue shrink-0 hover:underline"
                    >
                      Open
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="p-4 border-t border-ui-border/20 shrink-0 bg-white">
          <button
            type="button"
            onClick={() => navigate(footerPath)}
            className="w-full bg-brand-blue hover:bg-blue-800 text-white font-bold py-4 rounded-xl shadow-[0_4px_14px_rgba(0,49,120,0.25)] flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
          >
            {mode === 'citizen' && <Plus size={18} className="stroke-[2.5]" />}
            {mode === 'worker' && <Briefcase size={16} />}
            {mode === 'admin' && <MapIcon size={16} />}
            <span>{footerLabel}</span>
            <FooterIcon size={18} className="stroke-[2.5]" />
          </button>
        </div>
      </div>

      {!legendOpen && (
        <button
          type="button"
          onClick={() => setLegendOpen(true)}
          className="absolute bottom-8 right-4 z-20 bg-white/95 hover:bg-white backdrop-blur-xl text-brand-blue font-bold text-[10px] tracking-widest uppercase px-3 py-2 rounded-xl shadow-lg border border-ui-border/20 flex items-center gap-1.5"
        >
          <ListFilter size={13} />
          Legend
        </button>
      )}
      <div className={`absolute bottom-8 right-4 z-20 bg-white/95 backdrop-blur-xl rounded-2xl shadow-lg border border-white/50 p-5 w-72 max-w-[calc(100%-2rem)] max-h-[45vh] overflow-y-auto ${legendOpen ? '' : 'hidden'}`}>
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-[10px] font-bold text-ui-placeholder tracking-widest uppercase">Map legend</h4>
          <button type="button" onClick={() => setLegendOpen(false)} className="text-ui-placeholder hover:text-brand-dark" title="Hide legend">
            <X size={14} />
          </button>
        </div>
        <p className="text-[10px] text-ui-text font-semibold mb-3">
          Mirpur, Azad Kashmir · Click a pin or report card for details · Switch between satellite and the detailed street map at top right
          {mode === 'worker' ? ' · Accept citizen reports from the map' : ''}
        </p>
        <div className="space-y-2.5">
          {legendItems.map((legendEntry) => (
            <div key={legendEntry.label} className="flex items-center gap-3">
              <span className={`w-3.5 h-3.5 rounded-full ${legendEntry.color} border border-white shadow-sm shrink-0`} />
              <span className="text-xs font-semibold text-brand-dark leading-tight">{legendEntry.label}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <span className="w-3.5 h-3.5 rounded-sm border-2 border-dashed border-brand-blue bg-[#0b1f44]/25 shrink-0" />
          <span className="text-xs font-semibold text-brand-dark leading-tight">Dashed line = Mirpur city limit (service area). Shaded area is outside MCM jurisdiction.</span>
        </div>
        <div className="mt-4 pt-3 border-t border-ui-border/15 flex items-center gap-2 text-[10px] text-ui-placeholder font-bold">
          <User size={12} />
          <span>
            Showing {mapPins.length} of {issues.length} Mirpur area reports
          </span>
        </div>
      </div>
    </div>
  );
}
