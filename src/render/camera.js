// Chase camera. Everything is eased with exponential damping, so a view that
// arrives in steps (network snapshots) never makes the picture jerk.
import * as THREE from 'three';
import { pointAt } from '../sim/track.js';

const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp01 = (x) => Math.min(1, Math.max(0, x));

export function createCamera() {
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.3, 2400);
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), want = new THREE.Vector3(), aim = new THREE.Vector3();
  let heading = 0, fov = 52, ready = false, lastId = null;

  const place = (dt, snap, rate) => {
    const k = snap ? 1 : damp(rate, dt);
    pos.lerp(want, k);
    look.lerp(aim, k);
    camera.position.copy(pos);
    camera.lookAt(look);
  };

  return {
    camera,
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
        const dist = 6.2 + speed * 1.0 + (boosting ? 1.2 : 0) + intro * 4;
        const high = 3.0 + intro * 2.5, a = heading + intro * intro * 1.5;
        want.set(me.x - Math.sin(a) * dist, high, me.z - Math.cos(a) * dist);
        aim.set(me.x + Math.sin(heading) * 9, 1.1, me.z + Math.cos(heading) * 9);
        wantFov = 52 + speed * 7 + (boosting ? 7 : 0);
        if (camera.aspect < 1.3) wantFov *= Math.min(1.5, 1.3 / camera.aspect); // tall screens need a wider view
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
      if (Math.abs(camera.fov - fov) > 0.02) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    },
  };
}
