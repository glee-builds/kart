// Real shadows from the sun (or moon): karts, trees, fences and signs cast onto the ground and road.
//
// The ground and road are drawn with plain unlit colours, so they cannot take shadows themselves. A flat, see-through
// sheet lies just above them, follows the camera, and shows only the shadows. The world is flat at road height, so
// one sheet covers it; raised road (bridges, ramps) sits above the sheet and simply gets no shadow.
//
// Off on the "low" quality level, where the old round blobs under the karts are used instead.
import * as THREE from 'three';

const SHEET_Y = 0.2; // just above the kerbs, the tallest thing that lies on the ground
const REACH = 70; // metres from the focus point that shadows are drawn
const MAP = { high: 2048, medium: 1024 };

// Only solid, lit things cast: unlit or see-through materials are signs, glows and ground decals.
function casts(m) {
  const mat = m.material;
  if (!m.isMesh || !mat || Array.isArray(mat)) return false;
  return (mat.isMeshLambertMaterial || mat.isMeshStandardMaterial || mat.isMeshPhongMaterial || mat.isMeshToonMaterial) && !mat.transparent;
}

export function makeSunShadows(gl, scene, light) {
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;
  const sheetMat = new THREE.ShadowMaterial({ opacity: 0.5, depthWrite: false });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2 * REACH, 2 * REACH).rotateX(-Math.PI / 2), sheetMat);
  sheet.receiveShadow = true;
  sheet.renderOrder = 2; // over the road's own markings, under the sparks and dust
  sheet.frustumCulled = false;
  sheet.visible = false;
  scene.add(sheet, light.target);
  const c = light.shadow.camera;
  c.left = c.bottom = -REACH; c.right = c.top = REACH; c.near = 1; c.far = 400;
  c.updateProjectionMatrix();
  // Nothing that casts also takes shadows, so no bias is needed (a bias here would eat the shadows of low things).
  const dir = new THREE.Vector3(0, 1, 0);
  let on = false, size = 0;

  return {
    get on() { return on; },
    // level: the quality level. day: softer, paler shadows under the moon.
    set(level, sunDir, day) {
      const want = MAP[level] ?? 0;
      dir.copy(sunDir).normalize();
      // A sun too near the horizon would throw shadows right across the map: treat it as 25 degrees up at least.
      if (dir.y < 0.42) { dir.y = 0.42; dir.normalize(); }
      sheetMat.opacity = day ? 0.5 : 0.38;
      if (want !== size) {
        size = want;
        light.shadow.map?.dispose();
        light.shadow.map = null;
        if (want) light.shadow.mapSize.set(want, want);
      }
      on = want > 0;
      light.castShadow = on;
      sheet.visible = on;
    },
    // Mark what casts. Call for anything added to the scene (a track's scenery, a kart).
    adopt(root) { root.traverse((m) => { if (casts(m)) m.castShadow = true; }); },
    // Once a frame: centre the shadows a little ahead of what the camera looks at.
    update(x, z) {
      if (!on) return;
      const step = (2 * REACH) / size * 4, cx = Math.round(x / step) * step, cz = Math.round(z / step) * step; // whole steps: no shimmer as it moves
      sheet.position.set(cx, SHEET_Y, cz);
      light.target.position.set(cx, 0, cz);
      light.position.set(cx + dir.x * 200, dir.y * 200, cz + dir.z * 200);
    },
    dispose() { scene.remove(sheet, light.target); sheet.geometry.dispose(); sheetMat.dispose(); light.shadow.map?.dispose(); },
  };
}
