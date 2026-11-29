// The relay protocol's pure parts, shared by both relays and their tests. Kept apart from
// worker.js because that imports 'cloudflare:workers', which only exists on Cloudflare.
// No Node or Cloudflare APIs in here: wrangler bundles it and server/ imports it.
//
// Protocol (implemented by cloudflare/worker.js and server/relay-core.mjs)
//   URL   <base>/room/<CODE>?role=host | guest      CODE = 4 consonants from BCDFGHJKMNPQRSTVWXYZ
//   One host per room; a second host is closed 4009 "taken".
//   A guest with no host is closed 4004 "Room not found"; a 4th guest 4003 "Room is full".
//   Guest ids are g1, g2, g3: a new guest gets the lowest id nobody is using.
//   Relay -> host:  {"join": id}  {"leave": id}  {"from": id, "d": <guest JSON>}
//   Host -> relay:  {"to": id | null, "d": <JSON>}   (null = every guest)
//   Guest -> relay: any JSON; guests receive just "d".
//   Host leaves: every guest is closed 4001 "Host left".
//   Worker only: 403 if a browser Origin is not allowed (originAllowed), 429 after too many
//   connection attempts from one address.
//   A socket sending over 1500 messages in 10 seconds is closed 1008 "Too many messages".
//   Text frames only, over 16 KB dropped. "ping" is answered "pong" and never passed on.

export const MAX_GUESTS = 3;
export const MAX_BYTES = 16 * 1024;
// Real play: host 20 a second, guest about 30. The window is long because a phone that
// stalls on weak wifi delivers everything it queued at once: 40 seconds' worth still fits.
export const MSG_WINDOW_MS = 10000;
export const MAX_MSGS = 1500;

// Close codes and reasons. src/net/relay.js maps the refusal codes to friendly messages.
export const CLOSE = Object.freeze({
  HOST_LEFT: Object.freeze({ code: 4001, reason: 'Host left' }),
  FULL: Object.freeze({ code: 4003, reason: 'Room is full' }),
  NOT_FOUND: Object.freeze({ code: 4004, reason: 'Room not found' }),
  TAKEN: Object.freeze({ code: 4009, reason: 'taken' }),
  TOO_FAST: Object.freeze({ code: 1008, reason: 'Too many messages' }),
});

// Same letters as CODE_ALPHABET in src/net/protocol.js: no vowels, so no rude words.
export const CODE_ALPHABET = 'BCDFGHJKMNPQRSTVWXYZ';
export const ROOM_PATH = new RegExp('^/room/([' + CODE_ALPHABET + ']{4})$');

export const ALLOWED_ORIGINS = ['https://glee-builds.github.io'];
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

// A browser always sends Origin on a WebSocket; Node clients and tools send none, and are allowed.
// This stops other web pages from using a visitor's browser against the relay.
// `extra` is a comma separated list of more exact origins (env.ALLOWED_ORIGINS).
export function originAllowed(origin, extra = '') {
  if (origin === null || origin === undefined) return true;
  let u;
  try { u = new URL(origin); } catch { return false; }
  if (u.origin === 'null' || u.origin !== origin) return false;
  if (LOCAL_HOSTS.includes(u.hostname) && (u.protocol === 'http:' || u.protocol === 'https:')) return true;
  const more = String(extra || '').split(',').map((s) => s.trim()).filter(Boolean);
  return ALLOWED_ORIGINS.includes(origin) || more.includes(origin);
}

// A host frame {to, d} becomes the text guests receive. `to` is null for every guest, else an id.
// Null for anything the relay should drop: bad JSON, a non-object, or no `d`.
export function parseHostFrame(text) {
  let m;
  try { m = JSON.parse(text); } catch { return null; }
  if (!m || typeof m !== 'object' || m.d === undefined) return null;
  return { to: m.to == null ? null : String(m.to), out: JSON.stringify(m.d) };
}

// Lowest unused guest id, so a guest who leaves frees their slot.
export function freeGuestId(usedIds) {
  const used = new Set(usedIds);
  let n = 1;
  while (used.has('g' + n)) n++;
  return 'g' + n;
}

// Fixed window per socket. `state` is { t: window start, n: count }, changed in place.
// True when this message is over the cap.
export const newRate = () => ({ t: -Infinity, n: 0 });
export function tooFast(state, now) {
  if (now - state.t >= MSG_WINDOW_MS) { state.t = now; state.n = 0; }
  return ++state.n > MAX_MSGS;
}
