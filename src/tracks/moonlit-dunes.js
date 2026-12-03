// Moonlit Dunes: a compact desert lap under the moon. Twistier than the
// others, with a hairpin at the far end that a secret path cuts across.
// See savanna-loop.js for what each field means.

export default {
  id: 'moonlit-dunes',
  name: 'Moonlit Dunes',
  laps: 3,
  width: 16,
  points: [
    [0, 0], [0, 60], [13, 106], [51, 132], [110, 136], [170, 132], [208, 106], [204, 72],
    [162, 61], [110, 68], [85, 47], [94, 17], [128, -4], [170, -13], [204, -34], [197, -72],
    [144, -94], [85, -89], [42, -72], [10, -42],
  ],
  boosts: [
    { at: 0.1, lane: -0.4 },
    { at: 0.46, lane: 0.4 },
    { at: 0.75, lane: 0 },
  ],
  itemRows: [0.18, 0.34, 0.6, 0.88],
  ramps: [{ at: 0.05 }, { at: 0.82 }],
  shortcuts: [{ from: 0.27, to: 0.415, side: 1 }],
  // Lines of fruit, alternating sides so the lane you pick matters. All inside the lanes guided steering reaches.
  fruit: [
    { at: 0.115, lane: 0.5, n: 4 },
    { at: 0.266, lane: -0.5, n: 4 },
    { at: 0.357, lane: 0.5, n: 5 },
    { at: 0.480, lane: -0.5, n: 5 },
    { at: 0.661, lane: 0.5, n: 5 },
    { at: 0.767, lane: -0.5, n: 3 },
  ],
  tunnels: [{ from: 0.19, to: 0.245, style: 'cave' }],
  crossings: [{ at: 0.64, animal: 'camel' }],
  theme: {
    skyTop: '#0b1233',
    skyBottom: '#2a2f6b',
    ground: '#cfc2a0',
    road: '#7d6a58',
    line: '#f3e9d2',
    kerbA: '#ff9a3c',
    kerbB: '#f3e9d2',
    glow: '#ff9a2e',
    mood: 'night',
    verge: '#b9a98a',
    wood: '#6f4a2a',
    fog: '#232a5e',
    skyLight: '#7f8fe0',
    groundLight: '#8a7a60',
    sunColor: '#c9d4ff',
  },
  scenery: [
    { type: 'dunes', density: 1 },
    { type: 'cactus', density: 1 },
    { type: 'moon' },
    { type: 'arch', at: 0 },
  ],
};
