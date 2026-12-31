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
//          it within +-ASSIST.laneLimit so guided steering can reach it). 7 to 11
//          lines a lap, alternating sides, at least 12 m along the road from
//          pads, item rows, ramps and crossings (`tools/track-check.mjs` checks).
// itemRows rows of item boxes across the road at these lap fractions.
// ramps    jumps across the whole road: `at` is the lap fraction. A kart
//          that drives over one flies for a moment and lands with a boost.
// springs  bouncy pads one lane wide: `at` is the lap fraction, `lane` is -1 (right edge) .. 1 (left edge).
//          A kart that drives over one bounces into the air like off a ramp and lands with a boost.
// streams  a strip along the road from lap fraction `from` to `to` in `lane` that carries a kart along:
//          while a kart drives in it, it keeps a gentle boost. 40 to 90 m long.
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
//          (sandstone with glowing crystals, for a night track) or 'ice' (a blue-white ice cave).
// crossings  a small herd of `animal` ('elephant' | 'tortoise' | 'camel' | 'crab' | 'penguin' | 'ostrich')
//          walks across the road at lap fraction `at` every few seconds.
//          Touching one is a soft bump; guided steering goes round them.
// layout   a number to raise whenever the road changes shape (a track with none is on layout 1).
//          Best times saved on an older layout are dropped, because the lap is no longer the
//          same length; trophies are kept (see ui/records.js).
// scenery  hints for the renderer; unknown types are ignored.
// theme    colours for the renderer. Optional keys, each with a default:
//          mood       'day' | 'night' (default 'night'): picks lights, fog, stars
//          verge      grass colour between kerb and fence (default: ground)
//          wood       fence and gate wood colour (default '#a8672f')
//          fog        haze colour (default: skyBottom nudged to skyTop)
//          fogNear, fogFar    haze range in metres (day 140..1000, night 90..700)
//          skyLight, groundLight   hemisphere light colours
//          sunColor   key light colour

// The lap: the long start straight, the wide top bend and the S-bend, then east over a wide lobe,
// down through a second S (in, round the waist and out again), and home along a long bottom straight.
// A secret path crosses each S: the first on the left, the second on the right. Positions are metres / lap (about 1430 m).
export default {
  id: 'savanna-loop',
  name: 'Savanna Loop',
  laps: 2,
  layout: 2, // raise this when the road changes shape, so old best times are not compared with the new lap
  width: 16,
  points: [
    // start straight, top bend and first S
    [0, 0], [0, 80], [0, 150],
    [20, 205], [70, 225], [120, 200],
    [135, 150], [110, 110], [70, 90],
    [60, 50], [90, 20], [130, 10],
    // east lobe
    [166, 22], [185, 58], [196, 100],
    [224, 128], [258, 134], [290, 122],
    // second S
    [304, 101], [301, 78], [288, 56],
    [264, 38], [258, 20], [267, 3],
    [292, -12], [303, -37], [301, -64],
    // bottom straight and home
    [286, -85], [266, -93], [215, -90], [154, -78],
    [100, -80], [58, -80], [18, -68], [0, -38],
  ],
  boosts: [
    { at: 0.0664, lane: 0 },
    { at: 0.3103, lane: 0.4 },
    { at: 0.5136, lane: -0.4 },
    { at: 0.6813, lane: 0 },
    { at: 0.7652, lane: 0.4 },
  ],
  itemRows: [0.1055, 0.2642, 0.4088, 0.5996, 0.856, 0.9644],
  // A jump on the long straight after the start, and two on the bottom straight.
  ramps: [{ at: 0.0231 }, { at: 0.8036 }, { at: 0.877 }],
  // Rides: a log and a vine after the first jump, another log between the bottom jumps. `lane` is a share of the half-width, `len` metres.
  rides: [
    { at: 0.0426, lane: 0.4, len: 30, kind: 'log' },
    { at: 0.0825, lane: -0.4, len: 30, kind: 'vine' },
    { at: 0.8281, lane: -0.4, len: 30, kind: 'log' },
  ],
  // Cuts across the inside of each S: the first for a player on the left, the second on the right.
  shortcuts: [
    { from: 0.1719, to: 0.2837, side: 1 },
    { from: 0.6184, to: 0.7226, side: -1 },
  ],
  // Lines of fruit, alternating sides so the lane you pick matters. All inside the lanes guided steering reaches.
  fruit: [
    { at: 0.0769, lane: 0.5, n: 4 },
    { at: 0.1272, lane: -0.5, n: 5 },
    { at: 0.1971, lane: 0.5, n: 4 },
    { at: 0.2341, lane: -0.5, n: 3 },
    { at: 0.3809, lane: 0.5, n: 4 },
    { at: 0.4507, lane: -0.5, n: 5 },
    { at: 0.6233, lane: 0.5, n: 4 },
    { at: 0.7058, lane: -0.5, n: 5 },
    { at: 0.8141, lane: 0.5, n: 3 },
    { at: 0.9154, lane: -0.5, n: 4 },
  ],
  tunnels: [
    { from: 0.4263, to: 0.4822, style: 'rock' },
    { from: 0.898, to: 0.9539, style: 'rock' },
  ],
  crossings: [
    { at: 0.3634, animal: 'elephant' },
    { at: 0.5521, animal: 'elephant' },
  ],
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
