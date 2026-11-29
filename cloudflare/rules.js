// Pure rules for the relay, kept apart from worker.js so Node tests can import them
// (worker.js imports 'cloudflare:workers', which only exists on Cloudflare).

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
