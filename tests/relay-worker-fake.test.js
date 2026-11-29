// Drives the real cloudflare/worker.js Room class with a fake Durable Object context.
// The 'cloudflare:workers' import is swapped for a stub class, and the platform globals are faked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'relay-fake-'));
const src = readFileSync(new URL('../cloudflare/worker.js', import.meta.url), 'utf8')
  .replace(/import \{ DurableObject \} from 'cloudflare:workers';/, 'class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }');
copyFileSync(new URL('../cloudflare/rules.js', import.meta.url), join(dir, 'rules.js'));
writeFileSync(join(dir, 'worker.js'), src);

class FakeSocket {
  constructor() { this.sent = []; this.closed = null; }
  accept() {}
  send(t) { this.sent.push(t); }
  close(code, reason) { this.closed = [code, reason]; }
}
let pair;
globalThis.WebSocketPair = function () { pair = { 0: new FakeSocket(), 1: new FakeSocket() }; return pair; };
globalThis.WebSocketRequestResponsePair = class { constructor(a, b) { this.a = a; this.b = b; } };
globalThis.Response = class { constructor(body, init = {}) { this.body = body; this.status = init.status ?? 200; this.webSocket = init.webSocket; } };
const { Room } = await import(join(dir, 'worker.js'));

function makeRoom() {
  const tags = new Map(); // socket -> tags, in accept order
  const dead = new Set(); // closed sockets: still readable for tags, no longer listed
  const ctx = {
    acceptWebSocket: (ws, t) => tags.set(ws, t),
    getWebSockets: (t) => [...tags].filter(([k, v]) => !dead.has(k) && v.includes(t)).map(([k]) => k),
    getTags: (ws) => tags.get(ws),
    setWebSocketAutoResponse() {},
  };
  const room = new Room(ctx, {});
  const connect = async (role) => {
    const res = await room.fetch({ url: 'https://x/room/BCDF?role=' + role });
    const ws = pair[1]; // the end the Worker holds
    return { ws, status: res.status, refused: ws.closed, drop: (code = 1000) => { dead.add(ws); return room.webSocketClose(ws, code, '', true); } };
  };
  return { room, connect };
}

test('the Worker room follows the protocol', async () => {
  const { room, connect } = makeRoom();
  assert.deepEqual((await connect('guest')).refused, [4004, 'Room not found']);
  const h = await connect('host');
  assert.equal(h.status, 101);
  assert.deepEqual((await connect('host')).refused, [4009, 'taken']);
  const g1 = await connect('guest'), g2 = await connect('guest'), g3 = await connect('guest');
  assert.deepEqual(h.ws.sent.map((s) => JSON.parse(s)), [{ join: 'g1' }, { join: 'g2' }, { join: 'g3' }]);
  assert.deepEqual((await connect('guest')).refused, [4003, 'Room is full']);

  await room.webSocketMessage(h.ws, JSON.stringify({ to: null, d: { all: 1 } }));
  await room.webSocketMessage(h.ws, JSON.stringify({ to: 'g2', d: 'only' }));
  await room.webSocketMessage(h.ws, 'not json');
  assert.deepEqual(g1.ws.sent, ['{"all":1}']);
  assert.deepEqual(g2.ws.sent, ['{"all":1}', '"only"']);

  await room.webSocketMessage(g2.ws, '{"steer":1}');
  assert.deepEqual(JSON.parse(h.ws.sent.at(-1)), { from: 'g2', d: { steer: 1 } });

  h.ws.sent.length = 0;
  g1.ws.closed = null;
  await g1.drop();
  assert.deepEqual(h.ws.sent.map((s) => JSON.parse(s)), [{ leave: 'g1' }]);
  assert.equal((await connect('guest')).status, 101); // takes the freed id
  assert.deepEqual(JSON.parse(h.ws.sent.at(-1)), { join: 'g1' });

  await h.drop();
  assert.deepEqual([g2.ws.closed, g3.ws.closed], [[4001, 'Host left'], [4001, 'Host left']]);
});
