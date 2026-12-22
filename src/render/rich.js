// The opt-in "rich look" test (?look=rich): karts, drivers and savanna scenery from the Blender-made
// .glb files in rich/, on Savanna Loop only. See docs/rich-look.md.
//
// Nothing here runs without the flag, apart from richWanted(). There are no static imports of three or
// of anything in rich/, so the loader and the models are only fetched when loadRich() is called, and
// node tests can use the pure helpers below. The rich/ folder is not in the offline file list.
import { KARTS } from '../config.js';

export const RICH_TRACK = 'savanna-loop';

export function richWanted(loc = globalThis.location) {
  return new URLSearchParams(loc?.search ?? '').get('look') === 'rich';
}

// ---------------------------------------------------------------- names and pure helpers

export const RICH_SHAPES = ['leaf', 'log', 'jeep'];
// Test shortcut: only three kart shapes have rich models, so every other shape borrows the closest one.
// Racing numbers are not touched.
export const RICH_BODY = {
  leaf: 'leaf', banana: 'leaf', shell: 'leaf', pod: 'leaf',
  log: 'log', coconut: 'log', drum: 'log',
  jeep: 'jeep', sled: 'jeep',
};
export const RICH_RACERS = ['cheetah', 'elephant', 'penguin', 'raccoon', 'giraffe', 'zebra', 'lion', 'hippo'];
export const RICH_SCENERY = ['acacia', 'baobab', 'rock_a', 'rock_b', 'mound', 'bush', 'tuft'];
export const WHEEL_CORNERS = ['fl', 'fr', 'rl', 'rr'];
export const TEAM_LIFT = 0.12, KART_GAIN = 1.3; // brightening for rich karts, see kartTemplate

export const kartNodes = (shape) => ['body', 'seat', 'exhaust'].map((p) => `${p}_${shape}`).concat(WHEEL_CORNERS.map((c) => `wheel_${shape}_${c}`));
export const driverNodes = (id) => [`torso_${id}`, `head_${id}`];
export const richShapeFor = (kartId) => RICH_BODY[KARTS.find((k) => k.id === kartId)?.shape] ?? 'leaf';

// Vertex colours (flat r, g, b list, linear) multiplied by a linear rgb tint; null leaves them as they are.
export function tintColors(colors, tint) {
  const out = Float32Array.from(colors);
  if (tint) for (let i = 0; i < out.length; i++) out[i] *= tint[i % 3];
  return out;
}

// Which tint a material name asks for: 'paint' the team colour, 'accent' the pale accent, else none.
export const tintFor = (material, team, accent) => (material === 'paint' ? team : material === 'accent' ? accent : null);

// The four wheel positions { fl, fr, rl, rr: {x, y, z} } as the wheel meshes of a kart. The rear pair turns
// as one, about a pivot at (0, y, z), like a classic kart's. Each front wheel has its own pivot at its
// centre: these karts have mudguards, and steering a pair about the middle swings the wheels out from
// under them (one more draw call per kart). The radius is the height of the centre; front (z > 0) steers.
export function wheelSets(at) {
  const set = (corners) => {
    const mean = (k) => corners.reduce((sum, c) => sum + at[c][k], 0) / corners.length;
    const y = mean('y'), z = mean('z');
    return { corners, x: mean('x'), y, z, r: y, steers: z > 0, halfTrack: Math.abs(at[corners[0]].x) };
  };
  return [set(['fl']), set(['fr']), set(['rl', 'rr'])];
}

// Joins { pos, nor, col, idx } pieces into one.
export function joinParts(parts) {
  let verts = 0, inds = 0;
  for (const p of parts) (verts += p.pos.length), (inds += p.idx.length);
  const pos = new Float32Array(verts), nor = new Float32Array(verts), col = new Float32Array(verts), idx = new Uint32Array(inds);
  let v = 0, i = 0;
  for (const p of parts) {
    pos.set(p.pos, v);
    nor.set(p.nor, v);
    col.set(p.col, v);
    for (let k = 0; k < p.idx.length; k++) idx[i++] = p.idx[k] + v / 3;
    v += p.pos.length;
  }
  return { pos, nor, col, idx };
}

// ---------------------------------------------------------------- loading

const FILES = { karts: '../../rich/models/karts.glb', drivers: '../../rich/models/drivers.glb', savanna: '../../rich/models/savanna.glb' };

export async function loadRich() {
  const t0 = performance.now();
  const THREE = await import('three');
  const { GLTFLoader } = await import('../../rich/vendor/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  let bytes = 0;
  const nodes = {};
  await Promise.all(Object.entries(FILES).map(async ([name, path]) => {
    const url = new URL(path, import.meta.url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`rich: ${name}.glb answered ${res.status}`);
    const data = await res.arrayBuffer();
    bytes += data.byteLength;
    const gltf = await loader.parseAsync(data, new URL('./', url).href);
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => { if (o.name) nodes[o.name] ??= o; });
  }));
  const lib = makeLibrary(THREE, nodes);
  lib.stats = { ms: Math.round(performance.now() - t0), bytes };
  return lib;
}

// ---------------------------------------------------------------- building geometry

function makeLibrary(THREE, nodes) {
  const wanted = [...RICH_SHAPES.flatMap(kartNodes), ...RICH_RACERS.flatMap(driverNodes), ...RICH_SCENERY];
  const missing = wanted.filter((n) => !nodes[n]);
  if (missing.length) throw new Error('rich: models are missing ' + missing.join(', '));

  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  // One node (a mesh, or a group with one mesh per material) as plain arrays, with `matrix` applied
  // after the node's own transform. `tint(materialName)` gives a linear rgb multiplier or null.
  function piece(node, matrix, tint) {
    const parts = [];
    node.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const g = mesh.geometry, p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
      const m = new THREE.Matrix4().multiplyMatrices(matrix, mesh.matrixWorld);
      nm.getNormalMatrix(m);
      const pos = new Float32Array(p.count * 3), nor = new Float32Array(p.count * 3), col = new Float32Array(p.count * 3).fill(1);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(pos, i * 3);
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray(nor, i * 3);
        if (c) col.set([c.getX(i), c.getY(i), c.getZ(i)], i * 3);
      }
      const idx = g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i);
      parts.push({ pos, nor, col: tint ? tintColors(col, tint(mesh.material.name)) : col, idx });
    });
    return joinParts(parts);
  }
  function geometry(parts) {
    const { pos, nor, col, idx } = joinParts(parts);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }
  // Kart geometry is shared between rigs, and the renderer disposes geometries per rig: make that harmless.
  const shared = (parts) => Object.assign(geometry(parts), { dispose: () => {} });
  const at = (name) => nodes[name].getWorldPosition(new THREE.Vector3());
  const move = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

  // The same shape as bake() in models.js, without the flame. `neck` and `driverScale` are models.js's numbers.
  function kartTemplate(racerId, kartId, { colors, neck, driverScale }) {
    const shape = richShapeFor(kartId), id = RICH_RACERS.includes(racerId) ? racerId : RICH_RACERS[0];
    // Linear colours. The baked shading only ever darkens, and at race distance that read as murky next to the
    // classic karts, so the team colour is lifted a little toward white and everything gets a small gain.
    const lift = (hex) => new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), TEAM_LIFT).multiplyScalar(KART_GAIN).toArray();
    const team = lift(colors.color), accent = lift(colors.accent), plain = [KART_GAIN, KART_GAIN, KART_GAIN];
    const tint = (name) => tintFor(name, team, accent) ?? plain;
    const seat = at(`seat_${shape}`);
    const sit = move(seat.x, seat.y, seat.z).multiply(new THREE.Matrix4().makeScale(driverScale, driverScale, driverScale));
    const bodyGeo = shared([piece(nodes[`body_${shape}`], new THREE.Matrix4(), tint), piece(nodes[`torso_${id}`], sit, tint)]);
    const headGeo = shared([piece(nodes[`head_${id}`], move(-neck[0], -neck[1], -neck[2]), tint)]); // around the neck pivot
    const centres = Object.fromEntries(WHEEL_CORNERS.map((c) => [c, at(`wheel_${shape}_${c}`)]));
    const sets = wheelSets(centres);
    const wheels = sets.map(({ corners, x, y, z, r, steers }) => ({
      x, y, z, r, steers,
      geo: shared(corners.map((c) => piece(nodes[`wheel_${shape}_${c}`], move(-x, -y, -z), tint))),
    }));
    const back = sets.reduce((a, b) => (b.z < a.z ? b : a));
    return { seat: seat.toArray(), exhaust: at(`exhaust_${shape}`).toArray(), bodyGeo, headGeo, wheels, rear: { x: back.halfTrack, z: back.z, r: back.r } };
  }

  const scenery = Object.fromEntries(RICH_SCENERY.map((n) => {
    // Scenery stands on its own origin: undo where the node happens to sit in the file, keep turn and size.
    const p = at(n);
    return [n, geometry([piece(nodes[n], move(-p.x, -p.y, -p.z), null)])];
  }));

  return { kartTemplate, scenery, templates: new Map() };
}
