// A session wraps the race for the rest of the app. Solo play is a host nobody joined.
// The host runs the sim and sends snapshots; guests send input, draw other karts a
// moment in the past, and predict their own kart so the wheel feels instant.
// Message kinds are listed in protocol.js.
import { TICK, SNAP_HZ, MAX_PLAYERS, FIELD, COUNTDOWN, RACERS, KARTS, CUP, SPEEDS, DEFAULT_SPEED, SKIES, DEFAULT_SKY } from '../config.js';
import { buildTrack } from '../sim/track.js';
import { createRace, stepRace } from '../sim/race.js';
import { createBoxes } from '../sim/items.js';
import { createFruit } from '../sim/fruit.js';
import { kartSpec, makeKart, stepKart, TIMER_KEYS } from '../sim/kart.js';
import { trackById, withSky, TRACKS } from '../tracks/index.js';
import { openHost, openGuest } from './transport.js';
import { newCup as makeCup, restartCup, seatCup, awardCup as scoreCup, advanceCup, cupTrackId } from './cup.js';
import { makeRoomCode, normalizeCode, makeToken, cleanToken, cleanProfile, cleanInput, cleanText, cleanLobby, cleanSpeed, cleanSky, validStart, validSnap, encodeSnap, decodeSnap, KART_FIELDS } from './protocol.js';
import { createSmoother } from './smooth.js';

const MAX_CATCHUP = 0.25; // seconds of sim a single frame may run (a hidden tab must not spiral)
const INTERP_DELAY = 0.1; // other karts are drawn this far in the past
const INPUT_EVERY = 1000 / 30; // ms between a guest's input messages
const SNAP_DIST = 5; // metres of error past which a guest snaps to the host
const BLEND = 0.2; // share of the remaining error removed per snapshot
const JOIN_TIMEOUT = 8000;
const STALL_MS = 2000; // a guest hears nothing from the host for this long: the host is probably asleep
const LONG_GAP = 1; // seconds: a host frame gap longer than this means its tab was hidden; the race resumes where it stopped
const HOLD = 30; // seconds a guest's seat is kept after an unannounced drop (host clock)
const REJOIN_MS = 20000; // how long a guest keeps trying to get back in
// Effect timers the host sends. A guest keeps its own `safe`: that one is never on the wire.
export const TIMERS = TIMER_KEYS.filter((t) => KART_FIELDS.includes(t));


const tracks = new Map(); // built tracks are shared and never change
function trackFor(id, sky = DEFAULT_SKY) {
  const def = withSky(trackById(id), sky); // the sim ignores the theme; the renderer reads it
  const key = def.id + ':' + (def.sky || DEFAULT_SKY);
  if (!tracks.has(key)) tracks.set(key, buildTrack(def));
  return tracks.get(key);
}

function emitter() {
  const handlers = {};
  return {
    on(name, fn) {
      (handlers[name] ||= []).push(fn);
      return () => { handlers[name] = handlers[name].filter((f) => f !== fn); };
    },
    emit(name, ...args) {
      for (const fn of handlers[name] || []) {
        try { fn(...args); } catch (err) { console.error(err); } // one bad listener must not stop the race
      }
    },
  };
}

// Give a sim kart the extra fields the view promises.
function decorate(kart, player, myId) {
  kart.name = player.name;
  kart.racer = player.racer;
  kart.kartId = player.kart;
  kart.isMe = player.id === myId;
  return kart;
}

const angleDiff = (to, from) => ((((to - from + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;

export function createSession({ mode = 'solo', code, profile, net } = {}) {
  if (mode === 'join') return joinSession({ code: normalizeCode(code), profile, net });
  return hostSession({ solo: mode === 'solo', code, profile, net });
}

// ======================= host (and solo) =======================

async function hostSession({ solo, code, profile, net }) {
  const bus = emitter();
  let transport = null;
  if (!solo) {
    // If the code is taken, pick another and try again.
    for (let attempt = 0; ; attempt++) {
      code = attempt === 0 && code ? normalizeCode(code) : makeRoomCode();
      try { transport = await openHost(code, net); break; } catch (err) {
        if (err.code !== 'taken' || attempt >= 8) throw err;
      }
    }
  }

  const myId = 'p0';
  const first = trackById();
  const lobby = {
    players: [{ id: myId, ...cleanProfile(profile), isHost: true, isBot: false }],
    trackId: first.id, laps: first.laps || 3, speed: DEFAULT_SPEED, sky: DEFAULT_SKY, bots: true, cup: null, locked: false,
  };
  let phase = 'lobby', closed = false;
  let race = null, roster = [], meKart = null;
  let acc = 0, lastNow = null, ticks = 0, pending = [];
  const smoother = createSmoother(); // draws the karts part-way between game steps
  let clock = 0; // host seconds, advanced by update(); it skips long gaps, so held seats do not run out while the tab sleeps
  let nextPlayer = 1;
  const tokens = new Map(); // player id -> the secret its guest sent in hello
  const held = new Map(); // player id -> clock when its connection dropped
  let scored = false, cupBots = null; // this race's cup points are in; the CPU racers kept for the cup
  const peers = new Map(); // transport address -> player id
  const inputs = { [myId]: cleanInput() };
  const acks = {}; // player id -> timestamp of its newest input
  const snapEvery = Math.max(1, Math.round(1 / (TICK * SNAP_HZ))); // sim ticks per snapshot
  const view = { phase, time: 0, laps: lobby.laps, track: trackFor(lobby.trackId), karts: [], me: null, boxes: [], fruit: [], hazards: [], speed: lobby.speed };

  const say = (msg) => transport && transport.broadcast(msg);
  const humans = () => lobby.players.filter((p) => !p.isBot);
  const changed = (note) => { say({ t: 'lobby', lobby, note }); bus.emit('lobby', note); };
  const setPhase = (p) => { phase = p; view.phase = p; bus.emit('phase', p); };

  function addBots(players) {
    const usedR = new Set(players.map((p) => p.racer)), usedK = new Set(players.map((p) => p.kart));
    for (let i = 0; players.length < FIELD; i++) {
      let n = 1;
      while (players.some((p) => p.id === 'bot' + n)) n++;
      const racer = (RACERS.find((r) => !usedR.has(r.id)) || RACERS[i % RACERS.length]).id;
      const kart = (KARTS.find((k) => !usedK.has(k.id)) || KARTS[i % KARTS.length]).id;
      usedR.add(racer); usedK.add(kart);
      if (usedK.size >= KARTS.length) usedK.clear(); // every kart is out (there are more racers than karts): hand them round again
      players.push({ id: 'bot' + n, name: RACERS.find((r) => r.id === racer).name, racer, kart, assist: true, autoGas: true, isBot: true });
    }
  }

  // The speed is the lobby's: it cannot change between the start and the end of a race (setOptions is lobby only).
  const startMsg = () => ({ t: 'start', trackId: lobby.trackId, laps: race.laps, speed: lobby.speed, sky: lobby.sky, players: roster });

  function setTrack(id) {
    const def = trackById(id);
    lobby.trackId = def.id;
    lobby.laps = def.laps || 3;
    view.track = trackFor(def.id);
  }

  function newCup() {
    lobby.cup = makeCup(TRACKS.map((t) => t.id), lobby.trackId);
    cupBots = null;
  }

  function launch() {
    const cup = lobby.cup;
    if (cup && cup.done) { // a new cup after a finished one
      Object.assign(cup, restartCup(cup)); // in place: lobby.cup stays the same object
      cupBots = null;
      setTrack(cupTrackId(cup));
    }
    const track = trackFor(lobby.trackId, lobby.sky);
    roster = lobby.players.map(({ id, name, racer, kart, assist, guide, autoGas }) => ({ id, name, racer, kart, assist, guide, autoGas, isBot: false }));
    if (lobby.bots) {
      if (cup && cupBots) roster.push(...cupBots.slice(0, FIELD - roster.length).map((b) => ({ ...b }))); // the same CPU racers all cup
      addBots(roster);
      if (cup) cupBots = roster.filter((p) => p.isBot).map((b) => ({ ...b }));
    }
    if (cup) Object.assign(cup, seatCup(cup, roster.map((p) => p.id)));
    scored = false;
    race = createRace(track, roster, { laps: lobby.laps, seed: (Math.random() * 2 ** 32) >>> 0, speed: lobby.speed });
    race.karts.forEach((k, i) => decorate(k, roster[i], myId));
    meKart = race.karts.find((k) => k.id === myId) || null;
    Object.assign(view, { time: race.time, laps: race.laps, track, karts: race.karts, me: meKart, boxes: race.boxes, fruit: race.fruit || [], hazards: race.hazards, speed: lobby.speed });
    for (const id of held.keys()) takeOver(id); // a guest still away starts the race with a CPU driver
    acc = 0; lastNow = null; ticks = 0; pending = [];
    say(startMsg());
    setPhase('countdown');
  }

  function start() {
    if (phase !== 'lobby' || closed) return;
    launch();
  }

  function awardCup() {
    const cup = lobby.cup;
    if (!cup || scored) return;
    scored = true;
    Object.assign(cup, scoreCup(cup, race.karts, CUP.points));
    changed(); // guests get the lobby before the finished snapshot
  }

  function next() {
    const cup = lobby.cup;
    if (closed || phase !== 'finished' || !cup || cup.done) return;
    const step = advanceCup(cup);
    Object.assign(cup, step.cup);
    if (step.trackId) {
      setTrack(step.trackId);
      changed();
      launch();
    } else toLobby();
  }

  function toLobby() {
    if (phase === 'lobby' || closed) return;
    race = null; meKart = null; roster = [];
    Object.assign(view, { time: 0, karts: [], me: null, boxes: [], fruit: [], hazards: [] });
    say({ t: 'toLobby' });
    setPhase('lobby');
    changed();
  }

  // A guest who leaves (or is away) mid-race hands the wheel to a bot.
  function takeOver(id) {
    const kart = race && race.karts.find((k) => k.id === id);
    if (!kart) return;
    kart.isBot = true;
    if (!kart.finished) race.specs[id] = kartSpec({ ...roster.find((p) => p.id === id), isBot: true }, race.laps, lobby.speed);
  }

  function giveBack(id) {
    const kart = race && race.karts.find((k) => k.id === id);
    if (!kart) return;
    kart.isBot = false;
    if (!kart.finished) race.specs[id] = kartSpec(roster.find((p) => p.id === id), race.laps, lobby.speed);
  }

  function dropPlayer(id) {
    const i = lobby.players.findIndex((p) => p.id === id);
    if (i < 0) return;
    const [gone] = lobby.players.splice(i, 1);
    delete inputs[id];
    delete acks[id];
    held.delete(id);
    tokens.delete(id);
    takeOver(id);
    changed(gone.name + ' left');
  }

  // The connection dropped without a goodbye: keep the seat for HOLD seconds, a bot drives meanwhile.
  function holdSeat(id) {
    const player = lobby.players.find((p) => p.id === id);
    if (!player) return;
    if (!tokens.has(id)) return dropPlayer(id); // it cannot prove who it is, so it cannot come back
    player.away = true;
    held.set(id, clock);
    inputs[id] = cleanInput();
    takeOver(id);
    changed(player.name + ' lost connection');
  }

  function reseat(peerId, player) {
    for (const [p, id] of peers) if (id === player.id) peers.delete(p); // the old socket may not have timed out yet
    held.delete(player.id);
    delete player.away;
    peers.set(peerId, player.id);
    inputs[player.id] = cleanInput();
    giveBack(player.id);
    transport.send(peerId, { t: 'welcome', id: player.id, code, lobby });
    if (phase === 'lobby') transport.send(peerId, { t: 'toLobby' });
    else {
      transport.send(peerId, startMsg());
      transport.send(peerId, encodeSnap(race, [], acks));
    }
    changed(player.name + ' is back');
  }

  function onMessage(peerId, msg) {
    if (closed || !msg || typeof msg !== 'object' || Array.isArray(msg)) return;
    const id = peers.get(peerId);
    if (msg.t === 'hello') {
      if (id) return;
      const token = cleanToken(msg.token);
      const seat = token && lobby.players.find((p) => !p.isHost && p.id === msg.id && tokens.get(p.id) === token);
      if (seat && (!held.has(seat.id) || clock - held.get(seat.id) <= HOLD)) return reseat(peerId, seat);
      if (phase !== 'lobby') return transport.send(peerId, { t: 'busy' });
      if (lobby.locked) return transport.send(peerId, { t: 'locked' }); // the host closed the door
      if (humans().length >= MAX_PLAYERS) return transport.send(peerId, { t: 'full' });
      const player = { id: 'p' + nextPlayer++, ...cleanProfile(msg.profile), isHost: false, isBot: false };
      peers.set(peerId, player.id);
      if (token) tokens.set(player.id, token);
      inputs[player.id] = cleanInput();
      lobby.players.push(player);
      transport.send(peerId, { t: 'welcome', id: player.id, code, lobby });
      changed(player.name + ' joined');
    } else if (!id) {
      return;
    } else if (msg.t === 'profile' && phase === 'lobby') {
      const player = lobby.players.find((p) => p.id === id);
      Object.assign(player, cleanProfile(msg.patch, player));
      changed();
    } else if (msg.t === 'input') {
      cleanInput({ steer: msg.s, gas: msg.g, brake: msg.b, use: msg.u }, inputs[id]);
      if (Number.isFinite(msg.ts)) acks[id] = msg.ts; // a string here would be copied into every snapshot
    } else if (msg.t === 'bye') {
      peers.delete(peerId);
      dropPlayer(id);
    }
  }

  if (transport) {
    transport.onMessage(onMessage);
    transport.onLeave((peerId) => {
      const id = peers.get(peerId);
      peers.delete(peerId);
      if (id && !closed) holdSeat(id);
    });
  }

  function update(now) {
    // A gap this long means the tab was hidden: the race resumes where it stopped instead of catching up.
    const gap = lastNow === null ? 0 : (now - lastNow) / 1000;
    const dt = gap > LONG_GAP ? 0 : Math.min(MAX_CATCHUP, Math.max(0, gap));
    lastNow = now;
    clock += dt;
    for (const [id, at] of [...held]) if (clock - at > HOLD) dropPlayer(id);
    if (race && (phase === 'countdown' || phase === 'racing')) {
      acc += dt;
      while (acc >= TICK && race.phase !== 'finished') {
        smoother.mark(race.karts);
        stepRace(race, inputs, TICK);
        acc -= TICK;
        ticks++;
        for (const e of race.events) { pending.push(e); bus.emit('event', e); }
      }
      const moved = race.phase !== phase;
      if (moved && race.phase === 'finished') awardCup();
      if (transport && (moved || ticks >= snapEvery)) {
        say(encodeSnap(race, pending, acks));
        pending = [];
        ticks = 0;
      }
      view.time = race.time;
      // What is drawn: each kart part-way between its last two steps, so motion stays even when frames and steps drift apart.
      view.karts = smoother.blend(race.karts, race.phase === 'finished' ? 1 : acc / TICK);
      view.me = meKart ? view.karts[race.karts.indexOf(meKart)] : null;
      if (moved) setPhase(race.phase);
    }
    return view;
  }

  return {
    myId, code: code || '', isHost: true, link: 'ok',
    get lobby() { return lobby; },
    get phase() { return phase; },
    setProfile(patch) {
      if (phase !== 'lobby' || closed) return;
      Object.assign(lobby.players[0], cleanProfile(patch, lobby.players[0]));
      changed();
    },
    setOptions(patch = {}) {
      if (phase !== 'lobby' || closed) return;
      if (typeof patch.cup === 'boolean') {
        if (!patch.cup) { lobby.cup = null; cupBots = null; }
        else if (!lobby.cup) newCup();
        if (lobby.cup && !lobby.cup.done) setTrack(cupTrackId(lobby.cup));
      }
      if (patch.trackId !== undefined && !lobby.cup) setTrack(patch.trackId);
      if (patch.laps !== undefined) lobby.laps = Math.max(1, Math.min(9, Math.round(+patch.laps) || lobby.laps));
      if (SPEEDS.some((x) => x.id === patch.speed)) { lobby.speed = patch.speed; view.speed = patch.speed; }
      // a cup keeps one sky: it can change before the first race and after the last
      if (SKIES.some((x) => x.id === patch.sky) && !(lobby.cup && lobby.cup.round > 0 && !lobby.cup.done)) lobby.sky = patch.sky;
      if (typeof patch.bots === 'boolean') lobby.bots = patch.bots;
      if (typeof patch.locked === 'boolean') lobby.locked = patch.locked;
      changed();
    },
    start, toLobby, next,
    setInput(input) { cleanInput(input, inputs[myId]); },
    update,
    on: bus.on,
    close() {
      if (closed) return;
      closed = true;
      if (transport) {
        transport.broadcast({ t: 'closed', reason: 'The host left, so the race is over.' });
        transport.close();
      }
    },
  };
}

// ======================= guest =======================

async function joinSession({ code, profile, net }) {
  let conn = await openGuest(code, net);
  const bus = emitter();
  let myId = null, lobby = { players: [], trackId: trackById().id, laps: 3, speed: DEFAULT_SPEED, sky: DEFAULT_SKY, bots: true, cup: null, locked: false };
  let phase = 'lobby', closed = false;
  let linkState = 'ok'; // 'ok' | 'stalled' (the host went quiet) | 'reconnecting' (our connection dropped)
  let heard = null, lost = 0, resuming = false; // when we last heard the host; seconds of view time held back while frozen
  const token = makeToken(); // proves to the host that a rejoining connection is the same guest
  let myProfile = cleanProfile(profile);

  // Race state, rebuilt on every 'start'.
  let race = null; // { track, laps, ids, spec, meIdx, karts, boxes }
  let snaps = [], hazards = [];
  let offset = null; // host clock minus our clock, seconds
  let lastNow = null, lastSent = -Infinity, acc = 0;
  let predicting = false, oneWay = 0.05; // oneWay: estimated seconds from host to us
  const input = { steer: 0, gas: 0, brake: 0, use: 0 };
  let useLatch = 0; // a tap between two sends must still reach the host (its press, then its release)
  const view = { phase, time: 0, laps: 0, track: trackFor(lobby.trackId), karts: [], me: null, boxes: [], fruit: [], hazards, speed: DEFAULT_SPEED };

  const setPhase = (p) => { if (p !== phase) { phase = p; view.phase = p; bus.emit('phase', p); } };
  const setLink = (s) => { if (s !== linkState) { linkState = s; bus.emit('link', s); } };

  // Names and kit come from another device: keep known values only, and the laps in the host's range.
  const safeStart = (m) => ({ ...m, laps: Math.max(1, Math.min(9, Math.round(m.laps))), speed: cleanSpeed(m.speed), sky: cleanSky(m.sky), players: m.players.map((p) => ({ id: p.id, ...cleanProfile(p), isBot: p.isBot === true })) });

  function begin(m) {
    const track = trackFor(m.trackId, m.sky);
    const ids = m.players.map((p) => p.id);
    const meIdx = ids.indexOf(myId);
    const karts = m.players.map((p, i) => decorate(Object.assign(makeKart(p.id, i, track), { isBot: !!p.isBot }), p, myId));
    race = { track, laps: m.laps, speed: m.speed, ids, meIdx, karts, boxes: createBoxes(track), fruit: createFruit(track), spec: meIdx >= 0 ? kartSpec(m.players[meIdx], m.laps, m.speed) : null };
    snaps = []; hazards = []; offset = null; lastNow = null; lastSent = -Infinity; acc = 0; predicting = false; lost = 0; heard = null;
    Object.assign(view, { time: -COUNTDOWN, laps: m.laps, track, karts, me: karts[meIdx] || null, boxes: race.boxes, fruit: race.fruit, hazards, speed: m.speed });
    // Back in a race under way: stay in the phase we were in until the next snapshot says.
    if (!(resuming && (phase === 'countdown' || phase === 'racing'))) setPhase('countdown');
    resuming = false;
  }

  // Our own kart takes the host's answer, moved forward by the time it took to reach us.
  function adopt(kart, s, lead) {
    Object.assign(kart, s);
    kart.x += Math.sin(s.h) * s.v * lead;
    kart.z += Math.cos(s.h) * s.v * lead;
    kart.prog += s.v * lead;
    if (s.cut >= 0) kart.cutT += s.v * lead;
    for (const f of TIMERS) kart[f] = Math.max(0, s[f] - lead);
  }

  function reconcile(kart, s) {
    const lead = Math.min(0.25, oneWay);
    if (s.cut !== kart.cut || s.air > 0 !== kart.air > 0) return adopt(kart, s, lead); // took off, landed, or on a path: the host's word
    const ex = s.x + Math.sin(s.h) * s.v * lead, ez = s.z + Math.cos(s.h) * s.v * lead;
    if (Math.hypot(ex - kart.x, ez - kart.z) > SNAP_DIST) return adopt(kart, s, lead);
    kart.x += (ex - kart.x) * BLEND;
    kart.z += (ez - kart.z) * BLEND;
    kart.h += angleDiff(s.h, kart.h) * BLEND;
    kart.v += (s.v - kart.v) * BLEND;
    kart.prog += (s.prog + s.v * lead - kart.prog) * BLEND;
    // Slide and charge are predicted here like trick: only the charge is nudged toward the host's, and only while both agree on the slide.
    if (s.slide === kart.slide && s.slide !== 0) kart.charge += (s.charge - kart.charge) * BLEND;
    // The host decides everything that is not driving.
    kart.lap = s.lap; kart.place = s.place; kart.item = s.item; kart.rolling = s.rolling; kart.holding = s.holding; kart.help = s.help; kart.draft = s.draft; kart.fruit = s.fruit;
    kart.finished = s.finished; kart.finishTime = s.finishTime; kart.isBot = s.isBot;
    for (const f of TIMERS) kart[f] = Math.max(0, s[f] - lead);
  }

  function onSnap(m) {
    if (!race) return;
    const s = decodeSnap(m, race.ids);
    snaps.push(s);
    if (snaps.length > 30) snaps.shift();
    if (lastNow !== null) {
      const est = s.T - lastNow / 1000; // arrival time stands in for the send time
      offset = offset === null || Math.abs(est - offset) > 0.5 ? est : offset + (est - offset) * 0.1;
      const sent = s.acks[myId];
      if (sent !== undefined && lastNow >= sent && lastNow - sent < 2000) oneWay += ((lastNow - sent) / 2000 - oneWay) * 0.2;
    }
    for (let i = 0; i < race.boxes.length; i++) race.boxes[i].active = s.boxes[i] === '1';
    // A count that does not match this track means a confused host: keep what we have.
    if (typeof s.fruit === 'string' && s.fruit.length === race.fruit.length) for (let i = 0; i < race.fruit.length; i++) race.fruit[i].active = s.fruit[i] === '1';
    hazards = s.hazards;
    view.hazards = hazards;
    if (predicting) reconcile(race.karts[race.meIdx], s.karts[race.meIdx]);
    for (const e of s.events) bus.emit('event', e);
    // Listeners may read the view the moment the race ends, so make it final first.
    if (s.ph === 'finished') {
      race.karts.forEach((k, i) => Object.assign(k, s.karts[i]));
      view.time = s.T;
      predicting = false;
    }
    setPhase(s.ph);
  }

  function onMessage(m) {
    if (closed || !m || typeof m !== 'object' || Array.isArray(m)) return;
    heard = lastNow;
    if (linkState === 'stalled') { setLink('ok'); offset = null; lost = 0; } // snapshots resume where they stopped
    switch (m.t) {
      case 'lobby': { const next = cleanLobby(m.lobby, lobby); if (!next) break; lobby = next; bus.emit('lobby', cleanText(m.note, 80)); break; }
      case 'start': if (validStart(m)) begin(safeStart(m)); break;
      case 'snap': if (race && validSnap(m, race.karts.length)) onSnap(m); break;
      case 'toLobby': resuming = false; race = null; Object.assign(view, { karts: [], me: null, boxes: [], fruit: [], hazards: [] }); setPhase('lobby'); break;
      case 'closed': end(cleanText(m.reason, 80)); break;
    }
  }

  function end(reason) {
    if (closed) return;
    closed = true;
    conn.close();
    bus.emit('closed', reason || 'The host left, so the race is over.');
  }

  // A connection that was not shut on purpose: try to get the seat back.
  function onDrop(reason, final) {
    if (closed) return;
    if (final) end(reason);
    else rejoin();
  }

  // Say hello on `c` and wait for the host to let us in. Rejects with `final` set when asking again is pointless.
  function handshake(c) {
    return new Promise((resolve, reject) => {
      const fail = (msg, final) => { clearTimeout(timer); c.close(); reject(Object.assign(new Error(msg), { final })); };
      const timer = setTimeout(() => fail('Could not join the room.', false), JOIN_TIMEOUT);
      c.onClose((why) => fail(why, false));
      c.onMessage((m) => {
        if (!m || typeof m !== 'object') return;
        if (m.t === 'welcome') {
          const next = cleanLobby(m.lobby, lobby);
          if (!next || typeof m.id !== 'string') return fail('Could not join the room.', false); // not a real host
          clearTimeout(timer);
          if (closed) return c.close();
          const back = m.id === myId;
          if (myId !== null && !back) { // a new seat: whatever we were watching is over
            race = null; Object.assign(view, { karts: [], me: null, boxes: [], fruit: [], hazards: [] }); setPhase('lobby');
          }
          resuming = back;
          myId = m.id; lobby = next; conn = c;
          c.onMessage(onMessage); c.onClose(onDrop);
          resolve();
        } else if (m.t === 'full') fail('That room is full.', true);
        else if (m.t === 'busy') fail('That race has already started.', true);
        else if (m.t === 'locked') fail('That room is locked.', true);
      });
      c.send({ t: 'hello', profile: myProfile, id: myId || undefined, token });
    });
  }

  const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });

  // Join the same room again, with a little more patience each time, for up to REJOIN_MS.
  async function rejoin() {
    if (linkState === 'reconnecting') return;
    setLink('reconnecting');
    const until = Date.now() + (net.rejoinMs ?? REJOIN_MS);
    for (let n = 0; !closed && Date.now() < until; n++) {
      await sleep(Math.min(2000, (net.backoff ?? 250) * 2 ** n));
      if (closed) return;
      try {
        const c = await openGuest(code, net);
        if (closed) return c.close();
        await handshake(c);
        heard = null; offset = null; lost = 0;
        return setLink('ok');
      } catch (err) {
        if (err.final) return end(err.message);
        if (err.code === 'notfound') return end('The host left, so the race is over.');
      }
    }
    end('Lost the connection to the race.');
  }

  await handshake(conn);

  // Draw the world from snapshots, a little in the past, with our own kart predicted.
  function update(now) {
    const gap = lastNow === null ? 0 : now - lastNow;
    const dt = Math.min(MAX_CATCHUP, Math.max(0, gap / 1000));
    lastNow = now;
    if (gap > 1000) heard = now; // it was this tab that slept, not the host
    if (heard === null) heard = now;
    if (linkState === 'ok' && race && (phase === 'countdown' || phase === 'racing') && now - heard > STALL_MS) setLink('stalled');
    if (!race) return view;
    // Stalled or reconnecting: hold the view time (and our own kart) still instead of racing off alone.
    const frozen = linkState !== 'ok';
    if (frozen) lost += dt;
    const last = snaps[snaps.length - 1];
    if (offset === null) offset = (last ? last.T : -COUNTDOWN) - now / 1000;
    const clock = phase === 'finished' && last ? last.T : now / 1000 + offset - lost;
    view.time = clock;

    if (phase !== 'lobby' && now - lastSent >= INPUT_EVERY && phase !== 'finished') {
      lastSent = now;
      conn.send({ t: 'input', s: input.steer, g: input.gas, b: input.brake, u: input.use || useLatch, ts: Math.round(now) });
      useLatch = 0;
    }
    if (!last) return view;

    const me = race.meIdx >= 0 ? race.karts[race.meIdx] : null;
    const want = !!me && phase === 'racing' && clock >= 0 && !last.karts[race.meIdx].finished;
    if (want && !predicting) { adopt(me, last.karts[race.meIdx], Math.min(0.25, oneWay)); acc = 0; }
    predicting = want;
    if (predicting) {
      if (!frozen) acc += dt;
      while (acc >= TICK) { stepKart(me, input, race.track, race.spec, TICK); acc -= TICK; }
    }

    // Find the two snapshots around the moment we are drawing.
    const rt = phase === 'finished' ? last.T : Math.min(clock - INTERP_DELAY, last.T);
    let a = snaps[0], b = snaps[0];
    for (let i = snaps.length - 1; i >= 0; i--) {
      if (snaps[i].T <= rt) { a = snaps[i]; b = snaps[Math.min(i + 1, snaps.length - 1)]; break; }
    }
    const u = b.T > a.T ? Math.max(0, Math.min(1, (rt - a.T) / (b.T - a.T))) : 1;
    for (let i = 0; i < race.karts.length; i++) {
      if (predicting && i === race.meIdx) continue;
      const k = race.karts[i], ka = a.karts[i], kb = b.karts[i];
      Object.assign(k, kb);
      k.x = ka.x + (kb.x - ka.x) * u;
      k.z = ka.z + (kb.z - ka.z) * u;
      k.v = ka.v + (kb.v - ka.v) * u;
      k.steer = ka.steer + (kb.steer - ka.steer) * u;
      k.h = ka.h + angleDiff(kb.h, ka.h) * u;
    }
    // Hazards arrive at 20 Hz; ease the moving ones between the two snapshots.
    view.hazards = u >= 1 || a === b ? b.hazards : b.hazards.map((h) => {
      const p = a.hazards.find((o) => o.id === h.id);
      return p && (p.x !== h.x || p.z !== h.z) ? { ...h, x: p.x + (h.x - p.x) * u, z: p.z + (h.z - p.z) * u } : h;
    });
    return view;
  }

  return {
    get myId() { return myId; },
    code, isHost: false,
    get lobby() { return lobby; },
    get phase() { return phase; },
    get link() { return linkState; },
    setProfile(patch) { if (!closed) { myProfile = cleanProfile(patch, myProfile); conn.send({ t: 'profile', patch }); } },
    setOptions() {}, start() {}, toLobby() {}, next() {}, // only the host decides these
    cutLink() { if (conn.cut) conn.cut(); }, // test hook (local transport): the network fails
    setInput(i) {
      const wasUse = input.use;
      cleanInput(i, input);
      if (input.use && !wasUse) useLatch = 1;
    },
    update,
    on: bus.on,
    close() {
      if (closed) return;
      closed = true;
      conn.send({ t: 'bye' });
      conn.close();
    },
  };
}
