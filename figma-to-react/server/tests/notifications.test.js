const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createUser, fileReport } = require('./helpers');
const Notification = require('../models/Notification');

let t;
let admin1;
let admin2;
let citizen;
before(async () => {
  t = await startTestServer('notifications');
  await Promise.all([
    createUser({ name: 'Admin One', email: 'admin1@test.pk', role: 'admin' }),
    createUser({ name: 'Admin Two', email: 'admin2@test.pk', role: 'admin' }),
    createUser({ name: 'Ayesha Khan', email: 'ayesha@test.pk', role: 'citizen' }),
  ]);
  [admin1, admin2, citizen] = await Promise.all(['admin1@test.pk', 'admin2@test.pk', 'ayesha@test.pk'].map((e) => t.login(e)));
});
after(() => t.stop());

const inbox = async (token) => (await t.api('GET', '/notifications', { token })).data;

test('each admin has their own read state for shared alerts', async () => {
  const report = await fileReport(t.api, citizen); // raises a role-wide "new report" alert
  const one = await inbox(admin1);
  const alert = one.notifications.find((n) => n.ticketId === report.id);
  assert.ok(alert && !alert.read);
  assert.equal(one.unreadCount, 1);

  await t.api('PUT', `/notifications/${alert.id}/read`, { token: admin1 });
  assert.equal((await inbox(admin1)).unreadCount, 0);

  const two = await inbox(admin2);
  assert.equal(two.unreadCount, 1, "admin 1 reading it must not clear admin 2's alert");
  assert.equal(two.notifications.find((n) => n.id === alert.id).read, false);
});

test('mark-all-read and mark-by-ticket only affect the caller', async () => {
  const report = await fileReport(t.api, citizen);
  await t.api('PUT', `/notifications/ticket/${report.id}/read`, { token: admin2 });
  assert.ok((await inbox(admin2)).notifications.filter((n) => n.ticketId === report.id).every((n) => n.read));
  assert.ok((await inbox(admin1)).notifications.some((n) => n.ticketId === report.id && !n.read));

  await t.api('PUT', '/notifications/read-all', { token: admin1 });
  assert.equal((await inbox(admin1)).unreadCount, 0);
  assert.equal((await inbox(admin2)).unreadCount, 1);
});

test('legacy role-wide notifications already marked read stay read for everyone', async () => {
  await Notification.create({ targetRole: 'admin', ticketId: 'LEGACY-1', title: 'Old', message: 'Old alert', read: true });
  for (const token of [admin1, admin2]) {
    assert.equal((await inbox(token)).notifications.find((n) => n.ticketId === 'LEGACY-1').read, true);
  }
});

test("users can't read or mark other roles' notifications", async () => {
  const adminAlert = (await inbox(admin1)).notifications[0];
  const r = await t.api('PUT', `/notifications/${adminAlert.id}/read`, { token: citizen });
  assert.equal(r.status, 404);
});
