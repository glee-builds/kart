import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/net/session.js';
import { makeRoomCode } from '../src/net/protocol.js';
import { CUP, FIELD } from '../src/config.js';
import { TRACKS } from '../src/tracks/index.js';

const wait = () => new Promise((r) => setTimeout(r, 0));
const net = { kind: 'local', timeout: 300 };
const prof = (name) => ({ name, racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true });

function world() {
  const all = [];
  let now = 1000;
  return {
    add(s) { all.push(s); return s; },
    get now() { return now; },
    async frame(ms = 33) { now += ms; all.forEach((s) => s.update(now)); await wait(); await wait(); },
    async until(cond, max = 20000) { for (let i = 0; i < max; i++) { await this.frame(); if (cond()) return i; } throw new Error('condition not reached'); },
    closeAll() { all.forEach((s) => s.close()); },
  };
}

test('a cup runs one race on every track, scores by place, and ends in the lobby', async (t) => {
  const w = world();
  t.after(() => w.closeAll());
  const host = w.add(await createSession({ mode: 'host', code: makeRoomCode(), profile: prof('Host'), net }));
  const g = w.add(await createSession({ mode: 'join', code: host.code, profile: prof('Waddles'), net }));
  await wait();
  assert.equal(host.lobby.cup, null);
  host.setOptions({ trackId: TRACKS[1].id, laps: 1 });
  host.setOptions({ cup: true });
  const cup = host.lobby.cup;
  assert.deepEqual(cup.order, TRACKS.map((_, i) => TRACKS[(i + 1) % TRACKS.length].id)); // from the chosen track, wrapping round
  assert.equal(cup.of, TRACKS.length);
  assert.equal(host.lobby.trackId, TRACKS[1].id);
  host.setOptions({ trackId: TRACKS[2].id }); // ignored during a cup
  assert.equal(host.lobby.trackId, TRACKS[1].id);
  await wait(); await wait();
  assert.equal(g.lobby.cup.order.length, TRACKS.length);

  const totals = {}, trackSeq = [], bots = [];
  for (let round = 0; round < TRACKS.length; round++) {
    if (round === 0) host.start();
    await w.until(() => host.phase === 'finished' && g.phase === 'finished');
    await wait(); await wait();
    trackSeq.push(host.lobby.trackId);
    const places = host.update(w.now).karts.map((k) => [k.id, k.place]);
    const last = host.lobby.cup.last;
    assert.equal(Object.keys(last).length, FIELD, 'CPU racers score too');
    for (const [id, place] of places) {
      assert.equal(last[id], CUP.points[place - 1]);
      totals[id] = (totals[id] || 0) + last[id];
    }
    bots.push(places.map(([id]) => id).filter((id) => id.startsWith('bot')).join());
    assert.deepEqual(host.lobby.cup.points, totals);
    assert.deepEqual(g.lobby.cup.points, totals, 'guest sees the same points before the next race');
    assert.deepEqual(g.lobby.cup.last, last);
    assert.equal(g.lobby.cup.round, round);
    if (round < TRACKS.length - 1) {
      host.next();
      assert.equal(host.lobby.cup.round, round + 1);
      assert.equal(host.phase, 'countdown');
      await w.until(() => g.phase === 'racing' && g.lobby.trackId === host.lobby.trackId);
      assert.equal(g.update(w.now).me.id, g.myId);
    }
  }
  assert.deepEqual(trackSeq, cup.order);
  assert.equal(new Set(bots).size, 1, 'same CPU racers all cup');
  g.next(); // guests cannot advance
  assert.equal(host.phase, 'finished');
  host.next();
  assert.equal(host.phase, 'lobby');
  assert.equal(host.lobby.cup.done, true);
  await wait(); await wait();
  assert.equal(g.phase, 'lobby');
  assert.equal(g.lobby.cup.done, true);
  assert.deepEqual(JSON.parse(JSON.stringify(g.lobby.cup)), g.lobby.cup);
  assert.deepEqual(JSON.parse(JSON.stringify(host.lobby.cup)), host.lobby.cup);
  assert.deepEqual(g.lobby.cup.points, totals);

  // Starting from the lobby after a finished cup starts a fresh one.
  host.start();
  assert.equal(host.lobby.cup.done, false);
  assert.equal(host.lobby.cup.round, 0);
  assert.equal(host.lobby.trackId, cup.order[0]);
  assert.ok(Object.values(host.lobby.cup.points).every((p) => p === 0));
});

test('toLobby keeps the cup; a leaver keeps points; a new joiner starts at 0; cup off clears it', async (t) => {
  const w = world();
  t.after(() => w.closeAll());
  const host = w.add(await createSession({ mode: 'host', code: makeRoomCode(), profile: prof('Host'), net }));
  const a = w.add(await createSession({ mode: 'join', code: host.code, profile: prof('Waddles'), net }));
  await wait();
  host.setOptions({ cup: true, laps: 1 });
  host.start();
  await w.until(() => host.phase === 'finished' && a.phase === 'finished');
  const leaver = a.myId, pts = host.lobby.cup.points[leaver];
  host.toLobby();
  assert.equal(host.lobby.cup.round, 0);
  a.close();
  await w.until(() => host.lobby.players.length === 1, 50);
  assert.equal(host.lobby.cup.points[leaver], pts);
  const b = w.add(await createSession({ mode: 'join', code: host.code, profile: prof('Peanut'), net }));
  await wait();
  assert.ok(!host.lobby.cup.points[b.myId]);
  host.next(); // no race to advance from: nothing happens
  assert.equal(host.phase, 'lobby');
  host.setOptions({ cup: false });
  assert.equal(host.lobby.cup, null);
  await wait(); await wait();
  assert.equal(b.lobby.cup, null);
});
