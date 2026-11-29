// Unit tests for the Worker's pure rules (cloudflare/rules.js), which run under plain Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOM_PATH, CODE_ALPHABET, originAllowed } from '../cloudflare/rules.js';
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
