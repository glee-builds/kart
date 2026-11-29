// Title, lobby and results screens. Plain DOM over the 3D canvas.
// Callbacks get the profile plus `scheme` ('tilt' | 'buttons'): main.js applies it to the controls.
import { RACERS, KARTS, DEFAULT_PROFILE, MAX_PLAYERS } from '../config.js';

const KEY = 'safarisprint.profile.v1';
const NAME_MAX = 10;

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c);
  return e;
};
const racerOf = (id) => RACERS.find((r) => r.id === id) ?? RACERS[0];
const kartOf = (id) => KARTS.find((k) => k.id === id) ?? KARTS[0];
const isTouch = () => matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
const canTilt = () => isTouch() && typeof DeviceOrientationEvent !== 'undefined';

export const fmtTime = (t) => {
  if (!(t >= 0)) return '--:--.-';
  const tenths = Math.floor(t * 10);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
};
export const ordinal = (n) => ['1st', '2nd', '3rd', '4th'][n - 1] ?? `${n}th`;

// Small inline drawings. Kart icons are tinted with the racer colour; animal faces sit on a team-colour disc.
const INK = '#3a2410', WHEEL = '#3a2410', RIM = '#fff4d6';
const KART_ART = {
  leaf: (c) => `<path d="M4 14 C6 5 18 2 36 7 C34 14 22 17 4 14 Z" fill="#4cb85c" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 12 C15 9 25 8 33 8" fill="none" stroke="#2c8a3c" stroke-width="1.4" stroke-linecap="round"/><rect x="15" y="3" width="10" height="5" rx="2.5" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`,
  log: (c) => `<rect x="4" y="6" width="32" height="10" rx="5" fill="#a8672d" stroke="${INK}" stroke-width="1.6"/><ellipse cx="34" cy="11" rx="2.6" ry="4.4" fill="#e3b06a" stroke="${INK}" stroke-width="1.2"/><path d="M9 9 H26 M9 13 H22" stroke="#7b4519" stroke-width="1.3" stroke-linecap="round"/><rect x="14" y="3" width="9" height="4" rx="2" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`,
  sled: (c) => `<path d="M4 7 H35 C37 7 37 14 34 14 H6 C3 14 3 7 4 7 Z" fill="#bfe6fa" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M3 18 H33 C38 18 38 12 35 12" fill="none" stroke="#5b6b7a" stroke-width="2" stroke-linecap="round"/><rect x="13" y="3" width="10" height="5" rx="2.5" fill="${c}" stroke="${INK}" stroke-width="1.4"/>`,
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
};
const faceSvg = (id, color) => `<svg class="face" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="${color}" stroke="${INK}" stroke-width="1.6"/><g transform="translate(20 20) scale(.8) translate(-20 -20)">${FACES[id] ?? ''}</g></svg>`;
const svgNode = (html) => { const e = h('span', { style: 'display:contents' }); e.innerHTML = html; return e; };

const load = () => {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* private mode or bad data */ }
  const p = { ...DEFAULT_PROFILE, ...saved, name: String(saved.name ?? '').slice(0, NAME_MAX) };
  if (!RACERS.some((r) => r.id === p.racer)) p.racer = DEFAULT_PROFILE.racer;
  if (!KARTS.some((k) => k.id === p.kart)) p.kart = DEFAULT_PROFILE.kart;
  p.scheme = p.scheme === 'tilt' || p.scheme === 'buttons' ? p.scheme : canTilt() ? 'tilt' : 'buttons';
  return p;
};

// A row of racer chips and a row of kart chips; shared by title and lobby.
function pickers(state, onChange) {
  const racerRow = h('div', { class: 'chips', role: 'group', 'aria-label': 'Racer' });
  const kartRow = h('div', { class: 'chips', role: 'group', 'aria-label': 'Kart' });
  const refresh = () => {
    for (const b of racerRow.children) b.setAttribute('aria-pressed', String(b.dataset.id === state.racer));
    const c = racerOf(state.racer).color;
    kartRow.replaceChildren(...KARTS.map((k) => {
      const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(k.id === state.kart), style: `--c:${c}`, onclick: () => { state.kart = k.id; onChange('kart'); refresh(); } });
      b.append(svgNode(kartSvg(k.shape, c)), h('span', { class: 'nm' }, k.name));
      return b;
    }));
  };
  racerRow.replaceChildren(...RACERS.map((r) => {
    const b = h('button', {
      class: 'chip', type: 'button', 'data-id': r.id, style: `--c:${r.color}`, 'aria-label': `${r.name}, ${r.animal}`,
      onclick: () => { state.racer = r.id; onChange('racer'); refresh(); },
    }, svgNode(faceSvg(r.id, r.color)), h('span', { class: 'who' }, h('b', {}, r.name), h('small', {}, r.animal)));
    return b;
  }));
  refresh();
  return { racerRow, kartRow, refresh };
}

function toggle(label, value, onChange) {
  const st = h('span', { class: 'st' });
  const b = h('button', { class: 'toggle', type: 'button', role: 'switch', onclick: () => set(b.getAttribute('aria-checked') !== 'true') }, h('span', {}, label), st, h('i', { class: 'sw' }));
  const set = (v) => { b.setAttribute('aria-checked', String(v)); st.textContent = v ? 'ON' : 'OFF'; onChange(v); };
  b.setAttribute('aria-checked', String(value)); st.textContent = value ? 'ON' : 'OFF';
  return b;
}

export function createMenus(root, { onSolo, onHost, onJoin }) {
  const state = load();
  let screen = null;
  let preview = null;
  let token = 0; // bumped on every screen change so stale async work and listeners do nothing

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } };
  const profile = () => ({
    name: state.name.trim().slice(0, NAME_MAX) || racerOf(state.racer).name,
    racer: state.racer, kart: state.kart, assist: !!state.assist, autoGas: !!state.autoGas, scheme: state.scheme,
  });
  const mount = (el) => { token++; killPreview(); screen?.remove(); screen = el; root.append(el); };
  const killPreview = () => { try { preview?.dispose(); } catch { /* ignore */ } preview = null; };

  function showTitle(message) {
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

    const actions = h('div', { class: 'actions' },
      h('button', { class: 'btn go', type: 'button', onclick: () => onSolo(profile()) }, 'Race now'),
      h('button', { class: 'btn alt', type: 'button', onclick: () => onHost(profile()) }, 'Host a race'),
      h('button', { class: 'btn', type: 'button', onclick: () => openJoin() }, 'Join a race'));

    function openJoin() {
      const boxes = [0, 1, 2, 3].map(() => h('span'));
      const input = h('input', { type: 'text', maxlength: 4, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', inputmode: 'text', 'aria-label': 'Room code' });
      const go = h('button', { class: 'btn go', type: 'button', disabled: true, onclick: () => submit() }, 'Join');
      const paint = () => {
        input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
        boxes.forEach((b, i) => { b.textContent = input.value[i] ?? ''; b.classList.toggle('on', i === Math.min(input.value.length, 3)); });
        go.toggleAttribute('disabled', input.value.length < 4);
      };
      const submit = () => { if (input.value.length === 4) onJoin(input.value, profile()); };
      input.addEventListener('input', paint);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
      const join = h('div', { class: 'join' },
        h('div', { class: 'codebox' }, ...boxes, input), go,
        h('button', { class: 'btn quiet', type: 'button', onclick: () => join.replaceWith(actions) }, 'Back'));
      join.style.gridTemplateColumns = 'auto 1fr auto';
      actions.replaceWith(join);
      paint();
      input.focus();
    }

    const el = h('div', { class: 'screen title' },
      h('div', { class: 'left' },
        h('div', { class: 'logo', role: 'img', 'aria-label': 'Safari Sprint' }, h('span', { class: 'a' }, 'Safari'), h('span', { class: 'b' }, 'Sprint')),
        message ? h('div', { class: 'notice', role: 'status' }, message) : null,
        previewBox),
      h('div', { class: 'right panel' },
        h('div', { class: 'row' }, h('span', { class: 'label' }, 'Racer'), racerRow),
        h('div', { class: 'row' }, h('span', { class: 'label' }, 'Kart'), kartRow),
        h('div', { class: 'row' },
          h('div', { class: 'grid2' },
            toggle('Guided steering', !!state.assist, (v) => { state.assist = v; save(); }),
            toggle('Auto accelerate', !!state.autoGas, (v) => { state.autoGas = v; save(); }),
            scheme, nameIn),
          h('span', { class: 'hint' }, 'Guided steering: the kart follows the road, you pick the lane.')),
        actions));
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
    const render = () => {
      if (token !== my) return;
      const lobby = session.lobby;
      const me = lobby.players.find((p) => p.id === session.myId);
      if (me) { state.racer = me.racer; state.kart = me.kart; }
      const { racerRow, kartRow } = pickers(state, () => { save(); session.setProfile({ racer: state.racer, kart: state.kart, name: profile().name }); });
      const slots = h('div', { class: 'slots' });
      for (let i = 0; i < MAX_PLAYERS; i++) {
        const p = lobby.players[i];
        if (!p) { slots.append(h('div', { class: 'slot empty' }, 'Waiting for player...')); continue; }
        const r = racerOf(p.racer), mine = p.id === session.myId;
        const s = h('div', { class: `slot${mine ? ' mine' : ''}`, style: `--c:${r.color}` });
        s.append(svgNode(faceSvg(r.id, r.color)),
          h('div', { class: 'who' }, h('b', {}, p.name), h('small', {}, r.animal)));
        if (p.isBot) s.append(h('span', { class: 'badge' }, 'CPU'));
        else if (mine) s.append(h('span', { class: 'badge you' }, 'YOU'));
        slots.append(s);
      }
      const leave = h('button', { class: 'btn quiet', type: 'button', onclick: () => { token++; session.close?.(); showTitle(); } }, 'Leave');
      const go = session.isHost
        ? h('button', { class: 'btn go', type: 'button', onclick: () => session.start() }, 'Start race')
        : h('div', { class: 'waiting' }, 'Waiting for the host to start');

      const left = h('div', { class: 'left' });
      if (session.code) {
        left.append(h('div', { class: 'codecard panel' }, h('span', { class: 'label' }, 'Tell the others this code'), h('div', { class: 'code' }, session.code)));
      } else {
        left.append(h('div', { class: 'logo' }, h('span', { class: 'a' }, 'Ready?')));
      }
      if (session.isHost) {
        const laps = lobby.laps ?? 3;
        const step = (d) => session.setOptions({ laps: Math.max(1, Math.min(5, laps + d)) });
        left.append(h('div', { class: 'opts panel' },
          h('div', { class: 'stepper' }, h('span', {}, 'Laps'),
            h('button', { type: 'button', 'aria-label': 'Fewer laps', onclick: () => step(-1) }, '−'),
            h('b', {}, String(laps)),
            h('button', { type: 'button', 'aria-label': 'More laps', onclick: () => step(1) }, '+')),
          toggle('CPU racers fill empty seats', !!lobby.bots, (v) => session.setOptions({ bots: v }))));
      }
      el.replaceChildren(left, h('div', { class: 'right panel' }, slots,
        h('div', { class: 'row' }, racerRow), h('div', { class: 'row' }, kartRow),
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
  function showResults(view, session) {
    const karts = [...view.karts].sort((a, b) => (a.place ?? 9) - (b.place ?? 9));
    const rows = karts.map((k) => {
      const r = racerOf(k.racer);
      return h('div', { class: `rrow${k.isMe ? ' me' : ''}`, style: `--c:${r.color}` },
        h('span', { class: 'pl' }, ordinal(k.place)), svgNode(faceSvg(r.id, r.color)), h('span', { class: 'nm' }, k.name + (k.isMe ? ' (you)' : '')),
        h('span', { class: 'line' }, WARM[Math.min((k.place ?? 4) - 1, 3)]),
        h('span', { class: 'tm' }, k.finished ? fmtTime(k.finishTime) : '--:--.-'));
    });
    const next = session.isHost
      ? h('button', { class: 'btn go', type: 'button', onclick: () => session.toLobby() }, 'Race again')
      : h('div', { class: 'waiting' }, 'Waiting for the host');
    mount(h('div', { class: 'screen results' }, h('div', { class: 'card panel' },
      h('h2', {}, 'Race complete'), h('div', { class: 'rows' }, rows), next)));
  }

  const hide = () => { token++; killPreview(); screen?.remove(); screen = null; };
  return { showTitle, showLobby, showResults, hide };
}
