// Every texture is drawn on a canvas at start-up: no image files.
import * as THREE from 'three';

export function canvasTexture(w, h, draw, { repeat = false, nearest = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (nearest) t.magFilter = THREE.NearestFilter;
  t.anisotropy = aniso;
  live.add(t);
  t.addEventListener('dispose', () => live.delete(t));
  return t;
}

// Sharper at a slant on the road costs fill rate; the quality governor lowers it on slow devices.
const live = new Set();
let aniso = 4;
export function setAnisotropy(n) {
  if (n === aniso) return;
  aniso = n;
  for (const t of live) (t.anisotropy = n), (t.needsUpdate = true);
}

// Soft round glow, white; tint it with the material colour.
let glow = null; // one shared soft dot for every glow, halo and trail
export function glowTexture() {
  return (glow ??= canvasTexture(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }));
}

// u across the road, v along it (one repeat = 8 m): dark crisp surface, bright edge lines with a dark
// outline, bold dashed centre line, soft tyre-worn lanes.
export function roadTexture(theme) {
  const day = theme.mood === 'day';
  return canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = theme.road;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.12)';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.fillStyle = 'rgba(0,0,0,0.12)'; // worn lanes
    g.fillRect(w * 0.2, 0, w * 0.13, h);
    g.fillRect(w * 0.67, 0, w * 0.13, h);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    g.fillRect(w * 0.36, 0, w * 0.28, h);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.22)';
      g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 2);
    }
    const ew = 18; // edge lines: a dark outline, then a bright stripe
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.fillRect(w * 0.03 - 4, 0, ew + 8, h);
    g.fillRect(w * 0.97 - ew - 4, 0, ew + 8, h);
    g.fillStyle = theme.line;
    g.fillRect(w * 0.03, 0, ew, h);
    g.fillRect(w * 0.97 - ew, 0, ew, h);
    g.fillStyle = 'rgba(0,0,0,0.4)'; // dashes: half on, half off
    g.fillRect(w / 2 - 15, 0, 30, h * 0.5 + 4);
    g.fillStyle = day ? '#ffe45a' : theme.line;
    g.fillRect(w / 2 - 11, 0, 22, h * 0.5);
  }, { repeat: true });
}

// Boost pad: three bold swept chevrons with a bright core, cyan to lime, so it reads as speed
// on every road. Points toward the bottom of the image (= +z on the pad).
export function chevronTexture() {
  return canvasTexture(128, 192, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.lineJoin = 'round';
    for (let k = 0; k < 3; k++) {
      const y = 6 + k * 62, grad = g.createLinearGradient(0, y, w, y);
      grad.addColorStop(0, '#19e6ff');
      grad.addColorStop(1, '#b6ff2a');
      const path = () => {
        g.beginPath();
        g.moveTo(8, y);
        g.lineTo(w / 2, y + 34);
        g.lineTo(w - 8, y);
        g.lineTo(w - 8, y + 24);
        g.lineTo(w / 2, y + 58);
        g.lineTo(8, y + 24);
        g.closePath();
      };
      path();
      g.fillStyle = grad;
      g.shadowColor = '#7dfff0';
      g.shadowBlur = 8;
      g.fill();
      g.shadowBlur = 0;
      g.lineWidth = 4;
      g.strokeStyle = '#0a2a4a';
      g.stroke();
      g.beginPath(); // pale core stripe
      g.moveTo(24, y + 6);
      g.lineTo(w / 2, y + 36);
      g.lineTo(w - 24, y + 6);
      g.lineWidth = 5;
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.stroke();
    }
  }, { repeat: true });
}

// A painted turn arrow on the road: stem, then a bend to the left (mirror it for right).
// Points toward the top of the image.
export function turnArrowTexture() {
  return canvasTexture(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const path = () => {
      g.beginPath();
      g.moveTo(52, 250);
      g.lineTo(52, 120);
      g.quadraticCurveTo(52, 80, 28, 70);
      g.lineTo(34, 92);
      g.lineTo(2, 56);
      g.lineTo(46, 26);
      g.lineTo(40, 52);
      g.quadraticCurveTo(84, 62, 84, 120);
      g.lineTo(84, 250);
      g.closePath();
    };
    path();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.fill();
  }, {});
}

// Chevron board for sharp bends: bold dark chevrons on warm yellow, pointing left (mirror for right).
export function bendBoardTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffc400';
    g.fillRect(8, 8, w - 16, h - 16);
    g.lineJoin = 'miter';
    g.strokeStyle = '#1c1426';
    g.lineWidth = 16;
    for (const x of [48, 92]) {
      g.beginPath();
      g.moveTo(x + 14, 24);
      g.lineTo(x - 14, h / 2);
      g.lineTo(x + 14, h - 24);
      g.stroke();
    }
  }, { nearest: false });
}

// Checkered band, 8 x 2 squares, for the start line and the gate banner.
export function checkerTexture(cols = 8, rows = 2, a = '#101018', b = '#ffffff') {
  const s = 16;
  return canvasTexture(cols * s, rows * s, (g) => {
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        g.fillStyle = (x + y) % 2 ? a : b;
        g.fillRect(x * s, y * s, s, s);
      }
  }, { nearest: true });
}

export function moonTexture() {
  return canvasTexture(256, 256, (g) => {
    const halo = g.createRadialGradient(128, 128, 40, 128, 128, 128);
    halo.addColorStop(0, 'rgba(255,244,220,0.5)');
    halo.addColorStop(1, 'rgba(255,244,220,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, 256, 256);
    const d = g.createRadialGradient(110, 108, 10, 128, 128, 66);
    d.addColorStop(0, '#fffbea');
    d.addColorStop(1, '#f1dcb4');
    g.fillStyle = d;
    g.beginPath();
    g.arc(128, 128, 66, 0, 7);
    g.fill();
    g.fillStyle = 'rgba(190,160,120,0.35)';
    for (const [x, y, r] of [[105, 110, 14], [150, 95, 9], [140, 150, 17], [98, 150, 8], [165, 130, 7]]) {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
  });
}

// Name label above a kart.
export function nameTexture(name, color) {
  const t = canvasTexture(256, 64, (g, w, h) => {
    g.font = '800 30px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const tw = Math.min(w - 12, g.measureText(name).width + 28);
    g.fillStyle = 'rgba(8,10,28,0.72)';
    g.beginPath();
    g.roundRect((w - tw) / 2, 8, tw, h - 16, 16);
    g.fill();
    g.strokeStyle = color;
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#fff';
    g.fillText(name, w / 2, h / 2 + 2, w - 40);
  });
  return t;
}

// Savanna ground: golden grass with soft patches and short blades. Tiles seamlessly.
// `pal` can swap the lit and shaded patch colours (r,g,b strings) and the two blade colours.
export function groundTexture(base, pal = {}) {
  const { lit = '255,235,160', dark = '150,120,50', bladeA = 'rgba(255,240,170,0.22)', bladeB = 'rgba(150,115,50,0.2)' } = pal;
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { // big soft patches, drawn wrapped
      const x = Math.random() * w, y = Math.random() * h, r = 50 + Math.random() * 90;
      const tint = Math.random() < 0.5 ? lit : dark;
      for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        gr.addColorStop(0, `rgba(${tint},0.16)`);
        gr.addColorStop(1, `rgba(${tint},0)`);
        g.fillStyle = gr;
        g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
    g.lineWidth = 1.5;
    for (let i = 0; i < 3200; i++) {
      const x = Math.random() * w, y = Math.random() * h, l = 6 + Math.random() * 9;
      g.strokeStyle = Math.random() < 0.5 ? bladeA : bladeB;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (Math.random() - 0.5) * 4, y - l);
      g.stroke();
    }
  }, { repeat: true });
}

// Broad light and dark patches, tens of metres across, laid over the ground so it is not one flat colour
// from the road to the horizon. Mid grey means "no change". Tiles seamlessly.
export function patchTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = 'rgb(128,128,128)';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 18 + Math.random() * 46, up = Math.random() < 0.5;
      for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        gr.addColorStop(0, up ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)');
        gr.addColorStop(1, up ? 'rgba(255,255,255,0)' : 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }, { repeat: true });
}

// Desert sand: soft wind ripples and a few darker patches. Tiles seamlessly.
export function sandTexture(base, pal = {}) {
  const { lit = '255,250,230', dark = '120,100,90', rippleA = 'rgba(255,252,238,0.2)', rippleB = 'rgba(110,90,80,0.16)' } = pal;
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 22; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 60 + Math.random() * 90, tint = Math.random() < 0.5 ? lit : dark;
      for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        gr.addColorStop(0, `rgba(${tint},0.14)`);
        gr.addColorStop(1, `rgba(${tint},0)`);
        g.fillStyle = gr;
        g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
    g.lineWidth = 2;
    for (let i = 0; i < 90; i++) { // wavy ripple lines, wrapped
      const x = Math.random() * w, y = Math.random() * h, l = 50 + Math.random() * 90, a = Math.random() * 6;
      g.strokeStyle = Math.random() < 0.5 ? rippleA : rippleB;
      for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
        g.beginPath();
        for (let k = 0; k <= 8; k++) g.lineTo(x + dx + (k / 8) * l, y + dy + Math.sin(a + k * 0.8) * 3);
        g.stroke();
      }
    }
  }, { repeat: true });
}

// A worn dirt path: u across (soft edges fade out), v along (one repeat = 8 m).
export function pathTexture(base, day) {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.13)'; // two wheel ruts
    g.fillRect(w * 0.28, 0, w * 0.12, h);
    g.fillRect(w * 0.6, 0, w * 0.12, h);
    for (let i = 0; i < 170; i++) {
      g.fillStyle = Math.random() < 0.5 ? (day ? 'rgba(255,235,190,0.3)' : 'rgba(255,255,255,0.14)') : 'rgba(40,25,10,0.28)';
      g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 2);
    }
    for (let i = 0; i < 26; i++) { // fallen leaves in the middle and along the sides
      g.fillStyle = ['rgba(110,150,50,0.55)', 'rgba(190,120,40,0.5)', 'rgba(70,110,40,0.5)'][i % 3];
      g.beginPath();
      g.ellipse(Math.random() * w, Math.random() * h, 3.5, 1.6, Math.random() * 3, 0, 7);
      g.fill();
    }
    g.globalCompositeOperation = 'destination-in'; // soft, ragged edges
    const m = g.createLinearGradient(0, 0, w, 0);
    m.addColorStop(0, 'rgba(0,0,0,0)');
    m.addColorStop(0.14, 'rgba(0,0,0,1)');
    m.addColorStop(0.86, 'rgba(0,0,0,1)');
    m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m;
    g.fillRect(0, 0, w, h);
  }, { repeat: true });
}

// Launch ramp surface: bold transverse bands in orange and cream (like the rungs of a ladder),
// so it reads as a slope and never as a boost pad. One tile = one pair of bands.
export function rampTexture(base, glow, day) {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#ff7a12';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff4d6';
    g.fillRect(0, h * 0.5, w, h * 0.5);
    g.fillStyle = 'rgba(20,10,40,0.85)';
    g.fillRect(0, h * 0.5 - 4, w, 8);
    g.fillRect(0, h - 4, w, 4);
    g.fillRect(0, 0, w, 4);
    g.fillStyle = '#1c1426';
    g.fillRect(0, 0, 6, h);
    g.fillRect(w - 6, 0, 6, h);
  }, { repeat: true });
}

// Falling water: pale vertical streaks on a blue-white base, tiling along v.
export function waterfallTexture() {
  return canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = '#7fd0f0';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * w, y = Math.random() * h, l = 30 + Math.random() * 90;
      g.strokeStyle = Math.random() < 0.7 ? 'rgba(255,255,255,0.55)' : 'rgba(40,130,210,0.4)';
      g.lineWidth = 2 + Math.random() * 5;
      for (const dy of [-h, 0, h]) {
        g.beginPath();
        g.moveTo(x, y + dy);
        g.lineTo(x + (Math.random() - 0.5) * 3, y + dy + l);
        g.stroke();
      }
    }
    g.globalCompositeOperation = 'destination-in'; // soft sides
    const m = g.createLinearGradient(0, 0, w, 0);
    m.addColorStop(0, 'rgba(0,0,0,0)');
    m.addColorStop(0.18, 'rgba(0,0,0,1)');
    m.addColorStop(0.82, 'rgba(0,0,0,1)');
    m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m;
    g.fillRect(0, 0, w, h);
  }, { repeat: true });
}

// Pool: teal water with light ripples and sparkles.
export function poolTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#2aa7b8';
    g.fillRect(0, 0, w, h);
    g.lineWidth = 2;
    for (let i = 0; i < 30; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 5 + Math.random() * 14;
      g.strokeStyle = Math.random() < 0.6 ? 'rgba(220,255,255,0.4)' : 'rgba(10,80,120,0.3)';
      for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
        g.beginPath();
        g.ellipse(x + dx, y + dy, r, r * 0.45, 0, 0, 7);
        g.stroke();
      }
    }
  }, { repeat: true });
}

// Fresher green grass for the verge beside the road.
export function vergeTexture(base, pal = {}) {
  const { bladeA = 'rgba(220,255,140,0.3)', bladeB = 'rgba(40,90,20,0.25)' } = pal;
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.lineWidth = 1.5;
    for (let i = 0; i < 700; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      g.strokeStyle = Math.random() < 0.5 ? bladeA : bladeB;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (Math.random() - 0.5) * 3, y - 4 - Math.random() * 6);
      g.stroke();
    }
  }, { repeat: true });
}

// A puffy cloud with a soft, slightly warm underside.
export function cloudTexture() {
  return canvasTexture(256, 128, (g, w, h) => {
    const blobs = [[70, 84, 34], [108, 66, 42], [150, 62, 40], [188, 80, 32], [128, 88, 40], [92, 92, 28], [170, 92, 28]];
    for (const [x, y, r] of blobs) {
      const gr = g.createRadialGradient(x, y, r * 0.35, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.82, 'rgba(255,255,255,1)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.globalCompositeOperation = 'source-atop';
    const sh = g.createLinearGradient(0, 40, 0, 120);
    sh.addColorStop(0, 'rgba(170,190,255,0)');
    sh.addColorStop(1, 'rgba(150,170,240,0.5)');
    g.fillStyle = sh;
    g.fillRect(0, 0, w, h);
  });
}

// Painted wooden sign for the safari gate.
export function signTexture(text, wood, cream) {
  return canvasTexture(1024, 220, (g, w, h) => {
    g.fillStyle = wood;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.1)'; // plank seams and grain
    for (let y = 55; y < h; y += 55) g.fillRect(0, y, w, 3);
    for (let i = 0; i < 60; i++) g.fillRect(Math.random() * w, Math.random() * h, 30 + Math.random() * 80, 2);
    g.strokeStyle = cream;
    g.lineWidth = 10;
    g.strokeRect(14, 14, w - 28, h - 28);
    g.font = '900 120px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 16;
    g.strokeStyle = '#5a2c10';
    g.strokeText(text, w / 2, h / 2 + 6, w - 90);
    g.fillStyle = cream;
    g.fillText(text, w / 2, h / 2 + 6, w - 90);
  });
}
