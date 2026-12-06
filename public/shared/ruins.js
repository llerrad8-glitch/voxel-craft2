// Generation 12 structures, worked out from the seed alone (browser and server build exactly the same ones):
//   - RUBBLED TOWERS: cobblestone and mossy cobblestone ruins anywhere on the surface (even on a sea floor): a tiny ring of stones, a lone post, a broken tower, a collapsed tower,
//     an L of wall with a stump of a tower, two towers joined by a wall, and the ruins of whole fortresses. Most have chests, some have several.
//   - ABANDONED MINESHAFTS: a web of wooden-braced tunnels deep underground, hung with cobwebs, with a few chests (no way in from the surface: you find them while digging or in caves).
//   - VILLAGE MINES: a small stone hut on the edge of a village with a stair down to a lit mine under the village (the miner works there).
// Structures are builders (see Build in structures.js) that fill a block list in world coordinates; every chunk copies its own part.
import { B, column, seaOf, hash3 } from './world.js';
import { Build } from './structures.js';

export const RUIN_CELL = 80, MINE_CELL = 128;
let GEN = 12; // (13 while a generation-13 world's ruins are made: their coasts and deserts are shaped differently)
export const setRuinGen = (n) => { GEN = n; }; export const getRuinGen = () => GEN;
const mkr = (s) => { let a = (s * 4294967296) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const TORCH = 31;
const chestAt = (b, a, y, c, kind) => { b.set(a, y, c, B.CHEST); const [x, z] = b.w(a, c); (b.ck || (b.ck = new Map())).set(`${x},${y},${z}`, kind); };

/* ---------- rubbled towers ---------- */
export function makeRuin(seed, gx, gz, clash) {
  const SL = seaOf(GEN), ox = gx * RUIN_CELL, oz = gz * RUIN_CELL;
  for (let i = 0; i < 14; i++) {
    const rn = mkr(hash3(gx, i, gz, seed + 801));
    const x = ox + 24 + Math.floor(rn() * (RUIN_CELL - 48)), z = oz + 24 + Math.floor(rn() * (RUIN_CELL - 48));
    const q = rn(), variant = q < 0.2 ? 'stub' : q < 0.32 ? 'post' : q < 0.56 ? 'tower' : q < 0.7 ? 'collapsed' : q < 0.8 ? 'lwall' : q < 0.9 ? 'twin' : 'fortress';
    const R = { stub: 4, post: 6, tower: 6, collapsed: 9, lwall: 9, twin: 13, fortress: 15 }[variant];
    const cache = new Map(), g = (a, c) => { const k = a * 4096 + c; let v = cache.get(k); if (v === undefined) { v = column(x + a, z + c, seed, GEN).h; cache.set(k, v); } return v; };
    let lo = 1e9, hi = -1e9; const hs = [];
    for (let a = -R; a <= R; a += 3) for (let c = -R; c <= R; c += 3) { const h = g(a, c); lo = Math.min(lo, h); hi = Math.max(hi, h); hs.push(h); }
    if (hi - lo > (variant === 'fortress' || variant === 'twin' ? 7 : 5) || lo < 4 || hi < SL - 40) continue;
    hs.sort((p, r) => p - r); const Y0 = hs[hs.length >> 1];
    const box = [x - R - 2, x + R + 2, z - R - 2, z + R + 2];
    if (clash && clash(box)) continue;
    const b = new Build(x, z, 1, 0), moss = 0.25 + rn() * 0.4;
    b.kind = 'ruin'; b.key = `r${gx},${gz}`; b.X = x; b.Z = z; b.box = box; b.variant = variant; b.soft = true;
    const stone = () => (rn() < moss ? B.MOSSY : B.COBBLE);
    // a wall column: from just above the ground up to Y0 + h, ragged (the higher, the more is missing)
    const col1 = (a, c, h, hole = 0.22) => {
      const top = Y0 + h, base = g(a, c);
      for (let y = base + 1; y <= top; y++) if (y === base + 1 || rn() >= hole * ((y - base) / Math.max(1, top - base))) b.set(a, y, c, stone());
    };
    const ragged = (base, spread) => Math.max(0, base - Math.floor(rn() * rn() * spread)); // mostly tall, a few cells crumbled down
    const rubble = (a, c, p) => { if (rn() < p) { const y = g(a, c) + 1; b.set(a, y, c, stone()); if (rn() < 0.3) b.set(a, y + 1, c, stone()); } };
    const chests = []; const putChest = (a, c) => { chests.push([a, c]); };
    const ringTower = (ca, cc, r, base, spread, door) => { // a hollow square tower: its wall cells at heights that stay tall at the corners and crumble between
      for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) {
        if (Math.max(Math.abs(a), Math.abs(c)) !== r) continue;
        const corner = Math.abs(a) === r && Math.abs(c) === r;
        let h = corner ? base + Math.floor(rn() * 2) : ragged(base, spread);
        if (door && ((door === 'a-' && a === -r) || (door === 'a+' && a === r) || (door === 'c-' && c === -r) || (door === 'c+' && c === r)) && Math.abs(door[0] === 'a' ? c : a) <= 0) h = 0; // a doorway in the middle of that side
        if (h > 0) col1(ca + a, cc + c, h);
      }
    };
    const scatter = (ca, cc, r, p) => { for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) { const d = Math.hypot(a, c); if (d > r || d < 1) continue; rubble(ca + a, cc + c, p * (1 - d / (r + 1))); } };
    const gaps = (a0, a1, c, h, step) => { for (let a = a0; a <= a1; a++) { if (rn() < 0.2) continue; col1(a, c, Math.max(1, h - Math.floor(rn() * step)), 0.3); } };
    if (variant === 'stub') {
      for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { if (!a && !c) continue; if (a === 1 && c === 0) continue; col1(a, c, 1 + Math.floor(rn() * 3)); }
      putChest(0, 0); scatter(0, 0, 3, 0.4);
    } else if (variant === 'post') {
      for (let y = 0; y < 4 + Math.floor(rn() * 4); y++) { b.set(0, g(0, 0) + 1 + y, 0, stone()); }
      for (let t = 1; t <= 3 + Math.floor(rn() * 3); t++) { col1(t, 0, Math.max(1, 3 - Math.floor(t / 2) - (rn() < 0.3 ? 1 : 0)) , 0.3); }
      for (let t = 1; t <= 3; t++) if (rn() < 0.8) col1(0, -t, Math.max(1, 2 - Math.floor(t / 3)), 0.3);
      putChest(-1, 1); scatter(0, 0, 4, 0.35);
    } else if (variant === 'tower') {
      const r = rn() < 0.5 ? 2 : 3, base = 4 + Math.floor(rn() * 5), door = ['a-', 'a+', 'c-', 'c+'][Math.floor(rn() * 4)];
      ringTower(0, 0, r, base, base, door);
      const fy = Y0 + 4; for (let a = -r + 1; a <= r - 1; a++) for (let c = -r + 1; c <= r - 1; c++) if (rn() < 0.4) b.set(a, fy, c, stone()); // pieces of a floor still hang inside
      const n = 1 + (rn() < 0.4 ? 1 : 0), spots = []; for (let a = -r + 1; a <= r - 1; a++) for (let c = -r + 1; c <= r - 1; c++) spots.push([a, c]);
      for (let k = 0; k < n && spots.length; k++) { const [a, c] = spots.splice(Math.floor(rn() * spots.length), 1)[0]; putChest(a, c); }
      scatter(0, 0, r + 3, 0.35);
    } else if (variant === 'collapsed') {
      const r = 2, tall = ['a-', 'a+', 'c-', 'c+'][Math.floor(rn() * 4)], base = 6 + Math.floor(rn() * 4);
      for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) {
        if (Math.max(Math.abs(a), Math.abs(c)) !== r) continue;
        const onTall = (tall === 'a-' && a <= -r + 0) || (tall === 'a+' && a >= r) || (tall === 'c-' && c <= -r) || (tall === 'c+' && c >= r);
        col1(a, c, onTall ? ragged(base, 2) : Math.floor(rn() * 3));
      }
      scatter(0, 0, 8, 0.75); putChest(0, 0); if (rn() < 0.4) putChest(1, -1);
    } else if (variant === 'lwall') {
      gaps(-6, 3, 0, 4 + Math.floor(rn() * 2), 3); gaps(1, 7, -4, 3 + Math.floor(rn() * 2), 3);
      ringTower(-4, 0, 1, 6 + Math.floor(rn() * 3), 4, null);
      putChest(-4, 0); putChest(-1 + Math.floor(rn() * 3), 2); if (rn() < 0.3) putChest(2, -2);
      scatter(-2, 0, 6, 0.4);
    } else if (variant === 'twin') {
      for (const s of [-1, 1]) { ringTower(s * 8, 0, 2, 5 + Math.floor(rn() * 4), 5, s < 0 ? 'a+' : 'a-'); putChest(s * 8 + (rn() < 0.5 ? -1 : 1), rn() < 0.5 ? -1 : 1); }
      for (let a = -5; a <= 5; a++) { if (Math.abs(a) <= 1) continue; if (rn() < 0.22) continue; col1(a, 0, Math.max(1, 4 - Math.floor(rn() * 3)), 0.3); } // the wall between, with a gate gap in the middle
      if (rn() < 0.5) putChest(0, 2); scatter(0, 0, 8, 0.3);
    } else { // fortress
      const A = 9 + Math.floor(rn() * 3), C = 8 + Math.floor(rn() * 3), wallH = 5 + Math.floor(rn() * 2), gate = ['a-', 'a+', 'c-', 'c+'][Math.floor(rn() * 4)];
      for (let a = -A; a <= A; a++) for (const c of [-C, C]) { if (Math.abs(a) >= A - 2 || (gate[0] === 'c' && c === (gate[1] === '-' ? -C : C) && Math.abs(a) <= 1)) continue; if (rn() < 0.16) continue; col1(a, c, ragged(wallH, 4), 0.35); }
      for (let c = -C; c <= C; c++) for (const a of [-A, A]) { if (Math.abs(c) >= C - 2 || (gate[0] === 'a' && a === (gate[1] === '-' ? -A : A) && Math.abs(c) <= 1)) continue; if (rn() < 0.16) continue; col1(a, c, ragged(wallH, 4), 0.35); }
      for (const [sa, sc] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ringTower(sa * (A - 1), sc * (C - 1), 2, 8 + Math.floor(rn() * 4), 7, null); if (rn() < 0.75) putChest(sa * (A - 1) + (rn() < 0.5 ? -1 : 1), sc * (C - 1) + (rn() < 0.5 ? -1 : 1)); }
      const keepDoor = ['a-', 'a+', 'c-', 'c+'][Math.floor(rn() * 4)];
      ringTower(0, 0, 3, 8 + Math.floor(rn() * 3), 6, keepDoor);
      for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) if (rn() < 0.35) b.set(a, Y0 + 4, c, stone()); // bits of the keep's upper floor
      putChest(-1, 0); putChest(1, 1); if (rn() < 0.5) putChest(0, -1);
      for (let k = 0; k < 4; k++) { const a = Math.floor((rn() - 0.5) * (A - 3) * 2), c = Math.floor((rn() - 0.5) * (C - 3) * 2); if (Math.max(Math.abs(a), Math.abs(c)) > 4) for (let h = 0; h < 2 + Math.floor(rn() * 4); h++) b.set(a, g(a, c) + 1 + h, c, stone()); } // broken pillars in the courtyard
      if (rn() < 0.6) putChest(Math.floor((rn() - 0.5) * 10), Math.floor((rn() - 0.5) * 8) + (rn() < 0.5 ? 5 : -5));
      scatter(0, 0, A + 3, 0.12);
    }
    for (const [a, c] of chests) chestAt(b, a, g(a, c) + 1, c, 'ruin');
    if (!b.chests.length) continue;
    return b;
  }
  return null;
}

/* ---------- mines ---------- */
// One corridor: 3 wide, 3 tall, a post-and-beam frame every four blocks (an abandoned shaft has lost some), cobwebs hung in the air, side corridors now and then.
// a, c: the corridor's start; (da, dc): its direction (one of the four axes); st: the mine's settings and state.
function corridor(b, st, a, c, da, dc, len, depth) {
  const pa = Math.abs(dc), pc = Math.abs(da), Sy = st.Sy;
  let reached = -1;
  for (let t = 0; t <= len; t++) {
    const ca = a + da * t, cc = c + dc * t;
    let ok = true; for (let w = -1; w <= 1 && ok; w++) if (!st.allowed(ca + pa * w, cc + pc * w)) ok = false;
    if (!ok) break;
    reached = t;
    for (let w = -1; w <= 1; w++) for (let y = Sy; y <= Sy + 2; y++) b.set(ca + pa * w, y, cc + pc * w, 0);
    const frame = t % 4 === 2 && t > 0 && st.rn() >= st.broken;
    if (frame) { for (const w of [-1, 1]) { b.set(ca + pa * w, Sy, cc + pc * w, B.LOG); b.set(ca + pa * w, Sy + 1, cc + pc * w, B.LOG); } for (let w = -1; w <= 1; w++) b.set(ca + pa * w, Sy + 2, cc + pc * w, B.PLANKS); }
    else if (st.torch && t % 6 === 3 && st.rn() < st.torch) b.set(ca + pa, Sy, cc + pc, TORCH);
    if (st.web) for (let w = -1; w <= 1; w++) for (let y = 0; y < 3; y++) { if (frame && (y === 2 || w !== 0)) continue; if (st.rn() < st.web * (y === 2 ? 1.8 : y === 0 ? 0.5 : 1)) b.set(ca + pa * w, Sy + y, cc + pc * w, B.COBWEB); }
    if (depth < st.maxDepth && t % 8 === 5 && t < len - 3 && st.rn() < 0.6) for (const side of st.rn() < 0.5 ? [1, -1] : [-1, 1]) if (st.rn() < 0.55) corridor(b, st, ca, cc, pa * side, pc * side, 7 + Math.floor(st.rn() * 9), depth + 1);
  }
  if (reached >= 3 && st.rn() < st.chestP) { const ea = a + da * reached, ec = c + dc * reached; chestAt(b, ea + pa, Sy, ec + pc, st.kind); st.chests++; if (st.web) b.set(ea - pa, Sy + 1, ec - pc, B.COBWEB); }
  return reached;
}

export function makeMineshaft(seed, gx, gz, clash) {
  const ox = gx * MINE_CELL, oz = gz * MINE_CELL;
  for (let i = 0; i < 12; i++) {
    const rn = mkr(hash3(gx, i, gz, seed + 821));
    const x = ox + 44 + Math.floor(rn() * (MINE_CELL - 88)), z = oz + 44 + Math.floor(rn() * (MINE_CELL - 88)), Sy = 26 + Math.floor(rn() * 20);
    const R = 38, cache = new Map(), h = (wx, wz) => { const k = wx * 65536 + wz; let v = cache.get(k); if (v === undefined) { v = column(wx, wz, seed, GEN).h; cache.set(k, v); } return v; };
    if (h(x, z) < Sy + 12) continue; // it must lie well under the ground
    const box = [x - R, x + R, z - R, z + R];
    if (clash && clash(box)) continue;
    const b = new Build(x, z, 1, 0);
    b.kind = 'mineshaft'; b.key = `m${gx},${gz}`; b.X = x; b.Z = z; b.box = box;
    const st = { Sy, rn, web: 0.05, broken: 0.25, torch: 0, maxDepth: 2, chestP: 0.4, kind: 'mineshaft', chests: 0, allowed: (a, c) => Math.abs(a) <= R - 2 && Math.abs(c) <= R - 2 && h(x + a, z + c) >= Sy + 7 };
    for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) for (let y = Sy; y <= Sy + 3; y++) b.set(a, y, c, 0); // the hub room
    for (const [a, c] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { b.fill(a, a, Sy, Sy + 2, c, c, B.LOG); }
    for (let k = 0; k < 14; k++) b.set(Math.floor((rn() - 0.5) * 6), Sy + Math.floor(rn() * 4), Math.floor((rn() - 0.5) * 6), B.COBWEB);
    let arms = 0;
    for (const [da, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (arms < 2 || rn() < 0.7) { const t = corridor(b, st, da * 4, dc * 4, da, dc, 14 + Math.floor(rn() * 14), 0); if (t >= 4) arms++; }
    if (arms < 1) continue;
    if (!st.chests) { chestAt(b, 2, Sy, 2, 'mineshaft'); }
    return b;
  }
  return null;
}

/* ---------- the mine under a village ---------- */
// b: a builder in the frame of the entrance hut (the hut's door side faces the village centre, a runs toward it). G: the village's ground level. The stair runs 15 steps down toward the centre,
// then a lit tunnel runs under the village (c direction toward the village's other side), with side tunnels, supports, torches and chests, and a miner on duty.
// inBox(a, c): is that cell still inside the village's stamp box? Returns the standing height of the mine (its floor + 1).
export function villageMine(V, b, G, M, rn, inBox) {
  const Sy = G - 14;
  // the hut: a cobblestone cabin with a flat roof, a doorway, a table, torches, and a stairwell running down from its inner end
  b.fill(-3, 3, G, G, -3, 3, M.floor); b.fill(-2, 2, G + 1, G + 3, -2, 2, 0); b.ring(-3, 3, G + 1, G + 3, -3, 3, B.COBBLE);
  for (const a of [-3, 3]) for (const c of [-3, 3]) b.fill(a, a, G + 1, G + 3, c, c, B.LOG);
  b.fill(-4, 4, G + 4, G + 4, -4, 4, M.roof); b.fill(-3, 3, G + 5, G + 5, -3, 3, M.roof);
  b.fill(-2, -2, G + 1, G + 2, -3, -3, 0); b.set(-2, G + 3, -3, B.PLANKS); // the doorway
  b.set(2, G + 1, 2, B.TABLE); b.set(2, G + 1, -2, B.FURNACE); b.set(-2, G + 1, 2, TORCH); b.set(0, G + 1, 2, TORCH);
  b.set(0, G + 4, -2, B.GLASS); b.set(0, G + 4, 2, B.GLASS); // skylights
  for (let j = 0; j < 16; j++) { // the stair: step j at a = -2 + j, standing on G + 1 - j
    const a = -2 + j, s = G + 1 - j;
    for (let c = -1; c <= 1; c++) { for (let y = s; y <= s + 2; y++) b.set(a, y, c, 0); if (j > 0) b.set(a, s - 1, c, B.COBBLE); }
  }
  const a0 = 13; // the foot of the stair
  const st = { Sy, rn, web: 0, broken: 0, torch: 0.8, maxDepth: 1, chestP: 0.55, kind: 'mineshaft', chests: 0, allowed: (a, c) => inBox(a, c) };
  for (let a = a0 - 1; a <= a0 + 1; a++) for (let c = -1; c <= 1; c++) for (let y = Sy; y <= Sy + 2; y++) b.set(a, y, c, 0);
  const cdir = b.cdir || 1; // the c direction that runs toward the village's far side (set by the caller)
  corridor(b, st, a0, 0, 0, cdir, 26, 0);
  // a side tunnel each way from the foot of the stair (so the stair opens into a crossing)
  corridor(b, st, a0, 0, 1, 0, 8, 1); corridor(b, st, a0, 0, -1, 0, 8, 1);
  // the end of the main tunnel opens into a small chamber with a chest or two
  const ec = cdir * 28;
  if (st.allowed(a0 - 2, ec) && st.allowed(a0 + 2, ec)) { for (let a = a0 - 2; a <= a0 + 2; a++) for (let c = ec - 2 * Math.sign(ec), k = 0; k < 5; k++, c = c) { const cc = ec - Math.sign(ec) * 2 + Math.sign(ec) * k; for (let y = Sy; y <= Sy + 3; y++) b.set(a, y, cc, 0); } chestAt(b, a0 - 2, Sy, ec, 'mineshaft'); chestAt(b, a0 + 2, Sy, ec, 'mineshaft'); b.set(a0, Sy, ec + Math.sign(ec) * 2, TORCH); }
  return { standing: Sy, miner: b.spot(0, G + 1.01, 0), miner2: b.spot(a0, Sy + 0.01, cdir * 8) };
}
