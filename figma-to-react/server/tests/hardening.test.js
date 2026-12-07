// Loopholes, dead ends and edge cases closed in the production-readiness pass
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createUser, createWorker, fileReport, PASSWORD } = require('./helpers');
const User = require('../models/User');
const Ticket = require('../models/Ticket');

let t;
const tok = {};
const ids = {};
before(async () => {
  t = await startTestServer('hardening');
  const users = await Promise.all([
    createUser({ name: 'Admin One', email: 'admin@test.pk', role: 'admin' }),
    createWorker('Ali Sewer', 'ali@test.pk', 'SEWERAGE'),
    createWorker('Bilal Sewer', 'bilal@test.pk', 'SEWERAGE'),
    createUser({ name: 'Ayesha Khan', email: 'ayesha@test.pk', role: 'citizen' }),
    createUser({ name: 'Usman Tariq', email: 'usman@test.pk', role: 'citizen' }),
    createUser({ name: 'Spam Bot', email: 'spam@test.pk', role: 'citizen' }),
  ]);
  ['admin', 'ali', 'bilal', 'ayesha', 'usman', 'spam'].forEach((k, i) => {
    ids[k] = users[i]._id;
  });
  for (const k of Object.keys(ids)) tok[k] = await t.login(`${k}@test.pk`);
});
after(() => t.stop());

const get = async (id) => (await t.api('GET', `/tickets/${id}`, { token: tok.admin })).data.ticket;
const assigned = async (citizenToken, workerId) => {
  const r = await fileReport(t.api, citizenToken);
  await t.api('PUT', `/tickets/${r.id}/assign`, { token: tok.admin, body: { workerId } });
  return r;
};
const toVerification = async (citizenToken, workerId) => {
  const r = await assigned(citizenToken, workerId);
  await t.api('PUT', `/tickets/${r.id}/start`, { token: tok.admin, body: {} });
  await t.api('PUT', `/tickets/${r.id}/complete`, { token: tok.admin, body: { afterPhotoUrl: 'https://example.com/after.jpg' } });
  return r;
};

// ---------------------------------------------------------------- sessions
test('changing the password signs out other sessions but keeps this device signed in', async () => {
  const otherDevice = await t.login('usman@test.pk');
  await new Promise((r) => setTimeout(r, 1100)); // JWT iat has 1-second resolution
  const r = await t.api('PUT', '/auth/password', { token: tok.usman, body: { currentPassword: PASSWORD, newPassword: 'new-pass-123' } });
  assert.equal(r.status, 200);
  assert.ok(r.data.token, 'a fresh token for this device');
  const stale = await t.api('GET', '/auth/me', { token: otherDevice });
  assert.equal(stale.status, 401);
  assert.match(stale.data.message, /password was changed/);
  const fresh = await t.api('GET', '/auth/me', { token: r.data.token });
  assert.equal(fresh.status, 200);
  tok.usman = r.data.token;
});

test('a password reset ends every existing session', async () => {
  const session = await t.login('spam@test.pk');
  await new Promise((r) => setTimeout(r, 1100));
  const user = await User.findById(ids.spam);
  const raw = user.getResetPasswordToken();
  await user.save({ validateBeforeSave: false });
  await t.api('PUT', `/auth/reset-password/${raw}`, { body: { password: 'reset-pass-1' } });
  assert.equal((await t.api('GET', '/auth/me', { token: session })).status, 401);
  tok.spam = await t.login('spam@test.pk', 'reset-pass-1');
});

// ---------------------------------------------------------------- robustness
test('requests with no body get a clear 4xx, never a crash', async () => {
  const r = await fileReport(t.api, tok.ayesha);
  for (const [m, p] of [['PUT', `/workers/${ids.ali}`], ['PUT', `/tickets/${r.id}/assign`], ['PUT', '/auth/preferences'], ['POST', '/support'], ['PUT', `/tickets/${r.id}/gear`]]) {
    const res = await fetch(t.base + p, { method: m, headers: { Authorization: `Bearer ${tok.admin}` } });
    assert.ok(res.status < 500, `${m} ${p} returned ${res.status}`);
  }
});

test('oversized text is rejected with a readable message', async () => {
  const form = new FormData();
  Object.entries({ category: 'GARBAGE', location: 'X, Mirpur', description: 'a'.repeat(2001), lat: '33.15', lng: '73.75', beforePhotoUrl: 'https://example.com/a.jpg' }).forEach(([k, v]) =>
    form.append(k, v)
  );
  const r = await t.api('POST', '/tickets', { token: tok.ayesha, form });
  assert.equal(r.status, 400);
  assert.match(r.data.message, /Description is too long/);
});

test('a long address no longer breaks the auto-generated title', async () => {
  const r = await fileReport(t.api, tok.ayesha, { location: `${'Long Road '.repeat(28)}Mirpur` });
  assert.ok(r.title.length <= 200);
});

// ---------------------------------------------------------------- preferences
test('only real preferences are accepted and validated', async () => {
  const bad = await t.api('PUT', '/auth/preferences', { token: tok.ayesha, body: { security: { sessionTimeout: '9999' } } });
  assert.equal(bad.status, 400);
  const notBool = await t.api('PUT', '/auth/preferences', { token: tok.ayesha, body: { privacy: { emailUpdates: 'yes' } } });
  assert.equal(notBool.status, 400);
  const ok = await t.api('PUT', '/auth/preferences', {
    token: tok.ayesha,
    body: { privacy: { emailUpdates: false, smsAlerts: true }, security: { sessionTimeout: '60', twoFactorEnabled: true } },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.preferences.privacy.emailUpdates, false);
  assert.equal(ok.data.preferences.security.sessionTimeout, '60');
  assert.equal(ok.data.preferences.privacy.smsAlerts, undefined, 'removed fake setting is not stored');
  assert.equal(ok.data.preferences.security.twoFactorEnabled, undefined);
});

test('a worker turning live GPS off also erases their last shared position', async () => {
  await t.api('PUT', '/auth/location', { token: tok.bilal, body: { lat: 33.15, lng: 73.75, accuracy: 10 } });
  assert.equal((await User.findById(ids.bilal)).workerDetails.lastLocation.lat, 33.15);
  await t.api('PUT', '/auth/preferences', { token: tok.bilal, body: { privacy: { shareLocation: false } } });
  assert.equal((await User.findById(ids.bilal)).workerDetails.lastLocation.lat, null);
  const stored = await t.api('PUT', '/auth/location', { token: tok.bilal, body: { lat: 33.15, lng: 73.75 } });
  assert.equal(stored.data.stored, false);
  await t.api('PUT', '/auth/preferences', { token: tok.bilal, body: { privacy: { shareLocation: true } } });
});

// ---------------------------------------------------------------- community rules
// (severity voting rules live in voting.test.js, report limits and spam rules in antispam.test.js)

// ---------------------------------------------------------------- admin overrides (no stuck tickets)
test('admin can close a ticket the citizen never verifies — no fake rating, everyone told', async () => {
  const r = await toVerification(tok.ayesha, ids.ali);
  const close = await t.api('PUT', `/tickets/${r.id}/resolve`, { token: tok.admin, body: { feedbackText: 'Verified from photo' } });
  assert.equal(close.status, 200);
  assert.equal(close.data.ticket.status, 'RESOLVED');
  assert.equal(close.data.ticket.rating, 0, 'satisfaction stats only count real citizen ratings');
  assert.equal(close.data.ticket.updates[0].title, 'Closed by Administration');
  const citizenNotes = (await t.api('GET', '/notifications', { token: tok.ayesha })).data.notifications;
  assert.ok(citizenNotes.some((n) => n.ticketId === r.id && n.title === 'Report closed by the municipality'));
});

test("tickets of a deleted citizen's account can still be closed by an admin", async () => {
  const ghost = await createUser({ name: 'Leaving Soon', email: 'leaving@test.pk', role: 'citizen' });
  const ghostTok = await t.login('leaving@test.pk');
  const r = await toVerification(ghostTok, ids.ali);
  await t.api('DELETE', '/auth/me', { token: ghostTok, body: { password: PASSWORD } });
  assert.equal(await User.exists({ _id: ghost._id }), null);
  const close = await t.api('PUT', `/tickets/${r.id}/resolve`, { token: tok.admin, body: {} });
  assert.equal(close.data.ticket.status, 'RESOLVED');
});

test('admin can send weak proof back for rework', async () => {
  const r = await toVerification(tok.ayesha, ids.ali);
  const back = await t.api('PUT', `/tickets/${r.id}/reopen`, { token: tok.admin, body: { reason: 'Administration: photo shows the wrong street' } });
  assert.equal(back.data.ticket.status, 'IN PROGRESS');
  assert.equal(back.data.ticket.afterPhoto, null);
});

test('admin deleting an active job tells the worker and the citizen', async () => {
  const r = await assigned(tok.usman, ids.ali);
  await t.api('DELETE', `/tickets/${r.id}`, { token: tok.admin });
  const w = (await t.api('GET', '/notifications', { token: tok.ali })).data.notifications;
  const c = (await t.api('GET', '/notifications', { token: tok.usman })).data.notifications;
  assert.ok(w.some((n) => n.ticketId === r.id && n.title === 'Task cancelled'));
  assert.ok(c.some((n) => n.ticketId === r.id && n.title === 'Report removed'));
});

// ---------------------------------------------------------------- workforce management
test('worker edits are validated and Away workers cannot be dispatched', async () => {
  for (const body of [{ status: 'On Task' }, { shift: '8am-4pm' }, { dept: 'Aviation' }, { specialty: 'DRAGONS' }]) {
    assert.equal((await t.api('PUT', `/workers/${ids.bilal}`, { token: tok.admin, body })).status, 400, JSON.stringify(body));
  }
  const away = await t.api('PUT', `/workers/${ids.bilal}`, { token: tok.admin, body: { status: 'Away', shift: '12:00 - 20:00', maxTasks: 6 } });
  assert.equal(away.data.worker.status, 'Away');
  assert.equal(away.data.worker.shift, '12:00 - 20:00');
  const r = await fileReport(t.api, tok.ayesha);
  const blocked = await t.api('PUT', `/tickets/${r.id}/assign`, { token: tok.admin, body: { workerId: ids.bilal } });
  assert.equal(blocked.status, 400);
  assert.match(blocked.data.message, /Away/);
  await t.api('PUT', `/workers/${ids.bilal}`, { token: tok.admin, body: { status: 'Available' } });
  assert.equal((await t.api('PUT', `/tickets/${r.id}/assign`, { token: tok.admin, body: { workerId: ids.bilal } })).status, 200);
});

test('a removed worker is told their account is inactive', async () => {
  const leaver = await createWorker('Temp Worker', 'temp@test.pk', 'GARBAGE');
  await t.api('PUT', `/workers/approvals/${leaver._id}/reject`, { token: tok.admin });
  const login = await t.api('POST', '/auth/login', { body: { email: 'temp@test.pk', password: PASSWORD } });
  assert.equal(login.status, 403);
  assert.match(login.data.message, /not active/);
});

test('admins can add other admins; nobody else can', async () => {
  const denied = await t.api('POST', '/admins', { token: tok.ali, body: { name: 'X', email: 'x@test.pk' } });
  assert.equal(denied.status, 403);
  const created = await t.api('POST', '/admins', { token: tok.admin, body: { name: 'Admin Two', email: 'admin2@test.pk' } });
  assert.equal(created.status, 201);
  assert.ok(created.data.temporaryPassword.length >= 8);
  await t.login('admin2@test.pk', created.data.temporaryPassword);
  const dup = await t.api('POST', '/admins', { token: tok.admin, body: { name: 'Again', email: 'admin2@test.pk' } });
  assert.equal(dup.status, 400);
  const list = await t.api('GET', '/admins', { token: tok.admin });
  assert.equal(list.data.admins.length, 2);
});

// ---------------------------------------------------------------- support desk
test('support replies notify the requester once per change, and guest replies never crash', async () => {
  const mine = await t.api('POST', '/support', { token: tok.ayesha, body: { subject: 'Streetlight', message: 'When will it be fixed?' } });
  const id = mine.data.request.id;
  await t.api('PUT', `/support/${id}`, { token: tok.admin, body: { reply: 'Crew scheduled for Monday' } });
  await t.api('PUT', `/support/${id}`, { token: tok.admin, body: { reply: 'Crew scheduled for Monday' } }); // unchanged
  const replies = (await t.api('GET', '/notifications', { token: tok.ayesha })).data.notifications.filter((n) => n.type === 'support_reply');
  assert.equal(replies.length, 1);

  const guest = await t.api('POST', '/support', { body: { name: 'Visitor', email: 'visitor@example.com', subject: 'Hello', message: 'A question' } });
  const g = await t.api('PUT', `/support/${guest.data.request.id}`, { token: tok.admin, body: { reply: 'Answer', status: 'resolved' } });
  assert.equal(g.status, 200);
  assert.equal(g.data.emailedGuest, false, 'SMTP is off in tests, so the admin is told to contact the guest directly');
  const badStatus = await t.api('PUT', `/support/${guest.data.request.id}`, { token: tok.admin, body: { status: 'deleted' } });
  assert.equal(badStatus.status, 400);
});
