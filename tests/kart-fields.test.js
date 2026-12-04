import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../src/sim/track.js';
import savanna from '../src/tracks/savanna-loop.js';
import { makeKart, stepKart, kartSpec, TIMER_KEYS } from '../src/sim/kart.js';
import { KART_FIELDS } from '../src/net/protocol.js';
import { TIMERS } from '../src/net/session.js';
import { TICK } from '../src/config.js';

const track = buildTrack(savanna);
// The one timer the host keeps to itself: after a hit it only matters where the hit is judged.
const NOT_SENT = ['safe'];

test('every kart timer except the ones kept on the host is sent on the wire', () => {
  for (const t of TIMER_KEYS) assert.equal(KART_FIELDS.includes(t), !NOT_SENT.includes(t), `${t} on the wire`);
});

test('every wire field is a property of a fresh kart', () => {
  const kart = makeKart('a', 0, track);
  for (const f of KART_FIELDS) assert.ok(f in kart, `${f} missing from makeKart`);
});

test('the guest timers are the timer keys the host sends', () => {
  assert.ok(TIMERS.length > 0);
  for (const t of TIMERS) assert.ok(TIMER_KEYS.includes(t) && KART_FIELDS.includes(t));
  assert.deepEqual(TIMER_KEYS.filter((t) => !TIMERS.includes(t)), NOT_SENT);
});

test('every timer starts at 0 and counts down to 0 in stepKart', () => {
  const kart = makeKart('a', 0, track);
  for (const t of TIMER_KEYS) assert.equal(kart[t], 0, `${t} starts at 0`);
  for (const t of TIMER_KEYS) kart[t] = 0.05;
  stepKart(kart, { gas: true }, track, kartSpec({ kart: 'leaf' }, 3), TICK * 10);
  // Landing from the air grants a boost, so that one is the only timer allowed to be topped up again.
  for (const t of TIMER_KEYS.filter((k) => k !== 'boost')) assert.equal(kart[t], 0, `${t} counted down`);
});

test('fruit and trick are on the wire, then slide and charge as the last two fields, and all start at 0', () => {
  assert.deepEqual(KART_FIELDS.slice(-6, -2), ['fruit', 'trick', 'slide', 'charge']); // ride and rideT came after (Round C)
  const kart = makeKart('a', 0, track);
  assert.equal(kart.fruit, 0);
  assert.equal(kart.trick, 0);
  assert.equal(kart.slide, 0);
  assert.equal(kart.charge, 0);
  assert.ok(!KART_FIELDS.includes('slideGap'), 'the slide grace timer stays on the host');
  assert.ok(!KART_FIELDS.includes('bk'), 'the brake memory stays on the host');
});
