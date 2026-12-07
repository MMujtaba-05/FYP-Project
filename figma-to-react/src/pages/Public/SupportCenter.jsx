import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, LifeBuoy, Inbox } from 'lucide-react';
import PublicLayout from '../../components/layout/PublicLayout';
import SupportForm from '../../components/common/SupportForm';
import { useAuth } from '../../context/AuthContext';
import { getMySupportRequests } from '../../api/supportService';

const FAQS = [
  {
    q: 'How do I report a civic problem?',
    a: 'Sign in as a citizen, open "New Report", add a photo of the problem, pin the exact location on the Mirpur map, choose a category and describe the issue. You receive a tracking ID (e.g. MCM-2026-12345) immediately.',
  },
  {
    q: 'How can I follow the progress of my complaint?',
    a: 'Open "Track Report" and enter your tracking ID. You will see each step — reported, assigned, in progress, awaiting your verification and resolved — plus before/after photos. The bell icon notifies you of every change.',
  },
  {
    q: 'The technician marked my issue as fixed, but it is not. What can I do?',
    a: 'When a repair is submitted you must confirm it. Choose "It\'s Not Fixed Yet" on the Track Report page (or in your notifications) and explain what is still wrong; the ticket goes straight back to the field crew.',
  },
  {
    q: 'Why should I upvote other reports?',
    a: 'Upvotes show how many residents are affected. Reports with more support are prioritised in the dispatch queue. Each account can support a report once.',
  },
  {
    q: 'I forgot my password.',
    a: 'Use "Forgot?" on the sign-in page and enter your email to receive a reset link. Links expire after 30 minutes.',
  },
  {
    q: 'How do I join as a field worker?',
    a: 'Choose "Create an Account", switch to "Field Worker" and submit your application with your specialty. An administrator reviews it; you can sign in once approved.',
  },
];

const statusStyle = (s) =>
  s === 'resolved' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-amber-50 text-amber-700 border-amber-200';

export default function SupportCenter() {
  const location = useLocation();
  const { user } = useAuth();
  const [open, setOpen] = useState(0);
  const [mine, setMine] = useState([]);
  const defaults = location.state || {};

  const loadMine = () => {
    if (user) getMySupportRequests().then(setMine).catch(() => setMine([]));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(loadMine, [user]);

  return (
    <PublicLayout
      title="Support Center"
      subtitle="Answers to common questions about the MCM Mirpur complaint portal, and a direct line to the municipal help desk."
    >
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
        <section className="lg:col-span-2 space-y-3">
          <h2 className="text-xs font-black text-ui-placeholder uppercase tracking-wider mb-2">Frequently asked questions</h2>
          {FAQS.map((f, i) => (
            <div key={f.q} className="bg-white border border-ui-border/20 rounded-2xl shadow-sm overflow-hidden">
              <button
                type="button"
                aria-expanded={open === i}
                onClick={() => setOpen(open === i ? -1 : i)}
                className="w-full flex items-center justify-between gap-3 text-left px-5 py-4 text-sm font-bold text-brand-dark hover:bg-ui-inputBg/30"
              >
                {f.q}
                <ChevronDown size={16} className={`shrink-0 text-ui-placeholder transition-transform ${open === i ? 'rotate-180' : ''}`} />
              </button>
              {open === i && <p className="px-5 pb-4 text-sm text-ui-text leading-relaxed">{f.a}</p>}
            </div>
          ))}
          <p className="text-xs text-ui-text pt-2">
            Prefer to visit in person? See <Link to="/contact" className="text-brand-blue font-bold hover:underline">Contact City Hall</Link>.
          </p>
        </section>

        <section className="lg:col-span-3 space-y-6">
          <div className="bg-white border border-ui-border/20 rounded-2xl shadow-sm p-6">
            <div className="flex items-center gap-2 mb-5">
              <LifeBuoy size={18} className="text-brand-blue" />
              <h2 className="text-base font-black text-brand-dark">Contact the help desk</h2>
            </div>
            <SupportForm defaults={defaults} onSubmitted={loadMine} />
          </div>

          {user && (
            <div className="bg-white border border-ui-border/20 rounded-2xl shadow-sm p-6">
              <div className="flex items-center gap-2 mb-4">
                <Inbox size={18} className="text-brand-blue" />
                <h2 className="text-base font-black text-brand-dark">My requests</h2>
              </div>
              {mine.length === 0 ? (
                <p className="text-sm text-ui-placeholder">You have not contacted the help desk yet.</p>
              ) : (
                <ul className="divide-y divide-ui-border/15">
                  {mine.map((r) => (
                    <li key={r.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-bold text-brand-dark">{r.subject}</p>
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded border ${statusStyle(r.status)}`}>{r.status}</span>
                      </div>
                      <p className="text-[11px] text-ui-placeholder font-mono">
                        {r.requestId} · {r.categoryLabel} · {new Date(r.createdAt).toLocaleDateString()}
                      </p>
                      {r.reply && <p className="text-xs text-brand-dark bg-brand-lightBlue/30 rounded-lg px-3 py-2"><strong>Reply:</strong> {r.reply}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>
    </PublicLayout>
  );
}
