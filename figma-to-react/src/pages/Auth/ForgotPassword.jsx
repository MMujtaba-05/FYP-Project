import { useState } from 'react';
import { Link } from 'react-router-dom';
import { forgotPassword } from '../../api/authService';
import { getErrorMessage } from '../../api/axios';
import McmLogo from '../../components/common/McmLogo';

// Styling classes extracted to keep the layout clean
const INPUT_CLASS = 'w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-md px-4 py-3 text-ui-text outline-none';

// Password reset request — POST /api/auth/forgot-password.
// No email service is configured, so in development the server returns the reset link and it is shown here.
export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      setResult(await forgotPassword(email));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetPath = result?.resetUrl ? new URL(result.resetUrl).pathname : null;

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
          <h3 className="text-3xl font-bold text-brand-dark mb-2">Reset Password</h3>
          <p className="text-ui-text">Enter your email address and we&apos;ll send you a link to reset your password.</p>
        </div>

        {result && (
          <div className="bg-green-50 border border-ui-success/30 text-ui-success p-4 rounded-xl mb-6 font-medium space-y-2">
            <p>{result.message}</p>
            {resetPath && (
              <p className="text-xs text-brand-dark">
                Development mode (no email service):{' '}
                <Link to={resetPath} className="text-brand-blue font-bold underline">
                  open your reset link
                </Link>
              </p>
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm font-semibold px-4 py-3 rounded-xl mb-6">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block text-xs font-bold text-ui-text tracking-wide mb-2">EMAIL ADDRESS</label>
            <input
              type="email"
              required
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-brand-blue text-white font-bold py-3.5 rounded-xl shadow-[0_4px_14px_rgba(0,49,120,0.39)] hover:bg-blue-800 disabled:opacity-60"
          >
            {isSubmitting ? 'Sending…' : 'Send Reset Link'}
          </button>
        </form>
        <div className="mt-8 text-center">
          <Link to="/login" className="text-brand-blue font-bold hover:underline">← Back to Login</Link>
        </div>
      </div>
    </div>
  );
}
