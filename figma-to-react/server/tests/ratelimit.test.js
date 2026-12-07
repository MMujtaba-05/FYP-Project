// Runs in its own process with rate limiting switched ON
process.env.DISABLE_RATE_LIMIT = 'false';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createUser, PASSWORD } = require('./helpers');

let t;
before(async () => {
  t = await startTestServer('ratelimit');
  await createUser({ name: 'Real User', email: 'real@test.pk', role: 'citizen' });
});
after(() => t.stop());

test('successful logins are never counted against the limit', async () => {
  for (let i = 0; i < 12; i += 1) {
    const r = await t.api('POST', '/auth/login', { body: { email: 'real@test.pk', password: PASSWORD } });
    assert.equal(r.status, 200, `login #${i + 1}`);
  }
});

test('the 11th failed login within 15 minutes is blocked with 429', async () => {
  for (let i = 0; i < 10; i += 1) {
    const r = await t.api('POST', '/auth/login', { body: { email: 'real@test.pk', password: 'wrong-guess' } });
    assert.equal(r.status, 401, `attempt #${i + 1}`);
  }
  const blocked = await t.api('POST', '/auth/login', { body: { email: 'real@test.pk', password: 'wrong-guess' } });
  assert.equal(blocked.status, 429);
  assert.match(blocked.data.message, /Too many failed sign-in attempts/);
  // Even the right password is refused until the window passes
  const meanwhile = await t.api('POST', '/auth/login', { body: { email: 'real@test.pk', password: PASSWORD } });
  assert.equal(meanwhile.status, 429);
});

test('password reset requests are limited to 5 per 15 minutes', async () => {
  for (let i = 0; i < 5; i += 1) {
    const r = await t.api('POST', '/auth/forgot-password', { body: { email: 'real@test.pk' } });
    assert.equal(r.status, 200);
  }
  const blocked = await t.api('POST', '/auth/forgot-password', { body: { email: 'real@test.pk' } });
  assert.equal(blocked.status, 429);
});
