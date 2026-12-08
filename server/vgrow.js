// Generation 12: villages grow. When a baby villager is born and the village has no free bed for it, a new house is built (clearing trees and levelling the ground if it has to, never over water,
// never over somebody else's building, and only where the ground is level enough to make sense), and a road is laid from its door to the nearest road. Every second new house, a new trade building
// goes up as well, and its worker moves in. Houses, trade buildings and roads never overwrite one another (or the village that was generated with the world).
// The state (what was built and where) is kept in room.vstate[village key] and saved with the world; the blocks themselves are ordinary edits.
import { B, CH, isSolid, isWater, isPlant, isLeaf, isLava, LOG_IDS } from '../public/shared/world.js';
import { Build, buildHouse, buildShed, buildStall, vmats } from '../public/shared/structures.js';
import { blockAt, setEdit, claimAt, touchClaim } from './world.js';
import { newContainer } from './inventory.js';
import { lootFor } from './ships.js';
import { broadcast, send } from './net.js';
import { spawnMob } from './ents.js';

const rnd = Math.random, fl = Math.floor;
const MAX_HOUSES = 24, MAX_SHOPS = 8;
const BUILD_GAP_MS = 10 * 60 * 1000; // a village builds at most once every ten minutes (a baby born in between waits for the next birth to get a house)
const SHOPS = [['mason', 11], ['jeweler', 9], ['tanner', 10], ['stall', 4], ['butcher', 2], ['smithy', 1], ['mason', 11], ['jeweler', 9]];
const NATURAL = new Set([B.GRASS, B.DIRT, B.SAND, B.STONE, B.GRAVEL, B.SANDSTONE, B.SNOW, B.PACKED_SNOW, B.DEEPSLATE, B.COAL, B.IRON, B.ROAD, B.FARMLAND, B.FARMLAND_WET]);
const isLog = (id) => LOG_IDS.includes(id) || id === B.BANANA_LOG || id === B.PINE_LOG || id === B.JUNGLE_LOG;
const soft = (id) => id === 0 || isPlant(id) || isLeaf(id) || (id >= 55 && id <= 75) || id === B.COBWEB; // grass, flowers, leaves and snow layers can simply be cleared
const key = (x, z) => `${x},${z}`;
const stOf = (room, V) => ((room.vstate ||= {})[V.key] ||= { houses: [], shops: [], roads: [] });
export const bedsOf = (room, V) => (V.beds || 0) + 2 * stOf(room, V).houses.length;
export const villagersOf = (room, V) => { let n = 0; for (const m of room.mobs.values()) if (m.type === 'villager' && m.vil === V.key) n++; return n; };
const tellNear = (room, V, msg) => { for (const p of room.players.values()) if (Math.hypot(p.x - V.X, p.z - V.Z) < 160) send(p.ws, { t: 'chat', m: msg, sys: 1 }); };

// The surface of a column: the height of the highest block that is part of the ground (not leaves, plants, logs or snow layers), and what is wrong with the column, if anything.
function surface(room, x, z, G) {
  let tree = false;
  for (let y = Math.min(CH - 2, G + 16); y >= Math.max(2, G - 10); y--) {
    const id = blockAt(room, x, y, z);
    if (id === -1) return { bad: 'unloaded' };
    if (id === 0 || soft(id)) continue;
    if (isWater(id)) return { bad: 'water' };
    if (isLava(id)) return { bad: 'lava' };
    if (isLog(id)) { tree = true; continue; }
    if (!NATURAL.has(id)) return { bad: 'built' }; // something somebody made (or another kind of structure)
    return { h: y, id, tree };
  }
  return { bad: 'deep' };
}
// Is the whole volume of a building site usable? Returns the list of column surfaces and the floor height the building should stand at, or null.
// The floor follows the ground: it is the middle height of the site's columns, so a house on a slope sits on the slope (a little cut and fill, not a plateau). The ground under one site
// may differ by at most MAX_SLOPE blocks from that floor, and the floor may be at most MAX_RISE blocks above or below the village's own ground.
const MAX_SLOPE = 3, MAX_RISE = 8;
function checkSite(room, V, x, z, r) {
  const cols = [], hs = [];
  for (let u = -r; u <= r; u++) for (let v = -r; v <= r; v++) {
    const wx = x + u, wz = z + v;
    if (claimAt(room, wx, wz)) return null;
    const s = surface(room, wx, wz, V.G);
    if (s.bad) return null;
    cols.push([wx, wz, s]); hs.push(s.h);
  }
  hs.sort((p, q) => p - q);
  const Gh = hs[hs.length >> 1];
  if (Math.abs(Gh - V.G) > MAX_RISE) return null;
  for (const c of cols) if (Math.abs(c[2].h - Gh) > MAX_SLOPE) return null;
  return { cols, Gh };
}
const overlap = (a, b) => a[1] >= b[0] && a[0] <= b[1] && a[3] >= b[2] && a[2] <= b[3];
const boxAround = (x, z, r) => [x - r, x + r, z - r, z + r];
function occupied(V, st, box) {
  for (const o of V.occ || []) if (overlap(o, box)) return true;
  for (const h of st.houses) if (overlap(boxAround(h.x, h.z, 5), box)) return true;
  for (const h of st.shops) if (overlap(boxAround(h.x, h.z, 5), box)) return true;
  return false;
}
// The cells of every road of the village (the ones it was made with, at the village's ground height, and the ones laid since), each with the height its road block stands at.
function roadSet(V, st) {
  if (!V._roads) { V._roads = new Map(); for (const [x, y, z, id] of V.blocks()) if (y === V.G && id === B.ROAD) V._roads.set(key(x, z), V.G); }
  const m = new Map(V._roads); for (let i = 0; i + 1 < st.roads.length; i += 2) m.set(key(st.roads[i], st.roads[i + 1]), st.rh && st.rh[i / 2] !== undefined ? st.rh[i / 2] : V.G);
  return m;
}
// A road from the cell in front of a door to the nearest existing road: a shortest walk that avoids water, trees, buildings and claimed chunks. The road is allowed to cut and fill the ground a little
// (never more than a block of height per step, so it can always be walked), and the cells it needs are returned as [x, road height, z, ground height].
function planRoad(room, V, st, from, avoid, roads, startH) {
  const G = V.G, seen = new Map(), q = [], out = [];
  const info = (x, z) => { const s = surface(room, x, z, G); return s.bad || s.tree || Math.abs(s.h - G) > MAX_RISE + 4 || claimAt(room, x, z) ? null : s; };
  const inBuilding = (x, z) => occupied(V, st, [x, x, z, z]) && !roads.has(key(x, z));
  let s0 = surface(room, from[0], from[1], G);
  if (s0.bad || claimAt(room, from[0], from[1])) return null; // (a tree at the door is cleared with the rest of the site)
  seen.set(key(from[0], from[1]), { p: null, eh: startH === undefined ? G : startH, sh: s0.h }); q.push([from[0], from[1]]);
  let goal = null, n = 0;
  while (q.length && n++ < 2500) {
    const [x, z] = q.shift(), cur = seen.get(key(x, z));
    if (roads.has(key(x, z))) { goal = [x, z]; break; }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz, k = key(nx, nz);
      if (seen.has(k) || Math.abs(nx - V.X) > 80 || Math.abs(nz - V.Z) > 80) continue;
      if (avoid(nx, nz)) continue;
      if (roads.has(k)) { const rh = roads.get(k); if (Math.abs(cur.eh - rh) > 1) continue; seen.set(k, { p: [x, z], eh: rh, sh: rh }); q.push([nx, nz]); continue; } // (a road is joined only where it is about as high as the one being laid)
      if (inBuilding(nx, nz)) { seen.set(k, null); continue; }
      const inf = info(nx, nz);
      if (!inf || Math.abs(inf.h - cur.eh) > 4) { seen.set(k, null); continue; }
      seen.set(k, { p: [x, z], eh: Math.max(cur.eh - 1, Math.min(cur.eh + 1, inf.h)), sh: inf.h }); q.push([nx, nz]);
    }
  }
  if (!goal) return null;
  for (let c = goal; c; c = seen.get(key(c[0], c[1])).p) { const e = seen.get(key(c[0], c[1])); if (!roads.has(key(c[0], c[1]))) out.push([c[0], e.eh, c[1], e.sh]); }
  return out;
}
// The block changes that lay a planned road: fill or cut the ground to the road's height, clear what grows over it, put the road block down.
function layRoad(room, path, M, ch) {
  for (const [wx, eh, wz, sh] of path) {
    for (let y = sh + 1; y < eh; y++) ch.push([wx, y, wz, M.base]);
    for (let y = eh + 1; y <= Math.max(sh, eh) + 3; y++) { const id = blockAt(room, wx, y, wz); if (id > 0 && (y <= sh || soft(id) || isLog(id) || isLeaf(id))) ch.push([wx, y, wz, 0]); }
    ch.push([wx, eh, wz, B.ROAD]);
  }
}

// Write a set of block changes into the world and tell everybody.
function commit(room, changes) {
  const msg = [];
  for (const [x, y, z, id] of changes) { if (y < 1 || y >= CH - 1) continue; setEdit(room, x, y, z, id); msg.push(x, y, z, id); touchClaim(room, x, z); }
  for (let i = 0; i < msg.length; i += 4000) broadcast(room, { t: 'blks', b: msg.slice(i, i + 4000) });
  room.markDirty();
}

// Level a site (clear everything above the floor, fill or cut the ground to G) and return the block changes.
function levelSite(V, M, cols, G, ch) {
  for (const [wx, wz, s] of cols) {
    for (let y = G + 1; y <= G + 12; y++) ch.push([wx, y, wz, 0]); // trees, leaves, grass, snow and any hill above the floor
    for (let y = s.h + 1; y < G; y++) ch.push([wx, y, wz, M.base]); // a dip is filled up
    for (let y = Math.max(2, G - 3); y < G; y++) if (y <= s.h) ch.push([wx, y, wz, y === G - 1 ? M.base : s.id === B.SAND ? B.SAND : M.base]);
    ch.push([wx, G, wz, M.ground]);
  }
}

// Possible places for a new building, nearest to the village centre first (with a little chance in the order so villages do not grow in a perfect ring).
function candidates(V) {
  const out = [];
  if (V.gen13 && V.streets) { // generation 13: first the free spots along the streets, shoulder to shoulder with the houses already there, doors on the street; then the ring round the centre
    for (const S of V.streets) for (let t = S.t0 + 4; t <= S.len - 2; t += 8) for (const sg of [1, -1]) {
      const x = S.px + t * S.ax + sg * 7 * S.nx, z = S.pz + t * S.az + sg * 7 * S.nz, d = Math.hypot(x - V.X, z - V.Z) / 6;
      out.push([x, z, d * 0.6 + rnd() * 2, -sg * S.nx, -sg * S.nz]);
    }
  }
  for (let i = -11; i <= 11; i++) for (let j = -11; j <= 11; j++) { const x = V.X + i * 6, z = V.Z + j * 6, d = Math.hypot(i, j); if (d < (V.gen13 ? 2.2 : 3.4) || d > 10) continue; out.push([x, z, (V.gen13 ? 12 : 0) + d + rnd() * 2.5]); }
  return out.sort((a, b) => a[2] - b[2]);
}
// Everything that is the same for a house and a workshop: the floor height, the road to the door, the levelled site and a softened edge round it (so a building on a slope has the land
// eased up to it on every side instead of standing on a square plateau). Returns null when the place will not do.
function prepareSite(room, V, st, M, x, z, fx, fz, roads) {
  const ax = Math.abs(V.X - x), az = Math.abs(V.Z - z), dx = fx !== undefined ? fx : ax >= az ? Math.sign(V.X - x) : 0, dz = fz !== undefined ? fz : ax >= az ? 0 : Math.sign(V.Z - z);
  const site = checkSite(room, V, x, z, 4); if (!site) return null;
  const { cols, Gh } = site, b = new Build(x, z, dx, dz), front = b.w(4, 0), inSite = (wx, wz) => Math.abs(wx - x) <= 4 && Math.abs(wz - z) <= 4;
  const path = planRoad(room, V, st, front, (wx, wz) => inSite(wx, wz) && !(wx === front[0] && wz === front[1]), roads, Gh);
  if (!path) return null;
  const ch = []; levelSite(V, M, cols, Gh, ch);
  const onPath = new Set(path.map((c) => key(c[0], c[2])));
  for (let u = -6; u <= 6; u++) for (let v = -6; v <= 6; v++) { // the two rings of ground round the site are eased toward the floor height
    const d = Math.max(Math.abs(u), Math.abs(v)); if (d < 5) continue;
    const wx = x + u, wz = z + v, k = key(wx, wz);
    if (onPath.has(k) || roads.has(k) || occupied(V, st, [wx, wx, wz, wz]) || claimAt(room, wx, wz)) continue;
    const s = surface(room, wx, wz, Gh); if (s.bad || s.tree || s.id === B.ROAD || Math.abs(s.h - Gh) < 2 || Math.abs(s.h - Gh) > 8) continue;
    const t = Math.round(Gh + (s.h - Gh) * (d === 5 ? 0.5 : 0.8)); if (t === s.h) continue;
    if (t < s.h) { for (let y = t + 1; y <= s.h; y++) ch.push([wx, y, wz, 0]); } else for (let y = s.h + 1; y < t; y++) ch.push([wx, y, wz, s.id === B.SAND ? B.SAND : B.DIRT]);
    for (let y = Math.max(s.h, t) + 1; y <= Math.max(s.h, t) + 3; y++) { const id = blockAt(room, wx, y, wz); if (id > 0 && soft(id)) ch.push([wx, y, wz, 0]); } // (grass and flowers on the old surface)
    ch.push([wx, t, wz, s.id === B.PACKED_SNOW || s.id === B.SNOW || s.id === B.STONE ? s.id : s.id === B.SAND ? B.SAND : B.GRASS]);
  }
  return { b, Gh, ch, path, dx, dz };
}
// Lay a road and record it (with the height of each cell, so the next road can join it where it is level with it).
function recordRoad(st, V, path) {
  const rh = (st.rh ||= []); while (rh.length < st.roads.length / 2) rh.push(V.G); // (roads laid before the heights were kept were all at the village's ground height)
  for (const [wx, eh, wz] of path) { st.roads.push(wx, wz); rh.push(eh); }
}
// The new house: its place, its door (toward the village), its road. Returns true when something was built.
function buildNewHouse(room, V, st) {
  const M = vmats()[V.style], roads = roadSet(V, st), cand = candidates(V);
  let tried = 0;
  for (const [x, z, , fx, fz] of cand) {
    if (tried >= 220) break;
    if (occupied(V, st, boxAround(x, z, V.gen13 ? 4 : 5))) continue;
    tried++;
    const P = prepareSite(room, V, st, M, x, z, fx, fz, roads); if (!P) continue;
    const { b, Gh, ch, path, dx, dz } = P;
    buildHouse(b, Gh, M, fl(rnd() * 7), V.gen13 ? { ha: 3, hb: 3, wh: 3, roof: rnd() < 0.5 ? 'pyr' : 'gable', door: true } : null);
    for (const [wx, y, wz, id] of b.blocks()) ch.push([wx, y, wz, id]);
    layRoad(room, path, M, ch);
    commit(room, ch);
    for (const [cx, cy, cz] of b.chests) { const c = lootFor('village'); room.containers.set(`${cx},${cy},${cz}`, c); }
    st.houses.push({ x, z, dx, dz, y: Gh });
    recordRoad(st, V, path);
    return true;
  }
  return false;
}

function buildNewShop(room, V, st) {
  const M = V.gen13 ? { ...vmats()[V.style], gems: true } : vmats()[V.style], roads = roadSet(V, st);
  const [kind, job] = SHOPS[st.shops.length % SHOPS.length], cand = candidates(V);
  let tried = 0;
  for (const [x, z, , fx, fz] of cand) {
    if (tried >= 220) break;
    if (occupied(V, st, boxAround(x, z, V.gen13 ? 4 : 5))) continue;
    tried++;
    const P = prepareSite(room, V, st, M, x, z, fx, fz, roads); if (!P) continue;
    const { b, Gh, ch, path, dx, dz } = P;
    if (kind === 'stall') buildStall(b, Gh, M); else buildShed(b, Gh, M, kind);
    for (const [wx, y, wz, id] of b.blocks()) ch.push([wx, y, wz, id]);
    layRoad(room, path, M, ch);
    commit(room, ch);
    for (const [cx, cy, cz] of b.chests) room.containers.set(`${cx},${cy},${cz}`, lootFor('village'));
    st.shops.push({ x, z, dx, dz, kind, y: Gh });
    recordRoad(st, V, path);
    const [sx, sy, sz] = b.spot(0, Gh + 1.01, 0), w = spawnMob(room, 'villager', sx, sy, sz); // the worker moves in
    if (w) Object.assign(w, { aux: job, keep: true, vil: V.key, home: [V.X, V.Z], homeR: 26, homeKind: 'village', homeKey: V.key, slot: undefined });
    return kind;
  }
  return null;
}

// Called when a baby villager has been born in village V: builds a house when the baby has no bed, and a trade building with every second house.
export function onBirth(room, V) {
  if (!V || !V.v12 || room.gen < 12) return;
  const st = stOf(room, V);
  if (bedsOf(room, V) >= villagersOf(room, V)) return; // there is still a free bed for everyone
  if (st.houses.length >= MAX_HOUSES) return;
  if (Date.now() - (st.last || 0) < BUILD_GAP_MS) return;
  if (!buildNewHouse(room, V, st)) { tellNear(room, V, 'The village has no room to grow: there is nowhere good to build another house.'); return; }
  st.last = Date.now();
  tellNear(room, V, 'A new house has been built in the village for the new arrival.');
  if (st.houses.length % 2 === 0 && st.shops.length < MAX_SHOPS) { const k = buildNewShop(room, V, st); if (k) tellNear(room, V, `A new ${k === 'stall' ? 'market stall' : k + '\'s workshop'} has opened in the village.`); }
  room.markDirty();
}

export const vstateToSave = (room) => room.vstate || {};
export function loadVstate(room, d) {
  room.vstate = {};
  if (!d || typeof d !== 'object') return;
  for (const [k, v] of Object.entries(d).slice(0, 400)) {
    if (!/^v-?\d+,-?\d+$/.test(k) || !v) continue;
    const ok = (a) => Array.isArray(a) ? a.filter((h) => h && [h.x, h.z, h.dx, h.dz].every(Number.isFinite)).slice(0, 40) : [];
    room.vstate[k] = { houses: ok(v.houses), shops: ok(v.shops).map((s) => ({ ...s, kind: String(s.kind || 'stall') })), roads: Array.isArray(v.roads) ? v.roads.filter(Number.isFinite).slice(0, 12000) : [] };
    const st = room.vstate[k]; if (Array.isArray(v.rh) && v.rh.length * 2 === st.roads.length && v.rh.every(Number.isFinite)) st.rh = v.rh; if (Number.isFinite(v.last)) st.last = v.last;
  }
}
