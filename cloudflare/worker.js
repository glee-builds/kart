// Safari Sprint relay on Cloudflare: one Durable Object per 4-letter room code.
// A relay passes messages along and never looks inside them.
//
// Protocol (same as server/relay-core.mjs)
//   URL   <base>/room/<CODE>?role=host | guest      CODE = 4 consonants from BCDFGHJKMNPQRSTVWXYZ
//   One host per room; a second host is closed 4009 "taken".
//   A guest with no host is closed 4004 "Room not found"; a 4th guest 4003 "Room is full".
//   Relay -> host:  {"join": id}  {"leave": id}  {"from": id, "d": <guest JSON>}
//   Host -> relay:  {"to": id | null, "d": <JSON>}   (null = every guest)
//   Guest -> relay: any JSON; guests receive just "d".
//   Host leaves: every guest is closed 4001 "Host left".
//   Refused: 403 if a browser Origin is not allowed (see rules.js), 429 after too many
//   connection attempts from one address, and a socket sending over 1500 messages in
//   10 seconds is closed 1008 "Too many messages".
//   Text frames only, over 16 KB dropped. "ping" is answered "pong" by the platform, no wake-up.
import { DurableObject } from 'cloudflare:workers';
import { ROOM_PATH, originAllowed } from './rules.js';

const MAX_GUESTS = 3;
const MAX_BYTES = 16 * 1024;
// Real play: host 20 a second, guest about 30. The window is long because a phone that
// stalls on weak wifi delivers everything it queued at once: 40 seconds' worth still fits.
const MSG_WINDOW_MS = 10000;
const MAX_MSGS = 1500;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = ROOM_PATH.exec(url.pathname);
    if (!match) {
      if (url.pathname === '/') return new Response('Safari Sprint relay');
      return new Response('Not found', { status: 404 });
    }
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 });
    }
    if (!originAllowed(request.headers.get('Origin'), env.ALLOWED_ORIGINS)) {
      return new Response('Origin not allowed', { status: 403 });
    }
    // Slows anyone sweeping room codes. Skipped where the binding is absent (older local dev).
    if (env.JOIN_LIMITER) {
      const key = request.headers.get('CF-Connecting-IP') || 'unknown';
      const { success } = await env.JOIN_LIMITER.limit({ key });
      if (!success) return new Response('Too many attempts', { status: 429 });
    }
    return env.ROOMS.getByName(match[1]).fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Answered without waking the object, so keep-alive pings cost nothing.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.rate = new WeakMap(); // ws -> { t, n }; lost on hibernation, which only resets the count
    this.ended = new WeakSet(); // sockets already announced as gone, so nobody hears it twice
  }

  async fetch(request) {
    const role = new URL(request.url).searchParams.get('role');
    const { 0: client, 1: server } = new WebSocketPair();
    // A browser cannot read an HTTP error from a failed WebSocket, so refuse with a close code.
    const refuse = (code, reason) => {
      // Short-lived, so the plain accept() is fine here (no need to hibernate).
      server.accept();
      server.close(code, reason);
      return new Response(null, { status: 101, webSocket: client });
    };

    if (role === 'host') {
      if (this.ctx.getWebSockets('host').length) return refuse(4009, 'taken');
      this.ctx.acceptWebSocket(server, ['host']);
    } else if (role === 'guest') {
      if (!this.ctx.getWebSockets('host').length) return refuse(4004, 'Room not found');
      const guests = this.ctx.getWebSockets('guest');
      if (guests.length >= MAX_GUESTS) return refuse(4003, 'Room is full');
      const id = this.freeId(guests);
      this.ctx.acceptWebSocket(server, ['guest', 'id:' + id]);
      this.toHost({ join: id });
    } else {
      return new Response('role must be host or guest', { status: 400 });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > MAX_BYTES) return;
    if (this.tooFast(ws)) {
      this.gone(ws);
      try { ws.close(1008, 'Too many messages'); } catch {}
      return;
    }
    const tags = this.ctx.getTags(ws);
    if (tags.includes('host')) {
      let m;
      try { m = JSON.parse(message); } catch { return; }
      if (!m || typeof m !== 'object' || m.d === undefined) return;
      const out = JSON.stringify(m.d);
      const target = m.to == null ? null : 'id:' + m.to;
      for (const g of this.ctx.getWebSockets('guest')) {
        if (target === null || this.ctx.getTags(g).includes(target)) g.send(out);
      }
    } else if (tags.includes('guest')) {
      let d;
      try { d = JSON.parse(message); } catch { return; }
      this.toHost({ from: this.idOf(ws), d });
    }
  }

  async webSocketClose(ws, code, reason, wasClean) {
    this.gone(ws);
    // Echo the close to finish the handshake (1005 and 1006 may not be sent back).
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code, reason); } catch {}
  }

  async webSocketError(ws) {
    this.gone(ws);
  }

  // Fixed window per socket.
  tooFast(ws) {
    const now = Date.now();
    let r = this.rate.get(ws);
    if (!r || now - r.t >= MSG_WINDOW_MS) this.rate.set(ws, (r = { t: now, n: 0 }));
    return ++r.n > MAX_MSGS;
  }

  // A socket ended: tell the host, or send everyone home if the host left.
  gone(ws) {
    if (this.ended.has(ws)) return;
    this.ended.add(ws);
    const tags = this.ctx.getTags(ws);
    if (tags.includes('host')) {
      for (const g of this.ctx.getWebSockets('guest')) g.close(4001, 'Host left');
    } else if (tags.includes('guest')) {
      this.toHost({ leave: this.idOf(ws) });
    }
  }

  toHost(obj) {
    for (const h of this.ctx.getWebSockets('host')) h.send(JSON.stringify(obj));
  }

  idOf(ws) {
    return this.ctx.getTags(ws).find((t) => t.startsWith('id:')).slice(3);
  }

  // Lowest unused id, so a guest who leaves frees their slot.
  freeId(guests) {
    const used = new Set(guests.flatMap((g) => this.ctx.getTags(g)));
    let n = 1;
    while (used.has('id:g' + n)) n++;
    return 'g' + n;
  }
}
