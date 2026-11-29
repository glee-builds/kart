// A track is plain data. Copy this file, change the numbers, add it to
// tracks/index.js, and it shows up in the game.
//
// points   closed loop of [x, z] control points in metres; the road is a
//          smooth curve through them. Karts start at the first point,
//          driving toward the second.
// boosts   speed pads: `at` is the fraction of the lap (0..1), `lane` is
//          -1 (right edge) .. 1 (left edge).
// itemRows rows of item boxes across the road at these lap fractions.
// scenery  hints for the renderer; unknown types are ignored.

export default {
  id: 'skyline-loop',
  name: 'Skyline Loop',
  laps: 3,
  width: 16,
  points: [
    [0, 0], [0, 80], [0, 150],
    [20, 205], [70, 225], [120, 200],
    [135, 150], [110, 110], [70, 90],
    [60, 50], [90, 20], [140, 10],
    [175, -20], [170, -70], [130, -95],
    [70, -90], [20, -70], [0, -40],
  ],
  boosts: [
    { at: 0.1, lane: 0 },
    { at: 0.47, lane: 0.4 },
    { at: 0.8, lane: -0.4 },
  ],
  itemRows: [0.16, 0.4, 0.62, 0.88],
  theme: {
    skyTop: '#0b1030',
    skyBottom: '#3a1d5c',
    ground: '#141a33',
    road: '#2a2f45',
    line: '#f4f1de',
    kerbA: '#ff4d6d',
    kerbB: '#f4f1de',
    glow: '#35e0ff',
  },
  scenery: [
    { type: 'city', density: 1 },
    { type: 'moon' },
    { type: 'arch', at: 0 },
  ],
};
