// Turns how far the device is turned (degrees, like a steering wheel) into a
// steer value -1..1. Built for young drivers, who swing the device widely and
// quickly from side to side: small turns do almost nothing, the response
// builds gently, and the output can only change so fast, so a quick wobble
// mostly cancels out while a held turn still steers fully. Pure, so it can be
// tested and measured without a device.
export const TILT = {
  dead: 10, // degrees ignored around straight
  full: 55, // degrees for full steer (was 65: felt stiff on a real phone)
  soft: 0.35, // landscape: share of a straight-line response; the rest grows with the cube,
  softPortrait: 0.32, // so small and medium turns are gentle (portrait phones are held flatter: gentler still)
  lag: 0.12, // seconds for the steer to settle toward the device (smoothing)
  rate: 5, // fastest change, in steer units per second (left lock to right lock takes 0.4 s)
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The steer a held turn of `deg` asks for (before smoothing).
export function tiltTarget(deg, portrait = false) {
  const m = clamp((Math.abs(deg) - TILT.dead) / (TILT.full - TILT.dead), 0, 1);
  const soft = portrait ? TILT.softPortrait : TILT.soft;
  return m > 0 ? Math.sign(deg) * (soft * m + (1 - soft) * m ** 3) : 0;
}

// A smoother: feed it readings as they arrive (seconds since the last one).
export function createTilt() {
  let value = 0;
  return {
    get value() { return value; },
    reset() { value = 0; },
    update(deg, portrait, dt) {
      dt = clamp(dt, 0, 0.1); // a stall (tab hidden) must not jump the wheel
      const want = deg == null ? 0 : tiltTarget(deg, portrait); // lying flat: ease back to straight
      let step = (want - value) * (1 - Math.exp(-dt / TILT.lag));
      step = clamp(step, -TILT.rate * dt, TILT.rate * dt);
      value = clamp(value + step, -1, 1);
      return value;
    },
  };
}
