// Runs seeded races with no screen and reports how spread out and how lively
// they are: `node tools/race-stats.mjs [races] [folder of another copy to measure]`.
// A "player" drives with guided steering and auto gas, either holding a
// lane, weaving the way a young driver does, or playing for skill (rocket
// start, then following the lane of a kart ahead to catch its slipstream); CPU racers fill the
// other seats (a full field of config.FIELD karts; SPEED=stampede picks a speed class). Then every racer and kart is raced by equal CPU drivers to
// show that no pick is far better or worse than another.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const N = Number(process.argv[2]) || 40;
const root = resolve(process.argv[3] || new URL('..', import.meta.url).pathname);
const load = (p) => import(pathToFileURL(resolve(root, p)).href);
const { createRace, stepRace } = await load('src/sim/race.js');
const { buildTrack } = await load('src/sim/track.js');
const { TRACKS } = await load('src/tracks/index.js');
const { TICK, RACERS, KARTS, FIELD } = await load('src/config.js');
const NOSLIDE = !!process.env.NOSLIDE; // NOSLIDE=1 turns the corner slide's payout off, to compare
const SPEED = process.env.SPEED; // optional speed class id: stroll | gallop | stampede
const { lapDelta } = await load('src/sim/track.js');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const fmt = (n) => n.toFixed(1).padStart(7);

// The lane the steady player holds (the grid lane): the quick line on these tracks.
const FAST_LANE = 0.4;
// What one scripted player does this step. `style`: 'steady', 'weave' or 'skilled'.
function drive(style, race, seed, held) {
  const me = race.karts[0], use = held > 0 && held < 1 ? 1 : 0;
  if (style === 'weave') return { steer: Math.sign(Math.sin(race.time * 0.8 + seed)), gas: 1, brake: 0, use };
  if (style === 'steady') return { steer: 0, gas: 1, brake: 0, use };
  // skilled: Brake through the countdown and let go just after GO. Then sit in the quick
  // left-hand lane, tuck in behind a kart ahead (within 30 m) when its lane is close to
  // that, and once the slipstream is charged (or right on its tail) pull out to pass.
  if (race.phase === 'countdown' || race.time < 0.1) return { steer: 0, gas: 1, brake: 1, use: 0 };
  let best = 30, ahead = null;
  for (const o of race.karts) {
    const ds = lapDelta(race.track, o.s, me.s);
    if (o !== me && ds > 0 && ds < best) { best = ds; ahead = o; }
  }
  let want = FAST_LANE;
  const lane = ahead ? clamp(ahead.lat / race.track.half, -1, 1) : 0;
  if (ahead && Math.abs(lane - FAST_LANE) < 0.35) want = me.draft >= 1 || best < 9 ? Math.min(0.8, lane + 0.4) : lane;
  return { steer: clamp((me.lane - want) * 4, -1, 1), gas: 1, brake: 0, use };
}

function playerRaces(track, style) {
  const out = { gap: [], finishGap: [], leads: [], swaps: [], place: [], time: [] };
  for (let seed = 1; seed <= N; seed++) {
    const players = Array.from({ length: FIELD }, (_, i) => ({
      id: i ? 'cpu' + i : 'me', name: 'P' + i, racer: RACERS[(i + seed) % RACERS.length].id, kart: KARTS[(i + seed) % KARTS.length].id,
      assist: true, autoGas: true, isBot: i > 0,
    }));
    const race = createRace(track, players, { seed, speed: SPEED });
    if (NOSLIDE) for (const id in race.specs) race.specs[id].noSlide = true;
    let leader = null, leads = 0, swaps = 0, myPlace = null, gaps = [], n = 0, held = 0;
    while (race.phase !== 'finished' && race.time < 400) {
      const me = race.karts[0];
      // Carries an item briefly, then lets go.
      held = me.item ? held + TICK : 0;
      stepRace(race, { me: drive(style, race, seed, held) }, TICK);
      if (race.phase !== 'racing' || race.firstFinish !== null) continue;
      const first = race.karts.find((k) => k.place === 1);
      if (leader !== null && first.id !== leader) leads++;
      leader = first.id;
      if (myPlace !== null && me.place !== myPlace) swaps++;
      myPlace = me.place;
      if (n++ % 30 === 0) { const p = race.karts.map((k) => k.prog); gaps.push(Math.max(...p) - Math.min(...p)); }
    }
    const p = race.karts.map((k) => k.prog);
    out.gap.push(mean(gaps)); out.finishGap.push(Math.max(...p) - Math.min(...p));
    out.leads.push(leads); out.swaps.push(swaps); out.place.push(race.karts[0].place); out.time.push(race.karts[0].finishTime || race.time);
  }
  console.log(`  player's finish time ${fmt(mean(out.time))} s`);
  console.log(`  first-to-last gap, mid-race average ${fmt(mean(out.gap))} m`);
  console.log(`  first-to-last gap when the winner finishes ${fmt(mean(out.finishGap))} m`);
  console.log(`  lead changes per race ${fmt(mean(out.leads))}`);
  console.log(`  player's place changes per race ${fmt(mean(out.swaps))}`);
  console.log(`  player's finishing place: ${Array.from({ length: FIELD }, (_, q) => q + 1).map((q) => `${q}: ${out.place.filter((x) => x === q).length}`).join('  ')}`);
}

// Equal CPU drivers, random racers, karts and grid seats: who wins how often?
function balance(track) {
  const tally = {};
  const note = (key, place) => { const t = (tally[key] ??= { n: 0, wins: 0, sum: 0 }); t.n++; t.sum += place; if (place === 1) t.wins++; };
  let r = 12345;
  const pick = (list) => list[((r = (Math.imul(r, 1103515245) + 12345) >>> 0) >>> 16) % list.length];
  for (let seed = 1; seed <= N * 15; seed++) {
    const players = Array.from({ length: FIELD }, (_, i) => ({ id: 'c' + i, name: 'C' + i, racer: pick(RACERS).id, kart: pick(KARTS).id, assist: true, autoGas: true, isBot: true }));
    const race = createRace(track, players, { seed, speed: SPEED });
    if (NOSLIDE) for (const id in race.specs) race.specs[id].noSlide = true;
    for (const id in race.pace) race.pace[id] = 0.95; // same driver in every seat
    while (race.finishedCount < FIELD && race.time < 400) stepRace(race, {}, TICK);
    race.karts.forEach((k, i) => { note('racer ' + players[i].racer, k.place); note('kart ' + players[i].kart, k.place); });
  }
  console.log(`  equal CPU drivers, ${N * 15} races (an even split is ${(100 / FIELD).toFixed(1)}% wins, average place ${((FIELD + 1) / 2).toFixed(2)}):`);
  for (const [key, t] of Object.entries(tally).sort()) console.log(`    ${key.padEnd(16)} wins ${(100 * t.wins / t.n).toFixed(0).padStart(3)}%   average place ${(t.sum / t.n).toFixed(2)}`);
}

for (const def of TRACKS) {
  const track = buildTrack(def);
  console.log(`${def.name}: ${N} races per driver, ${FIELD} karts${SPEED ? ', ' + SPEED : ''}, lap ${track.length.toFixed(0)} m`);
  console.log(' steady player (holds one lane):');
  playerRaces(track, 'steady');
  console.log(' weaving player (swings from side to side all race):');
  playerRaces(track, 'weave');
  console.log(' skilled player (rocket start, holds the slipstream):');
  playerRaces(track, 'skilled');
  if (!process.argv[3] && !process.env.NO_BALANCE) balance(track);
}
