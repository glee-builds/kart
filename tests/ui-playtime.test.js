import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlaytime, DEFAULT_LIMIT, EXTRA } from '../src/ui/playtime.js';

const stub = (init) => {
  const m = new Map(init ? [['safarisprint.playtime.v1', init]] : []);
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m };
};

test('racing time counts down to the limit and no further', () => {
  const p = createPlaytime(stub(), () => 'd1');
  assert.equal(p.limit, DEFAULT_LIMIT);
  assert.equal(p.remaining(), DEFAULT_LIMIT * 60);
  p.add(60); p.add(0); p.add(-5); p.add(NaN);
  assert.equal(p.remaining(), DEFAULT_LIMIT * 60 - 60);
  assert.equal(p.usedMinutes(), 1);
  assert.equal(p.over(), false);
  p.add(DEFAULT_LIMIT * 60);
  assert.equal(p.remaining(), 0);
  assert.equal(p.over(), true);
});

test('a new day starts the count again and keeps the limit', () => {
  let day = 'd1';
  const s = stub();
  const p = createPlaytime(s, () => day);
  p.setLimit(10); p.add(10 * 60);
  assert.equal(p.over(), true);
  day = 'd2';
  assert.equal(p.over(), false);
  assert.equal(p.remaining(), 10 * 60);
  assert.equal(createPlaytime(s, () => 'd3').limit, 10);
});

test('time played is remembered within the day, across a restart', () => {
  const s = stub();
  const p = createPlaytime(s, () => 'd1');
  p.add(6); p.add(6);
  assert.equal(createPlaytime(s, () => 'd1').remaining(), DEFAULT_LIMIT * 60 - 12);
  assert.equal(createPlaytime(s, () => 'd2').remaining(), DEFAULT_LIMIT * 60);
});

test('no limit never runs out; only known limits are accepted', () => {
  const p = createPlaytime(stub(), () => 'd1');
  p.setLimit(0); p.add(99999);
  assert.equal(p.over(), false);
  assert.equal(p.remaining(), Infinity);
  p.setLimit(17); p.setLimit(100); p.setLimit('30');
  assert.equal(p.limit, 0);
  p.setLimit(30);
  assert.equal(p.limit, 30);
});

test('adding time gives five minutes from now, even after an overrun', () => {
  const p = createPlaytime(stub(), () => 'd1');
  p.add(DEFAULT_LIMIT * 60 + 90); // the last race ran past the limit
  assert.equal(p.over(), true);
  p.addTime();
  assert.equal(p.remaining(), EXTRA * 60);
  p.add(EXTRA * 60);
  assert.equal(p.over(), true);
  p.addTime(); p.addTime();
  assert.equal(p.remaining(), 2 * EXTRA * 60);
});

test('bad saved data and missing storage are survivable', () => {
  assert.equal(createPlaytime(stub('{nope'), () => 'd1').limit, DEFAULT_LIMIT);
  const odd = createPlaytime(stub('{"limit":999,"day":"d1","used":"x","extra":-4}'), () => 'd1');
  assert.equal(odd.limit, DEFAULT_LIMIT);
  assert.equal(odd.remaining(), DEFAULT_LIMIT * 60);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
  const p = createPlaytime(broken, () => 'd1');
  p.add(DEFAULT_LIMIT * 60);
  assert.equal(p.over(), true);
  assert.equal(createPlaytime(null, () => 'd1').over(), false);
});

test('the limit steps by five minutes from 5 to 90, then no limit, and stops at each end', () => {
  const p = createPlaytime(stub(), () => 'd1');
  assert.equal(EXTRA, 5);
  p.setLimit(10); p.stepLimit(1); assert.equal(p.limit, 15);
  for (let i = 0; i < 4; i++) p.stepLimit(-1);
  assert.equal(p.limit, 5);
  p.stepLimit(-1); assert.equal(p.limit, 5);
  for (let i = 0; i < 17; i++) p.stepLimit(1);
  assert.equal(p.limit, 90);
  p.stepLimit(1); assert.equal(p.limit, 0);
  p.stepLimit(1); assert.equal(p.limit, 0);
  p.stepLimit(-1); assert.equal(p.limit, 90);
});

test('a limit a parent set is kept; one that was only ever the default follows the default', () => {
  const s = stub();
  createPlaytime(s, () => 'd1').setLimit(45);
  assert.equal(createPlaytime(s, () => 'd1').limit, 45);
  // Saved by an earlier version, before any parent touched it: the old default of 20.
  const old = createPlaytime(stub('{"limit":20,"day":"d1","used":30,"extra":0}'), () => 'd1');
  assert.equal(old.limit, DEFAULT_LIMIT);
  assert.equal(old.remaining(), DEFAULT_LIMIT * 60 - 30);
});
