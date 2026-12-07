const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createUser, createWorker, fileReport } = require('./helpers');
const Ticket = require('../models/Ticket');

let t;
let tok = {};
let ids = {};
before(async () => {
  t = await startTestServer('tickets');
  const [admin, sewer1, sewer2, citizenA, citizenB] = await Promise.all([
    createUser({ name: 'Admin One', email: 'admin@test.pk', role: 'admin' }),
    createWorker('Ali Sewer', 'ali@test.pk', 'SEWERAGE'),
    createWorker('Bilal Sewer', 'bilal@test.pk', 'SEWERAGE'),
    createUser({ name: 'Ayesha Khan', email: 'ayesha@test.pk', role: 'citizen' }),
    createUser({ name: 'Usman Tariq', email: 'usman@test.pk', role: 'citizen' }),
  ]);
  ids = { admin: admin._id, sewer1: sewer1._id, sewer2: sewer2._id, citizenA: citizenA._id, citizenB: citizenB._id };
  for (const [k, email] of Object.entries({ admin: 'admin@test.pk', sewer1: 'ali@test.pk', sewer2: 'bilal@test.pk', citizenA: 'ayesha@test.pk', citizenB: 'usman@test.pk' })) {
    tok[k] = await t.login(email);
  }
});
after(() => t.stop());

const get = async (id, token = tok.admin) => (await t.api('GET', `/tickets/${id}`, { token })).data.ticket;
const essentialsOf = (ticket) => ticket.gearChecklist.filter((g) => g.essential);

test('reports outside Mirpur city are refused', async () => {
  const form = new FormData();
  Object.entries({ category: 'GARBAGE', location: 'Islamabad', description: 'x', lat: '33.6844', lng: '73.0479', beforePhotoUrl: 'https://example.com/a.jpg' }).forEach(([k, v]) =>
    form.append(k, v)
  );
  const r = await t.api('POST', '/tickets', { token: tok.citizenA, form });
  assert.equal(r.status, 400);
  assert.match(r.data.message, /outside Mirpur/);
});

test('full workflow: report → assign → safety gear → start → GPS proof → citizen resolves', async () => {
  const report = await fileReport(t.api, tok.citizenA, { lat: '33.1500', lng: '73.7500' });
  assert.equal(report.status, 'REPORTED');

  const assigned = await t.api('PUT', `/tickets/${report.id}/assign`, { token: tok.admin, body: { workerId: ids.sewer1 } });
  assert.equal(assigned.data.ticket.status, 'ASSIGNED');

  // Work cannot start until the essential safety gear is confirmed
  const blocked = await t.api('PUT', `/tickets/${report.id}/start`, { token: tok.sewer1, body: {} });
  assert.equal(blocked.status, 400);
  assert.match(blocked.data.message, /safety gear/);

  for (const g of essentialsOf(assigned.data.ticket)) {
    await t.api('PUT', `/tickets/${report.id}/gear`, { token: tok.sewer1, body: { items: [{ key: g.key, checked: true }] } });
  }
  const started = await t.api('PUT', `/tickets/${report.id}/start`, { token: tok.sewer1, body: { lat: 33.15, lng: 73.75, accuracy: 8 } });
  assert.equal(started.data.ticket.status, 'IN PROGRESS');

  const done = await t.api('PUT', `/tickets/${report.id}/complete`, {
    token: tok.sewer1,
    body: { afterPhotoUrl: 'https://example.com/after.jpg', lat: 33.1501, lng: 73.7501, accuracy: 8, photoTakenAt: Date.now() },
  });
  assert.equal(done.data.ticket.status, 'AWAITING VERIFICATION');
  assert.equal(done.data.ticket.completionProof.gpsStatus, 'verified');
  assert.equal(done.data.ticket.completionProof.timeStatus, 'synchronized');

  // Only the citizen who filed it can verify
  const stranger = await t.api('PUT', `/tickets/${report.id}/resolve`, { token: tok.citizenB, body: { rating: 5 } });
  assert.equal(stranger.status, 403);
  const resolved = await t.api('PUT', `/tickets/${report.id}/resolve`, { token: tok.citizenA, body: { rating: 5, feedbackText: 'Shukriya' } });
  assert.equal(resolved.data.ticket.status, 'RESOLVED');
});

test('quick concurrent gear taps all persist (no lost updates, no 500s)', async () => {
  const report = await fileReport(t.api, tok.citizenA);
  const a = await t.api('PUT', `/tickets/${report.id}/assign`, { token: tok.admin, body: { workerId: ids.sewer2 } });
  const gear = a.data.ticket.gearChecklist;
  const results = await Promise.all(
    gear.map((g) => t.api('PUT', `/tickets/${report.id}/gear`, { token: tok.sewer2, body: { items: [{ key: g.key, checked: true }] } }))
  );
  assert.deepEqual([...new Set(results.map((r) => r.status))], [200]);
  assert.ok((await get(report.id)).gearChecklist.every((g) => g.checked));
});

test('auto-assign dispatches new reports but leaves escalated jobs with their worker', async () => {
  const escalatedReport = await fileReport(t.api, tok.citizenA);
  await t.api('PUT', `/tickets/${escalatedReport.id}/assign`, { token: tok.admin, body: { workerId: ids.sewer1 } });
  await t.api('PUT', `/tickets/${escalatedReport.id}/start`, { token: tok.admin, body: {} });
  const esc = await t.api('POST', `/tickets/${escalatedReport.id}/escalate`, {
    token: tok.sewer1,
    body: { type: 'assistance', category: 'machinery', resource: 'Jetting tanker', quantity: 1, reason: 'Drain silted far beyond what rods can clear' },
  });
  assert.equal(esc.data.ticket.status, 'HELP PENDING');

  const fresh = await fileReport(t.api, tok.citizenB);
  const run = await t.api('POST', '/tickets/auto-assign', { token: tok.admin });
  const assignedIds = run.data.tickets.map((x) => x.id);
  assert.ok(assignedIds.includes(fresh.id), 'new report should be dispatched');
  assert.ok(!assignedIds.includes(escalatedReport.id), 'escalated job must not be touched');
  assert.equal((await get(escalatedReport.id)).status, 'HELP PENDING');
});

test('reassigning to another worker resets the gear and tells the previous worker', async () => {
  const report = await fileReport(t.api, tok.citizenB);
  const a = await t.api('PUT', `/tickets/${report.id}/assign`, { token: tok.admin, body: { workerId: ids.sewer1 } });
  await t.api('PUT', `/tickets/${report.id}/gear`, { token: tok.sewer1, body: { items: a.data.ticket.gearChecklist.map((g) => ({ key: g.key, checked: true })) } });
  const re = await t.api('PUT', `/tickets/${report.id}/assign`, { token: tok.admin, body: { workerId: ids.sewer2 } });
  assert.equal(re.data.ticket.assignedWorker, 'Bilal Sewer');
  assert.ok(re.data.ticket.gearChecklist.every((g) => !g.checked));
  const notes = (await t.api('GET', '/notifications', { token: tok.sewer1 })).data.notifications;
  assert.ok(notes.some((n) => n.ticketId === report.id && n.title === 'Task reassigned'));
});

test('citizens can withdraw a report only before it is picked up', async () => {
  const fresh = await fileReport(t.api, tok.citizenA);
  const someoneElse = await t.api('DELETE', `/tickets/${fresh.id}`, { token: tok.citizenB });
  assert.equal(someoneElse.status, 403);
  const withdraw = await t.api('DELETE', `/tickets/${fresh.id}`, { token: tok.citizenA });
  assert.equal(withdraw.status, 200);

  const busy = await fileReport(t.api, tok.citizenA);
  await t.api('PUT', `/tickets/${busy.id}/assign`, { token: tok.admin, body: { workerId: ids.sewer2 } });
  const refused = await t.api('DELETE', `/tickets/${busy.id}`, { token: tok.citizenA });
  assert.equal(refused.status, 400);
  const adminDelete = await t.api('DELETE', `/tickets/${busy.id}`, { token: tok.admin });
  assert.equal(adminDelete.status, 200);
});

test("citizens don't receive other residents' identity or field data", async () => {
  const report = await fileReport(t.api, tok.citizenA);
  await t.api('PUT', `/tickets/${report.id}/assign`, { token: tok.admin, body: { workerId: ids.sewer1 } });
  await t.api('PUT', `/tickets/${report.id}/start`, { token: tok.admin, body: { lat: 33.15, lng: 73.75 } });

  const asOwner = await get(report.id, tok.citizenA);
  assert.equal(asOwner.citizenName, 'Ayesha Khan');
  assert.ok(asOwner.startCheckIn);

  const asOther = await get(report.id, tok.citizenB);
  assert.equal(asOther.citizenName, 'Resident');
  assert.equal(asOther.citizenId, null);
  assert.equal(asOther.startCheckIn, null);
  assert.deepEqual(asOther.escalations, []);
  assert.equal(asOther.location, report.location, 'public details stay visible for the map');

  const asWorker = await get(report.id, tok.sewer1);
  assert.equal(asWorker.citizenName, 'Ayesha Khan');

  const list = (await t.api('GET', '/tickets', { token: tok.citizenB })).data.tickets;
  assert.ok(list.filter((x) => x.citizenId !== String(ids.citizenB)).every((x) => x.citizenName === 'Resident'));
});

test('incremental sync (?since=) returns only changes plus live IDs for deletions', async () => {
  const full = (await t.api('GET', '/tickets', { token: tok.admin })).data;
  assert.ok(full.serverTime);
  await new Promise((r) => setTimeout(r, 30));
  // Backdate everything so the 5 s overlap window doesn't pick up older tickets
  await Ticket.updateMany({}, { $set: { updatedAt: new Date(Date.now() - 60000) } }, { timestamps: false });

  const changed = await fileReport(t.api, tok.citizenA);
  const doomed = full.tickets.find((x) => x.status === 'REPORTED') || (await fileReport(t.api, tok.citizenB));
  await t.api('DELETE', `/tickets/${doomed.id}`, { token: tok.admin });

  const delta = (await t.api('GET', `/tickets?since=${encodeURIComponent(full.serverTime)}`, { token: tok.admin })).data;
  assert.equal(delta.delta, true);
  assert.deepEqual(delta.tickets.map((x) => x.id), [changed.id]);
  assert.ok(delta.ids.includes(changed.id));
  assert.ok(!delta.ids.includes(doomed.id), 'deleted ticket must be missing from ids');
  assert.equal(delta.ids.length, await Ticket.countDocuments());
});

test('admin capacity settings are validated', async () => {
  const bad = await t.api('PUT', `/workers/${ids.sewer1}`, { token: tok.admin, body: { maxTasks: -5 } });
  assert.equal(bad.status, 400);
  const ok = await t.api('PUT', `/workers/${ids.sewer1}`, { token: tok.admin, body: { maxTasks: 6 } });
  assert.equal(ok.data.worker.maxTasks, 6);
});

test('removing a worker from the roster returns their open jobs to the queue', async () => {
  const report = await fileReport(t.api, tok.citizenB);
  await t.api('PUT', `/tickets/${report.id}/assign`, { token: tok.admin, body: { workerId: ids.sewer2 } });
  const rej = await t.api('PUT', `/workers/approvals/${ids.sewer2}/reject`, { token: tok.admin });
  assert.ok(rej.data.returnedTasks >= 1);
  const after = await get(report.id);
  assert.equal(after.status, 'REPORTED');
  assert.equal(after.assignedWorkerId, null);
  await t.api('PUT', `/workers/approvals/${ids.sewer2}/approve`, { token: tok.admin });
});
