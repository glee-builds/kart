import test from 'node:test';
import assert from 'node:assert/strict';
import { newCup, restartCup, seatCup, awardCup, advanceCup, cupTrackId, isLastRound } from '../src/net/cup.js';
import { createSession } from '../src/net/session.js';
import { makeRoomCode } from '../src/net/protocol.js';
import { CUP } from '../src/config.js';
import { TRACKS } from '../src/tracks/index.js';

const T = ['a', 'b', 'c'];

test('a new cup starts at the given track and wraps round', () => {
  assert.deepEqual(newCup(T, 'b'), { round: 0, of: 3, order: ['b', 'c', 'a'], points: {}, last: null, done: false });
  assert.deepEqual(newCup(T, 'a').order, T);
  assert.deepEqual(newCup(T, 'zzz').order, T, 'an unknown track starts at the first');
});

test('points go by place; CPU racers score; a place past the table scores 0', () => {
  const cup = newCup(T, 'a');
  const out = awardCup(cup, [{ id: 'p0', place: 2 }, { id: 'bot1', place: 1 }, { id: 'bot2', place: 4 }, { id: 'p1', place: 5 }], [10, 7, 5, 3]);
  assert.deepEqual(out.last, { p0: 7, bot1: 10, bot2: 3, p1: 0 });
  assert.deepEqual(out.points, out.last);
  assert.deepEqual(Object.keys(out.points), ['p0', 'bot1', 'bot2', 'p1']);
  assert.equal(cup.last, null, 'the input is not changed');
  assert.deepEqual(cup.points, {});
});

test('ties are not shared: equal places each get the full amount; a missing place gets 0', () => {
  const out = awardCup(newCup(T, 'a'), [{ id: 'x', place: 1 }, { id: 'y', place: 1 }, { id: 'z' }], [10, 7]);
  assert.deepEqual(out.last, { x: 10, y: 10, z: 0 });
});

test('points add up across races and last holds only the latest', () => {
  let cup = awardCup(newCup(T, 'a'), [{ id: 'x', place: 1 }, { id: 'y', place: 2 }], CUP.points);
  cup = awardCup(cup, [{ id: 'y', place: 1 }, { id: 'x', place: 3 }], CUP.points);
  assert.deepEqual(cup.points, { x: CUP.points[0] + CUP.points[2], y: CUP.points[1] + CUP.points[0] });
  assert.deepEqual(cup.last, { y: CUP.points[0], x: CUP.points[2] });
});

test('seating puts newcomers at 0 and keeps points already won', () => {
  const cup = seatCup({ ...newCup(T, 'a'), points: { x: 5 } }, ['x', 'y']);
  assert.deepEqual(cup.points, { x: 5, y: 0 });
});

test('the cup advances through every track in order, then is done', () => {
  let cup = newCup(T, 'c'); // c, a, b
  const seen = [cupTrackId(cup)];
  assert.equal(isLastRound(cup), false);
  for (let i = 0; i < 2; i++) {
    const step = advanceCup(cup);
    assert.equal(step.cup.done, false);
    assert.equal(cup.round, i, 'the input is not changed');
    cup = step.cup;
    seen.push(step.trackId);
    assert.equal(cupTrackId(cup), step.trackId);
  }
  assert.deepEqual(seen, ['c', 'a', 'b']);
  assert.equal(isLastRound(cup), true);
  const end = advanceCup(cup);
  assert.equal(end.trackId, null);
  assert.equal(end.cup.done, true);
  assert.equal(end.cup.round, 2);
});

test('restarting keeps the order and clears the scores', () => {
  const done = { ...awardCup(newCup(T, 'b'), [{ id: 'x', place: 1 }], CUP.points), round: 2, done: true };
  assert.deepEqual(restartCup(done), newCup(T, 'b'));
});

// A real host session, driven the old way, against the pure functions fed the same results.
const wait = () => new Promise((r) => setTimeout(r, 0));
test('a session cup ends with the totals the pure functions give', async (t) => {
  const net = { kind: 'local', timeout: 300 };
  const host = await createSession({ mode: 'host', code: makeRoomCode(), profile: { name: 'Host', racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true }, net });
  t.after(() => host.close());
  let now = 1000;
  const frame = async () => { now += 33; host.update(now); await wait(); };
  host.setOptions({ trackId: TRACKS[1].id, laps: 1 });
  host.setOptions({ cup: true });
  let model = newCup(TRACKS.map((x) => x.id), TRACKS[1].id);
  assert.deepEqual(host.lobby.cup, model);
  const ref = host.lobby.cup; // the lobby keeps one cup object for the whole cup
  host.start();
  for (let round = 0; round < TRACKS.length; round++) {
    model = seatCup(model, host.update(now).karts.map((k) => k.id));
    for (let i = 0; host.phase !== 'finished'; i++) { assert.ok(i < 20000, 'race never finished'); await frame(); }
    model = awardCup(model, host.update(now).karts.map((k) => ({ id: k.id, place: k.place })), CUP.points);
    assert.deepEqual(host.lobby.cup, model);
    if (round < TRACKS.length - 1) {
      const step = advanceCup(model);
      model = step.cup;
      host.next();
      assert.equal(host.lobby.trackId, step.trackId);
    } else {
      model = advanceCup(model).cup;
      host.next();
    }
    assert.deepEqual(host.lobby.cup, model);
  }
  assert.equal(host.lobby.cup, ref);
  assert.equal(host.lobby.cup.done, true);
  assert.equal(host.phase, 'lobby');
});
