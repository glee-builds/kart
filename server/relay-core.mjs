// Room logic for laptop mode (the Cloudflare Worker has its own copy, see cloudflare/worker.js,
// because Durable Objects have a different socket API).
// The protocol is described once, at the top of cloudflare/rules.js (shared with the Worker).
import { ROOM_PATH, CLOSE, MAX_GUESTS, MAX_BYTES, MSG_WINDOW_MS, MAX_MSGS, parseHostFrame, freeGuestId, newRate, tooFast } from '../cloudflare/rules.js';

export { MAX_GUESTS, MAX_BYTES, MSG_WINDOW_MS, MAX_MSGS };
const rate = new WeakMap(); // ws -> { t, n }

const rooms = new Map(); // code -> { host, guests: Map(id -> ws) }

export function parseRoomUrl(url) {
  const u = new URL(url, 'http://x');
  const m = ROOM_PATH.exec(u.pathname);
  const role = u.searchParams.get('role');
  if (!m || (role !== 'host' && role !== 'guest')) return null;
  return { code: m[1], role };
}

const send = (ws, text) => { if (ws.readyState === 1) ws.send(text); };

// Attach a freshly upgraded socket to its room.
export function join(ws, { code, role }) {
  let room = rooms.get(code);
  ws.on('error', () => {});
  if (role === 'host') {
    if (room?.host) return ws.close(CLOSE.TAKEN.code, CLOSE.TAKEN.reason);
    room = { host: ws, guests: new Map() };
    rooms.set(code, room);
    ws.on('message', (data, isBinary) => {
      const text = accept(ws, data, isBinary);
      if (text === null) return;
      const frame = parseHostFrame(text);
      if (!frame) return;
      if (frame.to === null) room.guests.forEach((g) => send(g, frame.out));
      else if (room.guests.has(frame.to)) send(room.guests.get(frame.to), frame.out);
    });
    ws.on('close', () => {
      rooms.delete(code);
      room.guests.forEach((g) => g.close(CLOSE.HOST_LEFT.code, CLOSE.HOST_LEFT.reason));
    });
    return;
  }
  if (!room) return ws.close(CLOSE.NOT_FOUND.code, CLOSE.NOT_FOUND.reason);
  if (room.guests.size >= MAX_GUESTS) return ws.close(CLOSE.FULL.code, CLOSE.FULL.reason);
  const id = freeGuestId(room.guests.keys());
  room.guests.set(id, ws);
  send(room.host, JSON.stringify({ join: id }));
  ws.on('message', (data, isBinary) => {
    const text = accept(ws, data, isBinary);
    if (text === null) return;
    try { send(room.host, JSON.stringify({ from: id, d: JSON.parse(text) })); } catch {}
  });
  ws.on('close', () => {
    if (room.guests.get(id) !== ws) return;
    room.guests.delete(id);
    send(room.host, JSON.stringify({ leave: id }));
  });
}

// Returns the text to relay, or null for pings, binary, oversized and too-fast frames.
function accept(ws, data, isBinary) {
  if (isBinary || data.length > MAX_BYTES) return null;
  const text = data.toString();
  if (text === 'ping') { send(ws, 'pong'); return null; }
  let r = rate.get(ws);
  if (!r) rate.set(ws, (r = newRate()));
  if (tooFast(r, Date.now())) { ws.close(CLOSE.TOO_FAST.code, CLOSE.TOO_FAST.reason); return null; }
  return text;
}
