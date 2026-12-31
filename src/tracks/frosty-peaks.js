// Frosty Peaks: up the start straight, three wide switchbacks zigzagging over the mountain, the long
// straight ice slide down the far side, a big round bowl bend and a gently winding run home at the foot.
// See savanna-loop.js for what each field means. Positions are metres / lap (about 1606 m).
export default {
  id: 'frosty-peaks',
  name: 'Frosty Peaks',
  laps: 2,
  width: 16,
  points: [
    // start straight, up the mountain
    [0, 0], [0, 50], [0, 100], [0, 148], [-1, 185],
    // first switchback (left)
    [11, 227], [43, 245], [75, 232], [90, 193],
    // down to the second switchback (right)
    [90, 153], [90, 109], [106, 79], [136, 65], [167, 77], [183, 115],
    // climb and the wide third switchback (left)
    [176, 155], [173, 196], [186, 232], [217, 254], [258, 258], [296, 242], [314, 208],
    // the ice slide
    [316, 160], [316, 115], [316, 70], [317, 32],
    // the big round bowl
    [330, 3], [355, -18], [370, -50], [362, -86], [334, -107], [298, -108], [262, -92],
    // home along the foot of the mountain
    [220, -76], [170, -74], [120, -82], [70, -86], [28, -77], [5, -48],
  ],
  // The first pad sits in the lane the front of the grid starts in, so a player who never steers still gets it.
  boosts: [
    { at: 0.0249, lane: 0.4 },
    { at: 0.1431, lane: -0.4 },
    { at: 0.3734, lane: 0.4 },
    { at: 0.5426, lane: -0.4 },
    { at: 0.6876, lane: 0.4 },
  ],
  itemRows: [0.0797, 0.1867, 0.4107, 0.6503, 0.7642, 0.9384],
  ramps: [{ at: 0.6148 }, { at: 0.8339 }],
  // Bouncy pads: one on the start straight, one near the end of the lap.
  springs: [
    { at: 0.0622, lane: 0.4 },
    { at: 0.8961, lane: -0.4 },
  ],
  // Streams: between the first two switchbacks on the left, and down the ice slide on the right.
  streams: [
    { from: 0.2271, to: 0.2738, lane: 0.4 },
    { from: 0.5507, to: 0.6005, lane: -0.4 },
  ],
  // Secret paths across the first switchback (on the left) and the second (on the right).
  shortcuts: [
    { from: 0.1008, to: 0.2060, side: 1 },
    { from: 0.2614, to: 0.3454, side: -1 },
  ],
  rides: [
    { at: 0.0404, lane: -0.4, len: 32, kind: 'log' },
    { at: 0.8650, lane: 0.4, len: 32, kind: 'vine' },
  ],
  // Lines of fruit, alternating sides so the lane you pick matters.
  fruit: [
    { at: 0.0933, lane: 0.5, n: 4 },
    { at: 0.1649, lane: -0.5, n: 4 },
    { at: 0.1991, lane: 0.5, n: 3 },
    { at: 0.3236, lane: -0.5, n: 4 },
    { at: 0.3889, lane: 0.5, n: 4 },
    { at: 0.4792, lane: -0.5, n: 5 },
    { at: 0.5725, lane: 0.5, n: 4 },
    { at: 0.6627, lane: -0.5, n: 4 },
    { at: 0.8090, lane: 0.5, n: 3 },
    { at: 0.9147, lane: -0.5, n: 4 },
  ],
  tunnels: [
    { from: 0.4281, to: 0.4680, style: 'ice' },
    { from: 0.7106, to: 0.7480, style: 'ice' },
  ],
  crossings: [
    { at: 0.3099, animal: 'penguin' },
    { at: 0.7915, animal: 'penguin' },
  ],
  theme: {
    skyTop: '#5aaef0',
    skyBottom: '#dff2ff',
    ground: '#eef6ff',
    road: '#4c5670',
    line: '#ffffff',
    kerbA: '#e8354f',
    kerbB: '#ffffff',
    glow: '#6fe3ff',
    mood: 'day',
    verge: '#cfe4fa',
    wood: '#8a5a3a',
    fog: '#d8ecfb',
    skyLight: '#d6ecff',
    groundLight: '#a9c4e4',
    sunColor: '#fff6e0',
    sunI: 1.35,
    skyI: 0.8,
    fillColor: '#8fbaff',
    stream: '#bfe9ff',
    spring: '#7c4dff',
  },
  scenery: [
    { type: 'snow', density: 1 },
    { type: 'sun' },
    { type: 'arch', at: 0 },
  ],
};
