// Coral Coast: up the beach, round one long seaside sweeper, out on a wide loop around the headland,
// back down a diagonal shore road into a gentle S through the palms, then home along the sand.
// A secret path cuts the headland (left) and another the palm bend (right). Positions are metres / lap (about 1420 m).
// See savanna-loop.js for what each field means.

export default {
  id: 'coral-coast',
  name: 'Coral Coast',
  laps: 2,
  width: 16,
  points: [
    // start straight and seaside sweeper
    [0, 0], [0, 65], [0, 128], [12, 185], [45, 232], [95, 262], [152, 270], [208, 262],
    // headland loop
    [252, 254], [295, 266], [342, 272], [382, 248], [394, 204], [374, 164], [338, 148],
    // shore diagonal and palm S
    [298, 138], [262, 120], [228, 92], [196, 60], [186, 26], [206, -8], [223, -33], [256, -58], [263, -87], [242, -108],
    // home along the sand
    [191, -107], [130, -93], [78, -90], [34, -84], [8, -64], [0, -36],
  ],
  // The first pad sits in the lane the front of the grid starts in, so a player who never steers still gets it.
  boosts: [
    { at: 0.0492, lane: 0.4 },
    { at: 0.3420, lane: -0.4 },
    { at: 0.4916, lane: 0 },
    { at: 0.7022, lane: 0.4 },
    { at: 0.9129, lane: -0.4 },
  ],
  itemRows: [0.1053, 0.3020, 0.4389, 0.6355, 0.8146, 0.9410],
  ramps: [{ at: 0.0808 }, { at: 0.5513 }, { at: 0.8813 }],
  springs: [
    { at: 0.2844, lane: -0.4 },
    { at: 0.5723, lane: -0.4 },
    { at: 0.8975, lane: 0.4 },
  ],
  streams: [
    { from: 0.1840, to: 0.2275, lane: -0.4 },
    { from: 0.5829, to: 0.6180, lane: 0.4 },
  ],
  shortcuts: [
    { from: 0.3722, to: 0.5197, side: 1 },
    { from: 0.6145, to: 0.6987, side: -1 },
  ],
  rides: [
    { at: 0.1278, lane: 0.4, len: 35, kind: 'vine' },
    { at: 0.8322, lane: -0.4, len: 32, kind: 'log' },
  ],
  fruit: [
    { at: 0.1629, lane: 0.5, n: 4 },
    { at: 0.2472, lane: -0.5, n: 4 },
    { at: 0.3862, lane: 0.5, n: 4 },
    { at: 0.4136, lane: -0.5, n: 4 },
    { at: 0.4600, lane: 0.5, n: 4 },
    { at: 0.6447, lane: -0.5, n: 3 },
    { at: 0.6756, lane: 0.5, n: 3 },
    { at: 0.7247, lane: -0.5, n: 4 },
    { at: 0.7739, lane: 0.5, n: 4 },
    { at: 0.9593, lane: -0.5, n: 4 },
  ],
  tunnels: [
    { from: 0.2374, to: 0.2753, style: 'rock' },
    { from: 0.7549, to: 0.7935, style: 'rock' },
  ],
  crossings: [{ at: 0.3230, animal: 'crab' }, { at: 0.6636, animal: 'crab' }],
  theme: {
    skyTop: '#1f86e0',
    skyBottom: '#bfeaff',
    ground: '#e3c58a',
    road: '#5c5560',
    line: '#fffdf2',
    kerbA: '#ff6f5e',
    kerbB: '#ffffff',
    glow: '#6ff0ff',
    mood: 'day',
    verge: '#f0d8a0',
    wood: '#b07a45',
    fog: '#c6e9f7',
    skyLight: '#d4efff',
    groundLight: '#c9a26a',
    sunColor: '#fff2c4',
    sunI: 1.6,
    skyI: 0.85,
    fillColor: '#4fd6d0',
    stream: '#4fc3f7',
    spring: '#ff6b6b',
  },
  scenery: [
    { type: 'coast', density: 1 },
    { type: 'sun' },
    { type: 'arch', at: 0 },
  ],
};
