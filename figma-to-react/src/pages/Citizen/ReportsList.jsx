import { PLACEHOLDER_IMAGE, handleImageError } from '../../utils/imageUpload';
import { priorityOf, priorityStyle, byPriority } from '../../config/priority';
import SeverityVote from '../../components/common/SeverityVote';
import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { 
  Plus, 
  ThumbsUp, 
  Search, 
  Filter, 
  ChevronDown, 
  Trash2, 
  FileText,
  Clock,
  ArrowLeft,
  Users
} from 'lucide-react';
import { 
  getTickets, 
  deleteTicket, 
  TICKETS_UPDATED_EVENT,
  isMyReport,
  STATUS_RESOLVED,
  STATUS_ASSIGNED,
  STATUS_IN_PROGRESS,
  STATUS_AWAITING_VERIFICATION,
  STATUS_HELP_PENDING,
  STATUS_DELAYED,
  STATUS_REPORTED
} from '../../utils/ticketState';

// Lookup tables to map statuses and categories to Tailwind color classes, replacing long switch statements
const STATUS_COLORS = {
  [STATUS_RESOLVED]: 'text-green-600 bg-green-50 border-green-200',
  [STATUS_AWAITING_VERIFICATION]: 'text-teal-600 bg-teal-50 border-teal-200',
  [STATUS_IN_PROGRESS]: 'text-blue-600 bg-blue-50 border-blue-200',
  [STATUS_ASSIGNED]: 'text-indigo-600 bg-indigo-50 border-indigo-200',
  [STATUS_HELP_PENDING]: 'text-amber-600 bg-amber-50 border-amber-200',
  [STATUS_DELAYED]: 'text-orange-600 bg-orange-50 border-orange-200',
  [STATUS_REPORTED]: 'text-gray-600 bg-gray-50 border-gray-200'
};

const BORDER_COLORS = {
  [STATUS_RESOLVED]: 'bg-green-500',
  [STATUS_AWAITING_VERIFICATION]: 'bg-teal-500',
  [STATUS_IN_PROGRESS]: 'bg-blue-500',
  [STATUS_ASSIGNED]: 'bg-indigo-500',
  [STATUS_HELP_PENDING]: 'bg-amber-500',
  [STATUS_DELAYED]: 'bg-orange-500',
  [STATUS_REPORTED]: 'bg-gray-500'
};

const CATEGORY_COLORS = {
  'SEWERAGE': 'text-red-500 bg-red-50 border-red-200',
  'GARBAGE': 'text-amber-500 bg-amber-50 border-amber-200',
  'STREET LIGHT': 'text-blue-500 bg-blue-50 border-blue-200',
  'ROAD REPAIR': 'text-green-500 bg-green-50 border-green-200',
};

const CATEGORY_BAR_COLORS = {
  'SEWERAGE': 'bg-red-500',
  'GARBAGE': 'bg-amber-500',
  'STREET LIGHT': 'bg-blue-500',
  'ROAD REPAIR': 'bg-green-500',
};

// Ticket status ke badges ka text and background color style select karta hai
const getStatusColor = (status) => STATUS_COLORS[status] || 'text-gray-600 bg-gray-50 border-gray-200';

// Ticket list cards ke left border ka status color mapping return karta hai
const getBorderColor = (status) => BORDER_COLORS[status] || 'bg-gray-500';

// Community reports browser — featured hero card + filterable list
// Citizen page par sub-list jo filtered aur sorted reports dikhati hai
export default function ReportsList() {
  const navigate = useNavigate();
  
  // Filtering states
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') || '');
  const [zoneFilter, setZoneFilter] = useState('All Zones');

  // Header search navigates here with ?q=
  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) setSearchQuery(q);
  }, [searchParams]);
  const [sortBy, setSortBy] = useState('Most Upvoted');
  const [showFilters, setShowFilters] = useState(false);

  // Consolidated ticket store state
  const [tickets, setTickets] = useState(() => getTickets());

  // Ticket data reload helper function
  const loadTickets = () => {
    setTickets(getTickets());
  };

  // Store polls the API and fires TICKETS_UPDATED_EVENT on changes
  useEffect(() => {
    loadTickets();
    const refresh = () => loadTickets();
    window.addEventListener(TICKETS_UPDATED_EVENT, refresh);
    return () => window.removeEventListener(TICKETS_UPDATED_EVENT, refresh);
  }, []);

  // Reports filed by the logged-in citizen (server returns newest first)
  const myReports = tickets.filter(isMyReport);
  
  // Hero spotlight — the most serious open report, as voted by citizens (none when there are no tickets)
  const featuredTicket =
    [...tickets].filter((t) => t.status !== 'RESOLVED').sort(byPriority)[0] || tickets[0] || null;

  const communityTickets = tickets.filter(t => t.id !== featuredTicket?.id);
  const categories = ['All', 'Sewerage', 'Road Repair', 'Street Light', 'Garbage'];

  // Citizens can withdraw a report only until dispatch picks it up (the API enforces the same rule)
  const canWithdraw = (report) => report.status === STATUS_REPORTED && !report.assignedWorkerId;

  // Delete own reported complaints
  const handleDeleteReport = async (id) => {
    if (!window.confirm(`Delete report ${id}? This cannot be undone.`)) return;
    await deleteTicket(id);
  };

  // Filters category and query keywords matching reports
  const filteredReports = communityTickets.filter(report => {
    const matchesCategory = selectedCategory === 'All' || report.category.toLowerCase() === selectedCategory.toLowerCase();
    const matchesSearch = report.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          report.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          report.id.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesZone = zoneFilter === 'All Zones' || report.municipalZone === zoneFilter;
    return matchesCategory && matchesSearch && matchesZone;
  });

  // Sorts according to Selected filter (Most Upvoted, Most Recent)
  const sortedReports = [...filteredReports].sort((a, b) => {
    if (sortBy === 'Urgent Priority') return byPriority(a, b);
    if (sortBy === 'Most Upvoted') return b.upvotes - a.upvotes;
    if (sortBy === 'Most Recent') {
      return new Date(b.createdAt || b.reportedDate) - new Date(a.createdAt || a.reportedDate) || b.id.localeCompare(a.id);
    }
    return 0;
  });

  return (
    <div className="flex-1 w-full bg-brand-bg min-h-full overflow-y-auto px-4 py-6 sm:px-6 sm:py-8">
      <div className="max-w-[1300px] mx-auto space-y-6">
        <button
          onClick={() => navigate('/citizen')}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-ui-border/20 text-xs font-bold text-ui-text hover:bg-ui-inputBg hover:text-brand-dark transition-all active:scale-95"
        >
          <ArrowLeft size={14} className="stroke-[2.5]" />
          <span>Dashboard</span>
        </button>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6">
          <div className="space-y-2">
            <span className="text-[10px] font-extrabold text-brand-blue tracking-widest uppercase bg-brand-lightBlue px-3 py-1 rounded-full border border-brand-blue/15">
              COMMUNITY INSIGHTS
            </span>
            <h1 className="text-3xl md:text-4xl font-extrabold text-brand-dark tracking-tight">
              Citizen Reports
            </h1>
            <p className="text-ui-text text-sm leading-relaxed max-w-2xl">
              Browse, support, and track community-led initiatives and infrastructure maintenance requests across Mirpur.
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-ui-border/20 p-5 flex items-center divide-x divide-ui-border/30 shadow-sm shrink-0">
            <div className="pr-6 space-y-0.5">
              <span className="text-2xl font-black text-brand-dark tracking-tight">{tickets.length}</span>
              <span className="block text-[9px] font-extrabold text-ui-placeholder tracking-widest uppercase">ACTIVE REPORTS</span>
            </div>
            <div className="pl-6 space-y-0.5">
              <span className="text-2xl font-black text-brand-dark tracking-tight">
                {tickets.length > 0 ? Math.round((tickets.filter(t => t.status === STATUS_RESOLVED).length / tickets.length) * 100) : 0}%
              </span>
              <span className="block text-[9px] font-extrabold text-ui-placeholder tracking-widest uppercase">RESOLUTION RATE</span>
            </div>
          </div>
        </div>

        {(() => {
          if (myReports.length === 0) {
            return (
              <div className="bg-gradient-to-r from-brand-blue/5 via-brand-lightBlue/30 to-brand-blue/5 rounded-2xl border border-brand-blue/15 p-5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-brand-blue/10 rounded-xl flex items-center justify-center shrink-0">
                    <FileText size={18} className="text-brand-blue stroke-[2.5]" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-brand-dark">You haven&apos;t submitted any reports yet</h3>
                    <p className="text-[11px] text-ui-text">File a civic report to help maintain your community.</p>
                  </div>
                </div>
                <button
                  onClick={() => navigate('/citizen/report')}
                  className="bg-brand-blue hover:bg-blue-800 text-white px-5 py-2.5 rounded-xl text-xs font-bold shadow-md transition-all active:scale-95 shrink-0 flex items-center gap-2"
                >
                  <Plus size={14} className="stroke-[3]" />
                  File Report
                </button>
              </div>
            );
          }
          return (
            <div className="bg-white rounded-2xl border border-ui-border/20 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 bg-brand-blue/10 rounded-lg flex items-center justify-center">
                    <FileText size={15} className="text-brand-blue stroke-[2.5]" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-brand-dark tracking-tight">Your Submitted Reports</h3>
                    <p className="text-[10px] text-ui-placeholder font-semibold">{myReports.length} report{myReports.length !== 1 ? 's' : ''} filed by you</p>
                  </div>
                </div>
                <button
                  onClick={() => navigate('/citizen/report')}
                  className="bg-brand-blue hover:bg-blue-800 text-white px-4 py-2 rounded-xl text-[11px] font-bold shadow-sm transition-all active:scale-95 flex items-center gap-1.5"
                >
                  <Plus size={12} className="stroke-[3]" />
                  New
                </button>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-thin">
                {myReports.map((report) => {
                  const catColor = CATEGORY_COLORS[report.category] || 'text-brand-blue bg-brand-lightBlue border-brand-blue/20';
                  return (
                    <div
                      key={report.id}
                      onClick={() => navigate('/citizen/track', { state: { trackingId: report.id } })}
                      className="min-w-[260px] max-w-[300px] bg-gradient-to-br from-white to-ui-inputBg/40 rounded-xl border border-ui-border/20 p-4 flex flex-col gap-3 shrink-0 cursor-pointer hover:shadow-md hover:border-brand-blue/20 transition-all group relative overflow-hidden"
                    >
                      <div className={`absolute top-0 left-0 right-0 h-1 ${CATEGORY_BAR_COLORS[report.category] || 'bg-brand-blue'}`} />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[9px] font-extrabold text-brand-blue tracking-wider bg-brand-lightBlue/50 px-2 py-0.5 rounded-md border border-brand-blue/10">
                          {report.id}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className={`text-[8px] font-extrabold px-2 py-0.5 rounded-md border ${catColor} uppercase tracking-wider`}>
                            {report.category}
                          </span>
                          {canWithdraw(report) && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteReport(report.id);
                              }}
                              className="p-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-400 hover:text-red-600 border border-red-200/60 transition-all hover:scale-110 active:scale-95"
                              title="Withdraw report (only before a technician is assigned)"
                            >
                              <Trash2 size={10} className="stroke-[2.5]" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-2.5 items-start">
                        {report.beforePhoto && (
                          <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-ui-border/20">
                            <img src={report.beforePhoto} alt="" onError={handleImageError} className="w-full h-full object-cover" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-[11px] font-bold text-brand-dark truncate leading-snug">
                            {report.location}
                          </p>
                          <p className="text-[10px] text-ui-placeholder font-medium truncate mt-0.5">
                            {report.municipalZone || 'Zone not specified'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-ui-border/15">
                        <div className="flex items-center gap-1.5">
                          <Clock size={10} className="text-ui-placeholder" />
                          <span className="text-[9px] text-ui-placeholder font-semibold">{report.reportedDate}</span>
                        </div>
                        <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded-md border uppercase tracking-wider ${getStatusColor(report.status)}`}>
                          {report.status}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        <div className="bg-white rounded-2xl border border-ui-border/20 p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {categories.map((cat) => {
              const isActive = selectedCategory === (cat === 'All' ? 'All' : cat.toUpperCase());
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat === 'All' ? 'All' : cat.toUpperCase())}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
                    isActive
                      ? 'bg-brand-blue border-brand-blue text-white shadow-sm'
                      : 'bg-ui-inputBg border-transparent text-ui-text hover:bg-ui-inputHover hover:text-brand-dark'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative w-full sm:w-60">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ui-placeholder" />
              <input
                type="text"
                placeholder="Search reports..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-ui-inputBg border border-transparent focus:border-brand-blue focus:bg-white rounded-xl pl-10 pr-4 py-2.5 text-xs text-brand-dark font-semibold outline-none transition-all placeholder:text-ui-placeholder"
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button 
                onClick={() => setShowFilters(!showFilters)}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-ui-inputBg hover:bg-ui-inputHover rounded-xl text-xs font-bold text-brand-dark transition-colors border border-ui-border/10"
              >
                <Filter size={14} className="stroke-[2.5]" />
                <span>Filters</span>
                <ChevronDown size={12} className={`stroke-[3] transition-transform ${showFilters ? 'rotate-180' : ''}`} />
              </button>
              <button 
                onClick={() => navigate('/citizen/report')}
                className="flex-1 sm:flex-none bg-brand-blue hover:bg-blue-800 text-white px-5 py-2.5 rounded-xl font-bold text-xs shadow-md flex items-center justify-center gap-2"
              >
                <Plus size={16} className="stroke-[3]" />
                <span>New Report</span>
              </button>
            </div>
          </div>
        </div>

        {showFilters && (
          <div className="bg-white rounded-2xl border border-ui-border/20 p-5 shadow-md grid grid-cols-1 sm:grid-cols-2 gap-4 animate-in slide-in-from-top-2 duration-200">
            <div>
              <label className="block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-1.5">SORT BY</label>
              <select 
                value={sortBy} 
                onChange={(e) => setSortBy(e.target.value)}
                className="w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-xl px-3.5 py-2 text-xs font-bold text-brand-dark outline-none cursor-pointer"
              >
                <option>Most Upvoted</option>
                <option>Most Recent</option>
                <option>Urgent Priority</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-1.5">MUNICIPAL ZONE</label>
              <select
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
                className="w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-xl px-3.5 py-2 text-xs font-bold text-brand-dark outline-none cursor-pointer"
              >
                <option>All Zones</option>
                <option>Zone 01 - Mirpur South</option>
                <option>Zone 02 - Mirpur North</option>
                <option>Zone 03 - Mirpur West</option>
                <option>Zone 04 - Mirpur Central</option>
                <option>Zone 05 - Mirpur East</option>
              </select>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Spotlight keeps its natural height and stays in view while the list scrolls */}
          <div className="lg:col-span-7 flex flex-col lg:self-start lg:sticky lg:top-4">
            {!featuredTicket ? (
              <div className="bg-white rounded-3xl border border-ui-border/20 p-8 text-center flex flex-col items-center justify-center shadow-sm">
                <FileText size={48} className="text-ui-placeholder mb-3 stroke-[1.5]" />
                <p className="text-sm font-bold text-brand-dark">No community reports yet</p>
                <p className="text-xs text-ui-placeholder mt-1">Reports filed across Mirpur will be spotlighted here.</p>
              </div>
            ) : (
            <div
              className="bg-white rounded-3xl border border-ui-border/20 overflow-hidden flex flex-col shadow-sm group cursor-pointer hover:border-brand-blue/20 transition-all"
              onClick={() => navigate('/citizen/track', { state: { trackingId: featuredTicket.id } })}
            >
              <div className="relative h-64 overflow-hidden bg-brand-dark shrink-0">
                <img
                  src={featuredTicket.beforePhoto || PLACEHOLDER_IMAGE}
                  onError={handleImageError}
                  alt={featuredTicket.title}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500 opacity-90"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                <div className="absolute top-4 left-4 flex gap-2">
                  <span className={`text-[9px] font-extrabold px-2.5 py-1 rounded-md tracking-wider uppercase shadow-md ${priorityStyle(featuredTicket).solid}`}>
                    {priorityOf(featuredTicket)}
                  </span>
                  <span className="bg-brand-blue/95 backdrop-blur-sm text-white text-[9px] font-extrabold px-2.5 py-1 rounded-md tracking-wider uppercase shadow-md">
                    {featuredTicket.category}
                  </span>
                </div>
              </div>
              <div className="p-6 flex flex-col space-y-6">
                <div className="space-y-3">
                  <div className="flex justify-between items-start gap-4">
                    <h3 className="text-xl font-extrabold text-brand-dark tracking-tight leading-tight">
                      {featuredTicket.title}
                    </h3>
                    <div className="flex items-center gap-2 bg-brand-lightBlue px-3.5 py-2 rounded-xl border border-brand-blue/10">
                      <ThumbsUp size={14} className="stroke-[2.5] text-brand-blue" />
                      <div className="flex flex-col items-center">
                        <span className="text-xs font-black text-brand-dark leading-none">{featuredTicket.upvotes}</span>
                        <span className="text-[7px] font-extrabold text-ui-placeholder tracking-widest uppercase leading-none mt-0.5">VOTES</span>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-ui-text leading-relaxed">
                    {featuredTicket.description}
                  </p>
                </div>
                {/* Every citizen votes how serious it is — the votes decide the priority */}
                <SeverityVote ticket={featuredTicket} />
                <div className="h-[1px] bg-ui-border/30 w-full" />
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2 bg-ui-inputBg px-3.5 py-2 rounded-xl">
                    <Users size={14} className="text-ui-placeholder" />
                    <span className="text-[10px] font-bold text-ui-placeholder tracking-wide">
                      {featuredTicket.upvotes === 1 ? '1 citizen has voted' : `${featuredTicket.upvotes} citizens have voted`}
                      {isMyReport(featuredTicket) && ' · your report'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[8px] font-extrabold text-ui-placeholder uppercase tracking-wider">STATUS</span>
                    <span className="text-xs font-extrabold text-brand-blue uppercase">{featuredTicket.status}</span>
                  </div>
                </div>
              </div>
            </div>
            )}
          </div>

          <div className="lg:col-span-5 flex flex-col space-y-6">
            {sortedReports.length === 0 ? (
              <div className="bg-white rounded-3xl border border-ui-border/20 p-8 text-center flex flex-col items-center justify-center flex-1 shadow-sm">
                <FileText size={48} className="text-ui-placeholder mb-3 stroke-[1.5]" />
                <h4 className="text-sm font-bold text-brand-dark mb-1">No reports found</h4>
                <p className="text-xs text-ui-placeholder">Try adjusting your filters or search keywords.</p>
              </div>
            ) : (
              sortedReports.map((report) => (
                <div 
                  key={report.id}
                  onClick={() => navigate('/citizen/track', { state: { trackingId: report.id } })}
                  className="bg-white rounded-2xl border border-ui-border/20 p-4 shadow-sm flex gap-4 items-center hover:shadow-md cursor-pointer transition-all relative overflow-hidden"
                >
                  <div className={`absolute left-0 top-0 bottom-0 w-1 ${getBorderColor(report.status)}`} />
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-brand-dark shrink-0 border border-ui-border/10">
                    <img 
                      src={report.beforePhoto || PLACEHOLDER_IMAGE}
                      onError={handleImageError} 
                      alt={report.title} 
                      className="w-full h-full object-cover" 
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[9px] font-extrabold text-brand-blue tracking-wider uppercase">
                        {report.category}
                      </span>
                      <span className="text-[9px] text-ui-placeholder font-medium shrink-0">
                        {report.reportedDate}
                      </span>
                    </div>
                    <h4 className="text-xs font-bold text-brand-dark truncate pr-1">
                      {report.title}
                    </h4>
                    <div className="flex items-center justify-between gap-4 pt-0.5">
                      <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded-md border uppercase tracking-wider ${getStatusColor(report.status)}`}>
                        {report.status}
                      </span>
                      {/* Citizen-voted priority; open the report (or the map) to cast or change your vote */}
                      <span
                        title={report.myVote ? `Your vote: ${report.myVote}` : 'Open the report to vote how serious it is'}
                        className={`flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[9px] font-black ${priorityStyle(report).chip}`}
                      >
                        {priorityOf(report)}
                        <span className="flex items-center gap-0.5 font-bold">
                          <ThumbsUp size={9} className="stroke-[2.5]" /> {report.upvotes}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
