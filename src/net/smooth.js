// Smooth motion between game steps.
//
// The race moves in fixed steps, 60 a second, but the screen does not draw at exactly that pace: some frames land
// after no new step and some after two. Drawn as they are, the karts (and the camera that follows one) would stand
// still for a frame and then jump. So each frame draws the karts part-way between the last two steps instead.
//
// createSmoother() keeps one stand-in object per kart. A stand-in reads everything from its kart (place, lap, item
// and so on) except where it is and which way it faces, which are blended.
const TAU = Math.PI * 2;

// From angle a to angle b by the short way round, u from 0 to 1.
export function mixAngle(a, b, u) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return a + d * u;
}

export function createSmoother() {
  let before = [], shown = [], owner = null;
  return {
    // Call before each game step: remember where every kart is.
    mark(karts) {
      if (owner !== karts) { owner = karts; before = karts.map(() => ({ x: 0, z: 0, h: 0 })); shown = karts.map((k) => Object.create(k)); }
      for (let i = 0; i < karts.length; i++) { const k = karts[i], p = before[i]; p.x = k.x; p.z = k.z; p.h = k.h; }
    },
    // Call once a frame: u is how far the frame is into the next step (0 to 1). Returns the stand-ins to draw.
    blend(karts, u) {
      if (owner !== karts) this.mark(karts);
      const t = Math.min(1, Math.max(0, u));
      for (let i = 0; i < karts.length; i++) {
        const k = karts[i], p = before[i], d = shown[i];
        // A jump of more than a few metres in one step is a reset (back onto the road), not motion: do not slide through it.
        const far = Math.abs(k.x - p.x) + Math.abs(k.z - p.z) > 8;
        d.x = far ? k.x : p.x + (k.x - p.x) * t;
        d.z = far ? k.z : p.z + (k.z - p.z) * t;
        d.h = far ? k.h : mixAngle(p.h, k.h, t);
      }
      return shown;
    },
  };
}
