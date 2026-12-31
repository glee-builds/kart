// A small showroom for the character-select menu: one kart on a slow turntable,
// transparent background, its own renderer and animation loop.
import * as THREE from 'three';
import { buildKart } from './models.js';
import { shownSize } from './canvasSize.js';

export function createPreview(canvas) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  gl.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 2.5, 6.6);
  camera.lookAt(0, 1.0, 0);
  scene.add(new THREE.HemisphereLight('#c4ceff', '#5a3a88', 1.7));
  const key = new THREE.DirectionalLight('#ffffff', 2.2);
  key.position.set(-3, 5, 4);
  const rim = new THREE.DirectionalLight('#ff7ad9', 1.2);
  rim.position.set(4, 2, -4);
  scene.add(key, rim);

  // A soft disc so the kart does not float.
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.9, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#35e0ff', transparent: true, opacity: 0.18 }));
  disc.position.y = 0.01;
  scene.add(disc);

  const stage = new THREE.Group();
  scene.add(stage);
  let kart = null, raf = 0, last = performance.now(), wanted = null, ang = 0.6, size = '';

  function fit() {
    const shown = shownSize(canvas);
    if (!shown) return false; // hidden behind a menu page: keep the size it had
    const [w, h] = shown, key = w + 'x' + h;
    if (key === size) return true;
    size = key;
    gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    gl.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 1.1 ? 32 * Math.min(1.6, 1.1 / camera.aspect) : 32;
    camera.updateProjectionMatrix();
    return true;
  }

  function swap() {
    if (!wanted) return;
    if (kart) (stage.remove(kart), kart.userData.tilt.traverse((m) => m.geometry?.dispose()));
    kart = buildKart(wanted[0], wanted[1]);
    stage.add(kart);
    wanted = null;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!fit()) return; // nothing to draw while hidden
    swap();
    ang += dt * 0.6;
    if (kart) {
      kart.rotation.y = ang;
      kart.userData.tilt.position.y = Math.sin(now * 0.002) * 0.03;
      kart.userData.head.rotation.y = Math.sin(now * 0.0017) * 0.3; // the driver glances about
      for (const wl of kart.userData.wheels) wl.roll.rotation.x += dt * 2;
    }
    gl.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  return {
    set(racerId, kartId) { wanted = [racerId, kartId]; },
    dispose() {
      cancelAnimationFrame(raf);
      kart?.userData.tilt.traverse((m) => m.geometry?.dispose());
      gl.dispose();
      gl.forceContextLoss();
    },
  };
}
