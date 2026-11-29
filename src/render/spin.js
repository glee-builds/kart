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
