// A session wraps the race for the rest of the app. Solo play is a host nobody joined.
// The host runs the sim and sends snapshots; guests send input, draw other karts a
// moment in the past, and predict their own kart so the wheel feels instant.
// Message kinds are listed in protocol.js.
import { TICK, SNAP_HZ, MAX_PLAYERS, COUNTDOWN, RACERS, KARTS } from '../config.js';
import { buildTrack } from '../sim/track.js';
import { createRace, stepRace } from '../sim/race.js';
import { createBoxes } from '../sim/items.js';
import { kartSpec, makeKart, stepKart } from '../sim/kart.js';
import { trackById } from '../tracks/index.js';
import { openHost, openGuest } from './transport.js';
import { makeRoomCode, normalizeCode, cleanProfile, cleanInput, encodeSnap, decodeSnap } from './protocol.js';

const MAX_CATCHUP = 0.25; // seconds of sim a single frame may run (a hidden tab must not spiral)
const INTERP_DELAY = 0.1; // other karts are drawn this far in the past
const INPUT_EVERY = 1000 / 30; // ms between a guest's input messages
const SNAP_DIST = 5; // metres of error past which a guest snaps to the host
const BLEND = 0.2; // share of the remaining error removed per snapshot
const JOIN_TIMEOUT = 8000;
const TIMERS = ['boost', 'bubble', 'comet', 'spin', 'slow', 'air']; // effect timers the host sends


const tracks = new Map(); // built tracks are shared and never change
function trackFor(id) {
  const def = trackById(id);
  if (!tracks.has(def.id)) tracks.set(def.id, buildTrack(def));
  return tracks.get(def.id);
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
    trackId: first.id, laps: first.laps || 3, bots: true,
  };
  let phase = 'lobby', closed = false;
  let race = null, roster = [], meKart = null;
  let acc = 0, lastNow = null, ticks = 0, pending = [];
  let nextPlayer = 1;
  const peers = new Map(); // transport address -> player id
  const inputs = { [myId]: cleanInput() };
  const acks = {}; // player id -> timestamp of its newest input
  const snapEvery = Math.max(1, Math.round(1 / (TICK * SNAP_HZ))); // sim ticks per snapshot
  const view = { phase, time: 0, laps: lobby.laps, track: trackFor(lobby.trackId), karts: [], me: null, boxes: [], hazards: [] };

  const say = (msg) => transport && transport.broadcast(msg);
  const humans = () => lobby.players.filter((p) => !p.isBot);
  const changed = (note) => { say({ t: 'lobby', lobby, note }); bus.emit('lobby', note); };
  const setPhase = (p) => { phase = p; view.phase = p; bus.emit('phase', p); };

  function addBots(players) {
    const usedR = new Set(players.map((p) => p.racer)), usedK = new Set(players.map((p) => p.kart));
    for (let i = 0; players.length < MAX_PLAYERS; i++) {
      const racer = (RACERS.find((r) => !usedR.has(r.id)) || RACERS[i % RACERS.length]).id;
      const kart = (KARTS.find((k) => !usedK.has(k.id)) || KARTS[i % KARTS.length]).id;
      usedR.add(racer); usedK.add(kart);
      players.push({ id: 'bot' + (i + 1), name: RACERS.find((r) => r.id === racer).name, racer, kart, assist: true, autoGas: true, isBot: true });
    }
  }

  function start() {
    if (phase !== 'lobby' || closed) return;
    const track = trackFor(lobby.trackId);
    roster = lobby.players.map(({ id, name, racer, kart, assist, autoGas }) => ({ id, name, racer, kart, assist, autoGas, isBot: false }));
    if (lobby.bots) addBots(roster);
    race = createRace(track, roster, { laps: lobby.laps, seed: (Math.random() * 2 ** 32) >>> 0 });
    race.karts.forEach((k, i) => decorate(k, roster[i], myId));
    meKart = race.karts.find((k) => k.id === myId) || null;
    Object.assign(view, { time: race.time, laps: race.laps, track, karts: race.karts, me: meKart, boxes: race.boxes, hazards: race.hazards });
    acc = 0; lastNow = null; ticks = 0; pending = [];
    say({ t: 'start', trackId: lobby.trackId, laps: lobby.laps, players: roster });
    setPhase('countdown');
  }

  function toLobby() {
    if (phase === 'lobby' || closed) return;
    race = null; meKart = null; roster = [];
    Object.assign(view, { time: 0, karts: [], me: null, boxes: [], hazards: [] });
    say({ t: 'toLobby' });
    setPhase('lobby');
    changed();
  }

  // A guest who leaves mid-race hands the wheel to a bot.
  function dropPlayer(id) {
    const i = lobby.players.findIndex((p) => p.id === id);
    if (i < 0) return;
    const [gone] = lobby.players.splice(i, 1);
    delete inputs[id];
    const kart = race && race.karts.find((k) => k.id === id);
    if (kart) {
      kart.isBot = true;
      if (!kart.finished) race.specs[id] = kartSpec({ ...roster.find((p) => p.id === id), isBot: true }, race.laps);
    }
    changed(gone.name + ' left');
  }

  function onMessage(peerId, msg) {
    if (closed || !msg) return;
    const id = peers.get(peerId);
    if (msg.t === 'hello') {
      if (id) return;
      if (phase !== 'lobby') return transport.send(peerId, { t: 'busy' });
      if (humans().length >= MAX_PLAYERS) return transport.send(peerId, { t: 'full' });
      const player = { id: 'p' + nextPlayer++, ...cleanProfile(msg.profile), isHost: false, isBot: false };
      peers.set(peerId, player.id);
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
      acks[id] = msg.ts;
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
      if (id && !closed) dropPlayer(id);
    });
  }

  function update(now) {
    if (race && (phase === 'countdown' || phase === 'racing')) {
      if (lastNow !== null) acc += Math.min(MAX_CATCHUP, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      while (acc >= TICK && race.phase !== 'finished') {
        stepRace(race, inputs, TICK);
        acc -= TICK;
        ticks++;
        for (const e of race.events) { pending.push(e); bus.emit('event', e); }
      }
      const moved = race.phase !== phase;
      if (transport && (moved || ticks >= snapEvery)) {
        say(encodeSnap(race, pending, acks));
        pending = [];
        ticks = 0;
      }
      view.time = race.time;
      if (moved) setPhase(race.phase);
    }
    return view;
  }

  return {
    myId, code: code || '', isHost: true,
    get lobby() { return lobby; },
    get phase() { return phase; },
    setProfile(patch) {
      if (phase !== 'lobby' || closed) return;
      Object.assign(lobby.players[0], cleanProfile(patch, lobby.players[0]));
      changed();
    },
    setOptions(patch = {}) {
      if (phase !== 'lobby' || closed) return;
      if (patch.trackId !== undefined) {
        const def = trackById(patch.trackId);
        lobby.trackId = def.id;
        lobby.laps = def.laps || 3;
        view.track = trackFor(def.id);
      }
      if (patch.laps !== undefined) lobby.laps = Math.max(1, Math.min(9, Math.round(+patch.laps) || lobby.laps));
      if (typeof patch.bots === 'boolean') lobby.bots = patch.bots;
      changed();
    },
    start, toLobby,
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
  const link = await openGuest(code, net);
  const bus = emitter();
  let myId = null, lobby = { players: [], trackId: trackById().id, laps: 3, bots: true };
  let phase = 'lobby', closed = false;

  // Race state, rebuilt on every 'start'.
  let race = null; // { track, laps, ids, spec, meIdx, karts, boxes }
  let snaps = [], hazards = [];
  let offset = null; // host clock minus our clock, seconds
  let lastNow = null, lastSent = -Infinity, acc = 0;
  let predicting = false, oneWay = 0.05; // oneWay: estimated seconds from host to us
  const input = { steer: 0, gas: 0, brake: 0, use: 0 };
  let useLatch = 0; // a tap between two sends must still reach the host (its press, then its release)
  const view = { phase, time: 0, laps: 0, track: trackFor(lobby.trackId), karts: [], me: null, boxes: [], hazards };

  const setPhase = (p) => { if (p !== phase) { phase = p; view.phase = p; bus.emit('phase', p); } };

  function begin(m) {
    const track = trackFor(m.trackId);
    const ids = m.players.map((p) => p.id);
    const meIdx = ids.indexOf(myId);
    const karts = m.players.map((p, i) => decorate(Object.assign(makeKart(p.id, i, track), { isBot: !!p.isBot }), p, myId));
    race = { track, laps: m.laps, ids, meIdx, karts, boxes: createBoxes(track), spec: meIdx >= 0 ? kartSpec(m.players[meIdx], m.laps) : null };
    snaps = []; hazards = []; offset = null; lastNow = null; lastSent = -Infinity; acc = 0; predicting = false;
    Object.assign(view, { time: -COUNTDOWN, laps: m.laps, track, karts, me: karts[meIdx] || null, boxes: race.boxes, hazards });
    setPhase('countdown');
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
    // The host decides everything that is not driving.
    kart.lap = s.lap; kart.place = s.place; kart.item = s.item; kart.rolling = s.rolling; kart.holding = s.holding; kart.help = s.help;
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
    if (closed || !m) return;
    switch (m.t) {
      case 'lobby': lobby = m.lobby; bus.emit('lobby', m.note); break;
      case 'start': begin(m); break;
      case 'snap': onSnap(m); break;
      case 'toLobby': race = null; Object.assign(view, { karts: [], me: null, boxes: [], hazards: [] }); setPhase('lobby'); break;
      case 'closed': end(m.reason); break;
    }
  }

  function end(reason) {
    if (closed) return;
    closed = true;
    link.close();
    bus.emit('closed', reason || 'The host left, so the race is over.');
  }

  // Wait for the host to let us in.
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { link.close(); reject(new Error('Could not join the room.')); }, JOIN_TIMEOUT);
    const refuse = (msg) => { clearTimeout(timer); link.close(); reject(new Error(msg)); };
    link.onClose((why) => refuse(why));
    link.onMessage((m) => {
      if (m.t === 'welcome') { clearTimeout(timer); myId = m.id; lobby = m.lobby; resolve(); }
      else if (m.t === 'full') refuse('That room is full.');
      else if (m.t === 'busy') refuse('That race has already started.');
    });
    link.send({ t: 'hello', profile: cleanProfile(profile) });
  });
  link.onMessage(onMessage);
  link.onClose(end);

  // Draw the world from snapshots, a little in the past, with our own kart predicted.
  function update(now) {
    const dt = lastNow === null ? 0 : Math.min(MAX_CATCHUP, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    if (!race) return view;
    const last = snaps[snaps.length - 1];
    if (offset === null) offset = (last ? last.T : -COUNTDOWN) - now / 1000;
    const clock = phase === 'finished' && last ? last.T : now / 1000 + offset;
    view.time = clock;

    if (phase !== 'lobby' && now - lastSent >= INPUT_EVERY && phase !== 'finished') {
      lastSent = now;
      link.send({ t: 'input', s: input.steer, g: input.gas, b: input.brake, u: input.use || useLatch, ts: Math.round(now) });
      useLatch = 0;
    }
    if (!last) return view;

    const me = race.meIdx >= 0 ? race.karts[race.meIdx] : null;
    const want = !!me && phase === 'racing' && clock >= 0 && !last.karts[race.meIdx].finished;
    if (want && !predicting) { adopt(me, last.karts[race.meIdx], Math.min(0.25, oneWay)); acc = 0; }
    predicting = want;
    if (predicting) {
      acc += dt;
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
    setProfile(patch) { if (!closed) link.send({ t: 'profile', patch }); },
    setOptions() {}, start() {}, toLobby() {}, // only the host decides these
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
      link.send({ t: 'bye' });
      link.close();
    },
  };
}
