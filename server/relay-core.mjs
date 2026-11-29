// Room logic for laptop mode (the Cloudflare Worker has its own copy, see cloudflare/worker.js,
// because Durable Objects have a different socket API).
//
// Protocol (shared by both relays)
//   URL   <base>/room/<CODE>?role=host | guest      CODE = 4 consonants from BCDFGHJKMNPQRSTVWXYZ
//   One host per room; a second host is closed 4009 "taken".
//   A guest with no host is closed 4004 "Room not found"; a 4th guest 4003 "Room is full".
//   Relay -> host:  {"join": id}  {"leave": id}  {"from": id, "d": <guest JSON>}
//   Host -> relay:  {"to": id | null, "d": <JSON>}   (null = every guest)
//   Guest -> relay: any JSON; guests receive just "d".
//   Host leaves: every guest is closed 4001 "Host left".
//   A socket sending over 1500 messages in 10 seconds is closed 1008 "Too many messages".
//   Text frames only, over 16 KB dropped. "ping" is answered "pong" and never passed on.

export const MAX_GUESTS = 3;
export const MAX_BYTES = 16 * 1024;
// Real play: host 20 a second, guest about 30. The window is long because a phone that
// stalls on weak wifi delivers everything it queued at once: 40 seconds' worth still fits.
export const MSG_WINDOW_MS = 10000;
export const MAX_MSGS = 1500;
const ROOM_PATH = /^\/room\/([BCDFGHJKMNPQRSTVWXYZ]{4})$/; // same letters as CODE_ALPHABET in src/net/protocol.js
const rate = new WeakMap(); // ws -> { t, n }, a fixed window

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
    if (room?.host) return ws.close(4009, 'taken');
    room = { host: ws, guests: new Map(), next: 1 };
    rooms.set(code, room);
    ws.on('message', (data, isBinary) => {
      const text = accept(ws, data, isBinary);
      if (text === null) return;
      try {
        const m = JSON.parse(text);
        if (!m || typeof m !== 'object' || m.d === undefined) return;
        const out = JSON.stringify(m.d);
        if (m.to == null) room.guests.forEach((g) => send(g, out));
        else if (room.guests.has(String(m.to))) send(room.guests.get(String(m.to)), out);
      } catch {} // a bad frame must never throw out of the listener
    });
    ws.on('close', () => {
      rooms.delete(code);
      room.guests.forEach((g) => g.close(4001, 'Host left'));
    });
    return;
  }
  if (!room) return ws.close(4004, 'Room not found');
  if (room.guests.size >= MAX_GUESTS) return ws.close(4003, 'Room is full');
  const id = 'g' + room.next++;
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
  const now = Date.now();
  let r = rate.get(ws);
  if (!r || now - r.t >= MSG_WINDOW_MS) rate.set(ws, (r = { t: now, n: 0 }));
  if (++r.n > MAX_MSGS) { ws.close(1008, 'Too many messages'); return null; }
  return text;
}
