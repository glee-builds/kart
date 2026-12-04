// A track is plain data. Copy this file, change the numbers, add it to
// tracks/index.js, and it shows up in the game.
//
// points   closed loop of [x, z] control points in metres; the road is a
//          smooth curve through them. Karts start at the first point,
//          driving toward the second.
// boosts   speed pads: `at` is the fraction of the lap (0..1), `lane` is
//          -1 (right edge) .. 1 (left edge).
// fruit    lines of fruit on the road: `n` fruit (3 to 5) from lap fraction `at`,
//          FRUIT.gap metres apart, in `lane` (-1 right edge .. 1 left edge; keep
//          it within +-ASSIST.laneLimit so guided steering can reach it). 5 to 7
//          lines a lap, alternating sides, at least 12 m along the road from
//          pads, item rows, ramps and crossings (`tools/track-check.mjs` checks).
// itemRows rows of item boxes across the road at these lap fractions.
// ramps    jumps across the whole road: `at` is the lap fraction. A kart
//          that drives over one flies for a moment and lands with a boost.
// shortcuts  secret paths that cut a corner: a kart driving in the outer
//          part of the road on `side` (1 left, -1 right) as it passes lap
//          fraction `from` is carried straight to lap fraction `to`.
//          `node tools/track-check.mjs` checks that each one is shorter than
//          the road and crosses no other part of the track.
// rides    a vine or a log that carries a kart along `lane` for `len` metres (30 to 50),
//          then lets it go with a small boost. It starts at lap fraction `at`; `kind` is
//          'vine' or 'log'. Needs a long straight, clear of ramps, tunnels and secret paths.
// tunnels  covered stretches of road from lap fraction `from` to `to`: a
//          rocky hill, a cave or the space behind a waterfall. Looks only.
//          `style` is how it looks: 'rock' (a kopje with an acacia on top, for a
//          day track), 'falls' (a jungle cliff with a waterfall over the
//          mouth, which replaces the waterfall scenery hint) or 'cave'
//          (sandstone with glowing crystals, for a night track).
// crossings  a small herd of `animal` ('elephant' | 'tortoise' | 'camel')
//          walks across the road at lap fraction `at` every few seconds.
//          Touching one is a soft bump; guided steering goes round them.
// scenery  hints for the renderer; unknown types are ignored.
// theme    colours for the renderer. Optional keys, each with a default:
//          mood       'day' | 'night' (default 'night'): picks lights, fog, stars
//          verge      grass colour between kerb and fence (default: ground)
//          wood       fence and gate wood colour (default '#a8672f')
//          fog        haze colour (default: skyBottom nudged to skyTop)
//          fogNear, fogFar    haze range in metres (day 140..1000, night 90..700)
//          skyLight, groundLight   hemisphere light colours
//          sunColor   key light colour

export default {
  id: 'savanna-loop',
  name: 'Savanna Loop',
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
  // A jump on the long straight after the start, and one on the bottom straight.
  ramps: [{ at: 0.035 }, { at: 0.84 }],
  // Rides: a log and a vine on the straight after the first jump. `lane` is a share of the half-width, `len` metres.
  rides: [
    { at: 0.065, lane: 0.4, len: 30, kind: 'log' },
    { at: 0.125, lane: -0.4, len: 30, kind: 'vine' },
  ],
  // Cuts across the inside of the S-bend through the middle of the lap.
  shortcuts: [{ from: 0.26, to: 0.43, side: 1 }],
  // Lines of fruit, alternating sides so the lane you pick matters. All inside the lanes guided steering reaches.
  fruit: [
    { at: 0.114, lane: 0.5, n: 4 },
    { at: 0.191, lane: -0.5, n: 5 },
    { at: 0.296, lane: 0.5, n: 4 },
    { at: 0.355, lane: -0.5, n: 3 },
    { at: 0.572, lane: 0.5, n: 4 },
    { at: 0.677, lane: -0.5, n: 5 },
    { at: 0.741, lane: 0.5, n: 4 },
  ],
  tunnels: [{ from: 0.645, to: 0.73, style: 'rock' }],
  crossings: [{ at: 0.55, animal: 'elephant' }],
  theme: {
    skyTop: '#1b78ec',
    skyBottom: '#ffd37a',
    ground: '#e3a93c',
    road: '#4b4350',
    line: '#ffffff',
    kerbA: '#f0262e',
    kerbB: '#ffffff',
    glow: '#ffc21a',
    mood: 'day',
    verge: '#6fc22a',
    wood: '#b5601f',
    fog: '#ffd89a',
    skyLight: '#bfdcff',
    groundLight: '#f0b04a',
    sunColor: '#fff0c0',
    sunI: 1.55,
    skyI: 0.85,
    fillColor: '#ff9a50',
  },
  scenery: [
    { type: 'savanna', density: 1 },
    { type: 'sun' },
    { type: 'arch', at: 0 },
  ],
};
