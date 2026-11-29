import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/net/session.js';
import { openGuest } from '../src/net/transport.js';
import { makeRoomCode } from '../src/net/protocol.js';

const wait = () => new Promise((r) => setTimeout(r, 0));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const prof = (name) => ({ name, racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true });
// Each guest gets its own net object, so a test can block that guest alone.
const mkNet = () => ({ kind: 'local', timeout: 300, backoff: 10 });

// A fake clock shared by every session; `frame` is one animation frame for all (or only `who`).
function world() {
  const all = [];
  let now = 1000;
  return {
    add(s) { all.push(s); return s; },
    get now() { return now; },
    async frame(ms = 33, who = all) {
      now += ms;
      who.forEach((s) => s.update(now));
      await wait(); await wait();
    },
    async until(cond, max = 20000, who) {
      for (let i = 0; i < max; i++) { await this.frame(33, who); if (cond()) return i; }
      throw new Error('condition not reached');
    },
    closeAll() { all.forEach((s) => s.close()); },
  };
}

async function room(t, names = ['Waddles', 'Peanut']) {
  const w = world();
  t.after(() => w.closeAll());
  const host = w.add(await createSession({ mode: 'host', code: makeRoomCode(), profile: prof('Host'), net: mkNet() }));
  const nets = [], guests = [];
  for (const name of names) {
    const net = mkNet();
    nets.push(net);
    guests.push(w.add(await createSession({ mode: 'join', code: host.code, profile: prof(name), net })));
  }
  await wait();
  return { w, host, guests, nets };
}

test('a guest notices a silent host after 2 s, freezes, and recovers when snapshots return', async (t) => {
  const { w, host, guests } = await room(t, ['Waddles']);
  const [g] = guests;
  host.setOptions({ bots: false });
  host.start();
  await w.until(() => g.phase === 'racing' && g.update(w.now).time > 1);
  const states = [];
  g.on('link', (s) => states.push(s));
  assert.equal(g.link, 'ok');
  assert.equal(host.link, 'ok');
  // The host's screen sleeps: only the guest keeps running frames.
  await w.until(() => g.link === 'stalled', 200, [g]);
  const frozen = g.update(w.now).time, x = g.update(w.now).me.x;
  for (let i = 0; i < 90; i++) await w.frame(33, [g]);
  assert.ok(Math.abs(g.update(w.now).time - frozen) < 1e-6, 'view time holds still');
  assert.equal(g.update(w.now).me.x, x, 'own kart is not predicted away');
  // The host wakes up.
  await w.until(() => g.link === 'ok', 200);
  assert.deepEqual(states, ['stalled', 'ok']);
  const before = g.update(w.now).time;
  for (let i = 0; i < 30; i++) await w.frame();
  assert.ok(g.update(w.now).time > before + 0.5, 'time runs again');
});

test('a host that was away for a long time resumes the race where it stopped', async (t) => {
  const { w, host } = await room(t, []);
  host.start();
  await w.until(() => host.phase === 'racing');
  const t0 = host.update(w.now).time;
  await w.frame(60 * 1000, [host]); // one frame, a minute later
  const t1 = host.update(w.now).time;
  assert.ok(t1 - t0 < 0.1, `host simulated ${t1 - t0} s of a 60 s gap`);
  await w.frame(33, [host]);
  assert.ok(host.update(w.now).time - t0 < 0.3);
});

// Drop a guest, drive some frames, and return the pieces.
async function dropped(t) {
  const r = await room(t, ['Waddles', 'Peanut']);
  const { w, host, guests, nets } = r;
  host.setOptions({ laps: 1 });
  await wait(); await wait();
  host.start();
  await w.until(() => host.phase === 'racing' && guests.every((g) => g.phase === 'racing'));
  return r;
}

test('a guest whose connection drops gets the same seat back: same id, same kart, CPU driver stops', async (t) => {
  const { w, host, guests, nets } = await dropped(t);
  const [a, b] = guests;
  const id = a.myId;
  const notes = [];
  host.on('lobby', (n) => n && notes.push(n));
  const links = [];
  a.on('link', (s) => links.push(s));
  nets[0].blocked = true;
  a.cutLink();
  assert.equal(a.link, 'reconnecting');
  await w.until(() => host.update(w.now).karts.find((k) => k.id === id).isBot, 50);
  assert.equal(host.lobby.players.length, 3, 'seat is held');
  assert.equal(host.lobby.players.find((p) => p.id === id).away, true);
  for (let i = 0; i < 60; i++) await w.frame();
  const progress = host.update(w.now).karts.find((k) => k.id === id).prog;
  assert.ok(progress > 0, 'the CPU driver keeps the kart moving');
  nets[0].blocked = false;
  await w.until(() => a.link === 'ok', 2000);
  assert.deepEqual(links, ['reconnecting', 'ok']);
  assert.equal(a.myId, id);
  assert.equal(host.lobby.players.length, 3);
  assert.equal(host.lobby.players.find((p) => p.id === id).away, undefined);
  assert.ok(notes.includes('Waddles lost connection') && notes.includes('Waddles is back'));
  const kart = host.update(w.now).karts.find((k) => k.id === id);
  assert.equal(kart.isBot, false);
  assert.equal(kart.name, 'Waddles');
  assert.equal(kart.kartId, 'leaf');
  assert.equal(a.phase, 'racing');
  // The kart is the guest's again: its steering reaches the host, and the race finishes for everyone.
  a.setInput({ steer: 1, gas: 1 });
  await w.until(() => host.phase === 'finished' && a.phase === 'finished' && b.phase === 'finished');
  assert.equal(a.update(w.now).me.id, id);
});

test('a guest back in the lobby after a drop keeps its seat too', async (t) => {
  const { w, host, guests, nets } = await room(t, ['Waddles']);
  const [a] = guests, id = a.myId;
  nets[0].blocked = true;
  a.cutLink();
  await w.until(() => host.lobby.players.find((p) => p.id === id)?.away === true, 50);
  nets[0].blocked = false;
  await w.until(() => a.link === 'ok', 2000);
  assert.equal(a.myId, id);
  assert.equal(host.lobby.players.length, 2);
  assert.equal(a.phase, 'lobby');
});

test('a rejoin after the 30 s window is a new join', async (t) => {
  const { w, host, guests, nets } = await room(t, ['Waddles']);
  const [a] = guests, old = a.myId;
  nets[0].blocked = true;
  a.cutLink();
  const notes = [];
  host.on('lobby', (n) => n && notes.push(n));
  await w.until(() => notes.includes('Waddles lost connection'), 50);
  await w.until(() => notes.includes('Waddles left'), 2000, [host]); // 30 s of host time
  assert.equal(host.lobby.players.length, 1);
  nets[0].blocked = false;
  await w.until(() => a.link === 'ok', 2000);
  assert.notEqual(a.myId, old);
  assert.equal(host.lobby.players.length, 2);
  assert.equal(host.lobby.players[1].id, a.myId);
});

test('a rejoin during a race after the window is refused and the guest gives up', async (t) => {
  const { w, host, guests, nets } = await dropped(t);
  const [a] = guests;
  const reasons = [];
  a.on('closed', (r) => reasons.push(r));
  nets[0].blocked = true;
  a.cutLink();
  await w.until(() => host.lobby.players.length === 2, 2000, [host]);
  nets[0].blocked = false;
  await w.until(() => reasons.length > 0, 2000);
  assert.match(reasons[0], /already started/i);
});

test('a hello with the wrong token is a new join, not a takeover', async (t) => {
  const { w, host, guests, nets } = await room(t, ['Waddles']);
  const [a] = guests, id = a.myId;
  nets[0].blocked = true;
  a.cutLink();
  await w.until(() => host.lobby.players.find((p) => p.id === id)?.away === true, 50);
  const raw = await openGuest(host.code, mkNet());
  const got = [];
  raw.onMessage((m) => got.push(m));
  raw.send({ t: 'hello', profile: prof('Thief'), id, token: 'not-the-right-secret' });
  await wait(); await wait();
  const welcome = got.find((m) => m.t === 'welcome');
  assert.ok(welcome && welcome.id !== id);
  assert.equal(host.lobby.players.find((p) => p.id === id).away, true);
  raw.close();
});

test('a guest that leaves on purpose frees the seat at once', async (t) => {
  const { w, host, guests } = await dropped(t);
  const [a] = guests, id = a.myId;
  const notes = [];
  host.on('lobby', (n) => n && notes.push(n));
  a.close();
  await w.until(() => host.lobby.players.length === 2, 50);
  assert.deepEqual(notes, ['Waddles left']);
  assert.ok(host.update(w.now).karts.find((k) => k.id === id).isBot);
});

test('a guest that cannot get back in within the time gives up with closed', async (t) => {
  const { w, guests, nets } = await room(t, ['Waddles']);
  const [a] = guests;
  nets[0].rejoinMs = 150;
  const reasons = [];
  a.on('closed', (r) => reasons.push(r));
  nets[0].blocked = true;
  a.cutLink();
  assert.equal(a.link, 'reconnecting');
  await sleep(400);
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /connection/i);
});

test('when the host closes the room a guest does not try to rejoin', async (t) => {
  const { host, guests } = await room(t, ['Waddles']);
  const reasons = [];
  guests[0].on('closed', (r) => reasons.push(r));
  host.close();
  await wait(); await wait();
  assert.equal(reasons.length, 1);
  assert.notEqual(guests[0].link, 'reconnecting');
});
