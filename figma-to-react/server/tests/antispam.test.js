// Spam and fake-report protection (utils/reportGuard.js): report limits, duplicate photos,
// duplicate reports nearby, and fake / spam strikes leading to a reporting suspension.
const crypto = require('crypto');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createUser, fileReport } = require('./helpers');
const User = require('../models/User');

let t;
const tok = {};
const ids = {};
before(async () => {
  t = await startTestServer('antispam');
  const people = ['admin', 'flood', 'refile', 'daily', 'photo', 'near1', 'near2', 'faker'];
  const users = await Promise.all(
    people.map((k) => createUser({ name: `User ${k}`, email: `${k}@test.pk`, role: k === 'admin' ? 'admin' : 'citizen' }))
  );
  people.forEach((k, i) => {
    ids[k] = users[i]._id;
  });
  for (const k of people) tok[k] = await t.login(`${k}@test.pk`);
});
after(() => t.stop());

// Raw POST /tickets (fileReport throws on non-201; these tests inspect refusals)
const submit = (token, fields, file) => {
  const form = new FormData();
  Object.entries({ category: 'GARBAGE', location: 'Spam Lane, Mirpur', description: 'Garbage heap', ...fields }).forEach(([k, v]) => form.append(k, v));
  if (file) form.append('beforePhoto', new Blob([file], { type: 'image/png' }), 'evidence.png');
  else if (!fields.beforePhotoUrl) form.append('beforePhotoUrl', 'https://example.com/p.jpg');
  return t.api('POST', '/tickets', { token, form });
};

// ---------------------------------------------------------------- volume limits
test('a citizen can have at most 5 reports waiting for dispatch', async () => {
  for (let i = 0; i < 5; i += 1) await fileReport(t.api, tok.flood);
  const sixth = await submit(tok.flood, { lat: '33.1300', lng: '73.7800' });
  assert.equal(sixth.status, 429);
  assert.match(sixth.data.message, /5 reports waiting/);
});

test('withdrawing reports does not reset the 10-per-hour limit', async () => {
  const first = [];
  for (let i = 0; i < 5; i += 1) first.push(await fileReport(t.api, tok.refile));
  for (const r of first) assert.equal((await t.api('DELETE', `/tickets/${r.id}`, { token: tok.refile })).status, 200);
  for (let i = 0; i < 5; i += 1) await fileReport(t.api, tok.refile);
  const eleventh = await submit(tok.refile, { lat: '33.1300', lng: '73.7800' });
  assert.equal(eleventh.status, 429);
  assert.match(eleventh.data.message, /10 reports in the last hour/);
});

test('a citizen can file at most 20 reports per day', async () => {
  const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000);
  await User.updateOne({ _id: ids.daily }, { $set: { 'reporting.submissions': Array(20).fill(twoHoursAgo) } });
  const r = await submit(tok.daily, { lat: '33.1300', lng: '73.7800' });
  assert.equal(r.status, 429);
  assert.match(r.data.message, /20 reports per day/);
});

// ---------------------------------------------------------------- duplicate photos
test('the same photo cannot be attached to two reports', async () => {
  const image = crypto.randomBytes(2048);
  const first = await submit(tok.photo, { lat: '33.1200', lng: '73.7100' }, image);
  assert.equal(first.status, 201);
  const reused = await submit(tok.photo, { category: 'ROAD REPAIR', lat: '33.1700', lng: '73.7900' }, image);
  assert.equal(reused.status, 409);
  assert.equal(reused.data.duplicatePhotoOf, first.data.ticket.id);
  const fresh = await submit(tok.photo, { category: 'ROAD REPAIR', lat: '33.1700', lng: '73.7900' }, crypto.randomBytes(2048));
  assert.equal(fresh.status, 201, 'a new photo is fine');
  // Clean up the uploaded files
  for (const id of [first.data.ticket.id, fresh.data.ticket.id]) await t.api('DELETE', `/tickets/${id}`, { token: tok.admin });
});

// ---------------------------------------------------------------- duplicate reports nearby
test("refiling your own open report at the same spot is refused, even when 'confirmed'", async () => {
  const spot = { lat: '33.1600', lng: '73.7200' };
  await fileReport(t.api, tok.near1, { category: 'GARBAGE', ...spot });
  const again = await submit(tok.near1, { ...spot, lat: '33.16020', confirmDifferent: 'true' }); // ~22 m away
  assert.equal(again.status, 409);
  assert.equal(again.data.duplicateOf.mine, true);
  assert.equal(again.data.canOverride, false);
});

test("someone else's report nearby is offered for a vote; confirming a different problem files it", async () => {
  const spot = { lat: '33.1650', lng: '73.7250' };
  const existing = await fileReport(t.api, tok.near1, { category: 'GARBAGE', ...spot });
  const dup = await submit(tok.near2, { lat: '33.16520', lng: '73.72510' });
  assert.equal(dup.status, 409);
  assert.equal(dup.data.duplicateOf.id, existing.id);
  assert.equal(dup.data.canOverride, true);
  assert.ok(dup.data.duplicateOf.distanceM <= 50);

  const otherCategory = await submit(tok.near2, { category: 'STREET LIGHT', lat: '33.16520', lng: '73.72510' });
  assert.equal(otherCategory.status, 201, 'a different kind of problem at the same spot is not a duplicate');
  const confirmed = await submit(tok.near2, { lat: '33.16520', lng: '73.72510', confirmDifferent: 'true' });
  assert.equal(confirmed.status, 201);
});

// ---------------------------------------------------------------- fake / spam strikes
test('3 reports removed as spam suspend reporting for 7 days; a plain delete gives no strike', async () => {
  const plain = await fileReport(t.api, tok.faker);
  await t.api('DELETE', `/tickets/${plain.id}`, { token: tok.admin });
  assert.equal((await User.findById(ids.faker)).reporting.spamStrikes.length, 0, 'duplicates / mistakes are not punished');

  for (let i = 1; i <= 3; i += 1) {
    const r = await fileReport(t.api, tok.faker);
    const del = await t.api('DELETE', `/tickets/${r.id}`, { token: tok.admin, body: { spam: true } });
    assert.equal(del.status, 200);
    assert.equal(del.data.strike.strikes, i);
    assert.equal(Boolean(del.data.strike.suspendedUntil), i === 3);
  }

  const notes = (await t.api('GET', '/notifications', { token: tok.faker })).data.notifications;
  assert.ok(notes.some((n) => n.title === 'Report removed as fake / spam' && /suspended until/.test(n.message)));

  const blocked = await submit(tok.faker, { lat: '33.1300', lng: '73.7800' });
  assert.equal(blocked.status, 403);
  assert.match(blocked.data.message, /suspended until/);
  const me = (await t.api('GET', '/auth/me', { token: tok.faker })).data.user;
  assert.ok(me.reporting.suspendedUntil, 'the app can show the suspension');
  assert.equal(me.reporting.spamStrikes, 3);
});

test('only admins can flag a report as spam', async () => {
  const r = await fileReport(t.api, tok.near2);
  const own = await t.api('DELETE', `/tickets/${r.id}`, { token: tok.near2, body: { spam: true } });
  assert.equal(own.status, 200);
  assert.equal(own.data.strike, null, 'a citizen withdrawing their own report never gets a strike');
});
