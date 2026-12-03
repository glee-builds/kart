import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/net/session.js';
import { openHost, openGuest } from '../src/net/transport.js';
import { makeRoomCode, normalizeCode, CODE_ALPHABET } from '../src/net/protocol.js';
import { MAX_PLAYERS, FIELD } from '../src/config.js';

const wait = () => new Promise((r) => setTimeout(r, 0));
const net = { kind: 'local', timeout: 300 };
const prof = (name, extra = {}) => ({ name, racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true, ...extra });

// A fake clock shared by every session in a test; one `frame` is one animation frame for all.
function world() {
  const all = [];
  let now = 1000;
  return {
    add(s) { all.push(s); return s; },
    get now() { return now; },
    async frame(ms = 33) {
      now += ms;
      const views = all.map((s) => s.update(now));
      await wait(); await wait();
      return views;
    },
    async until(cond, maxFrames = 20000) {
      for (let i = 0; i < maxFrames; i++) {
        await this.frame();
        if (cond()) return i;
      }
      throw new Error('condition not reached');
    },
    closeAll() { all.forEach((s) => s.close()); },
  };
}

async function room(t, guestNames = ['Waddles', 'Peanut'], opts = {}) {
  const w = world();
  t.after(() => w.closeAll()); // even when an assertion throws, so the process can exit
  const code = makeRoomCode();
  const host = w.add(await createSession({ mode: 'host', code, profile: prof('Host'), net }));
  const guests = [];
  for (const name of guestNames) guests.push(w.add(await createSession({ mode: 'join', code: host.code, profile: prof(name, opts[name]), net })));
  await wait();
  return { w, host, guests, code: host.code };
}

test('room codes: four consonants, none of I O L, never a vowel', () => {
  for (let i = 0; i < 500; i++) {
    const c = makeRoomCode();
    assert.match(c, /^[BCDFGHJKMNPQRSTVWXYZ]{4}$/);
  }
  assert.ok(!/[AEIOUL]/.test(CODE_ALPHABET));
  assert.equal(normalizeCode(' ab-cd '), 'ABCD');
});

test('solo session runs a whole race with bots to the end', async (t) => {
  const w = world();
  t.after(() => w.closeAll());
  const s = w.add(await createSession({ mode: 'solo', profile: prof('Solo'), net }));
  const phases = [], events = new Set();
  s.on('phase', (p) => phases.push(p));
  s.on('event', (e) => events.add(e.type));
  assert.equal(s.phase, 'lobby');
  s.start();
  assert.equal(s.phase, 'countdown');
  const v = s.update(w.now);
  assert.equal(v.karts.length, FIELD);
  assert.equal(v.me.id, s.myId);
  assert.ok(v.me.isMe && v.me.name === 'Solo');
  assert.equal(v.karts.filter((k) => k.isBot).length, FIELD - 1);
  await w.until(() => s.phase === 'finished');
  assert.deepEqual(phases, ['countdown', 'racing', 'finished']);
  assert.ok(events.has('go') && events.has('finish'));
  const places = s.update(w.now).karts.map((k) => k.place).sort();
  assert.deepEqual(places, Array.from({ length: FIELD }, (_, i) => i + 1));
  assert.ok(v.me.finished);
  s.close();
});

test('lobby sync, profile change, options, start, countdown then racing', async (t) => {
  const { w, host, guests } = await room(t);
  const [a, b] = guests;
  assert.equal(host.lobby.players.length, 3);
  assert.deepEqual(a.lobby.players.map((p) => p.name), ['Host', 'Waddles', 'Peanut']);
  assert.notEqual(a.myId, b.myId);

  const notes = [];
  host.on('lobby', (n) => n && notes.push(n));
  a.setProfile({ name: 'Wave', racer: 'penguin', kart: 'log', bogus: 1 });
  await wait(); await wait();
  assert.equal(host.lobby.players[1].name, 'Wave');
  assert.equal(b.lobby.players[1].racer, 'penguin');
  assert.equal(b.lobby.players[1].kart, 'log');

  host.setOptions({ laps: 1, bots: false });
  await wait(); await wait();
  assert.equal(a.lobby.laps, 1);
  assert.equal(a.lobby.bots, false);

  const seen = { a: [], b: [] };
  a.on('phase', (p) => seen.a.push(p));
  b.on('phase', (p) => seen.b.push(p));
  host.start();
  await w.until(() => a.phase === 'racing' && b.phase === 'racing');
  assert.deepEqual(seen.a.slice(0, 2), ['countdown', 'racing']);
  const view = a.update(w.now);
  assert.equal(view.karts.length, 3); // no bots
  assert.equal(view.me.name, 'Wave');
  assert.equal(view.laps, 1);
  assert.ok(view.time > -0.5 && view.time < 3);
  w.closeAll();
});

test('a guest input moves its kart on the host', async (t) => {
  const { w, host, guests } = await room(t, ['Waddles'], {});
  const [g] = guests;
  host.setOptions({ bots: false });
  host.start();
  // Guest plain-steers hard right with guidance off would be hard to see; use manual drive instead.
  g.setProfile({}); // no change, still fine
  await w.until(() => host.phase === 'racing');
  // Compare lane: a guided kart given full steer drifts toward a lane edge, neutral stays centred.
  g.setInput({ steer: 1, gas: 1 });
  for (let i = 0; i < 120; i++) await w.frame();
  const hostKart = host.update(w.now).karts.find((k) => k.id === g.myId);
  const idle = host.update(w.now).karts.find((k) => k.id === host.myId);
  assert.ok(hostKart.lat < idle.lat - 2, `steering right should move it right of the idle kart (${hostKart.lat} vs ${idle.lat})`);
  w.closeAll();
});

test('guests predict their own kart within a few metres of the host, and all finish in the same order', async (t) => {
  const { w, host, guests } = await room(t, ['Waddles', 'Peanut']);
  host.setOptions({ laps: 1 });
  await wait(); await wait();
  host.start();
  const [a, b] = guests;
  let worst = 0, raced = 0;
  await w.until(() => {
    if (host.phase === 'racing' && a.phase === 'racing') {
      const truth = host.update(w.now).karts.find((k) => k.id === a.myId);
      const mine = a.update(w.now).me;
      if (truth.v > 5) { worst = Math.max(worst, Math.hypot(truth.x - mine.x, truth.z - mine.z)); raced++; }
    }
    return host.phase === 'finished' && a.phase === 'finished' && b.phase === 'finished';
  });
  assert.ok(raced > 100);
  assert.ok(worst < 3, `own kart strayed ${worst.toFixed(2)} m from the host`);
  const order = (s) => s.update(w.now).karts.slice().sort((x, y) => x.place - y.place).map((k) => k.id).join();
  assert.equal(order(a), order(host));
  assert.equal(order(b), order(host));
  const finishTimes = (s) => s.update(w.now).karts.map((k) => k.finishTime);
  finishTimes(a).forEach((t, i) => assert.ok(Math.abs(t - finishTimes(host)[i]) < 0.001)); // snapshots round to 1 ms
  w.closeAll();
});

test('other karts are drawn smoothly between snapshots', async (t) => {
  const { w, host, guests } = await room(t, ['Waddles']);
  host.start();
  const [g] = guests;
  await w.until(() => g.phase === 'racing' && g.update(w.now).time > 3);
  let prev = null, biggest = 0;
  for (let i = 0; i < 60; i++) {
    await w.frame(16);
    const other = g.update(w.now).karts.find((k) => k.id === host.myId);
    if (prev) biggest = Math.max(biggest, Math.hypot(other.x - prev.x, other.z - prev.z));
    prev = { x: other.x, z: other.z };
  }
  assert.ok(biggest < 22 * 0.016 * 2.5, `jumped ${biggest} m in one frame`);
  w.closeAll();
});

test('a fifth player is refused', async (t) => {
  const { w, host } = await room(t, ['A', 'B', 'C']);
  assert.equal(host.lobby.players.length, MAX_PLAYERS);
  await assert.rejects(createSession({ mode: 'join', code: host.code, profile: prof('Late'), net }), /full/i);
  assert.equal(host.lobby.players.length, MAX_PLAYERS);
  w.closeAll();
});

test('joining a room that does not exist fails kindly', async () => {
  await assert.rejects(createSession({ mode: 'join', code: 'BCDF', profile: prof('X'), net: { kind: 'local', timeout: 100 } }), /Room not found/);
});

test('joining a race already under way is refused', async (t) => {
  const { w, host } = await room(t, ['A']);
  host.start();
  await assert.rejects(createSession({ mode: 'join', code: host.code, profile: prof('Late'), net }), /already started/i);
  w.closeAll();
});

test('a host code that is taken gets replaced', async () => {
  const code = makeRoomCode();
  const first = await createSession({ mode: 'host', code, profile: prof('One'), net });
  const second = await createSession({ mode: 'host', code, profile: prof('Two'), net });
  assert.notEqual(second.code, first.code);
  first.close(); second.close();
  await assert.rejects(async () => { const h = await openHost(code, net); try { await openHost(code, net); } finally { h.close(); } }, /in use/);
});

test('a guest leaving mid-race is replaced by a bot; the race still ends', async (t) => {
  const { w, host, guests } = await room(t, ['Waddles', 'Peanut']);
  host.setOptions({ laps: 1 });
  await wait(); await wait();
  host.start();
  const [a, b] = guests;
  await w.until(() => host.phase === 'racing');
  const notes = [];
  host.on('lobby', (n) => n && notes.push(n));
  const gone = a.myId;
  a.close();
  await w.until(() => host.lobby.players.length === 2);
  assert.deepEqual(notes, ['Waddles left']);
  assert.ok(host.update(w.now).karts.find((k) => k.id === gone).isBot);
  await w.until(() => host.phase === 'finished' && b.phase === 'finished');
  w.closeAll();
});

test('the host leaving closes the room for guests', async (t) => {
  const { w, host, guests } = await room(t);
  const reasons = [];
  guests.forEach((g) => g.on('closed', (r) => reasons.push(r)));
  host.close();
  await wait(); await wait();
  assert.equal(reasons.length, 2);
  assert.match(reasons[0], /host/i);
  w.closeAll();
});

test('back to the lobby, then a second race works', async (t) => {
  const { w, host, guests } = await room(t, ['Waddles']);
  const [g] = guests;
  host.setOptions({ laps: 1 });
  await wait(); await wait();
  host.start();
  await w.until(() => host.phase === 'finished' && g.phase === 'finished');
  host.toLobby();
  await w.until(() => g.phase === 'lobby');
  assert.equal(host.phase, 'lobby');
  assert.equal(g.lobby.players.length, 2);
  host.start();
  await w.until(() => g.phase === 'racing');
  const v = g.update(w.now);
  assert.ok(v.time > -0.5 && v.time < 5 && v.me && !v.me.finished);
  await w.until(() => host.phase === 'finished' && g.phase === 'finished');
  assert.equal(g.update(w.now).karts.filter((k) => k.finished).length >= 2, true);
  w.closeAll();
});

test('transport: guest and host exchange messages and leave cleanly', async () => {
  const code = makeRoomCode();
  const host = await openHost(code, net);
  const log = [];
  host.onJoin((id) => log.push('join'));
  host.onLeave((id) => log.push('leave'));
  host.onMessage((id, m) => { log.push(m.t); host.send(id, { t: 'pong' }); });
  const guest = await openGuest(code, net);
  const got = [];
  guest.onMessage((m) => got.push(m.t));
  guest.send({ t: 'ping' });
  await wait(); await wait();
  host.broadcast({ t: 'all' });
  await wait(); await wait();
  guest.close();
  await wait(); await wait();
  host.close();
  assert.deepEqual(log, ['join', 'ping', 'leave']);
  assert.deepEqual(got, ['pong', 'all']);
});
