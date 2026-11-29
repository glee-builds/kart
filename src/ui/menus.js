// Title, lobby and results screens. Plain DOM over the 3D canvas.
// Callbacks get the profile plus `scheme` ('tilt' | 'buttons'): main.js applies it to the controls.
import { RACERS, KARTS, DEFAULT_PROFILE, MAX_PLAYERS } from '../config.js';

const KEY = 'cometkart.profile.v1';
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

// Tiny kart silhouettes, one per shape, tinted with the racer colour.
const SHAPES = {
  classic: '<rect x="6" y="6" width="28" height="9" rx="4" fill="C"/><rect x="14" y="2" width="12" height="6" rx="3" fill="W"/>',
  wedge: '<path d="M3 15 L12 5 L37 7 L35 15 Z" fill="C"/><rect x="18" y="3" width="9" height="5" rx="2" fill="W"/>',
  buggy: '<rect x="4" y="8" width="32" height="7" rx="3" fill="C"/><rect x="10" y="2" width="3" height="8" fill="W"/><rect x="26" y="2" width="3" height="8" fill="W"/>',
};
const kartSvg = (shape, color) => {
  const s = (SHAPES[shape] ?? SHAPES.classic).replaceAll('C', color).replaceAll('W', '#e8ecff');
  return `<svg viewBox="0 0 40 22" aria-hidden="true">${s}<circle cx="10" cy="17" r="4" fill="#12142e" stroke="#e8ecff" stroke-width="1.5"/><circle cx="30" cy="17" r="4" fill="#12142e" stroke="#e8ecff" stroke-width="1.5"/></svg>`;
};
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
  racerRow.replaceChildren(...RACERS.map((r) => h('button', {
    class: 'chip', type: 'button', 'data-id': r.id, style: `--c:${r.color}`,
    onclick: () => { state.racer = r.id; onChange('racer'); refresh(); },
  }, h('i', { class: 'dot' }), h('span', { class: 'nm' }, r.name))));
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
        h('div', { class: 'logo', role: 'img', 'aria-label': 'Comet Kart' }, h('span', { class: 'a' }, 'Comet'), h('span', { class: 'b' }, 'Kart')),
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
        s.append(svgNode(kartSvg(kartOf(p.kart).shape, r.color)),
          h('div', { class: 'who' }, h('b', {}, p.name), h('small', {}, `${r.name} · ${kartOf(p.kart).name}`)));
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
    'Champion of the night! Amazing driving!',
    'So close! What a great race!',
    'On the podium! Nicely done!',
    'You finished! Every race makes you faster!',
  ];
  function showResults(view, session) {
    const karts = [...view.karts].sort((a, b) => (a.place ?? 9) - (b.place ?? 9));
    const rows = karts.map((k) => {
      const r = racerOf(k.racer);
      return h('div', { class: `rrow${k.isMe ? ' me' : ''}`, style: `--c:${r.color}` },
        h('span', { class: 'pl' }, ordinal(k.place)), h('i', { class: 'dot' }), h('span', { class: 'nm' }, k.name + (k.isMe ? ' (you)' : '')),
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
