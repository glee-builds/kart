// Race display. update(view) runs every frame, so every write is guarded by a cache of the last value.
import { RACERS, ITEMS } from '../config.js';
import { fmtTime, ordinal } from './menus.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const colorOf = (id) => (RACERS.find((r) => r.id === id) ?? RACERS[0]).color;

export function createHud(root) {
  const el = h('div', 'hud');
  el.hidden = true;
  const placeNum = h('b', null, '1st'), placeOf = h('span', null, 'of 4');
  const place = h('div', 'place'); place.append(placeNum, placeOf);
  const lapEl = h('span', null, 'Lap 1/3'), timeEl = h('span', null, '0:00.0');
  const pill = h('div', 'pill'); pill.append(lapEl, timeEl);
  const tl = h('div', 'tl'); tl.append(place, pill);
  const slot = h('div', 'itemslot'); slot.setAttribute('aria-label', 'Item');
  const mini = h('div', 'mini'); const cv = h('canvas'); mini.append(cv);
  const tr = h('div', 'tr'); tr.append(slot, mini);
  const banner = h('div', 'banner');
  const toasts = h('div', 'toasts');
  el.append(tl, tr, banner, toasts);
  root.append(el);

  const last = {};
  const set = (key, v, fn) => { if (last[key] !== v) { last[key] = v; fn(v); } };
  const flash = (text, cls) => {
    banner.className = 'banner'; banner.textContent = text; void banner.offsetWidth; // restart the animation
    banner.className = `banner ${cls}`;
  };

  // Minimap: draw the road once to an offscreen canvas, then blit it and add dots each frame.
  let mapTrack = null, bg = null, fit = null;
  const size = () => Math.max(1, Math.round(cv.clientWidth * Math.min(2, devicePixelRatio || 1)));
  function buildMap(track, S) {
    const { px, pz } = track;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < px.length; i++) { x0 = Math.min(x0, px[i]); x1 = Math.max(x1, px[i]); z0 = Math.min(z0, pz[i]); z1 = Math.max(z1, pz[i]); }
    const pad = S * 0.12, k = (S - 2 * pad) / Math.max(x1 - x0, z1 - z0, 1);
    // x to the right, z up the screen so it matches a view from above
    fit = { k, ox: S / 2 - ((x0 + x1) / 2) * k, oz: S / 2 + ((z0 + z1) / 2) * k };
    bg = document.createElement('canvas'); bg.width = bg.height = S;
    const g = bg.getContext('2d');
    g.lineJoin = g.lineCap = 'round';
    const path = () => { g.beginPath(); for (let i = 0; i <= px.length; i++) { const j = i % px.length; const X = px[j] * k + fit.ox, Y = fit.oz - pz[j] * k; i ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.closePath(); };
    path(); g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = S * 0.075; g.stroke();
    path(); g.strokeStyle = 'rgba(190,215,255,.85)'; g.lineWidth = S * 0.04; g.stroke();
    mapTrack = track;
  }
  function drawMap(view) {
    const S = size();
    if (cv.width !== S) { cv.width = cv.height = S; mapTrack = null; }
    if (mapTrack !== view.track) buildMap(view.track, S);
    const g = cv.getContext('2d');
    g.clearRect(0, 0, S, S); g.drawImage(bg, 0, 0);
    const dot = (k, r) => {
      g.beginPath(); g.arc(k.x * fit.k + fit.ox, fit.oz - k.z * fit.k, r, 0, 6.2832);
      g.fillStyle = colorOf(k.racer); g.fill(); g.lineWidth = Math.max(1.5, r * 0.3); g.strokeStyle = '#0a0b1f'; g.stroke();
    };
    for (const k of view.karts) if (!k.isMe) dot(k, S * 0.034);
    const me = view.karts.find((k) => k.isMe);
    if (me) { dot(me, S * 0.055); g.beginPath(); g.arc(me.x * fit.k + fit.ox, fit.oz - me.z * fit.k, S * 0.075, 0, 6.2832); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
  }

  let lastPhase = null, prevLap = 0;
  function update(view) {
    if (el.hidden || !view?.me) return;
    const me = view.me, n = view.karts.length;
    set('place', me.place, (p) => { placeNum.textContent = ordinal(p); place.classList.remove('pop'); void place.offsetWidth; place.classList.add('pop'); });
    set('of', n, (v) => { placeOf.textContent = `of ${v}`; });
    set('lap', `${me.lap}/${view.laps}`, (v) => { lapEl.textContent = `Lap ${v}`; });
    const t = view.phase === 'countdown' ? 0 : Math.max(0, view.time);
    set('time', Math.floor(t * 10), () => { timeEl.textContent = fmtTime(t); });

    const rolling = me.rolling > 0;
    const icon = rolling ? ITEMS[Math.floor(performance.now() / 90) % ITEMS.length].icon : ITEMS.find((i) => i.id === me.item)?.icon ?? '';
    set('icon', icon, (v) => { slot.textContent = v; });
    set('slotState', rolling ? 'roll' : me.item ? 'has' : '', (v) => { slot.className = `itemslot ${v}`; });

    // Banners: countdown number, GO, final lap, finished.
    if (view.phase === 'countdown') {
      const c = Math.ceil(-view.time);
      if (c >= 1) set('count', c, (v) => flash(String(v), 'count show'));
    } else if (lastPhase === 'countdown') flash('GO!', 'count show');
    if (me.finished) set('fin', ordinal(me.place), (v) => flash(`Finished! ${v}`, 'stay'));
    else if (view.phase === 'racing' && view.laps > 1 && me.lap === view.laps && prevLap === view.laps - 1) flash('Final lap!', 'show');
    prevLap = me.lap; lastPhase = view.phase;

    drawMap(view);
  }

  return {
    update,
    show() { el.hidden = false; for (const k of Object.keys(last)) delete last[k]; lastPhase = null; prevLap = 0; banner.className = 'banner'; },
    hide() { el.hidden = true; },
    toast(text) {
      const t = h('div', 'toast', text); toasts.append(t);
      setTimeout(() => t.remove(), 2600);
    },
  };
}
