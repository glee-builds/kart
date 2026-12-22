// Leaving a secret path must feel smooth: the kart comes back inside the road, near road pace,
// with no swerve or snap in the heading in the second either side of the exit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSIST } from '../src/config.js';
import { buildTrack, pointAt } from '../src/sim/track.js';
import { kartSpec, makeKart, stepKart } from '../src/sim/kart.js';
import { TRACKS } from '../src/tracks/index.js';

const dt = 1 / 60, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

for (const def of TRACKS) {
  const track = buildTrack(def);
  track.cuts.forEach((c, ci) => {
    test(`${def.id} secret path ${ci}: a smooth way back onto the road`, () => {
      const spec = kartSpec({ racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true }, 9);
      const k = makeKart('p', 0, track);
      let entered = false, exit = null, worstTurn = 0, exitLat = null, exitV = null, left = Infinity;
      for (let i = 0; i < 60 * 200; i++) {
        const t = i * dt, was = k.cut, h = k.h;
        stepKart(k, { steer: Math.max(-1, Math.min(1, (k.lane - c.side * 0.8) * 4)), gas: 1, brake: 0, use: 0 }, track, spec, dt);
        if (k.cut === ci) entered = true;
        if (entered && was === ci && k.cut < 0 && exit === null) { exit = t; exitLat = k.lat; exitV = k.v; }
        if (exit !== null && t - exit > 1) break;
        if (k.cut === ci) left = (c.length - k.cutT) / Math.max(1, k.v); // seconds until the exit
        if (entered && (left < 1 || exit !== null)) worstTurn = Math.max(worstTurn, Math.abs(wrap(k.h - h)) / dt);
      }
      assert.ok(exit !== null, 'the kart took the path and came out');
      assert.ok(Math.abs(exitLat) <= ASSIST.laneLimit * track.half + 0.2, `comes out inside the road (lat ${exitLat.toFixed(2)})`);
      assert.ok(exitV >= 0.8 * spec.maxSpeed, `comes out near road pace (${exitV.toFixed(1)} m/s)`);
      assert.ok(worstTurn < 1, `no snap in the heading (worst ${worstTurn.toFixed(2)} rad/s)`);
    });
  });
}

const savanna = TRACKS.find((t) => t.id === 'savanna-loop'), TICK = dt;

// Karts on a secret path: side by side, steerable, and never stacked on one line.
test('steering slides a kart across a secret path, inside its width, and it still leaves on the curve', async () => {
  const { PATH_HALF } = await import('../src/sim/kart.js');
  const track = buildTrack(savanna), c = track.cuts[0], sp = kartSpec({ kart: 'leaf' }, 3);
  const enter = () => {
    const k = makeKart('k', 0, track), p = pointAt(track, c.from - 4, c.side * track.half * 0.8);
    Object.assign(k, { x: p.x, z: p.z, h: p.h, s: c.from - 4, lat: c.side * track.half * 0.8, hint: p.i, prog: c.from - 4, v: 20 });
    return k;
  };
  const offset = (k) => (k.x - c.ax) * Math.cos(c.h) - (k.z - c.az) * Math.sin(c.h);
  const at = {};
  for (const steer of [-1, 1]) {
    const k = enter();
    let mid = null, worst = 0, left = false;
    for (let i = 0; i < 1500 && !left; i++) {
      const was = k.cut >= 0;
      stepKart(k, { gas: 1, steer }, track, sp, TICK);
      if (k.cut >= 0 && k.cutT > 25 && k.cutT < c.line) { mid ??= offset(k); worst = Math.max(worst, Math.abs(offset(k))); }
      left = was && k.cut < 0;
    }
    assert.ok(left, 'the kart comes back onto the road');
    assert.ok(worst <= PATH_HALF + 1e-6, `stays inside the path: ${worst}`);
    assert.ok(Math.abs(k.lat) < track.half, 'and is on the road after the exit');
    at[steer] = mid;
  }
  assert.ok(at[1] - at[-1] > PATH_HALF, `steering right ends right of steering left: ${at[-1]} ${at[1]}`);
});

test('two karts on the same secret path make room for each other without losing speed', async () => {
  const { createRace, stepRace } = await import('../src/sim/race.js');
  const track = buildTrack(savanna), c = track.cuts[0];
  const race = createRace(track, [{ id: 'a', racer: 'cheetah', kart: 'leaf' }, { id: 'b', racer: 'lion', kart: 'leaf' }], { laps: 3, seed: 1 });
  race.phase = 'racing'; race.time = 5;
  for (const [i, k] of race.karts.entries()) Object.assign(k, { cut: 0, cutT: 20, x: c.ax + Math.sin(c.h) * 20 + i * 0.01, z: c.az + Math.cos(c.h) * 20, h: c.h, v: c.speed, s: c.from + 10, prog: c.from + 10 });
  for (let i = 0; i < 90; i++) stepRace(race, { a: { gas: 1 }, b: { gas: 1 } }, TICK);
  const [a, b] = race.karts;
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2, `apart: ${Math.hypot(a.x - b.x, a.z - b.z)}`);
  assert.ok(Math.abs(a.v - c.speed) < 0.5 && Math.abs(b.v - c.speed) < 0.5, 'both keep the path pace');
  assert.ok(!race.events.some((e) => e.type === 'bump'));
});
