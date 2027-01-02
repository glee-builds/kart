// Wires the layers together: menus start a session, the session reports a
// view each frame, the renderer and the HUD draw it, the controls feed it.

import { createSession } from './net/session.js';
import { createRenderer } from './render/renderer.js';
import { richWanted, loadRich, RICH_TRACK } from './render/rich.js';
import { createMenus } from './ui/menus.js';
import { createHud } from './ui/hud.js';
import { createControls } from './input/controls.js';
import { buildTrack } from './sim/track.js';
import { trackById } from './tracks/index.js';
import { records, standings } from './ui/records.js';
import { playtime } from './ui/playtime.js';
import { createSundown } from './ui/sundown.js';
import { RELAY_URL, ITEMS, DEFAULT_SPEED, KARTS, kartUnlocked } from './config.js';

const ui = document.getElementById('ui');
const renderer = createRenderer(document.getElementById('game'));
const hud = createHud(ui, {
  onExit: () => openSheet(),
  onLeave: () => leaveRace(),
  onLobby: () => session?.toLobby(),
  onCoach: (text, which) => controls.setCoach(text, which),
  onUse: () => controls.flashItem(),
});
const controls = createControls(ui);

let session = null;
let racing = false;
const sundown = createSundown();

// The lobby and title screens show the track turning slowly behind them.
const backdrops = new Map();
const backdropFor = (id) => { const d = trackById(id); if (!backdrops.has(d.id)) backdrops.set(d.id, buildTrack(d)); return backdrops.get(d.id); };
const backdrop = backdropFor();
renderer.setTrack(backdrop);
const idleView = { phase: 'lobby', time: 0, laps: 0, track: backdrop, karts: [], me: null, boxes: [], hazards: [] };

// The opt-in rich look test (?look=rich). The models load in the background; the game plays meanwhile,
// and stays classic if they cannot be fetched.
let richNote = false; // still owed to the player, shown once in the first race after the models are in
if (richWanted()) {
  loadRich().then((lib) => {
    renderer.setLook(lib);
    richNote = true;
    window.__richStats = lib.stats; // test hooks
    window.__richReady = true;
  }).catch((err) => console.warn('Rich look not loaded, keeping the classic look:', err));
}

const menus = createMenus(ui, {
  onSolo: (profile) => open({ mode: 'solo', profile }),
  onHost: (profile) => open({ mode: 'host', profile }),
  onJoin: (code, profile) => open({ mode: 'join', code, profile }),
});

// Where races meet. A laptop running `npm run local` marks its pages so the
// game uses that laptop; otherwise the public relay from config.js.
// Test hooks: ?net=local keeps everything inside one browser; ?relay= picks a relay, but only
// on this machine, so a shared link cannot send a player's races through someone else's relay.
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
function netOptions() {
  const q = new URLSearchParams(location.search);
  if (q.get('net') === 'local') return { kind: 'local' };
  const here = location.origin.replace(/^http/, 'ws');
  return { kind: 'relay', url: (LOCAL_HOSTS.includes(location.hostname) && q.get('relay')) || (window.KART_RELAY === 'same-origin' ? here : RELAY_URL) };
}

async function open({ mode, code, profile }) {
  if (playtime.over()) return menus.showTitle(); // today's play time is used up: the title shows the all-done screen
  // iOS only grants motion access from inside a tap, and this runs in one.
  // A kart this device has not unlocked (storage cleared, say) falls back to the first one.
  if (!kartUnlocked(KARTS.find((k) => k.id === profile.kart), records.trophies())) profile = { ...profile, kart: 'leaf' };
  controls.setAutoGas(profile.autoGas);
  hud.setAutoGas(profile.autoGas);
  hud.setTouch(controls.touch);
  if (profile.scheme === 'tilt') controls.enableTilt().then((ok) => controls.setScheme(ok ? 'tilt' : 'buttons'));
  else controls.setScheme('buttons');

  const net = netOptions();
  if (mode !== 'solo' && net.kind === 'relay' && !net.url) {
    return menus.showTitle('Racing together is not set up yet. "Race now" works.');
  }
  try {
    session = await createSession({ mode, code, profile, net });
  } catch (err) {
    return menus.showTitle(err.message || 'Could not connect. Try again.');
  }
  // A closed session may still call back; only the current one counts.
  const s = session;
  s.on('phase', (p) => s === session && onPhase(p));
  s.on('closed', (why) => s === session && leave(why || 'The race was closed.')); // the host left
  s.on('error', (why) => s === session && hud.toast(why));
  s.on('lobby', (note) => { if (s !== session) return; if (note) hud.toast(note); checkCup(); });
  s.on('link', (state) => s === session && hud.setLink(state));
  s.on('event', (e) => { if (s !== session) return; hud.onEvent(e, s.myId); renderer.event?.(e); });
  hud.setLink(s.link ?? 'ok');
  cupCounted = false;
  onPhase(s.phase);
}

// The player's own race, for the results screen and the saved best times. Lap times come from watching the
// lap counter, since the view only reports the current lap; the last lap ends at the finish time.
let run = null, cupCounted = false;
const newRun = () => (run = { lap: 1, lapStart: 0, best: Infinity, result: null });
function watchRun(view) {
  const me = view.me;
  if (!run || !me || view.phase === 'countdown' || !(view.time >= 0)) return;
  const lapDone = (t) => { if (t - run.lapStart > 1) run.best = Math.min(run.best, t - run.lapStart); run.lapStart = t; };
  if (me.lap > run.lap) { lapDone(view.time); run.lap = me.lap; }
  if (me.finished && !run.result && me.finishTime > 0) {
    lapDone(me.finishTime);
    const result = { trackId: view.track?.def?.id, speed: view.speed ?? session?.lobby?.speed ?? DEFAULT_SPEED, finished: true, time: me.finishTime, lap: run.best < Infinity ? run.best : undefined, place: me.place };
    const before = records.trophies();
    const beat = records.record(result);
    // a kart whose trophy count this race reached for the first time (the highest one, if two at once)
    const unlocked = KARTS.filter((k) => k.unlock > 0 && before < k.unlock && records.trophies() >= k.unlock).pop() ?? null;
    run.result = { ...result, beat, unlocked };
  }
}

// A finished cup: count it when this player won it, once.
function checkCup() {
  const cup = session?.lobby?.cup;
  if (!cup?.done) { cupCounted = false; return; }
  if (cupCounted) return;
  cupCounted = true;
  if (standings(cup)[0]?.id === session.myId) records.cupWon();
}

// Tilt steering means nobody touches the screen, so stop it from dimming
// mid-race. Not every browser has this; the race goes on without it.
let wake = null;
function keepAwake(on) {
  if (on && !wake) navigator.wakeLock?.request('screen').then((w) => (wake = w), () => {});
  if (!on && wake) wake.release().then(() => (wake = null), () => (wake = null));
}

function onPhase(phase) {
  const wasRacing = racing;
  racing = phase === 'countdown' || phase === 'racing';
  keepAwake(racing);
  if (phase === 'lobby') {
    checkCup();
    // Play time used up: the race just run was the last one today. A cup in progress is allowed to finish.
    const cup = session.lobby.cup;
    if (playtime.over() && !(cup && !cup.done)) return leaveRace();
    hud.hide();
    controls.hide();
    menus.showLobby(session);
  } else if (racing && !wasRacing) {
    menus.hide();
    hud.show();
    controls.show();
    controls.calibrate();
    newRun();
    cupCounted = false; // a cup that just finished was counted; a new race may start the next one
  } else if (phase === 'finished') {
    controls.hide();
    const view = session.update(performance.now());
    watchRun(view);
    menus.showResults(view, session, run?.result ?? {});
  }
}

// The exit button and Escape. The race does not pause; the sheet says so.
function openSheet() {
  if (!session || !racing) return;
  const others = session.lobby.players.some((p) => !p.isBot && p.id !== session.myId);
  hud.openSheet({ others, host: session.isHost });
}
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || e.repeat || !racing) return;
  if (hud.sheetOpen) hud.closeSheet(); else openSheet();
});

// "Leave race": close our side cleanly, then show the title. A host leaving tells the guests; a guest leaving hands their kart to a computer racer.
function leaveRace() {
  const s = session;
  session = null; // so nothing the closing session says reaches us
  try { s?.close(); } catch { /* already gone */ }
  leave();
}

function leave(message) {
  session = null;
  racing = false;
  keepAwake(false);
  hud.hide();
  controls.hide();
  controls.setItem(null, false);
  renderer.setTrack(backdrop);
  shownTrack = backdrop;
  menus.showTitle(message);
}

let last = performance.now();
let wasOver = playtime.over();
let shownTrack = backdrop;
let lastError = '';
function frame(now) {
  try { tick(now); } catch (err) {
    const why = String(err?.stack || err);
    if (why !== lastError) console.error(err); // once per distinct error, not once per frame
    lastError = why;
  } finally {
    requestAnimationFrame(frame); // one bad frame must not stop the game
  }
}
// ?fps in the address shows a small readout: frames a second (averaged over a second), the slowest frame in
// that second, the picture quality the game settled on, and how much was drawn. For checking a real device.
let fpsBox = null, fpsN = 0, fpsMs = 0, fpsWorst = 0;
if (new URLSearchParams(location.search).has('fps')) {
  fpsBox = document.createElement('div');
  fpsBox.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(6px + env(safe-area-inset-bottom, 0px));z-index:50;padding:3px 8px;border-radius:8px;background:rgba(0,0,0,.72);color:#fff;font:600 12px/1.3 ui-monospace,Menlo,monospace;white-space:nowrap;pointer-events:none';
  document.body.appendChild(fpsBox);
}
function showFps(ms) {
  fpsN++; fpsMs += ms; fpsWorst = Math.max(fpsWorst, ms);
  if (fpsMs < 1000) return;
  const s = renderer.stats();
  fpsBox.textContent = `${Math.round((fpsN * 1000) / fpsMs)} fps  worst ${Math.round(fpsWorst)} ms  ${s.level}${s.rich ? ' rich' : ''}  ${Math.round(s.triangles / 1000)}k tris  ${s.calls} draws`;
  fpsN = fpsMs = fpsWorst = 0;
}

function tick(now) {
  if (fpsBox && last) showFps(now - last);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  // All time with the game open and on screen counts toward the daily limit: menus and waiting as well as racing.
  // (Frames stop while the game is in the background, so that time is not counted.) Once the limit is reached
  // only a race still running adds to it.
  if (racing || !playtime.over()) playtime.add(dt);
  // The moment the limit is reached outside a race: a lobby closes (unless a cup is part-way through) and the
  // title gives way to the all-done screen. Other pages get there when the player goes back to the title.
  const over = playtime.over();
  if (over && !wasOver && !racing) {
    const cup = session?.lobby?.cup;
    if (session && session.phase === 'lobby' && !(cup && !cup.done)) leaveRace();
    else if (!session && document.querySelector('.screen.title')) menus.showTitle();
  }
  wasOver = over;
  sundown.update(playtime.remaining(), racing);
  let view = idleView;
  // In the lobby the backdrop follows the chosen track (the host's choice, for a guest too).
  if (!session || session.phase === 'lobby') {
    idleView.track = session ? backdropFor(session.lobby.trackId) : backdrop;
    if (idleView.track !== shownTrack) renderer.setTrack((shownTrack = idleView.track));
  } else {
    if (racing) session.setInput(controls.read());
    view = session.update(now);
    if (view.track !== shownTrack) renderer.setTrack((shownTrack = view.track));
    hud.update(view);
    watchRun(view);
    if (richNote && racing) {
      richNote = false;
      hud.toast(view.track?.def?.id === RICH_TRACK ? 'Rich look test is on (Savanna Loop only)' : 'Rich look test: Savanna Loop only', 4500);
    }
    const me = view.me;
    // In the air, before the trick is done, the Brake button reads "Trick!" (all three may be missing until the sim has them).
    controls.setTrick(racing && me?.air > 0 && me.trick !== 1);
    controls.setItem(me && !me.rolling ? ITEMS.find((i) => i.id === me.item)?.icon : null, !!me?.holding);
  }
  renderer.render(view, dt);
}

addEventListener('resize', () => renderer.resize());
menus.showTitle();
requestAnimationFrame(frame);
