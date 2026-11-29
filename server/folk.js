// Villagers, village defenders, desert shrines, pirate raids and the minds of pirates that walk about on their own.
//   - A village (see public/shared/structures.js) gets its villagers and defenders when somebody comes near. Villagers trade (see JOBS in shared/mobs.js) and run from danger;
//     defenders fight pirates and monsters, and turn on a PLAYER only after that player has hurt a villager or a defender.
//   - A desert shrine gets its skeletons when somebody comes near, and gets them back 25 minutes after they were all killed.
//   - Standing in a village there is a very small chance every few seconds that PIRATES RAID it: a random number of waves (3 to 20), each a few pirate ships that sail at the village
//     and whose crews jump off when the ship touches land. Each wave is harder than the last (more and bigger ships, more pirates, tougher pirates, more shotguns).
//   - Pirates that are not aboard a ship (outpost garrisons, crews that jumped off) are thought for by thinkPirate.
import { B, isSolid, seaOf, column } from '../public/shared/world.js';
import { I } from '../public/shared/items.js';
import { MOBS, JOBS } from '../public/shared/mobs.js';
import { villagesNear, shrinesNear } from '../public/shared/structures.js';
import { send } from './net.js';
import { mk, addToInv, roomFor } from './inventory.js';
import { blockAt, lineClear } from './world.js';
import { spawnMob, hurtMob, spawnItem, steer, face, stop, wander, nearestPlayer, isNight } from './ents.js';
import { damagePlayer } from './survival.js';
import { buildPirate, blocked, surfaceAt, deleteShip, pirateShoot } from './ships.js';

const rnd = Math.random, fl = Math.floor;
const tell = (p, m) => send(p.ws, { t: 'chat', m, sys: 1 });
const livePlayers = (room) => [...room.players.values()].filter((p) => !p.dead);

// ---- the knobs ----
export const RAID_CHANCE = 0.0012; // chance, every 5 seconds that somebody is inside a village, that a raid starts (about one raid per hour spent in villages)
export const RAID_COOLDOWN = 25 * 60000; // after a raid a village is left alone for this long
const SITE_FAR = 230; // blocks: a village or shrine nobody is within this far of is put away, and set up again when somebody comes back

/* ---------- walking home ---------- */
// Mobs that belong to a place (m.home = [x, z]) stay near it: they wander within m.idle blocks of it and walk back when they are farther.
export function homeWander(m, def, dt, speed, radius = m.idle ?? 10) {
  const [hx, hz] = m.home || [m.x, m.z];
  if (Math.hypot(hx - m.x, hz - m.z) > radius) { steer(m, hx - m.x, hz - m.z, speed * 1.2, dt); m.moving = true; return; }
  wander(m, def, dt, speed);
}
const ENEMY = new Set(['zombie', 'skeleton', 'spider', 'boomer', 'slime', 'pirate']);

/* ---------- villagers ---------- */
export function thinkVillager(room, m, dt, night) {
  const def = MOBS.villager;
  m.talkT = Math.max(0, (m.talkT || 0) - dt); m.scanT = (m.scanT || 0) - dt;
  if (m.scanT <= 0) { // every half second: is anything dangerous close?
    m.scanT = 0.5; m.threat = null; let bd = 100;
    for (const o of room.mobs.values()) { if (o === m || !ENEMY.has(o.type)) continue; const d = Math.hypot(o.x - m.x, o.z - m.z); if (d < 11 && d < bd && Math.abs(o.y - m.y) < 6) { bd = d; m.threat = o; } }
  }
  const t = m.threat && room.mobs.has(m.threat.id) ? m.threat : null;
  if (t) { steer(m, m.x - t.x, m.z - t.z, def.speed * 1.9, dt); m.moving = true; return; }
  if (m.talkT > 0) { stop(m); const p = room.players.get(m.talkTo); if (p) face(m, p.x - m.x, p.z - m.z, dt); return; } // (busy with a customer)
  homeWander(m, def, dt, def.speed * 0.6, night ? 3 : 14);
}

/* ---------- defenders ---------- */
function nearestEnemy(room, m, range) {
  let best = null, bd = range;
  for (const o of room.mobs.values()) { if (!ENEMY.has(o.type) || (o.type === 'skeleton' && o.home)) continue; const d = Math.hypot(o.x - m.x, o.z - m.z); if (d < bd && Math.abs(o.y - m.y) < 8) { bd = d; best = o; } }
  return best;
}
export function thinkDefender(room, m, dt) {
  const def = MOBS.defender;
  let tgt = null, isP = false;
  if (m.anger > 0) { const p = room.players.get(m.angerBy); if (p && !p.dead && room.mode !== 'creative') { tgt = p; isP = true; } } // (only somebody who hurt the village is ever attacked)
  if (!tgt) {
    m.scanT = (m.scanT || 0) - dt;
    if (m.scanT <= 0) { m.scanT = 0.4; m.foe = nearestEnemy(room, m, def.sight); }
    if (m.foe && room.mobs.has(m.foe.id) && Math.hypot(m.foe.x - m.x, m.foe.z - m.z) < def.sight + 6) tgt = m.foe; else m.foe = null;
  }
  const [hx, hz] = m.home || [m.x, m.z];
  if (tgt && !isP && Math.hypot(tgt.x - hx, tgt.z - hz) > 60) { tgt = null; m.foe = null; } // (does not chase a monster far from the village)
  if (!tgt) { homeWander(m, def, dt, def.speed * 0.5, 10); return; }
  const dx = tgt.x - m.x, dz = tgt.z - m.z, dy = tgt.y - m.y, dist = Math.hypot(dx, dz), nx = dx / (dist || 1), nz = dz / (dist || 1);
  if (dist > 1.4) steer(m, dx, dz, def.speed, dt); else { stop(m); face(m, dx, dz, dt); }
  if (dist < 2.1 && Math.abs(dy) < 1.8 && m.atkT <= 0) {
    if (isP) damagePlayer(room, tgt, def.dmg, { kind: 'mob', name: def.name }, [nx * 5.5, 4.5, nz * 5.5]);
    else hurtMob(room, tgt, def.dmg + 1, { x: m.x, z: m.z, id: m.id }, [nx * 5, 4, nz * 5]);
    m.atkT = 0.9; m.swing = 0.4;
  }
}
// A player hurt a villager or a defender: every defender within 48 blocks turns on them for 45 seconds (hurting somebody again starts it afresh), and villagers close by panic.
export function provokeVillage(room, victim, p) {
  for (const o of room.mobs.values()) {
    if (o.type === 'defender' && (o === victim || Math.hypot(o.x - victim.x, o.z - victim.z) < 48)) { o.anger = 45; o.angerBy = p.id; }
    else if (o.type === 'villager' && o !== victim && Math.hypot(o.x - victim.x, o.z - victim.z) < 12) { o.fleeT = 3; o.fromX = p.x; o.fromZ = p.z; }
  }
}

/* ---------- pirates on their own legs ---------- */
function folkTarget(room, m) { // what a pirate that is not looking at a player might attack: a defender that is close or that hit it; during a raid, any villager or defender in sight
  let best = null, bd = m.raid ? 30 : 9;
  const by = m.anger > 0 ? room.mobs.get(m.angerBy) : null;
  if (by && (by.type === 'defender' || by.type === 'villager') && Math.hypot(by.x - m.x, by.z - m.z) < 30) return by;
  for (const o of room.mobs.values()) { if (o.type !== 'defender' && !(m.raid && o.type === 'villager')) continue; const d = Math.hypot(o.x - m.x, o.z - m.z); if (d < bd && Math.abs(o.y - m.y) < 8) { bd = d; best = o; } }
  return best;
}
export function thinkPirate(room, m, dt) {
  const def = MOBS.pirate, kb = (nx, nz) => [nx * 5.5, 4.5, nz * 5.5];
  m.arrowT -= dt;
  m.scanT = (m.scanT || 0) - dt; if (m.scanT <= 0) { m.scanT = 0.5; m.folk = folkTarget(room, m); }
  const home = m.home, leash = m.leash || 70;
  let p = nearestPlayer(room, m, def.sight);
  if (p && home && Math.hypot(p.x - home[0], p.z - home[1]) > leash) p = null; // (a fort's pirate does not follow you all the way across the map)
  const f = m.folk && room.mobs.has(m.folk.id) ? m.folk : null;
  let tgt = null, isP = false;
  if (p && (!f || Math.hypot(p.x - m.x, p.z - m.z) <= Math.hypot(f.x - m.x, f.z - m.z) + 4)) { tgt = p; isP = true; } else if (f) tgt = f;
  if (!tgt) { // nobody to fight: raiders walk on to the village, strays and the garrison stay about their spot
    if (m.raid && !m.raid.over) {
      const dx = m.raid.x - m.x, dz = m.raid.z - m.z;
      if (Math.hypot(dx, dz) > 9) steer(m, dx, dz, def.speed * 0.95, dt); else wander(m, def, dt, def.speed * 0.5);
    } else if (home) homeWander(m, def, dt, def.speed * 0.45, m.idle ?? 7); else wander(m, def, dt, def.speed * 0.45);
    m.moving = Math.abs(m.wx) + Math.abs(m.wz) > 0.1; return;
  }
  const dx = tgt.x - m.x, dz = tgt.z - m.z, dy = tgt.y - m.y, dist = Math.hypot(dx, dz), nx = dx / (dist || 1), nz = dz / (dist || 1);
  const sword = m.aux === 0, gun = !sword;
  if (sword) { // runs at you
    if (dist > 1.1) steer(m, dx, dz, def.speed, dt); else { stop(m); face(m, dx, dz, dt); }
    if (dist < 1.9 && Math.abs(dy) < 1.8 && m.atkT <= 0) {
      if (isP) damagePlayer(room, tgt, def.dmg, { kind: 'mob', name: def.name }, kb(nx, nz)); else hurtMob(room, tgt, def.dmg, { x: m.x, z: m.z, id: m.id }, kb(nx, nz));
      m.atkT = 1.0; m.swing = 0.4;
    }
  } else { // a pistol keeps 8 to 18 blocks off and strafes, a shotgun comes in to 4 to 10
    const near = m.aux === 2 ? 4 : 8, far = m.aux === 2 ? 10 : 18;
    face(m, dx, dz, dt);
    if (dist > far) steer(m, dx, dz, def.speed, dt);
    else if (dist < near) steer(m, -dx, -dz, def.speed * 0.8, dt);
    else { m.strafeT -= dt; if (m.strafeT <= 0) { m.strafe = -m.strafe; m.strafeT = 1.5 + rnd() * 2; } steer(m, -nz * m.strafe, nx * m.strafe, def.speed * 0.5, dt); face(m, dx, dz, dt); }
    const from = [m.x, m.y + 1.5, m.z], to = [tgt.x, tgt.y + (isP ? 1.1 : 1.0), tgt.z];
    if (m.arrowT <= 0 && dist < (m.aux === 2 ? 22 : 32) && lineClear(room, from, to)) {
      if (isP) pirateShoot(room, m, to, 0);
      else if (dist < 16) { hurtMob(room, tgt, m.aux === 2 ? 9 : 6, { x: m.x, z: m.z, id: m.id }, kb(nx, nz)); m.arrowT = m.aux === 2 ? 4.5 : 3.2; m.shootT = 0.5; } // (a ball does not hurt other creatures, so a villager is hit straight away)
      else m.arrowT = 0.5;
    }
  }
  m.moving = Math.abs(m.wx) + Math.abs(m.wz) > 0.1;
}

/* ---------- villages and shrines ---------- */
const siteOf = (room, key, x, z) => { const m = room.sites ||= new Map(); let s = m.get(key); if (!s) { s = { x, z, slots: [], ids: [], clear: 0 }; m.set(key, s); } return s; };
function groundY(room, x, y0, z) {
  const ix = fl(x), iz = fl(z);
  for (const y of [fl(y0), fl(y0) + 1, fl(y0) - 1, fl(y0) + 2, fl(y0) - 2]) if (!isSolid(blockAt(room, ix, y, iz)) && !isSolid(blockAt(room, ix, y + 1, iz)) && isSolid(blockAt(room, ix, y - 1, iz))) return y;
  return null;
}
function ensureVillage(room, v, now) {
  const st = siteOf(room, v.key, v.X, v.Z);
  v.slots.forEach(([x, y0, z, kind, job], i) => {
    const s = st.slots[i] || (st.slots[i] = { id: 0, until: 0 });
    if (s.id && room.mobs.has(s.id)) return;
    if (s.id) { s.id = 0; s.until = now + 12 * 60000; } // (it died: a new one moves in after twelve minutes)
    if (now < s.until) return;
    const y = groundY(room, x + 0.5, y0, z + 0.5); if (y === null) return;
    const m = spawnMob(room, kind === 'v' ? 'villager' : 'defender', x + 0.5, y, z + 0.5); if (!m) return;
    Object.assign(m, { home: [x + 0.5, z + 0.5], village: v.key, aux: kind === 'v' ? job : job, idle: kind === 'v' ? 14 : 10 });
    s.id = m.id;
  });
}
function ensureShrine(room, sh, now) {
  const st = siteOf(room, sh.key, sh.X, sh.Z);
  if (st.ids.length) { st.ids = st.ids.filter((id) => room.mobs.has(id)); if (!st.ids.length) st.clear = now + 25 * 60000; return; }
  if (now < st.clear) return;
  for (const [x, y0, z] of sh.slots) {
    const y = groundY(room, x, y0, z); if (y === null) continue;
    const m = spawnMob(room, 'skeleton', x, y, z); if (!m) continue;
    Object.assign(m, { home: [x, z], idle: 9, shrine: sh.key }); st.ids.push(m.id);
  }
}
function tickSites(room) {
  const ps = livePlayers(room), now = Date.now(); if (!ps.length) return;
  for (const p of ps) {
    for (const v of villagesNear(room.seed, p.x, p.z, 85)) if (Math.hypot(v.X - p.x, v.Z - p.z) < 75) ensureVillage(room, v, now);
    if (room.mode !== 'creative') for (const sh of shrinesNear(room.seed, p.x, p.z, 62)) if (Math.hypot(sh.X - p.x, sh.Z - p.z) < 52) ensureShrine(room, sh, now);
  }
  for (const st of room.sites ? room.sites.values() : []) { // nobody near: put the folk away
    if (ps.some((p) => Math.hypot(p.x - st.x, p.z - st.z) < SITE_FAR)) continue;
    for (const s of st.slots) if (s.id) { room.mobs.delete(s.id); s.id = 0; }
    for (const id of st.ids) room.mobs.delete(id); st.ids = [];
  }
  for (const m of [...room.mobs.values()]) if (m.stray && !ps.some((p) => Math.hypot(p.x - m.x, p.z - m.z) < 200)) room.mobs.delete(m.id); // (pirates that jumped off a passing ship, left behind)
}

/* ---------- raids ---------- */
const announce = (room, raid, msg) => { for (const p of room.players.values()) if (Math.hypot(p.x - raid.x, p.z - raid.z) < 200) tell(p, msg); };
const liveRaiders = (room, raid) => { let n = 0; for (const m of room.mobs.values()) if (m.raid === raid) n++; return n; };
function raidSpots(room, raid, k) { // clear water, closest to the village first, where a pirate ship fits
  const sea = seaOf(room.gen), cand = [];
  for (let r = 34; r <= 118; r += 6) for (let a = 0; a < 28; a++) {
    const ang = (a / 28) * Math.PI * 2 + rnd() * 0.2, x = fl(raid.x + Math.cos(ang) * r), z = fl(raid.z + Math.sin(ang) * r);
    if (sea - column(x, z, room.seed, room.gen).h >= 3) cand.push([r + rnd() * 18, x, z]);
  }
  cand.sort((p, q) => p[0] - q[0]);
  const out = [];
  for (const [, x, z] of cand) {
    if (out.length >= k) break;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 16)) continue;
    const sf = surfaceAt(room, x + 0.5, z + 0.5, sea); if (sf === null) continue;
    out.push({ x: x + 0.5, z: z + 0.5, sf });
  }
  return out;
}
function startWave(room, raid) {
  const w = raid.wave++, n = Math.min(4, 1 + fl(w / 4));
  let made = 0;
  for (const sp of raidSpots(room, raid, n + 2)) {
    if (made >= n) break;
    const q = rnd(), size = w < 3 ? (q < 0.6 ? 'small' : 'medium') : w < 8 ? (q < 0.25 ? 'small' : q < 0.7 ? 'medium' : 'large') : (q < 0.15 ? 'medium' : 'large');
    const yaw = Math.atan2(-(raid.x - sp.x), -(raid.z - sp.z));
    const crew = Math.min(11, (size === 'large' ? 4 : size === 'medium' ? 3 : 2) + fl(w / 2) + (rnd() < 0.5 ? 1 : 0));
    let S = buildPirate(room, sp.x, sp.z, yaw, size, sp.sf, crew, { raid });
    if (blocked(room, S, S.x, S.y, S.z, S.yaw)) { deleteShip(room, S); if (size === 'small') continue; S = buildPirate(room, sp.x, sp.z, yaw, 'small', sp.sf, Math.min(crew, 4), { raid }); if (blocked(room, S, S.x, S.y, S.z, S.yaw)) { deleteShip(room, S); continue; } }
    for (const id of S.crew) {
      const m = room.mobs.get(id); if (!m) continue;
      m.raid = raid; m.hp = m.max = Math.round(MOBS.pirate.hp * (1 + 0.05 * w)); // tougher every wave
      if (!m.lookout) { const r = rnd(), sg = Math.min(0.4, 0.05 * w); m.aux = r < sg ? 2 : r < sg + 0.35 ? 1 : 0; }
    }
    made++;
  }
  raid.ships += made;
  if (!made) { if (w === 0) { raid.over = true; return false; } raid.wave = raid.n; } // (no water to sail from: the raid ends here)
  else announce(room, raid, `Pirate raid! Wave ${w + 1} of ${raid.n}: ${made === 1 ? 'a pirate ship is' : made + ' pirate ships are'} sailing for the village!`);
  raid.waveActive = made > 0; raid.waveStart = Date.now();
  return true;
}
function finishRaid(room, raid, won) {
  raid.over = true;
  if (won) {
    announce(room, raid, `The raid is over! The pirates are beaten after ${raid.n} wave${raid.n === 1 ? '' : 's'}.`);
    for (const p of livePlayers(room)) if (Math.hypot(p.x - raid.x, p.z - raid.z) < 90) { // the village's thanks, bigger the longer the raid
      for (const [id, n] of [[I.GOLD_INGOT, 2 + fl(raid.n / 2)], [I.IRON_INGOT, raid.n]]) { const rest = addToInv(p.inv, mk(id, n)); if (rest) spawnItem(room, mk(id, rest), p.x, p.y + 1, p.z, [0, 2, 0]); }
      p.dirtyInv = true; p.dirtyEq = true;
    }
  }
  (room.raidCool ||= {})[raid.key] = Date.now() + RAID_COOLDOWN;
  room.raids.delete(raid.key);
  for (const m of room.mobs.values()) if (m.raid === raid) { m.raid = null; m.stray = true; m.home = [m.x, m.z]; m.leash = 60; } // (any pirates still about become ordinary strays)
}
export function startRaid(room, v, waves) {
  const raids = room.raids ||= new Map(); if (raids.has(v.key)) return false;
  const raid = { key: v.key, x: v.X, z: v.Z, n: waves || 3 + fl(rnd() * 18), wave: 0, nextAt: Date.now() + 8000, waveActive: false, waveStart: 0, idle: 0, over: false, ships: 0 }; // (3 to 20 waves)
  raids.set(v.key, raid);
  announce(room, raid, `Pirates are raiding the village! Get ready: ${raid.n} waves are coming.`);
  return true;
}
function tickRaids(room, now) {
  const raids = room.raids; if (!raids || !raids.size) return;
  for (const raid of [...raids.values()]) {
    if (!livePlayers(room).some((p) => Math.hypot(p.x - raid.x, p.z - raid.z) < 170)) { raid.idle += 1.5; if (raid.idle > 90) finishRaid(room, raid, false); continue; } // (everybody left: the raid is abandoned)
    raid.idle = 0;
    if (raid.waveActive) {
      if (liveRaiders(room, raid) === 0 || now - raid.waveStart > 7 * 60000) { raid.waveActive = false; raid.nextAt = now + 12000; if (raid.wave >= raid.n) { finishRaid(room, raid, true); continue; } announce(room, raid, `Wave ${raid.wave} of ${raid.n} is beaten! The next one is coming...`); }
    } else if (now >= raid.nextAt) {
      if (raid.wave >= raid.n) { finishRaid(room, raid, true); continue; }
      if (!startWave(room, raid)) finishRaid(room, raid, false);
    }
  }
}
function maybeRaid(room, now) {
  if (room.mode === 'creative') return;
  for (const p of livePlayers(room)) for (const v of villagesNear(room.seed, p.x, p.z, 40)) {
    if (Math.hypot(v.X - p.x, v.Z - p.z) > 34) continue; // (inside the village)
    if ((room.raids && room.raids.has(v.key)) || now < ((room.raidCool || {})[v.key] || 0)) continue;
    if (rnd() < RAID_CHANCE) { const raid = startRaid(room, v); if (raid) return; }
  }
}

/* ---------- the driver ---------- */
export function tickFolk(room, dt) {
  if (room.gen < 11 || !room.players.size) return;
  room.folkT = (room.folkT || 0) - dt; if (room.folkT > 0) return;
  room.folkT = 1.5; const now = Date.now();
  tickSites(room); tickRaids(room, now);
  room.raidChkT = (room.raidChkT || 0) - 1.5; if (room.raidChkT <= 0) { room.raidChkT = 5; maybeRaid(room, now); }
}

/* ---------- trading ---------- */
const reach = (p, m) => Math.hypot(m.x - p.x, m.z - p.z) < 5.5 && Math.abs(m.y - p.y) < 4;
export function openTrade(room, p, m) {
  if (!m || m.type !== 'villager' || !reach(p, m)) return;
  const job = JOBS[m.aux] || JOBS[0];
  m.talkT = 15; m.talkTo = p.id;
  send(p.ws, { t: 'trade', id: m.id, name: job.name, offers: job.offers });
}
export function doTrade(room, p, msg) {
  const m = room.mobs.get(msg.id); if (!m || m.type !== 'villager' || !reach(p, m) || p.dead) return;
  const o = (JOBS[m.aux] || JOBS[0]).offers[msg.i | 0]; if (!o) return;
  const [[ci, cn], [gi, gn]] = o;
  let have = 0; for (let i = 0; i < 36; i++) { const s = p.inv[i]; if (s && s.id === ci) have += s.n; }
  if (have < cn) return tell(p, 'The villager shakes their head: you do not have enough for that.');
  const want = mk(gi, gn); // (the payment is taken first, so the goods always fit; whatever does not fit falls at your feet)
  let left = cn; for (let i = 0; i < 36 && left; i++) { const s = p.inv[i]; if (!s || s.id !== ci) continue; const t = Math.min(left, s.n); s.n -= t; left -= t; if (s.n <= 0) p.inv[i] = null; }
  const rest = addToInv(p.inv, want); if (rest) spawnItem(room, mk(gi, rest), p.x, p.y + 1, p.z, [0, 2, 0]);
  m.talkT = 15; p.dirtyInv = true; p.dirtyEq = true;
  send(p.ws, { t: 'trade', ok: 1 });
}
