const { rateLimit } = require('express-rate-limit');

// Per-IP limits on the endpoints attackers target: password guessing, sign-up spam and
// reset-email flooding. Responses keep the API's usual { success, message } shape.
// DISABLE_RATE_LIMIT=true turns them off (used by the automated test suite).
const limiter = ({ windowMinutes, max, message, onlyFailures = false }) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: onlyFailures,
    skip: () => process.env.DISABLE_RATE_LIMIT === 'true',
    handler: (req, res, next, options) => res.status(options.statusCode).json({ success: false, message }),
  });

// Only failed logins count, so a user who signs in normally is never locked out
const loginLimiter = limiter({
  windowMinutes: 15,
  max: 10,
  onlyFailures: true,
  message: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.',
});

const registerLimiter = limiter({
  windowMinutes: 60,
  max: 10,
  message: 'Too many accounts created from this network. Please try again in an hour.',
});

const passwordResetLimiter = limiter({
  windowMinutes: 15,
  max: 5,
  message: 'Too many password reset requests. Please wait 15 minutes and try again.',
});

// Public help-desk form (no login needed)
const supportLimiter = limiter({
  windowMinutes: 15,
  max: 10,
  message: 'Too many support requests. Please wait a few minutes and try again.',
});

module.exports = { loginLimiter, registerLimiter, passwordResetLimiter, supportLimiter };
