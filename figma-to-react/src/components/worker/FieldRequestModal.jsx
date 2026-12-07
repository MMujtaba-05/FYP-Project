import { useState } from 'react';
import { Wrench, Truck, CheckCircle2, Phone } from 'lucide-react';
import Modal, { FIELD_INPUT, FIELD_LABEL } from '../common/Modal';
import { createSupportRequest } from '../../api/supportService';
import { getErrorMessage } from '../../api/axios';
import { EQUIPMENT_ISSUES, EQUIPMENT_SUGGESTIONS, FLEET_NEEDS, FLEET_VEHICLES, URGENCY_OPTIONS } from '../../config/fieldOps';
import CITY_HALL from '../../config/contact';
import useTickets from '../../hooks/useTickets';
import { isAssignedToMe, STATUS_RESOLVED } from '../../utils/ticketState';

const COPY = {
  equipment: {
    title: 'Report an Equipment Issue',
    subtitle: 'Broken, missing or new equipment — sent to management (admin Support Inbox → Field Workers).',
    icon: Wrench,
  },
  fleet: {
    title: 'Fleet Operations Help',
    subtitle: 'Municipal vehicles & machinery: request a vehicle at your site, report a breakdown, fuel or crew transport.',
    icon: Truck,
  },
};

/**
 * Field-worker request to management.
 * kind: 'equipment' | 'fleet'. defaults: { ticketId, item, vehicle, need, message }
 */
export default function FieldRequestModal({ kind = 'equipment', defaults = {}, onClose, onSubmitted }) {
  const myTickets = useTickets().filter((t) => isAssignedToMe(t) && t.status !== STATUS_RESOLVED);
  const [form, setForm] = useState({
    item: defaults.item || '',
    issueType: defaults.issueType || (defaults.item ? 'new_required' : ''),
    vehicle: defaults.vehicle || '',
    need: defaults.need || '',
    urgency: defaults.urgency || 'medium',
    location: defaults.location || '',
    ticketId: defaults.ticketId || '',
    message: defaults.message || '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const copy = COPY[kind];

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const linked = myTickets.find((t) => t.id === form.ticketId);
    const isEquipment = kind === 'equipment';
    if (isEquipment && (!form.item.trim() || !form.issueType)) return setError('Name the equipment and choose what is wrong with it.');
    if (!isEquipment && (!form.vehicle || !form.need)) return setError('Choose the vehicle and the kind of help you need.');
    if (form.message.trim().length < 10) return setError('Add a short explanation (at least 10 characters).');

    const issue = EQUIPMENT_ISSUES.find((x) => x.value === form.issueType)?.label;
    const need = FLEET_NEEDS.find((x) => x.value === form.need)?.label;
    setBusy(true);
    try {
      const res = await createSupportRequest({
        category: kind,
        subject: isEquipment ? `${issue}: ${form.item.trim()}` : `${need}: ${form.vehicle}`,
        message: form.message.trim(),
        ticketId: form.ticketId,
        details: isEquipment
          ? { item: form.item.trim(), issueType: form.issueType, urgency: form.urgency }
          : { vehicle: form.vehicle, need: form.need, urgency: form.urgency, location: form.location.trim() || linked?.location || '' },
      });
      setDone(res);
      onSubmitted?.(res.request);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not send the request'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={copy.title} subtitle={copy.subtitle} icon={copy.icon} onClose={onClose}>
      {done ? (
        <div className="space-y-4 text-center py-4">
          <CheckCircle2 size={40} className="mx-auto text-green-600" />
          <div>
            <p className="text-sm font-black text-brand-dark">Request {done.request.requestId} sent</p>
            <p className="text-xs text-ui-text mt-1">{done.message} You will get a notification when it is answered.</p>
          </div>
          <button type="button" onClick={onClose} className="bg-brand-blue text-white text-xs font-bold px-6 py-2.5 rounded-xl">
            Close
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-xs font-bold px-3 py-2.5 rounded-xl">{error}</div>}

          {kind === 'equipment' ? (
            <>
              <div>
                <label className={FIELD_LABEL} htmlFor="fr-item">Equipment</label>
                <input id="fr-item" list="fr-equipment-list" value={form.item} onChange={set('item')} className={FIELD_INPUT} placeholder="e.g. Gas detector, Safety helmet" />
                <datalist id="fr-equipment-list">
                  {EQUIPMENT_SUGGESTIONS.map((s) => <option key={s} value={s} />)}
                </datalist>
              </div>
              <div>
                <span className={FIELD_LABEL}>What is the problem?</span>
                <div className="grid grid-cols-2 gap-2">
                  {EQUIPMENT_ISSUES.map((o) => (
                    <button key={o.value} type="button" onClick={() => setForm((f) => ({ ...f, issueType: o.value }))}
                      className={`text-[11px] font-bold px-3 py-2 rounded-xl border text-left ${form.issueType === o.value ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white text-brand-dark border-ui-border/30 hover:bg-ui-inputBg'}`}>
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={FIELD_LABEL} htmlFor="fr-vehicle">Vehicle / machinery</label>
                  <select id="fr-vehicle" value={form.vehicle} onChange={set('vehicle')} className={`${FIELD_INPUT} cursor-pointer`}>
                    <option value="">Choose…</option>
                    {FLEET_VEHICLES.map((v) => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className={FIELD_LABEL} htmlFor="fr-location">Where (optional)</label>
                  <input id="fr-location" value={form.location} onChange={set('location')} className={FIELD_INPUT} placeholder="Defaults to the linked task" />
                </div>
              </div>
              <div>
                <span className={FIELD_LABEL}>What do you need?</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {FLEET_NEEDS.map((o) => (
                    <button key={o.value} type="button" onClick={() => setForm((f) => ({ ...f, need: o.value }))}
                      className={`text-[11px] font-bold px-3 py-2 rounded-xl border text-left ${form.need === o.value ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white text-brand-dark border-ui-border/30 hover:bg-ui-inputBg'}`}>
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={FIELD_LABEL} htmlFor="fr-urgency">Urgency</label>
              <select id="fr-urgency" value={form.urgency} onChange={set('urgency')} className={`${FIELD_INPUT} cursor-pointer`}>
                {URGENCY_OPTIONS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
              </select>
            </div>
            <div>
              <label className={FIELD_LABEL} htmlFor="fr-ticket">Related task (optional)</label>
              <select id="fr-ticket" value={form.ticketId} onChange={set('ticketId')} className={`${FIELD_INPUT} cursor-pointer`}>
                <option value="">None</option>
                {myTickets.map((t) => <option key={t.id} value={t.id}>{t.id} — {t.title.slice(0, 32)}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="fr-message">Details</label>
            <textarea id="fr-message" rows={3} maxLength={4000} value={form.message} onChange={set('message')} className={`${FIELD_INPUT} resize-y`}
              placeholder={kind === 'equipment' ? 'What happened, how it affects your work, quantity needed…' : 'Exact location, what the vehicle is needed for, how long…'} />
          </div>
          {kind === 'fleet' && (
            <p className="text-[10px] font-semibold text-ui-placeholder flex items-center gap-1.5">
              <Phone size={11} /> For a road accident or injury call Rescue 1122 first{CITY_HALL.phone ? `, then the fleet desk: ${CITY_HALL.phone}` : ', then send this request'}.
            </p>
          )}
          <button type="submit" disabled={busy} className="w-full bg-brand-blue hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-black py-3 rounded-xl">
            {busy ? 'Sending…' : 'Send to management'}
          </button>
        </form>
      )}
    </Modal>
  );
}
