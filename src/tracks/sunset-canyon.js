// Sunset Canyon: up the start straight and round the west mesa, down into the narrows and through the
// rock tunnel on a fast straight, round the big east mesa (and its second tunnel), then home through a
// gentle chicane and the bottom of the west mesa. See savanna-loop.js for what each field means.

export default {
  id: 'sunset-canyon',
  name: 'Sunset Canyon',
  laps: 2,
  width: 16,
  points: [
    // start straight and the round west mesa
    [0, 0], [0, 55], [1, 105], [12, 144], [42, 170], [82, 176], [115, 165], [138, 143], [158, 119],
    // down into the narrows and the tunnel straight
    [181, 95], [208, 81], [242, 78], [276, 78], [312, 80],
    // round the east mesa
    [342, 93], [366, 119], [395, 132], [422, 122], [437, 94], [440, 54], [434, 10], [418, -30], [386, -54], [348, -56],
    // the gentle chicane
    [314, -48], [278, -40], [242, -32], [204, -37], [168, -53],
    // bottom of the west mesa and home
    [132, -72], [106, -100], [72, -112], [38, -108], [12, -88], [0, -46],
  ],
  // The first pad sits in the lane the front of the grid starts in, so a player who never steers still gets it.
  boosts: [
    { at: 0.0265, lane: 0.4 },
    { at: 0.2729, lane: -0.4 },
    { at: 0.4460, lane: -0.4 },
    { at: 0.7786, lane: -0.4 },
    { at: 0.9434, lane: -0.4 },
  ],
  itemRows: [0.0832, 0.2495, 0.4021, 0.5677, 0.8224, 0.9661],
  ramps: [{ at: 0.0461 }, { at: 0.5427 }],
  springs: [{ at: 0.2238, lane: 0.4 }, { at: 0.6894, lane: -0.4 }],
  streams: [
    { from: 0.1421, to: 0.1844, lane: -0.4 },
    { from: 0.8617, to: 0.9071, lane: 0.4 },
  ],
  // Secret paths: over the top of the narrows (on the right) and across the bottom of the west mesa (on the left).
  shortcuts: [
    { from: 0.2381, to: 0.3817, side: -1 },
    { from: 0.7952, to: 0.9751, side: 1 },
  ],
  // Rides: a vine round the east mesa and a log along the chicane.
  rides: [
    { at: 0.4929, lane: 0.4, len: 37, kind: 'vine' },
    { at: 0.7219, lane: -0.5, len: 37, kind: 'log' },
  ],
  // Lines of fruit, alternating sides so the lane you pick matters. All inside the lanes guided steering reaches.
  fruit: [
    { at: 0.0567, lane: 0.5, n: 4 },
    { at: 0.0983, lane: -0.5, n: 4 },
    { at: 0.1625, lane: 0.5, n: 4 },
    { at: 0.1980, lane: -0.5, n: 3 },
    { at: 0.2820, lane: 0.5, n: 4 },
    { at: 0.4120, lane: -0.5, n: 4 },
    { at: 0.4702, lane: 0.5, n: 3 },
    { at: 0.6010, lane: -0.5, n: 4 },
    { at: 0.7015, lane: 0.5, n: 4 },
    { at: 0.8406, lane: -0.5, n: 4 },
    { at: 0.9162, lane: 0.5, n: 3 },
  ],
  tunnels: [
    { from: 0.3009, to: 0.3538, style: 'rock' },
    { from: 0.5881, to: 0.6410, style: 'rock' },
  ],
  crossings: [{ at: 0.3674, animal: 'ostrich' }, { at: 0.6652, animal: 'ostrich' }],
  theme: {
    skyTop: '#e8663d',
    skyBottom: '#ffcf9e',
    ground: '#b5482a',
    road: '#5a3b36',
    line: '#fff1d0',
    kerbA: '#ffd166',
    kerbB: '#7a2318',
    glow: '#ffb347',
    mood: 'day',
    verge: '#cf5f34',
    wood: '#8a4a26',
    fog: '#ffb98a',
    skyLight: '#ffd9b8',
    groundLight: '#b4553a',
    sunColor: '#ffbe73',
    sunI: 1.4,
    skyI: 0.8,
    fillColor: '#ff6fa8',
    stream: '#ffb347',
    spring: '#2ec4b6',
  },
  scenery: [
    { type: 'canyon', density: 1 },
    { type: 'sun' },
    { type: 'arch', at: 0 },
  ],
};
