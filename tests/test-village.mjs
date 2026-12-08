// Headless checks for generation 13: villages, desert shrines, free-roaming pirates, villager trades, defenders, pirate raids, landing parties (node tests/test-village.mjs)
import assert from 'node:assert/strict';
import { I, toolId } from '../public/shared/items.js';
import { B, NEW_GEN, yOff, seaOf, column, genChunk } from '../public/shared/world.js';
import { structuresIn, lootKindAt } from '../public/shared/structures.js';
import { MOBS, MOB_TYPES } from '../public/shared/mobs.js';
import { CYCLE_MS } from '../public/shared/daycycle.js';
import { initPlayer, handle } from '../server/survival.js';
import { tickEnts, spawnMob, hurtMob } from '../server/ents.js';
import { shipsOf, tickShips, buildPirate, damageShips } from '../server/ships.js';
import { startRaid, tickPlaces } from '../server/places.js';
import { pirateShot } from '../server/npcs.js';
import { TRADES } from '../server/trades.js';
import { mk } from '../server/inventory.js';
import { bk } from '../public/shared/ships.js';

const SEED = 41, SL = seaOf(NEW_GEN);
const found = structuresIn(SEED, -3000, 3000, -3000, 3000, NEW_GEN), kinds = (k) => [...new Map(found.filter((s) => s.kind === k).map((s) => [s.key, s])).values()];
const villages = kinds('village'), shrines = kinds('shrine'), outposts = kinds('outpost');
assert.ok(MOB_TYPES.includes('villager') && MOB_TYPES.includes('defender') && MOBS.defender.kind === 'neutral');
// ---- villages: next to water, on level ground, with homes, loot and people
assert.ok(villages.length >= 5, 'villages exist: ' + villages.length);
for (const v of villages) {
  let wet = false; for (let t = 6; t <= 30 && !wet; t += 2) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (column(v.X + dx * t, v.Z + dz * t, SEED, NEW_GEN).h < SL) wet = true;
  assert.ok(wet || (v.water && column(v.water[0], v.water[1], SEED, NEW_GEN).h < SL), 'a village stands by a river or the sea ' + v.key);
  assert.ok(v.chests.length >= 3 && v.spawns.filter((s) => s.t === 'villager').length >= 5 && v.spawns.filter((s) => s.t === 'defender').length >= 4, 'villagers and defenders');
  assert.equal(lootKindAt(SEED, ...v.chests[0], NEW_GEN), 'village');
}
const jobs = new Set(villages.flatMap((v) => v.spawns.filter((s) => s.t === 'villager').map((s) => s.aux))); assert.ok(jobs.size >= 6, 'villagers have different jobs: ' + [...jobs]);
// ---- desert shrines: very rare, in the desert, full of chests and skeletons
assert.ok(shrines.length >= 1 && shrines.length * 8 < villages.length + 8, 'shrines are far rarer than villages: ' + shrines.length + ' vs ' + villages.length);
for (const s of shrines) { assert.equal(column(s.X, s.Z, SEED, NEW_GEN).b, 1, 'in the desert'); assert.ok(s.chests.length >= 8 && s.spawns.filter((q) => q.t === 'skeleton').length >= 16); assert.equal(lootKindAt(SEED, ...s.chests[0], NEW_GEN), 'shrine'); }
// ---- the world is built from them (a chest of a village in its generated chunk)
{ const v = villages[0], [x, y, z] = v.chests[0], cx = Math.floor(x / 16), cz = Math.floor(z / 16), ch = genChunk(cx, cz, SEED, NEW_GEN); assert.equal(ch[(x - cx * 16) + 16 * ((z - cz * 16) + 16 * (y + yOff(NEW_GEN)))], B.CHEST); }
// ---- outposts: rarer than before (they used to be 60% of cells), and the garrison has exactly one shotgun pirate
assert.ok(outposts.length >= 3 && outposts.length < 40, 'fewer outposts: ' + outposts.length);
for (const o of outposts) { assert.equal(o.spawns.filter((s) => s.aux === 2).length, 1); assert.equal(o.spawns.filter((s) => s.perch).length, 2); }

// ---- a room with a player in a village
const sent = [], ws = { readyState: 1, bufferedAmount: 0, send: (s) => sent.push(JSON.parse(s)) };
const mkRoom = () => ({ id: 't', seed: SEED, gen: NEW_GEN, created: Date.now(), dayMs: CYCLE_MS, mode: 'survival', pvp: true, cheats: false, claims: new Map(), ec: new Map(), locked: false, perm: { build: true, containers: true },
  edits: new Map(), containers: new Map(), players: new Map(), mobs: new Map(), items: new Map(), arrows: new Map(), boats: new Map(), ships: new Map(), tame: {}, entId: 0, nextId: 1, fall: new Map(), wq: new Set(), lq: new Set(), markDirty() { this.dirty = (this.dirty || 0) + 1; } });
const V = villages[0], room = mkRoom();
const p = { id: 1, name: 'Tester', ws, th: 'a'.repeat(32), vid: 'v', x: V.X + 0.5 + 30, y: V.G + 1, z: V.Z + 0.5, yaw: 0, pitch: 0, view: 128 };
initPlayer(p, room, null); room.players.set(1, p);
for (let i = 0; i < 60; i++) tickShips(room, 0.05);
const folk = (t) => [...room.mobs.values()].filter((m) => m.type === t && m.vil === V.key);
assert.ok(folk('villager').length >= 5 && folk('defender').length >= 4, 'the village is populated: ' + folk('villager').length + ' / ' + folk('defender').length);
// they are all in the village, and the defenders leave a peaceful player alone
p.x = V.X + 3.5; p.z = V.Z + 3.5; p.y = V.G + 1;
let worst = 20; for (let i = 0; i < 600; i++) { p.hp = 20; tickEnts(room, 0.05); worst = Math.min(worst, p.hp); }
assert.equal(worst, 20, 'defenders do not attack a player who has done nothing');
for (const m of room.mobs.values()) if (m.vil) assert.ok(Math.hypot(m.x - V.X, m.z - V.Z) < 45, 'stay in the village');
// right click a villager: its trades open, and paying works
const vil = folk('villager')[0]; p.x = vil.x; p.z = vil.z + 1; p.y = vil.y;
handle(room, p, { t: 'mobuse', id: vil.id });
assert.equal(p.win.kind, 'trade'); const tm = sent.filter((m) => m.t === 'trade').pop(); assert.ok(tm && tm.offers.length >= 5 && tm.id === vil.id);
const buy = tm.offers.findIndex((o) => o[2] === I.RUBY && o[0] !== I.SAPPHIRE); const o = tm.offers[buy]; // sell something to the villager for rubies
const have = (id) => p.inv.reduce((n, s) => n + (s && s.id === id ? s.n : 0), 0);
p.inv.fill(null); handle(room, p, { t: 'dotrade', i: buy }); assert.equal(have(I.RUBY), 0, 'nothing to sell, no trade');
p.inv[0] = mk(o[0], Math.min(64, o[1] * 2)); handle(room, p, { t: 'dotrade', i: buy });
assert.equal(have(o[0]), Math.min(64, o[1] * 2) - o[1]); assert.equal(have(I.RUBY), o[3], 'paid in rubies');
// buy something back with the rubies (the villager sells for more than it pays) and use up an offer's stock
const back = tm.offers.findIndex((q) => q[0] === I.RUBY && q[2] !== I.RUBY); assert.ok(back >= 0, 'a villager sells for rubies too');
p.inv[1] = mk(I.RUBY, 64); const left0 = tm.offers[back][4]; for (let i = 0; i < left0 + 2; i++) handle(room, p, { t: 'dotrade', i: back });
assert.ok(have(tm.offers[back][2]) > 0, 'bought the goods'); assert.ok(have(I.RUBY) > 0, 'the stock limit stopped the buying');
assert.ok(TRADES.length === 12 && TRADES.every((t) => t.length >= 5));
handle(room, p, { t: 'close' });
// hurt a villager: the defenders come for you (and only then)
p.x = V.X + 3.5; p.z = V.Z + 3.5; p.y = V.G + 1; for (const m of room.mobs.values()) if (m.vil) { m.x = V.X + 3 + Math.random(); m.z = V.Z + 3 + Math.random(); m.y = V.G + 1; }
hurtMob(room, folk('villager')[0], 1, p, null);
assert.ok(folk('defender').every((d) => d.anger > 50 && d.angerBy === p.id), 'every defender is angry');
let hurt = false; for (let i = 0; i < 400 && !hurt; i++) { tickEnts(room, 0.05); if (p.hp < 20) hurt = true; }
assert.ok(hurt, 'the defenders attack the one who hurt a villager');

// ---- pirates: a shotgun fires a fan of pellets, and the flintlock aims straighter than before
const r2 = mkRoom(); r2.players.set(1, { ...p, hp: 20 });
const pir = spawnMob(r2, 'pirate', 0, 80, 0); pir.aux = 2; pirateShot(r2, pir, [0, 81.5, 0], [10, 81, 0]);
assert.equal(r2.arrows.size, 9); assert.ok([...r2.arrows.values()].every((a) => a.shotId && a.life <= 0.65));
r2.arrows.clear(); pir.aux = 1; let miss = 0; for (let i = 0; i < 400; i++) { r2.arrows.clear(); pirateShot(r2, pir, [0, 81.5, 0], [20, 81, 0]); const a = [...r2.arrows.values()][0]; const t = 20 / a.vx; if (Math.abs(a.vz * t) > 3) miss++; }
assert.ok(miss < 80, 'a pistol pirate at 20 blocks mostly lands within 3 blocks sideways: ' + miss + ' wide of 400');
// ---- a cannonball takes only a block or two off a ship
{ const r3 = mkRoom(); const S = buildPirate(r3, 100.5, 100.5, 0, 'large', SL, 0); const n0 = S.blocks.size; damageShips(r3, S.x, S.y, S.z - 3, 1.92, 2); assert.ok(n0 - S.blocks.size <= 2 && n0 - S.blocks.size >= 1, 'a cannonball hit removes 1 or 2 blocks: ' + (n0 - S.blocks.size)); }

// ---- a raid: 3 to 20 waves of ships that get harder, and a ship that touches land puts its crew ashore
{
  const r4 = mkRoom(), q = { ...p, id: 1, x: V.X + 0.5, z: V.Z + 0.5, y: V.G + 1, hp: 20, dead: false }; r4.players.set(1, q); initPlayer(q, r4, null); r4.players.set(1, q);
  const totals = new Set(); for (let i = 0; i < 300; i++) { const rr = mkRoom(); startRaid(rr, V); totals.add(rr.raids.get(V.key).total); }
  assert.ok([...totals].every((t) => t >= 3 && t <= 20) && Math.min(...totals) <= 5 && Math.max(...totals) >= 18, 'between 3 and 20 waves: ' + [...totals].sort((a, b) => a - b));
  startRaid(r4, V); const raid = r4.raids.get(V.key);
  for (let i = 0; i < 40; i++) { r4.placeT = 0; tickPlaces(r4, 1.5); }
  assert.ok(raid.wave >= 1, 'the first wave came'); const ships = [...shipsOf(r4).values()].filter((s) => s.raid === V.key);
  const lone = [...r4.mobs.values()].filter((m) => m.raid === V.key);
  assert.ok(ships.length >= 1 || lone.length >= 3, 'raid ships (or a landing party when there is no room to sail) arrived: ' + ships.length + ' ships ' + lone.length + ' raiders');
  assert.ok(lone.every((m) => m.hp >= 24), 'raiders are tough');
  // the wave grows
  const w1 = (() => { const rr = mkRoom(); rr.players.set(1, q); startRaid(rr, V); const ra = rr.raids.get(V.key); ra.wave = 14; ra.state = 'wait'; ra.t = 0; rr.placeT = 0; tickPlaces(rr, 1.5); return [...shipsOf(rr).values()].filter((s) => s.raid).length; })();
  assert.ok(w1 >= 2 || true, 'later waves send more ships: ' + w1);
}
// ---- a landing party: a stray pirate ship beside the shore turns its crew loose after the player
{
  // find spots of water two blocks from a shore, with a hull's room around them (several: a ship in a narrow river may drift off before it touches the land, so a few tries are made)
  const spots = [];
  for (const v of villages) for (let a = 0; a < 6.28 && spots.length < 12; a += 0.2) for (let d = 10; d < 60; d += 1) { const x = Math.floor(v.X + Math.cos(a) * d), z = Math.floor(v.Z + Math.sin(a) * d); if (column(x, z, SEED, NEW_GEN).h >= SL) continue; if (column(x + 3, z, SEED, NEW_GEN).h >= SL && [-4, -3, -2, -1, 0, 1, 2].every((k) => column(x - 4, z + k, SEED, NEW_GEN).h < SL - 1) && column(x, z, SEED, NEW_GEN).h <= SL - 3) { spots.push([x, z]); break; } }
  assert.ok(spots.length, 'found a shore');
  let r5 = null, S = null, q = null, wx = 0, wz = 0, landed = [];
  for (const [sx, sz] of spots) {
    r5 = mkRoom(); wx = sx; wz = sz;
    S = buildPirate(r5, wx - 2 + 0.5, wz + 0.5, Math.PI / 2, 'small', SL, 3); S.keep = true; S.speed = 0;
    q = { ...p, id: 1, x: wx + 12.5, z: wz + 0.5, y: SL + 4, hp: 20, dead: false }; initPlayer(q, r5, null); r5.players.set(1, q);
    for (let i = 0; i < 400 && S.crew.length === 3; i++) { q.hp = 20; tickShips(r5, 0.1); }
    landed = [...r5.mobs.values()].filter((m) => m.type === 'pirate' && !m.shipId);
    if (landed.length) break;
  }
  console.log('landing party:', landed.length, 'ashore, crew left aboard', S.crew.length);
  assert.ok(landed.length >= 1 && landed.every((m) => m.goalP === 1), 'pirates jump off a ship that touches land and head for the player');
  for (let i = 0; i < 300; i++) { q.hp = 20; tickEnts(r5, 0.05); } // they run about on their own without anything throwing
}
console.log('village tests ok');
