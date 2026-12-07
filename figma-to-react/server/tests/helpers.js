// Shared setup for the API test suite (node:test, no extra dependencies).
// Each test file gets its own throwaway database on the local MongoDB, starts the Express app on
// a random port, and drops the database afterwards. Your real mcms_mirpur data is never touched.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
if (process.env.DISABLE_RATE_LIMIT === undefined) process.env.DISABLE_RATE_LIMIT = 'true';
// Never send real email from tests
delete process.env.SMTP_HOST;

const mongoose = require('mongoose');
const app = require('../server');
const User = require('../models/User');

const BASE_URI = process.env.MONGO_URI_TEST || 'mongodb://localhost:27017/mcms_mirpur_autotest';
const PASSWORD = 'password123';

const startTestServer = async (suiteName) => {
  const uri = BASE_URI.replace(/\/([^/?]+)(\?|$)/, (m, db, q) => `/${db}_${suiteName}${q}`);
  const dbName = new URL(uri).pathname.slice(1);
  if (!/test/i.test(dbName)) throw new Error(`Refusing to run tests against "${dbName}" (name must contain "test")`);

  await mongoose.connect(uri);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  // HTTP helper: api('POST', '/auth/login', { body, token })
  const api = async (method, path, { body, token, form } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(form ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: form || (body !== undefined ? JSON.stringify(body) : undefined),
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* non-JSON */
    }
    return { status: res.status, data, headers: res.headers };
  };

  const login = async (email, password = PASSWORD) => {
    const r = await api('POST', '/auth/login', { body: { email, password } });
    if (r.status !== 200) throw new Error(`login ${email} failed: ${r.status} ${r.data?.message}`);
    return r.data.token;
  };

  const stop = async () => {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  };

  return { api, login, stop, base };
};

// Creates approved users directly in the database
const createUser = (overrides) => User.create({ password: PASSWORD, ...overrides });

const createWorker = (name, email, specialty, extra = {}) =>
  createUser({
    name,
    email,
    role: 'worker',
    workerDetails: { specialty, approvalStatus: 'approved', maxTasks: 4, ...extra },
  });

// Each generated report gets its own spot on a ~440 m grid inside Mirpur, so the duplicate-nearby
// rule (same category within 50 m) never fires unless a test asks for it with explicit lat/lng
let reportSlot = 0;
const nextSpot = () => {
  const n = reportSlot++;
  return { lat: (33.115 + (n % 16) * 0.004).toFixed(5), lng: (73.705 + Math.floor(n / 16) * 0.004).toFixed(5) };
};

// Files a citizen report through the API (uses a photo URL so no upload is needed)
const fileReport = async (api, token, overrides = {}) => {
  const form = new FormData();
  const spot = nextSpot();
  const fields = {
    category: 'SEWERAGE',
    location: 'Test Street, Mirpur',
    description: 'Manhole overflowing onto the road',
    lat: spot.lat,
    lng: spot.lng,
    beforePhotoUrl: 'https://example.com/before.jpg',
    ...overrides,
  };
  Object.entries(fields).forEach(([k, v]) => form.append(k, v));
  const r = await api('POST', '/tickets', { token, form });
  if (r.status !== 201) throw new Error(`fileReport failed: ${r.status} ${r.data?.message}`);
  return r.data.ticket;
};

module.exports = { startTestServer, createUser, createWorker, fileReport, PASSWORD };
