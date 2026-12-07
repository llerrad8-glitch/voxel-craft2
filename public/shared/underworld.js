// Generation 15: the Underworld. Shared by the browser and the Node server like the rest of the terrain (everything comes from the seed).
//
// Where it is: under the overworld's floor, at world heights -150 .. -1. The overworld keeps y 0 .. 255 exactly as it was; its old bedrock layer (y = 0) is obsidian now.
// From the top down (world y):
//    0 .. -5 or -6   OBSIDIAN. Six or seven blocks deep (the layer's thickness changes from place to place). Never exposed, except by a cave.
//    ..              solid BASALT: the roof. The open space under it starts at least 24 blocks below the obsidian, so the obsidian never shows by itself.
//    -30 .. -60      the roof's underside, with basalt stalactites hanging from it and now and then a basalt pillar standing from floor to roof
//    -62 .. -142     the open Underworld: lava seas (surface at -112), islands, mountains and long narrow basalt bridges of land, obsidian ledges where the lava meets the rock,
//                    patches of cracked magma, dead (charred) trees and bushes, and random fire standing on the basalt, sometimes in patches
//    -148            basalt (solid). The ground is never thinner than this, so the bedrock never shows by itself.
//   -149, -150       BEDROCK (-149 is half bedrock, half basalt).
// Caves wind through the rock all the way between -149 and -3 and can break out into the open Underworld, or onto the obsidian or the bedrock.
import { B, CS, UW, idx, hash3, noise2, fbm2, CN3, ss, tri } from './world.js';

export const UW_LAVA = -112; // the surface of the lava seas (the top lava block)
export const UW_BOTTOM = -150, UW_OBS = 0;
const FLOOR_MIN = -143, FLOOR_MAX = -58;

// The height of the ground (its top block) in a column. Lower than UW_LAVA means a lava sea over it.
export function uwFloor(x, z, s) {
  const base = fbm2(x / 100, z / 100, s + 601, 4), det = fbm2(x / 17, z / 17, s + 602, 3);
  const mount = ss(0.6, 0.75, fbm2(x / 150, z / 150, s + 603, 3));
  let f = UW_LAVA + (base - 0.55) * 90 + (det - 0.5) * 9 + mount * 28 * (0.4 + det);
  if (f < UW_LAVA) f = UW_LAVA + (f - UW_LAVA) * 2.4; // the seas are deep: up to 30 blocks of lava
  const rv = Math.abs(fbm2(x / 110, z / 110, s + 604, 2) - 0.5); // bridges follow the 0.5 contour of a smooth noise: a narrow strip of land through the sea
  if (rv < 0.016 && f < UW_LAVA + 1) f = UW_LAVA + 1;
  return Math.max(FLOOR_MIN, Math.min(FLOOR_MAX, Math.floor(f)));
}
// Everything about a column: ground height f, the height of the roof's underside c, the obsidian layer's thickness t (6 or 7 counting the old bedrock layer at y = 0)
// and whether a pillar stands here (basalt from the ground to the roof).
export function uwShape(x, z, s) {
  const f = uwFloor(x, z, s);
  const st = ss(0.6, 0.82, noise2(x / 8, z / 8, s + 606)) * 9 * ss(0.4, 0.6, fbm2(x / 60, z / 60, s + 607, 2)); // stalactites
  const c = Math.floor(-32 - 16 * fbm2(x / 90, z / 90, s + 605, 3) - st);
  const pillar = noise2(x / 13, z / 13, s + 608) > 0.9 && hash3(x >> 2, 0, z >> 2, s + 614) < 0.7;
  const t = noise2(x / 5, z / 5, s + 609) > 0.5 ? 7 : 6;
  return { f, c, t, pillar };
}
// Whether a cell of rock is cave (true) or solid. Tunnels and caverns, with the same recipe as the overworld's.
function caveCols(seed) { return [new CN3(0.045, 0.07, 0.045, seed + 620), new CN3(0.045, 0.07, 0.045, seed + 621), new CN3(0.03, 0.05, 0.03, seed + 622)]; }
const charredBase = (x, z, s) => hash3(x, 0, z, s + 640) < 0.0045;

// Fill the Underworld part (array rows 0 .. UW - 1) of one chunk's array d. The overworld part (row UW and up) is already in place.
export function fillUnderworld(d, cx, cz, seed) {
  const ox = cx * CS, oz = cz * CS, M = 2, W = CS + 2 * M, FL = new Int16Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) FL[j * W + i] = uwFloor(ox - M + i, oz - M + j, seed);
  const Fh = (x, z) => FL[(z + M) * W + x + M];
  const [CA, CB, CV] = caveCols(seed);
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const wx = ox + x, wz = oz + z, { c, t, pillar } = uwShape(wx, wz, seed), f = Fh(x, z), land = f > UW_LAVA;
    // is this a lava shore? (land at most two blocks above the sea with lava within two blocks of it): the ledge there is obsidian
    let shore = false;
    if (land && f <= UW_LAVA + 2) for (let dz = -2; dz <= 2 && !shore; dz++) for (let dx = -2; dx <= 2; dx++) if (Fh(x + dx, z + dz) <= UW_LAVA) { shore = true; break; }
    const magma = land && !shore && noise2(wx / 5, wz / 5, seed + 611) > 0.8 && f < c - 6;
    CA.col(wx, wz); CB.col(wx, wz); CV.col(wx, wz);
    for (let ya = 0; ya < UW; ya++) {
      const y = ya - UW;
      let id;
      if (y === UW_BOTTOM) id = B.BEDROCK;
      else if (y === UW_BOTTOM + 1) id = hash3(wx, y, wz, seed + 630) < 0.5 ? B.BEDROCK : B.BASALT;
      else if (y > -t) id = B.OBSIDIAN; // -t + 1 .. -1 (plus the old bedrock layer at y = 0, made obsidian by the caller): 6 or 7 blocks
      else if (y <= f) id = B.BASALT;
      else if (y <= UW_LAVA) id = B.LAVA;
      else if (y >= c || pillar) id = B.BASALT;
      else id = 0;
      if (id === B.BASALT) {
        if (y === f && land) { if (shore) id = B.OBSIDIAN; else if (magma) id = B.MAGMA; }
        else if (y === f - 1 && shore) id = B.OBSIDIAN;
        else if (y < f - 1 || y >= c) {
          const cr = hash3(wx >> 1, y >> 1, wz >> 1, seed + 650), keep = hash3(wx, y, wz, seed + 651) < 0.75;
          if (keep && cr < 0.06) {
            const pa = 0.0007 * tri(y, -149, -132, -92), pg = 0.0075 * tri(y, -149, -105, -45), pc = 0.028 * tri(y, -149, -80, -8);
            id = cr < pa ? B.BS_ADAMANTINE : cr < pa + pg ? B.BS_GOLD : cr < pa + pg + pc ? B.BS_COAL : B.BASALT;
          }
        }
      }
      // caves
      if (id && id !== B.BEDROCK && id !== B.LAVA && y >= UW_BOTTOM + 1 && y <= -3) {
        const a = CA.get(ya), b = Math.abs(a - 0.5) < 0.042 ? CB.get(ya) : 0;
        if ((Math.abs(a - 0.5) < 0.042 && Math.abs(b - 0.5) < 0.042) || (CV.get(ya) > 0.82 && y < -20)) id = y <= -138 ? B.LAVA : 0;
      }
      d[idx(x, ya, z)] = id;
    }
    // things standing on the ground: fire, dead bushes
    if (land && f + 1 < c - 4 && !pillar && d[idx(x, f + 1 + UW, z)] === 0 && (d[idx(x, f + UW, z)] === B.BASALT)) {
      const patch = noise2(wx / 6, wz / 6, seed + 612), r = hash3(wx, 5, wz, seed + 613);
      if (r < (patch > 0.76 ? 0.42 : 0.005)) d[idx(x, f + 1 + UW, z)] = B.FIRE;
      else if (hash3(wx, 6, wz, seed + 615) < 0.022) d[idx(x, f + 1 + UW, z)] = B.DEAD_BUSH;
    }
  }
  // Dead remnants: charred trees. Each one is decided from its own base column (a tree that straddles a chunk border is built the same from both sides).
  const put = (wx, y, wz, id, onlyAir) => {
    const x = wx - ox, z = wz - oz;
    if (x < 0 || x >= CS || z < 0 || z >= CS || y <= UW_BOTTOM + 2 || y > -12) return;
    const i = idx(x, y + UW, z);
    if (!onlyAir || d[i] === 0 || d[i] === B.FIRE || d[i] === B.DEAD_BUSH) d[i] = id;
  };
  for (let tz = oz - 4; tz < oz + CS + 4; tz++) for (let tx = ox - 4; tx < ox + CS + 4; tx++) {
    if (!charredBase(tx, tz, seed)) continue;
    const { f, c, pillar } = uwShape(tx, tz, seed);
    if (f <= UW_LAVA + 2 || f > c - 14 || pillar) continue;
    const h = 3 + Math.floor(hash3(tx, 1, tz, seed + 641) * 5);
    for (let k = 1; k <= h; k++) put(tx, f + k, tz, B.CHARRED_LOG, false);
    for (let b = 0, n = 2 + Math.floor(hash3(tx, 2, tz, seed + 642) * 3); b < n; b++) { // bare branches
      const a = Math.floor(hash3(tx, 3 + b, tz, seed + 643) * 4), dx = [1, -1, 0, 0][a], dz = [0, 0, 1, -1][a], by = f + Math.max(2, h - 2 + Math.floor(hash3(tx, 9 + b, tz, seed + 644) * 3) - 1), len = 1 + Math.floor(hash3(tx, 15 + b, tz, seed + 645) * 3);
      for (let k = 1; k <= len; k++) { put(tx + dx * k, by + (k > 1 && k % 2 === 0 ? 1 : 0), tz + dz * k, B.CHARRED_LOG, true); }
    }
  }
}
