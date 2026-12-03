// Pure helpers for the effects: slide levels and looks, squash, camera kick and bump, orbits.
// No three.js here, so node tests can run every curve.
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (t) => (t = clamp01(t)) * t * (3 - 2 * t);
export { clamp01, smooth };

// 0 = sliding but not charged yet, 1 and 2 = the two boost levels. `levels` is SLIDE.levels.
export function slideLevel(charge, levels) {
  if (!(charge > 0) || !levels) return 0;
  return charge >= levels[1] ? 2 : charge >= levels[0] ? 1 : 0;
}

// Three distinct looks for rear-wheel sparks. Level 1 is small, cool and thin (cyan "spark" shape);
// level 2 is big, hot and starry (pink-orange sparkle shape, plus a second white-hot layer).
// `rate` is sparks a second per wheel, `size` metres, `shape` as in fxParticles (1 spark, 2 sparkle, 0 dot).
export const SLIDE_LOOKS = [
  { rate: 16, size: 0.22, life: 0.34, shape: 0, spread: 1.4, glow: 0, colors: ['#fff3c4', '#ffe08a', '#ffffff'] },
  { rate: 34, size: 0.44, life: 0.44, shape: 1, spread: 2.0, glow: 0.7, colors: ['#37e6ff', '#8af3ff', '#d9fbff'] },
  { rate: 56, size: 0.72, life: 0.58, shape: 2, spread: 2.8, glow: 1.2, colors: ['#ff4fa3', '#ff9a3c', '#ffe14a', '#ffffff'] },
];
export const slideLook = (level) => SLIDE_LOOKS[Math.min(2, Math.max(0, level | 0))];

// The mini-boost stretch: a quick forward stretch that settles. t = seconds since the event.
export const STRETCH_TIME = 0.28;
export function stretch(t) {
  if (t < 0 || t >= STRETCH_TIME) return 0;
  const u = t / STRETCH_TIME;
  return u < 0.25 ? smooth(u / 0.25) : 1 - smooth((u - 0.25) / 0.75);
}

// Squash on landing: returns the vertical scale for t seconds after touching down. It dips fast,
// overshoots a touch tall, and settles at 1 by SQUASH_TIME. `power` 0..1 is how hard the landing was.
export const SQUASH_TIME = 0.28;
export function squash(t, power = 1) {
  if (t < 0 || t >= SQUASH_TIME) return 1;
  const u = t / SQUASH_TIME;
  const dip = u < 0.3 ? smooth(u / 0.3) : 1 - smooth((u - 0.3) / 0.45); // 0 -> 1 -> 0
  const over = u > 0.55 ? Math.sin(Math.PI * ((u - 0.55) / 0.45)) * 0.35 : 0;
  return 1 - 0.2 * power * dip + 0.05 * power * over;
}

// Comic wobble after a hit: a roll that swings and dies away (t seconds since the hit).
export const WOBBLE_TIME = 0.7;
export const wobble = (t) => (t < 0 || t >= WOBBLE_TIME ? 0 : Math.sin(t * 24) * (1 - t / WOBBLE_TIME) ** 2 * 0.3);

// Camera kick: one smooth push that rises fast and eases away. No oscillation, so it cannot shake.
// value follows `target`, which itself decays; both are first-order, so the result never overshoots.
export function createKick(up = 16, down = 4) {
  let target = 0, value = 0;
  return {
    add(a) { target = Math.max(target, a); },
    step(dt) {
      value += (target - value) * (1 - Math.exp(-up * dt));
      target *= Math.exp(-down * dt);
      if (target < 0.002) target = 0;
      if (value < 0.002 && target === 0) value = 0;
      return value;
    },
    get value() { return value; },
  };
}

// A single quick dip for being hit: one half sine of `dur` seconds (under 150 ms), never repeats.
export const BUMP_TIME = 0.13;
export const bump = (t, dur = BUMP_TIME) => (t < 0 || t >= dur ? 0 : Math.sin((Math.PI * t) / dur));

// Orbit slot for the dizzy marks over a hit kart: n marks evenly spaced, turning at `rate` rad/s.
export function orbit(i, n, t, rate = 5, radius = 0.85) {
  const a = (i / n) * Math.PI * 2 + t * rate;
  return { x: Math.cos(a) * radius, z: Math.sin(a) * radius, y: Math.sin(a * 2 + i) * 0.08 };
}

// Lap-free speed look: 0 below the road top speed, 1 at half as much again.
export const rushOf = (v, top) => clamp01((Math.abs(v) - top) / (top * 0.5));

// Strength of the screen-edge streaks (0..1) from the boost state. A long boost (Mega) is stronger.
export function edgeStrength(boost, rush) {
  const b = boost > 0 ? (boost > 1.8 ? 1 : 0.75) : 0;
  return Math.max(b, 0.5 * rush);
}

// Lid and crate for a point in the pop (t seconds since pickup, 0 to POP_TIME): the lid jumps up and
// turns, the crate squashes then swells and fades out by shrinking. Returns the lid height for the caller.
export const POP_TIME = 0.42;
export function popPose(t) {
  const u = Math.min(1, Math.max(0, t / POP_TIME));
  const squash = u < 0.25 ? 1 - 0.25 * Math.sin((u / 0.25) * Math.PI * 0.5) : 0.75 + 0.55 * ((u - 0.25) / 0.75);
  const lidUp = Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5) * 2.4;
  return { sy: squash, sxz: 2 - squash > 1.25 ? 1.25 : 2 - squash, lidUp, lidSpin: u * 7, lidSc: 1 - Math.max(0, (u - 0.7) / 0.3), crateSc: 1 - Math.max(0, (u - 0.6) / 0.4) };
}
