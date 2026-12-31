// CPU drivers. They use the same guided follower as a player; this only
// chooses a lane, a speed, and when to let go of an item.
import { BOT, SHORTCUT } from '../config.js';
import { cruise } from './kart.js';
import { lapDelta } from './track.js';
import { rand } from './items.js';

const TAKE_PATH = 1 / 2; // share of passes on which a CPU racer uses a secret path
const PATH_SIGHT = 60; // metres before the entrance that it moves over
const FRUIT_SIGHT = 40; // metres ahead that it leans toward a fruit (pads and secret paths win)
const TAKE_RIDE = 1 / 2; // share of laps on which a CPU racer takes a ride
const RIDE_SIGHT = 50; // metres before the start that it moves over
const PATH_LANE = 0.6; // how far toward the side it drives (the entrance needs SHORTCUT.lane)

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A stable number per kart so each bot wanders on its own rhythm.
const phaseOf = (id) => [...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0);

// Raw input; the race passes it through guide() like any guided kart.
export function botInput(kart, race, track) {
  // Wander slowly across the road so bots do not all drive one line, but
  // line up for a boost pad, spring or stream that is coming.
  let want = 0.45 * Math.sin(race.time * 0.25 + phaseOf(kart.id));
  let nearest = FRUIT_SIGHT;
  for (const f of race.fruit || []) {
    const ahead = lapDelta(track, f.s, kart.s);
    if (f.active && ahead > 0 && ahead < nearest) { nearest = ahead; want = f.lat / track.half; }
  }
  for (const u of track.streams) { // and stay in it to its end
    const ahead = lapDelta(track, u.s0, kart.s);
    if (ahead > -u.len && ahead < BOT.padSight) want = u.lane;
  }
  for (const pad of track.def.boosts || []) {
    const ahead = lapDelta(track, pad.at * track.length, kart.s);
    if (ahead > 0 && ahead < BOT.padSight) want = pad.lane;
  }
  for (const q of track.springs) {
    const ahead = lapDelta(track, q.s, kart.s);
    if (ahead > 0 && ahead < BOT.padSight) want = q.lane;
  }
  // Now and then, head for a secret path: decided per racer per lap.
  const plan = race.plan[kart.id] = race.plan[kart.id]?.lap === kart.lap ? race.plan[kart.id] : { lap: kart.lap, take: track.cuts.map(() => rand(race) < TAKE_PATH), ride: track.rides.map(() => rand(race) < TAKE_RIDE) };
  track.cuts.forEach((c, i) => {
    const ahead = lapDelta(track, c.from, kart.s);
    if (plan.take[i] && ahead > -SHORTCUT.mouth && ahead < PATH_SIGHT) want = c.side * PATH_LANE;
  });
  track.rides.forEach((r, i) => {
    const ahead = lapDelta(track, r.s, kart.s);
    if (plan.ride[i] && ahead > -2 && ahead < RIDE_SIGHT) want = r.lane;
  });
  const steer = clamp((kart.lane - want) * 4, -1, 1); // lane above target: steer right

  // Each bot has its own pace for this race; one that is ahead of every
  // player eases off so a young player stays in the race.
  const humans = race.karts.filter((k) => !k.isBot);
  const leading = humans.length > 0 && humans.every((h) => kart.prog > h.prog);
  // The pace swells and fades over the race, so the order keeps changing;
  // above 1 it becomes a little real extra speed (kart.surge, see cruise()).
  const pace = (race.pace[kart.id] || BOT.paces[0]) + BOT.surge * Math.sin((race.time / BOT.surgeEvery) * 2 * Math.PI + phaseOf(kart.id));
  kart.surge = Math.max(0, pace - 1);
  const ease = kart.finished ? 0.5 : Math.min(1, leading ? Math.min(pace, BOT.leadEase) : pace);
  if (leading) kart.surge = 0;
  const gas = kart.boost > 0 || kart.comet > 0 || kart.v < cruise(kart, race.specs[kart.id]) * ease ? 1 : 0;

  // Hold the item button for a second or three, then let go to use it.
  let use = 0;
  if (kart.item && kart.rolling <= 0) {
    const w = race.botWait[kart.id];
    if (!w || w.item !== kart.item) race.botWait[kart.id] = { item: kart.item, at: race.time + 1 + rand(race) * 2 };
    else if (race.time < w.at) use = 1;
    else delete race.botWait[kart.id];
  }
  // A planned trick: press Brake in the air (stepKart reads the fresh press).
  const brake = race.trickBots?.[kart.id] && kart.air > 0 ? 1 : 0;
  return { steer, gas, brake, use };
}
