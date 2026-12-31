import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../src/sim/track.js';
import skyline from '../src/tracks/savanna-loop.js';
import { stepKart, makeKart, kartSpec } from '../src/sim/kart.js';
import { guide } from '../src/sim/assist.js';
import { TICK, ASSIST } from '../src/config.js';

const track = buildTrack(skyline);
const DT = TICK;
const spec = (o = {}) => ({ ...kartSpec({ kart: 'leaf' }, 3), ...o });

test('guided kart with zero input finishes 3 laps and never leaves the road', () => {
  const k = makeKart('a', 0, track), sp = spec({ assist: true, autoGas: true });
  let off = 0, t = 0;
  while (k.prog < 3 * track.length && t < 300) {
    stepKart(k, {}, track, sp, DT);
    if (Math.abs(k.lat) > track.half) off++;
    assert.ok(Number.isFinite(k.x) && Number.isFinite(k.z) && Number.isFinite(k.h));
    t += DT;
  }
  assert.equal(off, 0);
  assert.ok(k.prog >= 3 * track.length, 'finished');
  const lap = t / 3;
  assert.ok(lap > 53 && lap < 79, 'lap time ' + lap);
});

test('unguided kart holding gas stays inside the barrier and never goes NaN', () => {
  const k = makeKart('a', 0, track), sp = spec();
  const limit = track.half + sp.wallMargin + 0.01;
  for (let i = 0; i < 60 * 90; i++) {
    stepKart(k, { gas: 1 }, track, sp, DT);
    assert.ok(Number.isFinite(k.x + k.z + k.h + k.v));
    assert.ok(Math.abs(k.lat) <= limit, 'lat ' + k.lat);
  }
});

test('off the road the top speed drops', () => {
  const k = makeKart('a', 0, track), sp = spec();
  k.v = sp.maxSpeed;
  k.offroad = true;
  for (let i = 0; i < 120; i++) { k.offroad = true; stepKart(k, { gas: 1 }, track, sp, DT); }
  assert.ok(k.v <= sp.offroadMax + 0.5);
});

test('steer +1 turns right (heading decreases), steering wheel is smoothed', () => {
  const k = makeKart('a', 0, track), sp = spec();
  k.v = 15;
  const h0 = k.h;
  stepKart(k, { steer: 1, gas: 1 }, track, sp, DT);
  assert.ok(k.steer > 0 && k.steer < 1);
  for (let i = 0; i < 20; i++) stepKart(k, { steer: 1, gas: 1 }, track, sp, DT);
  assert.ok(k.h < h0);
});

test('braking from a standstill reverses, coasting slows down', () => {
  const k = makeKart('a', 0, track), sp = spec();
  k.prog = 5; // past the line (a kart still on the grid holds its place instead)
  for (let i = 0; i < 60; i++) stepKart(k, { brake: 1 }, track, sp, DT);
  assert.ok(k.v < -1 && k.v >= -sp.reverseMax - 1e-9);
  const c = makeKart('c', 0, track);
  c.v = 20;
  stepKart(c, {}, track, sp, DT);
  assert.ok(c.v < 20 && c.v > 19);
});

test('driving backwards across the line does not add laps', () => {
  const k = makeKart('a', 0, track), sp = spec();
  // Reverse from just past the line and back over it (a kart turns itself round after
  // TURN_AROUND seconds, so start close enough to get over the line first), then drive on.
  const i0 = track.dist.findIndex((d) => d >= 2);
  k.x = track.px[i0]; k.z = track.pz[i0]; k.hint = i0;
  k.h = Math.atan2(track.tx[i0], track.tz[i0]);
  k.prog = track.dist[i0]; k.s = track.dist[i0]; k.lap = 1;
  let maxLap = 1, minProg = k.prog;
  for (let i = 0; i < 60 * 12; i++) {
    stepKart(k, i < 60 * 3 ? { brake: 1 } : { gas: 1 }, track, sp, DT);
    maxLap = Math.max(maxLap, k.lap);
    minProg = Math.min(minProg, k.prog);
  }
  assert.ok(minProg < 0, 'went back over the line, prog ' + minProg);
  assert.equal(maxLap, 1);
  assert.equal(k.lap, 1);
});

test('boost pad gives a boost once per pass', () => {
  const k = makeKart('a', 0, track), sp = spec();
  const pad = skyline.boosts[0];
  const p = track.def.boosts[0].at * track.length;
  k.x = track.px[Math.round(p) - 8]; k.z = track.pz[Math.round(p) - 8];
  k.hint = Math.round(p) - 8; k.s = k.hint; k.prog = k.s;
  k.h = Math.atan2(track.tx[k.hint], track.tz[k.hint]);
  k.v = 15;
  let hits = 0;
  for (let i = 0; i < 90; i++) {
    const r = stepKart(k, { gas: 1 }, track, sp, DT);
    if (r.pad >= 0) hits++;
    if (i === 40) assert.ok(k.boost > 0.5);
  }
  assert.ok(pad);
  assert.equal(hits, 1);
});

test('effects: comet is fast, spin is slow but never a stop, timers count down', () => {
  const sp = spec({ assist: true, autoGas: true });
  const a = makeKart('a', 0, track);
  a.comet = 3;
  for (let i = 0; i < 60 * 2; i++) stepKart(a, {}, track, sp, DT);
  assert.ok(a.v > sp.maxSpeed + 3);
  assert.ok(a.comet < 1.1 && a.comet > 0.9);
  const b = makeKart('b', 0, track);
  b.v = sp.maxSpeed;
  b.spin = 5;
  const h0 = b.h;
  for (let i = 0; i < 60 * 2; i++) stepKart(b, { steer: 1 }, track, sp, DT);
  assert.ok(b.v > 5 && b.v < sp.maxSpeed * 0.6);
  assert.notEqual(b.h, h0); // steering still works
});

test('guidance recovers a kart facing backwards and one sitting on the barrier', () => {
  const sp = spec({ assist: true, autoGas: true });
  const back = makeKart('a', 0, track);
  back.x = track.px[300]; back.z = track.pz[300]; back.hint = 300; back.s = 300; back.prog = 300;
  back.h = Math.atan2(track.tx[300], track.tz[300]) + Math.PI;
  for (let i = 0; i < 60 * 15; i++) stepKart(back, {}, track, sp, DT);
  assert.ok(back.prog > 300 + 100, 'moving forward again ' + back.prog);

  const wall = makeKart('b', 0, track);
  const i0 = 200, lim = track.half + sp.wallMargin;
  wall.x = track.px[i0] + track.tz[i0] * lim; wall.z = track.pz[i0] - track.tx[i0] * lim;
  wall.hint = i0; wall.s = i0; wall.prog = i0;
  wall.h = Math.atan2(track.tz[i0], -track.tx[i0]); // facing straight into the wall
  for (let i = 0; i < 60 * 10; i++) stepKart(wall, {}, track, sp, DT);
  assert.ok(wall.prog > i0 + 60, 'got going ' + wall.prog);
  assert.ok(Math.abs(wall.lat) < track.half);
});

test('guide: steering right moves the target lane right and it stays put without input', () => {
  const k = makeKart('a', 0, track);
  k.lane = 0;
  guide(k, { steer: 1, gas: 1 }, track, 0.5);
  assert.ok(k.lane < 0, 'right = negative lane');
  const l = k.lane;
  guide(k, { steer: 0, gas: 1 }, track, 0.5);
  assert.equal(k.lane, l);
  for (let i = 0; i < 100; i++) guide(k, { steer: -1 }, track, 0.5);
  assert.ok(k.lane <= 0.62 + 1e-9);
});

test('stepKart leaves track and spec untouched', () => {
  const sp = spec({ assist: true });
  const before = JSON.stringify([sp, track.def, track.n, track.length, Array.from(track.px.slice(0, 50)), Array.from(track.curv.slice(0, 50))]);
  const k = makeKart('a', 0, track);
  for (let i = 0; i < 300; i++) stepKart(k, { steer: Math.sin(i / 20), gas: 1 }, track, sp, DT);
  assert.equal(JSON.stringify([sp, track.def, track.n, track.length, Array.from(track.px.slice(0, 50)), Array.from(track.curv.slice(0, 50))]), before);
});

test('guide: a player gets three quarters of the help and steers the rest; a computer racer gets it all', () => {
  const me = kartSpec({ kart: 'leaf', assist: true }, 3), cpu = kartSpec({ kart: 'leaf', isBot: true }, 3);
  assert.equal(me.help, 0.75);
  assert.equal(cpu.help, 1);
  const at = () => { const k = makeKart('a', 0, track); k.v = 15;
  k.lane = 0.5; return k; };
  const full = guide(at(), { steer: 0, gas: 1 }, track, 0, cpu).steer;
  assert.ok(Math.abs(full) > 0.01, 'the guide is turning toward its lane');
  assert.ok(Math.abs(guide(at(), { steer: 0, gas: 1 }, track, 0, me).steer - 0.75 * full) < 1e-9, 'hands off: three quarters of the guide');
  assert.ok(Math.abs(guide(at(), { steer: 1, gas: 1 }, track, 0, me).steer - Math.min(1, 0.75 * full + 0.25)) < 1e-9, 'the player adds the last quarter');
});

test('the guided steering level sets how much the guide steers; unknown levels get the usual share', () => {
  const help = (guide) => kartSpec({ kart: 'leaf', assist: true, guide }, 3).help;
  assert.deepEqual([help('low'), help('medium'), help('high')], [0.5, 0.75, 1]);
  assert.equal(help(undefined), ASSIST.playerHelp);
  assert.equal(help('toString'), ASSIST.playerHelp);
  assert.equal(kartSpec({ kart: 'leaf', isBot: true, guide: 'low' }, 3).help, 1);
});
