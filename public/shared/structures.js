// Generation 11 structures, worked out from the seed alone (the browser and the server build exactly the same ones):
//   - the PIRATE OUTPOST: a walled camp on a beach with cannon towers, a lodge, an armory, a watchtower with a flag and a long dock with berths for ships;
//   - the SHIPWRECK: a damaged pirate ship lying on the sea floor (fairly rare), and now and then one washed up on a beach (rarer, and more broken).
// The world is cut into square cells; each cell may hold one of each kind, anywhere inside it (kept away from the cell's edge so a structure never crosses into the next cell).
// A structure is worked out once per cell (stamp list in world coordinates) and every chunk it touches copies its own part: no chunk needs to know about its neighbours.
import { B, CS, CH, idx, column, seaOf, hash3, isWater, isPlant, isLeaf, cannonId, bedId, WOOL0, WHEAT0, biomeKind } from './world.js';
import { pirateShipBlocks, unbk } from './ships.js';

export const OUTPOST_CELL = 160, WRECK_CELL = 96, BEACHWRECK_CELL = 192, VILLAGE_CELL = 224, SHRINE_CELL = 288;
export const OUTPOST_CHANCE = 0.22; // (it was 0.6: pirate outposts are now much less common; every cell that still has one had one before)
export const VILLAGE_CHANCE = 0.6, SHRINE_CHANCE = 0.1; // (a village also needs a river or the sea beside it; a desert shrine needs a desert, and is very rare)
const GEN = 11;
const cache = new Map();
const cell = (kind, seed, gx, gz, make) => { const k = kind + ':' + seed + ':' + gx + ',' + gz; if (cache.has(k)) return cache.get(k); const v = make(); cache.set(k, v); if (cache.size > 600) cache.delete(cache.keys().next().value); return v; };
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const rr = (a, b, c, s, n) => hash3(a, b, c, s + n); // a number in [0, 1)

// A little builder in the structure's own frame: a runs toward the sea, b runs along the shore, y is a world height. Turned into world blocks by place().
class Build {
  constructor(px, pz, dx, dz) { this.px = px; this.pz = pz; this.dx = dx; this.dz = dz; this.lx = -dz; this.lz = dx; this.m = new Map(); this.chests = []; }
  w(a, b) { return [this.px + a * this.dx + b * this.lx, this.pz + a * this.dz + b * this.lz]; }
  dir(a, b) { return [a * this.dx + b * this.lx, a * this.dz + b * this.lz]; } // a direction in the frame -> a world direction
  set(a, y, b, id) { const [x, z] = this.w(a, b); this.m.set(x + ',' + y + ',' + z, [x, y, z, id]); if (id === B.CHEST) this.chests.push([x, y, z]); }
  fill(a0, a1, y0, y1, b0, b1, id) { for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) for (let y = y0; y <= y1; y++) this.set(a, y, b, id); }
  ring(a0, a1, y0, y1, b0, b1, id) { for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) if (a === a0 || a === a1 || b === b0 || b === b1) for (let y = y0; y <= y1; y++) this.set(a, y, b, id); }
  cannon(a, y, b, ca, cb) { const [wx, wz] = this.dir(ca, cb); this.set(a, y, b, cannonId(wx, wz)); }
  bed(a, y, b, ca, cb, col) { const [wx, wz] = this.dir(ca, cb), d = DIRS.findIndex(([p, q]) => p === wx && q === wz); this.set(a, y, b, bedId(col, false, d)); this.set(a + ca, y, b + cb, bedId(col, true, d)); }
  blocks() { return [...this.m.values()]; }
}

/* ---------- the pirate outpost ---------- */
function makeOutpost(seed, gx, gz) {
  const SL = seaOf(GEN), col = (x, z) => column(x, z, seed, GEN);
  const ox = gx * OUTPOST_CELL, oz = gz * OUTPOST_CELL;
  for (let i = 0; i < 90; i++) {
    const x = ox + 44 + Math.floor(rr(gx, gz, i, seed, 701) * (OUTPOST_CELL - 88)), z = oz + 44 + Math.floor(rr(gx, gz, i, seed, 702) * (OUTPOST_CELL - 88));
    const c0 = col(x, z); if (c0.k !== 1 || c0.h < SL + 1 || c0.h > SL + 3) continue; // a beach: sand just above the sea
    let best = null;
    for (const [dx, dz] of DIRS) { // find the sea: it must start within 14 blocks and be deep soon after
      let t = 1; while (t < 22 && col(x + dx * t, z + dz * t).h >= SL) t++;
      if (t >= 22 || t > 14) continue;
      const deep = (u, v) => col(x + dx * (t + u) - dz * v, z + dz * (t + u) + dx * v).h <= SL - 3;
      if (deep(10, 0) && deep(24, 0) && deep(24, 8) && deep(24, -8) && deep(14, 7) && deep(14, -7)) { best = [dx, dz, t - 1]; break; }
    }
    if (!best) continue;
    const [dx, dz, t] = best, px = x + dx * t, pz = z + dz * t; // the last bit of land before the water
    const B0 = new Build(px, pz, dx, dz);
    let bad = 0; for (let a = -24; a <= 0; a += 4) for (let b = -14; b <= 14; b += 4) { const [wx, wz] = B0.w(a, b), h = col(wx, wz).h; if (h < SL - 1 || h > SL + 6) bad++; }
    if (bad > 6) continue;
    return buildOutpost(B0, seed, SL, col, gx, gz);
  }
  return null;
}
function buildOutpost(b0, seed, SL, col, gx, gz) {
  const F = SL + 1, LOG = B.SPRUCE_LOG, PL = B.SPRUCE_PLANKS, OAK = B.PLANKS, TORCH = 31, RED = WOOL0;
  const A0 = -23, A1 = -3, Bm = -13, Bp = 13; // the compound
  b0.pad = [A0 - 3, 1, -16, 16]; // [a0, a1, b0, b1] cleared and levelled: the compound and the beach in front of it
  b0.fill(A0, 1, F, F, Bm - 1, Bp + 1, PL); // the floor of the compound (sand shows through where a path would be: the gate path)
  b0.fill(A1 - 1, 1, F, F, -2, 2, OAK);
  // the wall of logs, with battlements, a gate to the sea and a back gate
  b0.ring(A0, A1, F + 1, F + 4, Bm, Bp, LOG);
  for (let a = A0; a <= A1; a++) for (const b of [Bm, Bp]) if ((a + b) & 1) b0.set(a, F + 5, b, PL);
  for (let b = Bm; b <= Bp; b++) for (const a of [A0, A1]) if ((a + b) & 1) b0.set(a, F + 5, b, PL);
  b0.fill(A1, A1, F + 1, F + 3, -2, 2, 0); b0.fill(A1, A1, F + 4, F + 4, -2, 2, OAK); // the sea gate
  b0.fill(A0, A0, F + 1, F + 3, -1, 1, 0); b0.fill(A0, A0, F + 4, F + 4, -1, 1, OAK); // the back gate
  for (const b of [-9, -6, 6, 9]) b0.cannon(A1, F + 5, b, 1, 0); // cannons on the sea wall
  b0.set(A1 + 1, F + 1, -3, TORCH); b0.set(A1 + 1, F + 1, 3, TORCH);
  // a tower with a spiral of steps inside and a platform on top; the cannon on it looks out over `out`
  b0.towers = [];
  const tower = (ca, cb, h, out, side) => {
    b0.towers.push([ca, cb, h]);
    b0.ring(ca - 2, ca + 2, F + 1, F + h, cb - 2, cb + 2, LOG);
    b0.fill(ca - 1, ca + 1, F + 1, F + h, cb - 1, cb + 1, 0);
    const spiral = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
    spiral.forEach(([p, q], k) => { if (k + 1 < h) b0.fill(ca + p, ca + p, F + 1, F + k + 1, cb + q, cb + q, OAK); });
    for (let a = ca - 2; a <= ca + 2; a++) for (let b = cb - 2; b <= cb + 2; b++) { const p = a - ca, q = b - cb, k = spiral.findIndex(([u, v]) => u === p && v === q); if (k >= 0 && k + 1 < h) continue; b0.set(a, F + h, b, PL); }
    b0.ring(ca - 2, ca + 2, F + h + 1, F + h + 1, cb - 2, cb + 2, PL);
    b0.cannon(ca + out[0] * 2, F + h + 1, cb + out[1] * 2, out[0], out[1]);
    const da = side === 'a' ? ca - 2 : ca - 1, db = side === 'a' ? cb - 1 : cb - 2; // the doorway: beside the foot of the spiral
    b0.fill(da, da, F + 1, F + 2, db, db, 0);
    b0.set(ca, F + h + 2, cb, TORCH);
  };
  tower(A1 - 1, Bm + 1, 6, [1, 0], 'a'); // the two cannon towers by the sea gate (their doors face into the compound)
  tower(A1 - 1, Bp - 1, 6, [1, 0], 'a');
  // the watchtower at the back, taller, with a flag
  tower(A0 + 3, 0, 9, [0, 1], 'b');
  { const ca = A0 + 3, top = F + 9 + 2; for (let y = top; y <= top + 5; y++) b0.set(ca, y, 0, LOG); b0.fill(ca, ca, top + 3, top + 5, 1, 3, B.COAL_BLOCK); b0.set(ca, top + 4, 2, B.WOOL); }
  // the lodge: beds, a crafting table, a furnace and a chest
  { const a0 = -16, a1 = -8, bb0 = -11, bb1 = -4;
    b0.fill(a0, a1, F + 1, F + 4, bb0, bb1, 0); b0.ring(a0, a1, F + 1, F + 3, bb0, bb1, PL); b0.fill(a0 - 0, a1, F + 4, F + 4, bb0, bb1, OAK); b0.ring(a0, a1, F + 4, F + 4, bb0, bb1, LOG);
    b0.fill(a0, a1, F, F, bb0, bb1, OAK);
    for (const a of [-14, -12, -10]) { b0.set(a, F + 2, bb0, B.GLASS); b0.set(a, F + 2, bb1, B.GLASS); }
    b0.fill(a1, a1, F + 1, F + 2, -8, -7, 0); // the door, onto the courtyard
    b0.bed(a0 + 1, F + 1, bb0 + 1, 0, 1, 0); b0.bed(a0 + 1, F + 1, bb0 + 3, 0, 1, 0); b0.bed(a0 + 1, F + 1, bb0 + 5, 0, 1, 0);
    b0.set(a1 - 1, F + 1, bb1 - 1, B.TABLE); b0.set(a1 - 1, F + 1, bb1 - 2, B.FURNACE); b0.set(a0 + 4, F + 1, bb1 - 1, B.CHEST); b0.set(a0 + 4, F + 1, bb0 + 1, TORCH); b0.set(a1 - 1, F + 1, bb0 + 1, TORCH);
  }
  // the armory: two chests and a pair of cannons
  { const a0 = -16, a1 = -8, bb0 = 4, bb1 = 11;
    b0.fill(a0, a1, F + 1, F + 4, bb0, bb1, 0); b0.ring(a0, a1, F + 1, F + 3, bb0, bb1, B.COBBLE); b0.fill(a0, a1, F + 4, F + 4, bb0, bb1, OAK); b0.ring(a0, a1, F + 4, F + 4, bb0, bb1, LOG);
    b0.fill(a0, a1, F, F, bb0, bb1, OAK);
    for (const a of [-14, -12, -10]) b0.set(a, F + 2, bb1, B.GLASS);
    b0.fill(a1, a1, F + 1, F + 2, 7, 8, 0);
    b0.set(a0 + 1, F + 1, bb0 + 1, B.CHEST); b0.set(a0 + 1, F + 1, bb1 - 1, B.CHEST);
    b0.cannon(a0 + 4, F + 1, bb1 - 1, 1, 0); b0.cannon(a0 + 4, F + 1, bb0 + 1, 1, 0);
    b0.set(a1 - 1, F + 1, bb0 + 1, TORCH); b0.set(a1 - 1, F + 1, bb1 - 1, TORCH); b0.set(a0 + 6, F + 1, 7, B.CHEST);
  }
  // a courtyard: barrels of logs, a well-lit square in front of the gate
  for (const [a, b] of [[-5, -6], [-5, 6], [-19, -1], [-19, 1]]) { b0.set(a, F + 1, b, LOG); b0.set(a, F + 2, b, TORCH); }
  // the dock: a main pier into the sea, a cross pier at each end, posts and lamps
  const PIER_END = 30;
  b0.fill(2, PIER_END, F, F, -1, 1, OAK);
  b0.fill(3, 4, F, F, -9, 9, OAK); b0.fill(PIER_END - 1, PIER_END, F, F, -8, 8, OAK);
  for (let a = 2; a <= PIER_END; a += 4) for (const b of [-1, 1]) b0.fill(a, a, F - 14, F - 1, b, b, LOG);
  for (let b = -8; b <= 8; b += 8) { b0.fill(PIER_END, PIER_END, F - 14, F - 1, b, b, LOG); b0.fill(3, 3, F - 14, F - 1, b, b, LOG); }
  for (let a = 6; a <= PIER_END; a += 8) for (const b of [-1, 1]) { b0.set(a, F + 1, b, LOG); b0.set(a, F + 2, b, TORCH); }
  for (const b of [-9, 9, -8, 8]) { b0.set(3, F + 1, b, LOG); b0.set(PIER_END, F + 1, b, LOG); }
  b0.set(PIER_END, F + 1, 0, B.CHEST); // a chest at the end of the pier
  const berths = [];
  const slot = (a, b, sizes) => { // a ship's wheel at (a, b), bow toward the sea; only a berth over deep enough water counts
    const ok = [[a, b], [a + 6, b], [a + 12, b], [a - 1, b - 2], [a + 8, b + 2]].every(([p, q]) => { const [wx, wz] = b0.w(p, q); return col(wx, wz).h <= SL - 2; });
    if (!ok) return; const [wx, wz] = b0.w(a, b); berths.push({ x: wx + 0.5, z: wz + 0.5, yaw: Math.atan2(-b0.dx, -b0.dz), sizes });
  };
  slot(6, -5, ['medium', 'small']); slot(8, 5, ['large', 'medium']); slot(19, -5, ['small']);
  if (!berths.length) return null;
  b0.kind = 'outpost'; b0.berths = berths; b0.key = `o${gx},${gz}`;
  const bx = [], bz = []; for (const [a, bb] of [[b0.pad[0], b0.pad[2]], [b0.pad[0], b0.pad[3]], [PIER_END + 3, -10], [PIER_END + 3, 10]]) { const [wx, wz] = b0.w(a, bb); bx.push(wx); bz.push(wz); }
  b0.box = [Math.min(...bx) - 2, Math.max(...bx) + 2, Math.min(...bz) - 2, Math.max(...bz) + 2];
  b0.X = b0.px; b0.Z = b0.pz;
  return b0;
}

/* ---------- shipwrecks ---------- */
// A pirate ship (the same blocks as the ones that sail), broken: sails gone or in rags, masts snapped, holes in the hull, most cannons and some chests missing.
function wreckBlocks(seed, gx, gz, i, size, beach) {
  const ps = pirateShipBlocks(size), out = [], chests = [];
  const cutY = 1 + Math.floor(rr(gx, gz, i, seed, 711) * 5), holes = [];
  const nH = beach ? 2 + Math.floor(rr(gx, gz, i, seed, 712) * 2) : 1 + Math.floor(rr(gx, gz, i, seed, 712) * 3), keys = [...ps.blocks.keys()].map((k) => unbk(k));
  for (let h = 0; h < nH; h++) { const [x, y, z] = keys[Math.floor(rr(gx, gz, h, seed, 713) * keys.length)]; holes.push([x, Math.min(y, 0), z, 1.2 + rr(gx, gz, h, seed, 714) * 1.2]); }
  const chestList = ps.chests.map(([x, y, z]) => x + ',' + y + ',' + z), keepChest = Math.floor(rr(gx, gz, i, seed, 715) * ps.chests.length);
  for (const k of ps.blocks.keys()) {
    const [x, y, z] = unbk(k); let id = ps.blocks.get(k); const r = rr(x + gx * 977, y + 31, z + gz * 613, seed, 716);
    const chest = id === B.CHEST;
    if (chest) { if (chestList.indexOf(x + ',' + y + ',' + z) !== keepChest && r < (beach ? 0.6 : 0.3)) continue; }
    else if (y > cutY) continue; // snapped masts: nothing above a certain height
    else if (id === B.WOOL || (id >= WOOL0 && id < WOOL0 + 7)) { if (r < 0.8) continue; }
    else if (id >= 214 && id <= 217) { if (r < 0.7) continue; }
    else if (id === B.STEERING_WHEEL) { if (r < 0.4) continue; }
    else if (y === 0 && r < 0.4) continue; // rails: broken in many places
    else if (r < (beach ? 0.12 : 0.08)) continue;
    if (!chest && holes.some(([hx, hy, hz, hr]) => Math.hypot(x - hx, (y - hy) * 0.8, z - hz) < hr)) continue;
    out.push([x, y, z, id]);
    if (chest) chests.push([x, y, z]);
  }
  return { out, chests, L: size === 'large' ? 16 : size === 'medium' ? 11 : 7 };
}
function makeWreck(seed, gx, gz, beach) {
  const SL = seaOf(GEN), CELLW = beach ? BEACHWRECK_CELL : WRECK_CELL, col = (x, z) => column(x, z, seed, GEN), tag = beach ? 20 : 0;
  const ox = gx * CELLW, oz = gz * CELLW;
  for (let i = 0; i < (beach ? 70 : 20); i++) {
    const x = ox + 30 + Math.floor(rr(gx, gz, i, seed, 721 + tag) * (CELLW - 60)), z = oz + 30 + Math.floor(rr(gx, gz, i, seed, 722 + tag) * (CELLW - 60));
    const c0 = col(x, z);
    if (beach ? !(c0.k === 1 && c0.h >= SL + 1 && c0.h <= SL + 2) : c0.h > SL - 8) continue;
    const q = rr(gx, gz, i, seed, 723 + tag), size = q < 0.28 ? 'small' : q < 0.72 ? 'medium' : 'large', [dx, dz] = DIRS[Math.floor(rr(gx, gz, i, seed, 724 + tag) * 4)];
    const wb = wreckBlocks(seed, gx, gz, i, size, beach), lx = -dz, lz = dx, half = 4;
    // the footprint must sit on level ground (and, for a beach, with the sea close by on one side)
    let lo = 1e9, hi = -1e9, wet = 0, n = 0;
    for (let a = -half - 1; a <= wb.L + 2; a += 2) for (let b = -3; b <= 3; b += 3) { const h = col(x + a * dx + b * lx, z + a * dz + b * lz).h; lo = Math.min(lo, h); hi = Math.max(hi, h); if (h < SL) wet++; n++; }
    if (beach ? (hi - lo > 1 || hi > SL + 3 || lo < SL + 1 || wet > 0) : (hi - lo > 2 || hi > SL - 7)) continue;
    if (beach) { // the sea must be near: some water within 18 blocks of the wreck
      let sea = false; for (let t = 4; t <= 18 && !sea; t += 2) for (const [ddx, ddz] of DIRS) if (col(x + ddx * t, z + ddz * t).h < SL) { sea = true; break; }
      if (!sea) continue;
    }
    const baseY = beach ? lo - 1 : lo + 1, B0 = new Build(x, z, dx, dz); // the keel; the ship's z runs from its stern (+1) to the bow (-L)
    // ship-local (lx, ly, lz) -> frame (a = forward = -lz, b = lx)
    const set = (blk) => { const [sx, sy, sz, id] = blk; let idw = id; if (id >= 214 && id <= 217) { const ca = -(id === 216 ? 1 : id === 217 ? -1 : 0), cb = id === 214 ? 1 : id === 215 ? -1 : 0; B0.cannon(-sz, baseY + sy + 3, sx, ca, cb); return; } B0.set(-sz, baseY + sy + 3, sx, idw); };
    for (const blk of wb.out) set(blk);
    B0.kind = beach ? 'beachwreck' : 'wreck'; B0.key = (beach ? 'b' : 'w') + `${gx},${gz}`; B0.X = x; B0.Z = z; B0.soft = true;
    const xs = [], zs = []; for (const [a, b] of [[-wb.L - 3, -5], [-wb.L - 3, 5], [4, -5], [4, 5]]) { const [wx, wz] = B0.w(a, b); xs.push(wx); zs.push(wz); }
    B0.box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    if (beach) B0.clearBox = { box: B0.box, y0: baseY + 1, y1: baseY + 20 }; // a wreck on the sand stands in a pit: whatever grew or lay there is cleared
    if (!B0.chests.length) continue;
    return B0;
  }
  return null;
}


/* ---------- villages ---------- */
// A village stands on level ground (the site is flattened) with a river or the sea close by. Two gravel roads cross at a well; houses line them. Six of the houses belong to a
// villager with a trade (farmer, butcher, blacksmith, fisherman, shepherd, mason); the others are plain homes. A few defenders (villagers with weapons) stand about the well.
// `slots` says where the folk live: [x, y, z, kind, job] (kind 'v' villager, 'd' defender); `water` is the way to the nearest water, for raiding ships.
const JOBS_N = 6;
function houseBlk(b, L, a0, a1, b0, b1, door, m, banner) { // walls, roof, windows and a doorway facing `door` ([da, db]); the inside is cleared
  b.fill(a0 - 1, a1 + 1, L + 1, L + 8, b0 - 1, b1 + 1, 0);
  b.fill(a0, a1, L, L, b0, b1, m.floor);
  b.ring(a0, a1, L + 1, L + 3, b0, b1, m.wall);
  for (const [a, bb] of [[a0, b0], [a0, b1], [a1, b0], [a1, b1]]) b.fill(a, a, L + 1, L + 3, bb, bb, m.post);
  b.fill(a0 - 1, a1 + 1, L + 4, L + 4, b0 - 1, b1 + 1, m.roof); b.fill(a0, a1, L + 5, L + 5, b0, b1, m.roof); b.fill(a0 + 1, a1 - 1, L + 6, L + 6, b0 + 1, b1 - 1, m.roof);
  const ma = (a0 + a1) >> 1, mb = (b0 + b1) >> 1;
  for (const a of [ma - 1, ma + 1]) { b.set(a, L + 2, b0, B.GLASS); b.set(a, L + 2, b1, B.GLASS); }
  b.set(a0, L + 2, mb, B.GLASS); b.set(a1, L + 2, mb, B.GLASS);
  const da = door[0] > 0 ? a1 : door[0] < 0 ? a0 : ma, db = door[1] > 0 ? b1 : door[1] < 0 ? b0 : mb;
  b.fill(da, da, L + 1, L + 2, db, db, 0); b.set(da, L + 2, db, 0);
  if (banner !== undefined) b.set(da, L + 4, db, WOOL0 + banner); // a coloured wool block over the door says whose house it is
  return { ma, mb, da, db };
}
function makeVillage(seed, gx, gz) {
  const SL = seaOf(GEN), col = (x, z) => column(x, z, seed, GEN), ox = gx * VILLAGE_CELL, oz = gz * VILLAGE_CELL;
  for (let i = 0; i < 70; i++) {
    const x = ox + 50 + Math.floor(rr(gx, gz, i, seed, 801) * (VILLAGE_CELL - 100)), z = oz + 50 + Math.floor(rr(gx, gz, i, seed, 802) * (VILLAGE_CELL - 100));
    const c0 = col(x, z); if (c0.h < SL + 2 || c0.h > SL + 14 || c0.k === 2) continue;
    const bm = biomeKind(x, z, seed, GEN); if (bm === 2 || bm === 3) continue; // (no snowy villages)
    let lo = 1e9, hi = -1e9, wet = 0, sum = 0, n = 0;
    for (let a = -23; a <= 23; a += 4) for (let b = -23; b <= 23; b += 4) { const h = col(x + a, z + b).h; lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h; n++; if (h < SL + 1) wet++; }
    if (hi - lo > 6 || wet > 0) continue;
    // water beside it: a river or the sea somewhere in the ring 28 to 56 blocks out (and the way to it)
    let water = null, wd = 1e9;
    for (let r = 28; r <= 56; r += 4) for (let k = 0; k < 16; k++) { const ang = (k / 16) * Math.PI * 2, wx = x + Math.round(Math.cos(ang) * r), wz = z + Math.round(Math.sin(ang) * r); if (col(wx, wz).h <= SL - 1 && r < wd) { wd = r; water = [wx, wz, ang]; } }
    if (!water) continue;
    if (outpostsNear(seed, x, z, 90).length) continue;
    const L = Math.round(sum / n), b = new Build(x, z, 1, 0), desert = bm === 1;
    const M = desert ? { floor: B.SANDSTONE, wall: B.SANDSTONE, post: B.SANDSTONE, roof: B.SANDSTONE } : { floor: B.PLANKS, wall: B.PLANKS, post: B.LOG, roof: B.SPRUCE_PLANKS };
    const roadId = desert ? B.SAND : B.GRAVEL;
    b.pad = null; b.flat = { x0: x - 22, x1: x + 22, z0: z - 22, z1: z + 22, y: L, top: desert ? B.SAND : B.GRASS, under: desert ? B.SANDSTONE : B.DIRT };
    b.fill(-20, 20, L, L, -1, 1, roadId); b.fill(-1, 1, L, L, -20, 20, roadId);
    // the well
    b.fill(-1, 1, L, L + 1, -1, 1, B.COBBLE); b.set(0, L, 0, B.WATER); b.set(0, L + 1, 0, 0);
    for (const [a, bb] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) b.fill(a, a, L + 2, L + 3, bb, bb, B.LOG);
    b.fill(-1, 1, L + 4, L + 4, -1, 1, M.roof);
    for (const [a, bb] of [[2, 2], [-2, 2], [2, -2], [-2, -2], [2, 10], [-2, 10], [2, -10], [-2, -10], [10, 2], [-10, 2], [10, -2], [-10, -2]]) { b.fill(a, a, L + 1, L + 3, bb, bb, B.LOG); b.set(a, L + 4, bb, B.TORCH); }
    // the plots: [a0, a1, b0, b1, door]
    const plots = [[4, 10, 3, 8, [0, -1]], [4, 10, -8, -3, [0, 1]], [-10, -4, 3, 8, [0, -1]], [-10, -4, -8, -3, [0, 1]], [3, 8, 12, 18, [-1, 0]], [-8, -3, 12, 18, [1, 0]], [3, 8, -18, -12, [-1, 0]], [-8, -3, -18, -12, [1, 0]], [12, 18, 3, 8, [0, -1]], [12, 18, -8, -3, [0, 1]], [-18, -12, 3, 8, [0, -1]]];
    const order = plots.map((p, k) => [rr(gx, gz, k, seed, 810 + i), p]).sort((p, q) => p[0] - q[0]).map((e) => e[1]); // shuffled
    const slots = [], chests = [], nHouses = 8 + Math.floor(rr(gx, gz, i, seed, 803) * 3), JOBCOL = [4, 0, 1, 6, 5, 3];
    const jobsOrder = [0, 1, 2, 3, 4, 5].sort((p, q) => rr(gx, gz, p, seed, 820) - rr(gx, gz, q, seed, 820 + q)); // which plot gets which trade
    order.slice(0, nHouses).forEach((pl, k) => {
      const [a0, a1, b0, b1, door] = pl, isJob = k < JOBS_N, j = isJob ? jobsOrder[k] : -1;
      const r = houseBlk(b, L, a0, a1, b0, b1, door, M, isJob ? JOBCOL[j] : undefined);
      const f = (a, bb, id) => b.set(a, L + 1, bb, id);
      const ba = door[0] ? (door[0] > 0 ? a0 + 1 : a1 - 1) : a0 + 1, bbb = door[1] ? (door[1] > 0 ? b0 + 1 : b1 - 1) : b0 + 1;
      if (j === 0 || j < 0 || j === 4) { b.bed(ba, L + 1, bbb, door[0] ? 0 : 1, door[0] ? 1 : 0, j === 4 ? 4 : j < 0 ? 2 : 0); }
      if (j === 0) { f(a1 - 1, b1 - 1, B.CHEST); chests.push(1); } // farmer: a store of food
      if (j === 1) { f(a0 + 1, b1 - 1, B.FURNACE); f(a0 + 2, b1 - 1, B.TABLE); f(a1 - 1, b0 + 1, B.FURNACE); } // butcher
      if (j === 2) { f(a0 + 1, b1 - 1, B.FURNACE); f(a0 + 2, b1 - 1, B.FURNACE); f(a1 - 1, b1 - 1, B.IRON_BLOCK); f(a1 - 1, b0 + 1, B.COAL_BLOCK); f(a0 + 1, b0 + 1, B.TORCH); } // blacksmith
      if (j === 3) { f(a1 - 1, b1 - 1, B.CHEST); f(a0 + 1, b1 - 1, B.LOG); f(a0 + 2, b1 - 1, B.LOG); } // fisherman
      if (j === 4) { for (let q = 0; q < 3; q++) f(a1 - 1, b0 + 1 + q, WOOL0 + [0, 2, 6][q]); } // shepherd: coloured wool
      if (j === 5) { f(a1 - 1, b1 - 1, B.COBBLE); f(a1 - 2, b1 - 1, B.BRICKS); f(a0 + 1, b1 - 1, B.TABLE); f(a1 - 1, b0 + 1, B.COBBLE); } // mason
      if (j < 0 && rr(gx, gz, k, seed, 830) < 0.6) f(a1 - 1, b1 - 1, B.CHEST);
      if (j < 0 && rr(gx, gz, k, seed, 831) < 0.5) f(a0 + 1, b1 - 1, B.TABLE);
      f(r.ma, r.mb, B.TORCH);
      slots.push([b.w(r.ma, r.mb)[0], L + 1, b.w(r.ma, r.mb)[1], 'v', isJob ? j : Math.floor(rr(gx, gz, k, seed, 832) * JOBS_N)]);
    });
    // a field: tilled soil in two rows either side of a water channel, ripe wheat on it
    { const fa0 = -18, fa1 = -12, fb0 = -8, fb1 = -3; // (the last plot of the list, which no house took)
      const taken = order.slice(0, nHouses).some((p) => p[0] === -18 && p[2] === -8);
      if (!taken) { b.fill(fa0 - 1, fa1 + 1, L + 1, L + 2, fb0 - 1, fb1 + 1, 0); b.ring(fa0 - 1, fa1 + 1, L, L, fb0 - 1, fb1 + 1, B.PLANKS); b.fill(fa0, fa1, L, L, fb0, fb1, B.FARMLAND_WET); for (let a = fa0; a <= fa1; a++) { b.set(a, L, -6, B.WATER); for (let bb = fb0; bb <= fb1; bb++) if (bb !== -6) b.set(a, L + 1, bb, WHEAT0 + 7); } }
    }
    for (const [a, bb] of [[3, 3], [-3, -3], [3, -3], [-3, 3]]) slots.push([b.w(a, bb)[0], L + 1, b.w(a, bb)[1], 'd', rr(gx, gz, a + bb, seed, 840) < 0.5 ? 0 : 1]);
    b.kind = 'village'; b.key = `v${gx},${gz}`; b.X = x; b.Z = z; b.force = true; b.slots = slots; b.water = water; b.L = L; b.radius = 22;
    b.box = [x - 24, x + 24, z - 24, z + 24];
    return b;
  }
  return null;
}

/* ---------- the desert shrine ---------- */
// A stepped sandstone pyramid with a hollow hall full of chests and skeletons. Only in deserts, and very rare.
function makeShrine(seed, gx, gz) {
  const SL = seaOf(GEN), col = (x, z) => column(x, z, seed, GEN), ox = gx * SHRINE_CELL, oz = gz * SHRINE_CELL;
  for (let i = 0; i < 80; i++) {
    const x = ox + 40 + Math.floor(rr(gx, gz, i, seed, 901) * (SHRINE_CELL - 80)), z = oz + 40 + Math.floor(rr(gx, gz, i, seed, 902) * (SHRINE_CELL - 80));
    const c0 = col(x, z); if (c0.h < SL + 3 || c0.h > SL + 20 || biomeKind(x, z, seed, GEN) !== 1) continue;
    let lo = 1e9, hi = -1e9, sum = 0, n = 0, ok = true;
    for (let a = -13; a <= 13; a += 3) for (let b = -13; b <= 13; b += 3) { const h = col(x + a, z + b).h; lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h; n++; if (h < SL + 2 || biomeKind(x + a, z + b, seed, GEN) !== 1) ok = false; }
    if (!ok || hi - lo > 3) continue;
    const L = Math.round(sum / n), [dx, dz] = DIRS[Math.floor(rr(gx, gz, i, seed, 903) * 4)], b = new Build(x, z, dx, dz);
    const w = (y) => 9 - Math.floor((y - L - 1) / 2); // half width of the outer wall at height y
    b.flat = { x0: x - 13, x1: x + 13, z0: z - 13, z1: z + 13, y: L, top: B.SAND, under: B.SANDSTONE };
    b.fill(-10, 10, L, L, -10, 10, B.SANDSTONE);
    for (let y = L + 1; y <= L + 9; y++) { const h = Math.max(1, w(y) > 5 ? w(y) : 5 - (y - L - 8)); b.fill(-h, h, y, y, -h, h, B.SANDSTONE); if (y === L + 4 || y === L + 8) b.ring(-h, h, y, y, -h, h, WOOL0 + 1); }
    for (let y = L + 1; y <= L + 6; y++) { const wi = w(y) - 2; b.fill(-wi, wi, y, y, -wi, wi, 0); } // the hall
    b.set(0, L + 10, 0, B.GOLD_BLOCK);
    b.fill(7, 10, L + 1, L + 3, -1, 1, 0); b.fill(7, 10, L, L, -1, 1, B.SANDSTONE); // the doorway (a = 7..10, three wide, three tall)
    for (const [a, bb] of [[-3, -3], [-3, 3], [3, -3], [3, 3]]) b.fill(a, a, L + 1, L + 6, bb, bb, B.SANDSTONE);
    for (let a = -6; a <= 6; a++) for (let bb = -6; bb <= 6; bb++) if ((a + bb) % 4 === 0 && Math.abs(a) < 6 && Math.abs(bb) < 6 && rr(a, bb, 1, seed, 905) < 0.5) b.set(a, L, bb, WOOL0 + 1);
    b.set(0, L + 1, 0, B.GOLD_BLOCK); for (const [a, bb] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) b.set(a, L + 1, bb, B.CHEST);
    const cs = []; for (const t of [-5, -3, 0, 3, 5]) { cs.push([-6, t], [t, -6], [t, 6]); if (Math.abs(t) > 1) cs.push([6, t]); }
    cs.forEach(([a, bb], k) => { if (rr(a + 9, bb, k, seed, 906 + i) < 0.7) b.set(a, L + 1, bb, B.CHEST); });
    for (const [a, bb] of [[7, -2], [7, 2], [-6, -6], [-6, 6]]) b.set(a, L + 1, bb, B.TORCH);
    const slots = [], nSk = 12 + Math.floor(rr(gx, gz, i, seed, 907) * 5);
    for (let k = 0; k < nSk; k++) { const a = -5 + Math.floor(rr(gx, gz, k, seed, 908 + i) * 11), bb = -5 + Math.floor(rr(gx, gz, k, seed, 909 + i) * 11); const [wx, wz] = b.w(a, bb); slots.push([wx + 0.5, L + 1, wz + 0.5]); }
    b.kind = 'shrine'; b.key = `s${gx},${gz}`; b.X = x; b.Z = z; b.force = true; b.slots = slots; b.L = L; b.radius = 14;
    b.box = [x - 14, x + 14, z - 14, z + 14];
    return b;
  }
  return null;
}

/* ---------- looking structures up ---------- */
const cellsOf = (kind, size, seed, x0, x1, z0, z1, make) => { // the structures of one kind whose cell touches the box
  const out = []; for (let gz = Math.floor(z0 / size); gz <= Math.floor(z1 / size); gz++) for (let gx = Math.floor(x0 / size); gx <= Math.floor(x1 / size); gx++) {
    const chance = kind === 'o' ? OUTPOST_CHANCE : kind === 'w' ? 0.2 : kind === 'v' ? VILLAGE_CHANCE : kind === 's' ? SHRINE_CHANCE : 0.5;
    if (rr(gx, gz, 0, seed, kind === 'o' ? 731 : kind === 'w' ? 732 : kind === 'v' ? 734 : kind === 's' ? 735 : 733) >= chance) continue;
    const s = cell(kind, seed, gx, gz, () => make(seed, gx, gz)); if (s) out.push(s);
  }
  return out;
};
export function structuresIn(seed, x0, x1, z0, z1) {
  return [...cellsOf('o', OUTPOST_CELL, seed, x0, x1, z0, z1, makeOutpost), ...cellsOf('w', WRECK_CELL, seed, x0, x1, z0, z1, (s, gx, gz) => makeWreck(s, gx, gz, false)), ...cellsOf('b', BEACHWRECK_CELL, seed, x0, x1, z0, z1, (s, gx, gz) => makeWreck(s, gx, gz, true)), ...cellsOf('v', VILLAGE_CELL, seed, x0, x1, z0, z1, makeVillage), ...cellsOf('s', SHRINE_CELL, seed, x0, x1, z0, z1, makeShrine)];
}
// Outposts within r blocks of a point (the server puts ships in their docks).
export const outpostsNear = (seed, x, z, r) => cellsOf('o', OUTPOST_CELL, seed, x - r, x + r, z - r, z + r, makeOutpost).filter((o) => Math.hypot(o.X - x, o.Z - z) <= r);
export const villagesNear = (seed, x, z, r) => cellsOf('v', VILLAGE_CELL, seed, x - r, x + r, z - r, z + r, makeVillage).filter((o) => Math.hypot(o.X - x, o.Z - z) <= r);
export const shrinesNear = (seed, x, z, r) => cellsOf('s', SHRINE_CELL, seed, x - r, x + r, z - r, z + r, makeShrine).filter((o) => Math.hypot(o.X - x, o.Z - z) <= r);
// What kind of loot a chest of the world holds: 'outpost', 'wreck' or null for an ordinary one (decided by where it stands).
export function lootKindAt(seed, x, y, z) {
  for (const s of structuresIn(seed, x, x, z, z)) for (const c of s.chests) if (c[0] === x && c[1] === y && c[2] === z) return s.kind === 'outpost' ? 'outpost' : s.kind === 'village' ? 'village' : s.kind === 'shrine' ? 'shrine' : 'wreck';
  return null;
}

/* ---------- stamping onto a chunk ---------- */
const soft = (v) => v === 0 || isWater(v) || v === B.SEAWEED || isPlant(v) || isLeaf(v) || v === B.SNOW || (v >= 55 && v <= 75);
export function stampStructures(d, cx, cz, seed) {
  const ox = cx * CS, oz = cz * CS, list = structuresIn(seed, ox, ox + CS - 1, oz, oz + CS - 1);
  if (!list.length) return;
  const SL = seaOf(GEN);
  for (const s of list) {
    const [bx0, bx1, bz0, bz1] = s.box; if (bx1 < ox || bx0 >= ox + CS || bz1 < oz || bz0 >= oz + CS) continue;
    if (s.kind === 'outpost') { // level the beach under and around the compound: sand up to the floor, clear sky above, so nothing stands in the middle of it
      const [a0, a1, b0, b1] = s.pad, F = SL + 1;
      for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) {
        const [wx, wz] = s.w(a, b), x = wx - ox, z = wz - oz; if (x < 0 || x >= CS || z < 0 || z >= CS) continue;
        for (let y = F - 6; y <= F; y++) { const i = idx(x, y, z); if (soft(d[i]) || y === F) d[i] = B.SAND; }
        for (let y = F + 1; y <= Math.min(CH - 1, F + 16); y++) d[idx(x, y, z)] = 0;
      }
    } else if (s.flat) { // a village or a shrine: the ground is levelled (filled below, cut above) and the sky above is cleared
      const f = s.flat;
      for (let wz = Math.max(f.z0, oz); wz <= Math.min(f.z1, oz + CS - 1); wz++) for (let wx = Math.max(f.x0, ox); wx <= Math.min(f.x1, ox + CS - 1); wx++) {
        const x = wx - ox, z = wz - oz;
        for (let y = Math.max(1, f.y - 8); y <= f.y; y++) { const i = idx(x, y, z); if (soft(d[i]) || y >= f.y - 1) d[i] = y === f.y ? f.top : f.under; }
        for (let y = f.y + 1; y <= Math.min(CH - 1, f.y + 18); y++) d[idx(x, y, z)] = 0;
      }
    } else if (s.clearBox) {
      const [x0, x1, z0, z1] = s.clearBox.box;
      for (let wz = Math.max(z0, oz); wz <= Math.min(z1, oz + CS - 1); wz++) for (let wx = Math.max(x0, ox); wx <= Math.min(x1, ox + CS - 1); wx++) for (let y = s.clearBox.y0; y <= Math.min(CH - 1, s.clearBox.y1); y++) d[idx(wx - ox, y, wz - oz)] = 0;
    }
    for (const [wx, y, wz, id] of s.bl || (s.bl = s.blocks())) {
      const x = wx - ox, z = wz - oz; if (x < 0 || x >= CS || z < 0 || z >= CS || y < 1 || y >= CH) continue;
      const i = idx(x, y, z); if (id === 0) { if (!isWater(d[i]) || s.kind === 'outpost' || s.force) d[i] = 0; continue; } // (an air cell in the stamp: a gate or doorway)
      if (soft(d[i]) || s.kind === 'outpost' || s.force) d[i] = id;
    }
  }
}
