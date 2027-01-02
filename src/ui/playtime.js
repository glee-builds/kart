// The daily play time limit, kept on this device only (localStorage).
// A grown-up picks a limit in minutes (or 0 for none). All time with the game open and on screen counts (main.js adds it each frame). The count starts
// again each day, by the device's own calendar. Safe when storage is missing or full.
const KEY = 'safarisprint.playtime.v1';
export const STEP = 5, MAX_LIMIT = 90; // the limit moves in five-minute steps, up to an hour and a half
export const LIMITS = [0, ...Array.from({ length: MAX_LIMIT / STEP }, (_, i) => (i + 1) * STEP)]; // minutes a day; 0 is no limit
export const DEFAULT_LIMIT = 10;
export const EXTRA = 5; // minutes one "add time" gives

function defaultStorage() { try { return globalThis.localStorage ?? null; } catch { return null; } }
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

// storage: anything with getItem / setItem. today: () => a string that changes when the day does (tests pass their own).
export function createPlaytime(storage = defaultStorage(), today = localDay) {
  // used and extra in seconds. chosen: a parent has set the limit on this device; until then the default applies,
  // so a change to the default reaches devices that were never set by hand.
  const data = { limit: DEFAULT_LIMIT, chosen: false, day: today(), used: 0, extra: 0 };
  try {
    const saved = JSON.parse(storage?.getItem(KEY));
    if (saved && typeof saved === 'object') {
      if (saved.chosen === true && LIMITS.includes(saved.limit)) { data.limit = saved.limit; data.chosen = true; }
      if (saved.day === data.day) {
        if (Number.isFinite(saved.used) && saved.used > 0) data.used = saved.used;
        if (Number.isFinite(saved.extra) && saved.extra > 0) data.extra = saved.extra;
      }
    }
  } catch { /* no storage, or bad data: start fresh */ }
  let unsaved = 0;
  const save = () => { unsaved = 0; try { storage?.setItem(KEY, JSON.stringify(data)); } catch { /* ignore */ } };
  const roll = () => { const d = today(); if (d !== data.day) { data.day = d; data.used = 0; data.extra = 0; save(); } };
  const left = () => (data.limit === 0 ? Infinity : Math.max(0, data.limit * 60 + data.extra - data.used));

  return {
    get limit() { return data.limit; },
    // seconds of play left today (Infinity with no limit)
    remaining() { roll(); return left(); },
    over() { roll(); return left() <= 0; },
    // whole minutes played today
    usedMinutes() { roll(); return Math.floor(data.used / 60); },
    // dt seconds of play. Saved every few seconds, and at once when the limit is reached.
    add(dt) {
      if (!(dt > 0)) return;
      roll();
      const was = left() > 0;
      data.used += dt; unsaved += dt;
      if (unsaved >= 5 || (was && left() <= 0)) save();
    },
    setLimit(minutes) { if (!LIMITS.includes(minutes)) return; roll(); data.limit = minutes; data.chosen = true; save(); },
    // One step down or up: 5, 10 ... 90, then no limit. It stops at each end.
    stepLimit(dir) {
      const order = [...LIMITS.slice(1), 0], i = order.indexOf(data.limit) + Math.sign(dir);
      if (i >= 0 && i < order.length) this.setLimit(order[i]);
    },
    // EXTRA more minutes from now, however far past the limit a last race ran.
    addTime() {
      roll();
      if (data.limit === 0) return;
      data.extra = Math.max(data.extra, data.used - data.limit * 60) + EXTRA * 60;
      save();
    },
  };
}

export const playtime = createPlaytime();
