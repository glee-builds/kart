import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecords, standings, trophyFor } from '../src/ui/records.js';

const stub = (init) => {
  const m = new Map(init ? [['safarisprint.records.v1', init]] : []);
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m };
};

test('first finish counts as a best; slower ones do not', () => {
  const r = createRecords(stub());
  assert.deepEqual(r.record({ trackId: 'a', finished: true, time: 80, lap: 26, place: 3 }), { time: true, lap: true, place: true });
  assert.deepEqual(r.record({ trackId: 'a', finished: true, time: 85, lap: 27, place: 3 }), { time: false, lap: false, place: false });
  assert.deepEqual(r.record({ trackId: 'a', finished: true, time: 78, lap: 28, place: 1 }), { time: true, lap: false, place: true });
  assert.deepEqual(r.get('a'), { time: 78, lap: 26, place: 1 });
  assert.equal(r.get('b'), null);
});

test('unfinished or bad results are ignored', () => {
  const r = createRecords(stub());
  assert.deepEqual(r.record({ trackId: 'a', finished: false, time: 80, lap: 26, place: 1 }), { time: false, lap: false, place: false });
  assert.deepEqual(r.record({ trackId: 'a', finished: true, time: NaN, lap: 26, place: 1 }), { time: false, lap: false, place: false });
  assert.deepEqual(r.record({ finished: true, time: 80 }), { time: false, lap: false, place: false });
  assert.equal(r.get('a'), null);
});

test('a missing lap time still records the race time', () => {
  const r = createRecords(stub());
  assert.deepEqual(r.record({ trackId: 'a', finished: true, time: 80, place: 2 }), { time: true, lap: false, place: true });
  assert.deepEqual(r.get('a'), { time: 80, lap: null, place: 2 });
});

test('records persist and cups count', () => {
  const s = stub();
  const r = createRecords(s);
  r.record({ trackId: 'a', finished: true, time: 80, lap: 26, place: 2 });
  r.cupWon(); r.cupWon();
  const again = createRecords(s);
  assert.deepEqual(again.get('a'), { time: 80, lap: 26, place: 2 });
  assert.equal(again.cups, 2);
});

test('bad saved data and missing storage are survivable', () => {
  assert.equal(createRecords(stub('{nope')).cups, 0);
  assert.equal(createRecords(stub('{"cups":-3,"tracks":{"a":{"time":"x","place":0},"b":5}}')).get('a').time, null);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
  const r = createRecords(broken);
  assert.equal(r.record({ trackId: 'a', finished: true, time: 70, place: 1 }).time, true);
  assert.equal(r.get('a').time, 70);
  const none = createRecords(null);
  assert.equal(none.cupWon(), 1);
});

test('trophies by place', () => {
  assert.deepEqual([1, 2, 3, 4].map(trophyFor), ['gold', 'silver', 'bronze', null]);
});

test('standings sort by points, break ties by last race, and include every racer', () => {
  const roster = [{ id: 'me', name: 'Me' }, { id: 'b1', name: 'B1' }, { id: 'b2', name: 'B2' }, { id: 'b3', name: 'B3' }];
  const s = standings({ points: { me: 17, b1: 17, b2: 10, b3: 3 }, last: { me: 7, b1: 10, b2: 5, b3: 3 } }, roster);
  assert.deepEqual(s.map((r) => r.id), ['b1', 'me', 'b2', 'b3']);
  assert.deepEqual(s.map((r) => r.rank), [1, 2, 3, 4]);
  assert.equal(s[0].gained, 10);
  assert.equal(s[0].name, 'B1');
});

test('standings work with no roster, no last race and missing points', () => {
  const s = standings({ points: { x: 5, y: 8 }, last: null });
  assert.deepEqual(s.map((r) => r.id), ['y', 'x']);
  assert.equal(s[0].gained, 0);
  assert.deepEqual(standings(null, [{ id: 'q' }]).map((r) => r.points), [0]);
});

test('best times do not mix speed classes', () => {
  const r = createRecords(stub());
  r.record({ trackId: 'a', speed: 'stroll', finished: true, time: 100, lap: 33, place: 2 });
  r.record({ trackId: 'a', speed: 'gallop', finished: true, time: 80, lap: 26, place: 1 });
  r.record({ trackId: 'a', speed: 'stampede', finished: true, time: 60, lap: 20, place: 3 });
  assert.deepEqual(r.get('a', 'stroll'), { time: 100, lap: 33, place: 2 });
  assert.deepEqual(r.get('a', 'gallop'), { time: 80, lap: 26, place: 1 });
  assert.deepEqual(r.get('a', 'stampede'), { time: 60, lap: 20, place: 3 });
  // a slower race in one class beats nothing there, even though it is faster than another class's best
  assert.deepEqual(r.record({ trackId: 'a', speed: 'stroll', finished: true, time: 105, lap: 35, place: 4 }), { time: false, lap: false, place: false });
  assert.equal(r.get('b', 'stroll'), null);
});

test('a missing or unknown speed is the gallop record', () => {
  const r = createRecords(stub());
  r.record({ trackId: 'a', finished: true, time: 80, lap: 26, place: 2 });
  assert.equal(r.get('a').time, 80);
  assert.equal(r.get('a', 'gallop').time, 80);
  assert.equal(r.get('a', 'nonsense').time, 80);
  assert.equal(r.get('a', 'stroll'), null);
  r.record({ trackId: 'a', speed: 'warp', finished: true, time: 70, place: 1 });
  assert.equal(r.get('a', 'gallop').time, 70);
});

test('records saved before speed classes are kept as the gallop records', () => {
  const old = JSON.stringify({ tracks: { a: { time: 81.5, lap: 27, place: 2 } }, cups: 3 });
  const s = stub(old);
  const r = createRecords(s);
  assert.deepEqual(r.get('a', 'gallop'), { time: 81.5, lap: 27, place: 2 });
  assert.equal(r.get('a', 'stroll'), null);
  assert.equal(r.cups, 3);
  r.record({ trackId: 'a', speed: 'stroll', finished: true, time: 99, place: 1 });
  const saved = JSON.parse(s.m.get('safarisprint.records.v1'));
  assert.deepEqual(saved.tracks.a, { time: 81.5, lap: 27, place: 2 }); // the old place and shape are unchanged
  assert.equal(saved.cups, 3);
  const again = createRecords(s);
  assert.equal(again.get('a', 'stroll').time, 99);
  assert.equal(again.get('a').time, 81.5);
});

test('standings list eight racers', () => {
  const roster = Array.from({ length: 8 }, (_, i) => ({ id: 'k' + i, name: 'K' + i }));
  const points = Object.fromEntries(roster.map((r, i) => [r.id, 10 - i]));
  const s = standings({ points, last: null }, roster);
  assert.equal(s.length, 8);
  assert.deepEqual(s.map((r) => r.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('trophies counts records with a best place of 1st to 3rd, across speed classes', () => {
  const r = createRecords(stub());
  assert.equal(r.trophies(), 0);
  r.record({ trackId: 'a', finished: true, time: 80, place: 4 });
  assert.equal(r.trophies(), 0, '4th is not a trophy');
  r.record({ trackId: 'a', finished: true, time: 79, place: 3 });
  r.record({ trackId: 'a', finished: true, time: 78, place: 1 });
  assert.equal(r.trophies(), 1, 'one track, one trophy, however many times');
  r.record({ trackId: 'b', finished: true, time: 90, place: 2 });
  r.record({ trackId: 'a', speed: 'stampede', finished: true, time: 70, place: 2 });
  assert.equal(r.trophies(), 3, 'the same track in another class counts again');
  assert.equal(createRecords(stub(JSON.stringify({ tracks: { a: { time: 5, place: 1 }, b: { time: 5, place: 9 } }, speeds: { stroll: { tracks: { a: { time: 5, place: 3 } } } } }))).trophies(), 2, 'counted from saved data');
});

test('a new layout drops the old best time and lap but keeps the place and its trophy', () => {
  const old = JSON.stringify({ tracks: { a: { time: 81.5, lap: 27, place: 2 }, b: { time: 90, lap: 30, place: 5 } }, speeds: { stroll: { tracks: { a: { time: 99, lap: 33, place: 1 } } } }, cups: 1 });
  const s = stub(old);
  const r = createRecords(s, { a: 2 });
  assert.deepEqual(r.get('a'), { time: null, lap: null, place: 2 });
  assert.deepEqual(r.get('a', 'stroll'), { time: null, lap: null, place: 1 });
  assert.deepEqual(r.get('b'), { time: 90, lap: 30, place: 5 }, 'a track on its first layout is untouched');
  assert.equal(r.trophies(), 2);
  // a slower time than the old one is now the best, and a worse place does not replace the old one
  assert.deepEqual(r.record({ trackId: 'a', finished: true, time: 120, lap: 40, place: 4 }), { time: true, lap: true, place: false });
  assert.deepEqual(r.get('a'), { time: 120, lap: 40, place: 2 });
  const saved = JSON.parse(s.m.get('safarisprint.records.v1'));
  assert.deepEqual(saved.tracks.a, { time: 120, lap: 40, place: 2, layout: 2 });
  assert.deepEqual(saved.tracks.b, { time: 90, lap: 30, place: 5 });
  // loaded again on the same layout, the new time stays; on a later layout it goes
  assert.equal(createRecords(s, { a: 2 }).get('a').time, 120);
  assert.equal(createRecords(s, { a: 3 }).get('a').time, null);
  assert.equal(createRecords(s, { a: 3 }).get('a').place, 2);
});

test('a first record on a track with a layout number saves that number', () => {
  const s = stub();
  createRecords(s, { a: 2 }).record({ trackId: 'a', speed: 'stampede', finished: true, time: 70, place: 1 });
  assert.deepEqual(JSON.parse(s.m.get('safarisprint.records.v1')).speeds.stampede.tracks.a, { time: 70, lap: null, place: 1, layout: 2 });
});

test('races and wins are counted for finished races only, and persist', () => {
  const s = stub();
  const r = createRecords(s);
  assert.deepEqual([r.races, r.wins], [0, 0]);
  r.record({ trackId: 'a', finished: true, time: 80, place: 1 });
  r.record({ trackId: 'a', finished: true, time: 90, place: 4 });
  r.record({ trackId: 'a', finished: false, time: 70, place: 1 });
  assert.deepEqual([r.races, r.wins], [2, 1]);
  const again = createRecords(s);
  assert.deepEqual([again.races, again.wins], [2, 1]);
  assert.deepEqual([createRecords(stub('{"races":-2,"wins":"x"}')).races, createRecords(stub('{"races":-2,"wins":"x"}')).wins], [0, 0]);
});
