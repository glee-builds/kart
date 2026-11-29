// Runs the real relay client (src/net/relay.js) against the laptop-mode server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { start } from '../server/local.mjs';
import { openHost, openGuest } from '../src/net/relay.js';

let srv, net;
const open = [];
const track = (x) => { open.push(x); return x; };
const host = async (code) => track(await openHost(code, net));
const guest = async (code) => track(await openGuest(code, net));
const until = async (fn) => {
  for (let i = 0; i < 100; i++) { if (fn()) return; await new Promise((r) => setTimeout(r, 20)); }
  assert.fail('timed out waiting');
};
const rejection = (p) => p.then(() => assert.fail('should have rejected'), (e) => e);

before(async () => { srv = await start({ port: 0 }); net = { url: `ws://127.0.0.1:${srv.port}` }; });
after(async () => { open.forEach((x) => x.close()); await srv.close(); });

test('host and three guests talk both ways', async () => {
  const h = await host('BCDF');
  const joined = [], got = [];
  h.onJoin((id) => joined.push(id));
  h.onMessage((id, msg) => got.push([id, msg]));
  const gs = [], inbox = [[], [], []];
  for (let i = 0; i < 3; i++) {
    const g = await guest('BCDF');
    g.onMessage((m) => inbox[i].push(m));
    gs.push(g);
  }
  await until(() => joined.length === 3);
  assert.equal(new Set(joined).size, 3);

  gs.forEach((g, i) => g.send({ steer: i }));
  await until(() => got.length === 3);
  assert.deepEqual(got.map(([, m]) => m.steer).sort(), [0, 1, 2]);
  assert.deepEqual(new Set(got.map(([id]) => id)), new Set(joined));

  h.send(joined[1], { hi: 'one' });
  h.broadcast({ all: true });
  await until(() => inbox.flat().length === 4);
  assert.equal(inbox.flat().filter((m) => m.all).length, 3);
  assert.equal(inbox.flat().filter((m) => m.hi).length, 1);
});

test('host hears leave notices', async () => {
  const h = await host('KKVM');
  const joined = [], left = [];
  h.onJoin((id) => joined.push(id));
  h.onLeave((id) => left.push(id));
  const g = await guest('KKVM');
  await until(() => joined.length === 1);
  g.close();
  await until(() => left.length === 1);
  assert.deepEqual(left, joined);
});

test('a guest who leaves frees their id for the next one', async () => {
  const h = await host('VQZH');
  const joined = [], left = [];
  h.onJoin((id) => joined.push(id)); h.onLeave((id) => left.push(id));
  const g1 = await guest('VQZH');
  await guest('VQZH');
  await until(() => joined.length === 2);
  assert.deepEqual(joined, ['g1', 'g2']);
  g1.close();
  await until(() => left.length === 1);
  await guest('VQZH');
  await until(() => joined.length === 3);
  assert.deepEqual([left, joined[2]], [['g1'], 'g1']);
});

test('a fourth guest is refused', async () => {
  await host('FKKM');
  for (let i = 0; i < 3; i++) await guest('FKKM');
  const err = await rejection(openGuest('FKKM', net));
  assert.equal(err.message, 'Room is full');
});

test('guest to an unknown room', async () => {
  const err = await rejection(openGuest('NNPQ', net));
  assert.equal(err.message, 'Room not found');
});

test('second host gets code taken', async () => {
  await host('TKQV');
  const err = await rejection(openHost('TKQV', net));
  assert.equal(err.code, 'taken');
});

test('host leaving closes guests with a friendly reason', async () => {
  const h = await host('BYQT');
  const g = await guest('BYQT');
  let reason;
  g.onClose((r) => { reason = r; });
  h.close();
  await until(() => reason);
  assert.equal(reason, 'The host left the race');
});

test('rooms do not leak into each other', async () => {
  const h1 = await host('RGGB'), h2 = await host('RGGC');
  const g1 = await guest('RGGB'), g2 = await guest('RGGC');
  const a = [], b = [], ha = [], hb = [];
  g1.onMessage((m) => a.push(m)); g2.onMessage((m) => b.push(m));
  h1.onMessage((_, m) => ha.push(m)); h2.onMessage((_, m) => hb.push(m));
  h1.broadcast({ room: 'A' }); g2.send({ from: 'B' });
  await until(() => a.length === 1 && hb.length === 1);
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual([a, b, ha, hb], [[{ room: 'A' }], [], [], [{ from: 'B' }]]);
});

test('an unreachable server gives the friendly message', async () => {
  const err = await rejection(openGuest('BCDF', { url: 'ws://127.0.0.1:1', timeout: 2000 }));
  assert.equal(err.message, 'Could not reach the race server');
});

test('static files: index.html gets the relay hint, traversal is refused', async () => {
  const base = `http://127.0.0.1:${srv.port}`;
  const res = await fetch(base + '/');
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(html, /<script>window\.KART_RELAY = 'same-origin'<\/script>\s*<script/);
  assert.equal((await fetch(base + '/manifest.webmanifest')).headers.get('content-type').split(';')[0], 'application/manifest+json');
  // fetch() would tidy up "..", so send raw paths.
  const { request } = await import('node:http');
  const raw = (p) => new Promise((resolve) => {
    request({ port: srv.port, host: '127.0.0.1', path: p, agent: false }, (r) => { r.resume(); resolve(r.statusCode); }).end();
  });
  for (const p of ['/../package.json', '/%2e%2e/package.json', '/src/../../package.json']) {
    assert.equal(await raw(p), 403, p);
  }
  assert.equal((await fetch(base + '/', { method: 'POST' })).status, 405);
});

const rawSocket = (path) => new Promise((resolve) => {
  const ws = new WebSocket(`ws://127.0.0.1:${srv.port}${path}`);
  ws.on('open', () => resolve(ws));
  ws.on('error', () => resolve(null));
  ws.on('unexpected-response', () => resolve(null));
});
const closed = (ws) => new Promise((r) => ws.on('close', (code, reason) => r([code, reason.toString()])));

test('host frames that are not objects are ignored and the relay keeps going', async () => {
  const h = await rawSocket('/room/NKKM?role=host');
  const g = await guest('NKKM');
  const got = [];
  g.onMessage((m) => got.push(m));
  for (const bad of ['null', '42', '"text"', 'true', '[1]', '{"to":null}', 'not json']) h.send(bad);
  h.send(JSON.stringify({ to: null, d: { ok: 1 } }));
  await until(() => got.length === 1);
  assert.deepEqual(got, [{ ok: 1 }]);
  h.close();
});

test('a socket over the message cap is closed 1008', async () => {
  const h = await rawSocket('/room/FSTQ?role=host');
  const done = closed(h);
  for (let i = 0; i < 1600; i++) h.send(JSON.stringify({ to: null, d: i }));
  assert.deepEqual(await done, [1008, 'Too many messages']);
});

test('a room code with a vowel is refused', async () => {
  assert.equal(await rawSocket('/room/BCDA?role=host'), null);
  assert.equal(await rawSocket('/room/AEIO?role=guest'), null);
});
