// Jungle Falls: a long flowing lap through the trees. A big sweeping bend at
// the top, an S through the middle, then a wide sweep home past the falls.
// See savanna-loop.js for what each field means.

export default {
  id: 'jungle-falls',
  name: 'Jungle Falls',
  laps: 3,
  width: 17,
  points: [
    [0,0], [0,80], [25,160], [90,205], [175,220], [255,200], [305,145], [315,80], [290,20], [240,-25], [185,-35], [140,-5], [95,-30], [68,-90], [25,-118], [-12,-82],
  ],
  boosts: [
    { at: 0.12, lane: 0 },
    { at: 0.5, lane: -0.4 },
    { at: 0.8, lane: 0.4 },
  ],
  itemRows: [0.2, 0.4, 0.62, 0.9],
  ramps: [{ at: 0.08 }, { at: 0.25 }],
  shortcuts: [
    { from: 0.35, to: 0.52, side: 1 },
    { from: 0.845, to: 0.971, side: 1 },
  ],
  // Rides: two vines on the long straights.
  rides: [
    { at: 0.12, lane: -0.4, len: 40, kind: 'vine' },
    { at: 0.43, lane: 0.3, len: 40, kind: 'vine' },
  ],
  // Lines of fruit, alternating sides so the lane you pick matters. All inside the lanes guided steering reaches.
  fruit: [
    { at: 0.135, lane: 0.5, n: 4 },
    { at: 0.270, lane: -0.5, n: 5 },
    { at: 0.324, lane: 0.5, n: 4 },
    { at: 0.414, lane: -0.5, n: 5 },
    { at: 0.539, lane: 0.5, n: 4 },
    { at: 0.683, lane: -0.5, n: 5 },
    { at: 0.737, lane: 0.5, n: 4 },
  ],
  tunnels: [{ from: 0.285, to: 0.33, style: 'falls' }],
  crossings: [{ at: 0.66, animal: 'tortoise' }],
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
    { type: 'waterfall', at: 0.3 },
    { type: 'sun' },
    { type: 'arch', at: 0 },
  ],
};
