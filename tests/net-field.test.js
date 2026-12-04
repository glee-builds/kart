// Round A on the wire: a field of 8, fruit and tricks, speed classes, and the cup table.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/net/session.js';
import { openHost, openGuest } from '../src/net/transport.js';
import { makeRoomCode, cleanLobby, cleanSpeed, validStart, validSnap, encodeSnap, decodeSnap, KART_FIELDS } from '../src/net/protocol.js';
import { MAX_BYTES, MAX_GUESTS } from '../cloudflare/rules.js';
import { buildTrack } from '../src/sim/track.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { createFruit } from '../src/sim/fruit.js';
import { TRACKS } from '../src/tracks/index.js';
import { FIELD, MAX_PLAYERS, SPEEDS, DEFAULT_SPEED, CUP, RACERS, KARTS } from '../src/config.js';

const wait = () => new Promise((r) => setTimeout(r, 0));
const net = { kind: 'local', timeout: 300 };
const prof = (name, extra = {}) => ({ name, racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true, ...extra });

function world() {
  const all = [];
  let now = 1000;
  return {
    add(s) { all.push(s); return s; },
    get now() { return now; },
    async frame(ms = 33) { now += ms; all.forEach((s) => s.update(now)); await wait(); await wait(); },
    async until(cond, max = 20000) {
      for (let i = 0; i < max; i++) { await this.frame(); if (cond()) return i; }
      throw new Error('condition not reached');
    },
    closeAll() { all.forEach((s) => s.close()); },
  };
}

async function room(t, names) {
  const w = world();
  t.after(() => w.closeAll());
  const host = w.add(await createSession({ mode: 'host', code: makeRoomCode(), profile: prof('Host'), net }));
  const guests = [];
  for (const n of names) guests.push(w.add(await createSession({ mode: 'join', code: host.code, profile: prof(n), net })));
  await wait();
  return { w, host, guests };
}

// A fake host: a guest joins it and the test sends the guest anything.
async function fakeHost(t, extraLobby = {}) {
  const code = makeRoomCode();
  const fake = await openHost(code, net);
  t.after(() => fake.close());
  const lobby = { players: [{ id: 'p0', ...prof('Host'), isHost: true, isBot: false }, { id: 'p1', ...prof('Ann'), isHost: false, isBot: false }], trackId: TRACKS[0].id, laps: 3, bots: true, cup: null, ...extraLobby };
  fake.onMessage((peer, m) => { if (m.t === 'hello') fake.send(peer, { t: 'welcome', id: 'p1', code, lobby }); });
  const g = await createSession({ mode: 'join', code, profile: prof('Ann'), net });
  t.after(() => g.close());
  let now = 1000;
  const send = async (m) => { fake.broadcast(m); await wait(); await wait(); return g.update((now += 33)); };
  return { fake, g, send, lobby, tick: () => g.update((now += 33)) };
}

const twoPlayers = [{ id: 'p0', ...prof('Host') }, { id: 'p1', ...prof('Ann') }];
const track0 = () => buildTrack(TRACKS[0]);

// ---- 1. field of 8 ----

test('the cup table has one entry for each kart in the field', () => {
  assert.equal(CUP.points.length, FIELD);
  assert.ok(CUP.points.every((p, i) => p > 0 && (i === 0 || p < CUP.points[i - 1])));
});

test('solo with CPU racers fills the field, with racers all different and karts all different too', async (t) => {
  const w = world();
  t.after(() => w.closeAll());
  const s = w.add(await createSession({ mode: 'solo', profile: prof('Solo'), net }));
  s.start();
  const v = s.update(w.now);
  assert.equal(v.karts.length, FIELD);
  assert.equal(v.karts.filter((k) => k.isBot).length, FIELD - 1);
  assert.equal(new Set(v.karts.map((k) => k.racer)).size, Math.min(FIELD, RACERS.length));
  assert.ok(RACERS.length >= FIELD && KARTS.length >= FIELD, 'enough racers and karts for a field of different ones');
  assert.equal(new Set(v.karts.map((k) => k.kartId)).size, FIELD, 'nobody shares a kart while there are enough');
  assert.ok(v.karts.every((k) => KARTS.some((x) => x.id === k.kartId)));
  assert.equal(new Set(v.karts.map((k) => k.id)).size, FIELD, 'ids are unique');
});

test('a full room still fills the field with CPU racers; no CPU racers means just the people', async (t) => {
  const { w, host, guests } = await room(t, ['A', 'B', 'C']);
  assert.equal(guests.length + 1, MAX_PLAYERS);
  host.start();
  await w.frame();
  assert.equal(host.update(w.now).karts.length, FIELD);
  assert.equal(host.update(w.now).karts.filter((k) => k.isBot).length, FIELD - MAX_PLAYERS);
  assert.equal(guests[0].update(w.now).karts.length, FIELD, 'guests build the whole field');
  assert.equal(host.lobby.players.length, MAX_PLAYERS, 'the lobby lists people only');
  host.toLobby();
  host.setOptions({ bots: false });
  host.start();
  assert.equal(host.update(w.now).karts.length, MAX_PLAYERS);
});

test('the cup keeps the same CPU racers across rounds, up to the field', async (t) => {
  const w = world();
  t.after(() => w.closeAll());
  const s = w.add(await createSession({ mode: 'solo', profile: prof('Solo'), net }));
  s.setOptions({ cup: true, laps: 1 });
  s.start();
  const bots = () => s.update(w.now).karts.filter((k) => k.isBot).map((k) => [k.id, k.racer, k.kartId].join());
  const first = bots();
  assert.equal(first.length, FIELD - 1);
  await w.until(() => s.phase === 'finished');
  s.next();
  assert.deepEqual(bots(), first);
  assert.equal(Object.keys(s.lobby.cup.points).length, FIELD);
});

test('a race roster may hold the whole field, a lobby list only the people', () => {
  const ids = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i }));
  const start = { trackId: TRACKS[0].id, laps: 3 };
  assert.ok(validStart({ ...start, players: ids(FIELD) }));
  assert.ok(!validStart({ ...start, players: ids(FIELD + 1) }));
  const base = { players: [], trackId: TRACKS[0].id, laps: 3, bots: true, cup: null };
  assert.equal(cleanLobby({ ...base, players: ids(FIELD) }, base).players.length, MAX_PLAYERS);
  assert.equal(MAX_GUESTS, MAX_PLAYERS - 1, 'the relay takes as many guests as the room takes people');
});

test('a worst-case snapshot of the whole field is under half the relay limit', () => {
  const karts = Array.from({ length: FIELD }, () => {
    const k = {};
    for (const f of KART_FIELDS) k[f] = -1234.5678; // the longest a number gets after rounding
    k.item = 'banana'; k.finished = false; k.isBot = false; k.offroad = false; k.holding = false;
    return k;
  });
  const race = {
    time: -1234.5678, phase: 'countdown', karts,
    boxes: Array.from({ length: 64 }, () => ({ active: true })),
    fruit: Array.from({ length: 256 }, () => ({ active: true })),
    hazards: Array.from({ length: 32 }, (_, i) => ({ id: 100000 + i, type: 'banana', x: -1234.5678, z: -1234.5678, owner: 'bot12345678' })),
  };
  // 32 live hazards is well past what 8 karts drop; 24 events is a snapshot after a long frame with many hits and pickups.
  const events = Array.from({ length: 24 }, (_, i) => i % 3 === 0 ? { type: 'mini', id: 'bot12345678', level: 2 } : i % 3 === 1 ? { type: 'slide', id: 'bot12345678' } : { type: 'spill', id: 'bot12345678', n: i, x: -1234.5678, z: -1234.5678 });
  const acks = { p1: 1700000000000, p2: 1700000000000, p3: 1700000000000, p0: 1700000000000 };
  const size = JSON.stringify(encodeSnap(race, events, acks)).length;
  assert.ok(size < MAX_BYTES / 2, `worst case is ${size} bytes`);
});

// ---- 2. fruit and trick on the wire ----

test('fruit, trick, slide and charge are the last four wire fields, and travel in a snapshot', () => {
  assert.deepEqual(KART_FIELDS.slice(-6, -2), ['fruit', 'trick', 'slide', 'charge']); // ride and rideT came after (Round C)
  const race = createRace(track0(), twoPlayers.map((p) => ({ ...p, isBot: false })), { seed: 1 });
  while (race.phase === 'countdown') stepRace(race, {}, 1 / 60);
  race.karts[0].fruit = 7;
  race.karts[1].trick = 1;
  race.karts[0].slide = -1;
  race.karts[0].charge = 0.875;
  race.fruit[0].active = false;
  const m = JSON.parse(JSON.stringify(encodeSnap(race, [], {})));
  assert.equal(m.f.length, race.fruit.length);
  assert.equal(m.f[0], '0');
  assert.match(m.f, /^[01]+$/);
  assert.ok(validSnap(m, 2));
  const s = decodeSnap(m, ['p0', 'p1']);
  assert.equal(s.karts[0].fruit, 7);
  assert.equal(s.karts[1].trick, 1);
  assert.equal(s.karts[0].slide, -1);
  assert.equal(s.karts[0].charge, 0.875);
  assert.equal(s.fruit, m.f);
});

test('validSnap needs f: a string of 0 and 1, at most 256 long', () => {
  const race = createRace(track0(), twoPlayers.map((p) => ({ ...p, isBot: false })), { seed: 1 });
  const good = JSON.parse(JSON.stringify(encodeSnap(race, [], {})));
  const bad = (f) => validSnap({ ...good, f }, 2);
  assert.ok(validSnap(good, 2));
  assert.ok(bad(''));
  assert.ok(bad('1'.repeat(256)));
  assert.ok(!bad('1'.repeat(257)));
  assert.ok(!bad(undefined));
  assert.ok(!bad(5));
  assert.ok(!bad([1, 0]));
  assert.ok(!bad('10x'));
  const noFruitField = { ...good }; delete noFruitField.f;
  assert.ok(!validSnap(noFruitField, 2));
  // Events, if present, are a bounded list of objects.
  assert.ok(validSnap({ ...good, e: [{ type: 'fruit', id: 'p0', n: 3 }] }, 2));
  assert.ok(!validSnap({ ...good, e: 'x' }, 2));
  assert.ok(!validSnap({ ...good, e: [1] }, 2));
  assert.ok(!validSnap({ ...good, e: Array.from({ length: 129 }, () => ({})) }, 2));
  // A kart array one field short (an old host) is refused, not half read.
  const short = { ...good, k: good.k.map((a) => a.slice(0, -1)) };
  assert.ok(!validSnap(short, 2));
});

test('a guest builds the fruit itself, flips it from f, and ignores an f of the wrong length', async (t) => {
  const { g, send } = await fakeHost(t);
  await send({ t: 'start', trackId: TRACKS[0].id, laps: 1, players: twoPlayers });
  const view = g.update(1);
  const n = createFruit(track0()).length;
  assert.ok(n > 0, 'the first track has fruit');
  assert.equal(view.fruit.length, n);
  assert.ok(view.fruit.every((f) => f.active === true && 'id' in f && 'x' in f && 'z' in f));
  const race = createRace(track0(), twoPlayers.map((p) => ({ ...p, isBot: false })), { seed: 1 });
  const snap = (f, e) => ({ ...JSON.parse(JSON.stringify(encodeSnap(race, e || [], {}))), f });
  const mixed = Array.from({ length: n }, (_, i) => (i % 3 === 0 ? '0' : '1')).join('');
  await send(snap(mixed));
  assert.deepEqual(g.update(2).fruit.map((f) => (f.active ? '1' : '0')).join(''), mixed);
  // Wrong length: ignored, nothing thrown, the snapshot still counts.
  await send(snap('1'.repeat(n + 5)));
  await send(snap(''));
  assert.deepEqual(g.update(3).fruit.map((f) => (f.active ? '1' : '0')).join(''), mixed);
  assert.equal(g.link, 'ok');
});

test('fruit, spill, trick, slide and mini events reach guests like the others', async (t) => {
  const { g, send } = await fakeHost(t);
  const got = [];
  g.on('event', (e) => got.push(e));
  await send({ t: 'start', trackId: TRACKS[0].id, laps: 1, players: twoPlayers });
  const race = createRace(track0(), twoPlayers.map((p) => ({ ...p, isBot: false })), { seed: 1 });
  const events = [{ type: 'fruit', id: 'p1', n: 4 }, { type: 'spill', id: 'p0', n: 2 }, { type: 'trick', id: 'p1' }, { type: 'jump', id: 'p1' }, { type: 'slide', id: 'p0' }, { type: 'mini', id: 'p0', level: 2 }];
  await send(JSON.parse(JSON.stringify(encodeSnap(race, events, {}))));
  assert.deepEqual(got, events);
});

test('on the host, fruit events are broadcast to guests and view.fruit follows the race', async (t) => {
  const { w, host, guests } = await room(t, ['A']);
  const [g] = guests;
  host.setOptions({ bots: false });
  const types = new Set();
  g.on('event', (e) => types.add(e.type));
  assert.deepEqual(host.update(w.now).fruit, [], 'no fruit before a race');
  host.start();
  await w.frame();
  const hv = host.update(w.now);
  assert.ok(hv.fruit.length > 0);
  host.setInput({ gas: 1 });
  await w.until(() => g.phase === 'racing' && g.update(w.now).time > 0.5);
  // Make the host's kart pick up the first fruit and see the guest's copy flip.
  const f = hv.fruit[0];
  f.active = false;
  await w.until(() => g.update(w.now).fruit.length === hv.fruit.length && g.update(w.now).fruit[0].active === false, 200);
  host.toLobby();
  assert.deepEqual(host.update(w.now).fruit, [], 'cleared with the boxes');
  await w.frame();
  assert.deepEqual(g.update(w.now).fruit, []);
});

// ---- 3. speed class ----

test('the lobby starts on the default speed; the host sets it and guests see it', async (t) => {
  const { w, host, guests } = await room(t, ['A']);
  const [g] = guests;
  assert.equal(host.lobby.speed, DEFAULT_SPEED);
  assert.equal(g.lobby.speed, DEFAULT_SPEED);
  host.setOptions({ speed: 'stampede' });
  await w.frame();
  assert.equal(host.lobby.speed, 'stampede');
  assert.equal(g.lobby.speed, 'stampede');
  host.setOptions({ speed: 'warp' }); // unknown: ignored
  host.setOptions({ speed: 5 });
  assert.equal(host.lobby.speed, 'stampede');
  g.setOptions({ speed: 'stroll' }); // a guest cannot
  await w.frame();
  assert.equal(host.lobby.speed, 'stampede');
  host.setOptions({ speed: 'stroll' });
  assert.equal(host.update(w.now).speed, 'stroll');
});

test('the start message carries the speed; both sides race at it; the host cannot change it mid-race', async (t) => {
  const { w, host, guests } = await room(t, ['A']);
  const [g] = guests;
  host.setOptions({ speed: 'stampede', bots: false });
  host.start();
  await w.frame();
  assert.equal(host.update(w.now).speed, 'stampede');
  assert.equal(g.update(w.now).speed, 'stampede');
  host.setOptions({ speed: 'stroll' });
  assert.equal(host.lobby.speed, 'stampede', 'lobby only');
  assert.equal(host.update(w.now).speed, 'stampede');
  host.toLobby();
  host.setOptions({ speed: 'gallop' });
  host.start();
  await w.frame();
  assert.equal(g.update(w.now).speed, 'gallop');
});

test('the guest drives its own kart at the same speed class as the host', async (t) => {
  // A stampede kart is faster than a stroll one on the same road, so prediction needs the right spec.
  const top = async (speed) => {
    const { w, host, guests } = await room(t, ['A']);
    const [g] = guests;
    host.setOptions({ speed, bots: false });
    host.start();
    g.setInput({ gas: 1 });
    await w.until(() => g.phase === 'racing' && g.update(w.now).time > 6);
    const hostSees = host.update(w.now).karts.find((k) => k.id === g.myId).v;
    const guestSees = g.update(w.now).me.v;
    w.closeAll();
    return { hostSees, guestSees };
  };
  const slow = await top('stroll'), fast = await top('stampede');
  assert.ok(fast.hostSees > slow.hostSees);
  assert.ok(Math.abs(fast.guestSees - fast.hostSees) < 4, `guest ${fast.guestSees} host ${fast.hostSees}`);
  assert.ok(Math.abs(slow.guestSees - slow.hostSees) < 4, `guest ${slow.guestSees} host ${slow.hostSees}`);
});

test('cleanLobby keeps a known speed, else the fallback, else the default', () => {
  const base = { players: [], trackId: TRACKS[0].id, laps: 3, bots: true, cup: null };
  for (const { id } of SPEEDS) assert.equal(cleanLobby({ ...base, speed: id }, base).speed, id);
  assert.equal(cleanLobby({ ...base, speed: 'warp' }, { speed: 'stroll' }).speed, 'stroll');
  assert.equal(cleanLobby({ ...base }, { speed: 'stampede' }).speed, 'stampede');
  assert.equal(cleanLobby({ ...base, speed: 'warp' }, { speed: 'nope' }).speed, DEFAULT_SPEED);
  assert.equal(cleanLobby({ ...base, speed: { id: 'stroll' } }, {}).speed, DEFAULT_SPEED);
  assert.equal(cleanSpeed(undefined), DEFAULT_SPEED);
  assert.equal(cleanSpeed('stroll'), 'stroll');
});

test('a start with a missing or unknown speed is accepted and the guest uses the default', async (t) => {
  const { g, send } = await fakeHost(t, { speed: 'stampede' });
  assert.ok(validStart({ trackId: TRACKS[0].id, laps: 3, players: twoPlayers }));
  assert.ok(validStart({ trackId: TRACKS[0].id, laps: 3, speed: 'warp', players: twoPlayers }));
  assert.equal(g.lobby.speed, 'stampede');
  assert.equal((await send({ t: 'start', trackId: TRACKS[0].id, laps: 1, players: twoPlayers })).speed, DEFAULT_SPEED);
  assert.equal((await send({ t: 'start', trackId: TRACKS[0].id, laps: 1, speed: 'warp', players: twoPlayers })).speed, DEFAULT_SPEED);
  assert.equal((await send({ t: 'start', trackId: TRACKS[0].id, laps: 1, speed: { x: 1 }, players: twoPlayers })).speed, DEFAULT_SPEED);
  assert.equal((await send({ t: 'start', trackId: TRACKS[0].id, laps: 1, speed: 'stroll', players: twoPlayers })).speed, 'stroll');
});

test('a guest who rejoins mid-race is told the speed again', async (t) => {
  const code = makeRoomCode();
  const w = world();
  t.after(() => w.closeAll());
  const host = w.add(await createSession({ mode: 'host', code, profile: prof('Host'), net }));
  const conn = await openGuest(code, net);
  const got = [];
  conn.onMessage((m) => got.push(m));
  conn.send({ t: 'hello', profile: prof('Ann'), token: 'tok-12345678' });
  await wait(); await wait();
  const id = got.find((m) => m.t === 'welcome').id;
  host.setOptions({ speed: 'stroll', bots: false });
  host.start();
  await wait(); await wait();
  assert.equal(got.find((m) => m.t === 'start').speed, 'stroll');
  conn.close();
  await wait(); await wait();
  const again = await openGuest(code, net);
  const back = [];
  again.onMessage((m) => back.push(m));
  again.send({ t: 'hello', profile: prof('Ann'), id, token: 'tok-12345678' });
  await wait(); await wait();
  t.after(() => again.close());
  const start = back.find((m) => m.t === 'start');
  assert.ok(start, 'the rejoining guest gets the start message');
  assert.equal(start.speed, 'stroll');
  assert.equal(start.trackId, host.lobby.trackId);
});
