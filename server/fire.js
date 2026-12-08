// Fire (generation 15). A flame (block 241) burns wood, leaves, wool and grass, and spreads from one to the next. Where it stands on a block that cannot burn it does not spread and soon goes out.
// The exception is the Underworld: a flame standing on basalt below y = 0 never goes out (the terrain makes patches of them). A cinder flame (block 244, shot by cinder wisps) always burns out after a few seconds,
// wherever it stands. Nothing here is saved except the blocks themselves: a flame's life is decided afresh every half second with a dice roll, so a restart changes nothing.
import { B, isFire, isBasalt, isWater, isSolid, isPlant, burnChance, isFlammable, yMin, CH } from '../public/shared/world.js';
import { blockAt, setBlock as setBlockLoud, fireSet, claimAt } from './world.js';

const rnd = () => Math.random(), fl = Math.floor; // (looked up each time so tests can seed it)
const set = (room, x, y, z, id) => setBlockLoud(room, x, y, z, id, true); // (a flame never shakes loose the sand beside it)
const SIX = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];

// Is this a place a flame can stand: an open cell with something solid under it, or something that burns beside it (or over it)?
export function canBurnAt(room, x, y, z) {
  if (y <= yMin(room.gen) || y >= CH - 1) return false;
  const cur = blockAt(room, x, y, z, false);
  if (cur !== 0 && !(isPlant(cur) && !isFire(cur))) return false;
  for (const [a, b, c] of SIX) if (isWater(blockAt(room, x + a, y + b, z + c, false))) return false;
  if (isSolid(blockAt(room, x, y - 1, z, false))) return true;
  for (const [a, b, c] of SIX) if (isFlammable(blockAt(room, x + a, y + b, z + c, false))) return true;
  return false;
}
// Is the flame at (x, y, z) one that stays for ever? (standing on basalt in the Underworld)
export const eternalAt = (room, x, y, z) => y < 0 && ((blockAt(room, x, y, z, false) === B.FIRE && isBasalt(blockAt(room, x, y - 1, z, false))) || blockAt(room, x, y, z, false) === B.GREEN_FIRE);
export function startFire(room, x, y, z, id = B.FIRE) { if (id === B.FIRE && blockAt(room, x, y - 1, z, false) === B.BLACK_SAND) id = B.GREEN_FIRE; // light one flame (the caller has checked canBurnAt)
  set(room, x, y, z, id);
}
// A burning block turns into a flame (a grass block into plain dirt, with the flame above it).
function consume(room, x, y, z, cur) {
  if (claimAt(room, x, z)) return; // nothing burns inside a protected chunk
  if (cur === B.GRASS) { set(room, x, y, z, B.DIRT); const up = blockAt(room, x, y + 1, z, false); if (up === 0) set(room, x, y + 1, z, B.FIRE); return; }
  set(room, x, y, z, B.FIRE);
}

export function tickFire(room, tickN) {
  if (tickN % 10 !== 3) return; // twice a second
  const S = fireSet(room); if (!S.size) return;
  let n = 0;
  for (const k of [...S]) {
    if (++n > 600) break; // a huge blaze is handled over several rounds (the set keeps its order)
    S.delete(k); S.add(k);
    const [x, y, z] = k.split(',').map(Number), id = blockAt(room, x, y, z, false);
    if (!isFire(id)) { S.delete(k); continue; }
    const eternal = eternalAt(room, x, y, z), cinder = id === B.CINDER_FLAME;
    if (claimAt(room, x, z) && !eternal) { if (rnd() < 0.3) { set(room, x, y, z, 0); S.delete(k); } continue; }
    let wet = false, flam = false;
    for (const [a, b, c] of SIX) {
      const nb = blockAt(room, x + a, y + b, z + c, false);
      if (isWater(nb)) { wet = true; break; }
      const ch = burnChance(nb);
      if (ch > 0) { flam = true; if (rnd() < ch) consume(room, x + a, y + b, z + c, nb); }
    }
    if (wet) { set(room, x, y, z, 0); S.delete(k); continue; }
    if (eternal) continue; // it burns what is beside it, but it never spreads and never goes out
    const below = blockAt(room, x, y - 1, z, false), standing = isSolid(below);
    if (!flam && !standing) { set(room, x, y, z, 0); S.delete(k); continue; } // nothing to burn and nothing under it
    if (!cinder && flam) { // it spreads: two tries a round at cells next to it, which must be places a flame can stand beside something that burns
      for (let t = 0; t < 2; t++) {
        const tx = x + fl(rnd() * 3) - 1, ty = y + fl(rnd() * 4) - 1, tz = z + fl(rnd() * 3) - 1;
        if ((tx === x && ty === y && tz === z) || rnd() > 0.7 || !canBurnAt(room, tx, ty, tz) || claimAt(room, tx, tz)) continue;
        let near = 0; for (const [a, b, c] of SIX) near = Math.max(near, burnChance(blockAt(room, tx + a, ty + b, tz + c, false)));
        if (near > 0) set(room, tx, ty, tz, B.FIRE);
      }
    }
    // how long it lasts: a flame on something that burns is long-lived, on bare ground it goes out within a few seconds, a cinder flame lasts about seven
    const out = cinder ? 0.07 : flam ? 0.01 : 0.28;
    if (rnd() < out) { set(room, x, y, z, 0); S.delete(k); }
  }
}
