// Live-map data rules: exact pin coordinates, resolution time (pins leave 24 h after closing),
// and citizen votes moving a report between priority categories.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createUser, createWorker, fileReport } = require('./helpers');
const Ticket = require('../models/Ticket');

let t;
const tok = {};
let workerId;
before(async () => {
  t = await startTestServer('map');
  await createUser({ name: 'Admin One', email: 'admin@test.pk', role: 'admin' });
  workerId = (await createWorker('Ali Sewer', 'ali@test.pk', 'SEWERAGE'))._id;
  await createUser({ name: 'Citizen One', email: 'c1@test.pk', role: 'citizen' });
  await createUser({ name: 'Citizen Two', email: 'c2@test.pk', role: 'citizen' });
  for (const [k, e] of Object.entries({ admin: 'admin@test.pk', c1: 'c1@test.pk', c2: 'c2@test.pk' })) tok[k] = await t.login(e);
});
after(() => t.stop());

test('the pin is stored exactly where the citizen dropped it', async () => {
  // The report picker sends 5-decimal coordinates (≈1 m); they must come back unchanged
  const r = await fileReport(t.api, tok.c1, { lat: '33.14903', lng: '73.74856' });
  assert.equal(r.coordinates.lat, '33.14903');
  assert.equal(r.coordinates.lng, '73.74856');
  const again = (await t.api('GET', `/tickets/${r.id}`, { token: tok.c2 })).data.ticket;
  assert.deepEqual(again.coordinates, { lat: '33.14903', lng: '73.74856' }, 'every viewer gets the same point');
});

test('resolving a report records when it was closed (the live map hides it 24 h later)', async () => {
  const r = await fileReport(t.api, tok.c1);
  assert.equal(r.resolvedAt, null);
  await t.api('PUT', `/tickets/${r.id}/assign`, { token: tok.admin, body: { workerId } });
  await t.api('PUT', `/tickets/${r.id}/start`, { token: tok.admin, body: {} });
  await t.api('PUT', `/tickets/${r.id}/complete`, { token: tok.admin, body: { afterPhotoUrl: 'https://example.com/a.jpg' } });
  const before = Date.now();
  const done = (await t.api('PUT', `/tickets/${r.id}/resolve`, { token: tok.c1, body: { rating: 5 } })).data.ticket;
  assert.equal(done.status, 'RESOLVED');
  const closed = new Date(done.resolvedAt).getTime();
  assert.ok(closed >= before - 1000 && closed <= Date.now() + 1000, 'resolvedAt is the closing moment');
});

test('older resolved tickets without resolvedAt fall back to their closing audit entry', async () => {
  const r = await fileReport(t.api, tok.c1);
  const closedAt = new Date(Date.now() - 30 * 3600 * 1000);
  await Ticket.updateOne(
    { ticketId: r.id },
    { $set: { status: 'RESOLVED', resolvedAt: null }, $push: { updates: { $each: [{ time: closedAt, type: 'citizen', title: 'Citizen Confirmed Resolution', desc: 'ok' }], $position: 0 } } }
  );
  const got = (await t.api('GET', `/tickets/${r.id}`, { token: tok.admin })).data.ticket;
  assert.equal(new Date(got.resolvedAt).getTime(), closedAt.getTime());
});

test("citizens' votes move a report into a different priority category", async () => {
  const r = await fileReport(t.api, tok.c1, { severity: 'minor' });
  assert.equal(r.priority, 'MINOR');
  const v = await t.api('POST', `/tickets/${r.id}/vote`, { token: tok.c2, body: { level: 'critical' } });
  assert.equal(v.data.priority, 'URGENT', 'minor(1) + critical(4) averages 2.5, which rounds up to URGENT');
  const listed = (await t.api('GET', '/tickets', { token: tok.admin })).data.tickets.find((x) => x.id === r.id);
  assert.equal(listed.priority, 'URGENT', 'the new category is what every map receives');
});
