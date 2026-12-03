// Chase camera. Everything is eased with exponential damping, so a view that
// arrives in steps (network snapshots) never makes the picture jerk.
import * as THREE from 'three';
import { pointAt } from '../sim/track.js';
import { RAMP, PHYS } from '../config.js';
import { createKick, bump } from './fxMath.js';

const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp01 = (x) => Math.min(1, Math.max(0, x));

export function createCamera() {
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.3, 2400);
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), want = new THREE.Vector3(), aim = new THREE.Vector3();
  let heading = 0, fov = 52, ready = false, lastId = null;
  // Kick: a short pull back and a wider view when a boost starts. Bump: one quick dip when the player is hit.
  // Both are applied on top of the eased camera (never fed back into it), only along the view and the
  // vertical, never as roll or a shake, and both are gone within a moment.
  const kick = createKick(16, 4.5), back = new THREE.Vector3();
  let bumpT = 9;

  const place = (dt, snap, rate) => {
    const k = snap ? 1 : damp(rate, dt);
    pos.lerp(want, k);
    look.lerp(aim, k);
    camera.position.copy(pos);
    camera.lookAt(look);
  };
  const apply = (dt) => {
    const k = kick.step(dt);
    bumpT += dt;
    const b = bump(bumpT);
    if (k < 0.002 && b === 0) return 0;
    back.copy(pos).sub(look).setY(0);
    const l = back.length() || 1;
    camera.position.addScaledVector(back, (k * 1.1) / l).y -= b * 0.16;
    return k;
  };

  return {
    camera,
    kick(a = 1) { kick.add(a); },
    bump() { bumpT = 0; },
    get kicking() { return kick.value; },
    setAspect(a) {
      camera.aspect = a;
      camera.updateProjectionMatrix();
    },
    // me: the kart to follow, or null for the attract orbit. t is a free-running clock.
    update(view, me, track, dt, t) {
      let wantFov = 58;
      if (me) {
        const snap = !ready || lastId !== me.id;
        lastId = me.id;
        heading += (snap ? wrap(me.h - heading) : wrap(me.h - heading) * damp(4.5, dt));
        const speed = clamp01(Math.abs(me.v) / 26), boosting = me.boost > 0 || me.comet > 0;
        // Countdown intro: start off to the side and swing in behind.
        const intro = view.phase === 'countdown' ? clamp01(-view.time / 3) : 0;
        // Portrait: 0 at aspect 1.3 and wider, 1 at 0.46 (a phone held upright). Pull back and up,
        // look further down the road so the kart sits in the lower-middle of the screen.
        const tall = clamp01((1.3 - camera.aspect) / 0.84);
        const dist = 6.2 + speed * 1.0 + (boosting ? 1.2 : 0) + intro * 4 + tall * 1.7;
        const high = 3.0 + intro * 2.5 + tall * 3.0, a = heading + intro * intro * 1.5;
        // Over a ramp the camera rises part of the way with the kart, so the hop reads and the road ahead stays in view.
        const u = me.air > 0 ? clamp01(1 - me.air / RAMP.air) : 0, lift = RAMP.height * 4 * u * (1 - u);
        want.set(me.x - Math.sin(a) * dist, high + lift * 0.55, me.z - Math.cos(a) * dist);
        const ahead = 9 + tall * 1.5;
        aim.set(me.x + Math.sin(heading) * ahead, 1.1 + lift * 0.8, me.z + Math.cos(heading) * ahead);
        // Past the road top speed (a Stampede, a rocket) the view widens a touch more, so fast classes look fast.
        const rush = clamp01((Math.abs(me.v) - PHYS.maxSpeed) / (PHYS.maxSpeed * 0.5));
        wantFov = 52 + speed * 7 + (boosting ? 7 : 0) + rush * 4;
        wantFov += tall * 26; // portrait: vertical fov about 78 to 85 degrees
        place(dt, snap || pos.distanceToSquared(want) > 2500, 10);
      } else {
        // Attract orbit: glide along the circuit, a little above it.
        const s = t * 9, p = pointAt(track, s - 12, 0), q = pointAt(track, s + 18, 0);
        want.set(p.x, 15 + Math.sin(t * 0.2) * 2, p.z);
        aim.set(q.x, 1, q.z);
        wantFov = 62;
        place(dt, !ready || lastId !== null, 3);
        lastId = null;
      }
      ready = true;
      fov += (wantFov - fov) * damp(3, dt);
      const k = apply(dt), shown = fov + k * 7;
      if (Math.abs(camera.fov - shown) > 0.02) {
        camera.fov = shown;
        camera.updateProjectionMatrix();
      }
    },
  };
}
