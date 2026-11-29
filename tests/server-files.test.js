// The laptop server must serve only what the app needs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { readFileSync } from 'node:fs';
import { start } from '../server/local.mjs';

let srv;
before(async () => { srv = await start({ port: 0 }); });
after(() => srv.close());

const raw = (p) => new Promise((resolve) => {
  request({ port: srv.port, host: '127.0.0.1', path: p, agent: false }, (r) => { r.resume(); resolve(r.statusCode); }).end();
});

test('app files are served', async () => {
  for (const p of ['/', '/src/main.js', '/sw.js', '/styles.css']) assert.equal(await raw(p), 200, p);
});

test('everything else is refused', async () => {
  for (const p of ['/.git/config', '/.git/HEAD', '/.github/workflows/test.yml', '/package.json', '/tests/smoke.mjs',
    '/server/local.mjs', '/cloudflare/worker.js', '/tools/stamp.mjs', '/src/.hidden', '/node_modules/ws/package.json']) {
    assert.ok([403, 404].includes(await raw(p)), p);
  }
  assert.ok([400, 403, 404].includes(await raw('/..%2f..%2fetc/passwd')));
});

test('the served list covers what tools/stamp.mjs stamps', () => {
  const stamp = readFileSync(new URL('../tools/stamp.mjs', import.meta.url), 'utf8');
  const local = readFileSync(new URL('../server/local.mjs', import.meta.url), 'utf8');
  const list = (src, name) => [...src.match(new RegExp(name + ' = \\[(.*?)\\]'))[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const name of ['TOP_FILES', 'TOP_DIRS']) {
    for (const x of list(stamp, name)) assert.ok(list(local, name).includes(x), `${name} ${x}`);
  }
});
