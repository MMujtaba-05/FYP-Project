const jwt = require('jsonwebtoken');
const User = require('../models/User');
const ErrorResponse = require('../utils/ErrorResponse');

// Verifies the Bearer token and attaches the user document to req.user.
const protect = async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    throw new ErrorResponse('Not authorized — please log in', 401);
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw new ErrorResponse('Session expired or invalid — please log in again', 401);
  }

  const user = await User.findById(decoded.id);
  if (!user) {
    throw new ErrorResponse('Account no longer exists', 401);
  }
  if (user.tokenIssuedBeforePasswordChange(decoded.iat)) {
    throw new ErrorResponse('Your password was changed — please log in again', 401);
  }
  if (user.role === 'worker' && user.workerDetails?.approvalStatus !== 'approved') {
    throw new ErrorResponse('Worker account is not approved', 403);
  }

  req.user = user;
  next();
};

// Restricts a route to the given roles, e.g. authorize('admin', 'worker').
const authorize = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    throw new ErrorResponse(`Role '${req.user?.role || 'guest'}' is not allowed to perform this action`, 403);
  }
  next();
};

module.exports = { protect, authorize };
