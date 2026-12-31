// What the host and the guests say to each other, and small helpers both sides share.
//
// guest -> host   hello {profile, id?, token}   profile {patch}   input {s,g,b,u,ts}   bye
//                 (`token` is a random secret the guest keeps; with `id` it claims its old seat back
//                 after a dropped connection. `bye` means the guest really left.)
// host -> guest   welcome {id,code,lobby}   full / busy / locked {}   lobby {lobby,note}
//                 start {trackId,laps,speed,sky,players}   snap {...see encodeSnap}
//                 toLobby   closed {reason}
// The lobby may carry `cup` (null, or { round, of, order, points, last, done }); see session.js.
// `lobby.locked` (boolean) means the host has closed the door: new players get `locked`, but a returning guest with its token still gets its seat.
// `lobby.speed` is a SPEEDS id (the race's speed class). `start.speed` carries it into the race; a missing or unknown one means DEFAULT_SPEED.
// `lobby.sky` is a SKIES id (weather and time of day), picked by the host like the speed. `start.sky` carries it; missing or unknown means DEFAULT_SKY.
// `start.players` is the race roster: up to FIELD racers (people and CPU racers). The lobby list holds only people, up to MAX_PLAYERS.
// A snapshot has `k` (one array per kart, in KART_FIELDS order, which ends with `fruit`, `trick`, `slide`, `charge`, `ride` and `rideT`),
// `b` (a 0/1 string, one per item box), `f` (a 0/1 string, one per fruit; the guest ignores it if its length is wrong),
// `h` (hazards), `a` (input acks) and `e` (events, if any: pickup, jump, fruit, spill, trick, slide, mini and the rest are passed on as they come).
// Every message is a plain JSON object with its kind in `t`.
import { RACERS, KARTS, ASSIST, DEFAULT_PROFILE, MAX_PLAYERS, FIELD, SPEEDS, DEFAULT_SPEED, SKIES, DEFAULT_SKY } from '../config.js';
import { trackById, TRACKS } from '../tracks/index.js';

// Consonants only: no vowels means no rude words, and no I, O or L means no look-alikes.
export const CODE_ALPHABET = 'BCDFGHJKMNPQRSTVWXYZ';

export function makeRoomCode(rand = Math.random) {
  let code = '';
  for (let i = 0; i < 4; i++) code += CODE_ALPHABET[Math.floor(rand() * CODE_ALPHABET.length)];
  return code;
}

// A guest's secret for reclaiming its seat. Not a password, just hard to guess by accident.
export function makeToken() {
  const c = globalThis.crypto;
  if (c && c.randomUUID) return c.randomUUID();
  return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2)).join('');
}
export const cleanToken = (t) => (typeof t === 'string' && t.length >= 8 && t.length <= 64 ? t : null);

export const normalizeCode = (code) => String(code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

// Profiles come from other devices: keep only known fields with sane values.
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export function cleanProfile(patch = {}, base = DEFAULT_PROFILE) {
  if (!isObj(patch)) patch = {};
  const out = { name: base.name, racer: base.racer, kart: base.kart, assist: base.assist, guide: base.guide, autoGas: base.autoGas };
  if (typeof patch.name === 'string' && patch.name.trim()) out.name = patch.name.trim().slice(0, 14);
  if (RACERS.some((r) => r.id === patch.racer)) out.racer = patch.racer;
  if (KARTS.some((k) => k.id === patch.kart)) out.kart = patch.kart;
  if (typeof patch.assist === 'boolean') out.assist = patch.assist;
  if (typeof patch.guide === 'string' && Object.hasOwn(ASSIST.levels, patch.guide)) out.guide = patch.guide;
  if (typeof patch.autoGas === 'boolean') out.autoGas = patch.autoGas;
  return out;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function cleanInput(i = {}, into = {}) {
  if (!isObj(i)) i = {};
  into.steer = clamp(+i.steer || 0, -1, 1);
  into.gas = i.gas ? 1 : 0;
  into.brake = i.brake ? 1 : 0;
  into.use = i.use ? 1 : 0;
  return into;
}

// Kart state travels as a flat array in this order (smaller than keyed objects).
export const KART_FIELDS = ['x', 'z', 'h', 'v', 'steer', 's', 'lat', 'hint', 'prog', 'lap', 'place',
  'finished', 'finishTime', 'offroad', 'isBot', 'item', 'rolling', 'holding', 'boost', 'bubble', 'comet', 'spin', 'slow', 'help', 'draft', 'lane', 'pad', 'air', 'cut', 'cutT', 'dodge', 'back', 'fruit', 'trick', 'slide', 'charge', 'ride', 'rideT'];

const r3 = (n) => Math.round(n * 1000) / 1000;
const pack = (v) => (typeof v === 'number' ? r3(v) : v);

// race -> wire. `acks` maps guest id to the timestamp of its latest input,
// so each guest can measure its own round trip.
export function encodeSnap(race, events, acks) {
  const msg = {
    t: 'snap', T: r3(race.time), ph: race.phase,
    k: race.karts.map((k) => KART_FIELDS.map((f) => pack(k[f]))),
    b: race.boxes.map((b) => (b.active ? 1 : 0)).join(''),
    f: (race.fruit || []).map((f) => (f.active ? 1 : 0)).join(''),
    h: race.hazards.map((h) => [h.id, h.type, r3(h.x), r3(h.z), h.owner]),
    a: acks,
  };
  if (events.length) msg.e = events;
  return msg;
}

// wire -> plain objects the guest can interpolate between.
export function decodeSnap(msg, ids) {
  return {
    T: msg.T, ph: msg.ph, boxes: msg.b, fruit: msg.f, events: msg.e || [], acks: msg.a || {},
    karts: msg.k.map((arr, i) => {
      const k = { id: ids[i] };
      KART_FIELDS.forEach((f, j) => { k[f] = arr[j]; });
      return k;
    }),
    hazards: msg.h.map(([id, type, x, z, owner]) => ({ id, type, x, z, owner })),
  };
}

// ---- what a guest accepts from the host (a bad host must not be able to break or freeze a guest) ----

const ID_MAX = 16;
const LAPS_MAX = 9; // the host's own range is 1..9 (see setOptions)
const BAD_CHARS = /[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g; // control and bidi override characters

// Text from another device that will be shown: plain characters only, bounded.
export const cleanText = (s, max) => (typeof s === 'string' ? s.replace(BAD_CHARS, '').trim().slice(0, max) : '');

const okId = (id) => typeof id === 'string' && id.length > 0 && id.length <= ID_MAX;
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const isPlayers = (a) => Array.isArray(a) && a.length > 0 && a.length <= FIELD && a.every((p) => isObj(p) && okId(p.id));
const numMap = (o, max) => isObj(o) && Object.keys(o).length <= max && Object.entries(o).every(([k, v]) => okId(k) && num(v));

// The cup keeps its shape if every part is well formed; otherwise there is no cup.
function cleanCup(c) {
  if (!isObj(c) || !Number.isInteger(c.round) || !Number.isInteger(c.of) || typeof c.done !== 'boolean') return null;
  if (c.round < 0 || c.of < 1 || c.of > TRACKS.length * 3) return null;
  if (!Array.isArray(c.order) || c.order.length > TRACKS.length || !c.order.every((id) => TRACKS.some((t) => t.id === id))) return null;
  if (!numMap(c.points, 32) || !(c.last === null || numMap(c.last, 32))) return null;
  return { round: c.round, of: c.of, order: [...c.order], points: { ...c.points }, last: c.last && { ...c.last }, done: c.done };
}

// A SPEEDS id from another device: a known one, else the fallback if that is known, else the default.
export const cleanSpeed = (id, fallback) => (SPEEDS.some((x) => x.id === id) ? id : SPEEDS.some((x) => x.id === fallback) ? fallback : DEFAULT_SPEED);

// A SKIES id from another device: same rule as the speed.
export const cleanSky = (id, fallback) => (SKIES.some((x) => x.id === id) ? id : SKIES.some((x) => x.id === fallback) ? fallback : DEFAULT_SKY);

// lobby -> a safe copy with only the fields the screens read, or null when it is not a lobby at all.
export function cleanLobby(lobby, fallback = {}) {
  if (!isObj(lobby) || !Array.isArray(lobby.players)) return null;
  const players = lobby.players.filter((p) => isObj(p) && okId(p.id)).slice(0, MAX_PLAYERS).map((p) => {
    const out = { id: p.id, ...cleanProfile(p), isHost: p.isHost === true, isBot: p.isBot === true };
    if (p.away === true) out.away = true;
    return out;
  });
  const laps = Number.isFinite(lobby.laps) ? Math.max(1, Math.min(LAPS_MAX, Math.round(lobby.laps))) : fallback.laps ?? 3;
  const known = TRACKS.some((t) => t.id === lobby.trackId);
  return {
    players,
    trackId: known ? lobby.trackId : fallback.trackId ?? trackById().id,
    laps,
    speed: cleanSpeed(lobby.speed, fallback.speed),
    sky: cleanSky(lobby.sky, fallback.sky),
    bots: typeof lobby.bots === 'boolean' ? lobby.bots : fallback.bots ?? true,
    cup: cleanCup(lobby.cup),
    locked: lobby.locked === true,
  };
}

// A `start` message the guest can build a race from.
export const validStart = (m) => isPlayers(m.players) && Number.isFinite(m.laps) && typeof m.trackId === 'string';

// Kart fields that are not plain numbers: true/false, a number or null, or a string or null.
const BOOLS = ['finished', 'offroad', 'isBot', 'holding'];
const NUM_OR_NULL = ['finishTime', 'dodge'];
const okKart = (a) => Array.isArray(a) && a.length === KART_FIELDS.length && KART_FIELDS.every((f, i) => {
  if (BOOLS.includes(f)) return typeof a[i] === 'boolean';
  if (NUM_OR_NULL.includes(f)) return a[i] === null || num(a[i]);
  if (f === 'ride') return Number.isInteger(a[i]) && a[i] >= -1;
  if (f === 'item') return a[i] === null || typeof a[i] === 'string';
  return num(a[i]);
});

// A `snap` message that matches the race the guest is watching.
export const validSnap = (m, kartCount) => Array.isArray(m.k) && m.k.length === kartCount && m.k.every(okKart)
  && num(m.T) && typeof m.ph === 'string' && typeof m.b === 'string'
  && typeof m.f === 'string' && m.f.length <= 256 && /^[01]*$/.test(m.f)
  && Array.isArray(m.h) && m.h.length <= 64 && m.h.every(Array.isArray)
  && (m.a === undefined || isObj(m.a))
  && (m.e === undefined || (Array.isArray(m.e) && m.e.length <= 128 && m.e.every(isObj)));
