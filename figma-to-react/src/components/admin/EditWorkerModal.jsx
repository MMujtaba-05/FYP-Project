import { useState } from 'react';
import { Sliders, UserMinus } from 'lucide-react';
import Modal, { FIELD_INPUT, FIELD_LABEL } from '../common/Modal';
import { updateWorker, rejectWorker } from '../../api/workerService';
import { getErrorMessage } from '../../api/axios';

const DEPARTMENTS = ['Sanitation', 'Electrical', 'Plumbing', 'Road Works'];
const SPECIALTIES = ['STREET LIGHT', 'SEWERAGE', 'GARBAGE', 'ROAD REPAIR', 'GENERAL MAINTENANCE'];
const SHIFT_PATTERN = /^([01]\d|2[0-3]):[0-5]\d - ([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Admin edits a roster worker: availability, shift, duty, department, specialty and task capacity,
 * or removes them from the roster (their open jobs return to the dispatch queue).
 */
export default function EditWorkerModal({ worker, onClose, onSaved, onRemoved }) {
  const [form, setForm] = useState({
    away: worker.status === 'Away',
    shift: worker.shift || '08:00 - 16:00',
    detail: worker.detail && !/ACTIVE TASK/.test(worker.detail) ? worker.detail : '',
    dept: worker.dept || 'Sanitation',
    specialty: worker.specialty || 'GENERAL MAINTENANCE',
    maxTasks: worker.maxTasks ?? 4,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    const shift = form.shift.trim();
    const maxTasks = Number(form.maxTasks);
    if (!SHIFT_PATTERN.test(shift)) return setError('Shift must look like 08:00 - 16:00 (24-hour time).');
    if (!Number.isInteger(maxTasks) || maxTasks < 1 || maxTasks > 20) return setError('Max tasks must be a whole number from 1 to 20.');
    if (maxTasks < worker.tasks) {
      return setError(`${worker.name} already has ${worker.tasks} active task(s). Reassign some before lowering capacity below that.`);
    }
    setBusy(true);
    setError('');
    try {
      const updated = await updateWorker(worker._id, {
        status: form.away ? 'Away' : 'Available',
        shift,
        detail: form.detail.trim() || 'MOBILE PATROL',
        dept: form.dept,
        specialty: form.specialty,
        maxTasks,
      });
      onSaved(updated);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save the changes'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const warn = worker.tasks ? `\n\nTheir ${worker.tasks} active task(s) will go back to the dispatch queue.` : '';
    if (!window.confirm(`Remove ${worker.name} from the active roster? They will no longer be able to sign in.${warn}\n\nYou can restore them later from the Archive tab.`)) return;
    setBusy(true);
    try {
      const res = await rejectWorker(worker._id);
      onRemoved(res.message);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not remove the worker'));
      setBusy(false);
    }
  };

  return (
    <Modal title={`Manage ${worker.name}`} subtitle={`ID ${worker.id} · ${worker.tasks}/${worker.maxTasks} active tasks`} icon={Sliders} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-xs font-bold px-3 py-2.5 rounded-xl">{error}</div>}

        <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-ui-inputBg/40 cursor-pointer">
          <span>
            <span className="text-xs font-black text-brand-dark block">Mark as Away</span>
            <span className="text-[10px] font-semibold text-ui-text">Away workers are skipped by dispatch and auto-assign.</span>
          </span>
          <input type="checkbox" checked={form.away} onChange={set('away')} className="h-4 w-4 accent-brand-blue" />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={FIELD_LABEL} htmlFor="ew-shift">Shift</label>
            <input id="ew-shift" value={form.shift} onChange={set('shift')} placeholder="08:00 - 16:00" maxLength={13} className={FIELD_INPUT} />
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="ew-max">Max active tasks</label>
            <input id="ew-max" type="number" min={1} max={20} value={form.maxTasks} onChange={set('maxTasks')} className={FIELD_INPUT} />
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="ew-dept">Department</label>
            <select id="ew-dept" value={form.dept} onChange={set('dept')} className={`${FIELD_INPUT} cursor-pointer`}>
              {DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="ew-spec">Specialty</label>
            <select id="ew-spec" value={form.specialty} onChange={set('specialty')} className={`${FIELD_INPUT} cursor-pointer`}>
              {SPECIALTIES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className={FIELD_LABEL} htmlFor="ew-detail">Duty / note</label>
          <input id="ew-detail" value={form.detail} onChange={set('detail')} placeholder="MOBILE PATROL" maxLength={40} className={FIELD_INPUT} />
        </div>

        <button type="submit" disabled={busy} className="w-full bg-brand-blue hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-black py-3 rounded-xl">
          {busy ? 'Saving…' : 'Save changes'}
        </button>
        <button type="button" onClick={remove} disabled={busy} className="w-full flex items-center justify-center gap-1.5 text-red-600 hover:bg-red-50 disabled:opacity-60 border border-red-200 text-xs font-black py-2.5 rounded-xl">
          <UserMinus size={13} /> Remove from roster
        </button>
      </form>
    </Modal>
  );
}
