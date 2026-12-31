// Title, lobby and results screens. Plain DOM over the 3D canvas.
// Callbacks get the profile plus `scheme` ('tilt' | 'buttons'): main.js applies it to the controls.
import { RACERS, KARTS, DEFAULT_PROFILE, MAX_PLAYERS, FIELD, SPEEDS, DEFAULT_SPEED, speedById, MAX_LAPS, kartUnlocked } from '../config.js';
import { TRACKS } from '../tracks/index.js';
import { CODE_ALPHABET } from '../net/protocol.js';
import { records, standings, trophyFor } from './records.js';
import { playtime, EXTRA } from './playtime.js';

const KEY = 'safarisprint.profile.v1';
const NAME_MAX = 10;

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) { if (v) e.addEventListener(k.slice(2), v); }
    else if (k === 'style') e.style.cssText = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c);
  return e;
};
const racerOf = (id) => RACERS.find((r) => r.id === id) ?? RACERS[0];
// Trophies earned on this device; records may not count them yet.
const trophyCount = () => records.trophies?.() ?? 0;
const kartOf = (id) => KARTS.find((k) => k.id === id) ?? KARTS[0];
const isTouch = () => matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
const canTilt = () => isTouch() && typeof DeviceOrientationEvent !== 'undefined';

export const fmtTime = (t) => {
  if (!(t >= 0)) return '--:--.-';
  const tenths = Math.floor(t * 10);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
};
export const ordinal = (n) => ['1st', '2nd', '3rd'][n - 1] ?? `${n}th`; // 4th to 8th (and beyond) all end in th

// Small inline drawings. Kart icons are tinted with the racer colour; animal faces sit on a team-colour disc.
const INK = '#3a2410', WHEEL = '#3a2410', RIM = '#fff4d6';
const KART_ART = {
  leaf: (c) => `<path d="M4 14 C6 5 18 2 36 7 C34 14 22 17 4 14 Z" fill="#4cb85c" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 12 C15 9 25 8 33 8" fill="none" stroke="#2c8a3c" stroke-width="1.4" stroke-linecap="round"/><rect x="15" y="3" width="10" height="5" rx="2.5" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`,
  log: (c) => `<rect x="4" y="6" width="32" height="10" rx="5" fill="#a8672d" stroke="${INK}" stroke-width="1.6"/><ellipse cx="34" cy="11" rx="2.6" ry="4.4" fill="#e3b06a" stroke="${INK}" stroke-width="1.2"/><path d="M9 9 H26 M9 13 H22" stroke="#7b4519" stroke-width="1.3" stroke-linecap="round"/><rect x="14" y="3" width="9" height="4" rx="2" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`,
  sled: (c) => `<path d="M4 7 H35 C37 7 37 14 34 14 H6 C3 14 3 7 4 7 Z" fill="#bfe6fa" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M3 18 H33 C38 18 38 12 35 12" fill="none" stroke="#5b6b7a" stroke-width="2" stroke-linecap="round"/><rect x="13" y="3" width="10" height="5" rx="2.5" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`,
  banana: (c) => `<path d="M2 5 C6 17 31 19 38 4 C35 10 28 11 20 11 C12 11 7 10 2 5 Z" fill="#ffd93b" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M6 8 C12 13 26 13 34 7" fill="none" stroke="#e0a800" stroke-width="1.3" stroke-linecap="round"/><circle cx="2.8" cy="5" r="1.6" fill="#7b4519" stroke="${INK}" stroke-width="1"/><circle cx="37.2" cy="4" r="1.6" fill="#7b4519" stroke="${INK}" stroke-width="1"/><rect x="15" y="3" width="10" height="5" rx="2.5" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`,
  coconut: (c) => `<path d="M4 12 C4 4 36 4 36 12 C36 17 4 17 4 12 Z" fill="#9a6532" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 8 C15 5 25 5 32 8" fill="none" stroke="#c99458" stroke-width="1.3" stroke-linecap="round"/><circle cx="16" cy="12" r="1.2" fill="${INK}"/><circle cx="20" cy="13" r="1.2" fill="${INK}"/><circle cx="24" cy="12" r="1.2" fill="${INK}"/><rect x="15" y="2" width="10" height="5" rx="2.5" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`,
  jeep: (c) => `<path d="M3 9 H9 L12 5 H26 L29 9 H37 V16 H3 Z" fill="#d7b25a" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M13 6.5 H25 L27 9 H11 Z" fill="#bfe6fa" stroke="${INK}" stroke-width="1"/><path d="M8 4 V9 M32 4 V9" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/><rect x="15" y="1.5" width="10" height="4.5" rx="2.2" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`,
  shell: (c) => `<path d="M3 14 C3 3 37 3 37 14 Z" fill="#6aa86a" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 13 L14 7 H26 L28 13 M20 7 V13 M9 10 L14 7 M31 10 L26 7" fill="none" stroke="#3f7a47" stroke-width="1.2" stroke-linejoin="round"/><rect x="15" y="1.5" width="10" height="4.5" rx="2.2" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`,
  pod: (c) => `<path d="M2 9 C10 3 30 3 38 9 C30 17 10 17 2 9 Z" fill="#b98d4e" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 9 C16 6 24 6 32 9" fill="none" stroke="#7b5524" stroke-width="1.3" stroke-linecap="round"/><ellipse cx="20" cy="7.5" rx="6" ry="2.6" fill="#f0d9a8" stroke="${INK}" stroke-width="1.2"/><rect x="15" y="2" width="10" height="4.5" rx="2.2" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`,
  drum: (c) => `<rect x="5" y="5" width="30" height="11" rx="4" fill="#d9663a" stroke="${INK}" stroke-width="1.6"/><path d="M8 5 L12 16 L16 5 L20 16 L24 5 L28 16 L32 5" fill="none" stroke="#fff4d6" stroke-width="1.2" stroke-linejoin="round"/><rect x="15" y="1.5" width="10" height="4.5" rx="2.2" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`,
};
const kartSvg = (shape, color) => {
  const wheels = shape === 'sled' ? '' : `<circle cx="11" cy="17.5" r="3.6" fill="${WHEEL}" stroke="${RIM}" stroke-width="1.2"/><circle cx="29" cy="17.5" r="3.6" fill="${WHEEL}" stroke="${RIM}" stroke-width="1.2"/>`;
  return `<svg class="ico" viewBox="0 0 40 22" aria-hidden="true">${(KART_ART[shape] ?? KART_ART.leaf)(color)}${wheels}</svg>`;
};
const eyes = (x1, x2, y, r = 1.7) => `<circle cx="${x1}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x2}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x1 + 0.6}" cy="${y - 0.6}" r="0.55" fill="#fff"/><circle cx="${x2 + 0.6}" cy="${y - 0.6}" r="0.55" fill="#fff"/>`;
const FACES = {
  cheetah: `<circle cx="9" cy="10" r="4.2" fill="#f2b137" stroke="${INK}" stroke-width="1.3"/><circle cx="31" cy="10" r="4.2" fill="#f2b137" stroke="${INK}" stroke-width="1.3"/><ellipse cx="20" cy="22" rx="12.5" ry="11.5" fill="#f7c24a" stroke="${INK}" stroke-width="1.5"/><ellipse cx="20" cy="26" rx="6.5" ry="5" fill="#fff0c2"/>${eyes(14.5, 25.5, 20)}<path d="M14.5 22 Q13 27 15.5 29 M25.5 22 Q27 27 24.5 29" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round"/><path d="M17.5 24.5 h5 l-2.5 3 z" fill="${INK}"/><circle cx="12" cy="14.5" r="1" fill="#a8671b"/><circle cx="28" cy="14.5" r="1" fill="#a8671b"/><circle cx="20" cy="13" r="1" fill="#a8671b"/>`,
  elephant: `<ellipse cx="8" cy="19" rx="6.5" ry="8.5" fill="#8fb7d6" stroke="${INK}" stroke-width="1.4"/><ellipse cx="32" cy="19" rx="6.5" ry="8.5" fill="#8fb7d6" stroke="${INK}" stroke-width="1.4"/><ellipse cx="20" cy="18" rx="11" ry="11.5" fill="#a9cbe6" stroke="${INK}" stroke-width="1.5"/>${eyes(15.5, 24.5, 16)}<path d="M16.5 22 C16.5 31 18 35 21.5 35 C23.5 35 23.5 32.5 22 32 C21 31.5 22.5 27 23.5 22 Z" fill="#a9cbe6" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>`,
  penguin: `<ellipse cx="20" cy="21" rx="13" ry="14" fill="#34405a" stroke="${INK}" stroke-width="1.5"/><path d="M20 12 C10 12 9 24 14 29 C17 32 23 32 26 29 C31 24 30 12 20 12 Z" fill="#fff9ec"/>${eyes(15.5, 24.5, 19)}<path d="M16.5 22.5 h7 l-3.5 5 z" fill="#ff9a1f" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/><circle cx="12.5" cy="23" r="1.6" fill="#ff9aa8" opacity=".7"/><circle cx="27.5" cy="23" r="1.6" fill="#ff9aa8" opacity=".7"/>`,
  raccoon: `<path d="M6 13 L8 3 L16 9 Z M34 13 L32 3 L24 9 Z" fill="#9aa0a8" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/><ellipse cx="20" cy="22" rx="14" ry="11.5" fill="#b3b8bf" stroke="${INK}" stroke-width="1.5"/><path d="M6.5 19 Q20 12 33.5 19 Q31 26 25 24.5 Q20 22 15 24.5 Q9 26 6.5 19 Z" fill="#3b3d48"/><ellipse cx="20" cy="27" rx="6.5" ry="5" fill="#fbfaf5"/><circle cx="14.5" cy="20.5" r="1.9" fill="#fff"/><circle cx="25.5" cy="20.5" r="1.9" fill="#fff"/><circle cx="14.8" cy="20.7" r="1" fill="${INK}"/><circle cx="25.2" cy="20.7" r="1" fill="${INK}"/><ellipse cx="20" cy="25.4" rx="2.2" ry="1.6" fill="${INK}"/>`,
  giraffe: `<path d="M13 11 V4 M27 11 V4" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/><circle cx="13" cy="3.6" r="2" fill="#a8671b" stroke="${INK}" stroke-width="1.2"/><circle cx="27" cy="3.6" r="2" fill="#a8671b" stroke="${INK}" stroke-width="1.2"/><ellipse cx="6.5" cy="15" rx="5" ry="2.8" transform="rotate(-20 6.5 15)" fill="#f2c14e" stroke="${INK}" stroke-width="1.3"/><ellipse cx="33.5" cy="15" rx="5" ry="2.8" transform="rotate(20 33.5 15)" fill="#f2c14e" stroke="${INK}" stroke-width="1.3"/><path d="M10 14 C10 8 30 8 30 14 L29 28 C28 35 12 35 11 28 Z" fill="#f7cf6a" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/><ellipse cx="20" cy="29" rx="7.5" ry="5.2" fill="#fff0c2"/>${eyes(15, 25, 19, 1.6)}<circle cx="17.3" cy="29" r="1" fill="${INK}"/><circle cx="22.7" cy="29" r="1" fill="${INK}"/><circle cx="13" cy="25" r="1.7" fill="#b8741f"/><circle cx="27.5" cy="24" r="1.5" fill="#b8741f"/><circle cx="20" cy="12.5" r="1.4" fill="#b8741f"/>`,
  zebra: `<path d="M9 14 L8 3 L17 9 Z M31 14 L32 3 L23 9 Z" fill="#fbfaf5" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/><path d="M9.6 10 L9 5.5 L12.5 8 Z M30.4 10 L31 5.5 L27.5 8 Z" fill="${INK}"/><path d="M10 12 C10 7 30 7 30 12 L30 25 C30 33 10 33 10 25 Z" fill="#fbfaf5" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/><path d="M20 8 V15 M15.5 8.6 L16.5 13 M24.5 8.6 L23.5 13 M10.5 17 L14 18 M29.5 17 L26 18 M10.8 22 L14 22.5 M29.2 22 L26 22.5" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><ellipse cx="20" cy="28" rx="7" ry="5" fill="#d9c9a8" stroke="${INK}" stroke-width="1.2"/>${eyes(15.5, 24.5, 19.5, 1.6)}<ellipse cx="17.2" cy="28" rx="1" ry="1.4" fill="${INK}"/><ellipse cx="22.8" cy="28" rx="1" ry="1.4" fill="${INK}"/>`,
  lion: `<circle cx="20" cy="21" r="17" fill="#c9782b" stroke="${INK}" stroke-width="1.5"/><path d="M6 14 L10 9 L12 14 M34 14 L30 9 L28 14 M5 25 L9 25 M31 25 L35 25" fill="none" stroke="#8a4a14" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="11" cy="9" r="3.4" fill="#f2b45a" stroke="${INK}" stroke-width="1.3"/><circle cx="29" cy="9" r="3.4" fill="#f2b45a" stroke="${INK}" stroke-width="1.3"/><ellipse cx="20" cy="22" rx="11" ry="10.5" fill="#f7c76a" stroke="${INK}" stroke-width="1.4"/><ellipse cx="20" cy="27" rx="6" ry="4.6" fill="#fff0c2"/>${eyes(15, 25, 19.5)}<path d="M17.3 24 h5.4 l-2.7 3 z" fill="#b04a3a" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/><path d="M20 27 V29 M16.5 29.5 Q20 31.5 23.5 29.5" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round"/>`,
  hippo: `<ellipse cx="9.5" cy="9" rx="3.6" ry="4" fill="#9a8fb8" stroke="${INK}" stroke-width="1.3"/><ellipse cx="30.5" cy="9" rx="3.6" ry="4" fill="#9a8fb8" stroke="${INK}" stroke-width="1.3"/><ellipse cx="20" cy="20" rx="15" ry="12.5" fill="#a89ec6" stroke="${INK}" stroke-width="1.5"/><circle cx="14" cy="11.5" r="2.4" fill="#a89ec6" stroke="${INK}" stroke-width="1.2"/><circle cx="26" cy="11.5" r="2.4" fill="#a89ec6" stroke="${INK}" stroke-width="1.2"/>${eyes(14, 26, 11.8, 1.4)}<ellipse cx="20" cy="27" rx="12" ry="8" fill="#c9bfe0" stroke="${INK}" stroke-width="1.4"/><ellipse cx="15.5" cy="24.5" rx="1.7" ry="1.3" fill="${INK}"/><ellipse cx="24.5" cy="24.5" rx="1.7" ry="1.3" fill="${INK}"/><path d="M13.5 30 Q20 34 26.5 30" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linecap="round"/><circle cx="9.5" cy="22" r="1.7" fill="#ff9aa8" opacity=".7"/><circle cx="30.5" cy="22" r="1.7" fill="#ff9aa8" opacity=".7"/>`,
};
const faceSvg = (id, color) => `<svg class="face" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="${color}" stroke="${INK}" stroke-width="1.6"/><g transform="translate(20 20) scale(.8) translate(-20 -20)">${FACES[id] ?? ''}</g></svg>`;
// A small cup: gold, silver or bronze, with the place number inside so it never relies on colour alone.
const TROPHY_FILL = { gold: '#ffc61a', silver: '#c9d3da', bronze: '#d98b45' };
const trophySvg = (kind, place, cls = 'trophy') => `<svg class="${cls}" viewBox="0 0 24 24" role="img" aria-label="${kind} trophy"><path d="M3.8 5H7v2.2C7 9.6 5.4 10.6 4 10.4 2.8 9 3 6.8 3.8 5ZM20.2 5H17v2.2c0 2.4 1.6 3.4 3 3.2 1.2-1.4 1-3.6.2-5.4Z" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/><path d="M6.5 2.5h11v6.2a5.5 5.5 0 0 1-11 0Z" fill="${TROPHY_FILL[kind]}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 14.2v3.6M8 21.5h8l-.8-3.7H8.8Z" fill="${TROPHY_FILL[kind]}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>${place | 0 ? `<text x="12" y="9.6" text-anchor="middle" font-size="7.5" font-weight="900" fill="${INK}" font-family="sans-serif">${place | 0}</text>` : '<path d="m12 3.6 1.1 2.3 2.5.3-1.8 1.7.5 2.5L12 9.2l-2.3 1.2.5-2.5-1.8-1.7 2.5-.3Z" fill="#fff4d6" stroke="#3a2410" stroke-width=".8" stroke-linejoin="round"/>'}</svg>`;
const LOCK = (open) => `<svg class="lockico" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5" fill="currentColor"/><path d="${open ? 'M8 11V7.5a4 4 0 0 1 7.6-1.7' : 'M8 11V7.5a4 4 0 0 1 8 0V11'}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;
const popOn = (el) => { if (!el) return; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); };
const CROWN = '<svg class="crown" viewBox="0 0 24 16" aria-hidden="true"><path d="M2 14 1 4l6 5 5-7 5 7 6-5-1 10Z" fill="#ffc61a" stroke="#3a2410" stroke-width="1.8" stroke-linejoin="round"/></svg>';
// A burst of paper pieces for a top-three finish; it falls once and is hidden by reduced motion.
const CONFETTI_COLORS = ['#ff4a3d', '#ffc61a', '#34c24a', '#2aa8ff', '#ff4f8b', '#ff8a1f'];
const confetti = () => h('div', { class: 'confetti', 'aria-hidden': 'true' }, Array.from({ length: 18 }, (_, i) => h('i', { style: `--x:${(i * 37) % 100};--d:${(i * 83) % 700};--k:${CONFETTI_COLORS[i % CONFETTI_COLORS.length]}` })));
const svgNode = (html) => { const e = h('span', { style: 'display:contents' }); e.innerHTML = html; return e; };

// A face for a results row; the leader's has a small crown on it (a shape as well as a colour).
const faceWrap = (r, crown) => h('span', { class: 'fw' }, crown ? svgNode(CROWN) : null, svgNode(faceSvg(r.id, r.color)));

const load = () => {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* private mode or bad data */ }
  const p = { ...DEFAULT_PROFILE, ...saved, name: String(saved.name ?? '').slice(0, NAME_MAX) };
  if (!RACERS.some((r) => r.id === p.racer)) p.racer = DEFAULT_PROFILE.racer;
  // A kart this device has not unlocked (storage cleared, say) falls back to the first one.
  const mine = KARTS.find((k) => k.id === p.kart);
  if (!mine || !kartUnlocked(mine, trophyCount())) p.kart = DEFAULT_PROFILE.kart;
  p.scheme = p.scheme === 'tilt' || p.scheme === 'buttons' ? p.scheme : canTilt() ? 'tilt' : 'buttons';
  return p;
};

// A kart's trade-off in words, read from its numbers in config.KARTS.
const TRAITS = { speed: 'top speed', accel: 'pickup', turn: 'turning', boost: 'rockets', offroad: 'speed on grass' };
function kartTraits(k) {
  const up = [], down = [];
  for (const [key, word] of Object.entries(TRAITS)) {
    const v = k[key] ?? 1;
    if (v >= 1.005) up.push(word); else if (v <= 0.995) down.push(word);
  }
  if (!up.length && !down.length) return 'Even all round';
  return [up.length && `More ${up.join(' and ')}`, down.length && `${up.length ? 'less' : 'Less'} ${down.join(' and ')}`].filter(Boolean).join(', ');
}

// A grid of racer chips and a grid of kart chips; shared by title and lobby.
function pickers(state, onChange) {
  const racerRow = h('div', { class: 'chips racers', role: 'group', 'aria-label': 'Racer' });
  const kartRow = h('div', { class: 'chips karts', role: 'group', 'aria-label': 'Kart' });
  // One line under each grid says what the current pick is good at.
  const racerNote = h('p', { class: 'note' }), kartNote = h('p', { class: 'note' });
  const refresh = (popKart) => {
    for (const b of racerRow.querySelectorAll('.chip')) b.setAttribute('aria-pressed', String(b.dataset.id === state.racer));
    const r = racerOf(state.racer), c = r.color;
    racerNote.replaceChildren(h('b', {}, r.name), ` ${r.strength}`);
    const kart = KARTS.find((k) => k.id === state.kart) || KARTS[0];
    kartNote.replaceChildren(h('b', {}, kart.name), ` ${kartTraits(kart)}`);
    const have = trophyCount();
    kartRow.replaceChildren(kartNote, ...KARTS.map((k) => {
      // A locked kart is greyed with a lock and its price in trophies; a tap only says so in the note.
      if (!kartUnlocked(k, have)) {
        const need = `${k.unlock} ${k.unlock === 1 ? 'trophy' : 'trophies'}`;
        const b = h('button', { class: 'chip locked', type: 'button', 'aria-disabled': 'true', 'aria-label': `${k.name}, locked, needs ${need}`, style: `--c:${c}`,
          onclick: () => kartNote.replaceChildren(h('b', {}, k.name), ` needs ${need}`) });
        b.append(svgNode(kartSvg(k.shape, c)), svgNode(LOCK(false)), h('span', { class: 'nm need' }, svgNode(trophySvg('gold', 0, 'mini')), String(k.unlock))); // a trophy and a number: fits any chip
        return b;
      }
      const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(k.id === state.kart), style: `--c:${c}`, onclick: () => { state.kart = k.id; onChange('kart'); refresh(true); } });
      if (popKart && k.id === state.kart) b.classList.add('pop');
      b.append(svgNode(kartSvg(k.shape, c)), h('span', { class: 'nm' }, k.name));
      return b;
    }));
  };
  racerRow.replaceChildren(racerNote, ...RACERS.map((r) => {
    const b = h('button', {
      class: 'chip', type: 'button', 'data-id': r.id, style: `--c:${r.color}`, 'aria-label': `${r.name}, ${r.animal}`,
      onclick: (e) => { state.racer = r.id; onChange('racer'); refresh(); popOn(e.currentTarget); },
    }, svgNode(faceSvg(r.id, r.color)), h('span', { class: 'who' }, h('b', {}, r.name), h('small', {}, r.animal)));
    return b;
  }));
  refresh();
  return { racerRow, kartRow, refresh };
}

// A small top-down drawing of a circuit: the control points joined by a smooth closed curve, road colour on ground colour.
function trackSvg(def) {
  const pts = def.points, n = pts.length, th = def.theme ?? {};
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const span = Math.max(x1 - x0, z1 - z0, 1), pad = span * 0.14, f = (v) => v.toFixed(1);
  const P = (i) => pts[((i % n) + n) % n];
  // Catmull-Rom to Bezier; z is flipped so north is up like the minimap
  let d = `M${f(P(0)[0])} ${f(-P(0)[1])}`;
  for (let i = 0; i < n; i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), e = P(i + 2);
    d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(-(b[1] + (c[1] - a[1]) / 6))} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(-(c[1] - (e[1] - b[1]) / 6))} ${f(c[0])} ${f(-c[1])}`;
  }
  const w = x1 - x0 + 2 * pad, hh = z1 - z0 + 2 * pad;
  return `<svg class="tmap" viewBox="${f(x0 - pad)} ${f(-z1 - pad)} ${f(w)} ${f(hh)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><rect x="${f(x0 - pad)}" y="${f(-z1 - pad)}" width="${f(w)}" height="${f(hh)}" rx="${f(span * 0.08)}" fill="${th.ground ?? '#d9b86a'}"/><path d="${d}Z" fill="none" stroke="${th.line ?? '#fff6dc'}" stroke-width="${f(span * 0.1)}" stroke-linejoin="round"/><path d="${d}Z" fill="none" stroke="${th.road ?? '#a08766'}" stroke-width="${f(span * 0.075)}" stroke-linejoin="round"/></svg>`;
}

// A row of track cards. The host and a solo player tap one; guests see the same row and it follows the host.
// In a cup the cards are numbered in racing order and nobody picks. Each card shows this player's best.
function trackPicker(session, speed, onPick) {
  const cup = session.lobby.cup;
  const cur = cup ? cup.order?.[cup.round ?? 0] : session.lobby.trackId; // cup.round counts from 0
  const pick = session.isHost && !cup;
  return h('div', { class: 'tracks', role: 'group', 'aria-label': cup ? 'Cup tracks in order' : 'Track' }, TRACKS.map((t) => {
    const rec = records.get(t.id, speed), n = cup?.order?.indexOf(t.id) ?? -1, kind = rec && trophyFor(rec.place);
    const card = h(pick ? 'button' : 'div', {
      class: 'tcard', 'data-id': t.id, type: pick ? 'button' : false, 'aria-pressed': String(t.id === cur),
      onclick: pick ? (e) => { popOn(e.currentTarget); onPick(t.id); } : false,
    }, svgNode(trackSvg(t)), h('span', { class: 'nm' }, t.name),
    n >= 0 ? h('i', { class: 'ord' }, String(n + 1)) : null,
    // A trophy can stand alone: a track whose road changed keeps its trophy but not its old best time.
    rec?.time != null || kind ? h('span', { class: 'rec' }, kind ? svgNode(trophySvg(kind, rec.place)) : null, rec.time != null ? fmtTime(rec.time) : null) : null);
    return card;
  }));
}

// The speed class: three big choices, each with its name and a short note. The host (a solo player too)
// taps one; guests see the same row following the host's choice. The current one has a tick and a heavy
// outline as well as its colour. Each choice has a little speedometer with one, two or three marks.
const speedIcon = (i) => `<svg class="spd" viewBox="0 0 24 14" aria-hidden="true">${[0, 1, 2].map((k) => `<path d="M${3 + k * 6} 12 l3-5 -3-5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="${k <= i ? 1 : 0.22}"/>`).join('')}</svg>`;
function speedPicker(session, speed, onPick) {
  const pick = session.isHost && !session.lobby.cup?.done ? true : false;
  return h('div', { class: 'speeds', role: 'group', 'aria-label': 'Speed' }, SPEEDS.map((x, i) => h(pick ? 'button' : 'div', {
    class: 'scard', 'data-id': x.id, type: pick ? 'button' : false, 'aria-pressed': String(x.id === speed), onclick: pick ? (e) => { popOn(e.currentTarget); onPick(x.id); } : false,
  }, svgNode(speedIcon(i)), h('b', {}, x.name), h('small', {}, x.note))));
}


function toggle(label, value, onChange) {
  const st = h('span', { class: 'st' });
  const b = h('button', { class: 'toggle', type: 'button', role: 'switch', onclick: () => set(b.getAttribute('aria-checked') !== 'true') }, h('span', {}, label), st, h('i', { class: 'sw' }));
  const set = (v) => { b.setAttribute('aria-checked', String(v)); st.textContent = v ? 'ON' : 'OFF'; onChange(v); };
  b.setAttribute('aria-checked', String(value)); st.textContent = value ? 'ON' : 'OFF';
  return b;
}

// The lock toggle: the words and the icon change with the state, so colour is never the only sign.
const lockToggle = (locked, onChange) => {
  const b = toggle('', locked, onChange);
  b.classList.add('lock');
  b.firstChild.append(svgNode(LOCK(!locked)), locked ? 'Room locked' : 'Room open');
  return b;
};

export function createMenus(root, { onSolo, onHost, onJoin }) {
  const state = load();
  let screen = null;
  let preview = null;
  let token = 0; // bumped on every screen change so stale async work and listeners do nothing

  let lastRoster = []; // who raced last: [{ id, name, racer, isMe }], so cup standings can name everyone
  let finalSeen = false; // the cup's final standings were closed
  const saved = new WeakSet(); // sessions that have had the remembered track applied
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } };
  const profile = () => ({
    name: state.name.trim().slice(0, NAME_MAX) || racerOf(state.racer).name,
    racer: state.racer, kart: state.kart, assist: !!state.assist, guide: state.guide, autoGas: !!state.autoGas, scheme: state.scheme,
  });
  const mount = (el) => { token++; killPreview(); screen?.remove(); screen = el; root.append(el); };
  const killPreview = () => { try { preview?.dispose(); } catch { /* ignore */ } preview = null; };

  // A button that only works when held for two seconds: the way into the parents page.
  const GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Zm0-5.7 1.3 2.6 2.8-.8.6 2.9 2.9.6-.8 2.8L21.5 12l-2.7 1.4.8 2.8-2.9.6-.6 2.9-2.8-.8L12 21.5l-1.3-2.6-2.8.8-.6-2.9-2.9-.6.8-2.8L2.5 12l2.7-1.4-.8-2.8 2.9-.6.6-2.9 2.8.8Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
  function holdButton(label, onHeld) {
    const b = h('button', { class: 'btn quiet holdbtn', type: 'button', 'aria-label': `${label}. Hold for two seconds.` }, h('i', { class: 'fill' }), svgNode(GEAR), h('span', {}, label));
    let timer = null;
    const stop = () => { clearTimeout(timer); timer = null; b.classList.remove('holding'); };
    const start = () => { stop(); b.classList.add('holding'); timer = setTimeout(() => { stop(); onHeld(); }, 2000); };
    b.addEventListener('pointerdown', start);
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(type, stop);
    b.addEventListener('keydown', (e) => { if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) start(); });
    b.addEventListener('keyup', stop);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  }

  // The day's play time is used up: a kind full stop until tomorrow. Only the parents page leads on.
  function showTimeUp() {
    mount(h('div', { class: 'screen timeup' },
      h('div', { class: 'card panel' },
        h('h2', {}, 'All done for today!'),
        h('p', {}, 'Great racing. The karts are resting now. See you tomorrow!'),
        holdButton('Parents: hold here', () => showGate()))));
    const my = token;
    const again = setInterval(() => { if (token !== my) return clearInterval(again); if (!playtime.over()) { clearInterval(again); showTitle(); } }, 20000); // a new day
  }

  // After the hold, a times-table question on the game's own number pad (no phone keyboard). A wrong answer brings a new question.
  function showGate() {
    const el = h('div', { class: 'screen timeup' });
    const pick = () => 6 + Math.floor(Math.random() * 4); // 6 to 9
    let a = 0, b = 0, typed = '', note = '';
    const ask = () => { a = pick(); b = pick(); typed = ''; };
    const paint = () => {
      const key = (ch) => h('button', { class: 'key', type: 'button', onclick: () => press(ch) }, ch);
      el.replaceChildren(h('div', { class: 'card panel' },
        h('h2', {}, 'Parents only'),
        h('p', {}, `What is ${a} × ${b}?`),
        h('div', { class: 'answer', role: 'status', 'aria-label': 'Your answer' }, typed || ' '),
        note ? h('p', { class: 'hint', role: 'status' }, note) : null,
        h('div', { class: 'keypad', role: 'group', 'aria-label': 'Numbers' }, [...'1234567890'].map(key),
          h('button', { class: 'key del', type: 'button', 'aria-label': 'Delete', onclick: () => { typed = typed.slice(0, -1); paint(); } }, 'Delete')),
        h('button', { class: 'btn quiet', type: 'button', onclick: () => showTitle() }, 'Back')));
    };
    const press = (ch) => {
      const want = String(a * b);
      typed += ch; note = '';
      if (typed.length < want.length) return paint();
      if (typed === want) return showParents();
      note = 'Not quite. Here is a new one.'; ask(); paint();
    };
    ask(); paint();
    mount(el);
  }

  // The parents page: the daily limit, extra minutes for today, and a fresh copy of the game.
  // Updating drops the saved game files and loads them again; records and settings are kept (they live in localStorage).
  let version = '';
  async function updateGame(note) {
    if (navigator.onLine === false) { note.textContent = 'No internet right now. Try again when this device is online.'; return; }
    note.textContent = 'Updating...';
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('safari-sprint-')).map((k) => caches.delete(k)));
    } catch { /* no offline copy on this device: a plain reload is the update */ }
    location.reload();
  }
  function showParents() {
    const el = h('div', { class: 'screen timeup' });
    const paint = () => {
      const left = playtime.remaining(), used = playtime.usedMinutes();
      el.replaceChildren(h('div', { class: 'card panel' },
        h('h2', {}, 'For parents'),
        h('span', { class: 'label' }, 'Play time each day'),
        h('div', { class: 'stepper', role: 'group', 'aria-label': 'Play time each day' },
          h('button', { type: 'button', 'aria-label': 'Five minutes less', onclick: () => { playtime.stepLimit(-1); paint(); } }, '−'),
          h('b', {}, playtime.limit ? `${playtime.limit} min` : 'No limit'),
          h('button', { type: 'button', 'aria-label': 'Five minutes more', onclick: () => { playtime.stepLimit(1); paint(); } }, '+')),
        h('p', { role: 'status' }, `Raced today: ${used} min. ${left === Infinity ? 'No limit is set.' : left <= 0 ? 'Time is up for today.' : `${Math.ceil(left / 60)} min left.`}`),
        left === Infinity ? null : h('button', { class: 'btn alt', type: 'button', onclick: () => { playtime.addTime(); paint(); } }, `Add ${EXTRA} minutes today`),
        h('p', { class: 'hint' }, 'Only time spent racing counts. A race that has started always finishes. This is kept on this device only.'),
        h('button', { class: 'btn', type: 'button', onclick: () => updateGame(note) }, 'Update the game'),
        note,
        h('button', { class: 'btn go', type: 'button', onclick: () => showTitle() }, 'Done')));
    };
    const note = h('p', { class: 'hint', role: 'status' }, version ? `Version ${version}` : '');
    paint();
    // The version is the name of the saved copy of the game files, when there is one.
    if (!version) globalThis.caches?.keys().then((keys) => { const k = keys.find((x) => x.startsWith('safari-sprint-')); if (k) { version = k.slice('safari-sprint-'.length); if (!note.textContent) note.textContent = `Version ${version}`; } }, () => {});
    mount(el);
  }

  function showTitle(message) {
    if (playtime.over()) return showTimeUp();
    const my = token + 1;
    const fallback = h('div', { class: 'fallback' }, h('i'));
    const canvas = h('canvas');
    const previewBox = h('div', { class: 'preview' }, fallback, canvas);
    const sync = () => { fallback.style.setProperty('--c', racerOf(state.racer).color); preview?.set(state.racer, state.kart); };
    const { racerRow, kartRow } = pickers(state, () => { save(); sync(); });

    const nameIn = h('input', {
      class: 'field', type: 'text', maxlength: NAME_MAX, placeholder: 'Name (optional)', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false', 'aria-label': 'Name',
      value: state.name, oninput: () => { state.name = nameIn.value.slice(0, NAME_MAX); save(); },
    });
    const scheme = h('div', { class: 'seg', role: 'group', 'aria-label': 'Steering' });
    const paintScheme = () => scheme.replaceChildren(...[['tilt', 'Tilt'], ['buttons', 'Buttons']].map(([id, text]) =>
      h('button', { type: 'button', 'aria-pressed': String(state.scheme === id), onclick: () => { state.scheme = id; save(); paintScheme(); } }, text)));
    paintScheme();
    // Guided steering: off, or one of three amounts of help (config ASSIST.levels).
    const GUIDES = [['off', 'Off', 'You do all the steering.'], ['low', 'Low', 'A little help. You steer through every bend.'], ['medium', 'Medium', 'The kart helps on the road. Steer into the bends to stay on it.'], ['high', 'High', 'The kart follows the road by itself.']];
    if (!GUIDES.some(([id]) => id === state.guide) || state.guide === 'off') state.guide = 'medium'; // `guide` keeps the last amount while help is off
    const guideSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Guided steering' }), guideHint = h('span', { class: 'hint' });
    const paintGuide = () => {
      const now = state.assist ? state.guide : 'off';
      guideSeg.replaceChildren(...GUIDES.map(([id, text]) => h('button', { type: 'button', 'aria-pressed': String(now === id), onclick: () => { state.assist = id !== 'off'; if (id !== 'off') state.guide = id; save(); paintGuide(); } }, text)));
      guideHint.textContent = GUIDES.find(([id]) => id === now)[2];
    };
    paintGuide();

    const actions = h('div', { class: 'actions' },
      h('button', { class: 'btn go', type: 'button', onclick: () => onSolo(profile()) }, 'Race now'),
      h('button', { class: 'btn alt', type: 'button', onclick: () => onHost(profile()) }, 'Host a race'),
      h('button', { class: 'btn', type: 'button', onclick: () => openJoin() }, 'Join a race'));

    // The room code is typed on the game's own letter pad, so the phone keyboard never covers the screen.
    // The pad has only the letters a room code can hold. A keyboard still works where there is one.
    function openJoin() {
      let code = '';
      const boxes = [0, 1, 2, 3].map(() => h('span'));
      const go = h('button', { class: 'btn go', type: 'button', disabled: true, onclick: () => submit() }, 'Join');
      const paint = () => {
        boxes.forEach((b, i) => { b.textContent = code[i] ?? ''; b.classList.toggle('on', i === Math.min(code.length, 3)); });
        go.toggleAttribute('disabled', code.length < 4);
      };
      const type = (ch) => { if (code.length < 4) { code += ch; paint(); } };
      const erase = () => { code = code.slice(0, -1); paint(); };
      const submit = () => { if (code.length === 4) { close(); onJoin(code, profile()); } };
      const onKey = (e) => {
        if (!panel.isConnected) return close();
        if (e.key === 'Enter') submit();
        else if (e.key === 'Backspace') erase();
        else if (e.key.length === 1 && /[a-z0-9]/i.test(e.key)) type(e.key.toUpperCase());
      };
      const close = () => removeEventListener('keydown', onKey);
      const pad = h('div', { class: 'keypad', role: 'group', 'aria-label': 'Room code letters' },
        [...CODE_ALPHABET].map((ch) => h('button', { class: 'key', type: 'button', onclick: () => type(ch) }, ch)),
        h('button', { class: 'key del', type: 'button', 'aria-label': 'Delete', onclick: erase }, svgNode('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h11v14H9l-6-7z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="m12 9.5 5 5m0-5-5 5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>')));
      setSub(true);
      panel.replaceChildren(h('div', { class: 'joinview' },
        h('div', { class: 'codebox', role: 'status', 'aria-label': 'Room code' }, ...boxes), pad,
        h('div', { class: 'joinbtns' }, h('button', { class: 'btn quiet', type: 'button', onclick: () => { close(); showMain(); } }, 'Back'), go)));
      addEventListener('keydown', onKey);
      leave = close;
      paint();
    }

    // Steering help, the steering style and the name sit on their own page, so the first page has room for big buttons.
    function openOptions() {
      setSub(true);
      panel.replaceChildren(h('div', { class: 'optsview' },
        nameIn,
        h('div', { class: 'row wide' }, h('span', { class: 'label' }, 'Guided steering'), guideSeg),
        guideHint,
        toggle('Auto accelerate', !!state.autoGas, (v) => { state.autoGas = v; save(); }),
        h('div', { class: 'row' }, h('span', { class: 'label' }, 'Steering'), scheme),
        holdButton('Parents: hold here', () => showGate()),
        h('button', { class: 'btn go', type: 'button', onclick: () => showMain() }, 'Done')));
    }

    // The records page: totals, then this player's best on every track in the chosen speed class. Nothing here is tapped but the class and Done.
    function openRecords(speed = SPEEDS.some((x) => x.id === state.speed) ? state.speed : DEFAULT_SPEED) {
      const total = (label, n) => h('div', { class: 'stat' }, h('b', {}, String(n)), h('small', {}, label));
      const rows = TRACKS.map((t) => {
        const rec = records.get(t.id, speed), kind = rec && trophyFor(rec.place);
        return h('div', { class: 'recrow' },
          h('span', { class: 'tro' }, kind ? svgNode(trophySvg(kind, rec.place)) : null),
          h('span', { class: 'nm' }, t.name),
          h('span', { class: 'tm' }, h('small', {}, 'Race'), rec?.time != null ? fmtTime(rec.time) : '-'),
          h('span', { class: 'tm' }, h('small', {}, 'Lap'), rec?.lap != null ? fmtTime(rec.lap) : '-'));
      });
      setSub(true);
      panel.replaceChildren(h('div', { class: 'recsview' },
        h('div', { class: 'totals' }, total('Races', records.races ?? 0), total('Wins', records.wins ?? 0), total('Trophies', trophyCount()), total('Cups', records.cups ?? 0)),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Speed' }, SPEEDS.map((x) =>
          h('button', { type: 'button', 'aria-pressed': String(x.id === speed), onclick: () => openRecords(x.id) }, x.name))),
        h('div', { class: 'reclist' }, rows),
        h('button', { class: 'btn go', type: 'button', onclick: () => showMain() }, 'Done')));
    }

    const optsBtn = h('button', { class: 'btn quiet optsbtn', type: 'button', onclick: () => openOptions() });
    const recsBtn = h('button', { class: 'btn quiet optsbtn', type: 'button', onclick: () => openRecords() });
    const panel = h('div', { class: 'right panel' });
    // A page is open: marked on the panel and on the screen, so the styles need no :has() (older phones lack it).
    const setSub = (on) => { panel.classList.toggle('sub', on); panel.parentElement?.classList.toggle('subopen', on); };
    let leave = null; // undoes what an open page set up (the join page listens for keys)
    function showMain() {
      leave?.(); leave = null;
      setSub(false);
      optsBtn.replaceChildren(svgNode('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9m5 0h2M4 17h2m5 0h9" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="15.5" cy="7" r="2.6" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="8.5" cy="17" r="2.6" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>'),
        h('span', {}, 'Options'));
      recsBtn.replaceChildren(svgNode(trophySvg('gold', 0, 'mini')), h('span', {}, 'Records'));
      panel.replaceChildren(
        h('div', { class: 'row' }, h('span', { class: 'label' }, 'Racer'), racerRow),
        h('div', { class: 'row' }, h('span', { class: 'label' }, 'Kart'), kartRow),
        h('div', { class: 'menurow' }, optsBtn, recsBtn), actions);
    }
    showMain();

    const el = h('div', { class: 'screen title' },
      h('div', { class: 'left' },
        h('div', { class: 'logo', role: 'img', 'aria-label': 'Safari Sprint' }, h('span', { class: 'a', 'aria-hidden': 'true' }, [...'Safari'].map((c, i) => h('span', { class: 'ch', style: `--i:${i}` }, c))), h('span', { class: 'b' }, 'Sprint')),
        message ? h('div', { class: 'notice', role: 'status' }, message) : null,
        previewBox),
      panel);
    mount(el);
    token = my;
    fallback.style.setProperty('--c', racerOf(state.racer).color);
    // The 3D preview is written by another module; the menu works without it.
    import('../render/preview.js').then((m) => {
      if (token !== my) return;
      preview = m.createPreview(canvas);
      fallback.remove();
      sync();
    }).catch(() => { canvas.remove(); });
  }

  function showLobby(session) {
    const my = token + 1;
    mount(h('div', { class: 'screen lobby' }));
    token = my;
    const el = screen;
    let finalDrawn = false;
    let pickOpen = false; // the racer and kart pickers are showing
    // The host (a solo player too) starts on the track they chose last time.
    if (session.isHost && !saved.has(session)) {
      saved.add(session);
      if (TRACKS.some((t) => t.id === state.track) && state.track !== session.lobby.trackId) session.setOptions({ trackId: state.track });
      // The same for the speed class (a lobby without one yet counts as the default).
      const here = session.lobby.speed ?? DEFAULT_SPEED;
      if (SPEEDS.some((x) => x.id === state.speed) && state.speed !== here) session.setOptions({ speed: state.speed });
    }
    const render = () => {
      if (token !== my) return;
      const lobby = session.lobby;
      if (!lobby.cup?.done) { finalSeen = false; finalDrawn = false; }
      if (lobby.cup?.done && !finalSeen) {
        el.className = 'screen results';
        el.classList.toggle('still', finalDrawn); finalDrawn = true;
        return el.replaceChildren(finalCard(lobby.cup, lobby.players, session.myId, () => { finalSeen = true; render(); }));
      }
      el.className = 'screen lobby';
      const me = lobby.players.find((p) => p.id === session.myId);
      if (me) { state.racer = me.racer; state.kart = me.kart; }
      const { racerRow, kartRow } = pickers(state, () => { save(); session.setProfile({ racer: state.racer, kart: state.kart, name: profile().name }); });
      // People only: CPU racers are not in the room, they fill the empty places of the race.
      const people = lobby.players.filter((p) => !p.isBot);
      const slots = h('div', { class: 'slots' });
      for (const p of people) {
        const r = racerOf(p.racer), mine = p.id === session.myId;
        const s = h('div', { class: `slot${mine ? ' mine' : ''}`, style: `--c:${r.color}` });
        s.append(svgNode(faceSvg(r.id, r.color)),
          h('div', { class: 'who' }, h('b', {}, p.name), h('small', {}, r.animal)));
        if (mine) s.append(h('span', { class: 'badge you' }, 'YOU'));
        slots.append(s);
      }
      if (people.length < MAX_PLAYERS) slots.append(h('div', { class: 'slot empty' }, 'Waiting for player...'));
      const cpus = lobby.bots ? Math.max(0, FIELD - people.length) : 0;
      const fill = h('p', { class: 'fill hint', role: 'status' }, cpus ? `${cpus} CPU racer${cpus === 1 ? '' : 's'} fill the race` : 'No CPU racers: only people race');
      const leave = h('button', { class: 'btn quiet', type: 'button', onclick: () => { token++; session.close?.(); showTitle(); } }, 'Leave');
      const go = session.isHost
        ? h('button', { class: 'btn go', type: 'button', onclick: () => session.start() }, 'Start race')
        : h('div', { class: 'waiting' }, 'Waiting for the host to start');

      const left = h('div', { class: 'left' });
      if (session.code) {
        left.append(h('div', { class: 'codecard panel' }, h('span', { class: 'label' }, 'Room code'), h('div', { class: 'code' }, session.code)));
      } else {
        left.append(h('div', { class: 'logo' }, h('span', { class: 'a' }, 'Ready?')));
      }
      if (session.isHost) {
        const laps = Math.min(MAX_LAPS, lobby.laps ?? MAX_LAPS);
        const step = (d) => session.setOptions({ laps: Math.max(1, Math.min(MAX_LAPS, laps + d)) });
        left.append(h('div', { class: 'opts panel' },
          h('div', { class: 'stepper' }, h('span', {}, 'Laps'),
            h('button', { type: 'button', 'aria-label': 'Fewer laps', onclick: () => step(-1) }, '−'),
            h('b', {}, String(laps)),
            h('button', { type: 'button', 'aria-label': 'More laps', onclick: () => step(1) }, '+')),
          toggle('CPU racers', !!lobby.bots, (v) => session.setOptions({ bots: v })),
          TRACKS.length > 1 ? toggle('Cup: all tracks', !!lobby.cup, (v) => session.setOptions({ cup: v })) : null,
          lockToggle(!!lobby.locked, (v) => session.setOptions({ locked: v }))));
      }
      const speed = speedById(lobby.speed).id; // a lobby without a speed yet shows the default
      left.append(h('div', { class: 'speedbox panel' }, h('span', { class: 'label' }, session.isHost ? 'Pick a speed' : 'Speed'),
        speedPicker(session, speed, (id) => { state.speed = id; save(); session.setOptions({ speed: id }); })));
      if (TRACKS.length > 1) left.append(h('div', { class: 'trackbox panel' }, h('span', { class: 'label' }, session.isHost ? 'Pick a track' : 'Track'),
        trackPicker(session, speed, (id) => { state.track = id; save(); session.setOptions({ trackId: id }); }),
        !session.isHost && lobby.locked ? h('span', { class: 'hint locktag' }, svgNode(LOCK(false)), 'Room locked') : null,
        lobby.cup ? h('span', { class: 'hint cuptag' }, lobby.cup.done ? 'Cup finished. Start race begins a new cup.' : `Cup: race ${(lobby.cup.round ?? 0) + 1} of ${lobby.cup.of ?? TRACKS.length}`) : null));
      // The racer and kart were picked on the first screen. Here they fold away behind one button, so Start race stays on the screen.
      const pickBtn = h('button', { class: 'btn quiet pickbtn', type: 'button', 'aria-expanded': String(pickOpen), onclick: () => { pickOpen = !pickOpen; render(); } },
        pickOpen ? 'Done choosing' : 'Change racer or kart');
      el.replaceChildren(left, h('div', { class: 'right panel' }, slots, fill, pickBtn,
        pickOpen ? h('div', { class: 'picks' }, h('div', { class: 'row' }, racerRow), h('div', { class: 'row' }, kartRow)) : null,
        h('div', { class: 'btns' }, leave, go)));
    };
    render();
    session.on('lobby', () => {
      // Do not rebuild while the player is mid-tap on a chip: rebuilding is cheap, so just re-render.
      render();
    });
  }

  const WARM = [
    'Champion of the savanna! Amazing driving!',
    'So close! What a great race!',
    'On the podium! Nicely done!',
    'You finished! Every race makes you faster!',
  ];
  // Cup standings as rows, best first. `gain` adds the points just won.
  const rosterFor = (players = [], myId, cup) => {
    const all = lastRoster.map((r) => ({ ...r }));
    for (const p of players) if (!all.some((r) => r.id === p.id) && cup?.points?.[p.id] != null) all.push({ id: p.id, name: p.name, racer: p.racer, isBot: !!p.isBot });
    return all.map((r) => ({ ...r, isMe: r.id === myId || r.isMe }));
  };
  // A person's row has a heavy bar on its left and a bold name; a CPU racer's row is flatter and says CPU. So colour is never the only difference.
  const tag = (r) => (r.isBot ? h('span', { class: 'badge' }, 'CPU') : null);
  const standRows = (cup, roster, gain) => standings(cup, roster).map((r, i) => {
    const rc = racerOf(r.racer), win = r.rank === 1 && !gain;
    return h('div', { class: `rrow${r.isMe ? ' me' : ''}${r.isBot ? ' cpu' : ' person'}${win ? ' win' : ''}`, style: `--c:${rc.color};--i:${i}` },
      h('span', { class: 'pl' }, ordinal(r.rank)), faceWrap(rc, win),
      h('span', { class: 'nm' }, (r.name ?? '?') + (r.isMe ? ' (you)' : '')), tag(r),
      gain && cup.last ? h('span', { class: 'gain' }, `+${r.gained}`) : null,
      h('span', { class: 'tm' }, `${r.points} pts`));
  });

  // The end of a cup: one clear winner, a big cup, the standings.
  function finalCard(cup, players, myId, onDone) {
    const roster = rosterFor(players, myId, cup), top = standings(cup, roster)[0];
    const you = top?.id === myId;
    return h('div', { class: 'card panel final many' }, you ? confetti() : null,
      h('h2', {}, 'Cup complete!'),
      h('div', { class: 'winner' }, h('span', { class: 'cupwrap' }, svgNode(trophySvg('gold', 0, 'trophy big'))),
        h('div', {}, h('b', {}, you ? 'You win the cup!' : `${top?.name ?? '?'} wins the cup!`),
          you && records.cups ? h('small', {}, `Cups won on this device: ${records.cups}`) : null)),
      h('div', { class: 'rows' }, standRows(cup, roster, false)),
      h('div', { class: 'foot' }, h('button', { class: 'btn go', type: 'button', onclick: onDone }, 'Continue')));
  }

  // info (from main.js): { trackId, time, lap, place, finished, beat: { time, lap, place } } for this player's own race.
  function showResults(view, session, info = {}) {
    const my = token + 1;
    mount(h('div', { class: 'screen results' }));
    token = my;
    const el = screen;
    lastRoster = view.karts.map((k) => ({ id: k.id, name: k.name, racer: k.racer, isMe: !!k.isMe, isBot: !!k.isBot }));
    let drawn = false;
    const karts = [...view.karts].sort((a, b) => (a.place ?? 9) - (b.place ?? 9));
    const render = () => {
      if (token !== my) return;
      const cup = session.lobby?.cup, inCup = !!cup && !cup.done;
      const rows = inCup ? standRows(cup, rosterFor(session.lobby.players, session.myId, cup), true) : karts.map((k, i) => {
        const r = racerOf(k.racer), first = i === 0;
        return h('div', { class: `rrow${k.isMe ? ' me' : ''}${k.isBot ? ' cpu' : ' person'}${first ? ' first' : ''}`, style: `--c:${r.color};--i:${i}` },
          h('span', { class: 'pl' }, ordinal(k.place)), faceWrap(r, first), h('span', { class: 'nm' }, k.name + (k.isMe ? ' (you)' : '')), tag(k),
          h('span', { class: 'line' }, WARM[Math.min((k.place ?? 4) - 1, 3)]),
          h('span', { class: 'tm' }, k.finished ? fmtTime(k.finishTime) : '--:--.-'));
      });
      // This player's own race: trophy, time, best lap, and one modest "new best" note.
      const kind = info.finished ? trophyFor(info.place) : null, beat = info.beat ?? {};
      const sum = info.finished ? h('div', { class: 'sum' },
        kind ? h('div', { class: 'tro' }, h('span', { class: 'cupwrap' }, svgNode(trophySvg(kind, info.place, 'trophy big'))), h('small', {}, kind)) : null,
        h('div', { class: 'stat' }, h('small', {}, 'Your time'), h('b', {}, fmtTime(info.time))),
        h('div', { class: 'stat' }, h('small', {}, 'Best lap'), h('b', {}, fmtTime(info.lap))),
        beat.time || beat.lap ? h('div', { class: 'newbest', role: 'status' }, beat.time ? 'New best time!' : 'New best lap!') : null,
        info.unlocked ? h('div', { class: 'newbest newkart', role: 'status' }, `New kart: ${info.unlocked.name}!`) : null) : null;
      let next;
      if (!session.isHost) next = h('div', { class: 'waiting' }, inCup ? 'Waiting for the host to start the next race' : 'Waiting for the host');
      else if (inCup) next = h('button', { class: 'btn go', type: 'button', onclick: () => session.next?.() }, cup.round + 1 >= cup.of ? 'See the cup winner' : 'Next race');
      else next = h('button', { class: 'btn go', type: 'button', onclick: () => session.toLobby() }, 'Race again');
      const x = speedById(view.speed ?? session.lobby?.speed);
      el.replaceChildren(...[info.finished && info.place <= 3 && !inCup && !drawn ? confetti() : null, h('div', { class: `card panel${rows.length > 4 ? ' many' : ''}` },
        h('h2', {}, inCup ? `Cup race ${cup.round + 1} of ${cup.of}` : 'Race complete', h('small', { class: 'cls' }, `${x.name} class`)), sum, h('div', { class: 'rows' }, rows), h('div', { class: 'foot' }, next))].filter(Boolean));
      el.classList.toggle('still', drawn); drawn = true; // a redraw (cup points arriving) does not replay the reveal
    };
    render();
    session.on?.('lobby', render); // cup points arrive with the lobby
  }

  const hide = () => { token++; killPreview(); screen?.remove(); screen = null; };
  return { showTitle, showLobby, showResults, hide };
}
