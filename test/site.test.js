import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { Bookings } from '../src/bookings.js';
import { createServer } from '../src/server.js';

const site = JSON.parse(readFileSync(new URL('../content/site.json', import.meta.url), 'utf8'));
site.owner.name = 'A <b>& B';
site.cafe.city = '';
const rules = { ...site.reservations, timeZone: 'Asia/Tokyo' };
let now = new Date('2026-03-10T00:00:00Z'); // 09:00 on 10 March in Tokyo
let server, base, bookings;

before(async () => {
  bookings = new Bookings({ file: ':memory:', rules, now: () => now });
  server = createServer({ site, bookings });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); server.closeAllConnections(); bookings.close(); });

const call = async (path, method, body) => {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: res.status, data: res.status === 204 ? null : await res.json() };
};
const seat = (over = {}) => ({ date: '2026-03-11', slot: 'morning', seat: 1, name: 'Mira', ...over });

test('pages load, and every local link and file on them works', async () => {
  for (const path of ['/', '/story', '/reserve']) {
    const res = await fetch(base + path);
    const html = await res.text();
    assert.equal(res.status, 200, path);
    assert.doesNotMatch(html, /\{\{|\}\}|undefined/);
    for (const [, url] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) assert.equal((await fetch(base + url)).status, 200, url);
  }
});

test('details are escaped, and empty ones show a placeholder', async () => {
  const html = await (await fetch(`${base}/story`)).text();
  assert.match(html, /A &lt;b&gt;&amp; B, owner/);
  assert.match(html, /<mark class="todo">\[CITY\]<\/mark>/);
});

test('unknown pages and files outside public/ are not served', async () => {
  for (const path of ['/nope', '/constructor', '/..%2fpackage.json', '/..%2fcontent%2fsite.json']) assert.equal((await fetch(base + path)).status, 404, path);
  assert.equal((await fetch(`${base}/%`)).status, 400);
});

test('days follow the cafe clock, and past times close', async () => {
  const { data } = await call('/api/availability', 'GET');
  assert.equal(data.days.length, 6);
  assert.equal(data.days[0].date, '2026-03-10');
  assert.deepEqual(data.days[0].slots.map((s) => s.open), [true, true, true]);
  const saved = now;
  now = new Date('2026-03-10T03:00:00Z'); // 12:00 in Tokyo
  assert.deepEqual(bookings.availability()[0].slots.map((s) => s.open), [false, true, true]);
  assert.equal((await call('/api/bookings', 'POST', seat({ date: '2026-03-10' }))).status, 400);
  now = new Date('2026-03-10T15:00:00Z'); // midnight, so already the 11th in Tokyo
  assert.equal(bookings.availability()[0].date, '2026-03-11');
  now = saved;
});

test('a seat can be booked once, changed and cancelled', async () => {
  const mine = await call('/api/bookings', 'POST', seat());
  assert.equal(mine.status, 201);
  const url = `/api/bookings/${mine.data.token}`;
  assert.equal((await call('/api/bookings', 'POST', seat({ name: 'Sam' }))).status, 409);

  assert.equal((await call('/api/bookings', 'POST', seat({ seat: 2, name: 'Sam' }))).status, 201);
  assert.equal((await call(url, 'PUT', seat({ seat: 2 }))).status, 409);
  assert.equal((await call(url, 'GET')).data.seat, 1, 'the old seat is kept when the new one is taken');
  assert.equal((await call(url, 'PUT', seat({ seat: 12, slot: 'evening' }))).data.seat, 12);

  const { data } = await call('/api/availability', 'GET');
  assert.deepEqual(data.days[1].slots.map((s) => s.taken), [[2], [], [12]]);
  assert.doesNotMatch(JSON.stringify(data), /Mira|Sam/, 'names stay private');

  assert.equal((await call(url, 'DELETE')).status, 204);
  assert.equal((await call(url, 'GET')).status, 404);
});

test('two people booking at the same moment get one seat between them', async () => {
  const tries = await Promise.all(Array.from({ length: 8 }, (_, i) => call('/api/bookings', 'POST', seat({ seat: 5, name: `R${i}` }))));
  assert.equal(tries.filter((t) => t.status === 201).length, 1);
  assert.equal(tries.filter((t) => t.status === 409).length, 7);
});

test('bad requests are refused', async () => {
  for (const bad of [{ date: '2026-03-16' }, { date: '2026-03-09' }, { slot: 'night' }, { seat: 13 }, { seat: '3' }, { name: '  ' }, { name: 'x'.repeat(81) }]) {
    assert.equal((await call('/api/bookings', 'POST', seat({ seat: 3, ...bad }))).status, 400, JSON.stringify(bad));
  }
  assert.equal((await call('/api/bookings', 'POST', null)).status, 400);
  assert.equal((await fetch(`${base}/api/bookings`, { method: 'POST', body: 'seat=3' })).status, 415);
  assert.equal((await call('/api/bookings', 'POST', seat({ name: 'x'.repeat(9000) }))).status, 413);
});
