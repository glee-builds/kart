// CPU drivers. They use the same guided follower as a player; this only
// chooses a lane, a speed, and when to let go of an item.
import { BOT } from '../config.js';
import { cruise } from './kart.js';
import { lapDelta } from './track.js';
import { rand } from './items.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A stable number per kart so each bot wanders on its own rhythm.
const phaseOf = (id) => [...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0);

// Raw input; the race passes it through guide() like any guided kart.
export function botInput(kart, race, track) {
  // Wander slowly across the road so bots do not all drive one line, but
  // line up for a boost pad that is coming.
  let want = 0.45 * Math.sin(race.time * 0.25 + phaseOf(kart.id));
  for (const pad of track.def.boosts || []) {
    const ahead = lapDelta(track, pad.at * track.length, kart.s);
    if (ahead > 0 && ahead < BOT.padSight) want = pad.lane;
  }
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
  return { steer, gas, brake: 0, use };
}
