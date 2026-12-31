// Keyboard, touch buttons and tilt, merged into one input: { steer, gas, brake, use }.
import { createTilt } from './tilt.js';
import { BUTTON_STEER } from '../config.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const isTouch = () => matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

const ICON = {
  left: '<svg viewBox="0 0 24 24"><path d="M15 4 5 12l10 8z"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="m9 4 10 8-10 8z"/></svg>',
};

// How far the device is turned like a steering wheel, in degrees, clockwise
// positive. Read from gravity: project "up" onto the screen and measure its
// lean. This needs no knowledge of which way the screen is rotated; "straight"
// is simply the nearest level position (see calibrate). Returns null when the
// device lies too flat for the lean to mean anything.
function wheelAngle(e) {
  const b = (e.beta * Math.PI) / 180, g = (e.gamma * Math.PI) / 180;
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b); // world up in device axes
  if (Math.hypot(ux, uy) < 0.3) return null;
  return (Math.atan2(-ux, uy) * 180) / Math.PI;
}
// How hard an on-screen arrow steers after being held for `seconds`: gentle at first, full after BUTTON_STEER.ramp.
export const buttonSteer = (seconds) => BUTTON_STEER.start + (1 - BUTTON_STEER.start) * clamp(seconds / BUTTON_STEER.ramp, 0, 1);
const level = (a) => Math.round(a / 90) * 90; // nearest way of holding the device level

export function createControls(root) {
  const el = document.createElement('div');
  el.className = 'controls';
  el.hidden = true;
  const keys = new Set();
  const held = { brake: 0, gas: 0, use: 0, left: 0, right: 0 };
  const since = {}; // when each button went down, in milliseconds
  let scheme = isTouch() && typeof DeviceOrientationEvent !== 'undefined' ? 'tilt' : 'buttons';
  let autoGas = true, tiltOn = false, tilt = 0, zero = null, raw = null;

  // Buttons. Pointer capture keeps a press alive when the finger slides; each pointer is independent, so multi-touch works.
  const mk = (cls, name, html) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `cbtn ${cls}`; b.innerHTML = html; b.setAttribute('aria-label', name);
    const down = new Set();
    const sync = () => { if (down.size && !held[name]) since[name] = performance.now(); held[name] = down.size ? 1 : 0; b.classList.toggle('down', down.size > 0); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); down.add(e.pointerId); sync(); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, (e) => { down.delete(e.pointerId); sync(); });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    el.append(b);
    return b;
  };
  const itemBtn = mk('cb-item', 'use', '<span class="ic">Item</span><span class="cap"></span>');
  const itemIc = itemBtn.querySelector('.ic'), itemCap = itemBtn.querySelector('.cap');
  // The Brake button is also the trick button: in the air it reads "Trick!" (the sim treats a fresh Brake press up there as the trick),
  // so the input it sends never changes. The label sits in its own span so the start prompt (which hangs on this button) is not wiped.
  const brakeBtn = mk('cb-brake', 'brake', `<span class="lbl">Brake</span><svg class="trk" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 2.6 6.4L21 9.2l-5 4.4 1.6 6.6L12 16.6 6.4 20.2 8 13.6 3 9.2l6.4-.8z"/></svg>`);
  const brakeLbl = brakeBtn.querySelector('.lbl');
  const gasBtn = mk('cb-gas', 'gas', 'Gas');
  const coachEl = document.createElement('span'); coachEl.className = 'coach';
  mk('cb-left', 'left', ICON.left);
  mk('cb-right', 'right', ICON.right);
  root.append(el);

  const paint = () => { el.dataset.scheme = scheme; el.dataset.gas = autoGas ? '0' : '1'; };
  paint();

  const KEYMAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'g', KeyW: 'g', ArrowDown: 'b', KeyS: 'b', Space: 'u', Enter: 'u' };
  addEventListener('keydown', (e) => { const k = KEYMAP[e.code]; if (k && !(e.target instanceof HTMLInputElement)) { keys.add(k); if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); } });
  addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys.delete(k); });
  addEventListener('blur', () => keys.clear());

  const wheel = createTilt();
  let lastT = 0;
  function onOrient(e) {
    if (e.beta == null || e.gamma == null) return;
    tiltOn = true;
    const now = performance.now() / 1000, dt = lastT ? now - lastT : 0;
    lastT = now;
    const a = wheelAngle(e);
    if (a != null) {
      raw = a;
      if (zero == null) zero = level(a);
    }
    const d = a == null ? null : ((a - zero + 540) % 360) - 180; // wrap across +-180
    tilt = wheel.update(d, innerHeight > innerWidth, dt);
  }

  // Turning the device mid-race changes which way is "level": zero the wheel again once it settles.
  let portrait = innerHeight > innerWidth, settle = 0;
  const recal = () => { clearTimeout(settle); settle = setTimeout(() => { if (!el.hidden) api.calibrate(); }, 400); };
  addEventListener('orientationchange', recal);
  addEventListener('resize', () => { const p = innerHeight > innerWidth; if (p !== portrait) { portrait = p; recal(); } });

  let listening = false;
  const api = {
    read() {
      // An arrow on the screen steers gently at first and harder the longer it is held; a key steers fully at once.
      const now = performance.now(), arrow = (name) => (held[name] ? buttonSteer((now - since[name]) / 1000) : 0);
      let steer = (keys.has('r') ? 1 : arrow('right')) - (keys.has('l') ? 1 : arrow('left'));
      if (scheme === 'tilt' && tiltOn && !steer) steer = tilt;
      const brake = keys.has('b') || held.brake ? 1 : 0;
      const gas = !brake && (autoGas || keys.has('g') || held.gas) ? 1 : 0;
      return { steer: clamp(steer, -1, 1), gas, brake, use: keys.has('u') || held.use ? 1 : 0 };
    },
    setScheme(s) { scheme = s === 'tilt' ? 'tilt' : 'buttons'; paint(); },
    // Call inside a tap: iOS only shows the motion permission prompt from a user gesture.
    async enableTilt() {
      if (typeof DeviceOrientationEvent === 'undefined') { this.setScheme('buttons'); return false; }
      const ask = DeviceOrientationEvent.requestPermission?.();
      try { if (ask && (await ask) !== 'granted') throw new Error('denied'); } catch { this.setScheme('buttons'); return false; }
      if (!listening) { addEventListener('deviceorientation', onOrient); listening = true; }
      tiltOn = false; zero = null;
      await new Promise((r) => { const t0 = performance.now(); const id = setInterval(() => { if (tiltOn || performance.now() - t0 > 1000) { clearInterval(id); r(); } }, 50); });
      if (!tiltOn) { this.setScheme('buttons'); return false; }
      this.setScheme('tilt');
      return true;
    },
    // Show the carried item on the Item button; `holding` while the button keeps it.
    setItem(icon, holding) {
      itemIc.textContent = icon || 'Item';
      itemCap.textContent = icon ? (holding ? 'Holding' : 'Hold') : '';
      itemBtn.classList.toggle('has', !!icon); itemBtn.classList.toggle('holding', !!icon && !!holding);
    },
    // A quick flash on the Item button when the item is used.
    flashItem() { itemBtn.classList.remove('flash'); void itemBtn.offsetWidth; itemBtn.classList.add('flash'); },
    // A short prompt above the Brake button (or the Gas button when gas is not automatic); null clears it.
    // Returns true when it is showing, false when there are no touch buttons to hang it on.
    setCoach(text, which = 'brake') {
      coachEl.remove();
      if (!text || el.hidden) return false;
      coachEl.textContent = text;
      (which === 'gas' ? gasBtn : brakeBtn).append(coachEl);
      return true;
    },
    // True while the kart is in the air and has not done its trick yet: the Brake button becomes "Trick!". Same place, same size.
    setTrick(on) {
      on = !!on;
      if (brakeBtn.classList.contains('trick') === on) return;
      brakeBtn.classList.toggle('trick', on);
      brakeLbl.textContent = on ? 'Trick!' : 'Brake';
      brakeBtn.setAttribute('aria-label', on ? 'Trick' : 'Brake');
    },
    // Touch buttons are on screen (otherwise the keyboard is in use and the trick key is Down)
    get touch() { return isTouch(); },
    calibrate() { if (raw != null) { zero = level(raw); tilt = 0; wheel.reset(); } },
    setAutoGas(v) { autoGas = !!v; paint(); },
    show() { el.hidden = !isTouch(); },
    hide() { el.hidden = true; keys.clear(); this.setTrick(false); },
  };
  return api;
}
