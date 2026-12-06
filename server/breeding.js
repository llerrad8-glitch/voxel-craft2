// Generation 12: baby animals and breeding.
// Feed two adults of the same kind their food (wheat: sheep and cows, seeds: chickens, carrots: rabbits, potatoes: pigs) and, when they are near each other, they walk together and have a baby.
// A baby is half size and grows up in ten minutes (feeding it the food speeds that up); a parent cannot breed again for five minutes. Anything you have fed or touched, and anything bred or born
// in the world, is kept: it never despawns (see `keep` in tickEnts, and keptToSave / restoreKept in ents.js, which save and restore them with the world).
import { MOBS, BREED_FOOD, BREED, BABY_SIZE } from '../public/shared/mobs.js';
import { mk } from './inventory.js';
import { broadcast } from './net.js';
import { spawnMob, steer, face, stop } from './ents.js';
import { chooseJob } from './npcs.js';

const rnd = Math.random, r2 = (v) => Math.round(v * 100) / 100;
export const isBaby = (m) => m.size > 0 && m.size < 1;
const hearts = (room, m, ok = 1) => broadcast(room, { t: 'fx', k: 'tame', ok, x: r2(m.x), y: r2(m.y + MOBS[m.type].h + 0.3), z: r2(m.z) });
export const canBreed = (m) => !!BREED_FOOD[m.type] && !isBaby(m);

// Right click on an animal with its food: returns true when the food was used.
export function feedMob(room, p, m, st) {
  const food = BREED_FOOD[m.type]; if (!food || !st || st.id !== food) return false;
  const use = () => { if (room.mode !== 'creative' && --st.n <= 0) p.inv[p.sel] = null; p.dirtyInv = true; p.dirtyEq = true; };
  m.keep = true;
  if (isBaby(m)) { m.grow = Math.max(0, (m.grow || BREED.growS) * 0.9 - 10); use(); hearts(room, m); return true; } // food makes a baby grow up faster
  if (m.love > 0 || (m.cd || 0) > 0) return false;
  m.love = BREED.loveS; m.mate = 0; use(); hearts(room, m); return true;
}

function nearestMate(room, m) {
  let best = null, bd = 64;
  for (const o of room.mobs.values()) { if (o === m || o.type !== m.type || !(o.love > 0) || isBaby(o)) continue; const d = (o.x - m.x) ** 2 + (o.z - m.z) ** 2; if (d < bd && Math.abs(o.y - m.y) < 3) { bd = d; best = o; } }
  return best;
}

// Called from the mob's own think (ents.js): an animal in love looks for a mate, walks to it, and they have a baby. Returns true when it handled the mob's move this tick.
export function loveStep(room, m, dt) {
  m.mateT = (m.mateT || 0) - dt;
  if (m.mateT <= 0) { m.mateT = 0.5; const o = nearestMate(room, m); m.mate = o ? o.id : 0; }
  const o = m.mate && room.mobs.get(m.mate);
  if (!o || !(o.love > 0)) { m.mate = 0; return false; }
  const dx = o.x - m.x, dz = o.z - m.z, d = Math.hypot(dx, dz);
  if (d > 2.1) { steer(m, dx, dz, MOBS[m.type].speed * 1.3, dt); m.moving = true; return true; } // (animals keep a little distance from each other, so "together" is a bit over two blocks)
  stop(m); m.moving = false; face(m, dx, dz, dt);
  if (m.id < o.id) { // one of the pair does the work
    m.love = o.love = 0; m.cd = o.cd = BREED.cooldownS; m.mate = o.mate = 0;
    const baby = spawnMob(room, m.type, (m.x + o.x) / 2, Math.max(m.y, o.y) + 0.05, (m.z + o.z) / 2);
    if (baby) { baby.size = BABY_SIZE; baby.grow = BREED.growS; baby.keep = true; baby.cd = 0; baby.aux = m.type === 'sheep' ? (rnd() < 0.5 ? m.aux : o.aux) : 0; baby.hp = baby.max = Math.max(2, MOBS[m.type].hp / 2); m.keep = o.keep = true; }
    for (let i = 0; i < 2; i++) hearts(room, i ? o : m);
    // a little experience for whoever fed them would go here; the game has no experience, so the pair simply carries on
  }
  return true;
}

// Once a tick for every mob (cheap): the love timer, the cooldown, a baby growing up, and a few hearts while in love.
export function tickBreedState(room, m, dt) {
  if (m.love > 0) { m.love -= dt; m.heartT = (m.heartT || 0) - dt; if (m.heartT <= 0) { m.heartT = 1.6; hearts(room, m); } if (m.love <= 0) { m.love = 0; m.mate = 0; } }
  if (m.cd > 0) m.cd -= dt;
  if (isBaby(m) && m.grow !== undefined) { m.grow -= dt; if (m.grow <= 0) { m.size = 1; delete m.grow; m.hp = m.max = MOBS[m.type].hp; if (m.type === 'villager') m.aux = chooseJob(room, m); hearts(room, m, 1); } }
}

// A baby trots after the nearest adult of its kind if it has strayed more than a few blocks.
export function babyStep(room, m, dt) {
  m.folT = (m.folT || 0) - dt;
  if (m.folT <= 0) { m.folT = 1; let best = null, bd = 144; for (const o of room.mobs.values()) { if (o === m || o.type !== m.type || isBaby(o)) continue; const d = (o.x - m.x) ** 2 + (o.z - m.z) ** 2; if (d < bd) { bd = d; best = o; } } m.parent = best ? best.id : 0; }
  const o = m.parent && room.mobs.get(m.parent); if (!o) return false;
  const dx = o.x - m.x, dz = o.z - m.z, d = Math.hypot(dx, dz);
  if (d > 3.5) { steer(m, dx, dz, MOBS[m.type].speed * 1.1, dt); m.moving = true; return true; }
  return false;
}
