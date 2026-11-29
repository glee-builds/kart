// Runs the relay protocol against a Worker started by `wrangler dev` (cd cloudflare && npx wrangler dev).
// Skipped unless RELAY_WORKER_URL is set, e.g. RELAY_WORKER_URL=ws://localhost:8787
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openHost, openGuest } from '../src/net/relay.js';
import { CODE_ALPHABET } from '../src/net/protocol.js';

const url = process.env.RELAY_WORKER_URL;
const until = async (fn) => {
  for (let i = 0; i < 150; i++) { if (fn()) return; await new Promise((r) => setTimeout(r, 20)); }
  assert.fail('timed out waiting');
};
const rejection = (p) => p.then(() => assert.fail('should have rejected'), (e) => e);

test('worker relay follows the protocol', { skip: !url }, async () => {
  const net = { url };
  const code = [...Array(4)].map(() => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
  assert.equal((await rejection(openGuest(code, net))).message, 'Room not found');
  const h = await openHost(code, net);
  assert.equal((await rejection(openHost(code, net))).code, 'taken');
  const joined = [], left = [], got = [];
  h.onJoin((id) => joined.push(id)); h.onLeave((id) => left.push(id));
  h.onMessage((id, m) => got.push([id, m]));
  const gs = [], inbox = [];
  for (let i = 0; i < 3; i++) {
    const g = await openGuest(code, net);
    g.onMessage((m) => inbox.push(m));
    gs.push(g);
  }
  assert.equal((await rejection(openGuest(code, net))).message, 'Room is full');
  await until(() => joined.length === 3);
  gs[0].send({ a: 1 });
  await until(() => got.length === 1);
  assert.deepEqual(got[0], [joined[0], { a: 1 }]);
  h.send(joined[1], { only: 1 }); h.broadcast({ all: 1 });
  await until(() => inbox.length === 4);
  assert.equal(inbox.filter((m) => m.all).length, 3);
  gs[2].close();
  await until(() => left.length === 1);
  let reason;
  gs[0].onClose((r) => { reason = r; });
  h.close();
  await until(() => reason);
  assert.equal(reason, 'The host left the race');
  gs.forEach((g) => g.close());
});

test('worker refuses a web page from another origin', { skip: !url }, async () => {
  // Node's own fetch cannot set Origin, so use ws directly.
  const { default: WebSocket } = await import('ws');
  const status = await new Promise((resolve) => {
    const ws = new WebSocket(url + '/room/BCDF?role=guest', { headers: { Origin: 'https://example.com' } });
    ws.on('unexpected-response', (_, res) => resolve(res.statusCode));
    ws.on('open', () => resolve(101));
    ws.on('error', () => {});
  });
  assert.equal(status, 403);
});
