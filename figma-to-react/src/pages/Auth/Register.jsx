import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { HelpCircle, User, CreditCard, Phone, MapPin, Lock, ChevronDown, Check, Mail, Wrench, Eye, EyeOff } from 'lucide-react';
import { useAuth, homeForRole } from '../../context/AuthContext';
import { getErrorMessage } from '../../api/axios';
import McmLogo from '../../components/common/McmLogo';

// Extract repeated CSS classes to optimize space and readability
const INPUT_WITH_ICON_CLASS = 'w-full bg-ui-inputBg border border-transparent focus:border-brand-blue focus:bg-white rounded-xl pl-12 pr-4 py-3.5 text-brand-dark outline-none transition-all placeholder:text-ui-placeholder font-medium';
const SELECT_CLASS = 'w-full bg-ui-inputBg border border-transparent focus:border-brand-blue focus:bg-white rounded-xl pl-12 pr-10 py-3.5 text-brand-dark outline-none transition-all appearance-none font-medium cursor-pointer';
const LABEL_CLASS = 'block text-xs font-bold text-ui-text tracking-wide mb-2';
const ICON_CLASS = 'absolute left-4 top-1/2 -translate-y-1/2 text-ui-placeholder';

const SPECIALTIES = [
  { value: 'STREET LIGHT', label: 'Street Lights / Electrical' },
  { value: 'SEWERAGE', label: 'Sewerage / Plumbing' },
  { value: 'GARBAGE', label: 'Garbage / Sanitation' },
  { value: 'ROAD REPAIR', label: 'Road Repair / Masonry' },
  { value: 'GENERAL MAINTENANCE', label: 'General Maintenance' },
];

// Formats CNIC digits as 00000-0000000-0 while typing
const formatCnic = (value) => {
  const d = value.replace(/\D/g, '').slice(0, 13);
  if (d.length <= 5) return d;
  if (d.length <= 12) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
};
const CNIC_RE = /^\d{5}-\d{7}-\d$/;
const PHONE_RE = /^\+?[\d\s-]{10,16}$/;

// Mirpur sectors list for dropdown selection
const SECTORS = ['Sector 1', 'Sector 2', 'Sector 3', 'Sector 4', 'Sector 5', 'Sector 6', 'Sector 7', 'Sector 8'];

// Two separate sign-up pages — POST /api/auth/register:
//  /register/citizen → "Create Citizen Account" (signed in immediately)
//  /register/worker  → "Apply as Field Worker" (pending until an admin approves it in Approvals)
export default function Register({ type = 'citizen' }) {
  const navigate = useNavigate();
  const { register } = useAuth();

  const [agreed, setAgreed] = useState(false);
  const accountType = type === 'worker' ? 'worker' : 'citizen';
  const [form, setForm] = useState({
    name: '',
    email: '',
    cnic: '',
    phone: '',
    area: '',
    password: '',
    confirmPassword: '',
    specialty: 'GENERAL MAINTENANCE',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [pendingMessage, setPendingMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!CNIC_RE.test(form.cnic)) {
      setError('CNIC must be 13 digits in the format 00000-0000000-0.');
      return;
    }
    if (!PHONE_RE.test(form.phone.trim())) {
      setError('Please enter a valid phone number, e.g. +92 300 1234567.');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setIsSubmitting(true);
    try {
      const { confirmPassword, ...payload } = form; // eslint-disable-line no-unused-vars
      const data = await register({ ...payload, role: accountType });
      if (data.pending) setPendingMessage(data.message);
      else navigate(homeForRole(data.user.role), { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Registration failed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const isWorker = accountType === 'worker';

  return (
    <div className="flex min-h-screen w-full bg-brand-bg relative overflow-x-hidden">
      <div className="hidden lg:flex flex-col w-[45%] bg-gradient-to-br from-brand-blue to-[#002254] relative shrink-0">
        <div className="absolute inset-0 bg-black/20" />
        <div className="absolute inset-0 opacity-40 bg-[url('https://images.unsplash.com/photo-1518005020951-eccb494ad742?q=80&w=1000&auto=format&fit=crop')] bg-cover bg-center mix-blend-overlay" />
        <div className="relative z-10 flex flex-col justify-between h-full p-16 2xl:p-24 text-white">
          <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 w-max border border-white/10 flex items-center gap-4">
            <McmLogo framed className="h-14 w-14" frameClassName="rounded-2xl p-1.5" />
            <h1 className="text-2xl font-bold text-white tracking-tight">MCM Mirpur</h1>
          </div>
          <div className="my-auto py-12">
            <h2 className="text-4xl 2xl:text-5xl font-bold leading-tight mb-6 text-brand-lightBlue">
              A Digital Bridge<br />to Civic<br />Excellence.
            </h2>
            <p className="text-lg text-brand-midBlue max-w-md leading-relaxed">
              {isWorker
                ? 'Join the field crews that keep Mirpur running — street lights, sewerage, sanitation and roads. Apply once, and start receiving tasks after admin approval.'
                : 'Join the digital transformation of Mirpur. Register your citizen profile to report issues, track resolutions, and shape the future of our municipality.'}
            </p>
          </div>
          <div className="flex items-center gap-4 bg-white/5 border border-white/10 backdrop-blur-sm rounded-2xl p-4 w-max">
            <div className="flex -space-x-3">
              <img
                src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=100&auto=format&fit=crop"
                className="w-10 h-10 rounded-full border-2 border-brand-blue object-cover"
                alt="Citizen"
              />
              <img
                src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?q=80&w=100&auto=format&fit=crop"
                className="w-10 h-10 rounded-full border-2 border-brand-blue object-cover"
                alt="Citizen"
              />
              <img
                src="https://images.unsplash.com/photo-1494790108377-be9c29b29330?q=80&w=100&auto=format&fit=crop"
                className="w-10 h-10 rounded-full border-2 border-brand-blue object-cover"
                alt="Citizen"
              />
              <div className="w-10 h-10 rounded-full border-2 border-brand-blue bg-brand-lightBlue text-brand-blue flex items-center justify-center text-xs font-bold font-sans">
                12k+
              </div>
            </div>
            <div className="text-sm font-semibold text-brand-lightBlue">
              Join over 12,000 citizens already active.
            </div>
          </div>
        </div>
      </div>

      <div className="w-full lg:w-[55%] bg-white flex flex-col justify-center px-8 sm:px-12 lg:px-20 py-12 relative shadow-[-10px_0_30px_rgba(0,49,120,0.05)] z-20 overflow-y-auto">
        <div className="max-w-xl w-full mx-auto">
          <div className="mb-10">
            <McmLogo className="h-16 w-16 mb-4 lg:hidden" />
            <h3 className="text-3xl font-bold text-brand-dark mb-2">
              {isWorker ? 'Apply as Field Worker' : 'Create Citizen Account'}
            </h3>
            <p className="text-ui-text">
              {isWorker ? 'Submit your application for admin review.' : 'Enter your details to begin your civic journey.'}
            </p>
          </div>

          {pendingMessage ? (
            <div className="bg-green-50 border border-ui-success/30 text-ui-success p-5 rounded-xl font-medium space-y-3">
              <p className="font-bold">Application submitted</p>
              <p className="text-sm">{pendingMessage}</p>
              <Link to="/login" className="inline-block text-brand-blue font-bold hover:underline text-sm">
                Back to Login &rarr;
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-start gap-2 ${isWorker ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-brand-lightBlue/30 border-brand-blue/10 text-brand-dark'}`}>
                {isWorker ? <Wrench size={16} className="shrink-0 mt-0.5" /> : <User size={16} className="shrink-0 mt-0.5" />}
                <span>
                  {isWorker
                    ? 'This is an application to join the MCM field workforce. An administrator verifies your CNIC and approves it in the Approvals queue — you can sign in once it is approved.'
                    : 'A citizen account lets you report civic problems, support neighbours’ reports and verify repairs. You are signed in right after registering.'}
                </span>
              </div>

              {error && (
                <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm font-semibold px-4 py-3 rounded-xl">
                  {error}
                </div>
              )}

              <div>
                <label className={LABEL_CLASS}>FULL NAME</label>
                <div className="relative">
                  <User className={ICON_CLASS} size={18} />
                  <input type="text" placeholder="e.g. Ahmed Ali" required value={form.name} onChange={setField('name')} className={INPUT_WITH_ICON_CLASS} />
                </div>
              </div>
              <div>
                <label className={LABEL_CLASS}>EMAIL</label>
                <div className="relative">
                  <Mail className={ICON_CLASS} size={18} />
                  <input type="email" placeholder="you@example.com" required autoComplete="email" value={form.email} onChange={setField('email')} className={INPUT_WITH_ICON_CLASS} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <label className={LABEL_CLASS}>CNIC (ID NUMBER)</label>
                  <div className="relative">
                    <CreditCard className={ICON_CLASS} size={18} />
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="00000-0000000-0"
                      required
                      pattern="\d{5}-\d{7}-\d"
                      title="13-digit CNIC: 00000-0000000-0"
                      value={form.cnic}
                      onChange={(e) => setForm((f) => ({ ...f, cnic: formatCnic(e.target.value) }))}
                      className={INPUT_WITH_ICON_CLASS}
                    />
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>PHONE NUMBER</label>
                  <div className="relative">
                    <Phone className={ICON_CLASS} size={18} />
                    <input type="tel" placeholder="+92 300 0000000" required value={form.phone} onChange={setField('phone')} className={INPUT_WITH_ICON_CLASS} />
                  </div>
                </div>
              </div>
              <div>
                <label className={LABEL_CLASS}>AREA / SECTOR</label>
                <div className="relative">
                  <MapPin className={ICON_CLASS} size={18} />
                  <select value={form.area} onChange={setField('area')} required className={SELECT_CLASS}>
                    <option value="" disabled>Select your residential area</option>
                    {SECTORS.map((sec) => (
                      <option key={sec} value={sec}>{sec}</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-ui-placeholder pointer-events-none" size={18} />
                </div>
              </div>
              {isWorker && (
                <div>
                  <label className={LABEL_CLASS}>SPECIALTY</label>
                  <div className="relative">
                    <Wrench className={ICON_CLASS} size={18} />
                    <select value={form.specialty} onChange={setField('specialty')} className={SELECT_CLASS}>
                      {SPECIALTIES.map((sp) => (
                        <option key={sp.value} value={sp.value}>{sp.label}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-ui-placeholder pointer-events-none" size={18} />
                  </div>
                </div>
              )}
              <div>
                <label className={LABEL_CLASS}>PASSWORD</label>
                <div className="relative">
                  <Lock className={ICON_CLASS} size={18} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="At least 8 characters"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={form.password}
                    onChange={setField('password')}
                    className={`${INPUT_WITH_ICON_CLASS} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-ui-placeholder hover:text-brand-blue"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              <div>
                <label className={LABEL_CLASS}>CONFIRM PASSWORD</label>
                <div className="relative">
                  <Lock className={ICON_CLASS} size={18} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Re-enter password"
                    required
                    autoComplete="new-password"
                    value={form.confirmPassword}
                    onChange={setField('confirmPassword')}
                    className={INPUT_WITH_ICON_CLASS}
                  />
                </div>
                {form.confirmPassword && form.confirmPassword !== form.password && (
                  <p className="text-xs font-semibold text-red-600 mt-1.5">Passwords do not match.</p>
                )}
              </div>
              <div className="flex items-start gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAgreed(!agreed)}
                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all shrink-0 mt-0.5 ${
                    agreed
                      ? 'bg-brand-blue border-brand-blue text-white shadow-sm'
                      : 'bg-white border-ui-border hover:border-ui-placeholder'
                  }`}
                >
                  {agreed && <Check size={14} className="stroke-[3]" />}
                </button>
                <label className="text-sm text-ui-text font-medium leading-tight select-none cursor-pointer" onClick={() => setAgreed(!agreed)}>
                  I agree to the{' '}
                  <Link to="/terms" target="_blank" onClick={(e) => e.stopPropagation()} className="text-brand-blue font-semibold hover:underline">Terms of Service</Link>
                  {' '}and{' '}
                  <Link to="/privacy" target="_blank" onClick={(e) => e.stopPropagation()} className="text-brand-blue font-semibold hover:underline">Privacy Policy</Link>.
                </label>
              </div>
              <button
                type="submit"
                disabled={!agreed || isSubmitting}
                className={`w-full font-bold py-4 rounded-xl shadow-[0_4px_14px_rgba(0,49,120,0.2)] transition-all mt-4 flex justify-center items-center gap-2 ${
                  agreed && !isSubmitting
                    ? 'bg-brand-blue hover:bg-blue-800 text-white cursor-pointer active:scale-[0.98]'
                    : 'bg-ui-border text-white cursor-not-allowed'
                }`}
              >
                {isSubmitting ? 'Submitting…' : isWorker ? 'Submit Application' : 'Register Account'}
              </button>
            </form>
          )}
          <div className="mt-8 text-center text-sm">
            <span className="text-ui-text">Already have an account? </span>
            <Link to="/login" className="text-brand-blue font-bold hover:underline inline-flex items-center gap-1">
              Back to Login &rarr;
            </Link>
            <p className="mt-2 text-xs text-ui-placeholder">
              {isWorker ? (
                <>Not applying for a job? <Link to="/register/citizen" className="text-brand-blue font-bold hover:underline">Create Citizen Account</Link></>
              ) : (
                <>Want to work with MCM? <Link to="/register/worker" className="text-brand-blue font-bold hover:underline">Apply as Field Worker</Link></>
              )}
            </p>
          </div>
        </div>
      </div>
      <div className="fixed bottom-6 right-6 z-50">
        <Link
          to="/support"
          state={{ category: 'account', subject: 'Help creating an account' }}
          className="flex items-center gap-2 bg-white border border-ui-border/50 hover:border-brand-blue/30 text-brand-dark font-bold px-4 py-3 rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.08)] hover:shadow-[0_4px_24px_rgba(0,49,120,0.12)] transition-all group"
        >
          <HelpCircle className="text-brand-blue stroke-[2.5]" size={18} />
          <span className="text-sm font-sans">Need assistance?</span>
        </Link>
      </div>
    </div>
  );
}
