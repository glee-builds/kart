// Best times, trophies, cups won and counts of races and wins, kept on this device only (localStorage).
// Safe when storage is missing or full: the numbers then last until the page closes.
// Only the local player's own finished races are recorded; the caller passes those.
// Best times never mix speed classes. What was saved before classes existed is the 'gallop' set
// (`tracks`, kept as it was); the other classes live under `speeds`.
// A track's `layout` number goes up when its road changes shape. A best time or best lap saved on
// an older layout is dropped, because the new lap is a different length; the best place, and so
// its trophy, is kept. A record on a layout above 1 carries that number as `layout`.
import { SPEEDS, DEFAULT_SPEED } from '../config.js';
import { TRACKS } from '../tracks/index.js';

const KEY = 'safarisprint.records.v1';
export const TROPHY = ['gold', 'silver', 'bronze']; // 1st, 2nd, 3rd place
export const trophyFor = (place) => TROPHY[place - 1] ?? null;

const known = (id) => (SPEEDS.some((x) => x.id === id) ? id : DEFAULT_SPEED);
const good = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

function defaultStorage() { try { return globalThis.localStorage ?? null; } catch { return null; } }

// storage: anything with getItem / setItem (tests pass a stub).
// layouts: { trackId: layout number } for the tracks as they are now (a track not listed is on layout 1).
export function createRecords(storage = defaultStorage(), layouts = Object.fromEntries(TRACKS.map((t) => [t.id, t.layout ?? 1]))) {
  const layoutOf = (id) => (Number.isInteger(layouts?.[id]) ? layouts[id] : 1);
  const blank = (id) => ({ time: null, lap: null, place: null, ...(layoutOf(id) > 1 ? { layout: layoutOf(id) } : {}) });
  let data = { tracks: {}, speeds: {}, cups: 0, races: 0, wins: 0 };
  const clean = (src) => {
    const out = {};
    for (const [id, t] of Object.entries(src ?? {})) {
      if (!t || typeof t !== 'object') continue;
      const same = (Number.isInteger(t.layout) ? t.layout : 1) === layoutOf(id); // times from another layout are not kept
      out[id] = { ...blank(id), time: same && good(t.time) ? t.time : null, lap: same && good(t.lap) ? t.lap : null, place: Number.isInteger(t.place) && t.place >= 1 ? t.place : null };
    }
    return out;
  };
  try {
    const saved = JSON.parse(storage?.getItem(KEY));
    if (saved && typeof saved === 'object') {
      const count = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
      data.cups = count(saved.cups); data.races = count(saved.races); data.wins = count(saved.wins);
      data.tracks = clean(saved.tracks);
      for (const x of SPEEDS) if (x.id !== DEFAULT_SPEED && saved.speeds?.[x.id]) data.speeds[x.id] = clean(saved.speeds[x.id].tracks ?? saved.speeds[x.id]);
    }
  } catch { /* no storage, or bad data: start empty */ }
  // the records of one class: the old `tracks` object for the default class, `speeds[id]` for the others
  const setOf = (speed) => { const id = known(speed); return id === DEFAULT_SPEED ? data.tracks : (data.speeds[id] ??= {}); };
  const save = () => { try { storage?.setItem(KEY, JSON.stringify({ tracks: data.tracks, cups: data.cups, races: data.races, wins: data.wins, speeds: Object.fromEntries(Object.entries(data.speeds).map(([id, tracks]) => [id, { tracks }])) })); } catch { /* ignore */ } };

  return {
    // { time, lap, place } with null for anything not set yet, or null when the track has no record in that class
    get(trackId, speed = DEFAULT_SPEED) { const t = setOf(speed)[trackId]; return t ? { time: t.time, lap: t.lap, place: t.place } : null; },
    get cups() { return data.cups; },
    // Races finished and races won on this device, counted since this was added (older races are not known).
    get races() { return data.races; },
    get wins() { return data.wins; },
    // trophies: records (per speed class and track) whose best place is 1st, 2nd or 3rd. Counted from what is stored.
    trophies() {
      const sets = [data.tracks, ...Object.values(data.speeds)];
      return sets.reduce((n, set) => n + Object.values(set).filter((t) => t.place >= 1 && t.place <= 3).length, 0);
    },
    // result: { trackId, speed, finished, time, lap, place } (a missing or unknown speed counts as the default class). Returns what was newly beaten:
    // { time, lap, place } booleans. A first finish on a track counts as beating it.
    record({ trackId, speed, finished, time, lap, place } = {}) {
      const none = { time: false, lap: false, place: false };
      if (!finished || !trackId || !good(time)) return none;
      const t = setOf(speed)[trackId] ??= blank(trackId);
      data.races += 1;
      if (place === 1) data.wins += 1;
      const beat = {
        time: t.time == null || time < t.time,
        lap: good(lap) && (t.lap == null || lap < t.lap),
        place: Number.isInteger(place) && place >= 1 && (t.place == null || place < t.place),
      };
      if (beat.time) t.time = time;
      if (beat.lap) t.lap = lap;
      if (beat.place) t.place = place;
      save();
      return beat;
    },
    cupWon() { data.cups += 1; save(); return data.cups; },
  };
}

export const records = createRecords();

// Cup standings, best first. cup = { points: { id: n }, last: { id: gained } | null }; roster = [{ id, name, racer, isMe }].
// Ties on points go to whoever gained most in the last race, then to roster order, so there is always one winner.
export function standings(cup, roster = []) {
  const points = cup?.points ?? {}, last = cup?.last ?? {};
  const ids = [...new Set([...roster.map((r) => r.id), ...Object.keys(points)])];
  const info = (id) => roster.find((r) => r.id === id) ?? {};
  return ids
    .map((id, i) => ({ id, i, ...info(id), points: points[id] ?? 0, gained: last[id] ?? 0 }))
    .sort((a, b) => b.points - a.points || b.gained - a.gained || a.i - b.i)
    .map(({ i, ...r }, k) => ({ ...r, rank: k + 1 }));
}
