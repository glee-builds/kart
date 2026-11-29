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
