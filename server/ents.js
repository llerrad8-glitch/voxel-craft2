// Server-side creatures, dropped items, arrows and explosions. Everything here is authoritative; clients only draw it.
import { seaOf, CH, yMin, isFire, B as BL, column, biomeKind, isPlant, isLayer, isLeaf, blockHeight } from '../public/shared/world.js';
import { B, isWater, isLava, isSolid, flowDir, waterHeight } from '../public/shared/world.js';
import { I, blockDrops, toolId, MUSKET, CANNON, EXPLOSIVE_CANNON } from '../public/shared/items.js';
import { rollGear, gearPacket, gearDmg, gearHit, gearDrops } from './gear.js';
import { MOBS, MOB_TYPES, mobDims, TROPICAL_LOOKS, UW_MOBS } from '../public/shared/mobs.js';
import { uwFloor, UW_LAVA } from '../public/shared/underworld.js';
import { canBurnAt, startFire } from './fire.js';
import { burnChance } from '../public/shared/world.js';
import { clone, mk, addToInv, tickFurnace } from './inventory.js';
import { blockAt, setEdit, solidAt, boxHitsSolid, floorY, exposedToSky, lineClear, claimAt, touchClaim } from './world.js';
import { send, broadcast } from './net.js';
import { isNightTick, tickAt } from '../public/shared/daycycle.js';
import { damagePlayer, breakContainer } from './survival.js';
import { onKill } from './achievements.js';
import { shipAt, shipSweepAt, damageShips, shipsMsg, tickShips, trySpawnPirateShip, keepShipOf } from './ships.js';
import { thinkPirate, thinkVillager, thinkDefender, alarmVillage } from './npcs.js';
import { markSlotDead } from './places.js';
import { loveStep, tickBreedState, babyStep, isBaby } from './breeding.js';

const rnd = Math.random, r2 = (v) => Math.round(v * 100) / 100, fl = Math.floor;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ARROW_G = 14;

export const isNight = (room) => isNightTick(tickAt(Date.now() - room.created)); // night is ticks 13,000-23,000 of the day (see shared/daycycle.js)

/* ---------- dropped items ---------- */
export function spawnItem(room, st, x, y, z, vel, delay = 0.5) {
  if (!st || st.n <= 0) return;
  if (room.items.size > 300) room.items.delete(room.items.keys().next().value);
  const id = ++room.entId;
  room.items.set(id, { id, st: clone(st), x, y, z, vx: vel ? vel[0] : (rnd() - 0.5) * 2, vy: vel ? vel[1] : 3 + rnd() * 1.5, vz: vel ? vel[2] : (rnd() - 0.5) * 2, age: 0, delay });
}
function tickItems(room, dt) {
  for (const it of room.items.values()) {
    it.age += dt; it.delay -= dt;
    if (it.age > 300 || it.y < yMin(room.gen) - 10) { room.items.delete(it.id); continue; }
    const cx = fl(it.x), cz = fl(it.z), cy = fl(it.y + 0.1), wid = blockAt(room, cx, cy, cz, false);
    if (isLava(wid) || isLava(blockAt(room, cx, fl(it.y), cz, false))) { room.items.delete(it.id); continue; } // lava burns dropped items
    if (isWater(wid)) { // items float: they rise to the surface, bob there, and drift along with flowing water
      if (isWater(blockAt(room, cx, cy + 1, cz, false))) it.vy = Math.min(1.4, it.vy + 16 * dt);
      else it.vy += ((cy + waterHeight(wid) - 0.1 - it.y) * 30 - it.vy * 5) * dt;
      const k = Math.min(1, 2.5 * dt); it.vx -= it.vx * k; it.vz -= it.vz * k;
      const [fx, fz] = flowDir((x, y, z) => blockAt(room, x, y, z, false), cx, cy, cz);
      it.vx += fx * 3.2 * dt; it.vz += fz * 3.2 * dt;
    } else it.vy = Math.max(-30, it.vy - 22 * dt);
    const nx = it.x + it.vx * dt; if (boxHitsSolid(room, nx, it.y, it.z, 0.25, 0.25)) it.vx = 0; else it.x = nx;
    const nz = it.z + it.vz * dt; if (boxHitsSolid(room, it.x, it.y, nz, 0.25, 0.25)) it.vz = 0; else it.z = nz;
    const ny = it.y + it.vy * dt;
    if (boxHitsSolid(room, it.x, ny, it.z, 0.25, 0.25)) { if (it.vy < 0) { it.vx *= 0.5; it.vz *= 0.5; } it.vy = 0; } else it.y = ny;
    if (it.delay > 0) continue;
    for (const p of room.players.values()) {
      if (p.dead) continue;
      const dx = p.x - it.x, dz = p.z - it.z, dy = it.y - p.y;
      if (dx * dx + dz * dz > 2.25 || dy < -1.3 || dy > 2.3) continue; // roughly the player's body grown by a block, like the real game
      const left = addToInv(p.inv, it.st);
      if (left < it.st.n) { it.st.n = left; p.dirtyInv = true; p.dirtyEq = true; }
      if (!left) { room.items.delete(it.id); break; }
    }
  }
}

/* ---------- arrows ---------- */
// A musket ball (ball = true) is an arrow that flies very fast and almost straight, and hits harder (see MUSKET in shared/items.js).
export function spawnArrow(room, owner, x, y, z, vx, vy, vz, dmg, ball = false, life = 0, shotId = null) {
  const id = ++room.entId;
  const a = { id, owner, x, y, z, vx, vy, vz, dmg, age: 0, ball, from: 0, life: life || (ball >= 2 ? 7 : ball ? 4 : 10), shotId }; // (ball: 1 a bullet from a gun, 2 a cannonball; life: seconds in flight; from: the ship it was fired from, which it ignores for a moment)
  room.arrows.set(id, a); return a;
}
const boom = (room, a) => (a.ball === 3 ? explode(room, a.x, a.y, a.z, EXPLOSIVE_CANNON.radius, a.owner.name || 'Cannon', EXPLOSIVE_CANNON.power, EXPLOSIVE_CANNON.shipCap) : explode(room, a.x, a.y, a.z, CANNON.radius, a.owner.name || 'Cannon', 0.8, 1 + (rnd() < 0.5 ? 1 : 0))); // (a cannonball takes only a block or two off a ship) // a cannonball explodes where it lands
// A cinder wisp's fireball: slow and heavy, it arcs. Where it lands it sets cinder flames on every open cell around the landing that has ground under it (they burn out after a few seconds, even on basalt),
// and lights anything that burns right beside it (the lit blocks become ordinary fire, which spreads as fire does).
export const FIREBALL = { speed: 11, gravity: 7, dmg: 3 };
function splash(room, x, y, z) {
  const cx = fl(x), cy = fl(y), cz = fl(z);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) {
    if (dx * dx + dz * dz + dy * dy > 3 || rnd() < 0.3) continue;
    const bx = cx + dx, by = cy + dy, bz = cz + dz;
    if (claimAt(room, bx, bz)) continue;
    const here = blockAt(room, bx, by, bz, false);
    if (burnChance(here) > 0 && rnd() < 0.5) { startFire(room, bx, by, bz, BL.FIRE); continue; }
    if (canBurnAt(room, bx, by, bz)) startFire(room, bx, by, bz, BL.CINDER_FLAME);
  }
  broadcast(room, { t: 'fx', k: 'ignite', x: r2(x), y: r2(y), z: r2(z) });
}
function tickArrows(room, dt) {
  for (const a of room.arrows.values()) {
    a.age += dt;
    if (a.age > a.life) { room.arrows.delete(a.id); continue; }
    let dead = false;
    // A musket ball moves several blocks a tick, so it is stepped in short hops (about 0.35 of a block) or it could fly straight through a creature.
    const steps = a.ball ? Math.max(2, Math.ceil((Math.hypot(a.vx, a.vy, a.vz) * dt) / 0.35)) : 2;
    for (let s = 0; s < steps && !dead; s++) {
      const h = dt / steps;
      a.vy -= (a.ball === 4 ? FIREBALL.gravity : a.ball >= 2 ? CANNON.gravity : a.ball ? MUSKET.gravity : ARROW_G) * h;
      const px = a.x, py = a.y, pz = a.z;
      a.x += a.vx * h; a.y += a.vy * h; a.z += a.vz * h;
      if (solidAt(room, fl(a.x), fl(a.y), fl(a.z))) { dead = true; if (a.ball === 4) splash(room, px, py, pz); else if (a.ball >= 2) boom(room, a); break; }
      if (room.ships && room.ships.size && (a.age > 0.35 || !a.from) && shipSweepAt(room, [px, py, pz], [a.x, a.y, a.z], a.age > 0.35 ? 0 : a.from)) { dead = true; if (a.ball >= 2 && a.ball !== 4) boom(room, a); break; } // a ship's hull stops it, along the whole hop and not only where it lands (a cannonball blows a hole)
      const sp = Math.hypot(a.vx, a.vy, a.vz) || 1, kbk = a.ball ? 6 : 4, kb = [(a.vx / sp) * kbk, a.ball ? 3.5 : 3, (a.vz / sp) * kbk];
      for (const p of room.players.values()) {
        if (p.dead || (a.owner.kind === 'p' && a.owner.id === p.id) || room.mode === 'creative') continue;
        if (a.owner.kind === 'p' && !room.pvp) continue;
        if (Math.abs(a.x - p.x) < 0.45 && Math.abs(a.z - p.z) < 0.45 && a.y > p.y - 0.1 && a.y < p.y + 1.9) {
          damagePlayer(room, p, a.dmg, { kind: a.ball === 4 ? 'fire' : 'arrow', name: a.owner.name, ...(a.shotId ? { shotId: a.shotId } : {}) }, kb); dead = true; if (a.ball === 4) splash(room, a.x, a.y, a.z); else if (a.ball >= 2) boom(room, a); break;
        }
      }
      if (dead || a.owner.kind === 'm') continue;
      for (const m of room.mobs.values()) {
        const d = mobDims(m.type, m.size);
        if (Math.abs(a.x - m.x) < d.w / 2 + 0.15 && Math.abs(a.z - m.z) < d.w / 2 + 0.15 && a.y > m.y - 0.1 && a.y < m.y + d.h + 0.1) {
          hurtMob(room, m, a.dmg, a.owner.ref, kb, a.shotId); dead = true; if (a.ball >= 2 && a.ball !== 4) boom(room, a); break;
        }
      }
    }
    if (dead) room.arrows.delete(a.id);
  }
}

/* ---------- explosions ---------- */
// How much of a body the blast can actually reach: three points (feet, middle, head) are tested for a clear line to the centre. Walls stop it.
function exposure(room, c, x, y, z, h) {
  let n = 0;
  for (const f of [0.15, 0.5, 0.9]) if (lineClear(room, c, [x, y + h * f, z], true)) n++;
  return n / 3;
}
// Can a blast at (x, y, z) reach the block at (bx, by, bz)? The line stops at the first solid block that is not the target itself.
function blastSees(room, x, y, z, bx, by, bz) {
  const dx = bx + 0.5 - x, dy = by + 0.5 - y, dz = bz + 0.5 - z, n = Math.ceil(Math.hypot(dx, dy, dz) / 0.4);
  for (let i = 1; i < n; i++) {
    const t = i / n, cx = fl(x + dx * t), cy = fl(y + dy * t), cz = fl(z + dz * t);
    if (cx === bx && cy === by && cz === bz) return true; // reached the target's own cell
    if (isSolid(blockAt(room, cx, cy, cz))) return false;
  }
  return true;
}
export function explode(room, x, y, z, radius, name, power = 1, shipCap = 0) {
  const changes = [], pick = toolId('pickaxe', 4), R = Math.ceil(radius), centre = [x, y, z];
  // Everything is judged against the world as it was a moment ago (before any block is removed), so a wall protects what is behind it.
  const hurt = [];
  const reach = radius * 2.2;
  for (const p of room.players.values()) {
    const dx = p.x - x, dy = p.y + 0.9 - y, dz = p.z - z, d = Math.hypot(dx, dy, dz);
    if (d < reach && !p.dead) { const e = exposure(room, centre, p.x, p.y, p.z, 1.8); if (e > 0) hurt.push(['p', p, dx, dy, dz, d, e]); }
  }
  for (const m of room.mobs.values()) {
    const dx = m.x - x, dy = m.y + 0.5 - y, dz = m.z - z, d = Math.hypot(dx, dy, dz), dm = mobDims(m.type, m.size);
    if (d < reach) { const e = exposure(room, centre, m.x, m.y, m.z, dm.h); if (e > 0) hurt.push(['m', m, dx, dy, dz, d, e]); }
  }
  for (let dx = -R; dx <= R; dx++) for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) {
    const d = Math.hypot(dx, dy, dz);
    if (d > radius || (d > radius * 0.75 && rnd() < 0.4)) continue;
    const bx = fl(x) + dx, by = fl(y) + dy, bz = fl(z) + dz;
    if (by < 1 || by > CH - 2 || claimAt(room, bx, bz)) continue; // protected chunks are never damaged by explosions
    const id = blockAt(room, bx, by, bz);
    if (id <= 0 || id === B.BEDROCK || isWater(id)) continue;
    if (d > 0.9 && !blastSees(room, x, y, z, bx, by, bz)) continue; // blocks hidden behind other blocks survive: it cannot blast through a wall
    if (id === B.CHEST || id === B.FURNACE) breakContainer(room, bx, by, bz);
    if (rnd() < 0.3) for (const [item, n] of blockDrops(id, { id: pick })) spawnItem(room, mk(item, n), bx + 0.5, by + 0.5, bz + 0.5);
    setEdit(room, bx, by, bz, 0); changes.push(bx, by, bz, 0);
  }
  if (changes.length) { broadcast(room, { t: 'blks', b: changes }); room.markDirty(); }
  damageShips(room, x, y, z, radius * 0.8, shipCap);
  broadcast(room, { t: 'fx', k: 'boom', x: r2(x), y: r2(y), z: r2(z) });
  for (const [kind, e, dx, dy, dz, d, ex] of hurt) {
    const dmg = Math.max(0, 1 - d / reach) * 24 * ex * power;
    if (kind === 'p') { if (!e.dead) damagePlayer(room, e, dmg, { kind: 'boom', name }, [(dx / (d || 1)) * 7 * ex, 5 * ex, (dz / (d || 1)) * 7 * ex]); }
    else if (room.mobs.has(e.id)) hurtMob(room, e, dmg, null, [(dx / (d || 1)) * 6 * ex, 4 * ex, (dz / (d || 1)) * 6 * ex]);
  }
}

/* ---------- mobs ---------- */
export function spawnMob(room, type, x, y, z, o = {}) {
  const def = MOBS[type], size = type === 'slime' || type === 'tropical' || type === 'duck' ? o.size || 1 : 1;
  const hp = type === 'slime' ? [0, 2, 6, 16][size] : def.hp;
  const m = {
    id: ++room.entId, type, x, y, z, vx: 0, vy: 0, vz: 0, yaw: rnd() * 6.28, hp, max: hp, size, ground: false,
    aux: type === 'sheep' ? (rnd() < 0.78 ? 0 : 1 + ((rnd() * 3) | 0)) : 0,
    aiT: rnd() * 3, wx: 0, wz: 0, dx: 0, dz: 0, moving: false, hurtT: 0, atkT: 1, fuse: 0, burnT: 0, burn: false, fleeT: 0, anger: 0, angerBy: 0,
    fy: 0, pitch: 0, sp: 0.6, wet: true, dryT: 0, tame: false, owner: 0, ownerTh: '', sit: false,
    arrowT: 1.5 + rnd(), shootT: 0, hopT: 0, leapT: 0, blockedT: 0, bias: 0, biasT: 0, strafe: rnd() < 0.5 ? 1 : -1, strafeT: 2, swing: 0,
    hs: 'lurk', airT: 0, latch: 0, ty: y, leapT: 1, ledgeT: 0, aiT: 0, latchT: 0, drainT: 0, off: 0, home2: null, // (generation 15: the magma hopper's state, a leech's latch, a wisp's height)
  };
  if ((type === 'zombie' || type === 'skeleton') && !o.noGear) m.gear = rollGear(type);
  room.mobs.set(m.id, m);
  return m;
}
export function hurtMob(room, m, dmg, by, kb, shotId = null) {
  if (!room.mobs.has(m.id)) return;
  if (m.shipId) keepShipOf(room, m);
  // Like players, each mob can take damage from at most five pellets per shotgun shell.
  // Track several recent shells independently so overlapping shots do not reset each other's counts.
  if (shotId) {
    const now = Date.now();
    if (!m.shotHitCounts) m.shotHitCounts = new Map();
    for (const [id, hit] of m.shotHitCounts) if (now - hit.at > 5000) m.shotHitCounts.delete(id);
    const hit = m.shotHitCounts.get(shotId) || { count: 0, at: now };
    if (hit.count >= 5) return false;
    hit.count++;
    hit.at = now;
    m.shotHitCounts.set(shotId, hit);
  }
  const def = MOBS[m.type];
  if (m.gear) dmg = gearHit(m, dmg);
  if ((m.type === 'villager' || m.type === 'defender') && by && by.inv) alarmVillage(room, m, by); // (hurt a villager and the defenders come for you)
  m.hp -= dmg; m.hurtT = 0.4;
  if (kb) { const keep = 1 - (def.kbRes || 0); m.vx = kb[0] * keep; m.vy = kb[1] * keep; m.vz = kb[2] * keep; if (keep > 0.3) m.ground = false; } // (a basalt golem shrugs most of it off)
  if (by && by.x !== undefined && !m.tame) { // (a tame wolf never turns on anyone)
    if (def.kind === 'passive') { m.fleeT = 4; m.fromX = by.x; m.fromZ = by.z; }
    else {
      m.anger = 25; m.angerBy = by.id;
      if (m.type === 'wolf') for (const o of room.mobs.values()) if (o !== m && o.type === 'wolf' && !o.tame && Math.hypot(o.x - m.x, o.z - m.z) < 18 && Math.abs(o.y - m.y) < 12) { o.anger = 25; o.angerBy = by.id; } // hit a wolf and every wild wolf nearby comes for you too
    }
  }
  if (m.hp <= 0) { if (by && by.inv) onKill(room, by, m); killMob(room, m); } // (a player's kill counts toward achievements)
  return true;
}
function killMob(room, m) {
  room.mobs.delete(m.id); if (m.homeKey) markSlotDead(room, m);
  const def = MOBS[m.type];
  for (const st of gearDrops(m)) spawnItem(room, st, m.x, m.y + 0.5, m.z);
  for (const [item, a, b, ch = 1] of def.drops) if (rnd() < ch) { const n = a + ((rnd() * (b - a + 1)) | 0); if (n > 0) spawnItem(room, mk(item, n), m.x, m.y + 0.4, m.z); }
  if (m.type === 'slime' && m.size === 1 && rnd() < 0.7) spawnItem(room, mk(I.SLIME, 1 + ((rnd() * 2) | 0)), m.x, m.y + 0.3, m.z);
  broadcast(room, { t: 'fx', k: 'die', ty: MOB_TYPES.indexOf(m.type), x: r2(m.x), y: r2(m.y), z: r2(m.z), yaw: r2(m.yaw), sz: m.size, aux: m.aux });
  if (m.type === 'slime' && m.size > 1) for (let i = 0, n = 2 + ((rnd() * 3) | 0); i < n; i++) spawnMob(room, 'slime', m.x + (rnd() - 0.5), m.y + 0.3, m.z + (rnd() - 0.5), { size: m.size - 1 });
}


/* ---------- fish ---------- */
// Salmon swim around inside water (never leaving it on their own), flee when hurt, and flop around and slowly suffocate on land.
function thinkFish(room, m, dt) {
  const def = MOBS[m.type];
  m.hurtT = Math.max(0, m.hurtT - dt); m.fleeT = Math.max(0, m.fleeT - dt);
  m.wet = isWater(blockAt(room, fl(m.x), fl(m.y + 0.2), fl(m.z), false));
  if (!m.wet) {
    m.wx = m.wz = 0;
    if ((m.dryT += dt) >= 1) { m.dryT = 0; hurtMob(room, m, 1, null); if (!room.mobs.has(m.id)) return; }
    if (m.ground && (m.hopT -= dt) <= 0) { m.hopT = 0.4 + rnd() * 0.6; m.vy = 4; m.vx = (rnd() - 0.5) * 2.4; m.vz = (rnd() - 0.5) * 2.4; m.ground = false; }
    return;
  }
  m.dryT = 0;
  if (m.lureTo && Date.now() - m.lureAt > 500) m.lureTo = null; // the hook is gone
  if (m.lureTo && m.fleeT <= 0) { // a fishing hook is in the water nearby: swim over to it
    const [lx, ly, lz] = m.lureTo, dx = lx - m.x, dz = lz - m.z, dy = ly - m.y, hd = Math.hypot(dx, dz), d = Math.hypot(hd, dy);
    m.fy = Math.atan2(-dx, -dz); m.pitch = Math.max(-0.6, Math.min(0.6, Math.atan2(dy, Math.max(hd, 0.3)))); m.sp = d < 1.3 ? 0.12 : d < 3 ? 0.5 : 1; m.aiT = 0.4;
    return;
  }
  if (m.fleeT > 0) { m.fy = Math.atan2(-(m.x - m.fromX), -(m.z - m.fromZ)); m.sp = 1; }
  else if ((m.aiT -= dt) <= 0) { m.aiT = 1.5 + rnd() * 3.5; m.fy = rnd() * 6.2832; m.pitch = (rnd() - 0.5) * 0.7; m.sp = rnd() < 0.2 ? 0.25 : 0.6 + rnd() * 0.4; }
}
function moveFish(room, m, dt) {
  const { w, h } = mobDims(m.type), def = MOBS[m.type];
  m.yaw += wrap(m.fy - m.yaw) * Math.min(1, 4 * dt);
  const sp = def.speed * (m.fleeT > 0 ? 2.2 : 1) * m.sp, hv = Math.cos(m.pitch);
  const vx = -Math.sin(m.yaw) * sp * hv, vz = -Math.cos(m.yaw) * sp * hv, vy = Math.sin(m.pitch) * sp;
  const lx = m.x + vx * 0.6, ly = m.y + 0.2 + vy * 0.6, lz = m.z + vz * 0.6;
  if (!isWater(blockAt(room, fl(lx), fl(ly), fl(lz), false)) || boxHitsSolid(room, lx, ly - 0.2, lz, w, h)) { // a wall, the surface or the sea floor ahead: turn around
    m.fy = m.yaw + (rnd() < 0.5 ? 1 : -1) * Math.PI * (0.55 + rnd() * 0.9); m.pitch = -m.pitch * 0.5; m.aiT = 1.2; m.vx = m.vy = m.vz = 0;
  } else {
    m.vx = vx; m.vy = vy; m.vz = vz;
    const nx = m.x + vx * dt, ny = m.y + vy * dt, nz = m.z + vz * dt;
    if (!boxHitsSolid(room, nx, m.y, m.z, w, h)) m.x = nx;
    if (!boxHitsSolid(room, m.x, m.y, nz, w, h)) m.z = nz;
    if (!boxHitsSolid(room, m.x, ny, m.z, w, h)) m.y = ny;
  }
  const cy = fl(m.y + 0.2), top = cy + waterHeight(blockAt(room, fl(m.x), cy, fl(m.z), false)) - 0.4; // stay under the surface
  if (!isWater(blockAt(room, fl(m.x), cy + 1, fl(m.z), false)) && m.y > top) { m.y = top; if (m.pitch > 0) m.pitch = -0.15; }
  m.ground = false; m.moving = true;
  m.aux = Math.round(m.pitch * 57.3);
}
function spawnFish(room, p) {
  for (let tries = 0; tries < 6; tries++) {
    const a = rnd() * 6.2832, d = 10 + rnd() * 30, x = fl(p.x + Math.cos(a) * d), z = fl(p.z + Math.sin(a) * d), sea = seaOf(room.gen), depth0 = sea - column(x, z, room.seed, room.gen).h;
    if (depth0 < 3) continue; // natural water only, and deep enough to swim in
    const type = depth0 >= 4 && rnd() < 0.6 ? 'tropical' : 'salmon'; // the open sea is full of tropical fish; salmon live in rivers and the sea alike
    let near = 0;
    for (const m of room.mobs.values()) if (m.type === type && Math.hypot(m.x - p.x, m.z - p.z) < 64) near++;
    if (near >= (type === 'tropical' ? 14 : 8)) return;
    const look = 1 + ((rnd() * TROPICAL_LOOKS) | 0); // a school shares one colour pattern, with the odd stray
    for (let i = 0, n = type === 'tropical' ? 3 + ((rnd() * 4) | 0) : 2 + ((rnd() * 3) | 0); i < n; i++) { // a small school
      const bx = x + ((rnd() * 7) | 0) - 3, bz = z + ((rnd() * 7) | 0) - 3, c = column(bx, bz, room.seed, room.gen), depth = sea - c.h;
      if (depth < 3) continue;
      const by = c.h + 1.5 + rnd() * (depth - 2.5);
      if (isWater(blockAt(room, bx, fl(by), bz, false)) && isWater(blockAt(room, bx, fl(by) + 1, bz, false))) spawnMob(room, type, bx + 0.5, by, bz + 0.5, { size: rnd() < 0.8 ? look : 1 + ((rnd() * TROPICAL_LOOKS) | 0) });
    }
    return;
  }
}

/* ---------- birds ---------- */
// Ducks either float on a pond (aux 0) or fly in flocks (aux 1): a flock is a point that circles in the sky and every duck keeps its own place in a V behind it.
// Seagles circle over the sea (aux 1), pick a spot on the water and dive at it (aux 2), vanish under the surface for a moment (aux 3) and climb back out (aux 4).
const skyY = (room, x, z) => Math.max(seaOf(room.gen), column(fl(x), fl(z), room.seed, room.gen).h);
function waterTop(room, x, z, from, to) { // the height of the water surface in a column (the top of the highest water block that has no water above it), or null
  for (let y = from; y >= to; y--) {
    const b = blockAt(room, x, y, z, false);
    if (isWater(b)) return isWater(blockAt(room, x, y + 1, z, false)) ? null : y + waterHeight(b);
    if (b > 0 && isSolid(b)) return null;
  }
  return null;
}
function newFlock(room, x, z, rad) {
  const f = { id: ++room.entId, cx: x, cz: z, ang: rnd() * 6.2832, rad: rad || 20 + rnd() * 14, dir: rnd() < 0.5 ? 1 : -1, alt: 16 + rnd() * 10, x, z, y: skyY(room, x, z) + 20, hd: 0, dr: rnd() * 6.2832, stamp: -1 };
  (room.flocks || (room.flocks = new Map())).set(f.id, f);
  return f;
}
function flockStep(room, f, dt) { // once per tick, whichever member asks first
  if (f.stamp === room.tickN) return; f.stamp = room.tickN;
  f.dr += (rnd() - 0.5) * 0.3 * dt; f.cx += Math.cos(f.dr) * 1.5 * dt; f.cz += Math.sin(f.dr) * 1.5 * dt;
  f.ang += f.dir * (4.8 / f.rad) * dt;
  const nx = f.cx + Math.cos(f.ang) * f.rad, nz = f.cz + Math.sin(f.ang) * f.rad;
  if (Math.hypot(nx - f.x, nz - f.z) > 0.001) f.hd = Math.atan2(nz - f.z, nx - f.x);
  f.x = nx; f.z = nz;
  const ahead = Math.max(skyY(room, nx, nz), skyY(room, nx + Math.cos(f.hd) * 10, nz + Math.sin(f.hd) * 10)); // look ahead so a flock rises over a mountain instead of hitting it
  f.y += (ahead + f.alt - f.y) * Math.min(1, 0.8 * dt);
}
function steerYaw(m, vx, vz, dt) { if (Math.hypot(vx, vz) > 0.05) m.yaw += wrap(Math.atan2(-vx, -vz) - m.yaw) * Math.min(1, 6 * dt); }
function thinkDuck(room, m, dt) {
  const def = MOBS.duck;
  m.hurtT = Math.max(0, m.hurtT - dt); m.fleeT = Math.max(0, m.fleeT - dt);
  // Pond ducks notice nearby players that have a clear view of them. Crouching
  // (pose 1) makes the player much harder to notice; crawling is quieter still.
  if (!m.flock) {
    for (const p of room.players.values()) {
      if (p.dead || room.mode === 'creative') continue;
      const dx = p.x - m.x, dz = p.z - m.z, dy = (p.y + 1.1) - m.y;
      const dist = Math.hypot(dx, dz, dy * 0.5);
      const noticeRange = p.pose === 2 ? 2.5 : p.pose === 1 ? 4.5 : p.sprint ? 15 : 11;
      if (dist <= noticeRange && lineClear(room, [m.x, m.y + 0.25, m.z], [p.x, p.y + (p.pose === 1 ? 1.27 : 1.62), p.z], true)) {
        m.fleeT = 2.5;
        break;
      }
    }
  }
  // A startled pond duck first RUNS (paddles flat out across the water, wings beating) away from whoever scared it, then takes off and joins the sky. A hurt duck takes off at once.
  if (!m.flock && m.fleeT > 0) {
    if (m.hurtT > 0 || m.runT === 0) m.flock = newFlock(room, m.x, m.z, 16).id;
    else {
      if (m.runT === undefined) {
        let near = null, nd = 1e9;
        for (const p of room.players.values()) { const d = Math.hypot(p.x - m.x, p.z - m.z); if (!p.dead && d < nd) { nd = d; near = p; } }
        m.runT = 0.9; m.fy = near ? Math.atan2(-(m.x - near.x), -(m.z - near.z)) : rnd() * 6.2832;
      }
      m.runT = Math.max(0, m.runT - dt); m.aux = 2; m.moving = true; m.ground = false;
      const topNow = waterTop(room, fl(m.x), fl(m.z), fl(m.y) + 2, fl(m.y) - 4), sp = def.speed * 5, nx = m.x - Math.sin(m.fy) * sp * dt, nz = m.z - Math.cos(m.fy) * sp * dt;
      const t2 = topNow === null ? null : waterTop(room, fl(nx), fl(nz), fl(m.y) + 2, fl(m.y) - 4);
      if (t2 !== null && Math.abs(t2 - topNow) < 0.6 && !boxHitsSolid(room, nx, m.y + 0.3, nz, 0.4, 0.3)) { steerYaw(m, -Math.sin(m.fy), -Math.cos(m.fy), dt); m.x = nx; m.z = nz; m.y += (topNow - 0.14 - m.y) * Math.min(1, 8 * dt); }
      else m.runT = 0; // the water ran out: up it goes
      return;
    }
  }
  if (m.flock) { // flying: keep a place in the flock
    let f = room.flocks && room.flocks.get(m.flock); if (!f) { f = newFlock(room, m.x, m.z); m.flock = f.id; m.slot = 0; }
    flockStep(room, f, dt);
    if (m.slot === undefined) { m.slot = [...room.mobs.values()].filter((o) => o.flock === m.flock).length - 1; if (m.slot < 0) m.slot = 0; }
    const row = ((m.slot + 1) >> 1), side = m.slot === 0 ? 0 : m.slot % 2 ? -1 : 1, hx = Math.cos(f.hd), hz = Math.sin(f.hd);
    const tx = f.x - hx * row * 2.4 - hz * side * row * 2, tz = f.z - hz * row * 2.4 + hx * side * row * 2, ty = f.y + (m.slot % 3) * 0.6 - 0.6;
    const k = Math.min(1, 2.5 * dt), ox = m.x, oz = m.z;
    m.x += (tx - m.x) * k; m.z += (tz - m.z) * k; m.y += (ty - m.y) * k;
    steerYaw(m, m.x - ox, m.z - oz, dt);
    m.aux = 1; m.ground = false; m.moving = true; m.vx = m.vy = m.vz = 0;
    return;
  }
  m.aux = 0; m.ground = false;
  const top = waterTop(room, fl(m.x), fl(m.z), fl(m.y) + 2, fl(m.y) - 4);
  if (top === null) { m.flock = newFlock(room, m.x, m.z, 16).id; return; } // the pond is gone: fly off
  m.y += (top - 0.14 - m.y) * Math.min(1, 8 * dt);
  if ((m.aiT -= dt) <= 0) { m.aiT = 2 + rnd() * 4; m.moving = rnd() < 0.6; m.fy = rnd() * 6.2832; }
  if (m.moving) {
    const sp = def.speed * 0.5, nx = m.x - Math.sin(m.fy) * sp * dt, nz = m.z - Math.cos(m.fy) * sp * dt, t2 = waterTop(room, fl(nx), fl(nz), fl(m.y) + 2, fl(m.y) - 4);
    if (t2 !== null && Math.abs(t2 - top) < 0.6 && !boxHitsSolid(room, nx, m.y + 0.3, nz, 0.4, 0.3)) { steerYaw(m, -Math.sin(m.fy), -Math.cos(m.fy), dt); m.x = nx; m.z = nz; }
    else { m.fy = rnd() * 6.2832; m.aiT = 0.5; }
  }
}
function thinkSeagle(room, m, dt) {
  const def = MOBS.seagle, sea = seaOf(room.gen);
  m.hurtT = Math.max(0, m.hurtT - dt); m.fleeT = Math.max(0, m.fleeT - dt);
  const g = m.sg || (m.sg = { mode: 'cruise', cx: m.x, cz: m.z, ang: rnd() * 6.2832, rad: 10 + rnd() * 14, dir: rnd() < 0.5 ? 1 : -1, alt: 13 + rnd() * 10, t: rnd() * 6, dive: 6 + rnd() * 8, tx: 0, ty: 0, tz: 0, under: 0 });
  g.t += dt; m.ground = false; m.moving = true; m.vx = m.vy = m.vz = 0;
  const cruiseTo = (dt2) => { // fly along the circle around its patch of sea
    g.ang += g.dir * (def.speed / g.rad) * dt2;
    const tx = g.cx + Math.cos(g.ang) * g.rad, tz = g.cz + Math.sin(g.ang) * g.rad, ty = Math.max(sea, skyY(room, tx, tz)) + g.alt + Math.sin(g.t * 0.6) * 1.2;
    const k = Math.min(1, 3 * dt2), ox = m.x, oz = m.z; m.x += (tx - m.x) * k; m.z += (tz - m.z) * k; m.y += (ty - m.y) * Math.min(1, 1.5 * dt2);
    steerYaw(m, m.x - ox, m.z - oz, dt2);
  };
  if (g.mode === 'cruise') {
    m.aux = 1; g.cx += (m.x - g.cx) * 0.02 * dt; g.cz += (m.z - g.cz) * 0.02 * dt; // the patch it circles drifts along with it
    cruiseTo(dt);
    if ((g.dive -= dt) <= 0) { // pick a spot of open water close by and dive at it
      g.dive = 7 + rnd() * 10;
      for (let i = 0; i < 6; i++) {
        const a = rnd() * 6.2832, d = 5 + rnd() * 10, x = fl(m.x + Math.cos(a) * d), z = fl(m.z + Math.sin(a) * d), top = waterTop(room, x, z, sea + 3, sea - 4);
        if (top !== null && isWater(blockAt(room, x, fl(top) - 2, z, false))) { g.mode = 'dive'; g.tx = x + 0.5; g.ty = top; g.tz = z + 0.5; break; }
      }
    }
  } else if (g.mode === 'dive') {
    m.aux = 2;
    const dx = g.tx - m.x, dy = g.ty - m.y, dz = g.tz - m.z, d = Math.hypot(dx, dy, dz) || 1, sp = Math.min(15, 7 + (m.y - g.ty) * 0.5);
    const stepL = Math.min(d, sp * dt); m.x += (dx / d) * stepL; m.y += (dy / d) * stepL; m.z += (dz / d) * stepL;
    steerYaw(m, dx, dz, dt);
    if (d < 0.6 || m.y <= g.ty) { g.mode = 'under'; g.under = 0.5 + rnd() * 0.4; broadcast(room, { t: 'fx', k: 'splash', x: r2(m.x), y: r2(g.ty), z: r2(m.z) }); }
  } else if (g.mode === 'under') {
    m.aux = 3; m.y += (g.ty - 1.0 - m.y) * Math.min(1, 6 * dt);
    if ((g.under -= dt) <= 0) { g.mode = 'climb'; broadcast(room, { t: 'fx', k: 'splash', x: r2(m.x), y: r2(g.ty), z: r2(m.z) }); }
  } else { // climb back out and up to cruising height
    m.aux = 4; m.y += 7 * dt;
    if (m.y >= g.ty + 6) { g.mode = 'cruise'; g.ang = rnd() * 6.2832; g.cx = m.x - Math.cos(g.ang) * g.rad; g.cz = m.z - Math.sin(g.ang) * g.rad; } // a new circle that passes through where it is now
  }
}
function thinkBird(room, m, dt) { if (m.type === 'duck') thinkDuck(room, m, dt); else thinkSeagle(room, m, dt); }
// How far a player can see, in blocks (the browser reports its view distance; until it does, a middling guess).
export const viewOf = (p) => Math.max(48, Math.min(640, p.viewR || 128));
function spawnBirds(room, p) { // (never farther out than the player can see: a bird nobody can see is wasted work)
  const sea = seaOf(room.gen), a = rnd() * 6.2832, d = Math.min(14 + rnd() * 34, Math.max(8, viewOf(p) - 10)), x = fl(p.x + Math.cos(a) * d), z = fl(p.z + Math.sin(a) * d), c = column(x, z, room.seed, room.gen);
  const r = rnd();
  if (r < 0.25) { // a flock of ducks high in the sky
    const f = newFlock(room, x, z);
    for (let i = 0, n = 3 + ((rnd() * 4) | 0); i < n; i++) { const m = spawnMob(room, 'duck', x + (rnd() - 0.5) * 6, f.y + (rnd() - 0.5) * 3, z + (rnd() - 0.5) * 6, { size: rnd() < 0.5 ? 1 : 2 }); m.flock = f.id; m.aux = 1; m.slot = i; }
  } else if (r < 0.7) { // ducks on a pond (any water, lakes, rivers and the shore of the sea)
    for (let i = 0, n = 1 + ((rnd() * 4) | 0); i < n; i++) {
      const bx = x + ((rnd() * 7) | 0) - 3, bz = z + ((rnd() * 7) | 0) - 3, top = waterTop(room, bx, bz, sea + 3, sea - 6);
      if (top !== null && (sea - column(bx, bz, room.seed, room.gen).h) < 8) spawnMob(room, 'duck', bx + 0.5, top - 0.14, bz + 0.5, { size: rnd() < 0.5 ? 1 : 2 });
    }
  } else if (c.h < sea - 2) { // seagles over the open sea
    for (let i = 0, n = 1 + ((rnd() * 3) | 0); i < n; i++) spawnMob(room, 'seagle', x + (rnd() - 0.5) * 10, sea + 14 + rnd() * 8, z + (rnd() - 0.5) * 10);
  }
}

export function face(m, dx, dz, dt) { m.yaw += wrap(Math.atan2(-dx, -dz) - m.yaw) * Math.min(1, 10 * dt); }
export function steer(m, dx, dz, speed, dt) {
  let ang = Math.atan2(dz, dx);
  if (m.biasT > 0) ang += m.bias;
  m.wx = Math.cos(ang) * speed; m.wz = Math.sin(ang) * speed;
  face(m, m.wx, m.wz, dt);
}
export const stop = (m) => { m.wx = 0; m.wz = 0; };

export function wander(m, def, dt, speed) {
  m.aiT -= dt;
  if (m.home && (m.x - m.home[0]) ** 2 + (m.z - m.home[1]) ** 2 > (m.homeR || 14) ** 2) { steer(m, m.home[0] - m.x, m.home[1] - m.z, speed, dt); m.moving = true; return; } // (garrisons, villagers and shrine skeletons stay near their home)
  if (m.aiT <= 0) {
    if (rnd() < 0.4) { m.moving = false; m.aiT = 2 + rnd() * 4; }
    else { const a = rnd() * 6.2832; m.dx = Math.cos(a); m.dz = Math.sin(a); m.moving = true; m.aiT = 1.5 + rnd() * 3; }
  }
  if (m.moving) steer(m, m.dx, m.dz, speed, dt); else stop(m);
}

export function nearestPlayer(room, m, range) {
  let best = null, bd = range * range;
  for (const p of room.players.values()) {
    if (p.dead || room.mode === 'creative') continue;
    const dx = p.x - m.x, dz = p.z - m.z, dy = p.y - m.y, d = dx * dx + dz * dz + dy * dy * 0.5;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/* ---------- tame wolves ---------- */
export const TAME_MAX = 6;
export const tamedCount = (room, p) => { let n = 0; for (const m of room.mobs.values()) if (m.tame && m.ownerTh === p.th) n++; n += ((room.tame && room.tame[p.th]) || []).length; return n; };
// A tame wolf follows its owner (and hurries or jumps to them when far behind), sits when told to, and fights what attacks them: monsters close to the owner
// (but not a boomer) and whatever the owner last hit.
function thinkPet(room, m, dt) {
  const def = MOBS.wolf;
  m.hurtT = Math.max(0, m.hurtT - dt); m.atkT = Math.max(0, m.atkT - dt); m.swing = Math.max(0, m.swing - dt); m.biasT = Math.max(0, m.biasT - dt);
  const owner = room.players.get(m.owner);
  if (!owner || owner.dead) { stop(m); return; }
  if (m.sit) { stop(m); return; }
  const odx = owner.x - m.x, odz = owner.z - m.z, od = Math.hypot(odx, odz);
  if (od > 26 || Math.abs(owner.y - m.y) > 14) { // too far behind: it appears beside its owner
    for (let k = 0; k < 8; k++) {
      const a = rnd() * 6.2832, x = owner.x + Math.cos(a) * 2, z = owner.z + Math.sin(a) * 2, y = owner.y + 0.1;
      if (!boxHitsSolid(room, x, y, z, 0.6, 0.85)) { m.x = x; m.y = y; m.z = z; m.vx = m.vy = m.vz = 0; return; }
    }
    return;
  }
  let tgt = null, best = 1e9;
  const hitRecent = owner.hitMob && Date.now() - (owner.hitMobAt || 0) < 8000 ? room.mobs.get(owner.hitMob) : null;
  if (hitRecent && hitRecent.id !== m.id && !(hitRecent.tame && hitRecent.ownerTh === m.ownerTh) && Math.hypot(hitRecent.x - m.x, hitRecent.z - m.z) < 18) tgt = hitRecent;
  else for (const o of room.mobs.values()) {
    if (o === m || MOBS[o.type].kind !== 'hostile' || o.type === 'boomer') continue;
    const d = Math.hypot(o.x - owner.x, o.z - owner.z);
    if (d < 12 && d < best) { best = d; tgt = o; }
  }
  if (tgt) {
    const dx = tgt.x - m.x, dz = tgt.z - m.z, dist = Math.hypot(dx, dz), dy = tgt.y - m.y;
    if (dist > 0.9) steer(m, dx, dz, def.speed * 1.1, dt); else { stop(m); face(m, dx, dz, dt); }
    if (dist < 1.7 && Math.abs(dy) < 1.7 && m.atkT <= 0) { m.atkT = 0.8; m.swing = 0.4; hurtMob(room, tgt, 4, null, [(dx / (dist || 1)) * 4, 3.5, (dz / (dist || 1)) * 4]); }
    return;
  }
  if (od > 3.5) steer(m, odx, odz, def.speed * (od > 10 ? 1.25 : 0.9), dt);
  else if (od < 1.6) { stop(m); face(m, odx, odz, dt); }
  else stop(m);
}
// Tame wolves are kept with their owner: stored when the owner leaves, put back beside them when they return.
export function stashWolves(room, p) {
  const list = [];
  for (const m of [...room.mobs.values()]) if (m.tame && m.ownerTh === p.th) { list.push({ hp: Math.ceil(m.hp), sit: !!m.sit, col: m.aux | 0 }); room.mobs.delete(m.id); }
  if (list.length) { (room.tame ||= {})[p.th] = [...((room.tame && room.tame[p.th]) || []), ...list].slice(0, TAME_MAX); }
}
export function restoreWolves(room, p) {
  const list = room.tame && room.tame[p.th];
  if (!list || !list.length) return;
  delete room.tame[p.th];
  for (const w of list.slice(0, TAME_MAX)) {
    const m = spawnMob(room, 'wolf', p.x + (rnd() - 0.5) * 3, p.y + 0.3, p.z + (rnd() - 0.5) * 3);
    Object.assign(m, { tame: true, owner: p.id, ownerTh: p.th, sit: !!w.sit, aux: (w.col | 0) % 7, max: 20, hp: Math.max(1, Math.min(20, w.hp | 0 || 20)) });
  }
}
export const wolvesToSave = (room) => {
  const out = {};
  for (const [th, list] of Object.entries(room.tame || {})) out[th] = list.map((w) => ({ hp: w.hp | 0, sit: !!w.sit, col: w.col | 0 }));
  for (const m of room.mobs.values()) if (m.tame && m.ownerTh) (out[m.ownerTh] ||= []).push({ hp: Math.ceil(m.hp), sit: !!m.sit, col: m.aux | 0 });
  return out;
};

/* ---------- kept creatures: saved with the world ---------- */
// Everything with `keep` (bred, born, fed or touched animals and all villagers) is written to the save and put back when the world loads, so it never despawns.
export function keptToSave(room) {
  const out = [];
  for (const m of room.mobs.values()) {
    if (!m.keep || m.tame || m.shipId || m.type === 'pirate' || MOBS[m.type].fly || MOBS[m.type].swim) continue;
    const o = { t: m.type, x: +m.x.toFixed(2), y: +m.y.toFixed(2), z: +m.z.toFixed(2), hp: Math.ceil(m.hp), a: m.aux | 0, s: m.size };
    if (m.grow !== undefined) o.g = Math.ceil(m.grow); if (m.cd > 0) o.cd = Math.ceil(m.cd);
    if (m.vil) { o.v = m.vil; o.hk = m.homeKey; o.sl = m.slot; o.hx = m.home && m.home[0]; o.hz = m.home && m.home[1]; o.u = m.used || undefined; o.f = m.friends || undefined; o.vc = m.vcd > 0 ? Math.ceil(m.vcd) : undefined; o.job = m.aux | 0; }
    out.push(o); if (out.length >= 600) break;
  }
  return out;
}
export function restoreKept(room, list) {
  if (!Array.isArray(list)) return;
  for (const o of list.slice(0, 600)) {
    if (!o || !MOBS[o.t] || ![o.x, o.y, o.z].every(Number.isFinite)) continue;
    const m = spawnMob(room, o.t, o.x, o.y, o.z); if (!m) continue;
    m.keep = true; m.aux = o.a | 0; m.size = o.s > 0 && o.s < 1 ? o.s : 1; m.hp = Math.max(1, Math.min(m.max, o.hp | 0 || m.max));
    if (o.g > 0) m.grow = o.g; if (o.cd > 0) m.cd = o.cd;
    if (o.v) {
      Object.assign(m, { vil: String(o.v), homeKey: o.hk, slot: o.sl, home: [o.hx ?? o.x, o.hz ?? o.z], homeR: 24, homeKind: 'village' });
      if (o.u && typeof o.u === 'object') m.used = o.u; if (o.f && typeof o.f === 'object') m.friends = o.f; if (o.vc > 0) m.vcd = o.vc;
      if (o.hk !== undefined && o.sl !== undefined) { const rec = ((room.homes ||= new Map()).get(o.hk) || (room.homes.set(o.hk, { ids: [], dead: [] }), room.homes.get(o.hk))); rec.ids[o.sl] = m.id; }
    }
  }
}

/* ---------- boats ---------- */
// The rider's game drives the boat (like their own walking); the server follows the rider and keeps boats nobody sits in afloat.
export function freeBoat(room, p) {
  if (!p || !p.boat) return;
  const b = room.boats.get(p.boat);
  if (b && b.rider === p.id) b.rider = 0;
  p.boat = 0;
  send(p.ws, { t: 'unride' });
}
export function syncBoat(room, p, yaw) {
  const b = room.boats.get(p.boat);
  if (!b || b.rider !== p.id) { p.boat = 0; send(p.ws, { t: 'unride' }); return; }
  b.x = p.x; b.z = p.z; b.y = p.y - 0.35; b.bw = Number.isFinite(yaw) ? yaw : b.bw; b.yaw = b.bw;
}
function tickBoats(room, dt) {
  for (const b of room.boats.values()) {
    if (b.rider) { const r = room.players.get(b.rider); if (!r || r.dead || r.boat !== b.id) { b.rider = 0; } else continue; }
    const cx = fl(b.x), cz = fl(b.z);
    let cy = fl(b.y + 0.3), wet = false;
    for (let yy = fl(b.y + 1.3); yy >= fl(b.y - 1.3); yy--) if (isWater(blockAt(room, cx, yy, cz, false))) { cy = yy; wet = true; break; } // (it floats on the water near it, not only the water at one exact height: that made it bounce)
    if (wet) { // afloat: ride the water's surface and drift with a current
      while (isWater(blockAt(room, cx, cy + 1, cz, false))) cy++;
      const top = cy + waterHeight(blockAt(room, cx, cy, cz, false)) - 0.2;
      b.y += (top - b.y) * Math.min(1, 2.5 * dt);
      const [fx, fz] = flowDir((x, y, z) => blockAt(room, x, y, z, false), cx, cy, cz);
      if (fx || fz) { const nx = b.x + fx * 1.2 * dt, nz = b.z + fz * 1.2 * dt; if (!boxHitsSolid(room, nx, b.y, nz, 1.2, 0.5)) { b.x = nx; b.z = nz; } }
    } else if (!boxHitsSolid(room, b.x, b.y - 0.2, b.z, 1.2, 0.3)) b.y -= 8 * dt; // out of the water: it falls to the ground
    if (b.y < -20) room.boats.delete(b.id);
  }
}


// Underworld helpers. findLava: the nearest lava cell (within R blocks, around the creature's height) as [x, z]. aheadLava: is the cell a step ahead lava (so a lurking hopper stays in its pool)?
const inLavaNow = (room, m) => isLava(blockAt(room, fl(m.x), fl(m.y + 0.3), fl(m.z), false)) || isLava(blockAt(room, fl(m.x), fl(m.y - 0.3), fl(m.z), false)); // (it floats on the surface, so it is in the lava when the lava is at its feet too)
function findLava(room, m, R) {
  const bx = fl(m.x), bz = fl(m.z), by = fl(m.y);
  for (let r = 1; r <= R; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    for (let dy = 1; dy >= -3; dy--) if (isLava(blockAt(room, bx + dx, by + dy, bz + dz, false)) && blockAt(room, bx + dx, by + dy + 1, bz + dz, false) === 0) return [bx + dx, bz + dz];
  }
  return null;
}
const aheadLava = (room, m, nx, nz) => isLava(blockAt(room, fl(m.x + nx * 1.1), fl(m.y + 0.3), fl(m.z + nz * 1.1), false));
// A creature that must not walk off a ledge or into lava (a basalt golem): true when the ground a step ahead is lava or more than two blocks down.
function edgeAhead(room, m) {
  const d = Math.hypot(m.wx, m.wz); if (d < 0.05) return false;
  const ax = m.x + (m.wx / d) * 1.3, az = m.z + (m.wz / d) * 1.3;
  for (let dy = 0; dy >= -2; dy--) { const b = blockAt(room, fl(ax), fl(m.y + dy - 0.1), fl(az), false); if (isLava(b)) return true; if (b === -1 || isSolid(b)) return false; }
  return true;
}
function idleHopper(room, m, def, dt) { // with nobody near it stays in its pool (or swims back to one) and now and then drifts a little
  const inLava = inLavaNow(room, m);
  m.airT = Math.max(0, m.airT - dt); m.leapT -= dt;
  if (m.hs === 'air') { if (m.airT <= 0 && (m.ground || inLava)) m.hs = inLava ? 'lurk' : 'retreat'; return; }
  if (!inLava) { m.hs = 'retreat'; m.home2 = m.home2 || findLava(room, m, 14); if (m.home2) steer(m, m.home2[0] + 0.5 - m.x, m.home2[1] + 0.5 - m.z, def.speed * 1.3, dt); else stop(m); return; }
  m.hs = 'lurk'; m.home2 = null; m.aiT -= dt;
  if (m.aiT <= 0) { const a = rnd() * 6.2832; m.dx = Math.cos(a); m.dz = Math.sin(a); m.moving = rnd() < 0.4 && aheadLava(room, m, m.dx, m.dz); m.aiT = 2 + rnd() * 3; }
  if (m.moving && aheadLava(room, m, m.dx, m.dz)) steer(m, m.dx, m.dz, def.speed * 0.4, dt); else { m.moving = false; stop(m); }
}
// A latched leech rides on its victim and drains one heart's worth of health each second.
function tickLeech(room, m, dt) {
  const p = room.players.get(m.latch), eyeWet = p && isWater(blockAt(room, fl(p.x), fl(p.y + 0.5), fl(p.z), false)), burning = p && isFire(blockAt(room, fl(p.x), fl(p.y + 0.5), fl(p.z), false));
  m.hurtT = Math.max(0, m.hurtT - dt); m.swing = Math.max(0, m.swing - dt);
  if (!p || p.dead || room.mode === 'creative' || eyeWet || burning || (m.latchT += dt) > 12) { m.latch = 0; m.vy = 4; m.ground = false; if (p) m.x = p.x, m.z = p.z; return; }
  const a = p.yaw + m.off;
  m.x = p.x + Math.cos(a) * 0.32; m.z = p.z + Math.sin(a) * 0.32; m.y = p.y + 0.55 + 0.35 * Math.sin(m.off * 3); m.vx = m.vz = m.vy = 0; m.yaw = p.yaw;
  if ((m.drainT += dt) >= 1) { m.drainT = 0; if (damagePlayer(room, p, 1, { kind: 'leech', name: MOBS.soot_leech.name }, null, true)) m.hp = Math.min(6, m.hp + 1); }
}
function think(room, m, dt, night) {
  const def = MOBS[m.type];
  if (m.tame) return thinkPet(room, m, dt);
  m.hurtT = Math.max(0, m.hurtT - dt); m.atkT = Math.max(0, m.atkT - dt); m.shootT = Math.max(0, m.shootT - dt); m.swing = Math.max(0, m.swing - dt);
  m.biasT = Math.max(0, m.biasT - dt); m.anger = Math.max(0, m.anger - dt);
  if (def.burns) {
    const sun = !night && exposedToSky(room, fl(m.x), fl(m.y + 1), fl(m.z)) && !isWater(blockAt(room, fl(m.x), fl(m.y + 0.3), fl(m.z), false));
    m.burn = sun;
    if (sun && (m.burnT += dt) >= 1) { m.burnT = 0; hurtMob(room, m, 1, null, null); if (!room.mobs.has(m.id)) return; }
  }
  if (m.type === 'pirate') return thinkPirate(room, m, dt);
  if (m.type === 'villager') return thinkVillager(room, m, dt);
  if (m.type === 'defender') return thinkDefender(room, m, dt);
  if (m.fleeT > 0) { // passive animals bolt away from whatever hurt them
    m.fleeT -= dt;
    steer(m, m.x - (m.fromX ?? m.x - 1), m.z - (m.fromZ ?? m.z), def.speed * 2, dt);
    return;
  }
  if (m.love > 0 && loveStep(room, m, dt)) return;
  if (isBaby(m) && def.kind === 'passive' && babyStep(room, m, dt)) return;
  let tgt = null;
  if (def.kind === 'hostile') tgt = nearestPlayer(room, m, def.sight);
  else if (def.kind === 'neutral' && m.anger > 0) tgt = room.players.get(m.angerBy) || null;
  if (tgt && (tgt.dead || room.mode === 'creative')) tgt = null;
  if (m.type === 'boomer') { // a creeper only notices you with a clear line of sight; it keeps hunting for a couple of seconds after losing you, then gives up
    m.seenT = Math.max(0, (m.seenT || 0) - dt);
    if (tgt) { if (lineClear(room, [m.x, m.y + 1.4, m.z], [tgt.x, tgt.y + 1.5, tgt.z], true)) { m.seenT = 2.5; m.seenBy = tgt.id; } else if (!(m.seenT > 0 && m.seenBy === tgt.id)) tgt = null; }
  }
  if (m.type === 'spider' && !night && !m.anger && !(tgt && tgt.hurtSpiderUntil > Date.now())) tgt = null; // calm in daylight unless provoked
  if (!tgt) {
    if (m.type === 'magma_hopper') return idleHopper(room, m, def, dt);
    m.fuse = Math.max(0, m.fuse - dt); m.lit = false;
    wander(m, def, dt, def.speed * (def.kind === 'hostile' ? 0.45 : 0.6));
    if (def.hop) { m.hopT -= dt; if (m.moving && m.ground && m.hopT <= 0) { m.vy = m.type === 'slime' ? 6 : 5; m.hopT = m.type === 'slime' ? 1.6 : 0.5; } if (!m.moving) stop(m); }
    return;
  }
  const dx = tgt.x - m.x, dz = tgt.z - m.z, dy = tgt.y - m.y, dist = Math.hypot(dx, dz), nx = dx / (dist || 1), nz = dz / (dist || 1);
  const kb = [nx * 5.5, 4.5, nz * 5.5];
  const hit = (dmg) => { if (damagePlayer(room, tgt, dmg, { kind: 'mob', name: def.name }, kb)) m.swing = 0.4; };
  switch (m.type === 'skeleton' && m.gear && m.gear.w ? 'zombie' : m.type) { // (a skeleton carrying a weapon fights like a zombie)
    case 'zombie':
    case 'wolf':
      if (dist > 0.9) steer(m, dx, dz, def.speed, dt); else { stop(m); face(m, dx, dz, dt); }
      if (dist < 1.6 && Math.abs(dy) < 1.7 && m.atkT <= 0) { hit(def.dmg + gearDmg(m.gear)); m.atkT = m.type === 'wolf' ? 0.9 : 1.0; }
      break;
    case 'spider':
      m.leapT -= dt;
      if (dist > 1.0) steer(m, dx, dz, def.speed, dt); else stop(m);
      if (dist < 4.5 && dist > 1.8 && m.ground && m.leapT <= 0) { m.vy = 6.5; m.vx = nx * 7; m.vz = nz * 7; m.leapT = 1.6; }
      if (dist < 1.9 && Math.abs(dy) < 1.4 && m.atkT <= 0) { hit(def.dmg); m.atkT = 1.0; }
      break;
    case 'slime': {
      const sz = m.size, reach = 0.55 * sz + 0.9;
      face(m, dx, dz, dt); m.hopT -= dt;
      if (m.ground && m.hopT <= 0) { m.vy = 5.5 + sz * 0.6; m.vx = nx * (2.2 + sz * 0.5); m.vz = nz * (2.2 + sz * 0.5); m.hopT = 0.9 + rnd() * 0.6; }
      stop(m);
      if (dist < reach && Math.abs(dy) < 0.55 * sz + 1 && m.atkT <= 0) { hit(sz); m.atkT = 0.8; }
      break;
    }
    case 'skeleton': {
      face(m, dx, dz, dt);
      if (dist > 15) steer(m, dx, dz, def.speed, dt);
      else if (dist < 6) steer(m, -dx, -dz, def.speed, dt);
      else { m.strafeT -= dt; if (m.strafeT <= 0) { m.strafe = -m.strafe; m.strafeT = 2 + rnd() * 2; } steer(m, -nz * m.strafe, nx * m.strafe, def.speed * 0.6, dt); face(m, dx, dz, dt); }
      m.arrowT -= dt;
      const from = [m.x, m.y + 1.55, m.z], to = [tgt.x, tgt.y + 1.1, tgt.z];
      if (m.arrowT <= 0 && dist < 22 && lineClear(room, from, to)) {
        const sp = 26, jx = (rnd() - 0.5) * 1.2, jz = (rnd() - 0.5) * 1.2, ex = to[0] + jx - from[0], ez = to[2] + jz - from[2], ey = to[1] + (rnd() - 0.5) * 0.9 - from[1];
        const t = Math.max(0.15, Math.hypot(ex, ez) / sp);
        spawnArrow(room, { kind: 'm', id: m.id, name: def.name }, from[0], from[1], from[2], ex / t, (ey + 0.5 * ARROW_G * t * t) / t, ez / t, 2 + rnd() * 2);
        m.arrowT = 1.6 + rnd() * 1.2; m.shootT = 0.5;
      }
      break;
    }
    case 'boomer':
      // It lights up when you come within two blocks, and keeps going until you are more than six blocks away (so backing off a little does not save you).
      if (dist <= 2) m.lit = true;
      if (dist > 6 || !lineClear(room, [m.x, m.y + 1.4, m.z], [tgt.x, tgt.y + 1.5, tgt.z], true)) { m.lit = false; m.fuse = 0; } // out of range or a wall between you: the fuse is off
      if (m.lit) { stop(m); face(m, dx, dz, dt); m.fuse += dt; }
      else { m.fuse = Math.max(0, m.fuse - dt * 2); if (dist < def.sight) steer(m, dx, dz, def.speed, dt); }
      if (m.fuse >= 1.5) { room.mobs.delete(m.id); explode(room, m.x, m.y + 0.8, m.z, 3.2, def.name); }
      break;
    case 'magma_hopper': { // lurks in lava; when you stand within reach of the shore it leaps out, hits hard and knocks you back, then slips back into the lava
      const inLava = inLavaNow(room, m), push = (n) => [nx * n, 4 + n * 0.4, nz * n];
      m.leapT -= dt; m.airT = Math.max(0, m.airT - dt);
      if (m.hs === 'air') {
        face(m, dx, dz, dt);
        if (dist < 1.6 && Math.abs(dy) < 2 && m.atkT <= 0 && damagePlayer(room, tgt, def.dmg, { kind: 'mob', name: def.name }, push(10))) { m.swing = 0.4; m.atkT = 1.3; }
        if (m.airT <= 0 && (m.ground || inLava)) { m.hs = inLava ? 'lurk' : 'ledge'; m.ledgeT = 2.6; }
      } else if (m.hs === 'ledge') { // out of the lava: it fights a few seconds, then heads back
        m.ledgeT -= dt;
        if (dist > 1.1) steer(m, dx, dz, def.speed * 1.2, dt); else { stop(m); face(m, dx, dz, dt); }
        if (dist < 1.7 && Math.abs(dy) < 1.8 && m.atkT <= 0 && damagePlayer(room, tgt, def.dmg, { kind: 'mob', name: def.name }, push(8))) { m.swing = 0.4; m.atkT = 1.2; }
        if (m.ledgeT <= 0) { m.hs = 'retreat'; m.home2 = null; }
      } else if (m.hs === 'retreat') {
        if (inLava) { m.hs = 'lurk'; m.leapT = 2.5; }
        else { m.home2 = m.home2 || findLava(room, m, 12); if (m.home2) steer(m, m.home2[0] + 0.5 - m.x, m.home2[1] + 0.5 - m.z, def.speed * 1.3, dt); else m.hs = 'ledge'; }
      } else { // lurking
        if (!inLava) m.hs = 'retreat';
        else {
          face(m, dx, dz, dt);
          if (dist > 3.5 && aheadLava(room, m, nx, nz)) steer(m, dx, dz, def.speed * 0.5, dt); else stop(m);
          if (m.leapT <= 0 && dist < 11 && dist > 2.2 && dy > -4 && dy < 3.5 && lineClear(room, [m.x, m.y + 0.8, m.z], [tgt.x, tgt.y + 1, tgt.z], true)) {
            m.hs = 'air'; m.airT = 0.3; m.leapT = 3.5; m.ground = false; m.vy = 6.5 + Math.min(4, dist * 0.35);
            const sp = Math.min(10, 3 + dist * 1.1); m.vx = nx * sp; m.vz = nz * sp; stop(m);
          }
        }
      }
      break;
    }
    case 'cinder_wisp': { // floats over the lava and keeps its distance, lobbing slow fireballs that land in an arc
      face(m, dx, dz, dt);
      m.strafeT -= dt; if (m.strafeT <= 0) { m.strafe = -m.strafe; m.strafeT = 2 + rnd() * 3; }
      if (dist < 9) steer(m, -dx, -dz, def.speed, dt); else if (dist > 17) steer(m, dx, dz, def.speed, dt); else steer(m, -nz * m.strafe, nx * m.strafe, def.speed * 0.6, dt);
      m.ty = Math.max(tgt.y + 3.2 + Math.sin(Date.now() / 900 + m.id) * 0.8, yMin(room.gen) + 20);
      m.arrowT -= dt;
      const from = [m.x, m.y + 0.5, m.z], to = [tgt.x, tgt.y + 0.9, tgt.z];
      if (m.arrowT <= 0 && dist < 26 && lineClear(room, from, to)) {
        const sp = FIREBALL.speed, ex = to[0] - from[0], ez = to[2] - from[2], ey = to[1] - from[1], t = Math.max(0.5, Math.hypot(ex, ez) / sp);
        spawnArrow(room, { kind: 'm', id: m.id, name: def.name }, from[0], from[1], from[2], ex / t, (ey + 0.5 * FIREBALL.gravity * t * t) / t, ez / t, FIREBALL.dmg, 4, 6);
        m.arrowT = 2.8 + rnd() * 1.8; m.shootT = 0.5;
      }
      break;
    }
    case 'basalt_golem': { // slow, huge and hard to push: it walks straight at you (never off a ledge or into lava) and slams
      face(m, dx, dz, dt);
      if (dist > 2.2) steer(m, dx, dz, def.speed, dt); else stop(m);
      if (dist < 2.7 && Math.abs(dy) < 2.4 && m.atkT <= 0 && damagePlayer(room, tgt, def.dmg, { kind: 'mob', name: def.name }, [nx * 10, 6.5, nz * 10])) { m.swing = 0.5; m.atkT = 2.2; }
      break;
    }
    case 'soot_leech': { // a fast little crawler: when it reaches you it latches on and drains you until it is killed, you reach water or flames, or it has had its fill
      if (dist > 0.6) steer(m, dx, dz, def.speed, dt); else stop(m);
      if (dist < 0.9 && Math.abs(dy) < 1.5) { m.latch = tgt.id; m.latchT = 0; m.drainT = 0.6; m.off = rnd() * 6.28; m.ground = true; }
      break;
    }
    default:
      wander(m, def, dt, def.speed);
  }
}

function move(room, m, dt) {
  const { w, h } = mobDims(m.type, m.size), def = MOBS[m.type];
  const a = Math.min(1, (m.ground ? 10 : 1.5) * dt);
  if (!(def.hop && !m.ground)) { m.vx += (m.wx - m.vx) * a; m.vz += (m.wz - m.vz) * a; }
  if (def.hover) { const k = Math.min(1, 2 * dt); m.vx += (m.wx - m.vx) * k; m.vz += (m.wz - m.vz) * k; }
  const cell0 = blockAt(room, fl(m.x), fl(m.y + 0.3), fl(m.z), false), wet = isWater(cell0) || (def.lava && isLava(cell0));
  if (def.edgeSafe && m.ground && edgeAhead(room, m)) { m.wx = 0; m.wz = 0; m.vx *= 0.5; m.vz *= 0.5; }
  if (def.hover) m.vy += ((m.ty - m.y) * 3 - m.vy * 2) * dt; // a wisp floats toward its height instead of falling
  else if (wet) m.vy = Math.min(def.lava ? 1.6 : 2.2, m.vy + 14 * dt); else m.vy = Math.max(-40, m.vy - 26 * dt);
  if (m.type === 'chicken' && m.vy < -2) m.vy = -2;
  let blocked = false;
  const stepUp = (tx, tz) => { if (!m.ground) return false; for (let dy = 0.125; dy <= 0.6; dy += 0.125) if (!boxHitsSolid(room, tx, m.y + dy, tz, w, h)) { m.y += dy; return true; } return false; }; // walk up onto a snow or sand layer
  const nx = m.x + m.vx * dt; if (boxHitsSolid(room, nx, m.y, m.z, w, h) && !stepUp(nx, m.z)) { m.vx = 0; blocked = true; } else m.x = nx;
  const nz = m.z + m.vz * dt; if (boxHitsSolid(room, m.x, m.y, nz, w, h) && !stepUp(m.x, nz)) { m.vz = 0; blocked = true; } else m.z = nz;
  const ny = m.y + m.vy * dt;
  if (boxHitsSolid(room, m.x, ny, m.z, w, h)) { if (m.vy < 0) { m.ground = true; m.y = floorY(room, m.x, ny, m.z, w); } m.vy = 0; } else { m.y = ny; m.ground = false; }
  const moving = Math.abs(m.wx) + Math.abs(m.wz) > 0.1;
  if (blocked && moving && !def.hop) {
    if (m.ground) m.vy = 8.6; // hop up a one-block step
    if ((m.blockedT += dt) > 1.2) { m.bias = (rnd() < 0.5 ? 1 : -1) * 1.5; m.biasT = 1.2; m.blockedT = 0; m.aiT = 0; }
  } else m.blockedT = 0;
  if (m.y < yMin(room.gen) - 20) room.mobs.delete(m.id);
}

/* ---------- spawning ---------- */
const weigh = (list) => { let t = list.reduce((s, [, w]) => s + w, 0) * rnd(); for (const [v, w] of list) if ((t -= w) <= 0) return v; return list[0][0]; };
const open = (b) => b === 0 || isPlant(b); // grass and flowers do not get in a creature's way
function spawnPassive(room, p) {
  const a = rnd() * 6.2832, d = 20 + rnd() * 24, x = fl(p.x + Math.cos(a) * d), z = fl(p.z + Math.sin(a) * d), { h, k } = column(x, z, room.seed, room.gen);
  if (h <= seaOf(room.gen) + 1 || k === 1) return;
  const ground = blockAt(room, x, h, z, false), lay = blockAt(room, x, h + 1, z, false);
  if (ground <= 0 || isLava(ground) || !(open(lay) || isLayer(lay)) || !open(blockAt(room, x, h + 2, z, false))) return;
  let type;
  if (room.gen >= 7) { // by biome: plains hold herds, the taiga wolves, the tundra rabbits and the odd wolf
    const bio = biomeKind(x + 0.5, z + 0.5, room.seed, room.gen);
    type = bio === 4 ? weigh([['cow', 3], ['sheep', 3], ['pig', 2], ['chicken', 2], ['rabbit', 2], ['wolf', 0.08]])
      : bio === 2 ? weigh([['wolf', 3], ['rabbit', 2], ['sheep', 0.7]])
      : bio === 3 ? weigh([['rabbit', 3], ['wolf', 0.5]])
      : weigh([['pig', 3], ['cow', 2], ['sheep', 2], ['chicken', 2], ['rabbit', 2], ['wolf', 0.9]]);
  } else type = k === 2 ? (rnd() < 0.5 ? 'wolf' : 'rabbit') : weigh([['pig', 3], ['cow', 3], ['sheep', 3], ['chicken', 2], ['rabbit', 2], ['wolf', 0.25]]);
  for (let i = 0, n = type === 'wolf' ? 2 + ((rnd() * 3) | 0) : 2 + ((rnd() * 3) | 0); i < n; i++) {
    const bx = x + ((rnd() * 5) | 0) - 2, bz = z + ((rnd() * 5) | 0) - 2, c = column(bx, bz, room.seed, room.gen), g = blockAt(room, bx, c.h, bz, false), l = blockAt(room, bx, c.h + 1, bz, false);
    if (c.h > seaOf(room.gen) + 1 && g > 0 && !isLava(g) && (open(l) || isLayer(l)) && open(blockAt(room, bx, c.h + 2, bz, false))) spawnMob(room, type, bx + 0.5, c.h + 1.01 + (isLayer(l) ? blockHeight(l) : 0), bz + 0.5);
  }
}
/* ---------- the Underworld: its four creatures ---------- */
const uwGround = (room, x, z) => { // the generated ground of a column, as long as nobody has changed it: its top y when two open cells stand over it, else null
  const f = uwFloor(x, z, room.seed, room.gen >= 16), g = blockAt(room, x, f, z, false);
  if (f <= UW_LAVA || g <= 0 || !isSolid(g) || blockAt(room, x, f + 1, z, false) !== 0 && !isFire(blockAt(room, x, f + 1, z, false)) || blockAt(room, x, f + 2, z, false) !== 0 || blockAt(room, x, f + 3, z, false) !== 0) return null;
  return f;
};
function spawnUnderworld(room, p) {
  const type = weigh([['magma_hopper', 3], ['cinder_wisp', 3], ['basalt_golem', 1.5], ['soot_leech', 3]]);
  for (let tries = 0, max = type === 'soot_leech' ? 40 : 12; tries < max; tries++) {
    const a = rnd() * 6.2832, d = 15 + rnd() * 22, x = fl(p.x + Math.cos(a) * d), z = fl(p.z + Math.sin(a) * d);
    if (Math.abs(p.y - UW_LAVA) > 60) return; // (the player is up in a cave or deep in the rock: the open Underworld is too far away to matter)
    const tooClose = [...room.players.values()].some((q) => Math.hypot(q.x - x, q.z - z) < 10 && Math.abs(q.y - p.y) < 12);
    if (tooClose) continue;
    const f = uwFloor(x, z, room.seed, room.gen >= 16);
    if (type === 'magma_hopper') { // in a lava pool or sea right beside a ledge
      if (f >= UW_LAVA || blockAt(room, x, UW_LAVA, z, false) !== BL.LAVA || blockAt(room, x, UW_LAVA + 1, z, false) !== 0) continue;
      let shore = false;
      for (let dz = -3; dz <= 3 && !shore; dz++) for (let dx = -3; dx <= 3; dx++) if (uwFloor(x + dx, z + dz, room.seed, room.gen >= 16) > UW_LAVA) { shore = true; break; }
      if (!shore) continue;
      spawnMob(room, type, x + 0.5, UW_LAVA + 0.4, z + 0.5); return;
    }
    if (type === 'cinder_wisp') { // over open lava, well away from the shore
      if (f >= UW_LAVA - 4 || blockAt(room, x, UW_LAVA, z, false) !== BL.LAVA) continue;
      const y = UW_LAVA + 4 + rnd() * 5; if (blockAt(room, x, fl(y), z, false) !== 0 || blockAt(room, x, fl(y) + 1, z, false) !== 0) continue;
      const m = spawnMob(room, type, x + 0.5, y, z + 0.5); m.ty = y; return;
    }
    if (type === 'basalt_golem') { // standing on solid ground (bridges and islands: anywhere with room for its height)
      const g = uwGround(room, x, z); if (g === null) continue;
      let room4 = true; for (let dy = 1; dy <= 4 && room4; dy++) if (blockAt(room, x, g + dy, z, false) !== 0) room4 = false;
      if (!room4) continue;
      spawnMob(room, type, x + 0.5, g + 1.01, z + 0.5); return;
    }
    // soot leeches come in small packs out of cracked magma
    const g = uwGround(room, x, z); if (g === null) continue; if (blockAt(room, x, g, z, false) !== BL.MAGMA) continue;
    for (let i = 0, n = 3 + ((rnd() * 3) | 0); i < n; i++) spawnMob(room, 'soot_leech', x + 0.5 + (rnd() - 0.5) * 1.6, g + 1.02, z + 0.5 + (rnd() - 0.5) * 1.6);
    return;
  }
}
// Hostile creatures need darkness. At night anywhere outside a torch's glow will do; by day only the dark parts of caves count
// (covered by several blocks of rock and with no torch or lava close by). Creepers (boomers) are the exception, but only just: by day they are very rare (and rarer in dark caves than at night).
function glowNear(room, x, y, z) { // a torch or lava within 7 blocks lights the place up
  for (let dy = -3; dy <= 3; dy++) for (let dz = -7; dz <= 7; dz++) for (let dx = -7; dx <= 7; dx++) {
    const b = blockAt(room, x + dx, y + dy, z + dz, false);
    if ((b >= 31 && b <= 35) || isLava(b)) return true;
  }
  return false;
}
function deepDark(room, x, y, z) { // roofed by at least 4 blocks of solid material
  let roof = 0;
  for (let yy = y + 2; yy < CH; yy++) { const b = blockAt(room, x, yy, z, false); if (b > 0 && isSolid(b)) { if (++roof >= 4) return true; } else if (b === -1) return false; }
  return false;
}
function underTreeCanopy(room, x, y, z) { // leaves above or just beside the spawn point count as tree cover
  for (let yy = y + 2; yy <= Math.min(CH - 1, y + 10); yy++) {
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if (isLeaf(blockAt(room, x + dx, yy, z + dz, false))) return true;
    }
  }
  return false;
}
function spawnHostile(room, p, night) {
  for (let tries = 0; tries < 8; tries++) {
    const a = rnd() * 6.2832, d = 16 + rnd() * 22, x = fl(p.x + Math.cos(a) * d), z = fl(p.z + Math.sin(a) * d);
    let y = fl(p.y) + ((rnd() * 24) | 0) - 14;
    y = Math.max(4, Math.min(CH - 4, y));
    for (let s = 0; s < 14; s++, y--) { // walk down to a floor
      const here = blockAt(room, x, y, z, false), below = blockAt(room, x, y - 1, z, false);
      if (here === -1) break;
      if (open(here) && below > 0 && !isPlant(below) && !isWater(below) && !isLava(below) && open(blockAt(room, x, y + 1, z, false))) {
        const sky = exposedToSky(room, x, y, z);
        if (!night && underTreeCanopy(room, x, y, z)) break; // daylight hostiles never spawn beneath tree leaves
        const tooClose = [...room.players.values()].some((q) => Math.hypot(q.x - x, q.z - z) < 12 && Math.abs(q.y - y) < 12);
        if (tooClose) break;
        const dark = night ? !glowNear(room, x, y, z) : deepDark(room, x, y, z) && !glowNear(room, x, y, z);
        const list = dark ? [['zombie', 5], ['skeleton', 4], ['spider', 3], ['boomer', night ? 1.5 : 0.4], ['slime', !sky && y < seaOf(room.gen) + 20 ? 2 : 0]] : [['boomer', 1]];
        if (!dark && night) break; // lit-up ground at night stays safe, even from creepers
        if (!dark && rnd() > 0.012) break; // a boomer on open daytime ground is very rare now: about one try in eighty spawns one
        const type = weigh(list);
        spawnMob(room, type, x + 0.5, y + 0.01, z + 0.5, { size: type === 'slime' ? 1 + ((rnd() * 3) | 0) : 1 });
        return;
      }
    }
  }
}
function spawnTick(room, night) {
  const ps = [...room.players.values()].filter((p) => !p.dead);
  if (!ps.length) return;
  let pas = 0, hos = 0;
  let fish = 0, birds = 0, uhos = 0;
  for (const m of room.mobs.values()) { if (m.tame || m.keep || m.shipId || m.home || m.raid || m.type === 'pirate') continue; if (MOBS[m.type].uw) { uhos++; continue; } MOBS[m.type].swim ? fish++ : MOBS[m.type].fly ? birds++ : MOBS[m.type].kind === 'hostile' ? hos++ : pas++; }
  if (room.flocks) { const used = new Set(); for (const m of room.mobs.values()) if (m.flock) used.add(m.flock); for (const id of [...room.flocks.keys()]) if (!used.has(id)) room.flocks.delete(id); } // empty flocks are forgotten
  for (const p of ps) {
    if (room.gen >= 15 && p.y < -2) { if (uhos < 6 + 3 * ps.length && rnd() < 0.7) spawnUnderworld(room, p); continue; } // down in the Underworld only its own four creatures spawn: no animals, birds, fish, zombies or skeletons
    if (fish < 8 + 8 * ps.length && rnd() < 0.5) spawnFish(room, p);
    if (birds < 5 + 4 * ps.length && rnd() < 0.4) spawnBirds(room, p);
    if (pas < 6 + 3 * ps.length && rnd() < 0.5) spawnPassive(room, p);
    if (hos < 8 + 4 * ps.length && rnd() < 0.7) spawnHostile(room, p, night);
    if (rnd() < 0.002) trySpawnPirateShip(room, p); // stray pirate ships are rarer than they were: about one every ten minutes or so of sailing near deep water
  }
}

/* ---------- per-tick driver ---------- */
export function tickEnts(room, dt) {
  if (room.drops && room.drops.length) for (const [x, y, z, id] of room.drops.splice(0)) spawnItem(room, mk(id, 1), x + 0.5, y + 0.5, z + 0.5, [(rnd() - 0.5) * 1.2, 2.2, (rnd() - 0.5) * 1.2], 0.4);
  room.tickN = (room.tickN || 0) + 1;
  const night = isNight(room), ps = [...room.players.values()];
  if (!ps.length) return;
  room.spawnT = (room.spawnT || 0) - dt;
  if (room.spawnT <= 0) { room.spawnT = 2; spawnTick(room, night); }
  for (const m of [...room.mobs.values()]) {
    if (m.shipId) continue; // a pirate is moved with its ship (see ships.js)
    let near = 1e9, seen = 1e9; // near: blocks to the closest player; seen: how many times a player's view distance it is from the closest one (1 = right at the edge of what they see)
    for (const p of ps) { const dd = Math.hypot(p.x - m.x, p.z - m.z); if (dd < near) near = dd; const sv = dd / viewOf(p); if (sv < seen) seen = sv; }
    if (MOBS[m.type].fly) { // a bird is only kept while somebody can see its spot: past the edge of everyone's view distance it is gone (it never hangs frozen in the air)
      if (!m.tame && seen > 1.04) { room.mobs.delete(m.id); continue; }
      thinkBird(room, m, dt); continue;
    }
    if (!m.tame && !m.keep && (near > 100 || (MOBS[m.type].kind === 'hostile' && !m.raid && near > 56 && rnd() < 0.01))) { room.mobs.delete(m.id); continue; } // (a kept mob is never despawned: bred, born, fed or touched animals, and every villager)
    if (m.keep || m.love > 0 || m.cd > 0 || m.grow !== undefined) tickBreedState(room, m, dt);
    if (near > 72 && !m.tame) continue; // too far from anyone to bother simulating
    if (MOBS[m.type].swim) { thinkFish(room, m, dt); if (room.mobs.has(m.id)) (m.wet ? moveFish : move)(room, m, dt); continue; }
    if (m.latch) { tickLeech(room, m, dt); continue; } // (a latched leech rides on its victim and does not think or move on its own)
    think(room, m, dt, night);
    if (!MOBS[m.type].fireproof) {
      if (isLava(blockAt(room, fl(m.x), fl(m.y + 0.2), fl(m.z), false)) && (m.lavaT = (m.lavaT || 0) + dt) >= 0.5) { m.lavaT = 0; hurtMob(room, m, 4, null); if (!room.mobs.has(m.id)) continue; }
      if (isFire(blockAt(room, fl(m.x), fl(m.y + 0.2), fl(m.z), false)) && (m.fireT = (m.fireT || 0) + dt) >= 0.5) { m.fireT = 0; hurtMob(room, m, 2, null); if (!room.mobs.has(m.id)) continue; } // standing in a flame hurts every creature that is not made for it
    }
    if (room.mobs.has(m.id)) move(room, m, dt);
  }
  tickShips(room, dt); tickItems(room, dt); tickArrows(room, dt); tickBoats(room, dt);
  for (const [key, c] of room.containers) {
    if (c.t !== 'furnace') continue;
    const changed = tickFurnace(c, dt);
    if (changed) { const [fx, , fz] = key.split(',').map(Number); touchClaim(room, fx, fz); }
    for (const p of ps) if (p.win.key === key) { if (changed) p.dirtyInv = true; else if (room.tickN % 5 === 0 && (c.burn > 0 || c.cook > 0)) p.dirtyProg = true; }
  }
}

// What one player gets to see: entities within 80 blocks.
export function entsFor(room, p) {
  const m = [], i = [], a = [], f = [], b = [], inRange = (e) => (e.x - p.x) ** 2 + (e.z - p.z) ** 2 < 6400, rB = viewOf(p) ** 2;
  for (const e of room.mobs.values()) if (MOBS[e.type].fly || e.shipId ? (e.x - p.x) ** 2 + (e.z - p.z) ** 2 < rB : (e.x - p.x) ** 2 + (e.z - p.z) ** 2 < 5184) { // (birds and a ship's crew: as far as the player can see; everything else: only as far as it is still being simulated, so nothing is ever sent frozen)
    m.push([e.id, MOB_TYPES.indexOf(e.type), r2(e.x), r2(e.y), r2(e.z), r2(e.yaw), Math.ceil(e.hp),
      (e.hurtT > 0 ? 1 : 0) | (e.burn ? 2 : 0) | (e.fuse > 0 ? 4 : 0) | (e.shootT > 0 ? 8 : 0) | (e.swing > 0 ? 16 : 0) | (e.ground ? 32 : 0) | (e.fleeT > 0 ? 64 : 0) | (e.wet === false ? 128 : 0) | (e.tame ? 256 : 0) | (e.sit ? 512 : 0) | (e.anger > 0 && e.type === 'wolf' ? 1024 : 0) | (e.shipId && e.moving ? 2048 : 0) | (e.type === 'pirate' && !e.shipId ? 4096 : 0) | (e.latch ? 8192 : 0) | (e.hs === 'air' ? 16384 : 0) | (e.hs === 'lurk' && e.type === 'magma_hopper' ? 32768 : 0),
      e.size, e.aux, r2(e.fuse), e.gear ? gearPacket(e.gear) : 0]);
  }
  for (const e of room.items.values()) if (inRange(e)) i.push([e.id, e.st.id, e.st.n, r2(e.x), r2(e.y), r2(e.z)]);
  const rA = Math.max(80, (p.viewR || 0) + 16) ** 2;
  for (const e of room.arrows.values()) if ((e.x - p.x) ** 2 + (e.z - p.z) ** 2 < rA) a.push([e.id, r2(e.x), r2(e.y), r2(e.z), r2(e.vx), r2(e.vy), r2(e.vz), e.ball | 0]);
  if (room.fall) for (const e of room.fall.values()) if (inRange(e)) f.push([e.id, e.b, r2(e.x), r2(e.y), r2(e.z), r2(e.vy)]);
  for (const e of room.boats.values()) if (inRange(e)) b.push([e.id, e.kind, r2(e.x), r2(e.y), r2(e.z), r2(e.bw), e.rider]);
  return { t: 'ents', m, i, a, f, b, s: shipsMsg(room, p) };
}
