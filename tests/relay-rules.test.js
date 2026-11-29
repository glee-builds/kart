// Unit tests for the Worker's pure rules (cloudflare/rules.js), which run under plain Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ROOM_PATH, CODE_ALPHABET, originAllowed, CLOSE, MAX_GUESTS, MAX_BYTES, MSG_WINDOW_MS, MAX_MSGS,
  parseHostFrame, freeGuestId, newRate, tooFast,
} from '../cloudflare/rules.js';
import { CODE_ALPHABET as GAME_ALPHABET } from '../src/net/protocol.js';

test('the room alphabet matches the game', () => assert.equal(CODE_ALPHABET, GAME_ALPHABET));

test('room path takes only consonant codes', () => {
  assert.ok(ROOM_PATH.test('/room/BCDF'));
  for (const p of ['/room/ABCD', '/room/BCDa', '/room/BCD', '/room/BCDFG', '/room/BCDF/x', '/room/BCD1']) {
    assert.equal(ROOM_PATH.test(p), false, p);
  }
});

test('origin rules', () => {
  assert.equal(originAllowed(null), true);
  assert.equal(originAllowed('https://glee-builds.github.io'), true);
  assert.equal(originAllowed('http://localhost:8000'), true);
  assert.equal(originAllowed('http://127.0.0.1:8080'), true);
  assert.equal(originAllowed('http://[::1]:3000'), true);
  for (const o of ['https://example.com', 'https://glee-builds.github.io.evil.com', 'http://glee-builds.github.io',
    'https://evil.com/https://glee-builds.github.io', 'null', 'garbage', '', 'http://localhost.evil.com']) {
    assert.equal(originAllowed(o), false, o);
  }
  assert.equal(originAllowed('https://games.example.org', 'https://a.example.net, https://games.example.org'), true);
  assert.equal(originAllowed('https://other.example.org', 'https://games.example.org'), false);
});

test('limits', () => {
  assert.deepEqual([MAX_GUESTS, MAX_BYTES, MSG_WINDOW_MS, MAX_MSGS], [3, 16384, 10000, 1500]);
});

test('close codes and reasons', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(CLOSE).map(([k, v]) => [k, [v.code, v.reason]])), {
    HOST_LEFT: [4001, 'Host left'], FULL: [4003, 'Room is full'], NOT_FOUND: [4004, 'Room not found'],
    TAKEN: [4009, 'taken'], TOO_FAST: [1008, 'Too many messages'],
  });
  assert.ok(Object.isFrozen(CLOSE) && Object.isFrozen(CLOSE.FULL));
});

test('parseHostFrame', () => {
  const cases = [
    ['not json', null],
    ['null', null],
    ['42', null],
    ['"text"', null],
    ['[1]', null],
    ['{"to":null}', null],
    ['{"to":"g1"}', null],
    ['{"d":1}', { to: null, out: '1' }],
    ['{"to":null,"d":{"a":1}}', { to: null, out: '{"a":1}' }],
    ['{"to":"g2","d":"x"}', { to: 'g2', out: '"x"' }],
    ['{"to":2,"d":null}', { to: '2', out: 'null' }],
    ['{"to":"g1","d":{"a":[1,{"b":null}],"c":{"d":true}}}', { to: 'g1', out: '{"a":[1,{"b":null}],"c":{"d":true}}' }],
  ];
  for (const [text, want] of cases) assert.deepEqual(parseHostFrame(text), want, text);
});

test('freeGuestId takes the lowest unused id', () => {
  const cases = [
    [[], 'g1'], [['g1'], 'g2'], [['g2'], 'g1'], [['g1', 'g3'], 'g2'], [['g3', 'g1', 'g2'], 'g4'],
    [new Set(['g1', 'g2']), 'g3'], [['x', 'g10'], 'g1'],
  ];
  for (const [used, want] of cases) assert.equal(freeGuestId(used), want, [...used].join());
});

test('tooFast counts per window', () => {
  const r = newRate();
  for (let i = 0; i < MAX_MSGS; i++) assert.equal(tooFast(r, 1000), false);
  assert.equal(tooFast(r, 1000), true); // the cap plus one
  assert.equal(tooFast(r, 1000 + MSG_WINDOW_MS - 1), true); // still the same window
  assert.equal(tooFast(r, 1000 + MSG_WINDOW_MS), false); // exactly one window later starts a new count
  assert.deepEqual(r, { t: 1000 + MSG_WINDOW_MS, n: 1 });
  const fresh = newRate();
  assert.equal(tooFast(fresh, 0), false);
  assert.equal(fresh.n, 1);
});

test('neither relay repeats the protocol constants', () => {
  for (const f of ['../cloudflare/worker.js', '../server/relay-core.mjs']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const lit of ['4001', '4003', '4004', '4009', '1008', '16 * 1024']) assert.ok(!src.includes(lit), `${f} has ${lit}`);
  }
});
