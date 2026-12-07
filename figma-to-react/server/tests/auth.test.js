const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createUser, PASSWORD } = require('./helpers');
const User = require('../models/User');

let t;
before(async () => {
  t = await startTestServer('auth');
  await createUser({ name: 'Admin One', email: 'admin@test.pk', role: 'admin' });
});
after(() => t.stop());

test('citizen can register and is signed in immediately', async () => {
  const r = await t.api('POST', '/auth/register', {
    body: { name: 'Sara Citizen', email: 'Sara@Test.pk', password: 'goodpass1', role: 'citizen' },
  });
  assert.equal(r.status, 201);
  assert.ok(r.data.token);
  assert.equal(r.data.user.email, 'sara@test.pk');
});

test('passwords shorter than 8 characters are rejected', async () => {
  const r = await t.api('POST', '/auth/register', {
    body: { name: 'Short', email: 'short@test.pk', password: 'abc1234', role: 'citizen' },
  });
  assert.equal(r.status, 400);
  assert.match(r.data.message, /8 characters/);
});

test('self-registration cannot create an admin', async () => {
  const r = await t.api('POST', '/auth/register', {
    body: { name: 'Sneaky', email: 'sneaky@test.pk', password: 'goodpass1', role: 'admin' },
  });
  assert.equal(r.status, 400);
});

test('worker applicants must wait for approval before signing in', async () => {
  const reg = await t.api('POST', '/auth/register', {
    body: { name: 'New Worker', email: 'worker.new@test.pk', password: 'goodpass1', role: 'worker', specialty: 'GARBAGE' },
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.pending, true);
  const login = await t.api('POST', '/auth/login', { body: { email: 'worker.new@test.pk', password: 'goodpass1' } });
  assert.equal(login.status, 403);
});

test('wrong password gives 401; malformed password gives 400 (not a crash)', async () => {
  const wrong = await t.api('POST', '/auth/login', { body: { email: 'admin@test.pk', password: 'nope-nope' } });
  assert.equal(wrong.status, 401);
  const injected = await t.api('POST', '/auth/login', { body: { email: 'admin@test.pk', password: { $gt: '' } } });
  assert.equal(injected.status, 400);
});

test('forgot-password answers the same for known and unknown emails', async () => {
  const known = await t.api('POST', '/auth/forgot-password', { body: { email: 'admin@test.pk' } });
  const unknown = await t.api('POST', '/auth/forgot-password', { body: { email: 'nobody@test.pk' } });
  assert.equal(known.status, 200);
  assert.equal(known.data.message, unknown.data.message);
  assert.equal(known.data.resetUrl, undefined, 'reset link must not leak outside development');
});

test('a reset token sets a new password exactly once', async () => {
  const user = await User.findOne({ email: 'admin@test.pk' });
  const raw = user.getResetPasswordToken();
  await user.save({ validateBeforeSave: false });

  const short = await t.api('PUT', `/auth/reset-password/${raw}`, { body: { password: 'short' } });
  assert.equal(short.status, 400);
  const ok = await t.api('PUT', `/auth/reset-password/${raw}`, { body: { password: 'brand-new-pass' } });
  assert.equal(ok.status, 200);
  const reused = await t.api('PUT', `/auth/reset-password/${raw}`, { body: { password: 'another-pass' } });
  assert.equal(reused.status, 400);

  await t.login('admin@test.pk', 'brand-new-pass');
  const old = await t.api('POST', '/auth/login', { body: { email: 'admin@test.pk', password: PASSWORD } });
  assert.equal(old.status, 401);
});

test('security headers are set and photos stay embeddable cross-origin', async () => {
  const r = await t.api('GET', '/health');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('cross-origin-resource-policy'), 'cross-origin');
});

test('unknown browser origins are refused with 403', async () => {
  const res = await fetch(`${t.base}/health`, { headers: { Origin: 'http://evil.example' } });
  assert.equal(res.status, 403);
});
