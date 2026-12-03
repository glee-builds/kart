// Race display. update(view) runs every frame, so every write is guarded by a cache of the last value.
import { RACERS, ITEMS, FRUIT, SLIDE } from '../config.js';
import { fmtTime, ordinal } from './menus.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const colorOf = (id) => (RACERS.find((r) => r.id === id) ?? RACERS[0]).color;

const HINT_KEY = 'safarisprint.itemhint.v1';
const hintCount = () => { try { return +localStorage.getItem(HINT_KEY) || 0; } catch { return 0; } };
const hintSeen = () => { try { localStorage.setItem(HINT_KEY, String(hintCount() + 1)); } catch { /* ignore */ } };

// Rocket starts earned and Slipstream notes shown: the coaching stops after a few, so it never nags.
const ROCKET_KEY = 'safarisprint.rockets.v1', DRAFT_KEY = 'safarisprint.drafthint.v1';
const count = (k) => { try { return +localStorage.getItem(k) || 0; } catch { return 0; } };
const bump = (k) => { try { localStorage.setItem(k, String(count(k) + 1)); } catch { /* ignore */ } };
const COACH_UNTIL = 3, DRAFT_NOTES = 3;
// Fruit and trick coaching: the fruit note shows in the first few races that pick fruit up (counted once a race);
// the trick note shows on the first few jumps until the player has done a few tricks themselves.
const FRUIT_KEY = 'safarisprint.fruithint.v1', TRICKHINT_KEY = 'safarisprint.trickhint.v1', TRICK_KEY = 'safarisprint.tricks.v1';
const FRUIT_NOTES = 3, TRICK_NOTES = 3, TRICKS_KNOWN = 3;
// A small original mango: a plump orange-yellow fruit with a red blush, a green leaf and a shine.
const MANGO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.2c-1 0-1.6.5-2 1.2C5.2 6.4 3.4 11 4.6 15.2c1.2 4 5.2 5.6 8.4 4.6 4-1.2 6.8-5.4 6-9.6-.6-3.2-3.8-5.2-7-6Z" fill="#ffb326" stroke="#5a2d0c" stroke-width="1.6" stroke-linejoin="round"/><path d="M15.8 9.4c2.2 2.6 1.6 6.6-1.4 8.6 3.4-.4 5.4-3.4 5-6.4-.2-1.2-1.6-2.2-3.6-2.2Z" fill="#ff6a3d" opacity=".8"/><path d="M12 4.2c.2-1.8 1.6-2.6 3.6-2.4-.2 1.8-1.4 2.8-3.6 2.4Z" fill="#3fae4f" stroke="#1d5a33" stroke-width="1.2" stroke-linejoin="round"/><path d="M7.2 9.2c.6-1.2 1.4-1.8 2.4-2" fill="none" stroke="#fff4d6" stroke-width="1.6" stroke-linecap="round"/></svg>';
// Corner slide coaching: the note shows on the first few slides until the player has earned a few mini boosts.
const SLIDEHINT_KEY = 'safarisprint.slidehint.v1', MINI_KEY = 'safarisprint.minis.v1';
const SLIDE_NOTES = 3, MINIS_KNOWN = 3;
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Pure helpers (tested in tests/ui-hud.test.js). A missing slide, charge or level list counts as nothing.
const levelsOf = (levels = SLIDE?.levels) => (Array.isArray(levels) && levels.length >= 2 ? levels : [0.6, 1.5]);
// 0, 1 or 2: how many of the slide's charge levels are reached.
export const slideLevel = (charge, levels) => { const c = +charge || 0, l = levelsOf(levels); return c >= l[1] ? 2 : c >= l[0] ? 1 : 0; };
// The meter's full length is a little past level 2, so level 2 shows as full with a small margin.
export const slideScale = (levels) => levelsOf(levels)[1] * 1.12;
export const slideFill = (charge, levels) => Math.max(0, Math.min(1, (+charge || 0) / slideScale(levels)));
export const slideNotch = (levels, i) => Math.min(1, levelsOf(levels)[i] / slideScale(levels));
// Seconds between icon changes on the item reel: quick at first, slowing to a stop (progress 0..1).
export const reelDelay = (progress) => { const p = Math.max(0, Math.min(1, +progress || 0)); return 0.055 + 0.2 * p * p * p; };
// How the place moved: 'up' (a better place), 'down', or '' (first value or no change).
export const placeMove = (prev, now) => (prev == null || prev === now ? '' : now < prev ? 'up' : 'down');

const BOLT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 1.5 4.5 13.5h6L9 22.5l10.5-13h-6.4z" fill="currentColor" stroke="#5a2d0c" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15 12 6l8 9" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const LINK_TEXT = { stalled: 'Waiting for the host\u2019s device\u2026', reconnecting: 'Reconnecting\u2026' };

// onExit() runs when the exit button is tapped (main.js answers with openSheet(...));
// onLeave() and onLobby() run from the sheet's buttons.
// onCoach(text, 'brake' | 'gas') shows the start prompt beside that touch button (null clears it) and returns true when it did;
// otherwise the HUD shows the prompt itself.
export function createHud(root, { onExit, onLeave, onLobby, onCoach, onUse } = {}) {
  const el = h('div', 'hud');
  el.hidden = true;
  const placeNum = h('b', null, '1st'), placeOf = h('span', null, 'of 8'); // the count comes from view.karts.length
  const placeMv = h('i', 'mv'); placeMv.innerHTML = CHEV;
  const place = h('div', 'place'); place.append(placeNum, placeMv, placeOf);
  const lapEl = h('span', 'lap', 'Lap 1/3'), timeEl = h('span', null, '0:00.0');
  const pill = h('div', 'pill'); pill.append(lapEl, timeEl);
  const draftFill = h('b'), draftEl = h('div', 'draft'); draftEl.append(h('span', null, 'Slipstream'), h('i')); draftEl.lastChild.append(draftFill);
  // Fruit counter: the mango and "3/10". At the maximum it says FULL as well, so the state is never colour alone.
  const fruitN = h('b', null, `0/${FRUIT.max}`), fruitTag = h('em', null, 'FULL');
  const fruitEl = h('div', 'fruit'); fruitEl.setAttribute('aria-label', 'Fruit'); fruitEl.insertAdjacentHTML('afterbegin', MANGO); fruitEl.append(fruitN, fruitTag);
  const meters = h('div', 'meters'); meters.append(fruitEl, draftEl);
  const tl = h('div', 'tl'); tl.append(place, pill, meters);
  const slot = h('div', 'itemslot'); slot.setAttribute('aria-label', 'Item');
  const slotIc = h('span', 'ic'); slot.append(slotIc);
  const mini = h('div', 'mini'); const cv = h('canvas'); mini.append(cv);
  const tr = h('div', 'tr'); tr.append(slot, mini);
  const banner = h('div', 'banner');
  const burst = h('div', 'goburst');
  const lapFlash = h('div', 'lapflash');
  // Corner slide meter: a bar that fills while sliding, with a notch for each boost level. Level is shown by a number
  // and a label as well as colour, and the bar steps (a pop) when a level is reached.
  const slideFillEl = h('b'), slideLbl = h('span', 'lbl', 'Lean in');
  const n1 = h('u', null, '1'), n2 = h('u', null, '2');
  const slideBar = h('i', 'bar'); slideBar.append(slideFillEl, n1, n2);
  const slideEl = h('div', 'slide'); slideEl.hidden = true; slideEl.append(slideLbl, slideBar);
  const miniPop = h('div', 'minipop'); miniPop.setAttribute('role', 'status');

  const toasts = h('div', 'toasts');
  const coach = h('div', 'coach'); coach.hidden = true; // start prompt when there are no touch buttons to hang it on
  const link = h('div', 'link'); link.hidden = true; link.setAttribute('role', 'status');
  const exit = h('button', 'exitbtn'); exit.type = 'button'; exit.setAttribute('aria-label', 'Leave the race');
  exit.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" fill="none"/></svg><span>Exit</span>';
  exit.addEventListener('click', () => onExit?.());

  // The "Leave the race?" sheet. The race does not stop while it is open.
  const sheet = h('div', 'sheet'); sheet.hidden = true;
  const card = h('div', 'card panel'); card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Leave the race?');
  const note = h('p', 'note');
  const btn = (cls, text, fn) => { const b = h('button', `btn ${cls}`, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const keepBtn = btn('go', 'Keep racing', () => closeSheet());
  const lobbyBtn = btn('alt', 'Back to the lobby', () => { closeSheet(); onLobby?.(); });
  const leaveBtn = btn('quiet', 'Leave race', () => { closeSheet(); onLeave?.(); });
  card.append(h('h2', null, 'Leave the race?'), note, keepBtn, lobbyBtn, leaveBtn);
  sheet.append(card);
  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
  // opts: { others: another person is racing, host: this device runs the room }
  function openSheet({ others = false, host = false } = {}) {
    lobbyBtn.hidden = !(host && others);
    note.textContent = !others ? 'The race keeps going until you choose.'
      : host ? 'The race keeps going for everyone. If you leave, it ends for them too.'
        : 'The race keeps going. A computer racer takes over your kart.';
    sheet.hidden = false; keepBtn.focus({ preventScroll: true });
  }
  function closeSheet() { sheet.hidden = true; }

  el.append(tl, tr, exit, burst, banner, lapFlash, slideEl, miniPop, toasts, coach, link, sheet);
  root.append(el);

  const last = {};
  const set = (key, v, fn) => { if (last[key] !== v) { last[key] = v; fn(v); } };
  const flash = (text, cls) => {
    banner.className = 'banner'; banner.textContent = text; void banner.offsetWidth; // restart the animation
    banner.className = `banner ${cls}`;
  };

  // Restart a one-shot CSS animation class on an element.
  const animate = (e, cls) => { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); };
  const tickSlot = () => animate(slotIc, 'tick');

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
    path(); g.strokeStyle = '#0f2e19'; g.lineWidth = S * 0.1; g.stroke();
    path(); g.strokeStyle = '#fff1c4'; g.lineWidth = S * 0.066; g.stroke();
    path(); g.strokeStyle = '#d6b66a'; g.lineWidth = S * 0.034; g.stroke();
    // the start line: a short chequered bar across the road at the first point
    { const X0 = px[0] * k + fit.ox, Y0 = fit.oz - pz[0] * k, X1 = px[1] * k + fit.ox, Y1 = fit.oz - pz[1] * k, a = Math.atan2(Y1 - Y0, X1 - X0) + Math.PI / 2, w = S * 0.065;
      g.lineCap = 'butt'; g.lineWidth = S * 0.03; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(X0 - Math.cos(a) * w, Y0 - Math.sin(a) * w); g.lineTo(X0 + Math.cos(a) * w, Y0 + Math.sin(a) * w); g.stroke();
      g.setLineDash([S * 0.03, S * 0.03]); g.strokeStyle = '#111'; g.stroke(); g.setLineDash([]); g.lineCap = 'round'; }
    mapTrack = track;
  }
  function drawMap(view) {
    const S = size();
    if (cv.width !== S) { cv.width = cv.height = S; mapTrack = null; }
    if (mapTrack !== view.track) buildMap(view.track, S);
    const g = cv.getContext('2d');
    g.clearRect(0, 0, S, S); g.drawImage(bg, 0, 0);
    const X = (k) => k.x * fit.k + fit.ox, Y = (k) => fit.oz - k.z * fit.k;
    const dot = (k, r) => {
      g.beginPath(); g.arc(X(k), Y(k), r, 0, 6.2832);
      g.fillStyle = colorOf(k.racer); g.fill(); g.lineWidth = Math.max(1.5, r * 0.3); g.strokeStyle = '#fff'; g.stroke();
    };
    for (const k of view.karts) if (!k.isMe) dot(k, S * 0.034);
    const me = view.karts.find((k) => k.isMe);
    if (me) {
      // the player's own dot is bigger, ringed, and has a small point showing which way the kart faces
      const x = X(me), y = Y(me), r = S * 0.062, hd = +me.h || 0, dx = Math.sin(hd), dy = -Math.cos(hd);
      g.beginPath(); g.arc(x, y, S * 0.095, 0, 6.2832); g.fillStyle = 'rgba(255,255,255,.35)'; g.fill();
      g.beginPath(); g.moveTo(x + dx * r * 1.9, y + dy * r * 1.9); g.lineTo(x - dy * r * 0.9 - dx * r * 0.2, y + dx * r * 0.9 - dy * r * 0.2); g.lineTo(x + dy * r * 0.9 - dx * r * 0.2, y - dx * r * 0.9 - dy * r * 0.2); g.closePath();
      g.fillStyle = '#fff'; g.strokeStyle = '#3a2410'; g.lineWidth = 2; g.lineJoin = 'round'; g.fill(); g.stroke();
      dot(me, r); g.beginPath(); g.arc(x, y, r * 0.35, 0, 6.2832); g.fillStyle = '#fff'; g.fill();
    }
  }

  let mvTimer = 0, prevPlace = null, rollMax = 0, reelAt = 0, reelIdx = 0, wasRolling = false, lastPhase = null, prevLap = 0, found = false, prevFruit = null, wasAir = false, fruitNoted = false;
  const popFruit = () => { fruitEl.classList.remove('pop'); void fruitEl.offsetWidth; fruitEl.classList.add('pop'); };
  function update(view) {
    if (el.hidden || !view?.me) return;
    const me = view.me, n = view.karts.length;
    set('place', me.place, (p) => {
      { const o = ordinal(p), d = String(p).length; placeNum.replaceChildren(o.slice(0, d), h('small', null, o.slice(d))); } place.dataset.place = p <= 3 ? String(p) : 'x';
      const mv = placeMove(prevPlace, p); prevPlace = p;
      place.classList.remove('pop', 'up', 'down'); void place.offsetWidth; place.classList.add('pop'); if (mv) { place.classList.add(mv); clearTimeout(mvTimer); mvTimer = setTimeout(() => place.classList.remove('up', 'down'), 1500); }
    });
    set('of', n, (v) => { placeOf.textContent = `of ${v}`; });
    // Fruit carried (a sim without fruit yet reports none: 0). It pops when the count goes up and says FULL at the maximum.
    const fr = Math.max(0, Math.min(FRUIT.max, Math.floor(+me.fruit || 0)));
    set('fruit', fr, (v) => {
      fruitN.textContent = `${v}/${FRUIT.max}`;
      fruitEl.classList.toggle('full', v >= FRUIT.max); fruitEl.classList.toggle('some', v > 0);
      if (v > (prevFruit ?? v)) popFruit();
      prevFruit = v;
    });
    // In the air: coach the trick on the first few jumps, until the player has done a few.
    const air = me.air > 0;
    if (air && !wasAir && count(TRICK_KEY) < TRICKS_KNOWN && count(TRICKHINT_KEY) < TRICK_NOTES) { bump(TRICKHINT_KEY); hud.toast(touch ? 'Tap Trick in the air' : 'Press Down in the air', 2200); }
    wasAir = air;
    set('lap', `${me.lap}/${view.laps}`, (v) => { lapEl.textContent = `Lap ${v}`; });
    set('final', view.laps > 1 && me.lap === view.laps, (v) => lapEl.classList.toggle('final', v));
    const t = view.phase === 'countdown' ? 0 : Math.max(0, view.time);
    set('time', Math.floor(t * 10), () => { timeEl.textContent = fmtTime(t); });

    const rolling = me.rolling > 0;
    // The reel: while rolling, the icons tick past, quickly at first and slowing down, then the real item lands with a pop and a glow.
    let icon;
    if (rolling) {
      if (!wasRolling) { rollMax = Math.max(me.rolling, 0.2); reelAt = 0; reelIdx = Math.floor(Math.random() * ITEMS.length); }
      const now = performance.now();
      if (reduced()) icon = '\u2026';
      else {
        if (now >= reelAt) { reelIdx = (reelIdx + 1) % ITEMS.length; reelAt = now + reelDelay(1 - me.rolling / rollMax) * 1000; tickSlot(); }
        icon = ITEMS[reelIdx].icon;
      }
    } else icon = ITEMS.find((i) => i.id === me.item)?.icon ?? '';
    if (wasRolling && !rolling && me.item) animate(slot, 'land');
    wasRolling = rolling;
    set('icon', icon, (v) => { slotIc.textContent = v; });
    // me.holding: the Item button is down and the item is being kept (absent in older sims)
    const holding = !!me.item && !!me.holding;
    set('slotState', rolling ? 'roll' : me.item ? (holding ? 'has hold' : 'has') : '', (v) => { const keep = ['land', 'used', 'grab'].filter((c) => slot.classList.contains(c)); slot.className = `itemslot ${v} ${keep.join(' ')}`; });
    set('item', rolling ? '' : me.item ?? '', (v) => { if (v && hintCount() < 3) { hintSeen(); hud.toast('Hold to keep, let go to use', 4200); } });
    if (holding && !found) { found = true; try { localStorage.setItem(HINT_KEY, '99'); } catch { /* ignore */ } } // they have found it

    // Banners: countdown number, GO, final lap, finished.
    if (view.phase === 'countdown') {
      const c = Math.ceil(-view.time);
      if (c >= 1) set('count', c, (v) => flash(String(v), 'count show'));
    } else if (lastPhase === 'countdown') { flash('GO!', 'count go show'); animate(burst, 'show'); }
    if (me.finished) set('fin', ordinal(me.place), (v) => { banner.className = 'banner'; banner.replaceChildren(h('small', null, 'Finished!'), h('b', null, v)); void banner.offsetWidth; banner.className = 'banner finish'; });
    else if (view.phase === 'racing' && view.laps > 1 && me.lap === view.laps && prevLap === view.laps - 1) flash('Final lap!', 'finallap show');
    else if (view.phase === 'racing' && prevLap > 0 && me.lap > prevLap && me.lap < view.laps) { lapFlash.textContent = `Lap ${me.lap}`; animate(lapFlash, 'show'); }
    prevLap = me.lap; lastPhase = view.phase;

    // Corner slide: the meter fills while sliding and steps at each boost level (all fields may be missing: that means no slide).
    const sliding = (+me.slide || 0) !== 0 && !me.finished;
    const lv = sliding ? slideLevel(me.charge) : 0;
    set('slide', sliding ? 1 : 0, (v) => { slideEl.hidden = !v; if (v) { slideEl.dataset.dir = String(Math.sign(me.slide)); n1.style.left = `${slideNotch(undefined, 0) * 100}%`; n2.style.left = `${slideNotch(undefined, 1) * 100}%`; } });
    if (sliding) {
      set('slidefill', Math.round(slideFill(me.charge) * 50), (v) => { slideFillEl.style.width = `${v * 2}%`; });
      set('slidelv', lv, (v) => {
        slideEl.dataset.level = String(v);
        slideLbl.textContent = v === 2 ? 'Boost 2' : v === 1 ? 'Boost 1' : 'Lean in';
        if (v > 0) animate(slideBar, 'step');
      });
    } else { delete last.slidelv; delete last.slidefill; }

    // Slipstream meter: fills as the draft charges, in steps of 5% so it is not rewritten every frame.
    const d = Math.round(Math.max(0, Math.min(1, +me.draft || 0)) * 20);
    set('draft', d, (v) => { draftFill.style.width = `${v * 5}%`; draftEl.classList.toggle('on', v > 0); draftEl.classList.toggle('full', v >= 20); });

    // Start coaching: until three rocket starts are earned, say what to do while the numbers count down.
    set('coach', view.phase === 'countdown' && rockets < COACH_UNTIL ? (autoGas ? 'brake' : 'gas') : '', (v) => {
      const text = v === 'brake' ? 'Hold BRAKE, let go on GO!' : v === 'gas' ? 'Press GAS on GO!' : null;
      const onButton = onCoach?.(text, v) === true;
      coach.hidden = !text || onButton;
      if (text && !onButton) coach.textContent = v === 'brake' ? 'Hold DOWN, let go on GO!' : 'Press UP on GO!';
    });

    drawMap(view);
  }

  let autoGas = true, touch = true, rockets = count(ROCKET_KEY);

  // Race events for the player's own kart: a cheerful note the first few times a secret path is found.
  const SECRET_KEY = 'safarisprint.secrethint.v1';
  function onEvent(e, myId) {
    if (e?.id !== myId) return;
    if (e.type === 'pickup') { animate(slot, 'grab'); return; }
    if (e.type === 'use') { animate(slot, 'used'); onUse?.(); return; }
    if (e.type === 'slide') { // the first few slides: say what it is for, until a few mini boosts have been earned
      if (count(MINI_KEY) < MINIS_KNOWN && count(SLIDEHINT_KEY) < SLIDE_NOTES) { bump(SLIDEHINT_KEY); hud.toast('Lean into the corner to charge a boost', 2800); }
      return;
    }
    if (e.type === 'mini') {
      bump(MINI_KEY);
      miniPop.innerHTML = `${BOLT}<span>Mini boost!</span><small>${e.level === 2 ? 'Level 2' : 'Level 1'}</small>`;
      miniPop.dataset.level = e.level === 2 ? '2' : '1'; animate(miniPop, 'show');
      return;
    }
    if (e.type === 'rocket') { rockets++; bump(ROCKET_KEY); onCoach?.(null); coach.hidden = true; return hud.toast('Rocket start!', 1800); }
    if (e.type === 'fruit') { // a pickup (also sent at the maximum, so the counter still pops); the note shows once a race, in the first few races
      popFruit();
      if (!fruitNoted && count(FRUIT_KEY) < FRUIT_NOTES) { fruitNoted = true; bump(FRUIT_KEY); hud.toast('Fruit makes you faster', 2600); }
      return;
    }
    if (e.type === 'trick') { bump(TRICK_KEY); return hud.toast('Nice trick!', 1600); }
    if (e.type === 'draft') { if (count(DRAFT_KEY) < DRAFT_NOTES) { bump(DRAFT_KEY); hud.toast('Slipstream!', 1800); } return; }
    if (e.type !== 'secret') return;
    let n = 0; try { n = +localStorage.getItem(SECRET_KEY) || 0; } catch { /* ignore */ }
    if (n >= 3) return;
    try { localStorage.setItem(SECRET_KEY, String(n + 1)); } catch { /* ignore */ }
    hud.toast('Secret path!', 2200);
  }

  const hud = {
    update, onEvent,
    setAutoGas(v) { autoGas = !!v; },
    setTouch(v) { touch = !!v; }, // false: a keyboard is in use, so the trick note names the Down key
    // 'ok' | 'stalled' | 'reconnecting': a calm note while the host's device is out of reach
    setLink(state) { const t = LINK_TEXT[state]; link.hidden = !t; link.textContent = t ?? ''; },
    openSheet, closeSheet,
    get sheetOpen() { return !sheet.hidden; },
    show() { el.hidden = false; closeSheet(); for (const k of Object.keys(last)) delete last[k]; lastPhase = null; prevLap = 0; prevFruit = null; wasAir = false; fruitNoted = false; banner.className = 'banner'; prevPlace = null; wasRolling = false; slideEl.hidden = true; miniPop.className = 'minipop'; lapFlash.className = 'lapflash'; rockets = count(ROCKET_KEY); },
    hide() { clearTimeout(mvTimer); el.hidden = true; closeSheet(); onCoach?.(null); link.hidden = true; for (const t of [...toasts.children]) t.remove(); },
    toast(text, ms = 2600) {
      const t = h('div', 'toast', text); toasts.append(t);
      setTimeout(() => t.remove(), ms);
    },
  };
  return hud;
}
