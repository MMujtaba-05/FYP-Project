const fs = require('fs');
const multer = require('multer');

// 404 for unknown API routes
const notFound = (req, res) => {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
};

// Converts any thrown error into a consistent JSON response.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Server error';

  if (err instanceof multer.MulterError) {
    statusCode = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'Image is too large (max 5MB)' : err.message;
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors).map((e) => e.message).join(', ');
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid value for ${err.path}`;
  } else if (err.code === 11000) {
    statusCode = 400;
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    message = `An account or record with this ${field} already exists`;
  } else if (err.name === 'VersionError') {
    // Two requests modified the same record at once (e.g. worker and admin acting together)
    statusCode = 409;
    message = 'This record was just changed by someone else. Please refresh and try again.';
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON body';
  }

  if (statusCode >= 500) console.error('[Server Error]', err);

  // A failed request must not leave its uploaded photo behind on disk
  if (req.file?.path) fs.promises.unlink(req.file.path).catch(() => {});

  res.status(statusCode).json({
    success: false,
    message,
    ...(err.details && typeof err.details === 'object' ? err.details : {}),
    ...(process.env.NODE_ENV === 'development' && statusCode >= 500 ? { stack: err.stack } : {}),
  });
};

module.exports = { notFound, errorHandler };
