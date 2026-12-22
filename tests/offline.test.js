// The service worker's file list must match the game files on disk. If this fails: run npm run stamp.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeStamp, applyStamp } from '../tools/stamp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
const listed = new Set(computeStampFromSw());

function computeStampFromSw() {
  const m = sw.match(/const FILES = (\[[\s\S]*?\]);/);
  assert.ok(m, 'sw.js has no FILES list. Run npm run stamp');
  return eval(m[1]); // a plain array of strings written by the stamp tool
}

test('sw.js FILES and VERSION are current', () => {
  const expected = applyStamp(sw, computeStamp(ROOT));
  assert.equal(sw, expected, 'sw.js is out of date: run npm run stamp');
});

test('every listed file exists and no path is absolute', () => {
  for (const f of listed) {
    assert.ok(f.startsWith('./') && !f.startsWith('//') && !/^[a-z]+:/i.test(f), `${f} must be a relative ./ path`);
    assert.ok(existsSync(join(ROOT, f)), `${f} is listed in sw.js but missing. Run npm run stamp`);
  }
  assert.ok(listed.has('./index.html') && listed.has('./src/main.js'), 'core files missing from the list');
});

function jsFiles(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? jsFiles(p) : p.endsWith('.js') ? [p] : [];
  });
}

// `online` marks a dynamic import(): it may point into rich/, the opt-in extras of the ?look=rich test.
// Those are left out of the offline list on purpose, so players who never use the flag never download
// them; they are only fetched when asked for, and the game carries on without them.
function check(from, spec, online = false) {
  if (!/^(\.|\/)/.test(spec)) return; // bare names (such as "three") go through the import map
  assert.ok(!spec.startsWith('/'), `${from} uses an absolute path ${spec}`);
  const target = './' + relative(ROOT, resolve(dirname(from), spec)).split(sep).join('/');
  if (online && target.startsWith('./rich/')) return;
  assert.ok(listed.has(target), `${relative(ROOT, from)} loads ${spec} (${target}) which is not in sw.js. Run npm run stamp`);
}

test('every relative import under src and vendor is a listed file', () => {
  const re = /(?:\bfrom\s*|\bimport\s*\(?\s*|^\s*import\s+)['"]([^'"]+)['"]/gm;
  for (const file of [...jsFiles(join(ROOT, 'src')), ...jsFiles(join(ROOT, 'vendor'))]) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(re)) check(file, m[1], /^import\s*\(/.test(m[0]));
  }
});

test('the rich look extras are never in the offline list or the page', () => {
  assert.deepEqual([...listed].filter((f) => f.startsWith('./rich/')), []);
  assert.doesNotMatch(readFileSync(join(ROOT, 'index.html'), 'utf8'), /(?:\.\/|["'\/])rich\//);
});

test('every href and src in index.html is a listed file', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  for (const m of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) check(join(ROOT, 'index.html'), m[1]);
  const map = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  if (map) for (const target of Object.values(JSON.parse(map[1]).imports)) check(join(ROOT, 'index.html'), target);
});

test('the manifest uses relative paths and its icons are listed', () => {
  const man = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.equal(man.start_url, './');
  assert.equal(man.scope, './');
  for (const icon of man.icons) check(join(ROOT, 'manifest.webmanifest'), './' + icon.src.replace(/^\.\//, ''));
});
