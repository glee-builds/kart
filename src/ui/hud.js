// Race display. update(view) runs every frame, so every write is guarded by a cache of the last value.
import { RACERS, ITEMS, FRUIT } from '../config.js';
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
const LINK_TEXT = { stalled: 'Waiting for the host\u2019s device\u2026', reconnecting: 'Reconnecting\u2026' };

// onExit() runs when the exit button is tapped (main.js answers with openSheet(...));
// onLeave() and onLobby() run from the sheet's buttons.
// onCoach(text, 'brake' | 'gas') shows the start prompt beside that touch button (null clears it) and returns true when it did;
// otherwise the HUD shows the prompt itself.
export function createHud(root, { onExit, onLeave, onLobby, onCoach } = {}) {
  const el = h('div', 'hud');
  el.hidden = true;
  const placeNum = h('b', null, '1st'), placeOf = h('span', null, 'of 8'); // the count comes from view.karts.length
  const place = h('div', 'place'); place.append(placeNum, placeOf);
  const lapEl = h('span', null, 'Lap 1/3'), timeEl = h('span', null, '0:00.0');
  const pill = h('div', 'pill'); pill.append(lapEl, timeEl);
  const draftFill = h('b'), draftEl = h('div', 'draft'); draftEl.append(h('span', null, 'Slipstream'), h('i')); draftEl.lastChild.append(draftFill);
  // Fruit counter: the mango and "3/10". At the maximum it says FULL as well, so the state is never colour alone.
  const fruitN = h('b', null, `0/${FRUIT.max}`), fruitTag = h('em', null, 'FULL');
  const fruitEl = h('div', 'fruit'); fruitEl.setAttribute('aria-label', 'Fruit'); fruitEl.insertAdjacentHTML('afterbegin', MANGO); fruitEl.append(fruitN, fruitTag);
  const meters = h('div', 'meters'); meters.append(fruitEl, draftEl);
  const tl = h('div', 'tl'); tl.append(place, pill, meters);
  const slot = h('div', 'itemslot'); slot.setAttribute('aria-label', 'Item');
  const mini = h('div', 'mini'); const cv = h('canvas'); mini.append(cv);
  const tr = h('div', 'tr'); tr.append(slot, mini);
  const banner = h('div', 'banner');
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

  el.append(tl, tr, exit, banner, toasts, coach, link, sheet);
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
    path(); g.strokeStyle = '#173f22'; g.lineWidth = S * 0.085; g.stroke();
    path(); g.strokeStyle = '#f6dfa0'; g.lineWidth = S * 0.05; g.stroke();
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
      g.fillStyle = colorOf(k.racer); g.fill(); g.lineWidth = Math.max(1.5, r * 0.3); g.strokeStyle = '#fff'; g.stroke();
    };
    for (const k of view.karts) if (!k.isMe) dot(k, S * 0.03);
    const me = view.karts.find((k) => k.isMe);
    if (me) { dot(me, S * 0.058); g.beginPath(); g.arc(me.x * fit.k + fit.ox, fit.oz - me.z * fit.k, S * 0.088, 0, 6.2832); g.strokeStyle = '#3a2410'; g.lineWidth = 2.5; g.stroke(); }
  }

  let lastPhase = null, prevLap = 0, found = false, prevFruit = null, wasAir = false, fruitNoted = false;
  const popFruit = () => { fruitEl.classList.remove('pop'); void fruitEl.offsetWidth; fruitEl.classList.add('pop'); };
  function update(view) {
    if (el.hidden || !view?.me) return;
    const me = view.me, n = view.karts.length;
    set('place', me.place, (p) => { placeNum.textContent = ordinal(p); place.classList.remove('pop'); void place.offsetWidth; place.classList.add('pop'); });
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
    const t = view.phase === 'countdown' ? 0 : Math.max(0, view.time);
    set('time', Math.floor(t * 10), () => { timeEl.textContent = fmtTime(t); });

    const rolling = me.rolling > 0;
    const icon = rolling ? ITEMS[Math.floor(performance.now() / 90) % ITEMS.length].icon : ITEMS.find((i) => i.id === me.item)?.icon ?? '';
    set('icon', icon, (v) => { slot.textContent = v; });
    // me.holding: the Item button is down and the item is being kept (absent in older sims)
    const holding = !!me.item && !!me.holding;
    set('slotState', rolling ? 'roll' : me.item ? (holding ? 'has hold' : 'has') : '', (v) => { slot.className = `itemslot ${v}`; });
    set('item', rolling ? '' : me.item ?? '', (v) => { if (v && hintCount() < 3) { hintSeen(); hud.toast('Hold to keep, let go to use', 4200); } });
    if (holding && !found) { found = true; try { localStorage.setItem(HINT_KEY, '99'); } catch { /* ignore */ } } // they have found it

    // Banners: countdown number, GO, final lap, finished.
    if (view.phase === 'countdown') {
      const c = Math.ceil(-view.time);
      if (c >= 1) set('count', c, (v) => flash(String(v), 'count show'));
    } else if (lastPhase === 'countdown') flash('GO!', 'count show');
    if (me.finished) set('fin', ordinal(me.place), (v) => flash(`Finished! ${v}`, 'stay'));
    else if (view.phase === 'racing' && view.laps > 1 && me.lap === view.laps && prevLap === view.laps - 1) flash('Final lap!', 'show');
    prevLap = me.lap; lastPhase = view.phase;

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
    show() { el.hidden = false; closeSheet(); for (const k of Object.keys(last)) delete last[k]; lastPhase = null; prevLap = 0; prevFruit = null; wasAir = false; fruitNoted = false; banner.className = 'banner'; rockets = count(ROCKET_KEY); },
    hide() { el.hidden = true; closeSheet(); onCoach?.(null); link.hidden = true; for (const t of [...toasts.children]) t.remove(); },
    toast(text, ms = 2600) {
      const t = h('div', 'toast', text); toasts.append(t);
      setTimeout(() => t.remove(), ms);
    },
  };
  return hud;
}
