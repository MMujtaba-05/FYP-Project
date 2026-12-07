import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileDown, Search, ArrowRight, ShieldAlert, CheckCircle, Clock, AlertTriangle, AlertCircle, Play, Check } from 'lucide-react';
import {
  getTickets,
  getStats,
  isAwaitingCitizenVerification,
  STATUS_RESOLVED,
  TICKETS_UPDATED_EVENT
} from '../../utils/ticketState';
import { downloadAuditExport } from '../../api/statsService';
import { getErrorMessage } from '../../api/axios';
import { priorityOf, isHighPriority, byPriority } from '../../config/priority';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const ts = (v) => (v ? new Date(v).getTime() : NaN);

// When the ticket was first dispatched (updates are stored newest-first)
const firstAssignedAt = (t) => {
  const hit = [...(t.updates || [])].reverse().find((u) => /^Assigned to /i.test(u.title));
  return hit ? ts(hit.timestamp) : NaN;
};

// When the citizen closed the ticket (falls back to last update time)
const resolvedAt = (t) => {
  const hit = (t.updates || []).find((u) => /Confirmed Resolution/i.test(u.title));
  return ts(hit?.timestamp || t.updatedAt);
};

// Mean hours from filing to first dispatch for the given tickets
const meanResponseHours = (list) => {
  const lags = list
    .map((t) => (firstAssignedAt(t) - ts(t.createdAt)) / HOUR_MS)
    .filter((h) => Number.isFinite(h) && h >= 0);
  return lags.length ? lags.reduce((s, h) => s + h, 0) / lags.length : null;
};

const formatHours = (h) => (h < 1 ? `${Math.max(1, Math.round(h * 60))}m` : `${h.toFixed(1)}h`);
const formatDelta = (h) => {
  const sign = h > 0 ? '+' : '-';
  const abs = Math.abs(h);
  return abs < 1 ? `${sign}${Math.round(abs * 60)}m` : `${sign}${abs.toFixed(1)}h`;
};

const shortZone = (z) => String(z || 'Mirpur').replace(/^Zone \d+\s*-\s*/i, '');

// Audit-trail entry -> Recent Actions row style
const actionKind = (u) => {
  if (/Resolution|Resolved/i.test(u.title)) return 'success';
  if (/impediment|Unresolved|requested|reminder/i.test(u.title)) return 'alert';
  return 'info';
};

// Admin home — KPI cards, priority queue, JSON export
// Admin panel ka overview dashboard component
export default function AdminDashboard() {
  const navigate = useNavigate();

  // Search filter query state
  const [searchTerm, setSearchTerm] = useState('');

  // Export JSON status spinner toggler state
  const [exporting, setExporting] = useState(false);

  // Export status success alert toggler state
  const [exportSuccess, setExportSuccess] = useState(false);

  // Consolidated tickets list state
  const [allTickets, setAllTickets] = useState([]);

  // Admin stats card values state
  const [stats, setStats] = useState({ activeCount: 0, resolvedCount: 0, avgRating: '0.0' });

  // Live ticket + KPI loading; re-runs whenever the store syncs with the API
  useEffect(() => {
    const load = () => {
      setAllTickets(getTickets());
      setStats(getStats());
    };
    load();
    window.addEventListener(TICKETS_UPDATED_EVENT, load);
    return () => window.removeEventListener(TICKETS_UPDATED_EVENT, load);
  }, []);

  // Search runs over every open ticket that still needs field work; the 8 most serious (citizen-voted) are shown
  const query = searchTerm.trim().toLowerCase();
  const issues = allTickets
    .filter(t => t.status !== STATUS_RESOLVED && !isAwaitingCitizenVerification(t.status) && isHighPriority(t))
    .filter(t =>
      !query ||
      [t.id, t.title, t.location, t.category, t.municipalZone].some((v) => String(v || '').toLowerCase().includes(query))
    )
    .sort(byPriority)
    .slice(0, 8)
    .map(t => ({
      id: t.id,
      title: t.title,
      time: `Reported ${t.reportedDate || 'recently'}`,
      location: t.location || 'Unknown location',
      impact: priorityOf(t),
      upvotes: t.upvotes,
      status: t.status,
    }));

  // Downloads the server-generated audit export (GET /api/stats/export)
  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadAuditExport();
      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 3000);
    } catch (err) {
      alert(getErrorMessage(err, 'Export failed'));
    } finally {
      setExporting(false);
    }
  };

  // Share of open tickets per department (category)
  const DEPARTMENTS = [
    { label: 'Sanitation', category: 'GARBAGE' },
    { label: 'Electricity', category: 'STREET LIGHT' },
    { label: 'Sewerage & Water', category: 'SEWERAGE' },
    { label: 'Public Works', category: 'ROAD REPAIR' },
  ];
  const openTickets = allTickets.filter((t) => t.status !== STATUS_RESOLVED);
  const departmentLoad = DEPARTMENTS.map((d) => {
    const open = openTickets.filter((t) => t.category === d.category).length;
    return { ...d, open, pct: openTickets.length ? Math.round((open / openTickets.length) * 100) : 0 };
  });
  const ratedCount = allTickets.filter((t) => t.status === STATUS_RESOLVED && t.rating > 0).length;
  const filteredIssues = issues;

  // Resolved in the last 7 days
  const now = Date.now();
  const resolvedThisWeek = allTickets.filter(
    (t) => t.status === STATUS_RESOLVED && now - resolvedAt(t) <= 7 * DAY_MS
  ).length;

  // Average filing -> dispatch lag, and change vs. the previous week's reports
  const avgResponse = meanResponseHours(allTickets);
  const thisWeekAvg = meanResponseHours(allTickets.filter((t) => now - ts(t.createdAt) <= 7 * DAY_MS));
  const lastWeekAvg = meanResponseHours(
    allTickets.filter((t) => {
      const age = now - ts(t.createdAt);
      return age > 7 * DAY_MS && age <= 14 * DAY_MS;
    })
  );
  const responseDelta = thisWeekAvg !== null && lastWeekAvg !== null ? thisWeekAvg - lastWeekAvg : null;

  // Zones with the most open tickets
  const zoneCounts = openTickets.reduce((acc, t) => {
    const z = shortZone(t.municipalZone);
    acc[z] = (acc[z] || 0) + 1;
    return acc;
  }, {});
  const hotspots = Object.entries(zoneCounts).sort((a, b) => b[1] - a[1]).slice(0, 2);
  const hotspotText = hotspots.length
    ? `High activity in ${hotspots.map(([z]) => z).join(' & ')}`
    : 'No open incidents across Mirpur';
  const hotspotSub = !hotspots.length
    ? 'All zones are clear'
    : hotspots[0][1] >= 3
      ? 'Requires crew reinforcements'
      : `${hotspots[0][1]} open in the busiest zone`;

  // Latest audit-trail entries across all tickets
  const recentActions = allTickets
    .flatMap((t) => (t.updates || []).map((u) => ({ ...u, ticketId: t.id })))
    .sort((a, b) => ts(b.timestamp) - ts(a.timestamp))
    .slice(0, 3);

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full max-w-7xl mx-auto space-y-8 animate-fade-in">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-dark tracking-tight">Dashboard Overview</h1>
          <p className="text-sm text-ui-text font-medium mt-1">Real-time municipal metrics and critical emergency response queues.</p>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full xl:w-auto">
          <div className="relative w-full sm:w-auto">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ui-placeholder" size={16} />
            <input 
              type="text" 
              placeholder="Search incidents..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="bg-white border border-ui-border/40 focus:border-brand-blue pl-10 pr-4 py-2.5 rounded-xl text-xs outline-none transition-all placeholder:text-ui-placeholder font-semibold w-full sm:w-64 shadow-sm"
            />
          </div>
          <button 
            onClick={handleExport}
            disabled={exporting}
            className={`flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs shadow-sm transition-all border shrink-0 ${
              exportSuccess 
                ? 'bg-ui-success text-white border-transparent'
                : 'bg-white hover:bg-ui-inputHover text-brand-blue border-brand-blue/20 hover:border-brand-blue/40'
            }`}
          >
            {exporting ? (
              <span className="h-4 w-4 border-2 border-brand-blue border-t-transparent rounded-full animate-spin"></span>
            ) : exportSuccess ? (
              <Check size={14} />
            ) : (
              <FileDown size={14} />
            )}
            {exporting ? 'Exporting...' : exportSuccess ? 'Downloaded!' : 'Export Report'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
        <div className="bg-white p-6 rounded-2xl border border-ui-border/20 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">LIVE STATUS</span>
            <span className="p-1.5 bg-red-100 text-ui-danger rounded-lg"><AlertCircle size={16} /></span>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-4xl font-black text-brand-dark">{stats.activeCount}</span>
            <span className="text-xs font-bold text-ui-danger bg-red-50 px-2 py-0.5 rounded-full">Active</span>
          </div>
          <span className="text-[11px] text-ui-placeholder font-bold mt-2">Unresolved issues right now</span>
        </div>
        <div className="bg-white p-6 rounded-2xl border border-ui-border/20 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">RESOLVED THIS WEEK</span>
            <span className="p-1.5 bg-green-100 text-ui-success rounded-lg"><CheckCircle size={16} /></span>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-4xl font-black text-brand-dark">{resolvedThisWeek}</span>
            <span className="text-xs font-bold text-ui-success bg-green-50 px-2 py-0.5 rounded-full">Closed</span>
          </div>
          <span className="text-[11px] text-ui-placeholder font-bold mt-2">{stats.resolvedCount} closed in total</span>
        </div>
        <div className="bg-white p-6 rounded-2xl border border-ui-border/20 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">AVG. RESPONSE</span>
            <span className="p-1.5 bg-blue-100 text-brand-blue rounded-lg"><Clock size={16} /></span>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-4xl font-black text-brand-dark">{avgResponse === null ? '—' : formatHours(avgResponse)}</span>
            <span className="text-xs font-bold text-brand-blue bg-brand-lightBlue px-2 py-0.5 rounded-full">
              {responseDelta === null ? 'vs last wk: n/a' : formatDelta(responseDelta)}
            </span>
          </div>
          <span className="text-[11px] text-ui-placeholder font-bold mt-2">Mean time from report to dispatch</span>
        </div>
        <div className="bg-brand-blue p-6 rounded-2xl shadow-lg shadow-brand-blue/20 flex flex-col justify-between text-white relative overflow-hidden">
          <div className="absolute -right-4 -top-4 w-24 h-24 bg-white/10 rounded-full blur-xl" />
          <div className="flex items-center justify-between z-10">
            <span className="text-[10px] font-extrabold text-brand-midBlue tracking-wider uppercase">City Hotspots</span>
            <span className="p-1.5 bg-white/10 text-white rounded-lg"><ShieldAlert size={16} /></span>
          </div>
          <div className="mt-4 z-10">
            <p className="text-sm font-extrabold leading-snug">{hotspotText}</p>
          </div>
          <span className="text-[11px] text-brand-midBlue font-bold mt-2 z-10">{hotspotSub}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-ui-border/20 shadow-sm overflow-hidden flex flex-col">
          <div className="p-6 border-b border-ui-border/10 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-black text-brand-dark flex items-center gap-2">
                Critical Issues 
                <span className="text-[11px] font-extrabold px-2 py-0.5 bg-red-100 text-ui-danger rounded-full">10+ UPVOTES</span>
              </h2>
              <p className="text-xs text-ui-placeholder font-medium mt-1">Citizen reported emergencies requiring immediate deployment</p>
            </div>
            <button 
              onClick={() => navigate('/admin/assignments')}
              className="text-xs font-bold text-brand-blue hover:text-blue-800 flex items-center gap-1.5 group transition-colors"
            >
              Go to Console
              <ArrowRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-ui-inputBg/20 text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase border-b border-ui-border/10">
                  <th className="py-4 px-6">Incident Detail</th>
                  <th className="py-4 px-6">Location</th>
                  <th className="py-4 px-6">Impact</th>
                  <th className="py-4 px-6 text-center">Upvotes</th>
                  <th className="py-4 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ui-border/10">
                {filteredIssues.length > 0 ? (
                  filteredIssues.map((issue) => (
                    <tr key={issue.id} className="hover:bg-ui-inputBg/10 transition-colors">
                      <td className="py-4 px-6">
                        <div className="font-extrabold text-brand-dark text-sm">{issue.title}</div>
                        <div className="text-[11px] font-bold text-ui-placeholder mt-0.5">
                          ID: #{issue.id} • {issue.time}
                        </div>
                      </td>
                      <td className="py-4 px-6 text-xs font-bold text-ui-text">
                        {issue.location}
                      </td>
                      <td className="py-4 px-6">
                        <span className={`text-[10px] font-black px-2.5 py-1 rounded-md tracking-wider ${
                          issue.impact === 'CRITICAL' 
                            ? 'bg-red-50 text-ui-danger border border-red-200' 
                            : issue.impact === 'URGENT' 
                              ? 'bg-orange-50 text-orange-700 border border-orange-200' 
                              : 'bg-yellow-50 text-yellow-700 border border-yellow-200'
                        }`}>
                          {issue.impact}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-center font-black text-sm text-brand-dark">
                        {issue.upvotes}
                      </td>
                      <td className="py-4 px-6 text-right">
                        <button 
                          onClick={() => navigate('/admin/assignments', { state: { assignIssueId: issue.id } })}
                          className="bg-brand-blue hover:bg-blue-800 text-white font-bold text-[10px] tracking-wider px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 inline-flex shadow-sm hover:shadow transition-all"
                        >
                          <Play size={10} fill="white" />
                          ASSIGN
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="5" className="py-12 text-center text-xs font-bold text-ui-placeholder">
                      {query ? 'No matching incidents found.' : 'No open incident has 10+ citizen upvotes right now.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-ui-border/20 shadow-sm space-y-5">
            <div>
              <h3 className="text-sm font-black text-brand-dark uppercase tracking-wider">DEPARTMENT LOAD</h3>
              <p className="text-[11px] text-ui-placeholder font-medium mt-0.5">Active resource occupation rate</p>
            </div>
            <div className="space-y-4">
              {departmentLoad.map((d) => (
                <div key={d.label} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-ui-text">{d.label}</span>
                    <span className="text-brand-dark font-black">{d.pct}% <span className="text-ui-placeholder font-bold">({d.open} open)</span></span>
                  </div>
                  <div className="h-2 w-full bg-ui-inputBg/40 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${d.pct >= 40 ? 'bg-ui-danger' : d.pct >= 25 ? 'bg-amber-500' : 'bg-ui-success'}`}
                      style={{ width: `${d.pct}%` }}
                    ></div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-ui-border/20 shadow-sm flex flex-wrap items-center gap-3 sm:gap-5 justify-between">
            <div className="space-y-1 min-w-0">
              <h3 className="text-xs font-extrabold text-ui-placeholder tracking-wider uppercase">CITIZEN SATISFACTION</h3>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-black text-brand-dark">{stats.avgRating}</span>
                <span className="text-xs text-ui-placeholder font-bold">/ 5.0</span>
              </div>
              <p className="text-[10px] text-ui-placeholder font-bold">Based on {ratedCount} citizen review{ratedCount === 1 ? '' : 's'}</p>
            </div>
            <div className="flex gap-0.5 sm:gap-1 shrink-0">
              {[1, 2, 3, 4, 5].map((star) => (
                <svg key={star} className={`w-5 h-5 ${star <= Math.round(Number(stats.avgRating)) ? 'text-yellow-400' : 'text-ui-border/50'}`} fill="currentColor" viewBox="0 0 20 20">
                  <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"></path>
                </svg>
              ))}
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-ui-border/20 shadow-sm space-y-4">
            <h3 className="text-sm font-black text-brand-dark uppercase tracking-wider">RECENT ACTIONS</h3>
            <div className="space-y-4 relative before:absolute before:left-2 before:top-2 before:bottom-2 before:w-[2px] before:bg-ui-inputBg/50">
              {recentActions.length === 0 && (
                <div className="text-[11px] font-bold text-ui-placeholder pl-8">No activity recorded yet.</div>
              )}
              {recentActions.map((a, idx) => {
                const kind = actionKind(a);
                return (
                  <div key={`${a.ticketId}-${idx}`} className="flex items-start gap-4 relative">
                    <div className={`h-4 w-4 rounded-full border-2 border-white shadow-sm shrink-0 mt-1 z-10 flex items-center justify-center ${
                      kind === 'success' ? 'bg-ui-success' : kind === 'alert' ? 'bg-ui-danger' : 'bg-brand-blue'
                    }`}>
                      {kind === 'success' ? (
                        <Check size={8} className="text-white" />
                      ) : kind === 'alert' ? (
                        <AlertTriangle size={8} className="text-white" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-white"></span>
                      )}
                    </div>
                    <div className="leading-tight min-w-0">
                      <div className="text-xs font-extrabold text-brand-dark">{a.title}</div>
                      <div className="text-[11px] font-bold text-ui-placeholder mt-0.5 truncate" title={a.desc}>
                        #{a.ticketId} · {a.time}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
