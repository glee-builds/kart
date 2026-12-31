// The whole race: karts, boxes, hazards, places, events. Pure data in, data out.
import { COUNTDOWN, CATCH_UP, BOT, START_BOOST, DRAFT, DEFAULT_SPEED, speedById } from '../config.js';
import { kartSpec, makeKart, stepKart } from './kart.js';
import { lapDelta } from './track.js';
import { createBoxes, stepItems, rand } from './items.js';
import { createFruit, stepFruit } from './fruit.js';
import { botInput } from './bot.js';
import { bumpKarts, dodgeLane } from './crossing.js';

const NEUTRAL = { steer: 0, gas: 0, brake: 0, use: 0 };
const FINISH_GRACE = 20; // seconds the others get after the first finisher

// players: [{ id, name, racer, kart, assist, autoGas, isBot }], up to config.FIELD of them.
// speed: a config.SPEEDS id (missing or unknown: DEFAULT_SPEED).
export function createRace(track, players, { laps = track.def.laps || 3, seed = 1, speed } = {}) {
  const cls = speedById(speed);
  const race = {
    phase: 'countdown', time: -COUNTDOWN, laps,
    speed: cls.id, scale: cls.scale, // scale also speeds up the melon and the bees
    karts: players.map((p, i) => Object.assign(makeKart(p.id, i, track), { isBot: !!p.isBot })),
    boxes: createBoxes(track),
    fruit: createFruit(track),
    hazards: [],
    events: [],
    // Bookkeeping, all plain data so the whole race serialises.
    rng: seed >>> 0, nextId: 1,
    specs: Object.fromEntries(players.map((p) => [p.id, kartSpec(p, laps, cls.id)])),
    start: {}, rocketBots: [], trickBots: {}, botWait: {}, touch: {}, pace: {}, plan: {},
    lastCount: null, firstFinish: null, finishedCount: 0,
  };
  // Deal the CPU racers their paces in a random order.
  const paces = [...BOT.paces];
  for (const p of players) if (p.isBot) race.pace[p.id] = paces.splice(Math.floor(rand(race) * paces.length), 1)[0] ?? BOT.paces[BOT.paces.length - 1];
  // Each CPU racer gets a rocket start now and then (decided here, paid at GO).
  for (const p of players) if (p.isBot && rand(race) < BOT.rocket) race.rocketBots.push(p.id);
  // The track is shared and large: keep it out of JSON snapshots.
  Object.defineProperty(race, 'track', { value: track, enumerable: false });
  return race;
}

// Rocket start: Brake held through the countdown and let go within the window
// after GO; with auto gas off, a fresh Gas press in the window does it too.
// Anything else is a normal start, never a penalty.
function rocketStart(race, k, input) {
  const st = race.start[k.id] ??= { brake: false, gas: false };
  const earned = k.isBot ? race.rocketBots.includes(k.id)
    : (st.brake && !input.brake) || (!race.specs[k.id].autoGas && !st.gas && !!input.gas);
  st.brake = st.brake && !!input.brake; // once let go it cannot be armed again
  st.gas = !!input.gas;
  if (!earned || st.done || k.finished) return;
  st.done = true;
  k.boost = Math.max(k.boost, START_BOOST.time * race.specs[k.id].boostTime);
  race.events.push({ type: 'rocket', id: k.id });
}

// Slipstream: a kart on the ground close behind another kart, in its lane,
// charges up; pulling out lets it fall back twice as fast.
export function stepDraft(race, dt) {
  const track = race.track;
  for (const k of race.karts) {
    const inTow = !k.finished && k.air <= 0 && k.cut < 0 && k.ride < 0 && race.karts.some((o) => {
      if (o === k || o.cut >= 0 || o.ride >= 0 || o.v < 0.5 * race.specs[o.id].maxSpeed) return false;
      const ds = lapDelta(track, o.s, k.s);
      return ds > 0 && ds <= DRAFT.dist && Math.abs(o.lat - k.lat) <= DRAFT.width;
    });
    const before = k.draft;
    k.draft = inTow ? Math.min(1, before + dt / DRAFT.build) : Math.max(0, before - 2 * dt / DRAFT.build);
    if (before < 1 && k.draft >= 1) race.events.push({ type: 'draft', id: k.id });
  }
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
    if (early) { // karts hold still; note who is holding Brake / Gas for a rocket start
      for (const k of race.karts) {
        const i = (inputs && inputs[k.id]) || NEUTRAL;
        race.start[k.id] = { brake: !!i.brake, gas: !!i.gas };
      }
      return;
    }
    race.phase = 'racing';
    race.events.push({ type: 'go' });
  }

  const used = {}, justFinished = [];
  for (const k of race.karts) {
    // Bots, and karts past the line, drive themselves.
    const input = k.isBot || k.finished ? botInput(k, race, track) : (inputs && inputs[k.id]) || NEUTRAL;
    k.dodge = race.specs[k.id].assist ? dodgeLane(k, track, race.time) : null; // guided steering goes round animals
    used[k.id] = input;
    if (race.time <= START_BOOST.window + dt / 2) rocketStart(race, k, input);
    const lapBefore = k.lap;
    const did = stepKart(k, input, track, race.specs[k.id], dt);
    if (did.pad >= 0) race.events.push({ type: 'pad', id: k.id, pad: did.pad });
    if (did.jump) {
      race.events.push({ type: 'jump', id: k.id });
      if (k.isBot) race.trickBots[k.id] = rand(race) < BOT.trick; // decided once per jump
    }
    if (did.spring >= 0) race.events.push({ type: 'spring', id: k.id });
    if (did.stream >= 0) race.events.push({ type: 'stream', id: k.id });
    if (did.trick) race.events.push({ type: 'trick', id: k.id });
    if (did.slide) race.events.push({ type: 'slide', id: k.id });
    if (did.mini) race.events.push({ type: 'mini', id: k.id, level: did.mini });
    if (k.air <= 0) delete race.trickBots[k.id];
    if (did.secret >= 0) race.events.push({ type: 'secret', id: k.id, cut: did.secret });
    if (did.ride >= 0) race.events.push({ type: 'ride', id: k.id, ride: did.ride });
    if (k.lap > lapBefore) race.events.push({ type: 'lap', id: k.id, lap: k.lap });
    const over = k.prog - race.laps * track.length;
    if (!k.finished && over >= 0) {
      k.finished = true;
      k.finishTime = race.time - over / Math.max(k.v, 1); // the moment we crossed, not the step end
      race.specs[k.id] = { ...race.specs[k.id], assist: true, help: 1, autoGas: false }; // now drives itself
      race.finishedCount++;
      if (race.firstFinish === null) race.firstFinish = race.time;
      justFinished.push(k);
    }
  }

  for (const b of bumpKarts(race, race.time)) race.events.push({ type: 'animal', id: b.id, animal: b.kind });
  stepItems(race, used, dt);
  stepFruit(race, dt);
  stepDraft(race, dt);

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
