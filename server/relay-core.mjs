// Room logic for laptop mode (the Cloudflare Worker has its own copy, see cloudflare/worker.js,
// because Durable Objects have a different socket API).
//
// Protocol (shared by both relays)
//   URL   <base>/room/<CODE>?role=host | guest      CODE = 4 capital letters
//   One host per room; a second host is closed 4009 "taken".
//   A guest with no host is closed 4004 "Room not found"; a 4th guest 4003 "Room is full".
//   Relay -> host:  {"join": id}  {"leave": id}  {"from": id, "d": <guest JSON>}
//   Host -> relay:  {"to": id | null, "d": <JSON>}   (null = every guest)
//   Guest -> relay: any JSON; guests receive just "d".
//   Host leaves: every guest is closed 4001 "Host left".
//   Text frames only, over 16 KB dropped. "ping" is answered "pong" and never passed on.

export const MAX_GUESTS = 3;
export const MAX_BYTES = 16 * 1024;
const ROOM_PATH = /^\/room\/([A-Z]{4})$/;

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
      let m;
      try { m = JSON.parse(text); } catch { return; }
      const out = JSON.stringify(m.d);
      if (m.to == null) room.guests.forEach((g) => send(g, out));
      else if (room.guests.has(String(m.to))) send(room.guests.get(String(m.to)), out);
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

// Returns the text to relay, or null for pings, binary and oversized frames.
function accept(ws, data, isBinary) {
  if (isBinary || data.length > MAX_BYTES) return null;
  const text = data.toString();
  if (text === 'ping') { send(ws, 'pong'); return null; }
  return text;
}
