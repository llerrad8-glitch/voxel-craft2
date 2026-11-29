// Generation 11 structures (plus villages and desert shrines), worked out from the seed alone (the browser and the server build exactly the same ones):
//   - the PIRATE OUTPOST: a walled camp on a beach with cannon towers, a lodge, an armory, a watchtower with a flag and a long dock with berths for ships;
//   - the SHIPWRECK: a damaged pirate ship lying on the sea floor (fairly rare), and now and then one washed up on a beach (rarer, and more broken);
//   - the VILLAGE: a well, houses, a smithy, a butcher's, a stall and farms, always within a short walk of a river or the sea (the server fills it with villagers and defenders);
//   - the DESERT SHRINE: a very rare sandstone temple in the desert, with a crypt under it, full of chests and skeletons.
// The world is cut into square cells; each cell may hold one of each kind, anywhere inside it (kept away from the cell's edge so a structure never crosses into the next cell).
// A structure is worked out once per cell (stamp list in world coordinates) and every chunk it touches copies its own part: no chunk needs to know about its neighbours.
import { B, CS, CH, idx, column, seaOf, hash3, isWater, isPlant, isLeaf, cannonId, bedId, WOOL0, WHEAT0 } from './world.js';
import { pirateShipBlocks, unbk } from './ships.js';

export const OUTPOST_CELL = 160, WRECK_CELL = 96, BEACHWRECK_CELL = 192, VILLAGE_CELL = 224, SHRINE_CELL = 336;
const OUTPOST_CHANCE = 0.25; // (it was 0.6: forts are now far less common)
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
  absorb(o) { for (const [k, v] of o.m) this.m.set(k, v); for (const c of o.chests) this.chests.push(c); } // (copy another builder's blocks into this one)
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
  return b0;
}

/* ---------- villages ---------- */
// A village stands on level ground within a short walk of a river or the sea. A well in the middle, a ring of eight plots round it (houses, a smithy, a butcher's, a stall) with
// gravel streets between them, a farm or two further out, lamp posts. The ground is levelled to G (the grass surface), buildings stand on it: floor at G, walls G + 1 to G + 3.
// In a plot's own frame a runs toward the well (the door is in the wall at a = 3) and b runs along it. The server spawns the villagers and defenders from `spawns`.
let VM = null; // (made on first use: this file and world.js import each other, so B does not exist yet while this module loads)
const vmats = () => VM || (VM = [
  { wall: B.PLANKS, post: B.LOG, roof: B.SPRUCE_PLANKS, floor: B.PLANKS, ground: B.GRASS, base: B.DIRT, path: B.GRAVEL, trim: B.COBBLE },
  { wall: B.SANDSTONE, post: B.SANDSTONE, roof: B.SANDSTONE, floor: B.SANDSTONE, ground: B.SAND, base: B.SAND, path: B.SANDSTONE, trim: B.SANDSTONE },
  { wall: B.SPRUCE_PLANKS, post: B.SPRUCE_LOG, roof: B.PACKED_SNOW, floor: B.SPRUCE_PLANKS, ground: B.GRASS, base: B.DIRT, path: B.GRAVEL, trim: B.COBBLE },
]);
const PLOTS = [[-12, -12], [0, -12], [12, -12], [-12, 0], [12, 0], [-12, 12], [0, 12], [12, 12]];
const PLOT_TYPES = ['house', 'smithy', 'house', 'butcher', 'house', 'stall', 'house', 'house'];
const FARMS = [[-24, 0], [24, 0], [0, -24], [0, 24]];
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
const TORCH_ID = 31;
const roofPyramid = (b, y, id) => { for (let k = 0; k < 5; k++) b.fill(-4 + k, 4 - k, y + k, y + k, -4 + k, 4 - k, id); };
function buildHouse(b, G, M, col) {
  b.fill(-3, 3, G, G, -3, 3, M.floor); b.fill(-2, 2, G + 1, G + 3, -2, 2, 0);
  b.ring(-3, 3, G + 1, G + 3, -3, 3, M.wall);
  for (const a of [-3, 3]) for (const c of [-3, 3]) b.fill(a, a, G + 1, G + 3, c, c, M.post);
  b.fill(3, 3, G + 1, G + 2, 0, 0, 0); // the doorway, toward the well
  for (const [a, c] of [[-3, 0], [0, -3], [0, 3], [3, -2], [3, 2]]) b.set(a, G + 2, c, B.GLASS);
  roofPyramid(b, G + 4, M.roof);
  b.bed(-2, G + 1, -2, 1, 0, col); b.bed(-2, G + 1, 2, 1, 0, (col + 3) % 7);
  b.set(-2, G + 1, 0, B.CHEST); b.set(2, G + 1, -2, B.TABLE); b.set(1, G + 1, 2, TORCH_ID); b.set(1, G + 1, -2, TORCH_ID);
}
function buildShed(b, G, M, kind) { // an open-fronted workshop: back wall and half side walls, a roof, and its tools
  b.fill(-3, 3, G, G, -3, 3, M.trim);
  b.fill(-3, -3, G + 1, G + 3, -3, 3, M.trim);
  for (const c of [-3, 3]) b.fill(-3, 1, G + 1, G + 3, c, c, M.trim);
  for (const c of [-3, 3]) b.fill(3, 3, G + 1, G + 3, c, c, M.post);
  b.fill(-4, 4, G + 4, G + 4, -4, 4, M.roof); b.fill(-3, 3, G + 5, G + 5, -3, 3, M.roof);
  if (kind === 'butcher') { for (let c = -4; c <= 4; c++) b.set(4, G + 4, c, c & 1 ? B.WOOL : WOOL0); } // a striped awning
  b.set(-2, G + 1, -2, B.FURNACE); b.set(-2, G + 1, 2, B.FURNACE); b.set(-2, G + 1, 0, B.CHEST);
  b.set(0, G + 1, -2, kind === 'smithy' ? B.IRON_BLOCK : B.TABLE); b.set(0, G + 1, 2, kind === 'smithy' ? B.COAL_BLOCK : B.TABLE);
  b.set(1, G + 1, -3, TORCH_ID); b.set(1, G + 1, 3, TORCH_ID);
}
function buildStall(b, G, M) {
  b.fill(-3, 3, G, G, -3, 3, M.floor);
  for (const a of [-3, 3]) for (const c of [-3, 3]) { b.fill(a, a, G + 1, G + 3, c, c, M.post); }
  for (let a = -4; a <= 4; a++) for (let c = -4; c <= 4; c++) b.set(a, G + 4, c, (a + c) & 1 ? B.WOOL : WOOL0 + 1); // a striped cloth roof
  b.fill(1, 1, G + 1, G + 1, -2, 2, M.wall); b.set(-1, G + 1, 0, B.CHEST); b.set(-2, G + 1, -2, TORCH_ID); b.set(-2, G + 1, 2, TORCH_ID);
}
function buildFarm(b, G, seed, k) {
  for (let a = -4; a <= 4; a++) for (let c = -4; c <= 4; c++) {
    if (Math.abs(a) === 4 || Math.abs(c) === 4) continue;
    if (c === 0) b.set(a, G, 0, B.WATER); // a ditch of water down the middle
    else { b.set(a, G, c, B.FARMLAND_WET); b.set(a, G + 1, c, WHEAT0 + 3 + Math.floor(hash3(a, c, k, seed + 761) * 5)); }
  }
  for (const a of [-4, 4]) for (const c of [-4, 4]) { b.set(a, G + 1, c, B.LOG); b.set(a, G + 2, c, TORCH_ID); }
}
function buildWell(b, G, M) {
  b.fill(-5, 5, G, G, -5, 5, M.path);
  b.ring(-1, 1, G + 1, G + 1, -1, 1, B.COBBLE); b.set(0, G, 0, B.WATER); b.set(0, G - 1, 0, B.WATER); b.fill(-1, 1, G, G, -1, 1, B.COBBLE); b.set(0, G, 0, B.WATER);
  for (const a of [-1, 1]) for (const c of [-1, 1]) b.fill(a, a, G + 2, G + 4, c, c, B.LOG);
  b.fill(-1, 1, G + 5, G + 5, -1, 1, M.roof); b.set(0, G + 6, 0, TORCH_ID);
  for (const a of [-5, 5]) for (const c of [-5, 5]) { b.fill(a, a, G + 1, G + 2, c, c, B.LOG); b.set(a, G + 3, c, TORCH_ID); } // lamp posts at the corners of the square
}
function makeVillage(seed, gx, gz) {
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
    if (cellsOf('o', OUTPOST_CELL, seed, box[0] - 40, box[1] + 40, box[2] - 40, box[3] + 40, makeOutpost).some((o) => o.box[1] > box[0] && o.box[0] < box[1] && o.box[3] > box[2] && o.box[2] < box[3])) continue;
    const st = c0.b === 1 ? 1 : c0.b === 2 || c0.b === 3 ? 2 : 0, M = vmats()[st], V = new Build(x, z, 1, 0), rot = Math.floor(rr(gx, gz, i, seed, 743) * 8);
    V.kind = 'village'; V.key = `v${gx},${gz}`; V.X = x; V.Z = z; V.G = G; V.style = st; V.spawns = []; V.water = water; V.box = box;
    // the ground: every dry column of the square round the well, and of each farm, is levelled to G
    const land = new Set(), cols = [];
    const level = (x0, x1, z0, z1) => { for (let wx = x0; wx <= x1; wx++) for (let wz = z0; wz <= z1; wz++) { if (land.has(wx + ',' + wz)) continue; if (col(wx, wz).h >= SL) { land.add(wx + ',' + wz); cols.push([wx, wz]); } } };
    level(x - 17, x + 17, z - 17, z + 17);
    const farms = FARMS.map((p, k) => [p, k]).filter(([p, k]) => rr(gx, gz, k, seed, 744) < 0.75 && flat(p[0], p[1]));
    for (const [[pa, pb]] of farms) level(x + pa - 5, x + pa + 5, z + pb - 5, z + pb + 5);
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
    let fk = 0; for (const [[pa, pb], k] of farms) { const [dx, dz] = pa !== 0 ? [-Math.sign(pa), 0] : [0, -Math.sign(pb)], b = new Build(x + pa, z + pb, dx, dz); buildFarm(b, G, seed, k); V.absorb(b); V.spawns.push({ t: 'villager', p: b.spot(4, G + 1.01, 3), aux: fk++ % 2 === 0 ? 0 : 6 }); villagers++; }
    for (let k = 0; k < 4 + (hn >> 1); k++) { const a = [[3, 0], [-3, 0], [0, 3], [0, -3], [8, 6], [-8, -6]][k % 6]; V.spawns.push({ t: 'defender', p: V.spot(a[0], G + 1.01, a[1]), aux: k % 3 }); }
    V.hasFarm = farms.length > 0; V.villagers = villagers;
    return V;
  }
  return null;
}

/* ---------- desert shrines ---------- */
// A sandstone temple standing in a flat bit of desert: a hall under a stepped roof, a spiral stair down the middle to a crypt. Chests in both, skeletons everywhere.
// In the shrine's frame a runs out through the entrance (a = 7 and 8 are the doorway) and b runs along it. G is the sand surface.
function makeShrine(seed, gx, gz) {
  const SL = seaOf(GEN), col = (x, z) => column(x, z, seed, GEN), ox = gx * SHRINE_CELL, oz = gz * SHRINE_CELL, SS = B.SANDSTONE, TORCH = TORCH_ID;
  for (let i = 0; i < 30; i++) {
    const x = ox + 50 + Math.floor(rr(gx, gz, i, seed, 771) * (SHRINE_CELL - 100)), z = oz + 50 + Math.floor(rr(gx, gz, i, seed, 772) * (SHRINE_CELL - 100));
    const c0 = col(x, z); if (c0.b !== 1 || c0.h < SL + 2 || c0.h > SL + 20) continue;
    let lo = 1e9, hi = -1e9, ok = true;
    for (const u of [-13, -6, 0, 6, 13]) for (const v of [-13, -6, 0, 6, 13]) { const c = col(x + u, z + v); if (c.b !== 1 || c.h < SL + 1) ok = false; lo = Math.min(lo, c.h); hi = Math.max(hi, c.h); }
    if (!ok || hi - lo > 4) continue;
    const box = [x - 13, x + 13, z - 13, z + 13];
    if (cellsOf('v', VILLAGE_CELL, seed, box[0] - 40, box[1] + 40, box[2] - 40, box[3] + 40, makeVillage).some((v) => v.box[1] > box[0] && v.box[0] < box[1] && v.box[3] > box[2] && v.box[2] < box[3])) continue;
    const G = c0.h, [dx, dz] = DIRS[Math.floor(rr(gx, gz, i, seed, 773) * 4)], b = new Build(x, z, dx, dz);
    b.kind = 'shrine'; b.key = `s${gx},${gz}`; b.X = x; b.Z = z; b.G = G; b.box = box; b.spawns = [];
    const cols = []; for (let wx = box[0]; wx <= box[1]; wx++) for (let wz = box[2]; wz <= box[3]; wz++) cols.push([wx, wz]);
    b.pad = { G, ground: B.SAND, base: B.SAND, cols, clear: 15 };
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
const CHANCE = { o: OUTPOST_CHANCE, w: 0.2, b: 0.5, v: 0.4, s: 0.3 }, SALT = { o: 731, w: 732, b: 733, v: 734, s: 735 };
const cellsOf = (kind, size, seed, x0, x1, z0, z1, make) => { // the structures of one kind whose cell touches the box
  const out = []; for (let gz = Math.floor(z0 / size); gz <= Math.floor(z1 / size); gz++) for (let gx = Math.floor(x0 / size); gx <= Math.floor(x1 / size); gx++) {
    if (rr(gx, gz, 0, seed, SALT[kind]) >= CHANCE[kind]) continue;
    const s = cell(kind, seed, gx, gz, () => make(seed, gx, gz)); if (s) out.push(s);
  }
  return out;
};
export function structuresIn(seed, x0, x1, z0, z1) {
  return [...cellsOf('o', OUTPOST_CELL, seed, x0, x1, z0, z1, makeOutpost), ...cellsOf('v', VILLAGE_CELL, seed, x0, x1, z0, z1, makeVillage), ...cellsOf('s', SHRINE_CELL, seed, x0, x1, z0, z1, makeShrine), ...cellsOf('w', WRECK_CELL, seed, x0, x1, z0, z1, (s, gx, gz) => makeWreck(s, gx, gz, false)), ...cellsOf('b', BEACHWRECK_CELL, seed, x0, x1, z0, z1, (s, gx, gz) => makeWreck(s, gx, gz, true))];
}
// Outposts within r blocks of a point (the server puts ships in their docks).
export const outpostsNear = (seed, x, z, r) => cellsOf('o', OUTPOST_CELL, seed, x - r, x + r, z - r, z + r, makeOutpost).filter((o) => Math.hypot(o.X - x, o.Z - z) <= r);
// Outposts, villages and shrines within r blocks of a point (the server fills them with pirates, villagers and skeletons).
export const placesNear = (seed, x, z, r) => [...outpostsNear(seed, x, z, r), ...cellsOf('v', VILLAGE_CELL, seed, x - r, x + r, z - r, z + r, makeVillage), ...cellsOf('s', SHRINE_CELL, seed, x - r, x + r, z - r, z + r, makeShrine)].filter((o) => Math.hypot(o.X - x, o.Z - z) <= r);
export const villagesNear = (seed, x, z, r) => placesNear(seed, x, z, r).filter((o) => o.kind === 'village');
// What kind of loot a chest of the world holds: 'outpost', 'village', 'shrine', 'wreck' or null for an ordinary one (decided by where it stands).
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
    const over = s.kind === 'outpost' || s.kind === 'village' || s.kind === 'shrine'; // (these build over solid ground; a wreck only fills what is soft)
    if (s.kind === 'outpost') { // level the beach under and around the compound: sand up to the floor, clear sky above, so nothing stands in the middle of it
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
