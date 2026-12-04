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
  // Rides: one log on the long run to the start.
  rides: [{ at: 0.885, lane: 0.3, len: 40, kind: 'log' }],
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
    skyTop: '#120a45',
    skyBottom: '#7a2f9a',
    ground: '#7a60b4',
    road: '#2f2848',
    line: '#fff4d8',
    kerbA: '#ff7a1a',
    kerbB: '#fff4d8',
    glow: '#ff5ad2',
    mood: 'night',
    verge: '#8a70c0',
    wood: '#8a4a2a',
    fog: '#3a2a78',
    skyLight: '#8f9cff',
    groundLight: '#9a6ab0',
    sunColor: '#d4dcff',
    sunI: 2.3,
    skyI: 1.6,
    fillColor: '#ff5ad2',
    fillI: 1.1,
  },
  scenery: [
    { type: 'dunes', density: 1 },
    { type: 'cactus', density: 1 },
    { type: 'moon' },
    { type: 'arch', at: 0 },
  ],
};
