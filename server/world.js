// Server-side view of a world: seeded terrain plus the room's player edits.
import { shipBoxHit } from '../public/shared/ships.js';
import { CS, CH, B, yOff, yMin, genChunk, blockHeight, isSolid, isWater, isLava, isFluid, isTorch, isBed, isDoor, doorUpper, torchSupport, bedDir, bedIsHead, DIR4, fallsId, isLayer, layerKind, layerN, layerId, layerFull, isPlant, isFlower, bedColor, isWheat, isCarrot, isRootCrop, isGrowing, isFire, isCocoa, isSapling, isBush, bushStage, bushKind } from '../public/shared/world.js';
import { I, bedItemId } from '../public/shared/items.js';

const cache = new Map();
let budget = 0;
export const resetBudget = (n) => { budget = n; }; // chunk generations allowed per tick for background work (mobs)

export function baseChunk(seed, cx, cz, force, gen = 1) {
  const k = `${seed}:${gen}:${cx},${cz}`;
  let c = cache.get(k);
  if (c) { cache.delete(k); cache.set(k, c); return c; }
  if (!force && budget <= 0) return null;
  budget--;
  c = genChunk(cx, cz, seed, gen); cache.set(k, c);
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return c;
}
let bbSeed = null, bbGen = 0, bbCx = NaN, bbCz = NaN, bbC = null;
export function baseBlock(seed, x, y, z, force = true, gen = 1) {
  const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
  let c;
  if (cx === bbCx && cz === bbCz && seed === bbSeed && gen === bbGen) c = bbC; // same chunk as the last lookup: no key string, no cache shuffle
  else { c = baseChunk(seed, cx, cz, force, gen); if (c) { bbSeed = seed; bbGen = gen; bbCx = cx; bbCz = cz; bbC = c; } }
  const iy = y + yOff(gen); // (a generation-15 chunk array starts at the Underworld's floor)
  return c ? (iy < 0 ? B.BEDROCK : c[x - cx * CS + CS * (z - cz * CS + CS * iy)]) : -1; // -1 = not generated yet
}
export function blockAt(room, x, y, z, force = true) {
  if (y < yMin(room.gen)) return B.BEDROCK;
  if (y >= CH) return 0;
  const v = room.edits.get(`${x},${y},${z}`);
  return v !== undefined ? v : baseBlock(room.seed, x, y, z, force, room.gen);
}
// Background logic treats ungenerated ground as solid so creatures never wander into the unknown.
export const solidAt = (room, x, y, z) => { const b = blockAt(room, x, y, z, false); return b === -1 || isSolid(b); };
// room.ec counts the player edits in each chunk, so "is anything built here?" is a lookup, not a scan.
export function ecAdd(room, x, z, d) { if (!room.ec) return; const k = chunkKey(x, z), n = (room.ec.get(k) || 0) + d; if (n > 0) room.ec.set(k, n); else room.ec.delete(k); }
export function setEdit(room, x, y, z, id) { // only differences from the seed are stored
  const k = `${x},${y},${z}`, had = room.edits.has(k);
  if (id === baseBlock(room.seed, x, y, z, true, room.gen)) { if (had) { room.edits.delete(k); ecAdd(room, x, z, -1); } } else { room.edits.set(k, id); if (!had) ecAdd(room, x, z, 1); }
}
// Chunks claimed by a Chunk Saver (room.claims maps "cx,cz" to the claim). Anything that changes blocks on its own, such as water or
// explosions, checks this so it never alters a protected chunk.
export const chunkKey = (x, z) => `${Math.floor(x / CS)},${Math.floor(z / CS)}`;
export const claimAt = (room, x, z) => (room.claims && room.claims.size ? room.claims.get(chunkKey(x, z)) || null : null);
export function touchClaim(room, x, z) { const c = claimAt(room, x, z); if (c) c.dirty = true; } // the saved copy is refreshed soon after
export const exposedToSky = (room, x, y, z) => { for (let yy = y + 1; yy < CH; yy++) { const b = blockAt(room, x, yy, z, false); if (b !== 0 && !isWater(b) && b !== -1) return false; } return true; };
// True when no solid block sits between a and b (used for line of sight).
export function lineClear(room, a, b, force) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], n = Math.ceil(Math.hypot(dx, dy, dz) / 0.5);
  for (let i = 1; i < n; i++) {
    const t = i / n, x = Math.floor(a[0] + dx * t), y = Math.floor(a[1] + dy * t), z = Math.floor(a[2] + dz * t);
    if (force ? isSolid(blockAt(room, x, y, z)) : solidAt(room, x, y, z)) return false;
  }
  return true;
}
// A layer (or a bed) only blocks a body whose feet are below its top: you can stand on one, and step onto it.
export const boxHitsSolid = (room, x, y, z, w, h) => {
  if (room.ships && room.ships.size) { const t = Date.now() / 1000; for (const S of room.ships.values()) if (shipBoxHit(S, x, y, z, w, h, t)) return true; }
  const hw = w / 2;
  for (let by = Math.floor(y + 1e-4); by <= Math.floor(y + h - 1e-4); by++)
    for (let bz = Math.floor(z - hw + 1e-4); bz <= Math.floor(z + hw - 1e-4); bz++)
      for (let bx = Math.floor(x - hw + 1e-4); bx <= Math.floor(x + hw - 1e-4); bx++) {
        const b = blockAt(room, bx, by, bz, false);
        if (b === -1) return true;
        if (isSolid(b) && (blockHeight(b) >= 1 || y < by + blockHeight(b) - 1e-4)) return true;
      }
  return false;
};
// Where a body falling to height y comes to rest: on top of the tallest thing under it (a layer is lower than a full block).
export function floorY(room, x, y, z, w) {
  const hw = w / 2, by = Math.floor(y + 1e-4); let top = by;
  for (let bz = Math.floor(z - hw + 1e-4); bz <= Math.floor(z + hw - 1e-4); bz++)
    for (let bx = Math.floor(x - hw + 1e-4); bx <= Math.floor(x + hw - 1e-4); bx++) { const b = blockAt(room, bx, by, bz, false); if (b > 0 && isSolid(b)) top = Math.max(top, by + blockHeight(b)); }
  return top === by ? by + 1 : top;
}
export { CS, CH, B };

import { broadcast } from './net.js';
// Change a block for everyone in the room and mark the world for saving.
// Every change also wakes the water around it (see water.js), so holes fill and drains empty like the real game.
const NEAR = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export function wakeWater(room, x, y, z) {
  const q = room.wq, lq = room.lq; if (!q || q.size > 20000) return;
  for (const [a, b, c] of NEAR) { const yy = y + b; if (yy >= yMin(room.gen) && yy < CH) { const k = `${x + a},${yy},${z + c}`; q.add(k); if (lq) lq.add(k); } }
}
// A torch needs a solid block to hang on, a bed needs its other half and a solid floor. When that goes, it breaks and drops itself.
const holds = (id) => isSolid(id) && !isBed(id) && !isLayer(id);
function loseSupport(room, x, y, z, ox, oz) {
  if (ox !== undefined && claimAt(room, x, z) && chunkKey(x, z) !== chunkKey(ox, oz)) return; // a change outside a protected chunk never breaks things inside it
  const id = blockAt(room, x, y, z, false);
  if (isTorch(id)) {
    const [sx, sy, sz] = torchSupport(id, x, y, z);
    if (!holds(blockAt(room, sx, sy, sz, false))) { setBlock(room, x, y, z, 0); drop(room, x, y, z, B.TORCH); }
  } else if (isFire(id)) { // a flame with nothing to burn and nothing under it is out at once (fire.js decides the rest)
    fireSet(room).add(`${x},${y},${z}`);
  } else if (id === B.SEAWEED) { // seaweed needs something solid (or more seaweed) under it, otherwise it is just water
    const below = blockAt(room, x, y - 1, z, false);
    if (!isSolid(below) && below !== B.SEAWEED) setBlock(room, x, y, z, B.WATER);
  } else if (isCocoa(id)) { // a cocoa pod hangs on the side of a jungle log (its number says which way it points away from the log)
    const [dx, dz] = DIR4[id - 204];
    if (blockAt(room, x - dx, y, z - dz, false) !== B.JUNGLE_LOG) { setBlock(room, x, y, z, 0); drop(room, x, y, z, I.COCOA); }
  } else if (id === B.SUGAR_CANE) { // sugar cane stands on solid ground or on more cane
    const below = blockAt(room, x, y - 1, z, false);
    if (below !== B.SUGAR_CANE && !holds(below)) { setBlock(room, x, y, z, 0); drop(room, x, y, z, id); }
  } else if (isPlant(id)) { // grass, flowers and shrubs need solid ground under them; a flower that loses it gives itself back
    if (!holds(blockAt(room, x, y - 1, z, false))) { setBlock(room, x, y, z, 0); if (isFlower(id) || isSapling(id)) drop(room, x, y, z, id); else if (isWheat(id)) drop(room, x, y, z, I.WHEAT_SEEDS); else if (isRootCrop(id)) drop(room, x, y, z, isCarrot(id) ? I.CARROT : I.POTATO); else if (isBush(id) && bushStage(id) === 3) drop(room, x, y, z, I.BLACKBERRY + bushKind(id)); }
  } else if (isDoor(id)) { // a door needs its other half, and the lower half needs a solid floor; the first half to go gives the door back
    const up = doorUpper(id), other = blockAt(room, x, up ? y - 1 : y + 1, z, false);
    const partner = isDoor(other) && doorUpper(other) !== up, floor = up || holds(blockAt(room, x, y - 1, z, false));
    if (!partner || !floor) { setBlock(room, x, y, z, 0); if (partner) drop(room, x, y, z, I.DOOR); }
  } else if (isBed(id)) {
    const head = bedIsHead(id), [dx, dz] = DIR4[bedDir(id)], other = blockAt(room, head ? x - dx : x + dx, y, head ? z - dz : z + dz, false);
    const partner = other === (head ? id - 4 : id + 4), floor = holds(blockAt(room, x, y - 1, z, false));
    if (!partner || !floor) { setBlock(room, x, y, z, 0); if (partner) drop(room, x, y, z, bedItemId(bedColor(id))); } // only the first half to go drops the bed
  }
}
function drop(room, x, y, z, item) { if (room.mode !== 'creative') (room.drops ||= []).push([x, y, z, item]); }
// Every wheat crop in the room, as "x,y,z" keys (built from the saved edits the first time it is needed, then kept up to date by setBlock).
export function cropSet(room) {
  if (!room.crops) { room.crops = new Set(); for (const [k, v] of room.edits) if (isGrowing(v)) room.crops.add(k); }
  return room.crops;
}
// Every flame in the room (fire and cinder flame), as "x,y,z" keys, built from the saved edits the first time it is needed and kept up to date by setBlock (see fire.js).
// (Fire the terrain made stands on basalt, never burns out and never changes, so only fires that players, creatures or the weather made are listed.)
export function fireSet(room) {
  if (!room.fires) { room.fires = new Set(); for (const [k, v] of room.edits) if (isFire(v)) room.fires.add(k); }
  return room.fires;
}
export function setBlock(room, x, y, z, id, quiet = false) { // quiet: a change made by water, lava, weather or crops, which never shakes loose the sand beside it
  setEdit(room, x, y, z, id);
  if (isGrowing(id)) cropSet(room).add(`${x},${y},${z}`); if (isFire(id)) fireSet(room).add(`${x},${y},${z}`); broadcast(room, { t: 'blk', x, y, z, id }); room.markDirty(); wakeWater(room, x, y, z); touchClaim(room, x, z);
  for (let i = 1; i < NEAR.length; i++) { const [a, b, c] = NEAR[i], q = blockAt(room, x + a, y + b, z + c, false); if (isTorch(q) || isBed(q) || isDoor(q) || isPlant(q) || isCocoa(q) || q === B.SEAWEED) loseSupport(room, x + a, y + b, z + c, x, z); }
  if (quiet) return;
  if (!isSolid(id)) { const up = blockAt(room, x, y + 1, z, false); if (fallsId(up)) settle(room, x, y + 1, z); } // whatever held sand (or a sand or snow layer) up is gone
  disturb(room, x, y, z);
}
// A change to a block is a block update for the six cells around it: every sand, gravel or snow block on any face of it is checked, and one with nothing under it
// falls. The checks run on the following ticks (a few hundred per tick), so when a falling block leaves its cell it disturbs its own neighbours in turn and a collapse
// spreads outward as a chain reaction instead of all at once. Water and the like never start one (they set blocks quietly).
const SIX = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]];
function disturb(room, x, y, z) {
  const Q = (room.sq ||= new Set());
  for (const [a, b, c] of SIX) {
    const nx = x + a, ny = y + b, nz = z + c;
    if (ny < yMin(room.gen) || ny >= CH || Q.size > 30000) continue;
    if (!fallsId(blockAt(room, nx, ny, nz, false))) continue;
    if (claimAt(room, nx, nz) && chunkKey(nx, nz) !== chunkKey(x, z)) continue; // a change outside a protected chunk never knocks things down inside it
    Q.add(`${nx},${ny},${nz}`);
  }
}
const SAND_PER_TICK = 400, MAX_FALLING = 500;
export function tickSand(room) {
  const Q = room.sq; if (!Q || !Q.size) return;
  if (room.fall && room.fall.size >= MAX_FALLING) return; // a huge collapse waits for the blocks already falling to land
  const batch = []; for (const k of Q) { batch.push(k); if (batch.length >= SAND_PER_TICK) break; }
  for (const k of batch) Q.delete(k);
  for (const k of batch) { const [x, y, z] = k.split(',').map(Number); settle(room, x, y, z); }
}
// Sand and gravel with nothing under them become a falling block: it drops with gravity (the client animates it) and lands as a block again.
export function settle(room, x, y, z) {
  const F = (room.fall ||= new Map());
  for (; y < CH; y++) {
    const id = blockAt(room, x, y, z);
    if (!fallsId(id)) break;
    const below = blockAt(room, x, y - 1, z);
    if (below !== 0 && !isFluid(below)) break; // held up
    setBlock(room, x, y, z, 0);
    const fid = ++room.entId; F.set(fid, { id: fid, b: id, x: x + 0.5, y, z: z + 0.5, vy: 0 });
  }
}
// A falling block comes to rest in cell (x, y, z). Layers of the same kind add up (eight make the full block, anything over spills into the cell above);
// a layer that has nowhere to go just crumbles.
function land(room, x, y, z, id) {
  const cur = blockAt(room, x, y, z);
  if (isLayer(id) && isLayer(cur) && layerKind(cur) === layerKind(id)) {
    const k = layerKind(id), tot = layerN(cur) + layerN(id);
    if (tot < 8) return setBlock(room, x, y, z, layerId(k, tot));
    setBlock(room, x, y, z, layerFull(k));
    if (tot > 8 && y + 1 < CH) land(room, x, y + 1, z, layerId(k, tot - 8));
    return;
  }
  if (cur === 0 || isFluid(cur) || isPlant(cur) || (isLayer(cur) && !isLayer(id))) setBlock(room, x, y, z, id);
  else if (!isLayer(id)) drop(room, x, y, z, id);
}
export function tickFall(room) {
  tickSand(room);
  const F = room.fall; if (!F || !F.size) return;
  const dt = 0.05;
  for (const f of [...F.values()]) {
    f.vy = Math.max(-38, f.vy - 26 * dt);
    const ny = f.y + f.vy * dt, cx = Math.floor(f.x), cz = Math.floor(f.z), cy = Math.floor(ny), under = blockAt(room, cx, cy, cz);
    const lo = yMin(room.gen) + 1;
    if (ny <= lo || isSolid(under)) { // landed on something: the block settles in the cell above it
      let ly = ny <= lo ? lo : cy + 1;
      if (ny > lo && isLayer(under) && (!isLayer(f.b) || layerKind(under) === layerKind(f.b))) ly = cy; // a layer lands in the same kind of layer and adds to it; a full block squashes a layer
      land(room, cx, ly, cz, f.b);
      F.delete(f.id); continue;
    }
    f.y = ny;
  }
}