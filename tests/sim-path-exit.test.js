// Leaving a secret path must feel smooth: the kart comes back inside the road, near road pace,
// with no swerve or snap in the heading in the second either side of the exit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSIST } from '../src/config.js';
import { buildTrack } from '../src/sim/track.js';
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
