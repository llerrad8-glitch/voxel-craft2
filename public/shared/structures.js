// Generation 11 structures (plus villages and desert shrines), worked out from the seed alone (the browser and the server build exactly the same ones):
//   - the PIRATE OUTPOST: a walled camp on a beach with cannon towers, a lodge, an armory, a watchtower with a flag and a long dock with berths for ships;
//   - the SHIPWRECK: a damaged pirate ship lying on the sea floor (fairly rare), and now and then one washed up on a beach (rarer, and more broken);
//   - the VILLAGE: a well, houses, a smithy, a butcher's, a stall and farms, always within a short walk of a river or the sea (the server fills it with villagers and defenders);
//   - the DESERT SHRINE: a very rare sandstone temple in the desert, with a crypt under it, full of chests and skeletons.
// The world is cut into square cells; each cell may hold one of each kind, anywhere inside it (kept away from the cell's edge so a structure never crosses into the next cell).
// A structure is worked out once per cell (stamp list in world coordinates) and every chunk it touches copies its own part: no chunk needs to know about its neighbours.
import { B, CS, CH, idx, column, seaOf, hash3, isWater, isPlant, isLeaf, cannonId, bedId, doorId, WOOL0, WHEAT0 } from './world.js';
import { pirateShipBlocks, unbk } from './ships.js';
import { makeRuin, makeMineshaft, villageMine, RUIN_CELL, MINE_CELL, setRuinGen, getRuinGen } from './ruins.js';

export const OUTPOST_CELL = 160, WRECK_CELL = 96, BEACHWRECK_CELL = 192, VILLAGE_CELL = 224, SHRINE_CELL = 336;
const OUTPOST_CHANCE = 0.25; // (it was 0.6: forts are now far less common)
let GEN = 11; // (the generation whose terrain the structure being made stands on: 13 for generation-13 worlds, whose coasts and deserts are shaped differently)
const gn = (g) => (g === true ? 12 : !g ? 11 : g); // (the callers once passed true/false for generation 12 or not; now they pass the generation itself)
const cache = new Map();
const cell = (kind, seed, gx, gz, make, g = false) => { const n = gn(g), k = kind + n + ':' + seed + ':' + gx + ',' + gz; if (cache.has(k)) return cache.get(k); const pg = GEN, pr = getRuinGen(); GEN = n >= 14 ? 14 : n >= 13 ? 13 : 11; setRuinGen(n >= 14 ? 14 : n >= 13 ? 13 : 12); let v; try { v = make(); } finally { GEN = pg; setRuinGen(pr); } cache.set(k, v); if (cache.size > 600) cache.delete(cache.keys().next().value); return v; };
export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const rr = (a, b, c, s, n) => hash3(a, b, c, s + n); // a number in [0, 1)

// A little builder in the structure's own frame: a runs toward the sea, b runs along the shore, y is a world height. Turned into world blocks by place().
export class Build {
  constructor(px, pz, dx, dz) { this.px = px; this.pz = pz; this.dx = dx; this.dz = dz; this.lx = -dz; this.lz = dx; this.m = new Map(); this.chests = []; }
  w(a, b) { return [this.px + a * this.dx + b * this.lx, this.pz + a * this.dz + b * this.lz]; }
  dir(a, b) { return [a * this.dx + b * this.lx, a * this.dz + b * this.lz]; } // a direction in the frame -> a world direction
  set(a, y, b, id) { const [x, z] = this.w(a, b); this.m.set(x + ',' + y + ',' + z, [x, y, z, id]); if (id === B.CHEST) this.chests.push([x, y, z]); }
  fill(a0, a1, y0, y1, b0, b1, id) { for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) for (let y = y0; y <= y1; y++) this.set(a, y, b, id); }
  ring(a0, a1, y0, y1, b0, b1, id) { for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) if (a === a0 || a === a1 || b === b0 || b === b1) for (let y = y0; y <= y1; y++) this.set(a, y, b, id); }
  cannon(a, y, b, ca, cb) { const [wx, wz] = this.dir(ca, cb); this.set(a, y, b, cannonId(wx, wz)); }
  bed(a, y, b, ca, cb, col) { const [wx, wz] = this.dir(ca, cb), d = DIRS.findIndex(([p, q]) => p === wx && q === wz); this.set(a, y, b, bedId(col, false, d)); this.set(a + ca, y, b + cb, bedId(col, true, d)); }
  door(a, y, b, ca, cb, open = false) { const [wx, wz] = this.dir(ca, cb), d = DIRS.findIndex(([p, q]) => p === wx && q === wz); this.set(a, y, b, doorId(false, open, d)); this.set(a, y + 1, b, doorId(true, open, d)); } // a door in the doorway at (a, b): its closed panel stands on the side the direction (ca, cb) points to
  blocks() { return [...this.m.values()]; }
  absorb(o) { for (const [k, v] of o.m) this.m.set(k, v); for (const c of o.chests) this.chests.push(c); if (o.ck) for (const [k, v] of o.ck) (this.ck || (this.ck = new Map())).set(k, v); } // (copy another builder's blocks into this one)
  spot(a, y, b) { const [x, z] = this.w(a, b); return [x + 0.5, y, z + 0.5]; } // a place to stand (feet at y), in world coordinates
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
  // the garrison (the server puts these pirates on their spots when somebody comes near): a few in the courtyard, a pistol lookout on one cannon tower and a shotgun pirate on the other
  b0.spawns = [];
  { const cells = [];
    for (let a = -17; a <= -9; a++) for (let b = -3; b <= 3; b++) cells.push([a, b]);
    for (let a = -7; a <= -5; a++) for (let b = -9; b <= 9; b++) if (!(a === -5 && Math.abs(b) === 6)) cells.push([a, b]);
    for (let i = 0; i < 6; i++) { const c = cells.splice(Math.floor(rr(gx, gz, i, seed, 751) * cells.length), 1)[0]; b0.spawns.push({ t: 'pirate', p: b0.spot(c[0], F + 1.01, c[1]), aux: i % 2 === 0 ? 0 : 1 }); }
    const sg = rr(gx, gz, 0, seed, 752) < 0.5 ? 0 : 1; // which of the two cannon towers holds the shotgun pirate
    [[A1 - 1, Bm + 1], [A1 - 1, Bp - 1]].forEach(([ca, cb], k) => b0.spawns.push({ t: 'pirate', p: b0.spot(ca, F + 7.01, cb), aux: k === sg ? 2 : 1, perch: true }));
  }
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
  { const px = [], pz = []; for (const [a, bb] of [[b0.pad[0], b0.pad[2]], [b0.pad[1], b0.pad[3]]]) { const [wx, wz] = b0.w(a, bb); px.push(wx); pz.push(wz); } // generation 13: the pad is a ground plan that the land is blended into on every side
    const r = [Math.min(...px), Math.max(...px), Math.min(...pz), Math.max(...pz), F], R = 9; b0.terra = { rects: [r], R, ground: B.SAND, base: B.SAND, clear: 16, wet: true, bound: [Math.min(b0.box[0], r[0] - R - 1), Math.max(b0.box[1], r[1] + R + 1), Math.min(b0.box[2], r[2] - R - 1), Math.max(b0.box[3], r[3] + R + 1)] }; }
  return b0;
}

/* ---------- villages ---------- */
// A village stands on level ground within a short walk of a river or the sea. A well in the middle, a ring of eight plots round it (houses, a smithy, a butcher's, a stall) with
// gravel streets between them, a farm or two further out, lamp posts. The ground is levelled to G (the grass surface), buildings stand on it: floor at G, walls G + 1 to G + 3.
// In a plot's own frame a runs toward the well (the door is in the wall at a = 3) and b runs along it. The server spawns the villagers and defenders from `spawns`.
let VM = null; // (made on first use: this file and world.js import each other, so B does not exist yet while this module loads)
export const vmats = () => VM || (VM = [
  { wall: B.PLANKS, post: B.LOG, roof: B.SPRUCE_PLANKS, floor: B.PLANKS, ground: B.GRASS, base: B.DIRT, path: B.ROAD, trim: B.COBBLE },
  { wall: B.SANDSTONE, post: B.SANDSTONE, roof: B.SANDSTONE, floor: B.SANDSTONE, ground: B.SAND, base: B.SAND, path: B.ROAD, trim: B.SANDSTONE },
  { wall: B.SPRUCE_PLANKS, post: B.SPRUCE_LOG, roof: B.PACKED_SNOW, floor: B.SPRUCE_PLANKS, ground: B.GRASS, base: B.DIRT, path: B.ROAD, trim: B.COBBLE },
]);
const PLOTS = [[-12, -12], [0, -12], [12, -12], [-12, 0], [12, 0], [-12, 12], [0, 12], [12, 12]];
const PLOT_TYPES = ['house', 'smithy', 'house', 'butcher', 'house', 'stall', 'house', 'house'];
const FARMS = [[-24, 0], [24, 0], [0, -24], [0, 24]];
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
const TORCH_ID = 31;
const roofPyramid = (b, y, id) => { for (let k = 0; k < 5; k++) b.fill(-4 + k, 4 - k, y + k, y + k, -4 + k, 4 - k, id); };
export function buildHouse(b, G, M, col, o = null) { // o (generation 13): { ha, hb, wh, roof: 'pyr' | 'gable' | 'flat', door }: half depth toward the street, half width, wall height. Without it: the old 7 x 7 house with a hip roof.
  const ha = o ? o.ha : 3, hb = o ? o.hb : 3, wh = o ? o.wh : 3, roof = o ? o.roof : 'pyr', y0 = G + wh + 1;
  b.fill(-ha, ha, G, G, -hb, hb, M.floor); b.fill(-ha + 1, ha - 1, G + 1, G + wh, -hb + 1, hb - 1, 0);
  b.ring(-ha, ha, G + 1, G + wh, -hb, hb, M.wall);
  for (const a of [-ha, ha]) for (const c of [-hb, hb]) b.fill(a, a, G + 1, G + wh, c, c, M.post);
  b.fill(ha, ha, G + 1, G + 2, 0, 0, 0); // the doorway, toward the street (or the well)
  if (o && o.door) { b.door(ha, G + 1, 0, 1, 0); b.set(ha + 1, G, 0, M.path); b.set(ha + 1, G + 1, 1, TORCH_ID); } // a wooden door that swings, a path to the street and a lamp beside it
  const win = [[-ha, 0], [0, -hb], [0, hb]]; // windows: the middle of the back and side walls, and either side of the door
  if (o) { if (ha >= 4) win.push([-2, -hb], [2, -hb], [-2, hb], [2, hb]); if (hb >= 4) win.push([-ha, -2], [-ha, 2]); if (hb >= 3) win.push([ha, -(hb - 1)], [ha, hb - 1]); } else win.push([3, -2], [3, 2]);
  for (const [a, c] of win) b.set(a, G + 2, c, B.GLASS);
  if (roof === 'flat') { b.fill(-ha - 1, ha + 1, y0, y0, -hb - 1, hb + 1, M.roof); b.ring(-ha - 1, ha + 1, y0 + 1, y0 + 1, -hb - 1, hb + 1, M.trim || M.wall); }
  else for (let k = 0; ; k++) { const a0 = -(ha + 1) + k, a1 = ha + 1 - k, c0 = roof === 'gable' ? -(hb + 1) : -(hb + 1) + k, c1 = roof === 'gable' ? hb + 1 : hb + 1 - k; if (a0 > a1 || c0 > c1) break; b.fill(a0, a1, y0 + k, y0 + k, c0, c1, M.roof); }
  b.bed(-ha + 1, G + 1, -(hb - 1), 1, 0, col); b.bed(-ha + 1, G + 1, hb - 1, 1, 0, (col + 3) % 7);
  b.set(-ha + 1, G + 1, 0, B.CHEST); b.set(ha - 1, G + 1, -(hb - 1), B.TABLE);
  const ta = ha >= 3 ? ha - 2 : ha - 1; b.set(ta, G + 1, hb - 1, TORCH_ID); if (ta !== ha - 1) b.set(ta, G + 1, -(hb - 1), TORCH_ID);
  if (o && hb >= 4) { b.set(-ha + 1, G + 1, 1, B.FURNACE); b.set(-ha + 1, G + 1, -1, B.TABLE); }
  if (o && ha >= 4) b.set(0, G + 1, hb - 1, B.CHEST);
}
export function buildShed(b, G, M, kind) { // an open-fronted workshop: back wall and half side walls, a roof, and its tools
  b.fill(-3, 3, G, G, -3, 3, M.trim);
  b.fill(-3, -3, G + 1, G + 3, -3, 3, M.trim);
  for (const c of [-3, 3]) b.fill(-3, 1, G + 1, G + 3, c, c, M.trim);
  for (const c of [-3, 3]) b.fill(3, 3, G + 1, G + 3, c, c, M.post);
  b.fill(-4, 4, G + 4, G + 4, -4, 4, M.roof); b.fill(-3, 3, G + 5, G + 5, -3, 3, M.roof);
  if (kind === 'butcher') { for (let c = -4; c <= 4; c++) b.set(4, G + 4, c, c & 1 ? B.WOOL : WOOL0); } // a striped awning
  if (kind === 'mason') { b.set(-2, G + 1, -2, B.COBBLE); b.set(-2, G + 2, -2, B.MOSSY); b.set(-2, G + 1, 2, B.BRICKS); b.set(-2, G + 2, 2, B.BRICKS); b.set(-2, G + 1, 0, B.CHEST); b.set(0, G + 1, -2, B.STONE); b.set(0, G + 1, 2, B.TABLE); }
  else if (kind === 'tanner') { b.set(-2, G + 1, -2, B.FURNACE); b.set(-2, G + 1, 0, B.CHEST); for (const c of [-2, -1, 1, 2]) { b.set(-3, G + 2, c, WOOL0 + 1); } b.set(0, G + 1, -2, B.TABLE); b.set(0, G + 1, 2, B.WOOL); }
  else if (kind === 'jeweler') { b.set(-2, G + 1, -2, B.GOLD_BLOCK); b.set(-2, G + 1, 2, B.DIAMOND_BLOCK); b.set(-2, G + 1, 0, B.CHEST); b.set(0, G + 1, -2, B.GLASS); b.set(0, G + 1, 2, B.TABLE); if (M.gems) { b.set(-1, G + 1, -2, B.RUBY_BLOCK); b.set(-1, G + 1, 2, B.SAPPHIRE_BLOCK); } } // (generation 13: blocks of ruby and sapphire on display too)
  else { b.set(-2, G + 1, -2, B.FURNACE); b.set(-2, G + 1, 2, B.FURNACE); b.set(-2, G + 1, 0, B.CHEST);
  b.set(0, G + 1, -2, kind === 'smithy' ? B.IRON_BLOCK : B.TABLE); b.set(0, G + 1, 2, kind === 'smithy' ? B.COAL_BLOCK : B.TABLE); }
  b.set(1, G + 1, -3, TORCH_ID); b.set(1, G + 1, 3, TORCH_ID);
}
export function buildStall(b, G, M) {
  b.fill(-3, 3, G, G, -3, 3, M.floor);
  for (const a of [-3, 3]) for (const c of [-3, 3]) { b.fill(a, a, G + 1, G + 3, c, c, M.post); }
  for (let a = -4; a <= 4; a++) for (let c = -4; c <= 4; c++) b.set(a, G + 4, c, (a + c) & 1 ? B.WOOL : WOOL0 + 1); // a striped cloth roof
  b.fill(1, 1, G + 1, G + 1, -2, 2, M.wall); b.set(-1, G + 1, 0, B.CHEST); b.set(-2, G + 1, -2, TORCH_ID); b.set(-2, G + 1, 2, TORCH_ID);
}
export function buildFarm(b, G, seed, k, crop = 0) { // crop: 0 wheat, 1 carrots, 2 potatoes
  const C0 = crop === 1 ? 225 : 229;
  for (let a = -4; a <= 4; a++) for (let c = -4; c <= 4; c++) {
    if (Math.abs(a) === 4 || Math.abs(c) === 4) continue;
    if (c === 0) b.set(a, G, 0, B.WATER); // a ditch of water down the middle
    else { b.set(a, G, c, B.FARMLAND_WET); b.set(a, G + 1, c, crop ? C0 + 1 + Math.floor(hash3(a, c, k, seed + 761) * 3) : WHEAT0 + 3 + Math.floor(hash3(a, c, k, seed + 761) * 5)); }
  }
  for (const a of [-4, 4]) for (const c of [-4, 4]) { b.set(a, G + 1, c, B.LOG); b.set(a, G + 2, c, TORCH_ID); }
}
export function buildWell(b, G, M) {
  b.fill(-5, 5, G, G, -5, 5, M.path);
  b.ring(-1, 1, G + 1, G + 1, -1, 1, B.COBBLE); b.set(0, G, 0, B.WATER); b.set(0, G - 1, 0, B.WATER); b.fill(-1, 1, G, G, -1, 1, B.COBBLE); b.set(0, G, 0, B.WATER);
  for (const a of [-1, 1]) for (const c of [-1, 1]) b.fill(a, a, G + 2, G + 4, c, c, B.LOG);
  b.fill(-1, 1, G + 5, G + 5, -1, 1, M.roof); b.set(0, G + 6, 0, TORCH_ID);
  for (const a of [-5, 5]) for (const c of [-5, 5]) { b.fill(a, a, G + 1, G + 2, c, c, B.LOG); b.set(a, G + 3, c, TORCH_ID); } // lamp posts at the corners of the square
}
const mkMiner = (seed, gx, gz, i) => { let a = (hash3(gx, i, gz, seed + 790) * 4294967296) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
function makeVillage(seed, gx, gz, g = false) {
  const v12 = gn(g) >= 12; if (gn(g) >= 13) return makeVillage13(seed, gx, gz, g);
  const SL = seaOf(GEN), col = (x, z) => column(x, z, seed, GEN), ox = gx * VILLAGE_CELL, oz = gz * VILLAGE_CELL;
  for (let i = 0; i < 24; i++) {
    const x = ox + 60 + Math.floor(rr(gx, gz, i, seed, 741) * (VILLAGE_CELL - 120)), z = oz + 60 + Math.floor(rr(gx, gz, i, seed, 742) * (VILLAGE_CELL - 120));
    const c0 = col(x, z); if (c0.h < SL + 1 || c0.h > SL + 8) continue;
    let water = null; // a river or the sea within 8 to 26 blocks (a few columns of water side by side, so a puddle does not count)
    for (let t = 8; t <= 26 && !water; t += 3) for (const [dx, dz] of DIRS8) { const wx = x + Math.round(dx * t), wz = z + Math.round(dz * t); if (col(wx, wz).h < SL && [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([p, q]) => col(wx + p, wz + q).h < SL).length >= 3) { water = [wx, wz]; break; } }
    if (!water) continue;
    const hs = []; for (const [pa, pb] of [[0, 0], ...PLOTS]) { const h = col(x + pa, z + pb).h; if (h >= SL) hs.push(h); }
    if (hs.length < 6) continue;
    hs.sort((p, q) => p - q); const G = Math.max(SL + 1, hs[hs.length >> 1]);
    const flat = (pa, pb) => { for (const u of [-4, 0, 4]) for (const v of [-4, 0, 4]) { const h = col(x + pa + u, z + pb + v).h; if (h < SL || Math.abs(h - G) > 3) return false; } return true; };
    if (!flat(0, 0)) continue;
    const plots = PLOTS.map((p, k) => [p, k]).filter(([p]) => flat(p[0], p[1]));
    if (plots.length < 5) continue;
    const box = [x - 31, x + 31, z - 31, z + 31];
    if (cellsOf('o', OUTPOST_CELL, seed, box[0] - 40, box[1] + 40, box[2] - 40, box[3] + 40, makeOutpost, g).some((o) => o.box[1] > box[0] && o.box[0] < box[1] && o.box[3] > box[2] && o.box[2] < box[3])) continue;
    const st = c0.b === 1 ? 1 : c0.b === 2 || c0.b === 3 ? 2 : 0, M = v12 ? vmats()[st] : { ...vmats()[st], path: [B.GRAVEL, B.SANDSTONE, B.GRAVEL][st] }, V = new Build(x, z, 1, 0), rot = Math.floor(rr(gx, gz, i, seed, 743) * 8);
    V.kind = 'village'; V.key = `v${gx},${gz}`; V.X = x; V.Z = z; V.G = G; V.style = st; V.spawns = []; V.water = water; V.box = box;
    // the ground: every dry column of the square round the well, and of each farm, is levelled to G
    const land = new Set(), cols = [];
    const level = (x0, x1, z0, z1) => { for (let wx = x0; wx <= x1; wx++) for (let wz = z0; wz <= z1; wz++) { if (land.has(wx + ',' + wz)) continue; if (col(wx, wz).h >= SL) { land.add(wx + ',' + wz); cols.push([wx, wz]); } } };
    level(x - 17, x + 17, z - 17, z + 17);
    const farms = FARMS.map((p, k) => [p, k]).filter(([p, k]) => rr(gx, gz, k, seed, 744) < 0.75 && flat(p[0], p[1]));
    for (const [[pa, pb]] of farms) level(x + pa - 5, x + pa + 5, z + pb - 5, z + pb + 5);
    // generation 12: a mine under the village, with a little hut at one corner for its stair (the corner must be flat too)
    let mineSlot = null;
    if (v12 && rr(gx, gz, i, seed, 780) < 0.8) { const cs = [[24, 24], [-24, 24], [24, -24], [-24, -24]], o0 = Math.floor(rr(gx, gz, i, seed, 781) * 4); for (let k = 0; k < 4 && !mineSlot; k++) { const p = cs[(k + o0) % 4]; if (flat(p[0], p[1])) mineSlot = p; } }
    if (mineSlot) level(x + mineSlot[0] - 5, x + mineSlot[0] + 5, z + mineSlot[1] - 5, z + mineSlot[1] + 5);
    V.pad = { G, ground: M.ground, base: M.base, cols, clear: 16 };
    // streets: the gaps between the plots, and the square round the well
    for (let a = -17; a <= 17; a++) for (let b = -17; b <= 17; b++) if ((Math.abs(a) >= 5 && Math.abs(a) <= 7) || (Math.abs(b) >= 5 && Math.abs(b) <= 7)) if (land.has((x + a) + ',' + (z + b))) V.set(a, G, b, M.path);
    const well = new Build(x, z, 1, 0); buildWell(well, G, M); V.absorb(well);
    let hn = 0, villagers = 0;
    const JOBS_HOUSE = [3, 4, 7, 6, 0];
    for (const [[pa, pb], k] of plots) {
      const [dx, dz] = Math.abs(pa) >= Math.abs(pb) && pa !== 0 ? [-Math.sign(pa), 0] : [0, -Math.sign(pb)], b = new Build(x + pa, z + pb, dx, dz), type = PLOT_TYPES[(k + rot) % 8];
      const fresh = (job) => { V.spawns.push({ t: 'villager', p: b.spot(0, G + 1.01, 0), aux: job }); villagers++; };
      if (type === 'house') { buildHouse(b, G, M, (hn * 2 + rot) % 7); fresh(JOBS_HOUSE[hn % JOBS_HOUSE.length]); if (hn % 2 === 0) { V.spawns.push({ t: 'villager', p: b.spot(0, G + 1.01, -1), aux: JOBS_HOUSE[(hn + 2) % JOBS_HOUSE.length] }); villagers++; } hn++; }
      else if (type === 'stall') { buildStall(b, G, M); V.spawns.push({ t: 'villager', p: b.spot(0, G + 1.01, 1), aux: 4 }); villagers++; }
      else { buildShed(b, G, M, type); if (type === 'smithy') { V.spawns.push({ t: 'villager', p: b.spot(0, G + 1.01, 0), aux: 1 }, { t: 'villager', p: b.spot(1, G + 1.01, 1), aux: 5 }); villagers += 2; } else { V.spawns.push({ t: 'villager', p: b.spot(0, G + 1.01, 0), aux: 2 }); villagers++; } }
      V.absorb(b);
    }
    let fk = 0; for (const [[pa, pb], k] of farms) { const [dx, dz] = pa !== 0 ? [-Math.sign(pa), 0] : [0, -Math.sign(pb)], b = new Build(x + pa, z + pb, dx, dz); buildFarm(b, G, seed, k, v12 ? Math.floor(rr(gx, gz, k, seed, 746) * 3) : 0); V.absorb(b); V.spawns.push({ t: 'villager', p: b.spot(4, G + 1.01, 3), aux: fk++ % 2 === 0 ? 0 : 6 }); villagers++; }
    for (let k = 0; k < 4 + (hn >> 1); k++) { const a = [[3, 0], [-3, 0], [0, 3], [0, -3], [8, 6], [-8, -6]][k % 6]; V.spawns.push({ t: 'defender', p: V.spot(a[0], G + 1.01, a[1]), aux: k % 3 }); }
    if (mineSlot) {
      const [ha, hb] = mineSlot, da = -Math.sign(ha), mb = new Build(x + ha, z + hb, da, 0); mb.cdir = -Math.sign(hb) * da; // (the hut's frame: a toward the centre along x, c toward the centre along z)
      const inBox = (a, c) => { const [wx, wz] = mb.w(a, c); return wx > box[0] + 1 && wx < box[1] - 1 && wz > box[2] + 1 && wz < box[3] - 1; };
      const mr = mkMiner(seed, gx, gz, i), info = villageMine(V, mb, G, M, mr, inBox);
      V.absorb(mb); V.spawns.push({ t: 'villager', p: info.miner, aux: 8 }, { t: 'villager', p: info.miner2, aux: 8 }); villagers += 2; V.mine = { x: x + ha, z: z + hb };
      V.occ = [...(V.occ || []), [x + ha - 5, x + ha + 5, z + hb - 5, z + hb + 5]];
    }
    V.beds = hn * 2; V.v12 = v12;
    V.occ = [...(V.occ || []), [x - 17, x + 17, z - 17, z + 17], ...farms.map(([[pa, pb]]) => [x + pa - 5, x + pa + 5, z + pb - 5, z + pb + 5])];
    V.hasFarm = farms.length > 0; V.villagers = villagers;
    return V;
  }
  return null;
}

/* ---------- generation-13 villages ---------- */
// Every village grows by itself from its well: two to four streets run out of the square (straight, bending or crossing, some with a side street), and houses of different sizes
// and roofs stand shoulder to shoulder along both sides of every street, each with its door on the street. Workshops, stalls and farms are scattered in between. The ground under all
// of it is levelled to G, and everything round the village is blended back into the land (see `terra`), so nothing stands on a square plateau with a cliff round it.
const HOUSE_SIZES = [{ ha: 2, hb: 2, wh: 3, w: 3 }, { ha: 3, hb: 3, wh: 3, w: 5 }, { ha: 3, hb: 4, wh: 3, w: 3 }, { ha: 4, hb: 3, wh: 3, w: 2 }, { ha: 4, hb: 4, wh: 4, w: 1.5 }]; // half depth, half width, wall height, how common
const mkRng = (seed, gx, gz, i, salt) => { let a = (hash3(gx, i, gz, seed + salt) * 4294967296) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const palettes = (st) => st === 1
  ? [{}, { roof: B.PLANKS }, { wall: B.BRICKS, roof: B.SANDSTONE }, { post: B.LOG, roof: B.SPRUCE_PLANKS }]
  : st === 2
    ? [{}, { wall: B.COBBLE, roof: B.PACKED_SNOW }, { wall: B.PLANKS, post: B.LOG, roof: B.PACKED_SNOW }, { wall: B.SPRUCE_PLANKS, roof: B.SPRUCE_PLANKS, post: B.SPRUCE_LOG }]
    : [{}, { wall: B.SPRUCE_PLANKS, post: B.SPRUCE_LOG, roof: B.PLANKS }, { wall: B.COBBLE, roof: B.SPRUCE_PLANKS }, { wall: B.BRICKS, roof: B.SPRUCE_PLANKS }, { wall: B.PLANKS, roof: B.BRICKS }];
function makeVillage13(seed, gx, gz, g) {
  const SL = seaOf(GEN), ox = gx * VILLAGE_CELL, oz = gz * VILLAGE_CELL, R = 16; // (R: how far the land is blended back out round the village)
  for (let i = 0; i < 28; i++) {
    const cc = new Map(), col = (x, z) => { const k = x * 65536 + z; let v = cc.get(k); if (!v) { v = column(x, z, seed, GEN); cc.set(k, v); } return v; };
    const rng = mkRng(seed, gx, gz, i, 840);
    const x = ox + 60 + Math.floor(rr(gx, gz, i, seed, 741) * (VILLAGE_CELL - 120)), z = oz + 60 + Math.floor(rr(gx, gz, i, seed, 742) * (VILLAGE_CELL - 120));
    const c0 = col(x, z); if (c0.h < SL + 1 || c0.h > SL + 8) continue;
    let water = null; // a river or the sea within 8 to 26 blocks (a few columns of water side by side, so a puddle does not count)
    for (let t = 8; t <= 26 && !water; t += 3) for (const [dx, dz] of DIRS8) { const wx = x + Math.round(dx * t), wz = z + Math.round(dz * t); if (col(wx, wz).h < SL && [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([p, q]) => col(wx + p, wz + q).h < SL).length >= 3) { water = [wx, wz]; break; } }
    if (!water) continue;
    const hs = []; for (let u = -14; u <= 14; u += 4) for (let v = -14; v <= 14; v += 4) { const h = col(x + u, z + v).h; if (h >= SL) hs.push(h); }
    if (hs.length < 30) continue;
    hs.sort((p, q) => p - q); const G = Math.max(SL + 1, hs[hs.length >> 1]);
    const okAt = (wx, wz) => { const h = col(wx, wz).h; return h >= SL && Math.abs(h - G) <= 5; }; // dry, and not too far from the village's level
    if (!okAt(x, z)) continue;
    const st = c0.b === 1 ? 1 : c0.b === 2 || c0.b === 3 ? 2 : 0, M0 = vmats()[st];
    const pal = palettes(st), pick2 = [pal[Math.floor(rng() * pal.length)], pal[Math.floor(rng() * pal.length)]]; // two of the house styles for this village
    const scale = rng() < 0.3 ? 0.75 : rng() < 0.7 ? 1 : 1.3, wantB = Math.max(6, Math.round((6 + Math.floor(rng() * 9)) * scale));
    // the streets: arms out of the square, then side streets
    const AX = [[1, 0], [0, 1], [-1, 0], [0, -1]], d0 = Math.floor(rng() * 4), nA = [2, 2, 3, 3, 4][Math.floor(rng() * 5)];
    const armDirs = nA === 2 ? (rng() < 0.5 ? [d0, (d0 + 2) % 4] : [d0, (d0 + 1) % 4]) : nA === 3 ? [d0, (d0 + 1) % 4, (d0 + 3) % 4] : [0, 1, 2, 3];
    const streets = [], sw = (S, t, c) => [S.px + t * S.ax + c * S.nx, S.pz + t * S.az + c * S.nz];
    const streetMap = new Set(), wallMap = new Set(), sk = (a, b) => a + ',' + b;
    for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) streetMap.add(sk(x + a, z + b)); // the square round the well
    const lay = (S, t0, maxL) => { // lay the street as far as the ground allows; returns its length, 0 if it is too short to be a street
      let t = t0; for (; t <= maxL; t++) { let ok = true; for (let c = -1; c <= 1 && ok; c++) { const [wx, wz] = sw(S, t, c); if (!okAt(wx, wz) || wallMap.has(sk(wx, wz))) ok = false; } if (!ok) break; }
      S.len = t - 1; if (S.len < t0 + 6) return 0;
      for (let u = t0; u <= S.len; u++) for (let c = -1; c <= 1; c++) { const [wx, wz] = sw(S, u, c); streetMap.add(sk(wx, wz)); }
      streets.push(S); return S.len;
    };
    const arms = [];
    for (const d of armDirs) { const [ax, az] = AX[d], S = { px: x, pz: z, ax, az, nx: -az, nz: ax, arm: true, t0: 4 }, L = 12 + Math.floor(rng() * 19); if (lay(S, 4, L)) arms.push(S); }
    if (arms.length < 2) continue;
    for (const A of arms) if (A.len >= 22 && rng() < 0.5) { // a side street
      const sg = rng() < 0.5 ? 1 : -1, tb = 12 + Math.floor(rng() * (A.len - 18)), [bx, bz] = sw(A, tb, 0), S = { px: bx, pz: bz, ax: A.nx * sg, az: A.nz * sg, arm: false, t0: 2 };
      S.nx = -S.az; S.nz = S.ax; lay(S, 2, 8 + Math.floor(rng() * 9));
    }
    // the buildings: round after round, each street side offers its next free spot, until the village has all it wants
    const V = new Build(x, z, 1, 0), blds = [], rects = [[x - 6, x + 6, z - 6, z + 6]];
    const specials = ['smithy', 'butcher', 'mason', 'tanner', 'jeweler'].filter((k, n) => n < 2 || rng() < 0.55); let stalls = 0;
    V.kind = 'village'; V.key = `v${gx},${gz}`; V.X = x; V.Z = z; V.G = G; V.style = st; V.spawns = []; V.water = water; V.gen13 = true;
    const cursors = []; for (const S of streets) for (const sg of [1, -1]) cursors.push({ S, sg, t: S.t0 + (S.arm ? 3 : 1) + Math.floor(rng() * 2), done: false });
    const choose = () => {
      const r = rng();
      if (r < 0.14 && specials.length) return { kind: specials.splice(Math.floor(rng() * specials.length), 1)[0], ha: 3, hb: 3 };
      if (r < 0.22 && stalls < 2) { stalls++; return { kind: 'stall', ha: 3, hb: 3 }; }
      let tot = 0; for (const s of HOUSE_SIZES) tot += s.w; let q = rng() * tot, s = HOUSE_SIZES[0]; for (const h of HOUSE_SIZES) { if ((q -= h.w) < 0) { s = h; break; } }
      return { kind: 'house', ...s };
    };
    let guard = 0;
    while (blds.length < wantB && cursors.some((c) => !c.done) && guard++ < 400) for (const cu of cursors) {
      if (cu.done || blds.length >= wantB) continue;
      const { S, sg } = cu, spec = choose(), W = 2 * spec.hb + 1, D = 2 * spec.ha + 1;
      let placed = false;
      while (cu.t + W - 1 <= S.len + 2) {
        const t0 = cu.t, cells = [], eaves = []; let ok = true;
        for (let u = t0 - 1; u <= t0 + W && ok; u++) for (let k = 2; k <= 3 + D && ok; k++) {
          const [wx, wz] = sw(S, u, sg * k), wall = u >= t0 && u <= t0 + W - 1 && k >= 3 && k <= 2 + D;
          if (streetMap.has(sk(wx, wz))) { ok = false; break; }
          if (wall) { if (wallMap.has(sk(wx, wz)) || !okAt(wx, wz)) ok = false; cells.push([wx, wz]); } else eaves.push([wx, wz]);
        }
        if (ok) {
          for (const [wx, wz] of cells) wallMap.add(sk(wx, wz));
          const [cx, cz] = sw(S, t0 + spec.hb, sg * (3 + spec.ha)), dx = -sg * S.nx, dz = -sg * S.nz, b = new Build(cx, cz, dx, dz);
          blds.push({ ...spec, b, cx, cz, dx, dz }); rects.push([Math.min(...cells.map((q) => q[0])) - 1, Math.max(...cells.map((q) => q[0])) + 1, Math.min(...cells.map((q) => q[1])) - 1, Math.max(...cells.map((q) => q[1])) + 1]);
          cu.t = t0 + W + 1 + (rng() < 0.25 ? 1 : 0); placed = true; break;
        }
        cu.t += 2;
      }
      if (!placed) cu.done = true;
    }
    const houses = blds.filter((q) => q.kind === 'house');
    if (houses.length < 4) continue;
    // farms at the ends of the streets (and a spot beside them)
    const farms = [], flat = (cx, cz, r) => { for (let u = -r; u <= r; u += 2) for (let v = -r; v <= r; v += 2) if (!okAt(cx + u, cz + v) || wallMap.has(sk(cx + u, cz + v)) || streetMap.has(sk(cx + u, cz + v))) return false; return true; };
    const wantF = rng() < 0.2 ? 0 : 1 + (rng() < 0.45 ? 1 : 0) + (rng() < 0.15 ? 1 : 0);
    const cand = []; for (const A of arms) { cand.push(sw(A, A.len + 7, 0)); for (const sg of [1, -1]) cand.push(sw(A, Math.floor(A.len * 0.6), sg * 13)); }
    for (let k = cand.length - 1; k > 0; k--) { const j = Math.floor(rng() * (k + 1)); [cand[k], cand[j]] = [cand[j], cand[k]]; }
    for (const [fx, fz] of cand) {
      if (farms.length >= wantF) break;
      if (!flat(fx, fz, 5) || farms.some((f) => Math.abs(f[0] - fx) < 12 && Math.abs(f[1] - fz) < 12)) continue;
      farms.push([fx, fz]); for (let a = -5; a <= 5; a++) for (let c = -5; c <= 5; c++) wallMap.add(sk(fx + a, fz + c)); rects.push([fx - 6, fx + 6, fz - 6, fz + 6]);
    }
    // a mine under the village, with a hut for its stair at a free, flat corner
    let mineSlot = null;
    if (rng() < 0.8) { const s0 = Math.floor(rng() * 4); for (let k = 0; k < 4 && !mineSlot; k++) { const sx = (k + s0) & 1 ? 1 : -1, sz = (k + s0) & 2 ? 1 : -1; for (const r of [24, 28]) { if (flat(x + sx * r, z + sz * r, 5)) { mineSlot = [sx * r, sz * r]; break; } } } }
    if (mineSlot) { const [mx, mz] = [x + mineSlot[0], z + mineSlot[1]]; rects.push([mx - 6, mx + 6, mz - 6, mz + 6]); for (let a = -5; a <= 5; a++) for (let c = -5; c <= 5; c++) wallMap.add(sk(mx + a, mz + c)); }
    for (const S of streets) { const p = [sw(S, S.t0, -2), sw(S, S.len, 2)]; rects.push([Math.min(p[0][0], p[1][0]), Math.max(p[0][0], p[1][0]), Math.min(p[0][1], p[1][1]), Math.max(p[0][1], p[1][1])]); }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const r of rects) { x0 = Math.min(x0, r[0]); x1 = Math.max(x1, r[1]); z0 = Math.min(z0, r[2]); z1 = Math.max(z1, r[3]); }
    const box = [x0 - 2, x1 + 2, z0 - 2, z1 + 2];
    if (cellsOf('o', OUTPOST_CELL, seed, box[0] - 40, box[1] + 40, box[2] - 40, box[3] + 40, makeOutpost, g).some((o) => o.box[1] > box[0] - R && o.box[0] < box[1] + R && o.box[3] > box[2] - R && o.box[2] < box[3] + R)) continue;
    V.box = box; V.R = R;
    const M = { ...M0 };
    // build it all
    const well = new Build(x, z, 1, 0); buildWell(well, G, M); V.absorb(well);
    for (const S of streets) for (let u = S.t0; u <= S.len; u++) for (let c = -1; c <= 1; c++) { const [wx, wz] = sw(S, u, c); V.set(wx - x, G, wz - z, M.path); }
    let hn = 0, villagers = 0, jobN = 0; const JOBS_HOUSE = [3, 4, 7, 6, 0], colr = Math.floor(rng() * 7);
    for (const q of blds) {
      const { b, kind } = q; const o = pick2[rng() < 0.75 ? 0 : 1], Mh = { ...M, ...o, gems: true }; const here = (job, a = 0, c = 0) => { V.spawns.push({ t: 'villager', p: b.spot(a, G + 1.01, c), aux: job }); villagers++; };
      if (kind === 'house') {
        const roof = st === 1 ? ['flat', 'pyr', 'gable'][Math.floor(rng() * 3)] : ['pyr', 'gable', 'gable'][Math.floor(rng() * 3)];
        buildHouse(b, G, Mh, (hn * 2 + colr) % 7, { ha: q.ha, hb: q.hb, wh: q.wh, roof, door: true });
        here(JOBS_HOUSE[jobN++ % JOBS_HOUSE.length]); if (q.ha * q.hb >= 9 && hn % 2 === 0) here(JOBS_HOUSE[jobN++ % JOBS_HOUSE.length], 0, -1); hn++;
      } else if (kind === 'stall') { buildStall(b, G, Mh); here(4, 0, 1); }
      else { buildShed(b, G, Mh, kind); if (kind === 'smithy') { here(1); V.spawns.push({ t: 'villager', p: b.spot(1, G + 1.01, 1), aux: 5 }); villagers++; } else here(kind === 'butcher' ? 2 : kind === 'mason' ? 11 : kind === 'tanner' ? 10 : 9); }
      V.absorb(b);
    }
    V.occ = blds.map((q) => { const r = Math.max(q.ha, q.hb) + 2; return [q.cx - r, q.cx + r, q.cz - r, q.cz + r]; });
    let fk = 0; for (const [fx, fz] of farms) { const dd = Math.abs(fx - x) >= Math.abs(fz - z) ? [-Math.sign(fx - x) || 1, 0] : [0, -Math.sign(fz - z) || 1], b = new Build(fx, fz, dd[0], dd[1]); buildFarm(b, G, seed, fk, Math.floor(rr(gx, gz, fk, seed, 746) * 3)); V.absorb(b); V.spawns.push({ t: 'villager', p: b.spot(4, G + 1.01, 3), aux: fk % 2 === 0 ? 0 : 6 }); villagers++; V.occ.push([fx - 5, fx + 5, fz - 5, fz + 5]); fk++; }
    for (let k = 0; k < 4 + (hn >> 1); k++) { const a = [[3, 0], [-3, 0], [0, 3], [0, -3], [8, 6], [-8, -6]][k % 6]; V.spawns.push({ t: 'defender', p: V.spot(a[0], G + 1.01, a[1]), aux: k % 3 }); }
    if (mineSlot) {
      const [ha, hb] = mineSlot, da = -Math.sign(ha), mb = new Build(x + ha, z + hb, da, 0); mb.cdir = -Math.sign(hb) * da;
      const inBox = (a, c) => { const [wx, wz] = mb.w(a, c); return wx > box[0] + 1 && wx < box[1] - 1 && wz > box[2] + 1 && wz < box[3] - 1; };
      const mr = mkMiner(seed, gx, gz, i), info = villageMine(V, mb, G, M, mr, inBox);
      V.absorb(mb); V.spawns.push({ t: 'villager', p: info.miner, aux: 8 }, { t: 'villager', p: info.miner2, aux: 8 }); villagers += 2; V.mine = { x: x + ha, z: z + hb };
      V.occ.push([x + ha - 5, x + ha + 5, z + hb - 5, z + hb + 5]);
    }
    for (const S of streets) { const p = [sw(S, S.t0, -1), sw(S, S.len, 1)]; V.occ.push([Math.min(p[0][0], p[1][0]), Math.max(p[0][0], p[1][0]), Math.min(p[0][1], p[1][1]), Math.max(p[0][1], p[1][1])]); } // (exactly the street, so a new road can still reach it from the side)
    V.occ.push([x - 5, x + 5, z - 5, z + 5]);
    if (villagers < 5) continue; // (too few people for a village)
    V.streets = streets.map((S) => ({ px: S.px, pz: S.pz, ax: S.ax, az: S.az, nx: S.nx, nz: S.nz, t0: S.t0, len: S.len })); // (where a new house can go up beside a street)
    V.beds = hn * 2; V.v12 = true; V.hasFarm = farms.length > 0; V.villagers = villagers; V.houses = hn;
    V.terra = { rects: rects.map((r) => [r[0], r[1], r[2], r[3], G]), R, ground: M.ground, base: M.base, clear: 16, bound: [box[0] - R - 1, box[1] + R + 1, box[2] - R - 1, box[3] + R + 1] };
    return V;
  }
  return null;
}

/* ---------- desert shrines ---------- */
// A sandstone temple standing in a flat bit of desert: a hall under a stepped roof, a spiral stair down the middle to a crypt. Chests in both, skeletons everywhere.
// In the shrine's frame a runs out through the entrance (a = 7 and 8 are the doorway) and b runs along it. G is the sand surface.
function makeShrine(seed, gx, gz, g = false) {
  const SL = seaOf(GEN), col = (x, z) => column(x, z, seed, GEN), ox = gx * SHRINE_CELL, oz = gz * SHRINE_CELL, SS = B.SANDSTONE, TORCH = TORCH_ID;
  for (let i = 0; i < 30; i++) {
    const x = ox + 50 + Math.floor(rr(gx, gz, i, seed, 771) * (SHRINE_CELL - 100)), z = oz + 50 + Math.floor(rr(gx, gz, i, seed, 772) * (SHRINE_CELL - 100));
    const c0 = col(x, z); if (c0.b !== 1 || c0.h < SL + 2 || c0.h > SL + 20) continue;
    let lo = 1e9, hi = -1e9, ok = true;
    for (const u of [-13, -6, 0, 6, 13]) for (const v of [-13, -6, 0, 6, 13]) { const c = col(x + u, z + v); if (c.b !== 1 || c.h < SL + 1) ok = false; lo = Math.min(lo, c.h); hi = Math.max(hi, c.h); }
    if (!ok || hi - lo > 4) continue;
    const box = [x - 13, x + 13, z - 13, z + 13];
    if (cellsOf('v', VILLAGE_CELL, seed, box[0] - 40, box[1] + 40, box[2] - 40, box[3] + 40, makeVillage, g).some((v) => v.box[1] > box[0] && v.box[0] < box[1] && v.box[3] > box[2] && v.box[2] < box[3])) continue;
    const G = c0.h, [dx, dz] = DIRS[Math.floor(rr(gx, gz, i, seed, 773) * 4)], b = new Build(x, z, dx, dz);
    b.kind = 'shrine'; b.key = `s${gx},${gz}`; b.X = x; b.Z = z; b.G = G; b.box = box; b.spawns = [];
    const cols = []; for (let wx = box[0]; wx <= box[1]; wx++) for (let wz = box[2]; wz <= box[3]; wz++) cols.push([wx, wz]);
    b.pad = { G, ground: B.SAND, base: B.SAND, cols, clear: 15 }; b.terra = { rects: [[box[0], box[1], box[2], box[3], G]], R: 10, ground: B.SAND, base: B.SAND, clear: 15, bound: [box[0] - 11, box[1] + 11, box[2] - 11, box[3] + 11] };
    // the crypt first (everything under the hall is lined with sandstone, so the sand around it cannot fall in)
    b.fill(-6, 6, G - 7, G - 1, -6, 6, SS); b.fill(-5, 5, G - 6, G - 2, -5, 5, 0);
    for (const a of [-3, 3]) for (const c of [-3, 3]) b.fill(a, a, G - 6, G - 2, c, c, SS);
    // the hall: two blocks of wall, a flat roof, then the roof steps in
    b.fill(-8, 8, G, G, -8, 8, SS); b.fill(-8, 8, G + 1, G + 7, -8, 8, SS); b.fill(-6, 6, G + 1, G + 6, -6, 6, 0);
    b.fill(-6, 6, G + 8, G + 9, -6, 6, SS); b.fill(-4, 4, G + 10, G + 10, -4, 4, SS); b.fill(-2, 2, G + 11, G + 12, -2, 2, SS); b.set(0, G + 13, 0, B.GOLD_BLOCK); b.set(0, G + 14, 0, TORCH);
    b.fill(7, 8, G + 1, G + 4, -1, 1, 0); // the entrance
    for (const c of [-3, 3]) { b.fill(9, 9, G + 1, G + 4, c, c, SS); b.set(9, G + 5, c, TORCH); }
    for (const a of [-4, 4]) for (const c of [-4, 4]) b.fill(a, a, G + 1, G + 6, c, c, SS); // pillars
    for (const a of [-6, 6]) for (const c of [-6, 6]) b.set(a, G + 1, c, TORCH);
    b.fill(-6, -5, G + 1, G + 1, -1, 1, SS); b.set(-6, G + 2, 0, B.GOLD_BLOCK); // a sarcophagus at the back
    b.set(-6, G + 1, -4, B.CHEST); b.set(-6, G + 1, 4, B.CHEST);
    // the spiral stair down: six steps round a pillar, from the hall floor to the crypt floor
    const ring = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
    for (const [ca, cb] of [[0, 0], ...ring]) b.fill(ca, ca, G - 7, G, cb, cb, SS);
    ring.slice(0, 6).forEach(([ca, cb], k) => { b.fill(ca, ca, G - 7, G - 1 - k, cb, cb, SS); b.fill(ca, ca, G - k, G, cb, cb, 0); });
    // the crypt: chests in every corner and one in the middle of each side wall, torches between
    for (const [a, c] of [[-5, -5], [-5, 5], [5, -5], [5, 5], [-5, 0], [5, 0]]) b.set(a, G - 6, c, B.CHEST);
    for (const [a, c] of [[-5, -3], [-5, 3], [5, -3], [5, 3], [0, -5], [0, 5]]) b.set(a, G - 6, c, TORCH);
    b.set(0, G - 6, -5, B.GOLD_BLOCK); b.set(0, G - 6, 5, B.GOLD_BLOCK);
    // the skeletons: eight in the hall, twelve in the crypt
    const hall = [], crypt = [];
    for (let a = -5; a <= 5; a++) for (let c = -5; c <= 5; c++) { if (Math.abs(a) <= 2 && Math.abs(c) <= 2) continue; if (Math.abs(a) === 4 && Math.abs(c) === 4) continue; if (a <= -5 && Math.abs(c) <= 1) continue; if (Math.abs(a) >= 6 && Math.abs(c) >= 4) continue; hall.push([a, c]); }
    for (let a = -4; a <= 4; a++) for (let c = -4; c <= 4; c++) { if (Math.abs(a) <= 2 && Math.abs(c) <= 2) continue; if (Math.abs(a) === 3 && Math.abs(c) === 3) continue; crypt.push([a, c]); }
    const pick = (list, n, y, salt) => { for (let k = 0; k < n && list.length; k++) { const q = list.splice(Math.floor(rr(gx, gz, k + salt, seed, 774) * list.length), 1)[0]; b.spawns.push({ t: 'skeleton', p: b.spot(q[0], y, q[1]) }); } };
    pick(hall, 8, G + 1.01, 0); pick(crypt, 12, G - 5.99, 50);
    return b;
  }
  return null;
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

/* ---------- looking structures up ---------- */
const CHANCE = { o: OUTPOST_CHANCE, w: 0.2, b: 0.5, v: 0.4, s: 0.3, r: 0.5, m: 0.55 };
// Generation 14: much rarer. Cut by a different amount for each kind: ruined towers (cells only 80 wide) were everywhere, so they lose the most; shrines were already rare, so they lose the least.
const CHANCE14 = { o: 0.11, w: 0.07, b: 0.16, v: 0.14, s: 0.2, r: 0.045, m: 0.07 }, SALT = { o: 731, w: 732, b: 733, v: 734, s: 735, r: 736, m: 737 };
const cellsOf = (kind, size, seed, x0, x1, z0, z1, make, g = false) => { // the structures of one kind whose cell touches the box (v12: generation 12 worlds, which have the newer villages, ruins and mines)
  const out = []; for (let gz = Math.floor(z0 / size); gz <= Math.floor(z1 / size); gz++) for (let gx = Math.floor(x0 / size); gx <= Math.floor(x1 / size); gx++) {
    if (rr(gx, gz, 0, seed, SALT[kind]) >= (gn(g) >= 14 ? CHANCE14 : CHANCE)[kind]) continue;
    const s = cell(kind, seed, gx, gz, () => make(seed, gx, gz, g), g); if (s) out.push(s);
  }
  return out;
};
const overlaps = (a, b) => a[1] > b[0] && a[0] < b[1] && a[3] > b[2] && a[2] < b[3];
// Ruins and mines keep clear of villages, outposts and shrines (the box is the area they want).
const clashFor = (seed, underground, g) => (box) => {
  const e = [box[0] - 30, box[1] + 30, box[2] - 30, box[3] + 30];
  if (cellsOf('v', VILLAGE_CELL, seed, e[0], e[1], e[2], e[3], makeVillage, g).some((v) => overlaps(v.box, box))) return true;
  if (underground) return false;
  return cellsOf('o', OUTPOST_CELL, seed, e[0], e[1], e[2], e[3], makeOutpost, g).some((o) => overlaps(o.box, box)) || cellsOf('s', SHRINE_CELL, seed, e[0], e[1], e[2], e[3], makeShrine, g).some((o) => overlaps(o.box, box));
};
export function structuresIn(seed, x0, x1, z0, z1, g = false) {
  const v12 = gn(g) >= 12, out = [...cellsOf('o', OUTPOST_CELL, seed, x0, x1, z0, z1, makeOutpost, g), ...cellsOf('v', VILLAGE_CELL, seed, x0, x1, z0, z1, makeVillage, g), ...cellsOf('s', SHRINE_CELL, seed, x0, x1, z0, z1, makeShrine, g), ...cellsOf('w', WRECK_CELL, seed, x0, x1, z0, z1, (s, gx, gz) => makeWreck(s, gx, gz, false), g), ...cellsOf('b', BEACHWRECK_CELL, seed, x0, x1, z0, z1, (s, gx, gz) => makeWreck(s, gx, gz, true), g)];
  if (v12) out.push(...cellsOf('r', RUIN_CELL, seed, x0, x1, z0, z1, (s, gx, gz) => makeRuin(s, gx, gz, clashFor(s, false, g)), g), ...cellsOf('m', MINE_CELL, seed, x0, x1, z0, z1, (s, gx, gz) => makeMineshaft(s, gx, gz, clashFor(s, true, g)), g));
  return out;
}
// Outposts within r blocks of a point (the server puts ships in their docks).
export const outpostsNear = (seed, x, z, r, g = false) => cellsOf('o', OUTPOST_CELL, seed, x - r, x + r, z - r, z + r, makeOutpost, g).filter((o) => Math.hypot(o.X - x, o.Z - z) <= r);
// Outposts, villages and shrines within r blocks of a point (the server fills them with pirates, villagers and skeletons).
export const placesNear = (seed, x, z, r, g = false) => [...outpostsNear(seed, x, z, r, g), ...cellsOf('v', VILLAGE_CELL, seed, x - r, x + r, z - r, z + r, makeVillage, g), ...cellsOf('s', SHRINE_CELL, seed, x - r, x + r, z - r, z + r, makeShrine, g)].filter((o) => Math.hypot(o.X - x, o.Z - z) <= r);
export const villagesNear = (seed, x, z, r, g = false) => placesNear(seed, x, z, r, g).filter((o) => o.kind === 'village');
// What kind of loot a chest of the world holds: 'outpost', 'village', 'shrine', 'wreck', 'ruin', 'mineshaft' or null for an ordinary one (decided by where it stands).
export function lootKindAt(seed, x, y, z, g = false) {
  for (const s of structuresIn(seed, x, x, z, z, g)) for (const c of s.chests) if (c[0] === x && c[1] === y && c[2] === z) {
    const k = s.ck && s.ck.get(`${x},${y},${z}`); if (k) return k;
    return s.kind === 'outpost' ? 'outpost' : s.kind === 'village' ? 'village' : s.kind === 'shrine' ? 'shrine' : s.kind === 'ruin' ? 'ruin' : s.kind === 'mineshaft' ? 'mineshaft' : 'wreck';
  }
  return null;
}

/* ---------- stamping onto a chunk ---------- */
// Generation 13: a structure's ground plan is a few rectangles, each with the height its floor stands at. Inside them the ground is levelled (soil, a surface block and clear sky);
// outside, the land is blended back to its natural height over `R` blocks, so a village or a compound sits in the land like a scar healing over instead of on a cut-out square.
const sstep = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const SURF = () => [B.GRASS, B.SAND, B.SNOW, B.STONE], UNDER = () => [B.DIRT, B.SAND, B.DIRT, B.STONE];
const SOIL = () => new Set([B.GRASS, B.DIRT, B.SAND, B.SANDSTONE, B.GRAVEL, B.SNOW]);
function terraStamp(d, ox, oz, seed, T) {
  const SL = seaOf(13), R = T.R, [bx0, bx1, bz0, bz1] = T.bound, surf = SURF(), under = UNDER(), soil = SOIL();
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const wx = ox + x, wz = oz + z; if (wx < bx0 || wx > bx1 || wz < bz0 || wz > bz1) continue;
    let level = null, S = 0, gs = 0;
    for (const r of T.rects) {
      const dx = Math.max(r[0] - wx, 0, wx - r[1]), dz = Math.max(r[2] - wz, 0, wz - r[3]);
      if (dx === 0 && dz === 0) { level = r[4]; break; }
      const dd = Math.hypot(dx, dz); if (dd < R) { const w = 1 - dd / R; S += w; gs += w * r[4]; }
    }
    if (level === null && S === 0) continue;
    const c = column(wx, wz, seed, 13), hN = c.h;
    if (level !== null) { // the plan itself: dry columns (all of them for a compound on the shore) are levelled
      if (hN < SL && !T.wet) continue;
      for (let y = level - 6; y <= level; y++) { const i = idx(x, y, z); if (y === level) d[i] = T.ground; else if (soft(d[i]) || d[i] === 0) d[i] = T.base; }
      for (let y = level + 1; y <= Math.min(CH - 1, level + T.clear); y++) d[idx(x, y, z)] = 0;
      continue;
    }
    if (hN < SL) continue; // (the sea and the river floors stay as they are)
    const f = sstep(Math.min(1, S)), tg = Math.max(SL, Math.round(f * (gs / S) + (1 - f) * hN));
    if (tg === hN) continue;
    const sf = surf[c.k] ?? B.GRASS, un = under[c.k] ?? B.DIRT;
    if (tg > hN) { for (let y = hN + 1; y < tg; y++) d[idx(x, y, z)] = un; d[idx(x, tg, z)] = sf; } // raised: soil up to the new surface, the old one buried
    else { const i = idx(x, tg, z); if (soil.has(d[i])) d[i] = sf; else if (d[i] === B.STONE && c.k < 2) { d[i] = sf; d[idx(x, tg - 1, z)] = un; } } // cut down: the surface block is the soil that is left (a hill cut into rock gets a skin of soil again, so the slope is green and not a grey scar)
    for (let y = tg + 1; y <= Math.min(CH - 1, Math.max(hN, tg) + 18); y++) d[idx(x, y, z)] = 0; // (trees and plants of the old surface go)
  }
}
const soft = (v) => v === 0 || isWater(v) || v === B.SEAWEED || isPlant(v) || isLeaf(v) || v === B.SNOW || (v >= 55 && v <= 75);
export function stampStructures(d, cx, cz, seed, g = false) {
  const ox = cx * CS, oz = cz * CS, list = structuresIn(seed, ox, ox + CS - 1, oz, oz + CS - 1, g);
  if (!list.length) return;
  const SL = seaOf(GEN);
  for (const s of list) {
    const T13 = gn(g) >= 13 && s.terra ? s.terra : null, [bx0, bx1, bz0, bz1] = T13 ? T13.bound : s.box; if (bx1 < ox || bx0 >= ox + CS || bz1 < oz || bz0 >= oz + CS) continue;
    const over = s.kind === 'outpost' || s.kind === 'village' || s.kind === 'shrine' || s.kind === 'mineshaft'; // (these build over solid ground; a wreck only fills what is soft)
    if (T13) terraStamp(d, ox, oz, seed, T13);
    else if (s.kind === 'outpost') { // level the beach under and around the compound: sand up to the floor, clear sky above, so nothing stands in the middle of it
      const [a0, a1, b0, b1] = s.pad, F = SL + 1;
      for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) {
        const [wx, wz] = s.w(a, b), x = wx - ox, z = wz - oz; if (x < 0 || x >= CS || z < 0 || z >= CS) continue;
        for (let y = F - 6; y <= F; y++) { const i = idx(x, y, z); if (soft(d[i]) || y === F) d[i] = B.SAND; }
        for (let y = F + 1; y <= Math.min(CH - 1, F + 16); y++) d[idx(x, y, z)] = 0;
      }
    } else if (s.pad) { // a village or a shrine: the dry columns of its ground are levelled to G (grass or sand on top, soil under it, clear sky above)
      const { G, ground, base, cols, clear } = s.pad;
      for (const [wx, wz] of cols) {
        const x = wx - ox, z = wz - oz; if (x < 0 || x >= CS || z < 0 || z >= CS) continue;
        for (let y = G - 6; y <= G; y++) { const i = idx(x, y, z); if (y === G) d[i] = ground; else if (soft(d[i]) || d[i] === 0) d[i] = base; }
        for (let y = G + 1; y <= Math.min(CH - 1, G + clear); y++) d[idx(x, y, z)] = 0;
      }
    } else if (s.clearBox) {
      const [x0, x1, z0, z1] = s.clearBox.box;
      for (let wz = Math.max(z0, oz); wz <= Math.min(z1, oz + CS - 1); wz++) for (let wx = Math.max(x0, ox); wx <= Math.min(x1, ox + CS - 1); wx++) for (let y = s.clearBox.y0; y <= Math.min(CH - 1, s.clearBox.y1); y++) d[idx(wx - ox, y, wz - oz)] = 0;
    }
    for (const [wx, y, wz, id] of s.bl || (s.bl = s.blocks())) {
      const x = wx - ox, z = wz - oz; if (x < 0 || x >= CS || z < 0 || z >= CS || y < 1 || y >= CH) continue;
      const i = idx(x, y, z); if (id === 0) { if (!isWater(d[i]) || over) d[i] = 0; continue; } // (an air cell in the stamp: a gate or doorway)
      if (soft(d[i]) || over) d[i] = id;
    }
  }
}
