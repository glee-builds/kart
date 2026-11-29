// CPU drivers. They use the same guided follower as a player; this only
// chooses a lane, a speed, and when to use an item.
import { PHYS, BOT } from '../config.js';
import { rand } from './items.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A stable number per kart so each bot wanders on its own rhythm.
const phaseOf = (id) => [...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0);

// Raw input; the race passes it through guide() like any guided kart.
export function botInput(kart, race, track) {
  // Wander slowly across the road so bots do not all drive one line.
  const want = 0.45 * Math.sin(race.time * 0.25 + phaseOf(kart.id));
  const steer = clamp((kart.lane - want) * 4, -1, 1); // lane above target: steer right

  // Ease off when ahead of every human so a young player stays in the race.
  const humans = race.karts.filter((k) => !k.isBot);
  const leading = humans.length > 0 && humans.every((h) => kart.prog > h.prog);
  const ease = kart.finished ? 0.5 : leading ? BOT.leadEase : BOT.speed;
  const gas = kart.boost > 0 || kart.comet > 0 || kart.v < PHYS.maxSpeed * ease ? 1 : 0;

  // Use an item a second or three after getting it.
  let use = 0;
  if (kart.item && kart.rolling <= 0) {
    const w = race.botWait[kart.id];
    if (!w || w.item !== kart.item) race.botWait[kart.id] = { item: kart.item, at: race.time + 1 + rand(race) * 2 };
    else if (race.time >= w.at) {
      use = 1;
      delete race.botWait[kart.id];
    }
  }
  return { steer, gas, brake: 0, use };
}
