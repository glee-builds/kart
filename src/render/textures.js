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
  t.anisotropy = 4;
  return t;
}

// Soft round glow, white; tint it with the material colour.
export function glowTexture() {
  return canvasTexture(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
}

// u across the road, v along it (one repeat = 8 m): asphalt, edge lines, dashed centre.
export function roadTexture(theme) {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = theme.road;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.fillStyle = theme.line;
    g.globalAlpha = 0.85;
    g.fillRect(w * 0.035, 0, 6, h); // edge lines
    g.fillRect(w * 0.965 - 6, 0, 6, h);
    g.fillRect(w / 2 - 4, 0, 8, h * 0.5); // dashes: half on, half off
    g.globalAlpha = 1;
  }, { repeat: true });
}

// Rooftop deck beyond the kerb: dark panels with a faint glowing grid.
export function deckTexture(theme) {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = theme.ground;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = 'rgba(255,255,255,0.03)';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.strokeStyle = theme.glow;
    g.globalAlpha = 0.22;
    g.lineWidth = 2;
    g.strokeRect(1, 1, w - 2, h - 2);
    g.globalAlpha = 1;
  }, { repeat: true });
}

// Lit windows on a dark wall; each tile covers 4x4 windows.
export function windowTexture() {
  const cols = ['#ffe9a8', '#ffd27a', '#9ff3ff', '#ff9ad5', '#ffffff'];
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#0e1226';
    g.fillRect(0, 0, w, h);
    const c = w / 4;
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        const lit = Math.random() < 0.45;
        g.fillStyle = lit ? cols[(Math.random() * cols.length) | 0] : '#1a2040';
        g.globalAlpha = lit ? 0.55 + Math.random() * 0.45 : 1;
        g.fillRect(x * c + 7, y * c + 9, c - 14, c - 16);
      }
    g.globalAlpha = 1;
    g.fillStyle = '#05070f'; // dark corner, used for roofs
    g.fillRect(0, 0, 6, 6);
  }, { repeat: true });
}

// Boost chevrons pointing toward the bottom of the image (= +z on the pad).
export function chevronTexture(glow) {
  return canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.lineJoin = 'miter';
    for (let k = 0; k < 2; k++) {
      const y = 12 + k * 64;
      g.beginPath();
      g.moveTo(10, y);
      g.lineTo(w / 2, y + 34);
      g.lineTo(w - 10, y);
      g.lineTo(w - 10, y + 16);
      g.lineTo(w / 2, y + 50);
      g.lineTo(10, y + 16);
      g.closePath();
      g.fillStyle = '#ffffff';
      g.shadowColor = glow;
      g.shadowBlur = 10;
      g.fill();
    }
  }, { repeat: true });
}

export function checkerTexture() {
  return canvasTexture(64, 16, (g) => {
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 8; x++) {
        g.fillStyle = (x + y) % 2 ? '#101018' : '#f4f1de';
        g.fillRect(x * 8, y * 8, 8, 8);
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

export function bannerTexture(text, glow) {
  return canvasTexture(512, 96, (g, w, h) => {
    g.fillStyle = '#0d1230';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = glow;
    g.lineWidth = 6;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.font = '900 54px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = glow;
    g.shadowBlur = 16;
    g.fillStyle = '#ffffff';
    g.fillText(text, w / 2, h / 2 + 3);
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
