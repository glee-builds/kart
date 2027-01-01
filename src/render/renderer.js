// Draws a race view. Reads only; never changes race state.
import * as THREE from 'three';
import { RACERS, RAMP, FRUIT, PHYS, SLIDE, skyById } from '../config.js';
import { buildTrackMesh } from './trackMesh.js';
import { buildScenery, look } from './scenery.js';
import { buildTunnels } from './tunnels.js';
import { buildRides, makeVineLines } from './rides.js';
import { rideLift } from './rideMath.js';
import { makeRain } from './rain.js';
import { buildCrossings } from './animals.js';
import { buildSprings } from './springs.js';
import { buildStreams } from './streams.js';
import { buildKart } from './models.js';
import { RICH_TRACK } from './rich.js';
import { createCamera } from './camera.js';
import { spinStep, trickStep } from './spin.js';
import { makeFruit } from './fruit.js';
import * as fx from './effects.js';
import { makeParticles, makeMarks, SHAPE } from './fxParticles.js';
import { makeEdgeStreaks, makeGroundMarks } from './fxEdge.js';
import { slideLevel, slideLook, squash, stretch, wobble, orbit, edgeStrength, POP_TIME, popPose } from './fxMath.js';
import { lighten } from './kartColor.js';
import { shownSize } from './canvasSize.js';
import { makeSunShadows } from './sunShadows.js';
import * as tex from './textures.js';

const TAU = Math.PI * 2;
// 0 up to the road top speed (the Gallop class as it always was), 1 at half as much again (a Stampede boost).
const rush = (v) => Math.min(1, Math.max(0, (Math.abs(v) - PHYS.maxSpeed) / (PHYS.maxSpeed * 0.5)));

// Secret-path dust for some ground types, [day, night].
const DUST = {
  coast: [['#f4e0ae', '#e8cc8e', '#fff2cc'], ['#b8b4d0', '#a8a0c0', '#d0cce0']],
  snow: [['#ffffff', '#e4f2ff', '#cfe4fa'], ['#b8c4f0', '#d8e0ff', '#9aa8d8']],
  canyon: [['#e89a62', '#c9693c', '#f4bc85'], ['#b07a90', '#8f6078', '#c89aa8']],
};

// Quality levels. `pr` caps the device pixel ratio, `parts` scales dust and trail counts,
// `streak` scales the slipstream streaks, `aniso` is the texture filtering. Scenery thinning
// for each level lives in scenery.js (SCENERY_Q).
const LEVELS = ['low', 'medium', 'high'];
const PRESET = {
  high: { pr: 2, parts: 1, streak: 1, aniso: 4 },
  medium: { pr: 1.5, parts: 0.5, streak: 0.6, aniso: 2 },
  low: { pr: 1, parts: 0.25, streak: 0.3, aniso: 1 },
};
const KEY = 'safariSprint.quality';
const STEP_DOWN_MS = 26, CALM_MS = 15, WINDOW_MS = 2000, CALM_NEEDED_MS = 20000, SETTLE_MS = 2000;
const readSaved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const writeSaved = (v) => { try { localStorage.setItem(KEY, v); } catch { /* private mode: just forget it */ } };

export function createRenderer(canvas) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const params = new URLSearchParams(location.search), debug = params.has('stats');
  const pinned = LEVELS.includes(params.get('quality')) ? params.get('quality') : null;
  let level = pinned ?? (LEVELS.includes(readSaved()) ? readSaved() : 'high');
  let preset = PRESET[level];
  gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pr));
  const scene = new THREE.Scene();
  const cam = createCamera();
  const dust = fx.makeDust(scene), fruit = makeFruit(scene);
  const sparks = makeParticles(scene), marks = makeMarks(scene), edge = makeEdgeStreaks(scene), stripes = makeGroundMarks(scene), shadows = fx.makeShadowPool(scene), vines = makeVineLines(scene), rain = makeRain(scene);
  let dustCols = ['#d8c08a'];

  // Sky/ground light, a key light (sun or moon) and a coloured fill; set per track in setTrack.
  const hemi = new THREE.HemisphereLight(), key = new THREE.DirectionalLight(), fill = new THREE.DirectionalLight();
  scene.add(hemi, key, fill);
  const sun = makeSunShadows(gl, scene, key); // real shadows on the two higher quality levels
  let sunLook = null;

  let track = null, trackMesh = null, scenery = null, tunnels = null, crossings = null, rides = null, springs = null, streams = null;
  const karts = new Map(), boxes = new Map(), hazards = new Map();
  let clock = 0, w = 0, h = 0, meId = null;
  // The ?look=rich test: the loaded models, used only while the track is Savanna Loop.
  let rich = null;
  const richFor = (t) => (rich && t?.def?.id === RICH_TRACK ? rich : undefined);

  function resize() {
    const shown = shownSize(canvas);
    if (!shown) return; // hidden: keep the size it had
    const [cw, ch] = shown;
    gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pr));
    gl.setSize(cw, ch, false);
    cam.setAspect(cw / ch);
    w = cw;
    h = ch;
  }

  const streaks = fx.makeStreaks(scene), pads = fx.makePadPool(scene);
  dust.setShare(preset.parts);
  sparks.setShare(Math.max(0.35, preset.parts));
  edge.setShare(preset.streak);
  tex.setAnisotropy(preset.aniso);

  function setLevel(next) {
    if (next === level) return;
    level = next;
    preset = PRESET[level];
    dust.setShare(preset.parts);
    sparks.setShare(Math.max(0.35, preset.parts));
    edge.setShare(preset.streak);
    tex.setAnisotropy(preset.aniso);
    scenery?.setQuality(level);
    tunnels?.setQuality(level);
    rain.setQuality(level);
    if (sunLook) sun.set(level, sunLook.sunDir, sunLook.day);
    resize(); // the one place the pixel ratio is applied, so the canvas stays sharp and sized right
    if (!pinned) writeSaved(level);
  }

  // The governor: while racing, average the real frame time over about 2 s. Worse than 26 ms
  // steps down one level; 20 s of under 15 ms steps back up, once per race. Frames over 250 ms
  // (a tab switch) and the first 2 s after a track is set are ignored.
  let lastNow = 0, trackAt = 0, holdUntil = 0, winStart = 0, winMs = 0, winN = 0, calmMs = 0, upUsed = false, lastPhase = null, longRun = 0;
  const resetWindow = (now) => ((winStart = now), (winMs = winN = 0));
  function govern(now, phase) {
    let ms = !lastNow ? 0 : debug && window.__kartFrameMs != null ? window.__kartFrameMs : now - lastNow; // ?stats: a test hook may lie about the frame time
    lastNow = now;
    if (phase !== lastPhase) {
      lastPhase = phase;
      calmMs = 0;
      resetWindow(now);
      if (phase === 'racing') upUsed = false;
    }
    if (pinned || phase !== 'racing' || ms <= 0) return;
    // One frame over 250 ms is a tab switch: skip it. Four in a row is a device that really is that slow.
    if (ms > 250) { if (++longRun < 4) return; ms = 250; } else longRun = 0;
    if (now - trackAt < SETTLE_MS || now < holdUntil) return resetWindow(now);
    winMs += ms;
    winN++;
    const span = now - winStart;
    if (span < WINDOW_MS) return;
    const avg = winMs / winN, at = LEVELS.indexOf(level);
    resetWindow(now);
    if (avg > STEP_DOWN_MS && at > 0) (setLevel(LEVELS[at - 1]), (calmMs = 0), (holdUntil = now + SETTLE_MS));
    else if (avg < CALM_MS) {
      calmMs += span;
      if (calmMs >= CALM_NEEDED_MS && !upUsed && at < LEVELS.length - 1) (upUsed = true, setLevel(LEVELS[at + 1]), (calmMs = 0), (holdUntil = now + SETTLE_MS));
    } else calmMs = 0;
  }

  function setTrack(t) {
    for (const o of [trackMesh, scenery, tunnels, crossings, rides, springs, streams]) if (o) (scene.remove(o.group), o.dispose());
    track = t;
    trackMesh = buildTrackMesh(t);
    scenery = buildScenery(t, richFor(t));
    tunnels = buildTunnels(t);
    crossings = buildCrossings(t);
    rides = buildRides(t);
    springs = buildSprings(t);
    streams = buildStreams(t);
    scene.add(trackMesh.group, scenery.group, tunnels.group, crossings.group, rides.group, springs.group, streams.group);
    scenery.setQuality(level);
    tunnels.setQuality(level);
    trackAt = performance.now();
    resetWindow(trackAt);
    calmMs = 0;
    const L = look(t.def.theme);
    rain.setQuality(level);
    rain.setOn(skyById(t.def.sky).rain, L.day); // only the rain sky has rain
    scene.fog = new THREE.Fog(L.fog, L.fogNear, L.fogFar);
    gl.setClearColor(L.fog);
    hemi.color.set(L.skyLight);
    hemi.groundColor.set(L.groundLight);
    hemi.intensity = L.skyI;
    key.color.set(L.sunColor);
    key.intensity = L.sunI;
    key.position.copy(L.sunDir).multiplyScalar(100);
    sunLook = L;
    sun.set(level, L.sunDir, L.day);
    for (const part of [trackMesh, scenery, tunnels, crossings, rides, springs]) sun.adopt(part.group);
    fill.color.set(L.fillColor);
    fill.intensity = L.fillI;
    fill.position.set(...L.fillPos);
    fx.setTheme(L);
    edge.setTheme(L.day);
    stripes.setTheme(L.day);
    fruit.setTheme(L);
    for (const g of boxes.values()) fx.restyleBox(g);
    // Dust on a secret path: leaves and earth by day, pale sand under the moon.
    dustCols = L.day ? ['#d6bd86', '#7ab648', '#b88a4e', '#5e9a3c'] : ['#aab0d8', '#c8c0b0', '#8f96c4'];
    const own = DUST[t.def.scenery?.find((h) => DUST[h.type])?.type]; // snow, sand and red earth kick up their own colours
    if (own) dustCols = own[L.day ? 0 : 1];
    resize();
  }

  // Swaps in the rich models: karts are rebuilt on the next frame, scenery now.
  function setLook(lib) {
    rich = lib;
    for (const r of karts.values()) dropRig(r);
    karts.clear();
    if (!track) return;
    scene.remove(scenery.group);
    scenery.dispose();
    scenery = buildScenery(track, richFor(track));
    scene.add(scenery.group);
    scenery.setQuality(level);
    trackAt = performance.now(); // the rebuild hitch is not a slow device
    resetWindow(trackAt);
  }

  // ------------------------------------------------------------- karts
  function makeRig(k) {
    const root = buildKart(k.racer, k.kartId, richFor(track));
    const bubble = fx.makeBubble();
    root.add(bubble);
    scene.add(root);
    sun.adopt(root);
    const color = RACERS.find((r) => r.id === k.racer)?.color ?? '#ffffff';
    const holder = fx.makeHolder(), cloud = fx.makeSlowCloud();
    root.add(holder.root, cloud);
    return { root, bubble, holder, cloud, flameSc: 1, comet: fx.makeComet(scene, root), tag: null, tagName: null, color, racer: k.racer, kartId: k.kartId,
      roll: 0, pitch: 0, trickAngle: 0, hadTrick: 0, bigFlame: 0, wobble: 0, safe: 0, wasAir: 0, puff: 0, spinAngle: 0, wheel: 0, phase: Math.random() * 6, bubbleSc: 0, seen: 0,
      // life and effects: head turn, slide, squash, hit, boost, finish
      headYaw: 0, headRoll: 0, slideYaw: 0, slideRoll: 0, landT: 9, landPow: 1, hitT: 9, wasSpin: 0, miniT: 9, wasBoost: 0, boostT: 9, slideSeen: -9, sparkAcc: 0, lastLevel: 0, groundW: 0, flameT: 0, finishedFx: false, wave: 0, puffAcc: 0, bounce: 0, bounceV: 0, lastBoost: 0, lastLevelSeen: 0, hitStamp: -9 };
  }
  function dropRig(r) {
    scene.remove(r.root);
    r.comet.dispose();
    r.holder.dispose();
    r.root.userData.tilt.traverse((m) => m.geometry?.dispose());
  }

  // Dust: a puff at take-off and landing, and a steady spray along a secret path.
  const pick = () => dustCols[(Math.random() * dustCols.length) | 0];
  function burst(k, fx0, fz0, n, spd) {
    n = Math.max(1, Math.round(n * preset.parts));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = spd * (0.4 + Math.random());
      dust.emit(k.x - fx0 * 0.8, 0.3, k.z - fz0 * 0.8, Math.cos(a) * sp, 1 + Math.random() * 2, Math.sin(a) * sp, pick(), 0.5 + Math.random() * 0.5);
    }
  }
  function kicks(k, r, dt, air) {
    const fx0 = Math.sin(k.h), fz0 = Math.cos(k.h);
    if (air > 0 && !r.wasAir) (burst(k, fx0, fz0, 6, 2.5), springs.bounce(k.x, k.z));
    if (k.trick > 0 && air > 0) r.hadTrick = 1;
    if (!(air > 0) && r.wasAir) (burst(k, fx0, fz0, 14, 4), (r.bigFlame = r.hadTrick), (r.hadTrick = 0), (r.landT = 0), (r.landPow = 1), (r.bounceV = -9)); // a trick earns the longer boost: a bigger flame
    r.wasAir = air > 0 ? 1 : 0;
    if (k.cut >= 0 && Math.abs(k.v) > 2) {
      r.puff += dt * 36 * preset.parts;
      for (; r.puff >= 1; r.puff -= 1) {
        const side = Math.random() < 0.5 ? -1 : 1, lx = Math.cos(k.h) * side, lz = -Math.sin(k.h) * side;
        dust.emit(k.x - fx0 * 1.3 + lx * 0.7, 0.25, k.z - fz0 * 1.3 + lz * 0.7, lx * (0.8 + Math.random() * 1.6) - fx0 * 1.5, 0.8 + Math.random() * 1.8, lz * (0.8 + Math.random() * 1.6) - fz0 * 1.5, pick(), 0.6 + Math.random() * 0.6);
      }
    } else r.puff = 0;
  }

  // Bark dust from the log under a riding kart.
  const bark = ['#a8794a', '#c9a066', '#8a5a33'];
  function barkDust(k, r, dt, y) {
    r.bark = (r.bark || 0) + dt * 14 * preset.parts;
    for (; r.bark >= 1; r.bark -= 1) {
      const fx0 = Math.sin(k.h), fz0 = Math.cos(k.h), side = Math.random() < 0.5 ? -1 : 1;
      dust.emit(k.x - fx0 * 1.2 + fz0 * side * 0.6, y + 0.1, k.z - fz0 * 1.2 - fx0 * side * 0.6, fz0 * side * (0.6 + Math.random()) - fx0 * 1.5, 0.6 + Math.random() * 1.2, -fx0 * side * (0.6 + Math.random()) - fz0 * 1.5, bark[(Math.random() * 3) | 0], 0.4 + Math.random() * 0.4);
    }
  }

  // A soft puff of dust and leaves, and a wobble. Called from a race event or when a bump is seen in the view.
  const bumpLeaves = ['#f0dcaa', '#8fd04e', '#f6ecc8'];
  function animalBump(k, r) {
    if (r.wobble > 0.3) return; // already shown for this bump
    r.wobble = 0.8;
    const n = Math.max(4, Math.round(16 * preset.parts)), fx0 = Math.sin(k.h), fz0 = Math.cos(k.h), lx = fz0, lz = -fx0;
    for (let i = 0; i < n; i++) { // out to both sides and up, where the camera can see it
      const side = i % 2 ? 1 : -1, sp = 2.2 + Math.random() * 2.2;
      dust.emit(k.x + fx0 * 0.4 + lx * side * 0.9, 0.4, k.z + fz0 * 0.4 + lz * side * 0.9, lx * side * sp + fx0 * 1.5, 2 + Math.random() * 2, lz * side * sp + fz0 * 1.5, bumpLeaves[i % 3], 0.7 + Math.random() * 0.5);
    }
  }
  // Race events from the session: { type: 'animal' | 'fruit' | 'spill' | 'trick', id }. Optional: the view
  // alone shows a bump, a fruit count and a trick, the events just add a sparkle at the right moment.
  const gold = ['#fff6c8', '#ffe07a', '#ffffff'];
  function sparkle(r, n, spd, up, cols, secs) {
    n = Math.max(3, Math.round(n * preset.parts));
    const p = r.root.position;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.random() * 0.5, sp = spd * (0.6 + Math.random() * 0.6);
      dust.emit(p.x, p.y + 1.1, p.z, Math.cos(a) * sp, up + Math.random() * 1.5, Math.sin(a) * sp, cols[i % cols.length], secs);
    }
  }
  function event(e) {
    const r = e && karts.get(e.id);
    if (!r) return;
    const p = r.root.position;
    if (e.type === 'animal') animalBump({ x: p.x, z: p.z, h: r.root.rotation.y }, r);
    else if (e.type === 'fruit') sparkle(r, 8, 2.6, 2.2, gold, 0.55); // a small quick pop of gold at the kart
    else if (e.type === 'spill') fruit.spill(p.x, p.y, p.z, r.root.rotation.y, FRUIT.spill);
    else if (e.type === 'trick') sparkle(r, 12, 5.5, 3, ['#ffffff', '#fff1a0', '#ffd23f'], 0.7); // a short star burst
    else if (e.type === 'mini') (onMini({ x: p.x, z: p.z, h: r.root.rotation.y }, r, e.level, e.id === meId), (r.lastLevelSeen = 0));
    else if (e.type === 'hit' && !e.blocked) onHit({ x: p.x, z: p.z }, r, e.id === meId);
    else if (e.type === 'finish' && e.id === meId && !r.finishedFx) onFinish({ x: p.x, z: p.z, h: r.root.rotation.y }, r);
  }

  // ------------------------------------------------------------- effects around a kart
  const FLAME = ['#ff7a1f', '#ffb52e', '#ffe27a', '#fff4c2'];
  const ONE = (a) => a[(Math.random() * a.length) | 0];
  const wob = (n) => Math.max(1, Math.round(n * Math.max(0.35, preset.parts)));
  // A point in the kart's own frame (x to its left, z ahead) as a world position.
  function local(k, yaw, px, pz) {
    const fx0 = Math.sin(yaw), fz0 = Math.cos(yaw);
    return [k.x + fz0 * px + fx0 * pz, k.z - fx0 * px + fz0 * pz, fx0, fz0];
  }
  function exhaustAt(k, r) {
    const e = r.root.userData.exhaust;
    const [x, z, fx0, fz0] = local(k, k.h, e[0], e[2]);
    return [x, r.root.position.y + e[1], z, fx0, fz0];
  }
  // A quick burst out of the exhaust: used at the start of a boost (flame colours) and for a mini boost (the slide's colours).
  function exhaustBurst(k, r, n, cols, shape, size, speed) {
    const [x, y, z, fx0, fz0] = exhaustAt(k, r);
    for (let i = 0; i < wob(n); i++) {
      const sp = speed * (0.6 + Math.random() * 0.8), sx = (Math.random() - 0.5) * 3, up = Math.random() * 1.8;
      sparks.emit({ x, y, z, vx: -fx0 * sp + fz0 * sx, vy: up, vz: -fz0 * sp - fx0 * sx, color: ONE(cols), size: size * (0.7 + Math.random() * 0.6), life: 0.3 + Math.random() * 0.25, shape, gravity: 3, drag: 2, spin: (Math.random() - 0.5) * 12 });
    }
  }
  const rearWheel = (k, r, side, yaw) => {
    const w = r.root.userData.rear, [x, z, fx0, fz0] = local(k, yaw, side * w.x, w.z);
    return [x, r.root.position.y + 0.14, z, fx0, fz0];
  };
  // Sparks from both rear wheels while a corner slide lasts. The look steps up at charge level 1 and 2:
  // small warm dots, then cyan slivers, then big pink and orange sparkles with a white-hot flash.
  function slideSparks(k, r, dt, yaw, level) {
    const look = slideLook(level);
    r.sparkAcc += look.rate * dt * Math.max(0.4, preset.parts);
    if (look.glow) for (const side of [-1, 1]) { // a hot glow where the tyre meets the road
      const [x, y, z] = rearWheel(k, r, side, yaw);
      sparks.emit({ x, y: 0.4, z, color: look.colors[0], size: look.glow * 1.1, life: 0.11, alpha: 0.55, shape: SHAPE.dot, gravity: 0, drag: 5, grow: -0.3 });
    }
    for (; r.sparkAcc >= 1; r.sparkAcc -= 1) {
      for (const side of [-1, 1]) {
        const [x, y, z, fx0, fz0] = rearWheel(k, r, side, yaw), sp = 1.5 + Math.random() * 3 * look.spread, lat = side * (0.4 + Math.random() * look.spread) - (k.slide || 0) * (0.6 + Math.random());
        sparks.emit({ x, y, z, vx: -fx0 * sp * 0.6 + fz0 * lat + fx0 * Math.abs(k.v) * 0.3, vy: 1 + Math.random() * 2.2, vz: -fz0 * sp * 0.6 - fx0 * lat + fz0 * Math.abs(k.v) * 0.3, color: ONE(look.colors), size: look.size * (0.7 + Math.random() * 0.6), life: look.life * (0.7 + Math.random() * 0.6), shape: look.shape, gravity: 8, drag: 1.1, spin: (Math.random() - 0.5) * 14 });
      }
    }
  }
  // The charge just reached a new level: a ring of sparkles at each rear wheel in that level's colours.
  function levelPing(k, r, yaw, level) {
    const look = slideLook(level);
    for (const side of [-1, 1]) {
      const [x, y, z] = rearWheel(k, r, side, yaw);
      for (let i = 0; i < wob(9); i++) {
        const a = (i / 9) * TAU + Math.random() * 0.4, sp = 2.5 + level * 1.2;
        sparks.emit({ x, y: y + 0.1, z, vx: Math.cos(a) * sp, vy: 1.2 + Math.random(), vz: Math.sin(a) * sp, color: ONE(look.colors), size: look.size * 1.9, life: 0.38, shape: SHAPE.sparkle, gravity: 4, drag: 3, spin: 6 });
      }
    }
  }
  function onMini(k, r, level, isMe) {
    if (r.miniT < 0.4) return; // already shown for this one
    r.miniT = 0;
    const look = slideLook(level || 1);
    exhaustBurst(k, r, 18, [...look.colors, ...FLAME], SHAPE.spark, 0.3, 9);
    if (isMe) cam.kick(0.7);
  }
  function onBoostStart(k, r, isMe) {
    r.boostT = 0;
    exhaustBurst(k, r, 12, FLAME, SHAPE.dot, 0.42, 6);
    if (isMe) cam.kick(k.boost > 1.8 ? 1.25 : 1);
  }
  const hitCols = ['#ffd23f', '#6fdc4e', '#fff1a0', '#3fc24a'];
  function onHit(k, r, isMe) {
    if (clock - r.hitStamp < 0.5) return; // the event and the view both report the same hit
    r.hitStamp = clock;
    r.hitT = 0;
    const p = r.root.position;
    for (let i = 0; i < wob(10); i++) {
      const a = Math.random() * TAU, sp = 2 + Math.random() * 3;
      sparks.emit({ x: p.x, y: p.y + 1.2, z: p.z, vx: Math.cos(a) * sp, vy: 2.5 + Math.random() * 2.5, vz: Math.sin(a) * sp, color: ONE(hitCols), size: 0.3, life: 0.7, shape: i % 2 ? SHAPE.leaf : SHAPE.sparkle, gravity: 6, drag: 1, spin: (Math.random() - 0.5) * 12 });
    }
    if (isMe) cam.bump();
  }
  const party = ['#ff5d8f', '#ffd23f', '#37e6ff', '#7ee04a', '#ffffff', '#9b6bff', '#ff9a2a'];
  function confetti(x, y, z, fx0, fz0, n, spread, up, life) {
    for (let i = 0; i < wob(n); i++) {
      const a = Math.random() * TAU, sp = Math.random() * spread, ahead = Math.random() * 8;
      sparks.emit({ x: x + fx0 * ahead + Math.cos(a) * 2, y: y + 1 + Math.random() * 2, z: z + fz0 * ahead + Math.sin(a) * 2, vx: Math.cos(a) * sp + fx0 * 4, vy: up * (0.6 + Math.random() * 0.7), vz: Math.sin(a) * sp + fz0 * 4,
        color: ONE(party), size: 0.34 + Math.random() * 0.2, life: life * (0.75 + Math.random() * 0.5), shape: i % 3 ? SHAPE.confetti : SHAPE.leaf, gravity: 5, drag: 1.4, spin: (Math.random() - 0.5) * 16, grow: -0.1 });
    }
  }
  function onFinish(k, r) {
    r.finishedFx = true;
    r.wave = 0.35;
    const p = r.root.position;
    confetti(p.x, p.y, p.z, Math.sin(k.h), Math.cos(k.h), 70, 7, 9, 2.4);
  }

  // Name tags in a field of eight: people always get one; a CPU racer only while it is close to you
  // (with a gap between on and off so the tag does not flicker), so the view is never a wall of labels.
  const TAG_ON = 20, TAG_OFF = 26;
  const ease = (rate, dt) => Math.min(1, dt * rate);
  function updateKart(k, r, dt, ref) {
    const u = r.root.userData, speed = Math.abs(k.v), isMe = !!ref && ref.id === k.id;
    // After a ramp: a hop along a parabola, nose up then nose down; the shadow stays on the
    // ground and shrinks a little. Whoever is carried along a secret path kicks up dust.
    const air = k.air > 0 ? k.air : 0, hop = air > 0 ? Math.min(1, Math.max(0, 1 - air / RAMP.air)) : 0, lift = RAMP.height * 4 * hop * (1 - hop);
    const rl = rideLift(track, k), ride = k.ride >= 0 ? track.rides?.[k.ride] : null;
    r.root.position.set(k.x, lift + rl, k.z);
    r.root.rotation.y = k.h;
    if (!sun.on) shadows.add(k.x, 0.05, k.z, k.h, 1 - 0.28 * 4 * hop * (1 - hop)); // the round blob, where real shadows are off
    r.pitch += ((air > 0 ? -0.24 * Math.cos(Math.PI * hop) : ride?.kind === 'vine' ? -0.16 * Math.cos(Math.PI * ((k.rideT || 0) / ride.len)) : 0) - r.pitch) * Math.min(1, dt * 14);
    kicks(k, r, dt, air);
    if (ride?.kind === 'log' && speed > 2) barkDust(k, r, dt, rl);

    // Lean into the turn, bob on the road, shake a little on grass.
    r.roll += (-k.steer * 0.13 * Math.min(1, speed / 14) - r.roll) * Math.min(1, dt * 10);
    const shake = k.offroad ? 0.05 : 0.018, hz = k.offroad ? 38 : 11;
    // After a friendly bump with an animal: a little shake that settles.
    const bumped = k.safe > r.safe + 0.3 && crossings?.near(k.x, k.z);
    r.safe = k.safe || 0;
    if (bumped) animalBump(k, r);
    r.wobble = Math.max(0, r.wobble - dt);
    const wobA = r.wobble > 0 ? Math.sin(r.wobble * 22) * r.wobble * 0.22 : 0;
    // Air trick: one barrel roll that ends level by landing (see trickStep). Only while the kart is up.
    r.trickAngle = trickStep(r.trickAngle, k.trick > 0 && air > 0, air, dt);

    // Corner slide: the kart yaws into the bend and leans a little more, sparks fly from the rear wheels.
    const sl = k.slide > 0 ? 1 : k.slide < 0 ? -1 : 0, sliding = sl !== 0 && speed > 4 && !(air > 0);
    if (sliding) r.slideSeen = clock;
    r.slideYaw += ((sliding ? sl * 0.36 : 0) - r.slideYaw) * ease(9, dt);
    r.slideRoll += ((sliding ? -sl * 0.09 : 0) - r.slideRoll) * ease(9, dt);
    const level = sliding ? slideLevel(k.charge, SLIDE.levels) : 0;
    if (sliding) {
      slideSparks(k, r, dt, k.h + r.slideYaw, level);
      if (level > r.lastLevel) levelPing(k, r, k.h + r.slideYaw, level);
      r.lastLevel = level;
    } else {
      if (r.lastLevel) r.lastLevelSeen = r.lastLevel;
      r.lastLevel = 0;
      r.sparkAcc = 0;
    }

    // Landing squash, hit wobble, mini stretch.
    r.landT += dt; r.miniT += dt; r.boostT += dt;
    const spinning = k.spin > 0;
    if (spinning && !r.wasSpin) onHit(k, r, isMe);
    if (spinning) r.hitT = 0; else r.hitT += dt;
    r.wasSpin = spinning ? 1 : 0;
    const sy = squash(r.landT, r.landPow), sxz = 1 + (1 - sy) * 0.7, stre = stretch(r.miniT);
    u.tilt.scale.set(sxz * (1 - 0.06 * stre), sy * (1 - 0.04 * stre), sxz * (1 + 0.2 * stre));
    u.tilt.rotation.z = r.roll + r.slideRoll + wobA + wobble(r.hitT) + r.trickAngle;
    u.tilt.rotation.x = r.pitch;
    u.tilt.position.y = speed > 0.5 ? Math.abs(Math.sin(clock * hz + r.phase)) * shake : 0;

    // The head turns into corners and the slide, and bounces when the kart lands.
    const lookAt = -k.steer * 0.55 + r.slideYaw * 0.6;
    r.headYaw += (lookAt - r.headYaw) * ease(7, dt);
    r.headRoll += (-k.steer * 0.14 - r.headRoll) * ease(6, dt);
    // The spring is stepped in small pieces: in one big step (a slow frame) it overshoots and the head flies off.
    for (let left = Math.min(dt, 0.25); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      r.bounceV += (-r.bounce * 230 - r.bounceV * 15) * h;
      r.bounce += r.bounceV * h;
    }
    u.head.rotation.y = r.headYaw;
    u.head.rotation.z = r.headRoll;
    u.head.position.y = 0.62 + r.bounce * 0.1 + Math.sin(clock * 3.1 + r.phase) * 0.006;

    r.spinAngle = spinStep(r.spinAngle, k.spin > 0, dt);
    u.spinner.rotation.y = r.spinAngle + r.slideYaw;

    for (const wl of u.wheels) {
      wl.roll.rotation.x += (k.v * dt) / wl.r;
      if (wl.steers) wl.pivot.rotation.y = -k.steer * 0.5 - r.slideYaw * 0.7;
    }

    // Boost: a burst when it starts, a flame with a bright core that pops and then settles, a few flame
    // puffs, and a stripe on the road under and behind the kart.
    const boosting = k.boost > 0;
    if (boosting && (!r.wasBoost || k.boost > r.lastBoost + 0.3)) {
      if (clock - r.slideSeen < 0.35 && r.lastLevelSeen) (onMini(k, r, r.lastLevelSeen, isMe), (r.lastLevelSeen = 0));
      onBoostStart(k, r, isMe);
    }
    r.wasBoost = boosting ? 1 : 0;
    r.lastBoost = k.boost || 0;
    u.flame.visible = boosting;
    if (!boosting) r.bigFlame = 0;
    const flameTarget = k.boost > 1.8 ? 1.9 : r.bigFlame ? 1.5 : 1.15;
    r.flameSc += (flameTarget - r.flameSc) * ease(10, dt);
    if (boosting) {
      const pop = 1 + 0.7 * Math.exp(-r.boostT * 9), flick = 0.85 + 0.3 * Math.abs(Math.sin(clock * 40 + r.phase)), fs = r.flameSc * pop;
      u.flame.scale.set(fs * 1.05, fs * (0.95 + 0.1 * Math.sin(clock * 33 + r.phase)), fs * flick);
      r.puffAcc += dt * 34 * Math.max(0.4, preset.parts);
      for (; r.puffAcc >= 1; r.puffAcc -= 1) {
        const [x, y, z, fx0, fz0] = exhaustAt(k, r), sp = 4 + Math.random() * 4;
        sparks.emit({ x: x - fx0 * 1.3, y, z: z - fz0 * 1.3, vx: -fx0 * sp + (Math.random() - 0.5), vy: Math.random() * 0.8, vz: -fz0 * sp + (Math.random() - 0.5), color: ONE(FLAME), size: 0.3 + Math.random() * 0.2, life: 0.28 + Math.random() * 0.15, shape: SHAPE.dot, gravity: 0, drag: 2.5, grow: -0.7 });
      }
    } else r.puffAcc = 0;
    r.groundW += ((boosting && !(air > 0) ? 1 : 0) - r.groundW) * ease(boosting ? 14 : 8, dt);
    if (r.groundW > 0.02) stripes.add(k.x + Math.sin(k.h) * 0.9, k.z + Math.cos(k.h) * 0.9, k.h, r.groundW * (0.85 + 0.15 * Math.sin(clock * 30 + r.phase)), 5.5 * (0.6 + 0.4 * r.groundW), lighten(r.color, 0.45));

    r.holder.update(k.holding && k.item ? k.item : null, clock + r.phase, dt);
    fx.updateSlowCloud(r.cloud, k.slow > 0, clock + r.phase, dt);

    r.bubbleSc += ((k.bubble > 0 ? 1 : 0) - r.bubbleSc) * Math.min(1, dt * 12);
    r.bubble.visible = r.bubbleSc > 0.02;
    r.bubble.scale.setScalar(Math.max(0.01, r.bubbleSc) * (1 + 0.025 * Math.sin(clock * 5 + r.phase)));

    r.comet.update(dt, k.x, k.z, k.comet > 0, preset.parts);

    // Dizzy marks over a kart that was just hit: stars and leaves circle above its head, then fade.
    if (spinning || r.hitT < 1.1) {
      const fade = spinning ? 1 : Math.max(0, 1 - r.hitT / 1.1), list = [];
      for (let i = 0; i < 4; i++) list.push(orbit(i, 4, clock, 5.5, 0.8));
      marks.add(k.x, lift + u.bodyTop + 1.0, k.z, list, clock, fade);
    }

    // The player finishes: a burst of confetti and leaves, and a second wave a moment later.
    if (isMe && k.finished && !r.finishedFx) onFinish(k, r);
    if (!k.finished) r.finishedFx = false;
    if (r.wave > 0 && (r.wave -= dt) <= 0) confetti(k.x, 0, k.z, Math.sin(k.h), Math.cos(k.h), 45, 6, 8, 2.2);

    if (isMe) (r.tag && (r.tag.visible = false));
    else {
      if (r.tagName !== k.name) {
        if (r.tag) r.root.remove(r.tag);
        r.tag = fx.makeTag(k.name ?? '', r.color);
        r.tag.position.y = 2.9;
        r.root.add(r.tag);
        r.tagName = k.name;
      }
      const dist = ref ? Math.hypot(k.x - ref.x, k.z - ref.z) : 0;
      r.tagShown = !k.isBot || (r.tagShown ? dist < TAG_OFF : dist < TAG_ON);
      // A kart behind you sits between you and the camera, where its tag would fill the screen.
      const behind = ref && (k.x - ref.x) * Math.sin(ref.h) + (k.z - ref.z) * Math.cos(ref.h) < -1;
      r.tag.visible = r.tagShown && !behind;
    }
  }

  // The item box bobs and turns. When a kart takes it, the lid pops off, the crate squashes and bursts
  // into confetti, then it grows back with a little overshoot when it returns.
  const boxCols = ['#ff9420', '#12c4b4', '#fff4d6', '#ffd23f', '#7af0e0'];
  function popBurst(x, y, z) {
    for (let i = 0; i < wob(22); i++) {
      const a = Math.random() * TAU, sp = 2.5 + Math.random() * 4;
      sparks.emit({ x, y, z, vx: Math.cos(a) * sp, vy: 3 + Math.random() * 4, vz: Math.sin(a) * sp, color: boxCols[i % boxCols.length], size: 0.3 + Math.random() * 0.16, life: 0.8 + Math.random() * 0.4, shape: [SHAPE.confetti, SHAPE.sparkle, SHAPE.leaf][i % 3], gravity: 9, drag: 1.2, spin: (Math.random() - 0.5) * 14, grow: -0.2 });
    }
  }
  function updateBoxes(list, dt) {
    for (const r of boxes.values()) r.seen = 0;
    pads.begin();
    for (const b of list) {
      let g = boxes.get(b.id);
      if (!g) (g = fx.makeBox()), (g.userData.was = b.active), boxes.set(b.id, g), scene.add(g);
      const d = g.userData, by = 1.5 + Math.sin(clock * 2.2 + b.x) * 0.18;
      d.seen = 1;
      if (d.was && !b.active && g.visible) (d.pop = POP_TIME), popBurst(b.x, by, b.z);
      d.was = b.active;
      const popping = d.pop > 0;
      if (popping) d.pop -= dt;
      // A spring with a little overshoot gives the pop when a box returns.
      d.vel += ((b.active || popping ? 1 : 0) - d.sc) * 160 * dt - d.vel * 9 * dt;
      d.sc = Math.max(0, d.sc + d.vel * dt);
      g.visible = d.sc > 0.02;
      g.scale.setScalar(d.sc);
      g.position.set(b.x, by, b.z);
      d.inner.rotation.y = clock * 1.8 + b.z;
      if (popping) {
        const p = popPose(POP_TIME - d.pop);
        d.crate.scale.set(p.sxz * p.crateSc, p.sy * p.crateSc, p.sxz * p.crateSc);
        d.lid.position.y = p.lidUp;
        d.lid.rotation.set(0, p.lidSpin, 0.4 * Math.sin(p.lidSpin));
        d.lid.scale.setScalar(Math.max(0.01, p.lidSc));
        d.halo.scale.setScalar(3.6 + 2 * (1 - d.pop / POP_TIME));
      } else {
        // At rest the lid gives a little hop now and then, so the crate looks alive.
        const hopT = (clock * 0.45 + b.x * 0.13) % 1, hopK = hopT < 0.14 ? Math.sin((hopT / 0.14) * Math.PI) : 0;
        d.crate.scale.set(1, 1, 1);
        d.lid.position.y = hopK * 0.16;
        d.lid.rotation.set(0, 0, 0);
        d.lid.scale.setScalar(1);
        d.halo.scale.setScalar(3.6);
      }
      d.halo.material.opacity = fx.haloBase() * (0.65 + 0.2 * Math.sin(clock * 4 + b.z));
      if (g.visible) pads.add(b.x, b.z, d.sc);
    }
    for (const [id, g] of boxes) if (!g.userData.seen) (scene.remove(g), fx.disposeBox(g), boxes.delete(id));
    pads.end();
  }

  // Moving hazards are eased per id: positions arrive every frame on the host
  // but only 20 times a second on guests, so each mesh coasts at the speed it
  // was last seen moving and is pulled gently toward the newest position.
  const liveHazards = new Set();
  function updateHazards(list, dt) {
    const live = liveHazards;
    live.clear();
    for (const p of list) {
      const vis = fx.HAZARD_VISUALS[p.type];
      if (!vis) continue;
      live.add(p.id);
      let m = hazards.get(p.id);
      if (!m) {
        m = vis.make(hazards.size + p.x);
        Object.assign(m.userData, { age: 0, vx: 0, vz: 0, tx: p.x, tz: p.z, since: 0, type: p.type });
        m.position.set(p.x, 0, p.z);
        hazards.set(p.id, m);
        scene.add(m);
      }
      const u = m.userData;
      u.age += dt;
      u.since += dt;
      if (p.x !== u.tx || p.z !== u.tz) {
        if (Math.hypot(p.x - u.tx, p.z - u.tz) > 25) m.position.set(p.x, 0, p.z), (u.vx = u.vz = 0);
        else if (u.since > 1e-3) {
          const f = Math.min(1, dt / u.since); // blend the new speed estimate in
          u.vx += ((p.x - u.tx) / u.since - u.vx) * Math.max(f, 0.5);
          u.vz += ((p.z - u.tz) / u.since - u.vz) * Math.max(f, 0.5);
        }
        u.tx = p.x; u.tz = p.z; u.since = 0;
      } else if (u.since > 0.15) u.vx = u.vz = 0; // stopped
      const k = Math.min(1, dt * 10);
      if (vis === fx.HAZARD_VISUALS.puddle) m.position.set(p.x, 0.06, p.z);
      else {
        m.position.x += u.vx * dt + (u.tx - m.position.x) * k;
        m.position.z += u.vz * dt + (u.tz - m.position.z) * k;
      }
      vis.update(m, p, dt, clock);
    }
    for (const [id, m] of hazards) if (!live.has(id)) (scene.remove(m), m.traverse((o) => o.userData.own && o.geometry.dispose()), hazards.delete(id));
  }

  // ------------------------------------------------------------- frame
  function render(view, dt = 1 / 60) {
    const nowMs = performance.now();
    if (!track) return;
    govern(nowMs, view.phase);
    if (canvas.clientWidth && (canvas.clientWidth !== w || canvas.clientHeight !== h)) resize();
    dt = Math.min(Math.max(dt, 0), 0.1);
    clock += dt;

    const list = view.karts ?? [];
    const ref = view.me ? (typeof view.me === 'object' ? view.me : list.find((k) => k.id === view.me)) ?? null : null;
    for (const r of karts.values()) r.seen = 0;
    meId = ref ? ref.id : null;
    shadows.begin();
    stripes.begin();
    marks.begin();
    for (const k of list) {
      let r = karts.get(k.id);
      if (r && (r.racer !== k.racer || r.kartId !== k.kartId)) (dropRig(r), karts.delete(k.id), (r = null));
      if (!r) karts.set(k.id, (r = makeRig(k)));
      r.seen = 1;
      updateKart(k, r, dt, ref);
    }
    for (const [id, r] of karts) if (!r.seen) (dropRig(r), karts.delete(id));
    shadows.end();
    stripes.end();
    marks.end();

    dust.update(dt);
    sparks.update(dt);
    updateBoxes(view.boxes ?? [], dt);
    fruit.update(view.fruit, clock, dt, cam.camera.position);
    updateHazards(view.hazards ?? [], dt);

    const me = ref;
    cam.update(view, me, track, dt, clock);
    streaks.update(me, cam.camera.position, clock, dt, preset.streak, me ? rush(me.v) : 0);
    edge.update(me ? edgeStrength(me.boost, rush(me.v)) : 0, clock, dt);
    const px = h * gl.getPixelRatio();
    sparks.setView(px, cam.camera.fov);
    marks.setView(px, cam.camera.fov);
    sun.update(me ? me.x + Math.sin(me.h) * 25 : cam.camera.position.x, me ? me.z + Math.cos(me.h) * 25 : cam.camera.position.z);
    trackMesh.update(clock);
    springs.update(clock);
    streams.update(clock);
    scenery.update(cam.camera.position, clock);
    vines.update(track, list);
    rain.update(cam.camera.position, clock);
    tunnels.update(clock);
    crossings.update(view.time, dt, cam.camera.position);
    gl.render(scene, cam.camera);
  }

  function dispose() {
    for (const r of karts.values()) dropRig(r);
    karts.clear();
    for (const g of boxes.values()) fx.disposeBox(g);
    boxes.clear();
    for (const o of [trackMesh, scenery, tunnels, crossings, rides, springs, streams]) o?.dispose();
    vines.dispose();
    rain.dispose();
    dust.dispose();
    sparks.dispose();
    marks.dispose();
    edge.dispose();
    stripes.dispose();
    shadows.dispose();
    fruit.dispose();
    streaks.dispose();
    pads.dispose();
    gl.dispose();
    gl.forceContextLoss();
  }

  if (debug) {
    window.__kartScene = scene;
    window.__kartCam = cam.camera;
    window.__kartBreakdown = () => {
      const out = [];
      scene.traverse((o) => {
        if (!o.geometry) return;
        const g = o.geometry, t = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
        out.push({ type: o.type, n: o.isInstancedMesh ? o.count : 1, tris: Math.round(t), verts: g.attributes.position.count, tr: o.material?.transparent ? 1 : 0, mat: o.material?.type, vis: o.visible });
      });
      return out.sort((a, b) => b.tris - a.tris);
    };
    window.__kartStats = () => {
      const i = gl.info, sz = gl.getDrawingBufferSize(new THREE.Vector2());
      return { calls: i.render.calls, triangles: i.render.triangles, points: i.render.points, lines: i.render.lines, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length ?? 0, px: sz.x * sz.y, w: sz.x, h: sz.y, pr: gl.getPixelRatio(), level, pinned: !!pinned };
    };
  }
  resize();
  // For the ?fps readout: the quality level in use and what the last frame drew.
  const stats = () => ({ level, rich: !!richFor(track), calls: gl.info.render.calls, triangles: gl.info.render.triangles });
  return { setTrack, setLook, render, resize, dispose, event, stats };
}
