import { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, ShieldCheck, Search, Info } from 'lucide-react';
import { getPendingApprovals, approveWorker, rejectWorker } from '../../api/workerService';
import { getErrorMessage } from '../../api/axios';
import { getNotificationsForRole, NOTIFICATIONS_UPDATED_EVENT } from '../../utils/ticketState';
import useTickets from '../../hooks/useTickets';

// Pending worker registration queue — backed by /api/workers/approvals
// Naye field workers ke registration queue approval console ko control karta hai
export default function WorkerApproval() {
  const navigate = useNavigate();

  // Search queue applications filter state
  const [searchQuery, setSearchQuery] = useState('');

  // Toast status alert message state
  const [toastMessage, setToastMessage] = useState(null);

  // Toast alert type (success, error) state
  const [toastType, setToastType] = useState('success');


  // Applicants queue loaded from the server
  const [applicants, setApplicants] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  // Show status banner notification
  const showToast = (msg, type = 'success') => {
    setToastMessage(msg);
    setToastType(type);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const loadApplicants = useCallback(async () => {
    try {
      setApplicants(await getPendingApprovals());
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not load applications'), 'error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Field workers who create an account land here as "pending" — poll so new registrations appear promptly
  useEffect(() => {
    loadApplicants();
    const t = setInterval(() => {
      if (!document.hidden) loadApplicants();
    }, 15000);
    return () => clearInterval(t);
  }, [loadApplicants]);

  // New applications raise an admin notification; reload the queue when one arrives
  useEffect(() => {
    const countApps = () => getNotificationsForRole().filter((n) => n.type === 'worker_application').length;
    let seen = countApps();
    const onNotifications = () => {
      const now = countApps();
      if (now !== seen) {
        seen = now;
        loadApplicants();
      }
    };
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onNotifications);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onNotifications);
  }, [loadApplicants]);

  const pendingCount = applicants.length;
  const tickets = useTickets();
  const demand = ['STREET LIGHT', 'SEWERAGE', 'GARBAGE', 'ROAD REPAIR'].map((specialty) => ({
    specialty,
    open: tickets.filter((t) => t.category === specialty && t.status !== 'RESOLVED').length,
    applicants: applicants.filter((a) => a.specialty === specialty).length,
  }));
  // Applications received in the last 24 hours (server returns "just now" / "5m ago" / "3h ago" / "2d ago")
  const recentCount = applicants.filter((a) => !/d ago$/.test(a.applied)).length;
  const PAGE_SIZE = 5;
  const [page, setPage] = useState(1);

  // Approves worker registration on the server, removes them from the queue
  const handleApprove = async (id, name) => {
    setBusyId(id);
    try {
      await approveWorker(id);
      setApplicants(prev => prev.filter(app => app._id !== id));
      showToast(`Successfully APPROVED worker registration for ${name}!`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Approval failed'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  // Rejects application request on the server, removes them from the queue
  const handleReject = async (id, name) => {
    setBusyId(id);
    try {
      await rejectWorker(id);
      setApplicants(prev => prev.filter(app => app._id !== id));
      showToast(`REJECTED application for ${name}.`, 'error');
    } catch (err) {
      showToast(getErrorMessage(err, 'Rejection failed'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  // Filters applicants list matching search query
  const filteredApplicants = useMemo(() => {
    return applicants.filter(app => 
      app.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      app.cnic.toLowerCase().includes(searchQuery.toLowerCase()) ||
      app.specialty.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [applicants, searchQuery]);

  // Back to page 1 when the result set changes
  useEffect(() => {
    setPage(1);
  }, [searchQuery, applicants.length]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full max-w-7xl mx-auto space-y-8 animate-fade-in relative">
      {toastMessage && (
        <div className={`fixed top-20 right-8 z-50 text-white px-5 py-3.5 rounded-xl shadow-xl flex items-center gap-3 border animate-slide-left ${
          toastType === 'success' ? 'bg-ui-success border-green-500/20' : 'bg-ui-danger border-red-500/20'
        }`}>
          <div className="h-2 w-2 rounded-full bg-white animate-ping"></div>
          <span className="text-xs font-black uppercase tracking-wider">{toastMessage}</span>
          <button onClick={() => setToastMessage(null)} className="ml-2 hover:opacity-80">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-ui-border/20 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-dark tracking-tight">Worker Approval Queue</h1>
          <p className="text-sm text-ui-text font-medium">Review and verify registration requests for the Mirpur Municipal workforce.</p>
        </div>
        <div className="bg-ui-inputBg/30 p-1 rounded-xl flex gap-1 border border-ui-border/20 self-start">
          <button
            type="button"
            aria-current="page"
            onClick={loadApplicants}
            title="Refresh the approval queue"
            className="px-4 py-2 bg-white text-brand-blue shadow-sm rounded-lg text-xs font-bold transition-all"
          >
            Queue
          </button>
          <button
            onClick={() => navigate('/admin/workers')}
            className="px-4 py-2 rounded-lg text-xs font-bold text-ui-placeholder hover:text-brand-dark transition-all"
          >
            Active
          </button>
          <button
            onClick={() => navigate('/admin/workers', { state: { tab: 'ARCHIVE' } })}
            className="px-4 py-2 rounded-lg text-xs font-bold text-ui-placeholder hover:text-brand-dark transition-all"
          >
            Archive
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white p-5 rounded-2xl border border-ui-border/20 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="leading-tight">
              <span className="text-[10px] font-black text-brand-blue bg-brand-lightBlue/40 px-2 py-0.5 rounded-full uppercase tracking-wider">
                Registration Queue
              </span>
              <p className="text-xs text-ui-text font-medium mt-1.5 leading-relaxed">
                Verify identity CNIC records before approvals. Each entry requires manual reference checks.
              </p>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ui-placeholder" size={13} />
              <input 
                type="text" 
                placeholder="Search applications..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-white border border-ui-border/40 focus:border-brand-blue pl-9 pr-4 py-2 rounded-xl text-xs outline-none transition-all placeholder:text-ui-placeholder font-semibold w-full sm:w-48 shadow-sm"
              />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-ui-border/20 shadow-sm overflow-hidden flex flex-col">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-ui-inputBg/20 text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase border-b border-ui-border/10">
                    <th className="py-4 px-6">Full Name</th>
                    <th className="py-4 px-6">Specialty</th>
                    <th className="py-4 px-6">Identity (CNIC)</th>
                    <th className="py-4 px-6">Contact Info</th>
                    <th className="py-4 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ui-border/10">
                  {filteredApplicants.length > 0 ? (
                    filteredApplicants.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((app) => (
                      <tr key={app._id} className="hover:bg-ui-inputBg/10 transition-colors">
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-3">
                            <div className="h-8 w-8 rounded-full bg-brand-lightBlue text-brand-blue flex items-center justify-center font-bold text-xs shrink-0 shadow-sm border border-brand-blue/10">
                              {app.initials}
                            </div>
                            <div>
                              <div className="font-extrabold text-brand-dark text-xs">{app.name}</div>
                              <div className="text-[10px] text-ui-placeholder font-bold" title={app.appliedAt ? new Date(app.appliedAt).toLocaleString() : ''}>
                                Registered {app.applied}{app.area ? ` · ${app.area}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-6">
                          <div className="font-bold text-brand-dark text-xs">{app.specialty}</div>
                          <div className="text-[9px] font-black text-ui-placeholder tracking-wider uppercase">{app.detailCode}</div>
                        </td>
                        <td className="py-4 px-6 text-xs font-semibold text-brand-dark">
                          {app.cnic}
                        </td>
                        <td className="py-4 px-6 text-xs font-semibold text-ui-text">
                          <div title={app.email}>{app.contact}</div>
                        </td>
                        <td className="py-4 px-6 text-right">
                          <div className="flex gap-2 justify-end">
                            <button 
                              onClick={() => handleReject(app._id, app.name)}
                              disabled={busyId === app._id}
                              className="bg-ui-inputBg/40 hover:bg-red-50 text-ui-danger border border-transparent hover:border-red-200 font-black text-[9px] tracking-wider px-2.5 py-1.5 rounded-lg transition-all uppercase"
                            >
                              Reject
                            </button>
                            <button 
                              onClick={() => handleApprove(app._id, app.name)}
                              disabled={busyId === app._id}
                              className="bg-brand-blue hover:bg-blue-800 text-white font-black text-[9px] tracking-wider px-2.5 py-1.5 rounded-lg transition-all uppercase shadow-sm"
                            >
                              Approve
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="5" className="py-12 text-center text-xs font-bold text-ui-placeholder">
                        {isLoading
                          ? 'Loading applications…'
                          : applicants.length === 0
                          ? "All applications have been successfully processed!" 
                          : "No applications match your search query."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {applicants.length > 0 && (
              <div className="p-4 border-t border-ui-border/10 bg-ui-inputBg/5 flex items-center justify-between text-[10px] font-extrabold text-ui-placeholder uppercase">
                <span>Showing {filteredApplicants.length} of {applicants.length} pending registrations</span>
                <div className="flex gap-1">
                  {Array.from({ length: Math.max(1, Math.ceil(filteredApplicants.length / PAGE_SIZE)) }, (_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setPage(i + 1)}
                      aria-current={page === i + 1 ? 'page' : undefined}
                      className={`px-2.5 py-1 border rounded-md ${page === i + 1 ? 'border-ui-border/20 bg-white text-brand-dark shadow-sm' : 'border-ui-border/15 hover:bg-ui-inputHover'}`}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-ui-border/20 shadow-sm flex flex-col justify-between">
            <span className="text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase">QUEUE STATUS</span>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-black text-brand-dark">{pendingCount}</span>
              <span className="text-[10px] font-bold text-ui-danger bg-red-50 px-2 py-0.5 rounded-full">PENDING REVIEWS</span>
            </div>
            <span className="text-[10px] text-ui-placeholder font-bold mt-2">{recentCount} RECEIVED IN THE LAST 24 HOURS</span>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-ui-border/20 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="text-brand-blue" size={18} />
              <h3 className="text-xs font-black text-brand-dark uppercase tracking-wider">GUIDELINES</h3>
            </div>
            <ul className="space-y-3 text-xs text-ui-text font-medium list-inside list-disc leading-relaxed">
              <li>Verify CNIC authenticity before approval using the database console.</li>
              <li>Check past municipal certifications if available in worker documents.</li>
              <li>Call the secondary reference reference checks for all &apos;Specialist&apos; roles.</li>
            </ul>
          </div>
          <div className="bg-brand-blue text-white p-6 rounded-2xl shadow-lg relative overflow-hidden flex items-start gap-4">
            <div className="absolute -right-4 -top-4 w-24 h-24 bg-white/10 rounded-full blur-xl animate-pulse" />
            <Info className="text-brand-midBlue shrink-0 mt-0.5" size={18} />
            <div className="space-y-2 z-10 flex-1">
              <span className="text-[10px] font-black text-brand-midBlue tracking-wider uppercase">STAFFING DEMAND</span>
              <p className="text-xs font-extrabold leading-snug">Open complaints vs. pending applicants by specialty</p>
              <ul className="space-y-1 pt-1">
                {demand.map((d) => (
                  <li key={d.specialty} className="flex justify-between text-[10px] font-bold text-brand-lightBlue/90">
                    <span>{d.specialty}</span>
                    <span>{d.open} open · {d.applicants} applicant{d.applicants === 1 ? '' : 's'}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
