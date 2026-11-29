// Browser (and Node 22) client for the Safari Sprint relay. Protocol: see cloudflare/worker.js.
// Same shapes as the 'local' transport in transport.js.

const TIMEOUT = 8000;
const PING_MS = 20000; // keeps mobile connections from idling out
const unreachable = () => new Error('Could not reach the race server');
const noop = () => {};

const REFUSALS = {
  4009: () => Object.assign(new Error('That room code is already in use'), { code: 'taken' }),
  4004: () => new Error('Room not found'),
  4003: () => new Error('Room is full'),
};

// Opens the socket and settles once the relay either keeps it open (first
// message or short quiet) or closes it with a refusal code.
function connect(code, role, net) {
  const base = String(net.url).replace(/\/+$/, '');
  return new Promise((resolve, reject) => {
    let ws;
    try { ws = new WebSocket(`${base}/room/${code}?role=${role}`); } catch { return reject(unreachable()); }
    let settled = false;
    const fail = (err) => { if (settled) return; settled = true; clearTimeout(timer); try { ws.close(); } catch {} reject(err); };
    const timer = setTimeout(() => fail(unreachable()), net.timeout ?? TIMEOUT);
    // A refusal arrives as an immediate close right after open, so wait a beat before trusting it.
    ws.onopen = () => setTimeout(() => {
      if (settled || ws.readyState !== 1) return;
      settled = true; clearTimeout(timer); resolve(ws);
    }, 150);
    ws.onclose = (e) => fail((REFUSALS[e.code] || unreachable)());
    ws.onerror = () => fail(unreachable());
  });
}

function keepAlive(ws) {
  const timer = setInterval(() => { if (ws.readyState === 1) ws.send('ping'); }, PING_MS);
  ws.addEventListener('close', () => clearInterval(timer));
}

const parse = (data) => {
  if (typeof data !== 'string' || data === 'pong') return null;
  try { return JSON.parse(data); } catch { return null; }
};

export async function openHost(code, net) {
  const ws = await connect(code, 'host', net);
  keepAlive(ws);
  let onJoin = noop, onLeave = noop, onMessage = noop;
  ws.onmessage = (e) => {
    const m = parse(e.data);
    if (!m) return;
    if ('join' in m) onJoin(m.join);
    else if ('leave' in m) onLeave(m.leave);
    else if ('from' in m) onMessage(m.from, m.d);
  };
  const out = (to, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify({ to, d: msg })); };
  return {
    onJoin: (fn) => { onJoin = fn; },
    onLeave: (fn) => { onLeave = fn; },
    onMessage: (fn) => { onMessage = fn; },
    send: (peerId, msg) => out(peerId, msg),
    broadcast: (msg) => out(null, msg),
    close: () => ws.close(),
  };
}

export async function openGuest(code, net) {
  const ws = await connect(code, 'guest', net);
  keepAlive(ws);
  let onMessage = noop, onClose = noop, closedByUs = false;
  ws.onmessage = (e) => {
    const m = parse(e.data);
    if (m !== null) onMessage(m);
  };
  ws.onclose = (e) => {
    if (closedByUs) return;
    onClose(e.code === 4001 ? 'The host left the race' : 'Connection lost');
  };
  return {
    onMessage: (fn) => { onMessage = fn; },
    onClose: (fn) => { onClose = fn; },
    send: (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); },
    close() { closedByUs = true; ws.close(); },
  };
}
