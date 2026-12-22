// The ?look=rich test: the pure helpers in render/rich.js, and that the .glb files hold what the game asks for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KARTS, RACERS } from '../src/config.js';
import { richWanted, RICH_BODY, RICH_SHAPES, RICH_RACERS, RICH_SCENERY, RICH_TRACK, richShapeFor, kartNodes, driverNodes, tintColors, tintFor, wheelSets, joinParts } from '../src/render/rich.js';
import { TRACKS } from '../src/tracks/index.js';

test('the flag is only look=rich, and safe without a page', () => {
  assert.equal(richWanted({ search: '?look=rich' }), true);
  assert.equal(richWanted({ search: '?net=local&look=rich' }), true);
  assert.equal(richWanted({ search: '?look=classic' }), false);
  assert.equal(richWanted({ search: '' }), false);
  assert.equal(richWanted(undefined), false);
});

test('the rich track exists', () => assert.ok(TRACKS.some((t) => t.id === RICH_TRACK)));

test('every kart shape borrows one of the three rich shapes, and every racer has a model', () => {
  for (const k of KARTS) assert.ok(RICH_SHAPES.includes(RICH_BODY[k.shape]), `${k.shape} has no rich body`);
  for (const s of RICH_SHAPES) assert.equal(RICH_BODY[s], s);
  assert.equal(richShapeFor('sled'), 'jeep');
  assert.equal(richShapeFor('unknown'), 'leaf');
  assert.deepEqual([...RICH_RACERS].sort(), RACERS.map((r) => r.id).sort());
});

test('paint takes the team colour, accent the pale one, fixed stays', () => {
  const team = [1, 0.5, 0], accent = [1, 0.9, 0.8];
  assert.equal(tintFor('paint', team, accent), team);
  assert.equal(tintFor('accent', team, accent), accent);
  assert.equal(tintFor('fixed', team, accent), null);
  const src = [1, 1, 1, 0.5, 0.5, 0.5];
  assert.deepEqual([...tintColors(src, team)], [1, 0.5, 0, 0.5, 0.25, 0]);
  assert.deepEqual([...tintColors(src, null)], src);
});

test('each front wheel steers on its own, the rear wheels turn as a pair', () => {
  const sets = wheelSets({ fl: { x: 0.9, y: 0.4, z: 0.8 }, fr: { x: -0.9, y: 0.4, z: 0.8 }, rl: { x: 1, y: 0.42, z: -0.8 }, rr: { x: -1, y: 0.42, z: -0.8 } });
  assert.deepEqual(sets.map((w) => [w.corners.join('+'), w.x, w.y, w.z, w.r, w.steers]), [['fl', 0.9, 0.4, 0.8, 0.4, true], ['fr', -0.9, 0.4, 0.8, 0.4, true], ['rl+rr', 0, 0.42, -0.8, 0.42, false]]);
  assert.equal(sets[2].halfTrack, 1);
});

test('joined pieces keep their triangles pointing at their own vertices', () => {
  const tri = (n) => ({ pos: [n, 0, 0, n, 1, 0, n, 0, 1], nor: [1, 0, 0, 1, 0, 0, 1, 0, 0], col: [1, 1, 1, 1, 1, 1, 1, 1, 1], idx: [0, 1, 2] });
  const j = joinParts([tri(0), tri(5)]);
  assert.deepEqual([...j.idx], [0, 1, 2, 3, 4, 5]);
  assert.equal(j.pos.length, 18);
  assert.equal(j.pos[9], 5);
});

// A .glb is a 12 byte header, then a JSON chunk (length, type, text).
function glb(name) {
  const b = readFileSync(new URL(`../rich/models/${name}.glb`, import.meta.url));
  assert.equal(b.toString('ascii', 0, 4), 'glTF');
  assert.equal(b.toString('ascii', 16, 20), 'JSON');
  return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
}

for (const [file, names] of [['karts', RICH_SHAPES.flatMap(kartNodes)], ['drivers', RICH_RACERS.flatMap(driverNodes)], ['savanna', RICH_SCENERY]]) {
  test(`${file}.glb has every promised node and only the three materials`, () => {
    const json = glb(file), have = new Set(json.nodes.map((n) => n.name));
    for (const n of names) assert.ok(have.has(n), `${file}.glb lacks ${n}`);
    for (const m of json.materials) assert.ok(['fixed', 'paint', 'accent'].includes(m.name), `${file}.glb has material ${m.name}`);
    for (const n of json.nodes) if (n.mesh !== undefined) for (const p of json.meshes[n.mesh].primitives) {
      assert.ok('NORMAL' in p.attributes && 'COLOR_0' in p.attributes, `${file}.glb ${n.name} needs normals and colours`);
    }
  });
}
