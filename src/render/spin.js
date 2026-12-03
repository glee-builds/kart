// The drawn spin of a kart that has been hit. Kept apart from the renderer so a test can run it.
const TAU = Math.PI * 2;
export const SPIN_RATE = 11; // radians a second while the kart is spinning (one turn in about 0.6 s)
const FINISH = 2; // once the spin is over, the turn in progress is finished this many times faster

// The next angle. While `spinning` the kart turns. After that it finishes the turn it is on, so it
// never snaps back, and stops at 0 the moment that turn is complete.
export function spinStep(angle, spinning, dt) {
  if (!spinning && angle <= 0) return 0;
  const next = angle + dt * SPIN_RATE * (spinning ? 1 : FINISH);
  return !spinning && Math.floor(next / TAU) > Math.floor(angle / TAU) ? 0 : next;
}

// The roll of an air trick: one full turn that is done by the time the kart lands. It is worked out
// from the roll so far and the air left, never from a clock, so a guest whose `air` arrives in 20 Hz
// steps still ends level. A roll that is still going when the kart lands (or the flag drops) is
// finished fast; a finished roll waits at a full turn (which looks level) until the trick flag clears.
export const TRICK_MAX = 16; // radians a second, the fastest a roll is drawn while in the air
const TRICK_FINISH = 22; // after landing, the rest of the turn at this rate
export function trickStep(angle, trick, air, dt) {
  if (trick && air > 0) return Math.min(TAU, angle + Math.min(TRICK_MAX, (TAU - angle) / Math.max(air, 0.06)) * dt);
  if (angle > 0 && angle < TAU) return Math.min(TAU, angle + TRICK_FINISH * dt);
  return trick ? angle : 0; // no trick and a full turn (or none) means level again
}
