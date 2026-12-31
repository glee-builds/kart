// One kart, one step. Depends only on its arguments, so a guest can use it to
// predict its own kart. Conventions: heading h, forward = (sin h, cos h);
// steer +1 is RIGHT, which makes h smaller.
import { PHYS, ITEMS, KARTS, RACERS, CATCH_UP, RAMP, SHORTCUT, ASSIST, DRAFT, FRUIT, SLIDE, RIDE, SPRING, STREAM, speedById } from '../config.js';
import { locate, gridSlot, lapDelta, pointAt, bendAt } from './track.js';
import { guide } from './assist.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const COMET = ITEMS.find((i) => i.id === 'comet');
// One shared slow-down factor for bees and rain; a spin is its own, harsher one.
const SLOW = Math.min(...ITEMS.filter((i) => i.slow).map((i) => i.slow));
const SPIN_SPEED = 0.5; // share of top speed while spinning: slow, never a stop

const PAD_BOOST = 1.2; // seconds of boost from a pad
const PAD_HALF_LEN = 3.5, PAD_HALF_WIDTH = 3; // metres
const WALL_SCRUB = 0.97; // speed kept after sliding along the barrier
const TAKEOFF = 8; // m/s needed to leave a ramp
const AIR_TURN = 0.4; // share of the steering that works in the air
const PATH_EASE = 2.5; // per second: how fast a kart settles onto a secret path
// A secret path is wide enough for karts to run side by side: a kart keeps the side it came in on, the
// player's steering slides it across, and nothing puts it further than PATH_HALF metres from the middle.
export const PATH_HALF = 2.2, PATH_STEER = 4; // metres; metres a second at full steer
// A path hands the kart back inside the road, in the lane guided steering keeps to, so there is no swerve
// after it, and back up to road pace, so there is no lurch (see followPath).
const exitLat = (c, track) => c.side * ASSIST.laneLimit * track.half;
const TURN_AROUND = 0.8; // seconds facing or rolling the wrong way before the kart turns itself around
const TURN_RATE = 3; // radians per second while it does
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (u) => u * u * (3 - 2 * u);
const NEUTRAL = { steer: 0, gas: 0, brake: 0, use: 0 };

// The kart's tunables: PHYS scaled by the chosen kart and the racer's perk,
// plus how it is driven. `laps` caps the lap counter (the race supplies it).
// Perk keys: speed, accel (multipliers), tough (hits last this share of the
// time), padTime, boostTime, catchUp (multipliers), luck (added to the item
// roll), immune (item ids that do nothing to this racer).
// `speed` is the race's speed class id (config.SPEEDS). Its scale, spec.pace,
// multiplies every fixed speed: top speed, boost, acceleration, braking, the grass,
// reversing, the comet and the secret paths (see followPath and guide()).
export function kartSpec(player, laps = Infinity, speedId) {
  const pace = speedById(speedId).scale;
  const k = KARTS.find((x) => x.id === player.kart) || KARTS[0];
  const perk = (RACERS.find((x) => x.id === player.racer) || {}).perk || {};
  const speed = k.speed * (perk.speed || 1);
  return {
    ...PHYS,
    pace,
    maxSpeed: PHYS.maxSpeed * speed * pace,
    boostSpeed: PHYS.boostSpeed * speed * (k.boost || 1) * pace,
    accel: PHYS.accel * k.accel * (perk.accel || 1) * pace,
    brake: PHYS.brake * pace,
    reverseMax: PHYS.reverseMax * pace,
    cometSpeed: COMET.speed * pace,
    turnRate: PHYS.turnRate * k.turn,
    offroadMax: PHYS.offroadMax * (k.offroad || 1) * pace,
    tough: perk.tough || 1, padTime: perk.padTime || 1, boostTime: perk.boostTime || 1,
    catchUp: perk.catchUp || 1, luck: perk.luck || 0, immune: perk.immune || [],
    assist: !!(player.assist || player.isBot),
    help: player.isBot ? 1 : Object.hasOwn(ASSIST.levels, player.guide ?? '') ? ASSIST.levels[player.guide] : ASSIST.playerHelp, // how much of the steering the guide does (see assist.js)
    autoGas: !!player.autoGas && !player.isBot, // a bot works its own pedal (see bot.js)
    laps,
  };
}

// Top speed on a clear road, with the help a trailing kart gets and its slipstream.
// Every fruit carried adds an even share of FRUIT.speed.
export const cruise = (kart, spec) => spec.maxSpeed * (1 + CATCH_UP.speed * spec.catchUp * (kart.help || 0) + (kart.surge || 0) + DRAFT.speed * (kart.draft || 0) + FRUIT.speed * (kart.fruit || 0) / FRUIT.max);

// Countdown timers, in seconds, all ticked down by stepKart and all starting at 0: boost, bubble shield,
// comet, spin, slow (capped top speed: bees, rain), safe (after a hit nothing else can hit this kart),
// air (left in the air after a ramp). The host sends every one but safe (see KART_FIELDS in net/protocol.js).
export const TIMER_KEYS = ['boost', 'bubble', 'comet', 'spin', 'slow', 'safe', 'air'];

// A kart on the starting grid. Needs the track to find its slot.
export function makeKart(id, slot, track) {
  const p = gridSlot(track, slot);
  const loc = locate(track, p.x, p.z, -1);
  return {
    id, x: p.x, z: p.z, h: p.h, v: 0, steer: 0,
    s: loc.s, lat: loc.lat, hint: loc.i,
    prog: loc.s - track.length, // negative: behind the line
    lap: 1, place: slot + 1, finished: false, finishTime: null,
    offroad: false, isBot: false,
    item: null, rolling: 0,
    holding: false, // item button down with an item ready: released = used
    ...Object.fromEntries(TIMER_KEYS.map((t) => [t, 0])),
    help: 0, // 0..1, how far behind the leader (the race sets it): adds top speed
    draft: 0, // 0..1, how charged the slipstream is (the race sets it): adds top speed
    lane: clamp(loc.lat / track.half, -1, 1),
    back: 0, // seconds facing or rolling the wrong way (see TURN_AROUND)
    dodge: null, // lane guided steering takes to pass an animal crossing (the race sets it)
    pad: -1, // boost pad being touched, so one pass counts once
    stream: -1, // stream being driven in, so one entry counts once (internal, not sent)
    fruit: 0, // 0..FRUIT.max, fruit carried: each adds top speed
    trick: 0, // 1 once a trick is done in the air: the landing boost is longer
    bk: 0, // Brake was down on the last step, so a press can be told from a hold (internal, not sent)
    cut: -1, // secret path being driven (index in track.cuts), or -1
    cutT: 0, // metres travelled along it
    ride: -1, // vine or log being ridden (index in track.rides), or -1
    rideT: 0, // metres travelled along it
    slide: 0, // -1 sliding through a right-hand bend, 0 not sliding, 1 through a left-hand bend
    charge: 0, // seconds charged so far in this slide (0 when not sliding)
    slideGap: 0, // seconds the slide's condition has not held (internal, not sent; see SLIDE.grace)
  };
}

// Raw player input to what actually drives the kart.
function driverInput(kart, input, track, spec, dt) {
  const raw = { steer: input.steer || 0, gas: input.gas ? 1 : 0, brake: input.brake ? 1 : 0, use: input.use ? 1 : 0 };
  if (spec.autoGas && !raw.brake) raw.gas = 1;
  return spec.assist ? guide(kart, raw, track, dt, spec) : raw;
}

// Is the kart pointing the way the road runs?
const forward = (kart, track) => track.tx[kart.hint] * Math.sin(kart.h) + track.tz[kart.hint] * Math.cos(kart.h) > 0;
const lapOf = (kart, track, spec) => clamp(Math.floor(kart.prog / track.length) + 1, 1, spec.laps);

// On a secret path the kart is carried along the straight line and then round the curve back onto
// the road (track.js), input ignored. Progress runs from where it entered to the road distance at the exit.
function followPath(kart, track, spec, dt, steer = 0) {
  const c = track.cuts[kart.cut], dx = Math.sin(c.h), dz = Math.cos(c.h);
  // How far right of the path's middle the kart is now (read from its position, so a push from
  // another kart on the path counts), before it moves on.
  let w;
  if (kart.cutT <= c.line) w = (kart.x - c.ax) * dz - (kart.z - c.az) * dx;
  else { const p0 = bendAt(c.bend, kart.cutT - c.line); w = (kart.x - p0.x) * Math.cos(p0.h) - (kart.z - p0.z) * Math.sin(p0.h); }
  kart.steer -= kart.steer * Math.min(1, spec.steerResponse * dt);
  const pace = c.speed * (spec.pace ?? 1); // the path's pace sets the time it saves (see track.js), scaled with the speed class
  const ease = smooth(clamp((kart.cutT - c.line) / (c.length - c.line), 0, 1));
  const want = pace + Math.max(0, 0.9 * spec.maxSpeed - pace) * ease; // round the curve, back up toward road pace
  kart.v += (want - kart.v) * Math.min(1, 6 * dt); // eased, so coming onto the path is not a jolt
  kart.cutT += kart.v * dt;
  const before = kart.s;
  if (kart.cutT >= c.length) { // back on the road, in the exit lane, heading along it
    const e = pointAt(track, c.out, exitLat(c, track));
    Object.assign(kart, { x: e.x, z: e.z, h: kart.h + wrap(e.h - kart.h), s: c.out, lat: exitLat(c, track), hint: e.i, cut: -1, cutT: 0 });
    kart.lane = clamp(c.side, -ASSIST.laneLimit, ASSIST.laneLimit); // guided steering holds this lane
  } else {
    // Road distance: one for one before the mouth, then stretched so the exit lands on `out`.
    const along = kart.cutT < 0 ? c.from + kart.cutT : c.from + lapDelta(track, c.out, c.from) * (kart.cutT / c.length);
    const s = ((along % track.length) + track.length) % track.length;
    if (lapDelta(track, s, before) > 0) kart.s = s; // never backwards, so progress adds up exactly
    // Steering slides the kart across the path. Outside its width (a kart coming in from the road) the
    // offset eases back in; round the curve the room narrows to nothing, so every kart leaves on the
    // curve itself and its heading carries straight onto the road.
    w += steer * PATH_STEER * dt;
    const room = PATH_HALF * (1 - ease);
    if (Math.abs(w) > room) w = Math.sign(w) * Math.max(room, Math.abs(w) * Math.exp(-PATH_EASE * dt) - 8 * ease * dt);
    if (kart.cutT <= c.line) {
      kart.x = c.ax + dx * kart.cutT + dz * w;
      kart.z = c.az + dz * kart.cutT - dx * w;
      kart.h += wrap(c.h - kart.h) * Math.min(1, 2.5 * dt); // turns in smoothly
    } else {
      const p = bendAt(c.bend, kart.cutT - c.line);
      Object.assign(kart, { x: p.x + Math.cos(p.h) * w, z: p.z - Math.sin(p.h) * w, h: kart.h + wrap(p.h - kart.h) });
    }
    kart.lat = c.side * track.half;
    kart.hint = pointAt(track, kart.s).i;
  }
  kart.prog += Math.max(0, lapDelta(track, kart.s, before));
  kart.offroad = false;
  kart.lap = lapOf(kart, track, spec);
}

// On a ride the kart is carried along the road in the ride's lane at a fixed pace, input ignored.
// It settles into the lane and the road's heading smoothly, and the end hands it back with a boost.
const RIDE_EASE = 6; // per second: how fast a kart settles into the ride's lane and heading
function followRide(kart, track, spec, dt) {
  const r = track.rides[kart.ride];
  if (!r) { kart.ride = -1; kart.rideT = 0; return; }
  kart.steer -= kart.steer * Math.min(1, spec.steerResponse * dt);
  kart.v = RIDE.speed * spec.maxSpeed;
  kart.rideT += kart.v * dt;
  const before = kart.s, k = Math.min(1, RIDE_EASE * dt);
  kart.s = ((kart.s + kart.v * dt) % track.length + track.length) % track.length;
  kart.lat += (r.lat - kart.lat) * k;
  const p = pointAt(track, kart.s, kart.lat);
  kart.x = p.x; kart.z = p.z; kart.hint = p.i;
  kart.h += wrap(p.h - kart.h) * k;
  if (kart.rideT >= r.len) { // back on the road at this lane, heading along it, with a boost
    kart.h += wrap(p.h - kart.h);
    kart.lane = clamp(kart.lat / track.half, -1, 1);
    kart.ride = -1; kart.rideT = 0;
    kart.boost = Math.max(kart.boost, RIDE.boost * spec.boostTime);
  }
  kart.prog += Math.max(0, lapDelta(track, kart.s, before));
  kart.offroad = false;
  kart.lap = lapOf(kart, track, spec);
}

// The slide ends with no payout (a hit, leaving the road, taking off, a secret path, a change of direction).
function dropSlide(kart) {
  kart.slide = 0;
  kart.charge = 0;
  kart.slideGap = 0;
}

// The level a charge has reached: 0, 1 or 2 (see SLIDE.levels).
export const slideLevel = (charge) => SLIDE.levels.filter((l) => charge >= l).length;

// Corner slide. Sliding starts when a kart on the ground, going fast enough, is in a bend: a guided
// kart when the road ahead bends (the same distance ahead guided steering looks), any other kart when its
// smoothed wheel is well turned. It charges while it lasts; a person's guided kart leaning into the
// bend (raw input) charges faster. A short gap keeps it going; when it ends normally the charge pays
// a boost. `raw` is the player's own input.
function stepSlide(kart, raw, track, spec, dt, out) {
  if (spec.noSlide || kart.air > 0 || kart.cut >= 0 || kart.ride >= 0 || kart.spin > 0 || kart.offroad || kart.finished) return dropSlide(kart); // noSlide: a switch for tests and tools that measure something else
  let want = 0;
  if (kart.v >= SLIDE.minSpeed * spec.maxSpeed && !kart.back) {
    if (spec.assist) {
      const look = Math.max(ASSIST.minLook, kart.v * ASSIST.lookahead);
      const curv = pointAt(track, kart.s + look, 0).curv;
      if (Math.abs(curv) >= SLIDE.curv) want = Math.sign(curv);
    } else if (Math.abs(kart.steer) >= SLIDE.steer) want = -Math.sign(kart.steer);
  }
  if (want) {
    if (kart.slide !== want) { // a new slide (a change of direction drops the old one without a payout)
      dropSlide(kart);
      kart.slide = want;
      out.slide = true;
    }
    kart.slideGap = 0;
    const lean = -want * (raw.steer || 0); // > 0: the wheel leans toward the inside of the bend
    kart.charge += dt * (spec.assist && !kart.isBot && lean >= 0.3 ? SLIDE.inside : 1);
  } else if (kart.slide) {
    kart.slideGap += dt;
    if (kart.slideGap > SLIDE.grace) {
      const level = slideLevel(kart.charge);
      if (level > 0) {
        kart.boost = Math.max(kart.boost, SLIDE.boosts[level - 1] * spec.boostTime);
        out.mini = level;
      }
      dropSlide(kart);
    }
  }
}

// One step. Returns what happened: { pad: boost pad index or -1, jump: took
// off from a ramp or a spring, spring: index of that spring or -1, stream: index of a stream
// entered this step or -1, secret: index of a secret path entered or -1, ride: index of a ride caught or -1, trick: a trick
// started this step, slide: a corner slide started, mini: 1 or 2 when a slide ended
// and paid that level of boost, else 0 }.
export function stepKart(kart, input, track, spec, dt) {
  const out = { pad: -1, jump: false, spring: -1, stream: -1, secret: -1, ride: -1, trick: false, slide: false, mini: 0 };
  const flying = kart.air > 0;
  for (const t of TIMER_KEYS) kart[t] = Math.max(0, kart[t] - dt);
  // A fresh press of the player's own Brake (read before guided steering can change it)
  // in the air is a trick. Brake does nothing else up there.
  const brakeDown = !!(input && input.brake), press = brakeDown && !kart.bk;
  kart.bk = brakeDown ? 1 : 0;
  if (flying && kart.air > 0 && press && !kart.trick) { kart.trick = 1; out.trick = true; }
  if (kart.cut >= 0) { dropSlide(kart); followPath(kart, track, spec, dt, clamp(input?.steer ?? 0, -1, 1)); return out; }
  if (kart.ride >= 0) { dropSlide(kart); followRide(kart, track, spec, dt); return out; }
  const s0 = kart.s; // road distance before this step, to see a ride's start passed
  let inp = driverInput(kart, input || NEUTRAL, track, spec, dt);

  // Going the wrong way (facing back down the road, or backing up) for a moment:
  // the kart turns itself around and drives on. Not on the grid or in the air.
  const wrong = !flying && !kart.finished && kart.prog >= 0 && (kart.v < -0.5 || !forward(kart, track) || (kart.back > TURN_AROUND && (kart.v < 3 || !!input?.brake))); // once turned, Brake must be let go to back up again
  kart.back = wrong ? kart.back + dt : 0;
  if (kart.back > TURN_AROUND) {
    const road = Math.atan2(track.tx[kart.hint], track.tz[kart.hint]);
    kart.h += clamp(wrap(road - kart.h), -TURN_RATE * dt, TURN_RATE * dt);
    inp = { steer: 0, gas: 1, brake: 0, use: inp.use };
  }

  // The wheel follows the input smoothly.
  kart.steer += (clamp(inp.steer, -1, 1) - kart.steer) * Math.min(1, spec.steerResponse * dt);

  // Top speed: the best of the speed-ups, then the slow-downs.
  let top = cruise(kart, spec);
  if (kart.offroad) top = Math.min(top, spec.offroadMax);
  if (kart.comet > 0) top = Math.max(top, spec.cometSpeed ?? COMET.speed);
  if (kart.boost > 0) top = Math.max(top, spec.boostSpeed);
  if (kart.spin > 0) top = Math.min(top, SPIN_SPEED * spec.maxSpeed);
  if (kart.slow > 0) top = Math.min(top, SLOW * spec.maxSpeed);

  // In the air nothing slows or speeds the kart: it keeps its take-off speed.
  let v = kart.v;
  if (flying) {
    // coasting through the air
  } else if (inp.brake) {
    // Brake while moving forward, then back up from a standstill (not on the
    // grid: a kart still behind the line holds its place, so a rocket start can wait).
    if (v > 0.5) v = Math.max(0, v - spec.brake * dt);
    else if (kart.prog < 0) v = Math.max(0, v - spec.brake * dt);
    else v = Math.max(-spec.reverseMax, v - spec.accel * dt);
  } else if (inp.gas) {
    if (v < 0) v = Math.min(top, v + spec.brake * dt); // turn around quickly
    else if (v < top) v = Math.min(top, v + spec.accel * (kart.boost > 0 || kart.comet > 0 ? 3 : 1) * dt);
  } else {
    v -= Math.sign(v) * Math.min(Math.abs(v), spec.coast * dt);
  }
  if (!flying && v > top) v = Math.max(top, v - (kart.offroad ? spec.offroadDrag : 10) * dt);
  kart.v = v;

  // Turning: weaker at a standstill, reversed when backing up.
  const grip = 0.2 + 0.8 * Math.min(1, Math.abs(v) / 5);
  kart.h += -kart.steer * spec.turnRate * grip * (flying ? AIR_TURN : 1) * (v < -0.3 ? -1 : 1) * dt;
  kart.x += Math.sin(kart.h) * v * dt;
  kart.z += Math.cos(kart.h) * v * dt;

  // Where are we on the road? A barrier keeps us in.
  let loc = locate(track, kart.x, kart.z, kart.hint);
  const limit = track.half + spec.wallMargin;
  if (Math.abs(loc.lat) > limit) {
    const side = Math.sign(loc.lat), over = Math.abs(loc.lat) - limit;
    const ox = side * track.tz[loc.i], oz = -side * track.tx[loc.i]; // outward, unit length
    kart.x -= ox * over;
    kart.z -= oz * over;
    // Remove only the outward part of the velocity, so we slide along the wall.
    const dir = Math.sign(kart.v) || 1;
    let vx = Math.sin(kart.h) * kart.v, vz = Math.cos(kart.h) * kart.v;
    const out = vx * ox + vz * oz;
    if (out > 0) {
      vx -= out * ox;
      vz -= out * oz;
      const sp = Math.hypot(vx, vz);
      if (sp > 0.5) kart.h = Math.atan2(dir * vx, dir * vz); // line up with the wall
      kart.v = dir * sp * WALL_SCRUB;
    }
    loc = locate(track, kart.x, kart.z, loc.i);
  }
  kart.prog += lapDelta(track, loc.s, kart.s);
  kart.s = loc.s;
  kart.lat = loc.lat;
  kart.hint = loc.i;
  kart.offroad = Math.abs(loc.lat) > track.half;
  kart.lap = lapOf(kart, track, spec);

  if (flying) {
    dropSlide(kart);
    if (kart.air <= 0) { // landed: a trick earns the longer boost
      kart.boost = Math.max(kart.boost, kart.trick ? RAMP.trickBoost : RAMP.boost);
      kart.trick = 0;
    }
    return out;
  }
  const ahead = kart.v > 0 && forward(kart, track);

  // Ramps (the whole road width) and springs (one lane): the same take-off.
  const fast = ahead && kart.v > TAKEOFF;
  const spring = fast ? track.springs.findIndex((q) => Math.abs(lapDelta(track, kart.s, q.s)) <= SPRING.halfLen && Math.abs(kart.lat - q.lane * track.half) <= SPRING.halfWidth) : -1;
  if (spring >= 0 || (fast && track.ramps.some((r) => Math.abs(lapDelta(track, kart.s, r.s)) < RAMP.halfLen))) {
    out.spring = spring;
    kart.air = RAMP.air;
    dropSlide(kart);
    out.jump = true;
    return out;
  }

  // Secret paths: in from the outer part of the road, near the entrance.
  if (ahead && !kart.finished) {
    const i = track.cuts.findIndex((c) => Math.abs(lapDelta(track, kart.s, c.from)) <= SHORTCUT.mouth && kart.lat * c.side >= SHORTCUT.lane * track.half);
    if (i >= 0) {
      kart.cut = i;
      const c = track.cuts[i];
      kart.cutT = (kart.x - c.ax) * Math.sin(c.h) + (kart.z - c.az) * Math.cos(c.h); // along the line from where it really is
      out.secret = i;
      dropSlide(kart);
      return out;
    }
  }

  // Rides: the start passed this step, near enough to the lane.
  if (ahead && !kart.finished) {
    const i = track.rides.findIndex((r) => lapDelta(track, s0, r.s) < 0 && lapDelta(track, kart.s, r.s) >= 0 && Math.abs(kart.lat - r.lat) <= RIDE.catch);
    if (i >= 0) { kart.ride = i; kart.rideT = 0; out.ride = i; dropSlide(kart); return out; }
  }

  stepSlide(kart, input || NEUTRAL, track, spec, dt, out); // after the ramps, paths and rides, which end it

  // Streams: the boost is kept up for as long as the kart is in the strip.
  const stream = track.streams.findIndex((u) => kart.s >= u.s0 && kart.s <= u.s1 && Math.abs(kart.lat - u.lane * track.half) <= STREAM.halfWidth);
  if (stream >= 0) {
    kart.boost = Math.max(kart.boost, STREAM.boost * spec.boostTime);
    if (stream !== kart.stream) out.stream = stream;
  }
  kart.stream = stream;

  // Boost pads.
  let hit = -1;
  const pads = track.def.boosts || [];
  for (let i = 0; i < pads.length; i++) {
    const ds = lapDelta(track, kart.s, pads[i].at * track.length);
    if (Math.abs(ds) < PAD_HALF_LEN && Math.abs(kart.lat - pads[i].lane * track.half) < PAD_HALF_WIDTH) hit = i;
  }
  const fresh = hit >= 0 && hit !== kart.pad;
  if (fresh) kart.boost = Math.max(kart.boost, PAD_BOOST * spec.padTime);
  kart.pad = hit;
  if (fresh) out.pad = hit;
  return out;
}
