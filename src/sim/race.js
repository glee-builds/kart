// The whole race: karts, boxes, hazards, places, events. Pure data in, data out.
import { COUNTDOWN, CATCH_UP, BOT } from '../config.js';
import { kartSpec, makeKart, stepKart } from './kart.js';
import { createBoxes, stepItems, rand } from './items.js';
import { botInput } from './bot.js';

const NEUTRAL = { steer: 0, gas: 0, brake: 0, use: 0 };
const FINISH_GRACE = 20; // seconds the others get after the first finisher

// players: [{ id, name, racer, kart, assist, autoGas, isBot }]
export function createRace(track, players, { laps = track.def.laps || 3, seed = 1 } = {}) {
  const race = {
    phase: 'countdown', time: -COUNTDOWN, laps,
    karts: players.map((p, i) => Object.assign(makeKart(p.id, i, track), { isBot: !!p.isBot })),
    boxes: createBoxes(track),
    hazards: [],
    events: [],
    // Bookkeeping, all plain data so the whole race serialises.
    rng: seed >>> 0, nextId: 1,
    specs: Object.fromEntries(players.map((p) => [p.id, kartSpec(p, laps)])),
    botWait: {}, touch: {}, pace: {}, plan: {},
    lastCount: null, firstFinish: null, finishedCount: 0,
  };
  // Deal the CPU racers their paces in a random order.
  const paces = [...BOT.paces];
  for (const p of players) if (p.isBot) race.pace[p.id] = paces.splice(Math.floor(rand(race) * paces.length), 1)[0] ?? BOT.paces[BOT.paces.length - 1];
  // The track is shared and large: keep it out of JSON snapshots.
  Object.defineProperty(race, 'track', { value: track, enumerable: false });
  return race;
}

export function stepRace(race, inputs, dt) {
  const track = race.track;
  race.events = [];
  race.time += dt;

  if (race.phase === 'countdown') {
    const early = race.time < -1e-9; // tolerate float drift at GO
    const n = Math.ceil(-race.time - 1e-9);
    if (early && n !== race.lastCount) {
      race.lastCount = n;
      race.events.push({ type: 'count', n });
    }
    if (early) return; // karts hold still
    race.phase = 'racing';
    race.events.push({ type: 'go' });
  }

  const used = {}, justFinished = [];
  for (const k of race.karts) {
    // Bots, and karts past the line, drive themselves.
    const input = k.isBot || k.finished ? botInput(k, race, track) : (inputs && inputs[k.id]) || NEUTRAL;
    used[k.id] = input;
    const lapBefore = k.lap;
    const did = stepKart(k, input, track, race.specs[k.id], dt);
    if (did.pad >= 0) race.events.push({ type: 'pad', id: k.id, pad: did.pad });
    if (did.jump) race.events.push({ type: 'jump', id: k.id });
    if (did.secret >= 0) race.events.push({ type: 'secret', id: k.id, cut: did.secret });
    if (k.lap > lapBefore) race.events.push({ type: 'lap', id: k.id, lap: k.lap });
    const over = k.prog - race.laps * track.length;
    if (!k.finished && over >= 0) {
      k.finished = true;
      k.finishTime = race.time - over / Math.max(k.v, 1); // the moment we crossed, not the step end
      race.specs[k.id] = { ...race.specs[k.id], assist: true, autoGas: false }; // now drives itself
      race.finishedCount++;
      if (race.firstFinish === null) race.firstFinish = race.time;
      justFinished.push(k);
    }
  }

  stepItems(race, used, dt);

  // Places: finishers by time, everyone else by distance raced.
  const order = [...race.karts].sort((a, b) =>
    a.finished && b.finished ? a.finishTime - b.finishTime : a.finished ? -1 : b.finished ? 1 : b.prog - a.prog);
  order.forEach((k, i) => { k.place = i + 1; });
  // Whoever is behind gets a little extra top speed (see CATCH_UP).
  const lead = Math.max(...race.karts.map((k) => k.prog));
  for (const k of race.karts) k.help = Math.min(1, (lead - k.prog) / CATCH_UP.gap);
  for (const k of justFinished) race.events.push({ type: 'finish', id: k.id, place: k.place });

  if (race.phase === 'racing' && race.firstFinish !== null) {
    const humans = race.karts.filter((k) => !k.isBot);
    const all = (humans.length ? humans : race.karts).every((k) => k.finished);
    if (all || race.time - race.firstFinish >= FINISH_GRACE) race.phase = 'finished';
  }
}
