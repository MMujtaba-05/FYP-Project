// Citizen severity voting (decides priority) and worker job requests with admin approval
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createUser, createWorker, fileReport } = require('./helpers');
const Ticket = require('../models/Ticket');

let t;
const tok = {};
const ids = {};
before(async () => {
  t = await startTestServer('voting');
  const users = await Promise.all([
    createUser({ name: 'Admin One', email: 'admin@test.pk', role: 'admin' }),
    createWorker('Ali Sewer', 'ali@test.pk', 'SEWERAGE'),
    createWorker('Bilal Sewer', 'bilal@test.pk', 'SEWERAGE'),
    createWorker('Dawood Away', 'dawood@test.pk', 'SEWERAGE', { status: 'Away' }),
    ...['c1', 'c2', 'c3', 'c4'].map((k, i) => createUser({ name: `Citizen ${i + 1}`, email: `${k}@test.pk`, role: 'citizen' })),
  ]);
  ['admin', 'ali', 'bilal', 'dawood', 'c1', 'c2', 'c3', 'c4'].forEach((k, i) => {
    ids[k] = users[i]._id;
  });
  for (const k of Object.keys(ids)) tok[k] = await t.login(`${k}@test.pk`);
});
after(() => t.stop());

const vote = (id, who, level) => t.api('POST', `/tickets/${id}/vote`, { token: tok[who], body: { level } });
const get = async (id, who = 'admin') => (await t.api('GET', `/tickets/${id}`, { token: tok[who] })).data.ticket;

// ---------------------------------------------------------------- severity voting
test("the reporter's severity choice is the first vote and sets the starting priority", async () => {
  const r = await fileReport(t.api, tok.c1, { severity: 'critical' });
  assert.equal(r.priority, 'CRITICAL');
  assert.equal(r.upvotes, 1);
  assert.equal(r.myVote, 'critical');
  const def = await fileReport(t.api, tok.c1);
  assert.equal(def.priority, 'MODERATE', 'no choice = moderate');
  const bad = await fileReport(t.api, tok.c1, { severity: 'apocalyptic' }).catch((e) => e);
  assert.ok(bad instanceof Error);
});

test('citizen votes decide the priority (average of all votes)', async () => {
  const r = await fileReport(t.api, tok.c1, { severity: 'minor' }); // 1
  await vote(r.id, 'c2', 'urgent'); // 3  → avg 2.0 MODERATE
  assert.equal((await get(r.id)).priority, 'MODERATE');
  await vote(r.id, 'c3', 'critical'); // 4 → avg 2.67 URGENT
  await vote(r.id, 'c4', 'critical'); // 4 → avg 3.0 URGENT
  const after = await get(r.id);
  assert.equal(after.priority, 'URGENT');
  assert.equal(after.upvotes, 4);
  assert.deepEqual(after.severityVotes, { minor: 1, moderate: 0, urgent: 1, critical: 2 });
});

test('each citizen has one vote and can change it', async () => {
  const r = await fileReport(t.api, tok.c1, { severity: 'moderate' });
  const first = await vote(r.id, 'c2', 'minor');
  assert.equal(first.data.changed, true);
  const same = await vote(r.id, 'c2', 'minor');
  assert.equal(same.data.changed, false);
  const changed = await vote(r.id, 'c2', 'critical');
  assert.equal(changed.data.ticket.upvotes, 2, 'changing a vote does not add a second one');
  assert.deepEqual(changed.data.ticket.severityVotes, { minor: 0, moderate: 1, urgent: 0, critical: 1 });
  // The reporter can revise their own judgement too
  const own = await vote(r.id, 'c1', 'urgent');
  assert.equal(own.status, 200);
  assert.equal((await get(r.id)).severityVotes.moderate, 0);
});

test('simultaneous votes are all counted exactly once', async () => {
  const r = await fileReport(t.api, tok.c1, { severity: 'minor' });
  await Promise.all(['c2', 'c3', 'c4'].map((c) => vote(r.id, c, 'critical')));
  const after = await get(r.id);
  assert.equal(after.upvotes, 4);
  assert.equal(after.severityVotes.critical, 3);
});

test('only citizens vote, only valid levels, never on resolved reports', async () => {
  const r = await fileReport(t.api, tok.c3); // c1 already has the maximum of 5 reports waiting for dispatch
  assert.equal((await vote(r.id, 'admin', 'urgent')).status, 403);
  assert.equal((await vote(r.id, 'ali', 'urgent')).status, 403);
  assert.equal((await vote(r.id, 'c2', 'extreme')).status, 400);
  await Ticket.updateOne({ ticketId: r.id }, { status: 'RESOLVED' });
  assert.equal((await vote(r.id, 'c2', 'urgent')).status, 400);
});

test('auto-assign dispatches the most critical reports first', async () => {
  await Ticket.updateMany({ status: { $ne: 'RESOLVED' } }, { status: 'RESOLVED' }); // clear earlier tests
  const minor = await fileReport(t.api, tok.c1, { severity: 'minor' });
  const critical = await fileReport(t.api, tok.c2, { severity: 'critical' });
  // Only one free slot in total, so order matters
  await t.api('PUT', `/workers/${ids.ali}`, { token: tok.admin, body: { maxTasks: 1 } });
  await t.api('PUT', `/workers/${ids.bilal}`, { token: tok.admin, body: { status: 'Away' } });
  const run = await t.api('POST', '/tickets/auto-assign', { token: tok.admin });
  assert.deepEqual(run.data.tickets.map((x) => x.id), [critical.id]);
  assert.equal((await get(minor.id)).status, 'REPORTED');
  await t.api('PUT', `/workers/${ids.ali}`, { token: tok.admin, body: { maxTasks: 4 } });
  await t.api('PUT', `/workers/${ids.bilal}`, { token: tok.admin, body: { status: 'Available' } });
});

// ---------------------------------------------------------------- worker job requests
test('a worker requests a job; it stays unassigned until an admin approves', async () => {
  const r = await fileReport(t.api, tok.c1);
  const direct = await t.api('PUT', `/tickets/${r.id}/assign`, { token: tok.ali, body: {} });
  assert.equal(direct.status, 403, 'workers can no longer assign themselves');

  const req = await t.api('POST', `/tickets/${r.id}/claim`, { token: tok.ali, body: { note: 'Nearby with rods' } });
  assert.equal(req.status, 201);
  assert.equal(req.data.ticket.status, 'REPORTED');
  assert.equal(req.data.ticket.myClaimPending, true);
  assert.deepEqual(req.data.ticket.claimRequests, [], "workers don't see other workers' requests");

  const asAdmin = await get(r.id);
  assert.equal(asAdmin.claimRequests.length, 1);
  assert.equal(asAdmin.claimRequests[0].note, 'Nearby with rods');
  const adminInbox = (await t.api('GET', '/notifications', { token: tok.admin })).data.notifications;
  assert.ok(adminInbox.some((n) => n.ticketId === r.id && n.type === 'claim_request'));

  const ok = await t.api('PUT', `/tickets/${r.id}/claim/${ids.ali}/approve`, { token: tok.admin });
  assert.equal(ok.data.ticket.status, 'ASSIGNED');
  assert.equal(ok.data.ticket.assignedWorker, 'Ali Sewer');
  assert.deepEqual(ok.data.ticket.claimRequests, []);
  const workerInbox = (await t.api('GET', '/notifications', { token: tok.ali })).data.notifications;
  assert.ok(workerInbox.some((n) => n.ticketId === r.id && n.title === 'Job request approved'));
});

test('admin picks one of several requesters; the others are told', async () => {
  const r = await fileReport(t.api, tok.c2);
  await t.api('POST', `/tickets/${r.id}/claim`, { token: tok.ali });
  await t.api('POST', `/tickets/${r.id}/claim`, { token: tok.bilal });
  const dup = await t.api('POST', `/tickets/${r.id}/claim`, { token: tok.bilal });
  assert.equal(dup.data.alreadyRequested, true);
  assert.equal((await get(r.id)).claimRequestCount, 2);

  await t.api('PUT', `/tickets/${r.id}/claim/${ids.bilal}/approve`, { token: tok.admin });
  const ali = (await t.api('GET', '/notifications', { token: tok.ali })).data.notifications;
  assert.ok(ali.some((n) => n.ticketId === r.id && n.title === 'Job assigned to another worker'));
  const late = await t.api('POST', `/tickets/${r.id}/claim`, { token: tok.ali });
  assert.equal(late.status, 400, 'assigned jobs cannot be requested');
});

test('admin can decline a request with a reason; the worker can also withdraw', async () => {
  const r = await fileReport(t.api, tok.c3);
  await t.api('POST', `/tickets/${r.id}/claim`, { token: tok.ali });
  const no = await t.api('PUT', `/tickets/${r.id}/claim/${ids.ali}/reject`, { token: tok.admin, body: { reason: 'Needs an electrician' } });
  assert.equal(no.status, 200);
  assert.equal(no.data.ticket.claimRequests.length, 0);
  const notes = (await t.api('GET', '/notifications', { token: tok.ali })).data.notifications;
  assert.ok(notes.some((n) => n.ticketId === r.id && n.type === 'claim_rejected' && /Needs an electrician/.test(n.message)));

  await t.api('POST', `/tickets/${r.id}/claim`, { token: tok.bilal });
  const w = await t.api('DELETE', `/tickets/${r.id}/claim`, { token: tok.bilal });
  assert.equal(w.data.ticket.myClaimPending, false);
  assert.equal((await t.api('PUT', `/tickets/${r.id}/claim/${ids.bilal}/approve`, { token: tok.admin })).status, 404);
});

test('requests respect availability and capacity, and auto-assign leaves requested jobs for the admin', async () => {
  const r = await fileReport(t.api, tok.c4);
  const away = await t.api('POST', `/tickets/${r.id}/claim`, { token: tok.dawood });
  assert.equal(away.status, 400);
  assert.match(away.data.message, /Away/);

  await t.api('POST', `/tickets/${r.id}/claim`, { token: tok.ali });
  const run = await t.api('POST', '/tickets/auto-assign', { token: tok.admin });
  assert.ok(!run.data.tickets.some((x) => x.id === r.id), 'requested job waits for the admin decision');

  // Ali fills up before the admin approves → approval is refused with a clear reason
  await t.api('PUT', `/workers/${ids.ali}`, { token: tok.admin, body: { maxTasks: 1 } });
  const ok = await t.api('PUT', `/tickets/${r.id}/claim/${ids.ali}/approve`, { token: tok.admin });
  assert.equal(ok.status, 400);
  assert.match(ok.data.message, /full capacity/);
  await t.api('PUT', `/workers/${ids.ali}`, { token: tok.admin, body: { maxTasks: 4 } });
});

test("citizens never see workers' job requests", async () => {
  const r = await fileReport(t.api, tok.c1);
  await t.api('POST', `/tickets/${r.id}/claim`, { token: tok.bilal });
  const asCitizen = await get(r.id, 'c1');
  assert.deepEqual(asCitizen.claimRequests, []);
});
