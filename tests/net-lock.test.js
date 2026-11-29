import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/net/session.js';
import { openGuest } from '../src/net/transport.js';
import { makeRoomCode, cleanLobby } from '../src/net/protocol.js';

const wait = () => new Promise((r) => setTimeout(r, 0));
const prof = (name) => ({ name, racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true });
const mkNet = () => ({ kind: 'local', timeout: 300, backoff: 10 });
const ids = (s) => s.lobby.players.map((p) => p.id);

async function open(t) {
  const host = await createSession({ mode: 'host', code: makeRoomCode(), profile: prof('Host'), net: mkNet() });
  t.after(() => host.close());
  const join = async (name, net = mkNet()) => {
    const g = await createSession({ mode: 'join', code: host.code, profile: prof(name), net });
    t.after(() => g.close());
    await wait();
    return g;
  };
  return { host, join };
}

test('unlocked by default: a guest joins', async (t) => {
  const { host, join } = await open(t);
  assert.equal(host.lobby.locked, false);
  const g = await join('Ann');
  assert.equal(host.lobby.players.length, 2);
  assert.equal(g.lobby.locked, false);
});

test('locked: a new guest is refused and the players stay the same', async (t) => {
  const { host, join } = await open(t);
  host.setOptions({ locked: true });
  const before = ids(host);
  await assert.rejects(join('Bea'), /That room is locked\./);
  assert.deepEqual(ids(host), before);
});

test('a guest already inside stays in and sees locked: true', async (t) => {
  const { host, join } = await open(t);
  const g = await join('Ann');
  host.setOptions({ locked: true });
  await wait(); await wait();
  assert.equal(g.lobby.locked, true);
  assert.equal(host.lobby.players.length, 2);
  host.setOptions({ bots: false }); // the lock stays as set
  assert.equal(host.lobby.locked, true);
});

test('a dropped guest rejoins with its token while locked', async (t) => {
  const { host, join } = await open(t);
  const net = mkNet();
  const g = await join('Ann', net);
  const id = g.myId;
  host.setOptions({ locked: true });
  let now = 1000;
  const frame = async () => { now += 33; g.update(now); host.update(now); await wait(); await wait(); };
  net.blocked = true; // the link drops without a bye
  g.cutLink();
  for (let i = 0; i < 50 && !host.lobby.players.find((p) => p.id === id)?.away; i++) await frame();
  assert.equal(host.lobby.players.find((p) => p.id === id).away, true);
  net.blocked = false;
  for (let i = 0; i < 2000 && g.link !== 'ok'; i++) await frame();
  assert.equal(g.link, 'ok');
  assert.equal(g.myId, id);
  assert.equal(host.lobby.players.length, 2);
  assert.equal(host.lobby.locked, true);
});

test('unlocking lets a new guest in again', async (t) => {
  const { host, join } = await open(t);
  host.setOptions({ locked: true });
  await assert.rejects(join('Bea'), /locked/);
  host.setOptions({ locked: false });
  await join('Bea');
  assert.equal(host.lobby.players.length, 2);
});

test('cleanLobby keeps locked only for boolean true', () => {
  const base = { players: [], trackId: 'x', laps: 3 };
  assert.equal(cleanLobby({ ...base, locked: true }).locked, true);
  assert.equal(cleanLobby({ ...base, locked: 'yes' }).locked, false);
  assert.equal(cleanLobby({ ...base, locked: 1 }).locked, false);
  assert.equal(cleanLobby(base).locked, false);
});
