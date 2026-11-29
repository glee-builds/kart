// Safari Sprint relay on Cloudflare: one Durable Object per 4-letter room code.
// A relay passes messages along and never looks inside them.
// The protocol is described once, at the top of rules.js (shared with server/relay-core.mjs).
import { DurableObject } from 'cloudflare:workers';
import { ROOM_PATH, originAllowed, CLOSE, MAX_GUESTS, MAX_BYTES, parseHostFrame, freeGuestId, newRate, tooFast } from './rules.js';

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
      if (this.ctx.getWebSockets('host').length) return refuse(CLOSE.TAKEN.code, CLOSE.TAKEN.reason);
      this.ctx.acceptWebSocket(server, ['host']);
    } else if (role === 'guest') {
      if (!this.ctx.getWebSockets('host').length) return refuse(CLOSE.NOT_FOUND.code, CLOSE.NOT_FOUND.reason);
      const guests = this.ctx.getWebSockets('guest');
      if (guests.length >= MAX_GUESTS) return refuse(CLOSE.FULL.code, CLOSE.FULL.reason);
      const id = freeGuestId(guests.flatMap((g) => this.idsOf(g)));
      this.ctx.acceptWebSocket(server, ['guest', 'id:' + id]);
      this.toHost({ join: id });
    } else {
      return new Response('role must be host or guest', { status: 400 });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > MAX_BYTES) return;
    if (this.overRate(ws)) {
      this.gone(ws);
      try { ws.close(CLOSE.TOO_FAST.code, CLOSE.TOO_FAST.reason); } catch {}
      return;
    }
    const tags = this.ctx.getTags(ws);
    if (tags.includes('host')) {
      const frame = parseHostFrame(message);
      if (!frame) return;
      const target = frame.to === null ? null : 'id:' + frame.to;
      for (const g of this.ctx.getWebSockets('guest')) {
        if (target === null || this.ctx.getTags(g).includes(target)) g.send(frame.out);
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

  overRate(ws) {
    let r = this.rate.get(ws);
    if (!r) this.rate.set(ws, (r = newRate()));
    return tooFast(r, Date.now());
  }

  // A socket ended: tell the host, or send everyone home if the host left.
  gone(ws) {
    if (this.ended.has(ws)) return;
    this.ended.add(ws);
    const tags = this.ctx.getTags(ws);
    if (tags.includes('host')) {
      for (const g of this.ctx.getWebSockets('guest')) g.close(CLOSE.HOST_LEFT.code, CLOSE.HOST_LEFT.reason);
    } else if (tags.includes('guest')) {
      this.toHost({ leave: this.idOf(ws) });
    }
  }

  toHost(obj) {
    for (const h of this.ctx.getWebSockets('host')) h.send(JSON.stringify(obj));
  }

  idOf(ws) {
    return this.idsOf(ws)[0];
  }

  idsOf(ws) {
    return this.ctx.getTags(ws).filter((t) => t.startsWith('id:')).map((t) => t.slice(3));
  }
}
