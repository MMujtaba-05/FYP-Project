require('dotenv').config({ quiet: true });

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const connectDB = require('./config/db');
const { UPLOAD_DIR } = require('./middleware/uploadMiddleware');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');

if (!process.env.JWT_SECRET) {
  console.error('[Config Error]: JWT_SECRET is missing. Copy .env.example to .env and set it.');
  process.exit(1);
}

const app = express();
const isDev = process.env.NODE_ENV !== 'production';

// Behind a reverse proxy (Nginx, Render, Railway ...) set TRUST_PROXY=1 so rate limits see the real client IP
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

// Security headers. Photos are loaded by the React app from another origin (port 5173 → 5000),
// so uploads must stay embeddable cross-origin.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// CORS: the configured client URL, plus any localhost port during development
// (Vite moves to 5174+ when 5173 is busy).
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim());
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      if (isDev && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) return cb(null, true);
      return cb(Object.assign(new Error(`Origin ${origin} not allowed by CORS`), { statusCode: 403 }));
    },
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
// Express 5 leaves req.body undefined when a request has no body; handlers expect an object
app.use((req, res, next) => {
  if (req.body === undefined || req.body === null || typeof req.body !== 'object') req.body = {};
  next();
});
if (isDev && process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

// Uploaded complaint & repair photos
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));

app.get('/api/health', (req, res) => res.json({ success: true, status: 'ok', time: new Date().toISOString() }));

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/tickets', require('./routes/ticketRoutes'));
app.use('/api/workers', require('./routes/workerRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/stats', require('./routes/statsRoutes'));
app.use('/api/support', require('./routes/supportRoutes'));
app.use('/api/admins', require('./routes/adminRoutes'));

app.use('/api', notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

// Only connect and listen when started directly (npm start / npm run dev);
// the test suite requires the app and starts it on its own port and database.
if (require.main === module) {
  // Log anything that slipped past the route error handler instead of dying silently
  process.on('unhandledRejection', (reason) => console.error('[Unhandled Rejection]', reason));
  process.on('uncaughtException', (err) => {
    console.error('[Uncaught Exception]', err);
    process.exit(1); // state is unknown — let the process manager (pm2 / nodemon / Docker) restart it
  });

  connectDB().then(() => {
    // Express 5 passes bind errors (e.g. EADDRINUSE) to the listen callback
    const server = app.listen(PORT, (err) => {
      if (err) {
        console.error(
          err.code === 'EADDRINUSE'
            ? `[MCMS API] Port ${PORT} is already in use — stop the other server or change PORT in .env`
            : `[MCMS API] Failed to start: ${err.message}`
        );
        process.exit(1);
      }
      console.log(`[MCMS API] running on http://localhost:${PORT} (${process.env.NODE_ENV})`);
    });

    // Graceful shutdown: finish in-flight requests, then close the database connection
    const shutdown = (signal) => {
      console.log(`[MCMS API] ${signal} received — shutting down`);
      server.close(async () => {
        await require('mongoose').disconnect().catch(() => {});
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 10000).unref(); // don't hang forever on stuck connections
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  });
}

module.exports = app;
