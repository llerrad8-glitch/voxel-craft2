// The free-roaming people of generation 13: pirates on land (the garrison of an outpost, a landing party from a ship, a raider), villagers who trade and run from danger,
// and village defenders, who only fight when somebody hurts a villager or a defender (or when pirates and monsters come near).
// (A pirate that is still aboard a ship is moved with its ship: see tickCrew in ships.js. Jumping off the ship turns it into one of these: see freePirate.)
import { MOBS } from '../public/shared/mobs.js';
import { I, GUNS } from '../public/shared/items.js';
import { lineClear } from './world.js';
import { broadcast } from './net.js';
import { damagePlayer } from './survival.js';
import { spawnArrow, hurtMob, steer, face, stop, wander, nearestPlayer, spawnMob } from './ents.js';
import { restock, restockOne } from './trades.js';
import { onBirth } from './vgrow.js';
import { BREED, BABY_SIZE, VILLAGER_JOBS } from '../public/shared/mobs.js';

const rnd = Math.random, r2 = (v) => Math.round(v * 100) / 100;
const ENEMY = new Set(['pirate', 'zombie', 'skeleton', 'spider', 'boomer']);

// One shot from a pirate's pistol (aux 1) or shotgun (aux 2). The pistol's spread is about two thirds of what it used to be (the pirates aim a little better); the shotgun
// fires a fan of nine pellets that die quickly, and like a player's shell only the first five that hit count.
export function pirateShot(room, m, from, to, shipId = 0) {
  const def = MOBS.pirate, owner = { kind: 'm', id: m.id, name: def.name }, hd = Math.hypot(to[0] - from[0], to[2] - from[2]);
  if (m.aux === 2) {
    const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2], len = Math.hypot(dx, dy, dz) || 1, u = [dx / len, dy / len, dz / len], sp = GUNS[I.SHOTGUN].speed, shotId = `m${m.id}:${++room.entId}`;
    for (let i = 0; i < 9; i++) {
      const w = [u[0] + (rnd() - 0.5) * 0.12, u[1] + (rnd() - 0.5) * 0.12 + 0.01, u[2] + (rnd() - 0.5) * 0.12], l = Math.hypot(...w);
      const a = spawnArrow(room, owner, from[0] + u[0], from[1] + u[1], from[2] + u[2], (w[0] / l) * sp, (w[1] / l) * sp, (w[2] / l) * sp, 2, true, 0.6, shotId); if (a) a.from = shipId;
    }
    broadcast(room, { t: 'fx', k: 'shot', x: r2(from[0]), y: r2(from[1]), z: r2(from[2]), dx: r2(u[0]), dy: r2(u[1]), dz: r2(u[2]), big: 1 });
    m.arrowT = 4.5 + rnd() * 2; m.shootT = 0.5; return;
  }
  const sp = GUNS[I.FLINTLOCK].speed * 0.85, ex = to[0] - from[0] + (rnd() - 0.5) * (0.8 + hd * 0.28), ey = to[1] - from[1] + (rnd() - 0.5) * (0.5 + hd * 0.13) + hd * 0.02, ez = to[2] - from[2] + (rnd() - 0.5) * (0.8 + hd * 0.28), len = Math.hypot(ex, ey, ez);
  const a = spawnArrow(room, owner, from[0] + ex / len, from[1] + ey / len, from[2] + ez / len, (ex / len) * sp, (ey / len) * sp, (ez / len) * sp, 6, true); if (a) a.from = shipId;
  broadcast(room, { t: 'fx', k: 'shot', x: r2(from[0]), y: r2(from[1]), z: r2(from[2]), dx: r2(ex / len), dy: r2(ey / len), dz: r2(ez / len) });
  m.arrowT = 3 + rnd() * 2; m.shootT = 0.5;
}

// A pirate leaves its ship (or its post) for good: from now on it thinks for itself. dir: the way it jumps, a unit vector in the ground plane.
export function freePirate(m, dir, opts = {}) {
  delete m.shipId; m.lookout = false; m.gx = m.gz = null; m.moving = false; m.ground = false; m.wx = m.wz = 0;
  m.vx = dir[0] * 5; m.vz = dir[1] * 5; m.vy = 6.5;
  Object.assign(m, opts);
}

const hurtTarget = (room, m, tgt, kind, dmg, kb) => {
  if (kind === 'p') return damagePlayer(room, tgt, dmg, { kind: 'mob', name: MOBS[m.type].name }, kb);
  hurtMob(room, tgt, dmg, null, kb); if (tgt.type === 'villager') { tgt.fleeT = 3; tgt.fromX = m.x; tgt.fromZ = m.z; } return true;
};

export function thinkPirate(room, m, dt) {
  const def = MOBS.pirate;
  let tgt = null, kind = '', bd = 1e9;
  const pl = m.goalP && room.players.get(m.goalP); // a landing party runs for the player it came for, however far
  if (pl && !pl.dead && room.mode !== 'creative' && Math.hypot(pl.x - m.x, pl.z - m.z) < 110) { tgt = pl; kind = 'p'; bd = (pl.x - m.x) ** 2 + (pl.z - m.z) ** 2; }
  else { const p = nearestPlayer(room, m, m.chase ? 48 : def.sight); if (p) { tgt = p; kind = 'p'; bd = (p.x - m.x) ** 2 + (p.z - m.z) ** 2; } }
  if (m.raid) for (const o of room.mobs.values()) { // raiders go for the people of the village too
    if (o.type !== 'villager' && o.type !== 'defender') continue;
    const d = (o.x - m.x) ** 2 + (o.z - m.z) ** 2 + (o.y - m.y) ** 2 * 0.5; if (d < 30 * 30 && d < bd) { bd = d; tgt = o; kind = 'm'; }
  }
  m.chase = !!tgt;
  if (!tgt) {
    if (m.perch) { stop(m); return; }
    if (m.goal) { const dx = m.goal[0] - m.x, dz = m.goal[1] - m.z; if (Math.hypot(dx, dz) > 4) { steer(m, dx, dz, def.speed, dt); return; } } // a raider with nobody in sight heads for the village
    wander(m, def, dt, def.speed * 0.45); return;
  }
  const dx = tgt.x - m.x, dz = tgt.z - m.z, dy = tgt.y - m.y, dist = Math.hypot(dx, dz), nx = dx / (dist || 1), nz = dz / (dist || 1), kb = [nx * 5.5, 4.5, nz * 5.5];
  const from = [m.x, m.y + 1.5, m.z], to = [tgt.x, tgt.y + 1.1, tgt.z];
  m.losT = (m.losT || 0) - dt; if (m.losT <= 0) { m.losT = 0.35; m.los = dist < 40 && lineClear(room, from, to); }
  if (m.aux === 0) { // a sword: runs straight at its target
    if (m.perch) m.perch = null;
    if (dist > 0.9) steer(m, dx, dz, def.speed * 1.1, dt); else { stop(m); face(m, dx, dz, dt); }
    if (dist < 1.9 && Math.abs(dy) < 1.8 && m.atkT <= 0) { if (hurtTarget(room, m, tgt, kind, def.dmg, kb) !== false) m.swing = 0.4; m.atkT = 1.0; }
    return;
  }
  const range = m.aux === 2 ? 18 : 32, lo = m.aux === 2 ? 4 : 8, hi = m.aux === 2 ? 10 : 18;
  face(m, dx, dz, dt); m.arrowT -= dt;
  if (m.perch) { // a lookout holds its post while it can see you, and comes down when it has lost you for a while
    if (m.los && dist < range + 8) m.noLos = 0; else if ((m.noLos = (m.noLos || 0) + dt) > 6) m.perch = null;
    stop(m);
  } else if (dist > hi || !m.los) steer(m, dx, dz, def.speed, dt);
  else if (dist < lo) steer(m, -dx, -dz, def.speed, dt);
  else { m.strafeT -= dt; if (m.strafeT <= 0) { m.strafe = -m.strafe; m.strafeT = 2 + rnd() * 2; } steer(m, -nz * m.strafe, nx * m.strafe, def.speed * 0.6, dt); face(m, dx, dz, dt); }
  if (m.arrowT <= 0 && m.los && dist < range) {
    if (kind === 'p') pirateShot(room, m, from, to);
    else { hurtMob(room, tgt, m.aux === 2 ? 7 : 5, null, kb); if (tgt.type === 'villager') { tgt.fleeT = 3; tgt.fromX = m.x; tgt.fromZ = m.z; } broadcast(room, { t: 'fx', k: 'shot', x: r2(from[0]), y: r2(from[1]), z: r2(from[2]), dx: r2(nx), dy: 0, dz: r2(nz) }); m.arrowT = 3 + rnd() * 2; m.shootT = 0.5; }
  }
}

export function thinkVillager(room, m, dt) {
  const def = MOBS.villager;
  if (m.fleeT > 0) { m.fleeT -= dt; steer(m, m.x - (m.fromX ?? m.x - 1), m.z - (m.fromZ ?? m.z), def.speed * 2, dt); return; }
  m.dangerT = (m.dangerT || 0) - dt;
  if (m.dangerT <= 0) { // danger close by: run
    m.dangerT = 0.7;
    for (const o of room.mobs.values()) if (ENEMY.has(o.type) && !o.tame && Math.abs(o.y - m.y) < 4 && (o.x - m.x) ** 2 + (o.z - m.z) ** 2 < 100) { m.fleeT = 2.5; m.fromX = o.x; m.fromZ = o.z; return; }
  }
  const p = nearestPlayer(room, m, 3.5);
  if (p) { stop(m); face(m, p.x - m.x, p.z - m.z, dt); m.moving = false; return; } // somebody is close: it stands still and looks at them (right click to trade)
  if (m.size >= 1) { restock(m, dt); if (socialStep(room, m, dt)) return; }
  wander(m, def, dt, def.speed * 0.6);
}

/* ---------- villagers among themselves (generation 12) ---------- */
// Now and then an adult villager walks up to another adult of its village and they trade (green sparks; one used-up offer of each comes back). Villagers cannot be bred, but a pair that has
// traded with each other often enough can have a baby: it is born between them, grows up in fifteen minutes and takes a job the village is short of. A new bed (or a new house) is found for it
// (see vgrow.js).
const villagersOfVil = (room, key) => { const out = []; for (const o of room.mobs.values()) if (o.type === 'villager' && o.vil === key) out.push(o); return out; };
export function chooseJob(room, m) {
  const count = Array(VILLAGER_JOBS.length).fill(0);
  for (const o of villagersOfVil(room, m.vil)) if (o !== m && o.size >= 1) count[(o.aux | 0) % VILLAGER_JOBS.length]++;
  const w = count.map((c) => 1 / (1 + c * c)); let t = rnd() * w.reduce((s, v) => s + v, 0);
  for (let i = 0; i < w.length; i++) if ((t -= w[i]) <= 0) return i;
  return 0;
}
function meet(room, a, b) {
  broadcast(room, { t: 'fx', k: 'vtrade', x: r2((a.x + b.x) / 2), y: r2(a.y + 1.9), z: r2((a.z + b.z) / 2) });
  restockOne(a); restockOne(b);
  (a.friends ||= {})[b.id] = (a.friends[b.id] | 0) + 1; (b.friends ||= {})[a.id] = (b.friends[a.id] | 0) + 1;
  for (const o of [a, b]) { const ks = Object.keys(o.friends); if (ks.length > 12) for (const k of ks) if (!room.mobs.has(+k)) delete o.friends[k]; }
  if (a.friends[b.id] < 4 || b.friends[a.id] < 4 || (a.vcd || 0) > 0 || (b.vcd || 0) > 0) return;
  a.friends[b.id] = b.friends[a.id] = 0;
  const V = room.vmap && room.vmap.get(a.vil); if (!V || villagersOfVil(room, a.vil).length >= 60 || rnd() > 0.3) return; // they trade often, but a baby is far from certain (villages grow slowly)
  a.vcd = b.vcd = BREED.villagerCooldownS;
  const baby = spawnMob(room, 'villager', (a.x + b.x) / 2, Math.max(a.y, b.y) + 0.05, (a.z + b.z) / 2); if (!baby) return;
  Object.assign(baby, { size: BABY_SIZE, grow: BREED.villagerGrowS, keep: true, vil: a.vil, home: a.home, homeR: 26, homeKind: 'village', homeKey: a.homeKey, hp: 10, max: 10, aux: 0 });
  for (const o of [a, b]) broadcast(room, { t: 'fx', k: 'tame', ok: 1, x: r2(o.x), y: r2(o.y + 2.3), z: r2(o.z) });
  onBirth(room, V);
}
function socialStep(room, m, dt) {
  if (m.chat > 0) { m.chat -= dt; stop(m); const o = room.mobs.get(m.visit); if (o) face(m, o.x - m.x, o.z - m.z, dt); return true; }
  m.socT = (m.socT === undefined ? 4 + rnd() * 10 : m.socT) - dt;
  if (!m.visit) {
    if (m.socT > 0 || !m.vil) return false;
    m.socT = 10 + rnd() * 20;
    const others = villagersOfVil(room, m.vil).filter((o) => o !== m && o.size >= 1 && !(o.fleeT > 0) && Math.hypot(o.x - m.x, o.z - m.z) < 16 && Math.abs(o.y - m.y) < 3);
    if (!others.length) return false;
    m.visit = others[(rnd() * others.length) | 0].id; m.visitT = 14; return false;
  }
  const o = room.mobs.get(m.visit); m.visitT -= dt;
  if (!o || m.visitT <= 0 || o.size < 1) { m.visit = 0; return false; }
  const dx = o.x - m.x, dz = o.z - m.z, d = Math.hypot(dx, dz);
  if (d > 2.2) { steer(m, dx, dz, MOBS.villager.speed * 0.9, dt); m.moving = true; return true; }
  stop(m); face(m, dx, dz, dt); m.chat = 3; o.chat = 3; o.visit = m.id; meet(room, m, o); m.visit = 0; return true;
}

// Somebody hurt a villager or a defender: every defender of the village (or within 40 blocks) turns on them for a minute (every new hit starts the minute again).
export function alarmVillage(room, victim, by) {
  for (const o of room.mobs.values()) if (o.type === 'defender' && !o.tame && (o.vil === victim.vil || Math.hypot(o.x - victim.x, o.z - victim.z) < 40)) { o.anger = 60; o.angerBy = by.id; }
}

export function thinkDefender(room, m, dt) {
  const def = MOBS.defender;
  let tgt = null, kind = '', bd = 26 * 26;
  if (m.anger > 0) { const p = room.players.get(m.angerBy); if (p && !p.dead && room.mode !== 'creative') { tgt = p; kind = 'p'; } else m.anger = 0; }
  if (!tgt) for (const o of room.mobs.values()) { // pirates and monsters near the village are fought; a player who has done nothing is left alone
    if (!ENEMY.has(o.type) || o.tame || Math.abs(o.y - m.y) > 6) continue;
    const d = (o.x - m.x) ** 2 + (o.z - m.z) ** 2; if (d < bd) { bd = d; tgt = o; kind = 'm'; }
  }
  if (!tgt) { wander(m, def, dt, def.speed * 0.4); return; }
  const dx = tgt.x - m.x, dz = tgt.z - m.z, dy = tgt.y - m.y, dist = Math.hypot(dx, dz), nx = dx / (dist || 1), nz = dz / (dist || 1), kb = [nx * 5, 4, nz * 5];
  if (m.aux === 2) { // a bow: keeps its distance and shoots
    face(m, dx, dz, dt); m.arrowT -= dt;
    if (dist > 16) steer(m, dx, dz, def.speed, dt); else if (dist < 6) steer(m, -dx, -dz, def.speed, dt); else stop(m);
    const from = [m.x, m.y + 1.55, m.z], to = [tgt.x, tgt.y + 1.1, tgt.z];
    if (m.arrowT <= 0 && dist < 24 && lineClear(room, from, to)) {
      if (kind === 'p') { const sp = 26, ex = to[0] - from[0] + (rnd() - 0.5), ez = to[2] - from[2] + (rnd() - 0.5), ey = to[1] - from[1] + (rnd() - 0.5) * 0.6, t = Math.max(0.15, Math.hypot(ex, ez) / sp); spawnArrow(room, { kind: 'm', id: m.id, name: def.name }, from[0], from[1], from[2], ex / t, (ey + 0.5 * 14 * t * t) / t, ez / t, 4); }
      else hurtMob(room, tgt, 4, null, kb);
      m.arrowT = 1.8 + rnd(); m.shootT = 0.5;
    }
    return;
  }
  const reach = m.aux === 1 ? 2.7 : 1.9; // a spear reaches farther than a sword
  if (dist > reach - 0.6) steer(m, dx, dz, def.speed, dt); else { stop(m); face(m, dx, dz, dt); }
  if (dist < reach && Math.abs(dy) < 1.8 && m.atkT <= 0) { if (hurtTarget(room, m, tgt, kind, m.aux === 1 ? 5 : 6, kb) !== false) m.swing = 0.4; m.atkT = 0.9; }
}
