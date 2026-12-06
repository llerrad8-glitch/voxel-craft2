// The life of the world's structures: pirates in an outpost, villagers and defenders in a village, skeletons in a desert shrine, and the rare pirate raid on a village.
// Everyone is spawned from the structure's `spawns` list (see shared/structures.js) when a player comes near, one mob per spot. A mob that wanders off or is lost when you leave is put back when you return;
// one that was killed stays dead for a while (markSlotDead), so clearing an outpost or a crypt is worth something.
import { placesNear } from '../public/shared/structures.js';
import { seaOf, column } from '../public/shared/world.js';
import { I } from '../public/shared/items.js';
import { MOBS } from '../public/shared/mobs.js';
import { mk } from './inventory.js';
import { send } from './net.js';
import { tickDoors } from './doors.js';
import { spawnMob, spawnItem } from './ents.js';
import { buildPirate, blocked, surfaceAt, shipsOf } from './ships.js';

const rnd = Math.random, fl = Math.floor;
const COOL = { outpost: 20 * 60000, village: 12 * 60000, shrine: 30 * 60000 };
const RAID_COOLDOWN = 30 * 60000, RAID_CHANCE = 0.0005; // (checked every 1.5 s while somebody stands in a village: about one raid per hour spent there)
const tellNear = (room, v, msg, r = 140) => { for (const p of room.players.values()) if (Math.hypot(p.x - v.X, p.z - v.Z) < r) send(p.ws, { t: 'chat', m: msg, sys: 1 }); };

export function markSlotDead(room, m) {
  const rec = room.homes && room.homes.get(m.homeKey); if (rec) rec.dead[m.slot] = Date.now() + (COOL[m.homeKind] || 600000);
}

function fillHome(room, s, players) {
  const homes = room.homes ||= new Map(), now = Date.now();
  if (s.kind === 'village') (room.vmap ||= new Map()).set(s.key, s);
  const rec = homes.get(s.key) || { ids: [], dead: [] }; homes.set(s.key, rec);
  s.spawns.forEach((sp, i) => {
    const id = rec.ids[i]; if (id && room.mobs.has(id)) return;
    if (rec.dead[i] && now < rec.dead[i]) return;
    const [x, y, z] = sp.p;
    if (players.some((q) => Math.hypot(q.x - x, q.z - z) < 10 && Math.abs(q.y - y) < 8)) return; // (never pops up in front of somebody)
    const m = spawnMob(room, sp.t, x, y, z); if (!m) return;
    Object.assign(m, { home: [s.X, s.Z], homeR: s.kind === 'village' ? 24 : s.kind === 'shrine' ? 9 : 16, homeKey: s.key, homeKind: s.kind, slot: i });
    if (sp.t === 'pirate') { m.aux = sp.aux; if (sp.perch) m.perch = true; }
    else if (sp.t === 'villager' || sp.t === 'defender') { m.aux = sp.aux; m.vil = s.key; if (sp.t === 'villager') m.keep = true; } // (villagers never despawn)
    rec.ids[i] = m.id;
  });
}

/* ---------- pirate raids ---------- */
// A raid is a string of waves (3 to 20, decided when it starts). Every wave sends pirate ships at the village from the water; more of them, bigger, with more crew, more guns and
// tougher pirates as the waves go on. A ship that touches the shore turns its crew loose on the village (see disembark in ships.js). The next wave comes once the last one is beaten.
export function startRaid(room, v) {
  const raids = room.raids ||= new Map(), cool = room.raidCool ||= {};
  if (raids.has(v.key) || (cool[v.key] || 0) > Date.now()) return;
  cool[v.key] = Date.now() + RAID_COOLDOWN;
  const raid = { key: v.key, v, total: 3 + fl(rnd() * 18), wave: 0, state: 'wait', t: 12, wt: 0, quiet: 0 };
  raids.set(v.key, raid);
  tellNear(room, v, `PIRATE RAID! Pirate ships are heading for the village (${raid.total} waves). Defend it!`);
}
const aliveRaiders = (room, key) => { let n = 0; for (const m of room.mobs.values()) if (m.raid === key && !m.lookout && !m.shipId) n++; for (const S of shipsOf(room).values()) if (S.raid === key) for (const id of S.crew) { const m = room.mobs.get(id); if (m && !m.lookout) n++; } return n; };
function raidAux(w) { const r = rnd(), shot = Math.min(0.25, 0.02 * w), pistol = Math.min(0.6, 0.3 + 0.015 * w); return r < shot ? 2 : r < shot + pistol ? 1 : 0; }
function raidShip(room, v, size, w) {
  const sea = seaOf(room.gen), toward = Math.atan2(v.water[1] - v.Z, v.water[0] - v.X), rc = size === 'large' ? 8 : size === 'medium' ? 6 : 4;
  for (let tries = 0; tries < 40; tries++) {
    const a = toward + (rnd() - 0.5) * 2.2, d = 26 + rnd() * 50, x = fl(v.X + Math.cos(a) * d), z = fl(v.Z + Math.sin(a) * d);
    let ok = true; for (const [dx, dz] of [[0, 0], [rc, 0], [-rc, 0], [0, rc], [0, -rc]]) if (sea - column(x + dx, z + dz, room.seed, room.gen).h < 2) { ok = false; break; } // (deep enough water under the whole hull)
    if (!ok) continue;
    const sf = surfaceAt(room, x + 0.5, z + 0.5, sea); if (sf === null) continue;
    const yaw = Math.atan2(-(v.X - x), -(v.Z - z)), crewN = Math.min(size === 'large' ? 9 : size === 'medium' ? 6 : 4, 2 + fl(w * 0.6) + (size === 'large' ? 2 : size === 'medium' ? 1 : 0));
    const S = buildPirate(room, x + 0.5, z + 0.5, yaw, size, sf, crewN, { raid: v.key, raidTo: [v.X, v.Z] });
    if (blocked(room, S, S.x, S.y, S.z, S.yaw)) { for (const id of S.crew) room.mobs.delete(id); shipsOf(room).delete(S.id); continue; } // (not enough room: try another spot)
    const bonus = Math.min(16, 2 * fl(w / 3));
    for (const id of S.crew) { const m = room.mobs.get(id); if (!m) continue; m.raid = v.key; m.hp = m.max = 24 + bonus; m.aux = m.lookout ? (w > 8 && rnd() < 0.4 ? 2 : 1) : raidAux(w); }
    return S;
  }
  return null;
}
function startWave(room, raid) {
  const v = raid.v, w = ++raid.wave; raid.state = 'wave'; raid.wt = 0;
  const nShips = Math.min(5, 1 + fl((w - 1) / 3)); let made = 0;
  for (let i = 0; i < nShips; i++) {
    const r = rnd(), size = r < Math.min(0.6, w * 0.04) ? 'large' : r < Math.min(0.6, w * 0.04) + Math.min(0.5, 0.2 + w * 0.02) ? 'medium' : 'small';
    if (raidShip(room, v, size, w) || (size !== 'small' && raidShip(room, v, 'small', w))) made++;
  }
  if (!made) { // no water to sail on: a landing party comes over the shore instead
    const toward = Math.atan2(v.water[1] - v.Z, v.water[0] - v.X);
    for (let i = 0; i < 3 + w; i++) { const a = toward + (rnd() - 0.5), d = 34 + rnd() * 8, x = v.X + Math.cos(a) * d, z = v.Z + Math.sin(a) * d, h = column(fl(x), fl(z), room.seed, room.gen).h; if (h < seaOf(room.gen)) continue; const m = spawnMob(room, 'pirate', x, h + 1.01, z); if (m) Object.assign(m, { aux: raidAux(w), raid: v.key, goal: [v.X, v.Z], chase: true, hp: 24 + Math.min(16, 2 * fl(w / 3)), max: 24 + Math.min(16, 2 * fl(w / 3)) }); }
  }
  tellNear(room, v, `Wave ${w} of ${raid.total}: pirates are coming!`);
}
function tickRaids(room, dt) {
  for (const raid of [...(room.raids || new Map()).values()]) {
    const v = raid.v;
    let near = false; for (const p of room.players.values()) if (!p.dead && Math.hypot(p.x - v.X, p.z - v.Z) < 130) near = true;
    if (!near) { if ((raid.quiet += dt) > 60) { for (const [id, m] of [...room.mobs]) if (m.raid === raid.key) room.mobs.delete(id); room.raids.delete(raid.key); } continue; }
    raid.quiet = 0;
    if (raid.state === 'wait') { if ((raid.t -= dt) <= 0) startWave(room, raid); continue; }
    raid.wt += dt;
    if (aliveRaiders(room, raid.key) > 0 && raid.wt < 240) continue;
    if (raid.wave >= raid.total) { // the last wave is beaten
      room.raids.delete(raid.key);
      tellNear(room, v, 'The raid is over! The pirates are beaten and the village is saved.');
      for (let i = 0, n = 3 + fl(rnd() * 6); i < n; i++) spawnItem(room, mk(I.GOLD_INGOT, 1), v.X + 0.5 + (rnd() - 0.5) * 2, v.G + 2, v.Z + 0.5 + (rnd() - 0.5) * 2, null, 0.5);
      for (let i = 0, n = 2 + fl(rnd() * 5); i < n; i++) spawnItem(room, mk(I.IRON_INGOT, 1), v.X + 0.5, v.G + 2, v.Z + 0.5, null, 0.5);
      if (rnd() < 0.3 + raid.total * 0.03) spawnItem(room, mk(I.DIAMOND, 1 + fl(rnd() * 2)), v.X + 0.5, v.G + 2, v.Z + 0.5, null, 0.5);
    } else { raid.state = 'wait'; raid.t = 10; tellNear(room, v, `Wave ${raid.wave} of ${raid.total} beaten. The next one is coming...`); }
  }
}

export function tickPlaces(room, dt) {
  if (room.gen < 11) return;
  tickDoors(room, dt); // (the village doors open for the people who walk up to them)
  room.placeT = (room.placeT || 0) - dt; if (room.placeT > 0) return; room.placeT = 1.5;
  const seen = new Set(), now = Date.now(), live = [...room.players.values()].filter((p) => !p.dead);
  for (const p of live) {
    for (const s of placesNear(room.seed, p.x, p.z, 96, room.gen)) {
      if (!s.spawns || seen.has(s.key)) continue;
      const hostile = s.kind !== 'village', d = Math.hypot(s.X - p.x, s.Z - p.z);
      if (hostile && room.mode === 'creative') continue;
      if (d > (s.kind === 'shrine' ? 55 : 90)) continue;
      seen.add(s.key);
      fillHome(room, s, live);
      if (s.kind === 'village' && room.mode !== 'creative' && d < 26 && rnd() < RAID_CHANCE) startRaid(room, s);
    }
  }
  tickRaids(room, 1.5);
}
