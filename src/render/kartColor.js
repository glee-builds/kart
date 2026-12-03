// Pure colour and shaping helpers for the toy look of the karts (no three.js, so tests can run them).
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const hex2 = (n) => Math.round(clamp01(n) * 255).toString(16).padStart(2, '0');

export function parseHex(h) {
  const s = h.replace('#', '');
  const v = s.length === 3 ? s.split('').map((c) => c + c).join('') : s;
  return [parseInt(v.slice(0, 2), 16) / 255, parseInt(v.slice(2, 4), 16) / 255, parseInt(v.slice(4, 6), 16) / 255];
}
export const toHex = (r, g, b) => '#' + hex2(r) + hex2(g) + hex2(b);

// Blend colour `a` toward `b` by k (0 = a, 1 = b).
export function mix(a, b, k) {
  const A = parseHex(a), B = parseHex(b);
  return toHex(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k);
}
export const lighten = (c, k) => mix(c, '#ffffff', k);
export const darken = (c, k) => mix(c, '#1a1030', k);
// Paint: how much of a part's natural colour is replaced by the racer's team colour.
export const paint = (natural, team, k) => mix(natural, team, k);

// Toy shading baked into vertex colours: faces that point up are lighter, faces that point down are
// darker, so a body reads as a glossy rounded shape even before any light touches it. `ny` is the
// y of the unit normal in the kart's frame. Returns the multiplier and the amount of white to mix.
export function toyShade(ny) {
  const up = clamp01(ny);
  return { mul: 0.8 + 0.2 * clamp01(ny * 0.5 + 0.5) + 0.06 * up, white: 0.1 * up * up * up };
}
export function shadeRgb(rgb, ny) {
  const { mul, white } = toyShade(ny);
  return rgb.map((c) => clamp01(c * mul + (1 - c * mul) * white));
}

// Big heads: vertices of the driver's head grow about the neck. Weight is 0 below `lo`, 1 above `hi`
// (smooth in between), so the head blends into the shoulders instead of splitting off.
export function headWeight(y, lo = 0.5, hi = 0.9) {
  const t = clamp01((y - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
}
export const headScale = (y, grow = 0.3, lo, hi) => 1 + grow * headWeight(y, lo, hi);
