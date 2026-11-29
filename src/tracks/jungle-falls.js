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
  tunnels: [{ from: 0.285, to: 0.33 }],
  crossings: [{ at: 0.66, animal: 'tortoise' }],
  theme: {
    skyTop: '#2f9fb8',
    skyBottom: '#bfeee0',
    ground: '#2f6b2f',
    road: '#9a6a3c',
    line: '#fff1cf',
    kerbA: '#f2c230',
    kerbB: '#fff1cf',
    glow: '#7dffb0',
    mood: 'day',
    barrier: 'wood',
    verge: '#2c7a34',
    wood: '#6b4220',
    fog: '#a8e6d2',
    skyLight: '#bff0e6',
    groundLight: '#3f7a3a',
    sunColor: '#fff3c4',
  },
  scenery: [
    { type: 'jungle', density: 1 },
    { type: 'waterfall', at: 0.3 },
    { type: 'sun' },
    { type: 'arch', at: 0 },
  ],
};
