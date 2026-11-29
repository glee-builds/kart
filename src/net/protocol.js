// What the host and the guests say to each other, and small helpers both sides share.
//
// guest -> host   hello {profile, id?, token}   profile {patch}   input {s,g,b,u,ts}   bye
//                 (`token` is a random secret the guest keeps; with `id` it claims its old seat back
//                 after a dropped connection. `bye` means the guest really left.)
// host -> guest   welcome {id,code,lobby}   full / busy {}   lobby {lobby,note}
//                 start {trackId,laps,players}   snap {...see encodeSnap}
//                 toLobby   closed {reason}
// The lobby may carry `cup` (null, or { round, of, order, points, last, done }); see session.js.
// Every message is a plain JSON object with its kind in `t`.
import { RACERS, KARTS, DEFAULT_PROFILE } from '../config.js';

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
export function cleanProfile(patch = {}, base = DEFAULT_PROFILE) {
  const out = { name: base.name, racer: base.racer, kart: base.kart, assist: base.assist, autoGas: base.autoGas };
  if (typeof patch.name === 'string' && patch.name.trim()) out.name = patch.name.trim().slice(0, 14);
  if (RACERS.some((r) => r.id === patch.racer)) out.racer = patch.racer;
  if (KARTS.some((k) => k.id === patch.kart)) out.kart = patch.kart;
  if (typeof patch.assist === 'boolean') out.assist = patch.assist;
  if (typeof patch.autoGas === 'boolean') out.autoGas = patch.autoGas;
  return out;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function cleanInput(i = {}, into = {}) {
  into.steer = clamp(+i.steer || 0, -1, 1);
  into.gas = i.gas ? 1 : 0;
  into.brake = i.brake ? 1 : 0;
  into.use = i.use ? 1 : 0;
  return into;
}

// Kart state travels as a flat array in this order (smaller than keyed objects).
export const KART_FIELDS = ['x', 'z', 'h', 'v', 'steer', 's', 'lat', 'hint', 'prog', 'lap', 'place',
  'finished', 'finishTime', 'offroad', 'isBot', 'item', 'rolling', 'holding', 'boost', 'bubble', 'comet', 'spin', 'slow', 'help', 'draft', 'lane', 'pad', 'air', 'cut', 'cutT', 'dodge', 'back'];

const r3 = (n) => Math.round(n * 1000) / 1000;
const pack = (v) => (typeof v === 'number' ? r3(v) : v);

// race -> wire. `acks` maps guest id to the timestamp of its latest input,
// so each guest can measure its own round trip.
export function encodeSnap(race, events, acks) {
  const msg = {
    t: 'snap', T: r3(race.time), ph: race.phase,
    k: race.karts.map((k) => KART_FIELDS.map((f) => pack(k[f]))),
    b: race.boxes.map((b) => (b.active ? 1 : 0)).join(''),
    h: race.hazards.map((h) => [h.id, h.type, r3(h.x), r3(h.z), h.owner]),
    a: acks,
  };
  if (events.length) msg.e = events;
  return msg;
}

// wire -> plain objects the guest can interpolate between.
export function decodeSnap(msg, ids) {
  return {
    T: msg.T, ph: msg.ph, boxes: msg.b, events: msg.e || [], acks: msg.a || {},
    karts: msg.k.map((arr, i) => {
      const k = { id: ids[i] };
      KART_FIELDS.forEach((f, j) => { k[f] = arr[j]; });
      return k;
    }),
    hazards: msg.h.map(([id, type, x, z, owner]) => ({ id, type, x, z, owner })),
  };
}
