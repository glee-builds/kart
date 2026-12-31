// Moonlit Dunes: a long, winding desert lap under the moon, the twistiest of the
// three. A moonlit straight and cave, a hairpin, a switchback through the dunes and
// a second cave, with a secret path on each side of the road.
// See savanna-loop.js for what each field means.

export default {
  id: 'moonlit-dunes',
  name: 'Moonlit Dunes',
  laps: 2,
  layout: 2, // raise this when the road changes shape, so old best times are not compared with the new lap
  width: 16,
  points: [
    [0, 0], [0, 54], [8, 102], [38, 139], [84, 151], [139, 152], [193, 150], [248, 152],
    [299, 145], [325, 116], [319, 79], [289, 61], [248, 61], [203, 73], [158, 67], [117, 57],
    [93, 32], [99, 0], [129, -15], [173, -14], [223, -6], [273, -14], [307, -38], [305, -77],
    [275, -99], [230, -101], [178, -109], [125, -116], [69, -108], [27, -79], [5, -42],
  ],
  boosts: [
    { at: 0.088, lane: -0.4 },
    { at: 0.687, lane: 0.4 },
    { at: 0.771, lane: -0.4 },
    { at: 0.975, lane: 0 },
  ],
  itemRows: [0.063, 0.331, 0.528, 0.613, 0.792, 0.887],
  // A jump off the start, one on the moonlit straight before the cave and one on the far dunes.
  ramps: [{ at: 0.025 }, { at: 0.173 }, { at: 0.820 }],
  // Across the neck of the hairpin at the far end (left side) and of the switchback (right side).
  shortcuts: [
    { from: 0.271, to: 0.370, side: 1 },
    { from: 0.472, to: 0.574, side: -1 },
  ],
  // Rides: a log on the moonlit straight and one on the long run to the start.
  rides: [
    { at: 0.121, lane: -0.4, len: 36, kind: 'log' },
    { at: 0.905, lane: 0.3, len: 45, kind: 'log' },
  ],
  // Lines of fruit, alternating sides so the lane you pick matters. All inside the lanes guided steering reaches.
  fruit: [
    { at: 0.037, lane: -0.5, n: 4 },
    { at: 0.099, lane: 0.5, n: 3 },
    { at: 0.275, lane: -0.5, n: 5 },
    { at: 0.363, lane: 0.5, n: 4 },
    { at: 0.415, lane: -0.5, n: 4 },
    { at: 0.486, lane: 0.5, n: 5 },
    { at: 0.563, lane: -0.5, n: 5 },
    { at: 0.630, lane: 0.5, n: 3 },
    { at: 0.711, lane: -0.5, n: 4 },
    { at: 0.838, lane: 0.5, n: 3 },
    { at: 0.940, lane: -0.5, n: 4 },
  ],
  tunnels: [
    { from: 0.199, to: 0.245, style: 'cave' },
    { from: 0.623, to: 0.669, style: 'cave' },
  ],
  crossings: [
    { at: 0.451, animal: 'camel' },
    { at: 0.866, animal: 'camel' },
  ],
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
