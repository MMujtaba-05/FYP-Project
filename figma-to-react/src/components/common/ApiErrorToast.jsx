import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { API_ERROR_EVENT } from '../../utils/ticketState';

// Global toast for failed API calls raised by the ticket store
export default function ApiErrorToast() {
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let timer;
    const onError = (e) => {
      setMessage(e.detail?.message || 'Request failed');
      clearTimeout(timer);
      timer = setTimeout(() => setMessage(null), 5000);
    };
    window.addEventListener(API_ERROR_EVENT, onError);
    return () => {
      window.removeEventListener(API_ERROR_EVENT, onError);
      clearTimeout(timer);
    };
  }, []);

  if (!message) return null;

  return (
    <div
      role="alert"
      className="fixed bottom-6 right-6 z-[100] max-w-sm bg-red-600 text-white px-4 py-3 rounded-xl shadow-2xl flex items-start gap-3 border border-red-700"
    >
      <AlertTriangle size={16} className="shrink-0 mt-0.5" />
      <span className="text-xs font-bold leading-relaxed flex-1">{message}</span>
      <button type="button" onClick={() => setMessage(null)} className="hover:opacity-80" aria-label="Dismiss">
        <X size={14} />
      </button>
    </div>
  );
}
