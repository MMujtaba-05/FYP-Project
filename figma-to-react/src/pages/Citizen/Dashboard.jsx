import { useNavigate } from 'react-router-dom';
import useTickets from '../../hooks/useTickets';
import { useAuth } from '../../context/AuthContext';
import {
  isMyReport,
  isAwaitingCitizenVerification,
  STATUS_RESOLVED,
  STATUS_ASSIGNED,
  STATUS_IN_PROGRESS,
  STATUS_AWAITING_VERIFICATION,
  STATUS_HELP_PENDING,
  STATUS_DELAYED,
  STATUS_REPORTED
} from '../../utils/ticketState';
import { 
  Plus, 
  ChevronRight,
  TrendingUp, 
  Activity,
  FileText
} from 'lucide-react';

// Status styling mapping using constants to reduce code size
const STATUS_STYLES = {
  [STATUS_RESOLVED]: 'text-green-600 bg-green-50 border-green-200',
  [STATUS_AWAITING_VERIFICATION]: 'text-teal-600 bg-teal-50 border-teal-200',
  [STATUS_IN_PROGRESS]: 'text-blue-600 bg-blue-50 border-blue-200',
  [STATUS_ASSIGNED]: 'text-indigo-600 bg-indigo-50 border-indigo-200',
  [STATUS_HELP_PENDING]: 'text-amber-600 bg-amber-50 border-amber-200',
  [STATUS_DELAYED]: 'text-orange-600 bg-orange-50 border-orange-200',
  [STATUS_REPORTED]: 'text-gray-600 bg-gray-50 border-gray-200'
};

// Ticket status ke hisab se styling classes return karta hai
const getStatusStyle = (status) => ({
  text: STATUS_STYLES[status] || 'text-gray-600 bg-gray-50 border-gray-200'
});

// '5m ago' / '3h ago' / '2d ago'
const timeAgo = (v) => {
  if (!v) return '';
  const s = Math.max(0, Math.floor((Date.now() - new Date(v)) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

const ACTIVITY_DOT = { citizen: 'bg-violet-500', worker: 'bg-green-500', system: 'bg-brand-blue' };

// Citizen dashboard screen component
export default function Dashboard() {
  const navigate = useNavigate();
  const allTickets = useTickets();
  const { user } = useAuth();
  const firstName = (user?.name || 'Citizen').split(' ')[0];

  // Logged-in citizen's open tickets — ones waiting for their verification first
  const citizenTickets = allTickets
    .filter((t) => isMyReport(t) && t.status !== STATUS_RESOLVED)
    .sort((a, b) => Number(isAwaitingCitizenVerification(b.status)) - Number(isAwaitingCitizenVerification(a.status)));

  // Most-supported open community issues (live upvotes)
  const topConcerns = allTickets
    .filter((t) => t.status !== STATUS_RESOLVED && !isAwaitingCitizenVerification(t.status))
    .sort((a, b) => b.upvotes - a.upvotes)
    .slice(0, 3)
    .map((t) => ({
      id: t.id,
      upvotes: t.upvotes.toString(),
      title: t.title,
      supported: t.hasUpvoted,
      status: t.status,
      category: `${t.category} • ${(t.municipalZone || 'Mirpur').replace(/^Zone \d+\s*-\s*/, '')}`
    }));

  const resolvedCount = allTickets.filter((t) => t.status === STATUS_RESOLVED).length;
  const resolutionPct = allTickets.length > 0 ? Math.round((resolvedCount / allTickets.length) * 100) : 0;
  const myCount = allTickets.filter(isMyReport).length;

  // Latest audit-trail entries across the citizen's own reports (newest first)
  const recentActivity = allTickets
    .filter(isMyReport)
    .flatMap((t) => (t.updates || []).map((u) => ({ ...u, ticketId: t.id, ticketTitle: t.title })))
    .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))
    .slice(0, 5);

  // "Official update" = the most recent repair confirmed anywhere in Mirpur
  const resolvedAt = (t) => new Date((t.updates || []).find((u) => /Confirmed Resolution/i.test(u.title))?.timestamp || t.updatedAt).getTime();
  const latestFix = allTickets
    .filter((t) => t.status === STATUS_RESOLVED)
    .sort((a, b) => resolvedAt(b) - resolvedAt(a))[0] || null;

  return (
    <div className="flex-1 w-full bg-brand-bg min-h-full overflow-y-auto px-4 py-6 sm:px-6 sm:py-8">
      <div className="max-w-[1300px] mx-auto space-y-8">
        <div className="bg-gradient-to-r from-brand-blue via-brand-dark to-brand-dark rounded-3xl p-5 sm:p-8 relative overflow-hidden shadow-lg border border-white/5 select-none animate-in fade-in duration-300">
          <div className="absolute inset-0 bg-[#001f4d] bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:24px_24px] opacity-15" />
          <div className="absolute -right-24 -bottom-24 w-96 h-96 bg-brand-blue/30 rounded-full blur-[100px] pointer-events-none" />
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <span className="text-[10px] font-extrabold text-brand-lightBlue tracking-widest uppercase bg-white/10 px-3 py-1 rounded-full border border-white/10">
                CITIZEN PORTAL
              </span>
              <h1 className="text-3xl md:text-4xl font-extrabold text-white tracking-tight">
                Welcome back, {firstName}.
              </h1>
              <p className="text-brand-midBlue text-sm leading-relaxed max-w-xl">
                Your contributions are making Mirpur a cleaner, safer city. Here is a summary of your active reports and local community updates.
              </p>
            </div>
            <button
              onClick={() => navigate('/citizen/report')}
              className="bg-brand-blue hover:bg-blue-800 text-white font-bold px-6 py-4 rounded-2xl flex items-center justify-center gap-2.5 transition-all shadow-[0_4px_20px_rgba(0,49,120,0.4)] active:scale-95 shrink-0"
            >
              <Plus size={20} className="stroke-[3]" />
              <span>File New Report</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4 flex flex-col h-full">
            <div className="bg-white rounded-3xl border border-ui-border/20 p-6 flex flex-col justify-between flex-1 shadow-sm">
              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <h3 className="text-base font-extrabold text-brand-dark flex items-center gap-2.5 uppercase tracking-wide">
                    <FileText size={18} className="text-brand-blue stroke-[2.5]" />
                    <span>My Reports</span>
                  </h3>
                  <span className="text-[11px] font-bold text-brand-blue bg-brand-lightBlue px-2 py-0.5 rounded-md">
                    {citizenTickets.length} Active
                  </span>
                </div>
                <div className="space-y-4 max-h-[300px] overflow-y-auto pr-1">
                  {citizenTickets.length > 0 ? (
                    citizenTickets.map((report) => {
                      const style = getStatusStyle(report.status);
                      return (
                        <div 
                          key={report.id}
                          className="p-4 bg-ui-inputBg/50 hover:bg-ui-inputBg border border-ui-border/10 rounded-2xl flex items-center justify-between transition-all hover:scale-[1.01] cursor-pointer"
                          onClick={() => navigate('/citizen/track', { state: { trackingId: report.id } })}
                        >
                          <div className="space-y-1 pr-2 min-w-0 flex-1">
                            <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider">{report.id}</span>
                            <h4 className="text-xs font-bold text-brand-dark leading-tight truncate">{report.title}</h4>
                          </div>
                          <span className={`text-[10px] font-extrabold px-2.5 py-1 rounded-lg border uppercase tracking-wider shrink-0 ${style.text} ${isAwaitingCitizenVerification(report.status) ? 'animate-pulse' : ''}`}>
                            {isAwaitingCitizenVerification(report.status) ? 'VERIFY NOW' : report.status}
                          </span>
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-8 text-center text-xs font-bold text-ui-placeholder">
                      No active reports filed.
                    </div>
                  )}
                </div>
              </div>
              <button
                onClick={() => navigate('/citizen/reports')}
                className="w-full text-center mt-6 py-3 border border-ui-border/40 rounded-xl text-xs font-extrabold text-brand-dark hover:bg-ui-inputBg hover:border-ui-border/80 transition-colors flex items-center justify-center gap-1.5"
              >
                <span>View History</span>
                <ChevronRight size={14} className="stroke-[2.5]" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-8 space-y-8 flex flex-col justify-between">
            <div
              role={latestFix ? 'button' : undefined}
              tabIndex={latestFix ? 0 : undefined}
              onClick={() => latestFix && navigate('/citizen/track', { state: { trackingId: latestFix.id } })}
              className={`bg-gradient-to-br from-brand-blue via-brand-dark to-brand-dark rounded-3xl p-6 relative overflow-hidden shadow-md flex-1 flex flex-col justify-end min-h-[180px] select-none border border-white/5 ${latestFix ? 'cursor-pointer' : ''}`}
            >
              <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,0.1)_0%,rgba(0,0,0,0.85)_100%)] z-10" />
              {latestFix?.afterPhoto && (
                <img src={latestFix.afterPhoto} alt="" className="absolute inset-0 w-full h-full object-cover opacity-50" />
              )}
              <div className="relative z-20 space-y-2">
                <span className="text-[9px] font-extrabold text-white tracking-widest uppercase bg-green-500 px-2 py-0.5 rounded-md border border-green-400/20">
                  OFFICIAL UPDATE{latestFix ? ` · ${timeAgo(resolvedAt(latestFix))}` : ''}
                </span>
                <h2 className="text-lg md:text-xl font-extrabold text-white leading-snug max-w-xl animate-in slide-in-from-bottom duration-300">
                  {latestFix ? `Fixed: ${latestFix.title}` : 'MCM field crews are working across Mirpur'}
                </h2>
                <p className="text-brand-lightBlue/80 text-[11px] leading-relaxed max-w-2xl">
                  {latestFix
                    ? `${latestFix.assignedWorker} completed this ${latestFix.category.toLowerCase()} repair at ${latestFix.location}. ${latestFix.rating ? `The resident rated it ${latestFix.rating}/5.` : ''} ${resolvedCount} issues resolved city-wide so far.`
                    : 'Resolved repairs will be announced here as soon as residents confirm them.'}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-3xl border border-ui-border/20 p-5 shadow-sm space-y-4">
                <h3 className="text-xs font-extrabold text-brand-dark flex items-center gap-2 uppercase tracking-wide">
                  <TrendingUp size={16} className="text-brand-blue stroke-[2.5]" />
                  <span>Top Concerns</span>
                </h3>
                <div className="space-y-1.5">
                  {topConcerns.length === 0 && <p className="text-[11px] text-ui-placeholder">No open community issues right now.</p>}
                  {topConcerns.map((concern) => (
                    <button
                      key={concern.id}
                      type="button"
                      onClick={() => navigate('/citizen/track', { state: { trackingId: concern.id } })}
                      className="w-full flex gap-3.5 items-start text-left rounded-xl px-1.5 py-1.5 hover:bg-ui-inputBg/40 transition-colors"
                    >
                      <div className={`w-10 h-10 rounded-xl flex flex-col items-center justify-center shrink-0 shadow-sm border ${concern.supported ? 'bg-brand-blue text-white border-brand-blue' : 'bg-brand-lightBlue text-brand-blue border-brand-blue/10'}`}>
                        <span className="text-[11px] font-extrabold leading-none">{concern.upvotes}</span>
                        <span className="text-[8px] font-extrabold tracking-wider uppercase opacity-80 leading-none mt-0.5">votes</span>
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-brand-dark truncate">{concern.title}</h4>
                        <p className="text-[10px] text-ui-placeholder">{concern.category} • {concern.status}{concern.supported ? ' • You support this' : ''}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
              <div className="bg-white rounded-3xl border border-ui-border/20 p-5 shadow-sm space-y-4">
                <h3 className="text-xs font-extrabold text-brand-dark flex items-center gap-2 uppercase tracking-wide">
                  <Activity size={16} className="text-brand-blue stroke-[2.5]" />
                  <span>Recent Activity</span>
                </h3>
                <div className="space-y-1">
                  {recentActivity.length === 0 && (
                    <p className="text-[11px] text-ui-placeholder">Updates on your reports will appear here.</p>
                  )}
                  {recentActivity.map((activity, idx) => (
                    <button
                      key={`${activity.ticketId}-${idx}`}
                      type="button"
                      onClick={() => navigate('/citizen/track', { state: { trackingId: activity.ticketId } })}
                      className="w-full flex gap-3 items-center text-left rounded-xl px-2 py-2 hover:bg-ui-inputBg/40 transition-colors"
                    >
                      <div className={`w-2 h-2 rounded-full shrink-0 ${ACTIVITY_DOT[activity.type] || 'bg-brand-blue'}`} />
                      <div className="flex-1 min-w-0">
                        <h4 className="text-xs font-bold text-brand-dark truncate">{activity.title}</h4>
                        <p className="text-[10px] text-ui-placeholder truncate" title={activity.desc}>
                          {activity.ticketId} · {timeAgo(activity.timestamp)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-ui-border/20 p-5 sm:p-8 shadow-sm text-center relative overflow-hidden">
          <div className="absolute right-[-100px] top-[-100px] w-80 h-80 bg-brand-lightBlue/30 rounded-full blur-[80px] pointer-events-none" />
          <div className="relative z-10 max-w-4xl mx-auto space-y-6">
            <h3 className="text-lg md:text-xl font-extrabold text-brand-dark tracking-tight">
              Your Voice, Our Progress.
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 divide-y sm:divide-y-0 sm:divide-x divide-ui-border/40">
              <div className="pt-4 sm:pt-0">
                <div className="text-3xl md:text-4xl font-extrabold text-brand-dark">{allTickets.length}</div>
                <div className="text-[9px] font-extrabold text-ui-placeholder tracking-wider uppercase mt-1">REPORTS FILED · {myCount} BY YOU</div>
              </div>
              <div className="pt-4 sm:pt-0">
                <div className="text-3xl md:text-4xl font-extrabold text-brand-dark">{resolvedCount}</div>
                <div className="text-[9px] font-extrabold text-ui-placeholder tracking-wider uppercase mt-1">RESOLVED CASES</div>
              </div>
              <div className="pt-4 sm:pt-0">
                <div className="text-3xl md:text-4xl font-extrabold text-brand-dark">{resolutionPct}%</div>
                <div className="text-[9px] font-extrabold text-ui-placeholder tracking-wider uppercase mt-1">RESOLUTION RATE</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
