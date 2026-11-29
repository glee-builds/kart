// The cup: one race on every track, points by finishing place. Pure state in, new state out;
// the host session decides when to call these and applies the result to lobby.cup.
// Shape: { round, of, order, points, last, done } (see protocol.js).

// A fresh cup over `trackIds`, starting at `startId` (unknown: the first track) and wrapping round.
export function newCup(trackIds, startId) {
  const at = Math.max(0, trackIds.indexOf(startId));
  return { round: 0, of: trackIds.length, order: trackIds.map((_, i) => trackIds[(at + i) % trackIds.length]), points: {}, last: null, done: false };
}

// The same tracks from the start again, nobody scoring yet (a new cup after a finished one).
export const restartCup = (cup) => ({ ...cup, round: 0, points: {}, last: null, done: false });

// Everyone in `ids` is on the table, at 0 if new. Points already won are kept.
export function seatCup(cup, ids) {
  const points = { ...cup.points };
  for (const id of ids) points[id] ||= 0;
  return { ...cup, points };
}

// Add one race's points. `results` is anything with { id, place } (the sim karts); a kart past the
// table, or without a place, gains 0. CPU racers are scored like anyone else. `last` is this race only.
export function awardCup(cup, results, table) {
  const points = { ...cup.points }, last = {};
  for (const k of results) {
    const gained = table[k.place - 1] || 0;
    last[k.id] = gained;
    points[k.id] = (points[k.id] || 0) + gained;
  }
  return { ...cup, points, last };
}

export const cupTrackId = (cup) => cup.order[cup.round];
export const isLastRound = (cup) => cup.round + 1 >= cup.of;

// Move on: the next round and its track, or the cup marked done (trackId null).
export function advanceCup(cup) {
  if (isLastRound(cup)) return { cup: { ...cup, done: true }, trackId: null };
  const next = { ...cup, round: cup.round + 1 };
  return { cup: next, trackId: cupTrackId(next) };
}
