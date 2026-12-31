import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/net/session.js';
import { openHost, openGuest } from '../src/net/transport.js';
import { makeRoomCode, cleanText, cleanLobby, cleanProfile, validStart, validSnap, encodeSnap, KART_FIELDS } from '../src/net/protocol.js';
import { buildTrack } from '../src/sim/track.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { TRACKS } from '../src/tracks/index.js';
import { FIELD, MAX_PLAYERS, SPEEDS, DEFAULT_SPEED } from '../src/config.js';

const wait = () => new Promise((r) => setTimeout(r, 0));
const net = { kind: 'local', timeout: 300 };
const prof = (name) => ({ name, racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true });

// A raw guest connection: joins like a real one but lets the test send anything.
async function rawGuest(code) {
  const conn = await openGuest(code, net);
  const got = [];
  conn.onMessage((m) => got.push(m));
  conn.send({ t: 'hello', profile: prof('Ann'), token: 'tok-12345678' });
  await wait(); await wait();
  return { conn, got, id: got.find((m) => m.t === 'welcome').id };
}

// A real race, stepped past the countdown, for building snapshots.
function realRace() {
  const track = buildTrack(TRACKS[0]);
  const p = (id, isBot) => ({ id, name: id, racer: 'penguin', kart: 'leaf', assist: true, autoGas: true, isBot });
  const race = createRace(track, [p('a', false), p('b', true), p('c', true)], { seed: 1 });
  for (let i = 0; i < 600; i++) stepRace(race, {}, 1 / 60);
  return race;
}
const wire = (race) => JSON.parse(JSON.stringify(encodeSnap(race, [], {})));

test('a huge or odd input ts is not echoed in snapshots; a finite one is', async (t) => {
  const code = makeRoomCode();
  const host = await createSession({ mode: 'host', code, profile: prof('Host'), net });
  t.after(() => host.close());
  const g = await rawGuest(code);
  t.after(() => g.conn.close());
  host.setOptions({ bots: false });
  host.start();
  let now = 1000;
  const frame = async () => { host.update((now += 33)); await wait(); await wait(); };
  const lastSnap = () => g.got.filter((m) => m.t === 'snap').pop();
  g.conn.send({ t: 'input', s: 0, g: 1, b: 0, u: 0, ts: 'x'.repeat(15000) });
  await wait(); await wait();
  for (let i = 0; i < 6; i++) await frame();
  assert.ok(lastSnap());
  assert.equal(lastSnap().a[g.id], undefined);
  assert.ok(JSON.stringify(lastSnap()).length < 16000);
  g.conn.send({ t: 'input', s: 0, g: 1, b: 0, u: 0, ts: 1234 });
  await wait(); await wait();
  for (let i = 0; i < 6; i++) await frame();
  assert.equal(lastSnap().a[g.id], 1234);
});

test('acks for a player are gone after they leave', async (t) => {
  const code = makeRoomCode();
  const host = await createSession({ mode: 'host', code, profile: prof('Host'), net });
  t.after(() => host.close());
  const g = await rawGuest(code);
  host.setOptions({ bots: false });
  host.start();
  let now = 1000;
  const frame = async () => { host.update((now += 33)); await wait(); await wait(); };
  g.conn.send({ t: 'input', s: 0, g: 1, b: 0, u: 0, ts: 50 });
  await wait(); await wait();
  for (let i = 0; i < 6; i++) await frame();
  assert.equal(g.got.filter((m) => m.t === 'snap').pop().a[g.id], 50);
  g.conn.send({ t: 'bye' });
  await wait(); await wait();
  g.got.length = 0;
  for (let i = 0; i < 6; i++) await frame();
  const after = g.got.filter((m) => m.t === 'snap');
  assert.ok(after.length > 0, 'the connection still hears the host');
  assert.ok(after.every((m) => !(g.id in m.a)));
  g.conn.close();
});

test('the host ignores junk messages without throwing', async (t) => {
  const code = makeRoomCode();
  const host = await createSession({ mode: 'host', code, profile: prof('Host'), net });
  t.after(() => host.close());
  const conn = await openGuest(code, net);
  t.after(() => conn.close());
  for (const junk of [null, 'hello', 7, [], [1, 2], { t: 'hello', profile: null }, { t: 'hello', profile: 'x' }, { t: 'input' }]) conn.send(junk);
  await wait(); await wait();
  assert.doesNotThrow(() => host.update(2000));
  assert.ok(host.lobby.players.length >= 1 && host.lobby.players.length <= 2);
  assert.ok(host.lobby.players.every((p) => typeof p.name === 'string'));
});

test('cleanText strips control and bidi characters and truncates', () => {
  assert.equal(cleanText('  a\u0000b\u001fc\u007fd‮e⁦f‎g‏h  ', 50), 'abcdefgh');
  assert.equal(cleanText('abcdefghij', 4), 'abcd');
  for (const bad of [null, undefined, 5, {}, []]) assert.equal(cleanText(bad, 10), '');
});

test('cleanProfile tolerates a non-object patch', () => {
  assert.equal(cleanProfile(null).name, 'Player');
  assert.equal(cleanProfile('x', { name: 'Ann', racer: 'penguin', kart: 'log', assist: false, autoGas: false }).name, 'Ann');
});

test('cleanLobby rejects junk, truncates names, and falls back on unknown tracks', () => {
  const base = { players: [{ id: 'p0', ...prof('Host'), isHost: true, isBot: false }], trackId: TRACKS[0].id, laps: 3, bots: true, cup: null };
  assert.equal(cleanLobby(null, base), null);
  assert.equal(cleanLobby('x', base), null);
  assert.equal(cleanLobby({ trackId: 'x' }, base), null);
  assert.equal(cleanLobby({ players: {} }, base), null);
  const out = cleanLobby({ ...base, players: [{ ...base.players[0], name: 'N'.repeat(500) }, 5, { id: 7 }], trackId: '<b>', laps: 999 }, base);
  assert.equal(out.players.length, 1);
  assert.equal(out.players[0].name.length, 14);
  assert.equal(out.trackId, TRACKS[0].id);
  assert.equal(out.laps, 9);
  assert.equal(out.cup, null);
  assert.equal(cleanLobby({ ...base, players: Array.from({ length: 50 }, (_, i) => ({ id: 'p' + i })) }, base).players.length, 4);
  const cup = { round: 1, of: 3, order: TRACKS.map((t) => t.id), points: { p0: 10 }, last: { p0: 10 }, done: false };
  assert.deepEqual(cleanLobby({ ...base, cup }, base).cup, cup);
  assert.equal(cleanLobby({ ...base, cup: { ...cup, points: { p0: 'lots' } } }, base).cup, null);
});

test('validStart checks players, laps and track', () => {
  const ok = { t: 'start', trackId: TRACKS[0].id, laps: 3, players: [{ id: 'p0' }] };
  assert.ok(validStart(ok));
  assert.ok(!validStart({ ...ok, players: [] }));
  assert.ok(!validStart({ ...ok, players: [{ id: 5 }] }));
  assert.ok(!validStart({ ...ok, players: Array.from({ length: FIELD + 1 }, (_, i) => ({ id: 'p' + i })) }));
  assert.ok(validStart({ ...ok, players: Array.from({ length: FIELD }, (_, i) => ({ id: 'p' + i })) }), 'a race roster may hold the whole field');
  assert.ok(!validStart({ ...ok, laps: 'x' }));
  assert.ok(!validStart({ ...ok, trackId: 4 }));
});

test('validSnap accepts real snapshots and rejects malformed ones', () => {
  const race = realRace();
  race.karts[0].item = 'melon';
  race.hazards.push({ id: 7, type: 'melon', owner: 'a', x: 1.5, z: 2.5, age: 0, s: 10, lat: 0 });
  assert.ok(validSnap(wire(race), 3));
  assert.ok(validSnap({ ...wire(race), a: undefined }, 3));
  const fresh = createRace(buildTrack(TRACKS[0]), [{ id: 'a', name: 'a', racer: 'penguin', kart: 'leaf', assist: true, autoGas: true }], { seed: 2 });
  assert.ok(validSnap(wire(fresh), 1)); // countdown: nulls in finishTime, item, dodge
  const bad = (edit) => { const m = wire(race); edit(m); return validSnap(m, 3); };
  assert.ok(!validSnap(wire(race), 4));
  assert.ok(!bad((m) => { m.k = m.k.slice(0, 2); }));
  assert.ok(!bad((m) => { m.k = 'x'; }));
  assert.ok(!bad((m) => { m.k = []; }));
  assert.ok(!bad((m) => { m.k[1][KART_FIELDS.indexOf('x')] = NaN; }));
  assert.ok(!bad((m) => { m.k[1][KART_FIELDS.indexOf('x')] = null; }));
  assert.ok(!bad((m) => { m.k[1][KART_FIELDS.indexOf('v')] = '5'; }));
  assert.ok(!bad((m) => { m.k[1][KART_FIELDS.indexOf('slide')] = '1'; }));
  assert.ok(!bad((m) => { m.k[1][KART_FIELDS.indexOf('charge')] = null; }));
  assert.ok(!bad((m) => { m.k[1][KART_FIELDS.indexOf('charge')] = Infinity; }));
  assert.ok(!bad((m) => { m.k[1].pop(); }));
  assert.ok(!bad((m) => { m.T = 'now'; }));
  assert.ok(!bad((m) => { m.b = 5; }));
  assert.ok(!bad((m) => { m.h = Array.from({ length: 65 }, () => []); }));
  assert.ok(!bad((m) => { m.a = 'x'; }));
});

test('a guest drops malformed lobby and snapshot messages and keeps its state', async (t) => {
  const code = makeRoomCode();
  const fake = await openHost(code, net);
  t.after(() => fake.close());
  const lobby = { players: [{ id: 'p0', ...prof('Host'), isHost: true, isBot: false }, { id: 'p1', ...prof('Ann'), isHost: false, isBot: false }], trackId: TRACKS[0].id, laps: 3, bots: true, cup: null };
  fake.onMessage((peer, m) => { if (m.t === 'hello') fake.send(peer, { t: 'welcome', id: 'p1', code, lobby }); });
  const g = await createSession({ mode: 'join', code, profile: prof('Ann'), net });
  t.after(() => g.close());
  assert.equal(g.lobby.players.length, 2);
  const notes = [];
  g.on('lobby', (n) => notes.push(n));
  let now = 1000;
  const send = async (m) => { fake.broadcast(m); await wait(); await wait(); g.update((now += 33)); };
  await send({ t: 'lobby', lobby: null });
  await send({ t: 'lobby', lobby: { players: 'x' } });
  await send(null);
  await send('snap');
  assert.equal(g.lobby.players.length, 2);
  assert.equal(notes.length, 0);
  await send({ t: 'lobby', lobby: { ...lobby, laps: 5 }, note: 'hi‮' + 'z'.repeat(200) });
  assert.equal(g.lobby.laps, 5);
  assert.equal(notes[0].length, 80);
  assert.ok(!notes[0].includes('‮'));
  // Start a race, then feed it nonsense.
  await send({ t: 'start', trackId: TRACKS[0].id, laps: 1, players: [{ id: 'p0', ...prof('Host') }, { id: 'p1', ...prof('Ann') }] });
  assert.equal(g.phase, 'countdown');
  const view = g.update(now += 33);
  assert.equal(view.karts.length, 2);
  await send({ t: 'snap', k: [] });
  await send({ t: 'snap', k: 'x', T: 1, ph: 'racing', b: '', h: [] });
  await send({ t: 'start', trackId: 1, laps: 'x', players: [] });
  await send({ t: 'lobby', lobby: null });
  assert.equal(g.phase, 'countdown');
  assert.equal(g.update(now += 33).karts.length, 2);
  assert.equal(g.lobby.laps, 5);
  assert.equal(g.link, 'ok');
});

test('a welcome that carries no lobby fails the join', async (t) => {
  const code = makeRoomCode();
  const fake = await openHost(code, net);
  t.after(() => fake.close());
  fake.onMessage((peer, m) => { if (m.t === 'hello') fake.send(peer, { t: 'welcome', id: 'p1', code, lobby: null }); });
  await assert.rejects(createSession({ mode: 'join', code, profile: prof('Ann'), net: { kind: 'local', timeout: 100 } }), /Could not join/);
});

test('cleanProfile keeps a known guided steering level and drops anything else', () => {
  assert.equal(cleanProfile({ guide: 'low' }).guide, 'low');
  assert.equal(cleanProfile({ guide: 'toString' }).guide, 'medium');
  assert.equal(cleanProfile({ guide: 7 }).guide, 'medium');
  assert.equal(cleanProfile({}, cleanProfile({ guide: 'high' })).guide, 'high');
});
