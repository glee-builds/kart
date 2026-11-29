// A tiny pipe between one host and several guests, in two flavours:
//   'relay' a WebSocket relay (real play, devices on different networks); see relay.js
//   'local' BroadcastChannel (tabs of one browser, and the tests)
// net = { kind: 'relay' | 'local', url?: relay base URL, timeout?: ms }
//
// openHost(code, net)  -> { onJoin(fn(peerId)), onLeave(fn(peerId)), onMessage(fn(peerId, msg)),
//                          send(peerId, msg), broadcast(msg), close() }
// openGuest(code, net) -> { onMessage(fn(msg)), onClose(fn(reason, final)), send(msg), close() }
//   `final` is true when the room meant it (host left, room full or gone); false for a dropped
//   connection, which the session answers by joining again. The 'local' guest also has
//   cut() for tests: drop the link as if the network failed. A `net.blocked = true` makes
//   new local joins fail until it is set back to false (a test's way of keeping a guest out).
// Messages are plain JSON objects. A host whose code is already in use
// rejects with an Error whose `code` is 'taken'.

const TIMEOUT = 8000;
const noop = () => {};
const taken = () => Object.assign(new Error('That room code is already in use'), { code: 'taken' });
const notFound = () => Object.assign(new Error('Room not found. Check the code and try again.'), { code: 'notfound' });

// The relay is loaded only when used, so solo play and the tests never touch it.
export async function openHost(code, net = {}) {
  if (net.kind === 'local') return localHost(code);
  return (await import('./relay.js')).openHost(code, net);
}
export async function openGuest(code, net = {}) {
  if (net.kind === 'local') return localGuest(code, net);
  return (await import('./relay.js')).openGuest(code, net);
}

// ---------- local: BroadcastChannel ----------
// Envelope: { k: 'knock' | 'here' | 'join' | 'leave' | 'msg' | 'bye', from, to, body }
// The host's own address is 'host'; guests get a random one.

const channel = (code) => new BroadcastChannel('safarisprint-' + code);
let guestCount = 0;

async function localHost(code) {
  const ch = channel(code);
  // A channel has no owner, so ask: if someone already answers, the code is taken.
  const inUse = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 80);
    const hear = (e) => { if (e.data.k === 'here') { clearTimeout(timer); resolve(true); } };
    ch.addEventListener('message', hear);
    ch.postMessage({ k: 'knock', from: 'host' });
    setTimeout(() => ch.removeEventListener('message', hear), 100);
  });
  if (inUse) { ch.close(); throw taken(); }

  let onJoin = noop, onLeave = noop, onMessage = noop;
  ch.onmessage = (e) => {
    const { k, from, to, body } = e.data;
    if (k === 'knock') ch.postMessage({ k: 'here', from: 'host', to: from });
    else if (k === 'join' && to === 'host') onJoin(from);
    else if (k === 'leave' && to === 'host') onLeave(from);
    else if (k === 'msg' && to === 'host') onMessage(from, body);
  };
  return {
    onJoin: (fn) => { onJoin = fn; },
    onLeave: (fn) => { onLeave = fn; },
    onMessage: (fn) => { onMessage = fn; },
    send: (peerId, msg) => ch.postMessage({ k: 'msg', from: 'host', to: peerId, body: msg }),
    broadcast: (msg) => ch.postMessage({ k: 'msg', from: 'host', body: msg }),
    close() { ch.postMessage({ k: 'bye', from: 'host' }); ch.close(); },
  };
}

function localGuest(code, net) {
  if (net.blocked) return Promise.reject(Object.assign(new Error('Could not reach the race server'), { code: 'unreachable' }));
  const ch = channel(code);
  const me = 'g' + ++guestCount + Math.random().toString(36).slice(2, 6);
  let onMessage = noop, onClose = noop, open = false;
  const link = {
    onMessage: (fn) => { onMessage = fn; },
    onClose: (fn) => { onClose = fn; },
    send: (msg) => { if (open) ch.postMessage({ k: 'msg', from: me, to: 'host', body: msg }); },
    close() {
      if (!open) return;
      open = false;
      ch.postMessage({ k: 'leave', from: me, to: 'host' });
      ch.close();
    },
    cut() { // test hook: the network failed. The host hears a leave with no bye, like the relay reports.
      if (!open) return;
      open = false;
      ch.postMessage({ k: 'leave', from: me, to: 'host' });
      ch.close();
      onClose('Connection lost', false);
    },
  };
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { ch.close(); reject(notFound()); }, net.timeout ?? TIMEOUT);
    ch.onmessage = (e) => {
      const { k, to, body } = e.data;
      if (k === 'here' && to === me && !open) {
        open = true;
        clearTimeout(timer);
        ch.postMessage({ k: 'join', from: me, to: 'host' });
        resolve(link);
      } else if (!open) return;
      else if (k === 'msg' && (to === me || to === undefined)) onMessage(body);
      else if (k === 'bye') { open = false; ch.close(); onClose('The host closed the room.', true); }
    };
    ch.postMessage({ k: 'knock', from: me });
  });
}
