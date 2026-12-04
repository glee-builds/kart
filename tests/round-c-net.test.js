// Round C on the wire: skies in the lobby and the start message, the ride fields, karts earned with trophies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/net/session.js';
import { openHost } from '../src/net/transport.js';
import { makeRoomCode, cleanLobby, cleanSky, validSnap, encodeSnap, decodeSnap, KART_FIELDS } from '../src/net/protocol.js';
import { createRace } from '../src/sim/race.js';
import { buildTrack } from '../src/sim/track.js';
import { TRACKS } from '../src/tracks/index.js';
import { SKIES, DEFAULT_SKY, KARTS, kartUnlocked } from '../src/config.js';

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
    closeAll() { all.forEach((s) => s.close()); },
  };
}
async function room(t, names, hostExtra = {}) {
  const w = world();
  t.after(() => w.closeAll());
  const host = w.add(await createSession({ mode: 'host', code: makeRoomCode(), profile: prof('Host', hostExtra), net }));
  const guests = [];
  for (const n of names) guests.push(w.add(await createSession({ mode: 'join', code: host.code, profile: prof(n[0], n[1]), net })));
  await wait();
  return { w, host, guests };
}

test('the lobby starts on the default sky; the host sets it, guests see it, bad values are ignored', async (t) => {
  const { host, guests: [g] } = await room(t, [['Ann']]);
  assert.equal(host.lobby.sky, DEFAULT_SKY);
  assert.equal(g.lobby.sky, DEFAULT_SKY);
  host.setOptions({ sky: 'night' });
  await wait(); await wait();
  assert.equal(host.lobby.sky, 'night');
  assert.equal(g.lobby.sky, 'night');
  host.setOptions({ sky: 'volcano' });
  host.setOptions({ sky: 3 });
  assert.equal(host.lobby.sky, 'night');
  g.setOptions({ sky: 'rain' }); // a guest cannot
  await wait();
  assert.equal(host.lobby.sky, 'night');
});

test('the start message carries the sky; both sides race under it; the sim track is the same', async (t) => {
  const { w, host, guests: [g] } = await room(t, [['Ann']]);
  host.setOptions({ sky: 'sunset', bots: false });
  host.start();
  await w.frame(); await w.frame();
  assert.equal(host.update(w.now).track.def.sky, 'sunset');
  assert.equal(g.update(w.now).track.def.sky, 'sunset');
  assert.equal(host.update(w.now).track.length, g.update(w.now).track.length);
  host.setOptions({ sky: 'rain' }); // lobby only
  assert.equal(host.lobby.sky, 'sunset');
  host.toLobby();
  await w.frame();
  host.setOptions({ sky: 'usual', bots: false });
  host.start();
  await w.frame(); await w.frame();
  assert.equal(host.update(w.now).track.def.sky, undefined, 'the usual sky leaves the track as built');
  assert.equal(g.update(w.now).track.def.sky, undefined);
});

test('a cup keeps one sky from its second race on', async (t) => {
  const { host } = await room(t, []);
  host.setOptions({ cup: true, sky: 'rain' });
  assert.equal(host.lobby.sky, 'rain');
  host.lobby.cup.round = 1; // as after the first race
  host.setOptions({ sky: 'night' });
  assert.equal(host.lobby.sky, 'rain');
  host.lobby.cup.done = true;
  host.setOptions({ sky: 'night' });
  assert.equal(host.lobby.sky, 'night', 'free again once the cup is over');
});

test('a guest ignores an unknown or missing sky in start and lobby', async (t) => {
  const code = makeRoomCode();
  const fake = await openHost(code, net);
  t.after(() => fake.close());
  const lobby = { players: [{ id: 'p0', ...prof('Host'), isHost: true, isBot: false }, { id: 'p1', ...prof('Ann'), isHost: false, isBot: false }], trackId: TRACKS[0].id, laps: 3, bots: true, cup: null, sky: 'night' };
  fake.onMessage((peer, m) => { if (m.t === 'hello') fake.send(peer, { t: 'welcome', id: 'p1', code, lobby }); });
  const g = await createSession({ mode: 'join', code, profile: prof('Ann'), net });
  t.after(() => g.close());
  assert.equal(g.lobby.sky, 'night');
  const players = [{ id: 'p0', ...prof('Host') }, { id: 'p1', ...prof('Ann') }];
  for (const sky of [undefined, 'volcano', 7, { id: 'rain' }]) {
    fake.broadcast({ t: 'start', trackId: TRACKS[0].id, laps: 1, sky, players });
    await wait(); await wait();
    assert.equal(g.update(2000).track.def.sky, undefined, `sky ${JSON.stringify(sky)} falls back to the usual one`);
  }
  fake.broadcast({ t: 'start', trackId: TRACKS[0].id, laps: 1, sky: 'rain', players });
  await wait(); await wait();
  assert.equal(g.update(2000).track.def.sky, 'rain');
});

test('cleanLobby and cleanSky keep a known sky, else the fallback, else the default', () => {
  const base = { players: [], trackId: TRACKS[0].id, laps: 3, bots: true, cup: null };
  for (const { id } of SKIES) assert.equal(cleanLobby({ ...base, sky: id }, base).sky, id);
  assert.equal(cleanLobby({ ...base, sky: 'volcano' }, { sky: 'rain' }).sky, 'rain');
  assert.equal(cleanLobby({ ...base }, { sky: 'night' }).sky, 'night');
  assert.equal(cleanLobby({ ...base, sky: 'volcano' }, { sky: 'nope' }).sky, DEFAULT_SKY);
  assert.equal(cleanLobby({ ...base, sky: ['rain'] }, {}).sky, DEFAULT_SKY);
  assert.equal(cleanSky(undefined), DEFAULT_SKY);
});

test('ride and rideT are the last wire fields and survive a round trip; bad values fail validSnap', () => {
  assert.deepEqual(KART_FIELDS.slice(-2), ['ride', 'rideT']);
  const track = buildTrack(TRACKS[0]);
  const race = createRace(track, [{ id: 'a', ...prof('A'), isBot: false }], { seed: 1 });
  race.karts[0].ride = 2; race.karts[0].rideT = 12.3456;
  const wire = JSON.parse(JSON.stringify(encodeSnap(race, [], {})));
  assert.equal(validSnap(wire, 1), true);
  const k = decodeSnap(wire, ['a']).karts[0];
  assert.equal(k.ride, 2);
  assert.equal(k.rideT, 12.346);
  const set = (f, v) => { const m = JSON.parse(JSON.stringify(wire)); m.k[0][KART_FIELDS.indexOf(f)] = v; return m; };
  assert.equal(validSnap(set('ride', -1), 1), true);
  for (const bad of [-2, 1.5, '1', null, NaN]) assert.equal(validSnap(set('ride', bad), 1), false, `ride ${bad}`);
  for (const bad of ['1', null, Infinity]) assert.equal(validSnap(set('rideT', bad), 1), false, `rideT ${bad}`);
});

test('guests may pick karts that need trophies; unknown kart ids fall back', async (t) => {
  const locked = KARTS.filter((k) => k.unlock > 0);
  assert.ok(locked.length >= 3 && locked.every((k) => !kartUnlocked(k, 0)));
  const { w, host, guests } = await room(t, locked.map((k, i) => ['G' + i, { kart: k.id, racer: ['lion', 'zebra', 'hippo'][i] }]));
  assert.deepEqual(host.lobby.players.slice(1).map((p) => p.kart), locked.map((k) => k.id));
  host.start();
  await w.frame(); await w.frame();
  const karts = host.update(w.now).karts;
  for (const k of locked) assert.ok(karts.some((x) => x.kartId === k.id), k.id);
  assert.deepEqual(guests[0].update(w.now).karts.map((x) => x.kartId), karts.map((x) => x.kartId));
  guests[0].setProfile({ kart: 'warp' });
  await wait(); await wait();
  assert.equal(host.lobby.players[1].kart, locked[0].id, 'an unknown kart is ignored');
});
