import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { resetPassword } from '../../api/authService';
import { getErrorMessage } from '../../api/axios';
import McmLogo from '../../components/common/McmLogo';

const INPUT_CLASS = 'w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-md px-4 py-3 text-ui-text outline-none';

// Sets a new password using the token from the reset link — PUT /api/auth/reset-password/:token
export default function ResetPassword() {
  const { token } = useParams();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (password !== confirm) return setError('Passwords do not match.');
    setIsSubmitting(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex h-screen w-full bg-brand-bg">
      <div className="hidden lg:flex flex-col w-[65%] bg-brand-blue relative justify-center items-center">
        <div className="bg-white rounded-3xl p-3 shadow-[0_12px_40px_rgba(0,0,0,0.25)] ring-4 ring-white/15 mb-6">
          <McmLogo className="w-36 h-36 xl:w-44 xl:h-44" />
        </div>
        <h2 className="text-5xl font-bold text-white mb-4">MCM Mirpur</h2>
        <p className="text-brand-lightBlue text-xl">Civic Services Portal</p>
      </div>

      <div className="w-full lg:w-[35%] bg-white flex flex-col justify-center px-8 sm:px-12 lg:px-16 shadow-[-10px_0_30px_rgba(0,49,120,0.1)] z-20">
        <div className="mb-10">
          <McmLogo className="h-16 w-16 mb-4 lg:hidden" />
          <h3 className="text-3xl font-bold text-brand-dark mb-2">Choose a New Password</h3>
          <p className="text-ui-text">Reset links expire 30 minutes after they are requested.</p>
        </div>

        {done ? (
          <div className="bg-green-50 border border-ui-success/30 text-ui-success p-4 rounded-xl font-medium">
            Password updated.{' '}
            <Link to="/login" className="text-brand-blue font-bold underline">Log in now</Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {error && (
              <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm font-semibold px-4 py-3 rounded-xl">
                {error}
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-ui-text tracking-wide mb-2">NEW PASSWORD</label>
              <input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div>
              <label className="block text-xs font-bold text-ui-text tracking-wide mb-2">CONFIRM PASSWORD</label>
              <input type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={INPUT_CLASS} />
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-brand-blue text-white font-bold py-3.5 rounded-xl shadow-[0_4px_14px_rgba(0,49,120,0.39)] hover:bg-blue-800 disabled:opacity-60"
            >
              {isSubmitting ? 'Updating…' : 'Update Password'}
            </button>
          </form>
        )}
        <div className="mt-8 text-center">
          <Link to="/login" className="text-brand-blue font-bold hover:underline">← Back to Login</Link>
        </div>
      </div>
    </div>
  );
}
