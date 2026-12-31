// Checks every track in src/tracks/index.js: `node tools/track-check.mjs [svg folder]`.
// Exits non-zero with a message per problem. With a folder it also writes a
// quick top-down SVG of each track there (road, start, pads, item rows,
// ramps, secret paths) so the shapes can be looked at.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TRACKS } from '../src/tracks/index.js';
import { buildTrack, pointAt, locate, lapDelta } from '../src/sim/track.js';
import { PHYS, FRUIT, ASSIST, SHORTCUT, SPRING, STREAM } from '../src/config.js';

const TUNNEL_STYLES = ['rock', 'falls', 'cave', 'ice'];
export const LIMITS = {
  minLap: 700, maxLap: 1800,
  minRadius: 16,
  apart: 6, // extra metres of clear ground between two parts of the road
  neighbour: 90, // centre line samples closer than this along the lap are neighbours
  gap: 25, // between boosts, item rows, ramps and the start line
  rampStraight: 120, // ramp: minimum radius over the ramp and 30 m after
  cutMin: 25, cutMax: 120,
  cutEnds: 50, // shortcut ends: minimum radius within 15 m
  cutClear: 3, // shortcut stays half-width + wallMargin + this from the centre line
  cutEdge: 12, // end stretches of the path not held to the clearance
  tunnelMin: 30, tunnelMax: 120, // tunnel length
  tunnelClear: 8, // nothing to aim for within this of a tunnel's ends
  fruitClear: 12, // fruit stays this far (along the lap) from ramps, item rows, pads and crossings
  rideLen: [25, 60], rideRadius: 60, rideEdge: 10, // ride: length, minimum road radius, and the margin around it checked
  rideLane: 2.5, // fruit and item rows keep this lateral gap from a ride's lane
  fruitLines: [7, 11], fruitN: [3, 5], // lines of fruit per track, and fruit per line
  springs: [0, 4], streams: [0, 3], // how many a track may have
  springClear: 12, // a spring stays this far (along the lap) from pads, item rows, ramps, crossings, other springs and fruit in its half
  springTunnel: 10, // and out of this much of each end of a tunnel
  streamLen: [40, 90], streamClear: 12, // stream: length, and its distance from ramps, springs, rides and crossings
};

// Radius of the bend at sample i, from the heading change over +-3 samples.
function radiusAt(track, i) {
  const { n, tx, tz } = track;
  const a = (i + n - 3) % n, b = (i + 3) % n;
  const turn = Math.abs(Math.atan2(tx[a] * tz[b] - tz[a] * tx[b], tx[a] * tx[b] + tz[a] * tz[b]));
  return turn < 1e-6 ? Infinity : 6 / turn;
}
function minRadiusOver(track, s0, s1) {
  let r = Infinity;
  for (let s = s0; s <= s1; s += 1) r = Math.min(r, radiusAt(track, pointAt(track, s).i));
  return r;
}
const tunnelsOf = (def, L) => (def.tunnels || []).flatMap((u, i) => [{ what: `tunnel ${i} start`, s: u.from * L }, { what: `tunnel ${i} end`, s: u.to * L }]);
// Distance along the lap from the stretch [s0, s0 + len] to s (0 inside it).
const stretchAway = (L, s0, len, s) => { const d = ((s - s0) % L + L) % L; return d <= len ? 0 : Math.min(d - len, L - d); };
const lapGap = (L, a, b) => { const d = Math.abs(a - b) % L; return Math.min(d, L - d); };

export function checkTrack(def) {
  const errors = [];
  const track = buildTrack(def);
  const L = track.length, half = track.half;
  const info = { id: def.id, name: def.name, length: L, minRadius: Infinity, saved: [] };
  const err = (m) => errors.push(`${def.id}: ${m}`);

  if (!(L >= LIMITS.minLap && L <= LIMITS.maxLap)) err(`lap is ${L.toFixed(0)} m, want ${LIMITS.minLap} to ${LIMITS.maxLap}`);
  if (!(def.width >= 14 && def.width <= 20)) err(`width ${def.width} is outside 14 to 20`);

  let worst = 0;
  for (let i = 0; i < track.n; i++) {
    const r = radiusAt(track, i);
    if (r < info.minRadius) (info.minRadius = r), (worst = track.dist[i]);
  }
  if (info.minRadius < LIMITS.minRadius) err(`turn radius ${info.minRadius.toFixed(1)} m at ${worst.toFixed(0)} m is under ${LIMITS.minRadius} m`);

  // The road stays clear of itself.
  const need = def.width + 2 * PHYS.wallMargin + LIMITS.apart;
  let close = Infinity, ca = 0, cb = 0;
  const idx = [];
  for (let i = 0; i < track.n; i += 2) idx.push(i);
  for (let ai = 0; ai < idx.length; ai++) {
    for (let bi = ai + 1; bi < idx.length; bi++) {
      const a = idx[ai], b = idx[bi];
      if (lapGap(L, track.dist[a], track.dist[b]) < LIMITS.neighbour) continue;
      const d = Math.hypot(track.px[a] - track.px[b], track.pz[a] - track.pz[b]);
      if (d < close) (close = d), (ca = track.dist[a]), (cb = track.dist[b]);
    }
  }
  info.closest = close;
  if (close < need) err(`road comes within ${close.toFixed(1)} m of itself (at ${ca.toFixed(0)} m and ${cb.toFixed(0)} m), want ${need} m`);

  // Pads, item rows and ramps are spread out and clear of the start line.
  const things = [];
  (def.boosts || []).forEach((b, k) => things.push({ what: `boost ${k}`, s: b.at * L }));
  (def.itemRows || []).forEach((at, k) => things.push({ what: `item row ${k}`, s: at * L }));
  (def.ramps || []).forEach((r, k) => things.push({ what: `ramp ${k}`, s: r.at * L }));
  (def.crossings || []).forEach((c, k) => things.push({ what: `crossing ${k}`, s: c.at * L }));
  for (const t of things) if (lapGap(L, t.s, 0) < LIMITS.gap) err(`${t.what} at ${t.s.toFixed(0)} m is within ${LIMITS.gap} m of the start line`);
  for (let a = 0; a < things.length; a++) for (let b = a + 1; b < things.length; b++) {
    const g = lapGap(L, things[a].s, things[b].s);
    if (g < LIMITS.gap) err(`${things[a].what} and ${things[b].what} are ${g.toFixed(0)} m apart, want ${LIMITS.gap} m`);
  }

  (def.ramps || []).forEach((r, k) => {
    const s = r.at * L, rad = minRadiusOver(track, s - 5, s + 30);
    if (rad < LIMITS.rampStraight) err(`ramp ${k} at ${s.toFixed(0)} m is on a bend (radius ${rad.toFixed(0)} m, want ${LIMITS.rampStraight}+)`);
  });

  (def.shortcuts || []).forEach((_, k) => {
    const c = track.cuts[k], tag = `shortcut ${k}`;
    info.saved.push(c.saved);
    if (!(c.saved >= LIMITS.cutMin && c.saved <= LIMITS.cutMax)) err(`${tag} saves ${c.saved.toFixed(0)} m, want ${LIMITS.cutMin} to ${LIMITS.cutMax}`);
    for (const [end, s, r] of [['entrance', c.from, 15], ['exit', c.to, 15], ['merge', c.out, 5]]) { // merge: where the curve hands the kart back
      const rad = minRadiusOver(track, s - r, s + r);
      if (rad < LIMITS.cutEnds) err(`${tag} ${end} at ${s.toFixed(0)} m is on a sharp bend (radius ${rad.toFixed(0)} m, want ${LIMITS.cutEnds}+)`);
    }
    const clear = half + PHYS.wallMargin + LIMITS.cutClear;
    let worstD = Infinity, worstAt = 0;
    for (let m = LIMITS.cutEdge; m <= c.line; m += 1) { // the straight part: the curve at its end is meant to reach the road
      const x = c.ax + (c.bx - c.ax) * (m / c.line), z = c.az + (c.bz - c.az) * (m / c.line);
      for (let i = 0; i < track.n; i++) {
        const d = Math.hypot(x - track.px[i], z - track.pz[i]);
        if (d < worstD) (worstD = d), (worstAt = m);
      }
    }
    if (worstD < clear) err(`${tag} passes ${worstD.toFixed(1)} m from the road centre line (${worstAt.toFixed(0)} m along it), want ${clear} m`);
  });
  // Fruit: 7 to 11 lines of 3 to 5, in lanes guided steering can reach, clear of the other things on the road.
  const lines = def.fruit || [];
  if (lines.length < LIMITS.fruitLines[0] || lines.length > LIMITS.fruitLines[1]) err(`${lines.length} lines of fruit, want ${LIMITS.fruitLines.join(' to ')}`);
  const fruitAt = [];
  lines.forEach((f, k) => {
    if (!(f.n >= LIMITS.fruitN[0] && f.n <= LIMITS.fruitN[1] && Number.isInteger(f.n))) err(`fruit line ${k} has ${f.n} fruit, want ${LIMITS.fruitN.join(' to ')}`);
    if (!(Math.abs(f.lane) <= ASSIST.laneLimit)) err(`fruit line ${k} is in lane ${f.lane}, guided steering reaches ${ASSIST.laneLimit}`);
    if (!(f.at >= 0 && f.at < 1)) err(`fruit line ${k} starts at ${f.at}, want 0 up to 1`);
    for (let i = 0; i < f.n; i++) fruitAt.push({ what: `fruit line ${k} (fruit ${i})`, line: k, s: (f.at * L + i * FRUIT.gap) % L });
  });
  for (const f of fruitAt) {
    for (const t of [...things, { what: 'the start line', s: 0 }]) {
      const g = lapGap(L, f.s, t.s);
      if (g < LIMITS.fruitClear) err(`${f.what} is ${g.toFixed(0)} m from ${t.what}, want ${LIMITS.fruitClear} m`);
    }
  }
  for (let a = 0; a < fruitAt.length; a++) for (let b = a + 1; b < fruitAt.length; b++) {
    if (fruitAt[a].line !== fruitAt[b].line && lapGap(L, fruitAt[a].s, fruitAt[b].s) < FRUIT.gap) err(`${fruitAt[a].what} and ${fruitAt[b].what} are closer than ${FRUIT.gap} m`);
  }
  // Rides (vines and logs): a sensible lane and length, on a straight, clear of ramps, crossings, tunnels, secret paths and each other,
  // and no fruit or item row in the ride's own lane while it lasts.
  const rides = def.rides || [];
  rides.forEach((r, k) => {
    const tag = `ride ${k}`, s0 = r.at * L, s1 = s0 + r.len;
    if (!['vine', 'log'].includes(r.kind)) err(`${tag} has kind ${r.kind}, want vine or log`);
    if (!(Math.abs(r.lane) <= ASSIST.laneLimit)) err(`${tag} is in lane ${r.lane}, guided steering reaches ${ASSIST.laneLimit}`);
    if (!(r.len >= LIMITS.rideLen[0] && r.len <= LIMITS.rideLen[1])) err(`${tag} is ${r.len} m long, want ${LIMITS.rideLen.join(' to ')}`);
    const rad = minRadiusOver(track, s0 - LIMITS.rideEdge, s1 + LIMITS.rideEdge);
    if (rad < LIMITS.rideRadius) err(`${tag} at ${s0.toFixed(0)} m is on a bend (radius ${rad.toFixed(0)} m, want ${LIMITS.rideRadius}+)`);
    const away = (s) => stretchAway(L, s0, r.len, s);
    const marks = [...things.filter((t) => /^(ramp|crossing)/.test(t.what)), { what: 'the start line', s: 0 }, ...tunnelsOf(def, L), ...track.cuts.flatMap((c, i) => [c.from, c.join, c.out].map((s, e) => ({ what: `shortcut ${i} ${['entrance', 'join', 'out'][e]}`, s })))];
    for (const m of marks) if (away(m.s) < LIMITS.gap) err(`${tag} (${s0.toFixed(0)} m to ${s1.toFixed(0)} m) is within ${LIMITS.gap} m of ${m.what} at ${m.s.toFixed(0)} m`);
    rides.forEach((o, j) => {
      if (j > k && Math.min(away(o.at * L), away(o.at * L + o.len), stretchAway(L, o.at * L, o.len, s0), stretchAway(L, o.at * L, o.len, s1)) < LIMITS.gap) err(`${tag} and ride ${j} are within ${LIMITS.gap} m of each other`);
    });
    for (const f of fruitAt) if (away(f.s) === 0 && Math.abs(def.fruit[f.line].lane - r.lane) * half < LIMITS.rideLane) err(`${f.what} sits on ${tag}`);
    (def.itemRows || []).forEach((at, j) => { if (away(at * L) === 0) err(`item row ${j} is inside ${tag}`); });
  });
  // Springs and streams. "Same half": on the same side of the road, or close enough across it to overlap.
  const sameHalf = (a, b, width) => a * b > 0 || Math.abs(a - b) * half < width;
  const springs = def.springs || [], streams = def.streams || [];
  for (const [name, list] of [['springs', springs], ['streams', streams]]) {
    if (list.length > LIMITS[name][1]) err(`${list.length} ${name}, want ${LIMITS[name].join(' to ')}`);
  }
  springs.forEach((q, k) => {
    const s = q.at * L, tag = `spring ${k}`;
    if (!(q.at >= 0 && q.at < 1)) err(`${tag} is at ${q.at}, want 0 up to 1`);
    if (!(Math.abs(q.lane) <= ASSIST.laneLimit)) err(`${tag} is in lane ${q.lane}, guided steering reaches ${ASSIST.laneLimit}`);
    const near = [
      ...things.filter((t) => /^(boost|item row|ramp|crossing)/.test(t.what)),
      ...springs.map((o, j) => ({ what: `spring ${j}`, s: o.at * L })).slice(k + 1),
      ...fruitAt.filter((f) => sameHalf(q.lane, def.fruit[f.line].lane, SPRING.halfWidth)),
    ];
    for (const t of near) {
      const g = lapGap(L, s, t.s);
      if (g < LIMITS.springClear) err(`${tag} is ${g.toFixed(0)} m from ${t.what}, want ${LIMITS.springClear} m`);
    }
    (def.tunnels || []).forEach((u, j) => {
      const len = lapGap(L, u.from * L, u.to * L), d = ((s - u.from * L) % L + L) % L;
      if (d <= len && Math.min(d, len - d) < LIMITS.springTunnel) err(`${tag} is within ${LIMITS.springTunnel} m of an end inside tunnel ${j}`);
    });
    rides.forEach((r, j) => { if (stretchAway(L, r.at * L, r.len, s) === 0) err(`${tag} is inside ride ${j}`); });
    track.cuts.forEach((c, j) => { if (lapGap(L, s, c.from) <= SHORTCUT.mouth) err(`${tag} is in the entrance of shortcut ${j}`); });
    const rad = minRadiusOver(track, s - 5, s + 30);
    if (rad < LIMITS.rampStraight) err(`${tag} at ${s.toFixed(0)} m is on a bend (radius ${rad.toFixed(0)} m, want ${LIMITS.rampStraight}+)`);
  });
  streams.forEach((u, k) => {
    const tag = `stream ${k}`, s0 = u.from * L, len = (u.to - u.from) * L;
    if (!(Math.abs(u.lane) <= ASSIST.laneLimit)) err(`${tag} is in lane ${u.lane}, guided steering reaches ${ASSIST.laneLimit}`);
    if (!(u.from >= 0 && u.to <= 1 && u.to > u.from)) return err(`${tag} (from ${u.from} to ${u.to}) crosses the start line`);
    if (!(len >= LIMITS.streamLen[0] && len <= LIMITS.streamLen[1])) err(`${tag} is ${len.toFixed(0)} m long, want ${LIMITS.streamLen.join(' to ')}`);
    const away = (s) => stretchAway(L, s0, len, s);
    const marks = [
      ...things.filter((t) => /^(ramp|crossing)/.test(t.what)).map((t) => ({ what: t.what, d: away(t.s) })),
      ...springs.map((q, j) => ({ what: `spring ${j}`, d: away(q.at * L) })),
      ...rides.map((r, j) => ({ what: `ride ${j}`, d: Math.min(away(r.at * L), away(r.at * L + r.len), stretchAway(L, r.at * L, r.len, s0), stretchAway(L, r.at * L, r.len, s0 + len)) })),
    ];
    for (const m of marks) if (m.d < LIMITS.streamClear) err(`${tag} is ${m.d.toFixed(0)} m from ${m.what}, want ${LIMITS.streamClear} m`);
    track.cuts.forEach((c, j) => { if (u.lane * c.side > 0 && away(c.from) <= SHORTCUT.mouth) err(`${tag} runs over the entrance of shortcut ${j}`); });
    (def.boosts || []).forEach((b, j) => { if (away(b.at * L) === 0 && sameHalf(u.lane, b.lane, STREAM.halfWidth)) err(`boost ${j} sits inside ${tag}`); });
    for (const f of fruitAt) if (away(f.s) === 0 && sameHalf(u.lane, def.fruit[f.line].lane, STREAM.halfWidth)) err(`${f.what} sits inside ${tag}`);
  });
  // Animal crossings stay clear of secret path ends, so a herd never stands in a mouth.
  (def.crossings || []).forEach((x, k) => {
    for (const c of track.cuts) for (const e of [c.from, c.join, c.out]) {
      const g = lapGap(L, x.at * L, e);
      if (g < LIMITS.gap) err(`crossing ${k} is ${g.toFixed(0)} m from a secret path end, want ${LIMITS.gap} m`);
    }
  });

  // Tunnels: a sensible length, and nothing to aim for inside or right at the mouths
  // (start line, pads, item rows, ramps, crossings, secret path ends).
  (def.tunnels || []).forEach((u, k) => {
    const s0 = u.from * L, len = lapGap(L, s0, u.to * L);
    if (!TUNNEL_STYLES.includes(u.style)) err(`tunnel ${k} has style ${u.style}, want one of ${TUNNEL_STYLES.join(', ')}`);
    if (len < LIMITS.tunnelMin || len > LIMITS.tunnelMax) err(`tunnel ${k} is ${len.toFixed(0)} m long, want ${LIMITS.tunnelMin} to ${LIMITS.tunnelMax}`);
    const inside = (s) => { const d = ((s - s0) % L + L) % L; return d > L - LIMITS.tunnelClear || d < len + LIMITS.tunnelClear; };
    const marks = [...things, { what: 'the start line', s: 0 }, ...track.cuts.flatMap((c, i) => [{ what: `shortcut ${i} entrance`, s: c.from }, { what: `shortcut ${i} exit`, s: c.join }])];
    for (const m of marks) if (inside(m.s)) err(`tunnel ${k} (${s0.toFixed(0)} m to ${(s0 + len).toFixed(0)} m) has ${m.what} at ${m.s.toFixed(0)} m inside or within ${LIMITS.tunnelClear} m of it`);
  });
  return { errors, info, track };
}

export function checkAll(tracks = TRACKS) {
  const results = tracks.map(checkTrack);
  return { errors: results.flatMap((r) => r.errors), results };
}

function svgOf(track) {
  const { def, n, px, pz, half } = track;
  const xs = Array.from(px), zs = Array.from(pz);
  const x0 = Math.min(...xs) - 40, x1 = Math.max(...xs) + 40, z0 = Math.min(...zs) - 40, z1 = Math.max(...zs) + 40;
  const pt = (x, z) => `${(x - x0).toFixed(1)},${(z1 - z).toFixed(1)}`;
  const edge = (lat) => {
    let d = '';
    for (let i = 0; i < n; i++) { const p = pointAt(track, track.dist[i], lat); d += (i ? 'L' : 'M') + pt(p.x, p.z); }
    return d + 'Z';
  };
  const parts = [];
  const line = (lat, col) => parts.push(`<path d="${edge(lat)}" fill="none" stroke="${col}" stroke-width="0.8"/>`);
  let centre = '';
  for (let i = 0; i < n; i++) centre += (i ? 'L' : 'M') + pt(px[i], pz[i]);
  parts.push(`<path d="${centre}Z" fill="none" stroke="#c9b48a" stroke-width="${half * 2}" stroke-linejoin="round"/>`);
  line(half, '#444'); line(-half, '#444');
  const L = track.length;
  const dot = (s, lat, col, r, label) => { const p = pointAt(track, s, lat); parts.push(`<circle cx="${(p.x - x0).toFixed(1)}" cy="${(z1 - p.z).toFixed(1)}" r="${r}" fill="${col}"><title>${label}</title></circle>`); };
  (def.itemRows || []).forEach((at) => [-0.75, -0.25, 0.25, 0.75].forEach((f) => dot(at * L, f * half, '#e0a000', 1.6, 'item')));
  (def.boosts || []).forEach((b) => dot(b.at * L, b.lane * half, '#1aa3ff', 3, 'boost'));
  track.ramps.forEach((r) => {
    const a = pointAt(track, r.s, half), b = pointAt(track, r.s, -half);
    parts.push(`<line x1="${(a.x - x0).toFixed(1)}" y1="${(z1 - a.z).toFixed(1)}" x2="${(b.x - x0).toFixed(1)}" y2="${(z1 - b.z).toFixed(1)}" stroke="#d6249f" stroke-width="4"/>`);
  });
  track.cuts.forEach((c) => parts.push(`<polyline points="${[[c.ax, c.az], ...c.bend].map((p) => `${(p[0] - x0).toFixed(1)},${(z1 - p[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="#1a8a2a" stroke-width="3" stroke-dasharray="6 3"/>`));
  const a = pointAt(track, 0, half), b = pointAt(track, 0, -half);
  parts.push(`<line x1="${(a.x - x0).toFixed(1)}" y1="${(z1 - a.z).toFixed(1)}" x2="${(b.x - x0).toFixed(1)}" y2="${(z1 - b.z).toFixed(1)}" stroke="#000" stroke-width="4"/>`);
  parts.push(`<text x="10" y="24" font-size="11" font-family="sans-serif">${def.name} (${L.toFixed(0)} m)  blue=boost  gold=items  pink=ramp  green=secret path</text>`);
  const w = x1 - x0, h = z1 - z0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(0)} ${h.toFixed(0)}" width="${(w * 1.4).toFixed(0)}" height="${(h * 1.4).toFixed(0)}"><rect width="100%" height="100%" fill="#f4efe2"/>${parts.join('')}</svg>`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { errors, results } = checkAll();
  const f = (v, d = 0) => v.toFixed(d);
  console.log('track'.padEnd(16) + 'length  min radius  closest  secret paths (metres saved)');
  for (const { info } of results) {
    console.log(info.id.padEnd(16) + `${f(info.length).padStart(6)}  ${f(info.minRadius, 1).padStart(10)}  ${f(info.closest).padStart(7)}  ${info.saved.map((s) => f(s)).join(', ') || 'none'}`);
  }
  if (process.argv[2]) {
    mkdirSync(process.argv[2], { recursive: true });
    for (const { info, track } of results) writeFileSync(join(process.argv[2], info.id + '.svg'), svgOf(track));
    console.log(`SVGs written to ${process.argv[2]}`);
  }
  if (errors.length) { console.error('\nProblems:\n' + errors.map((e) => '  ' + e).join('\n')); process.exit(1); }
  console.log('\nAll tracks pass.');
}
