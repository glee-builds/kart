// Fruit on the road: golden mangoes with a leaf. One InstancedMesh for the fruit, one for the
// leaves and one for the soft pool under them (a shadow by day, a gold glow at night), so a track
// full of fruit is three draw calls. Fruit that is picked shrinks away and pops back with a little
// overshoot when it grows back. A fruit knocked off a kart tumbles, shrinks and is gone.
import * as THREE from 'three';
import * as tex from './textures.js';

const ROAD = 96; // most fruit drawn at once (a track has about 40)
const SPILL = 8; // fruit tumbling off karts at once
const SEE = 160; // metres from the camera past which fruit is not drawn (the fog hides it anyway)
const TUMBLE = 1.0; // seconds a spilled fruit lives

// A slightly lopsided ovoid with a warm blush on one side, as vertex colours.
function mangoGeo() {
  const g = new THREE.SphereGeometry(0.5, 14, 10), p = g.attributes.position, col = new Float32Array(p.count * 3);
  const gold = new THREE.Color('#ffc928'), blush = new THREE.Color('#ff7a2e'), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.12 * y; // a little fatter at the top than the bottom
    x *= 0.9 * k; z *= 0.9 * k; y *= 1.1;
    p.setXYZ(i, x, y, z);
    c.copy(gold).lerp(blush, Math.min(0.75, Math.max(0, (x - 0.05) * 1.5)));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
// A flat pointed leaf leaning out from the top.
const leafGeo = () => new THREE.SphereGeometry(0.2, 8, 5).scale(1.7, 0.2, 0.75).rotateZ(0.5).translate(0.26, 0.56, 0);

export function makeFruit(scene) {
  const mangoMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#5a3300' });
  const leafMat = new THREE.MeshLambertMaterial({ color: '#4fbf3c', emissive: '#103a10' });
  const glow = tex.glowTexture();
  const poolMat = new THREE.MeshBasicMaterial({ map: glow, color: '#2a1a05', transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const pg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mg = mangoGeo(), lg = leafGeo();
  const make = (geo, mat, n) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.frustumCulled = false; // instances are all over the lap; the box of the first one is wrong
    m.count = 0;
    scene.add(m);
    return m;
  };
  const mango = make(mg, mangoMat, ROAD + SPILL), leaf = make(lg, leafMat, ROAD + SPILL), pool = make(pg, poolMat, ROAD);
  pool.renderOrder = 2;

  const state = new Map(); // id -> { sc, vel, seen }
  const spills = []; // { x, y, z, vx, vy, vz, spin, age }
  let night = false;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();

  const put = (i, x, y, z, yaw, tiltX, s, poolSc) => {
    E.set(tiltX, yaw, 0.18, 'YXZ');
    Q.setFromEuler(E);
    M.compose(P.set(x, y, z), Q, S.set(s, s, s));
    mango.setMatrixAt(i, M);
    leaf.setMatrixAt(i, M);
    if (poolSc !== undefined) pool.setMatrixAt(i, M.compose(P.set(x, 0.06, z), Q.identity(), S.set(poolSc, 1, poolSc)));
  };

  return {
    // Day: a plain shadow under each fruit. Night: the mango itself glows a little and so does the road under it.
    setTheme(L) {
      night = !L.day;
      mangoMat.emissive.set(night ? '#ffa414' : '#5a3300');
      mangoMat.emissiveIntensity = night ? 0.75 : 0.55;
      leafMat.emissive.set(night ? '#2a7a22' : '#103a10');
      poolMat.color.set(night ? '#ffb02e' : '#2a1a05');
      poolMat.opacity = night ? 0.5 : 0.4;
      poolMat.blending = night ? THREE.AdditiveBlending : THREE.NormalBlending;
      poolMat.needsUpdate = true;
    },
    // list: view.fruit (may be missing). cam: the camera position, for skipping what is too far to see.
    update(list, clock, dt, cam) {
      for (const d of state.values()) d.seen = 0;
      if (night) mangoMat.emissiveIntensity = 0.7 + 0.12 * Math.sin(clock * 2.4);
      let n = 0;
      for (const f of list ?? []) {
        let d = state.get(f.id);
        if (!d) state.set(f.id, (d = { sc: f.active ? 1 : 0, vel: 0, seen: 0 })); // already there when first seen: no pop
        d.seen = 1;
        // A spring with a little overshoot gives the pop when a fruit grows back.
        d.vel += ((f.active ? 1 : 0) - d.sc) * 200 * dt - d.vel * 10 * dt;
        d.sc = Math.max(0, d.sc + d.vel * dt);
        if (d.sc < 0.02 || n >= ROAD) continue;
        if (Math.hypot(f.x - cam.x, f.z - cam.z) > SEE) continue;
        // Bob and turn, each fruit a little out of step with its neighbour.
        const ph = f.x * 0.37 + f.z * 0.23;
        put(n, f.x, 1.05 + Math.sin(clock * 2.6 + ph) * 0.16, f.z, clock * 1.4 + ph, 0.12 * Math.sin(clock * 1.7 + ph), d.sc * 1.25, 2.1 * d.sc);
        n++;
      }
      for (const id of state.keys()) if (!state.get(id).seen) state.delete(id);
      const roadN = n;
      pool.count = roadN;
      pool.instanceMatrix.needsUpdate = true;
      // Fruit knocked off a kart: toss up and out, fall, shrink.
      for (let i = spills.length - 1; i >= 0; i--) {
        const s = spills[i];
        s.age += dt;
        if (s.age >= TUMBLE) { spills.splice(i, 1); continue; }
        s.vy -= 14 * dt;
        s.x += s.vx * dt; s.z += s.vz * dt; s.y = Math.max(0.35, s.y + s.vy * dt);
        if (s.y <= 0.35) { s.vy = Math.abs(s.vy) * 0.35; s.vx *= 0.8; s.vz *= 0.8; }
        const k = s.age / TUMBLE;
        put(n++, s.x, s.y, s.z, s.spin * s.age, s.spin * s.age * 0.7, 1.25 * (1 - k * k));
      }
      mango.count = leaf.count = n;
      mango.instanceMatrix.needsUpdate = leaf.instanceMatrix.needsUpdate = true;
      mango.visible = leaf.visible = n > 0;
      pool.visible = roadN > 0;
    },
    // A few fruit fly off a kart at (x, z) heading `h`: out to the sides and a bit back.
    spill(x, y, z, h, count = 2) {
      const lx = Math.cos(h), lz = -Math.sin(h), fx = Math.sin(h), fz = Math.cos(h);
      for (let i = 0; i < Math.min(count, 4); i++) {
        if (spills.length >= SPILL) spills.shift();
        const side = i % 2 ? 1 : -1, sp = 3 + Math.random() * 2;
        spills.push({ x, y: y + 1, z, vx: lx * side * sp - fx * 2, vz: lz * side * sp - fz * 2, vy: 5 + Math.random() * 2.5, spin: (3 + Math.random() * 4) * side, age: 0 });
      }
    },
    dispose() {
      for (const m of [mango, leaf, pool]) (scene.remove(m), m.dispose());
      for (const o of [mg, lg, pg, mangoMat, leafMat, poolMat]) o.dispose();
    },
  };
}
