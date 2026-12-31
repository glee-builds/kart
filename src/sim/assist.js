// Guided steering. The kart follows the road by itself; the player's steer
// only slides a target lane left or right. Lane uses the same convention as
// the boost pads: -1 is the right edge, +1 the left edge.
import { PHYS, ASSIST, FRUIT } from '../config.js';
import { pointAt } from './track.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Returns the input to feed stepKart. Mutates only kart.lane.
// `spec` is the kart's spec: its pace (speed class) scales the corner speed.
export function guide(kart, input, track, dt, spec = {}) {
  // Steering right (+1) moves the lane right, which is a smaller lane value.
  const rate = kart.isBot ? ASSIST.laneRate : ASSIST.playerLaneRate;
  kart.lane = clamp(kart.lane - input.steer * rate * dt, -ASSIST.laneLimit, ASSIST.laneLimit);

  // Pure pursuit: aim at a point a little way down the road, in our lane.
  const v = Math.max(kart.v, 0);
  const look = Math.max(ASSIST.minLook, v * ASSIST.lookahead);
  const lane = kart.dodge ?? kart.lane; // an animal crossing ahead overrides the lane for a moment
  const aim = pointAt(track, kart.s + look, lane * track.half);
  const dx = aim.x - kart.x, dz = aim.z - kart.z;
  const err = wrap(Math.atan2(dx, dz) - kart.h); // > 0: aim point is to the left
  const dist = Math.hypot(dx, dz) || 1;

  // Turn rate the arc needs, as a fraction of the kart's turn rate. When the
  // aim point is far off to the side (wrong way, or against a barrier) just
  // turn as hard as possible toward it.
  const grip = 0.2 + 0.8 * Math.min(1, v / 5);
  let steer;
  if (Math.abs(err) > 1) steer = -Math.sign(err);
  else {
    steer = clamp((-v * 2 * Math.sin(err)) / dist / (PHYS.turnRate * grip), -1, 1);
    // A player gets only part of the help: the guide turns the wheel `help` of the way and the player's own
    // steering makes up the rest, so bends need a little steering. Facing the wrong way (above) still gets full help.
    const help = spec.help ?? 1;
    if (help < 1) steer = clamp(help * steer + (1 - help) * (input.steer || 0), -1, 1);
  }

  // Ease off for tight corners ahead (not while boosted or airborne: that would fight them).
  let gas = input.gas ? 1 : 0, brake = input.brake ? 1 : 0;
  if (brake) gas = 0;
  if (!(kart.boost > 0 || kart.comet > 0 || kart.air > 0)) {
    const bend = Math.max(Math.abs(aim.curv), Math.abs(pointAt(track, kart.s + look * 2, 0).curv));
    // Fruit raises the ceiling too, or a guided kart could never use what it picked up.
    const target = PHYS.maxSpeed * (spec.pace ?? 1) * (1 + FRUIT.speed * (kart.fruit || 0) / FRUIT.max) * (1 - (1 - ASSIST.cornerSlow) * clamp(bend / 0.03, 0, 1));
    if (v > target + 0.5) gas = 0;
    if (v > target + 5) brake = 1;
  }
  return { steer, gas, brake, use: input.use ? 1 : 0 };
}
