// Best times, trophies and cups won, kept on this device only (localStorage).
// Safe when storage is missing or full: the numbers then last until the page closes.
// Only the local player's own finished races are recorded; the caller passes those.

const KEY = 'safarisprint.records.v1';
export const TROPHY = ['gold', 'silver', 'bronze']; // 1st, 2nd, 3rd place
export const trophyFor = (place) => TROPHY[place - 1] ?? null;

const good = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

function defaultStorage() { try { return globalThis.localStorage ?? null; } catch { return null; } }

// storage: anything with getItem / setItem (tests pass a stub).
export function createRecords(storage = defaultStorage()) {
  let data = { tracks: {}, cups: 0 };
  try {
    const saved = JSON.parse(storage?.getItem(KEY));
    if (saved && typeof saved === 'object') {
      data.cups = Number.isInteger(saved.cups) && saved.cups > 0 ? saved.cups : 0;
      for (const [id, t] of Object.entries(saved.tracks ?? {})) {
        if (!t || typeof t !== 'object') continue;
        data.tracks[id] = { time: good(t.time) ? t.time : null, lap: good(t.lap) ? t.lap : null, place: Number.isInteger(t.place) && t.place >= 1 ? t.place : null };
      }
    }
  } catch { /* no storage, or bad data: start empty */ }
  const save = () => { try { storage?.setItem(KEY, JSON.stringify(data)); } catch { /* ignore */ } };

  return {
    // { time, lap, place } with null for anything not set yet, or null when the track has no record
    get(trackId) { const t = data.tracks[trackId]; return t ? { ...t } : null; },
    get cups() { return data.cups; },
    // result: { trackId, finished, time, lap, place }. Returns what was newly beaten:
    // { time, lap, place } booleans. A first finish on a track counts as beating it.
    record({ trackId, finished, time, lap, place } = {}) {
      const none = { time: false, lap: false, place: false };
      if (!finished || !trackId || !good(time)) return none;
      const t = data.tracks[trackId] ??= { time: null, lap: null, place: null };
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
