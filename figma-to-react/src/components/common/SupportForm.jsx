import { useState } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
import { createSupportRequest } from '../../api/supportService';
import { getErrorMessage } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';

const CATEGORIES = [
  { value: 'general', label: 'General enquiry' },
  { value: 'account', label: 'Account & login' },
  { value: 'complaint', label: 'Complaint follow-up' },
  { value: 'equipment', label: 'Field equipment (workers)' },
  { value: 'feedback', label: 'Feedback & suggestions' },
  { value: 'city_hall', label: 'City Hall contact' },
];

const INPUT = 'w-full bg-ui-inputBg border border-transparent focus:border-brand-blue focus:bg-white rounded-xl px-4 py-3 text-sm text-brand-dark outline-none transition-all font-medium';
const LABEL = 'block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-1.5';

/**
 * Help-desk form → POST /api/support. Signed-in users only fill subject/message;
 * guests also give name and email. `defaults` can pre-fill category, subject and ticketId.
 */
export default function SupportForm({ defaults = {}, onSubmitted }) {
  const { user } = useAuth();
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    category: defaults.category || 'general',
    subject: defaults.subject || '',
    message: '',
    ticketId: defaults.ticketId || '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await createSupportRequest(form);
      setDone(res);
      onSubmitted?.(res.request);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not send your request'));
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="bg-green-50 border border-green-200 rounded-2xl p-6 space-y-3" role="status">
        <div className="flex items-center gap-2 text-green-700 font-extrabold">
          <CheckCircle2 size={18} /> Request {done.request.requestId} received
        </div>
        <p className="text-sm text-green-800 font-medium">{done.message}</p>
        {user && <p className="text-xs text-green-800">You will get an in-app notification when the help desk replies.</p>}
        <button
          type="button"
          onClick={() => {
            setDone(null);
            setForm((f) => ({ ...f, subject: '', message: '', ticketId: '' }));
          }}
          className="text-xs font-bold text-brand-blue hover:underline"
        >
          Send another request
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm font-semibold px-4 py-3 rounded-xl">
          {error}
        </div>
      )}
      {user ? (
        <p className="text-xs text-ui-text font-medium bg-brand-lightBlue/30 border border-brand-blue/10 rounded-xl px-4 py-2.5">
          Sending as <strong className="text-brand-dark">{user.name}</strong> ({user.email})
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={LABEL} htmlFor="sf-name">Full name</label>
            <input id="sf-name" required value={form.name} onChange={set('name')} className={INPUT} placeholder="e.g. Ahmed Ali" />
          </div>
          <div>
            <label className={LABEL} htmlFor="sf-email">Email</label>
            <input id="sf-email" type="email" required value={form.email} onChange={set('email')} className={INPUT} placeholder="you@example.com" />
          </div>
          <div className="sm:col-span-2">
            <label className={LABEL} htmlFor="sf-phone">Phone (optional)</label>
            <input id="sf-phone" type="tel" value={form.phone} onChange={set('phone')} className={INPUT} placeholder="+92 300 0000000" />
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={LABEL} htmlFor="sf-category">Topic</label>
          <select id="sf-category" value={form.category} onChange={set('category')} className={`${INPUT} cursor-pointer`}>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={LABEL} htmlFor="sf-ticket">Ticket ID (optional)</label>
          <input id="sf-ticket" value={form.ticketId} onChange={set('ticketId')} className={`${INPUT} font-mono`} placeholder="MCM-2026-12345" />
        </div>
      </div>
      <div>
        <label className={LABEL} htmlFor="sf-subject">Subject</label>
        <input id="sf-subject" required maxLength={160} value={form.subject} onChange={set('subject')} className={INPUT} placeholder="How can we help?" />
      </div>
      <div>
        <label className={LABEL} htmlFor="sf-message">Message</label>
        <textarea id="sf-message" required maxLength={4000} rows={5} value={form.message} onChange={set('message')} className={`${INPUT} resize-y`} placeholder="Describe your question or issue…" />
      </div>
      <button
        type="submit"
        disabled={submitting}
        className="inline-flex items-center gap-2 bg-brand-blue hover:bg-blue-800 disabled:opacity-60 text-white font-bold text-sm px-6 py-3 rounded-xl shadow-[0_4px_14px_rgba(0,49,120,0.25)]"
      >
        <Send size={15} />
        {submitting ? 'Sending…' : 'Send request'}
      </button>
    </form>
  );
}
