// Jungle Falls: a long flowing lap through the trees. The big top sweeper runs
// behind the falls, a long back straight drops into the lower bend, then a
// winding river run loops through the middle and a round bend leads home.
// See savanna-loop.js for what each field means.

export default {
  id: 'jungle-falls',
  name: 'Jungle Falls',
  laps: 3,
  layout: 2, // raise this when the road changes shape, so old best times are not compared with the new lap
  width: 17,
  points: [
    [0,0], [0,70], [8,138], [45,192], [105,221], [180,231], [255,222], [315,191], [345,138], [352,70], [352,0],
    [340,-60], [302,-97], [248,-106], [202,-86], [184,-43], [198,8], [222,52], [214,100], [178,128], [130,125], [102,90],
    [112,42], [101,-4], [91,-46], [90,-88], [76,-124], [40,-139], [4,-124], [-9,-88], [0,-46],
  ],
  // The first pad sits in the lane the front of the grid starts in, so a player who never steers still gets it.
  boosts: [
    { at: 0.071, lane: 0.4 },
    { at: 0.3, lane: -0.4 },
    { at: 0.555, lane: 0.4 },
    { at: 0.652, lane: 0.4 },
    { at: 0.768, lane: -0.4 },
  ],
  itemRows: [0.136, 0.276, 0.418, 0.599, 0.83, 0.979],
  ramps: [{ at: 0.044 }, { at: 0.24 }, { at: 0.388 }],
  // Secret paths: the far side of the back straight, across the river-bend finger (on the right), and the bottom loop.
  shortcuts: [
    { from: 0.427, to: 0.534, side: 1 },
    { from: 0.682, to: 0.798, side: -1 },
    { from: 0.857, to: 0.966, side: 1 },
  ],
  // Rides: a vine on the top sweeper, another before the back straight, and a log after it.
  rides: [
    { at: 0.089, lane: -0.4, len: 40, kind: 'vine' },
    { at: 0.314, lane: 0.5, len: 40, kind: 'vine' },
    { at: 0.445, lane: -0.5, len: 40, kind: 'log' },
  ],
  // Lines of fruit, alternating sides so the lane you pick matters. All inside the lanes guided steering reaches.
  fruit: [
    { at: 0.116, lane: 0.5, n: 4 },
    { at: 0.148, lane: -0.5, n: 5 },
    { at: 0.219, lane: 0.5, n: 4 },
    { at: 0.252, lane: -0.5, n: 4 },
    { at: 0.341, lane: 0.5, n: 4 },
    { at: 0.525, lane: -0.5, n: 4 },
    { at: 0.626, lane: 0.5, n: 5 },
    { at: 0.663, lane: -0.5, n: 4 },
    { at: 0.783, lane: 0.5, n: 5 },
    { at: 0.916, lane: -0.5, n: 4 },
  ],
  tunnels: [
    { from: 0.169, to: 0.211, style: 'falls' },
    { from: 0.610, to: 0.645, style: 'falls' },
  ],
  crossings: [{ at: 0.578, animal: 'tortoise' }, { at: 0.73, animal: 'tortoise' }],
  theme: {
    skyTop: '#0e9ec4',
    skyBottom: '#b8f5d0',
    ground: '#1f7a2e',
    road: '#4a3a3e',
    line: '#fff7d6',
    kerbA: '#ffc400',
    kerbB: '#2a2230',
    glow: '#59ffa8',
    mood: 'day',
    verge: '#25a63a',
    wood: '#7a4a1e',
    fog: '#9fe8cc',
    skyLight: '#b0f5e6',
    groundLight: '#3f9a45',
    sunColor: '#fff0b0',
    sunI: 1.5,
    skyI: 0.8,
    fillColor: '#ff7ac0',
  },
  scenery: [
    { type: 'jungle', density: 1 },
    { type: 'waterfall', at: 0.169 },
    { type: 'sun' },
    { type: 'arch', at: 0 },
  ],
};
