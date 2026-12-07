import { useEffect } from 'react';
import { X } from 'lucide-react';

/** Centered dialog with a title bar. Closes on Escape and backdrop click. */
export default function Modal({ title, subtitle, icon: Icon, onClose, children, maxWidth = 'max-w-lg' }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[1000] bg-[#071E27]/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`bg-white rounded-3xl w-full ${maxWidth} max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border border-ui-border/20`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-ui-border/15 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            {Icon && (
              <div className="p-2 rounded-xl bg-brand-lightBlue text-brand-blue shrink-0">
                <Icon size={18} />
              </div>
            )}
            <div className="min-w-0">
              <h3 className="text-base font-black text-brand-dark">{title}</h3>
              {subtitle && <p className="text-[11px] text-ui-placeholder font-semibold mt-0.5">{subtitle}</p>}
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-ui-placeholder hover:text-brand-dark hover:bg-ui-inputBg" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export const FIELD_LABEL = 'block text-[10px] font-extrabold text-ui-placeholder tracking-wider uppercase mb-1.5';
export const FIELD_INPUT =
  'w-full bg-ui-inputBg border border-transparent focus:border-brand-blue focus:bg-white rounded-xl px-3.5 py-2.5 text-xs text-brand-dark outline-none transition-all font-semibold';
