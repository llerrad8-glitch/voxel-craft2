// Headless checks for villages, trading, defenders, desert shrines, pirate raids and pirates leaving their ships (node tests/test-folk.mjs)
import assert from 'node:assert/strict';
import { I } from '../public/shared/items.js';
import { NEW_GEN, seaOf } from '../public/shared/world.js';
import { structuresIn, lootKindAt } from '../public/shared/structures.js';
import { JOBS, MOB_TYPES } from '../public/shared/mobs.js';
import { CYCLE_MS } from '../public/shared/daycycle.js';
import { initPlayer, handle } from '../server/survival.js';
import { mk } from '../server/inventory.js';
import { tickEnts, hurtMob } from '../server/ents.js';
import { shipsOf } from '../server/ships.js';
import { startRaid } from '../server/folk.js';
const sent = [], ws = { readyState: 1, bufferedAmount: 0, send: (s) => sent.push(JSON.parse(s)) };
const mkRoom = (seed) => ({ id: 't', seed, gen: NEW_GEN, created: Date.now(), dayMs: CYCLE_MS, mode: 'survival', pvp: true, cheats: false, claims: new Map(), ec: new Map(), locked: false, perm: { build: true, containers: true },
  edits: new Map(), containers: new Map(), players: new Map(), mobs: new Map(), items: new Map(), arrows: new Map(), boats: new Map(), ships: new Map(), tame: {}, entId: 0, nextId: 1, fall: new Map(), wq: new Set(), lq: new Set(), markDirty() { this.dirty = (this.dirty || 0) + 1; } });
const seed = 41, found = structuresIn(seed, -3000, 3000, -3000, 3000), kinds = (k) => found.filter((s) => s.kind === k);
const outposts = kinds('outpost').length, villages = kinds('village');
assert.ok(villages.length >= 5, 'villages exist: ' + villages.length);
assert.ok(villages.length > outposts, 'villages are more common than outposts (' + villages.length + ' vs ' + outposts + ')');
const v = villages[0];
assert.ok(v.water && v.slots.filter((s) => s[3] === 'v').length >= 8 && v.slots.filter((s) => s[3] === 'd').length === 4, 'villagers and four defenders');
assert.equal(lootKindAt(seed, ...v.chests[0]), 'village');
const sh = kinds('shrine'); assert.ok(sh.length >= 1 && sh[0].chests.length >= 10 && sh[0].slots.length >= 12); assert.equal(lootKindAt(seed, ...sh[0].chests[0]), 'shrine');
assert.ok(MOB_TYPES.includes('villager') && MOB_TYPES.includes('defender'));
const room = mkRoom(seed);
const p = { id: 1, name: 'Tester', ws, th: 'a'.repeat(32), vid: 'v', x: v.X + 0.5, y: v.L + 2, z: v.Z + 6.5, yaw: 0, pitch: 0, view: 128 };
initPlayer(p, room, null); room.players.set(1, p);
for (let i = 0; i < 40; i++) tickEnts(room, 0.05);
const mobs = (t) => [...room.mobs.values()].filter((m) => m.type === t && m.village);
assert.ok(mobs('villager').length >= 8 && mobs('defender').length === 4, 'the village is populated: ' + mobs('villager').length + ' / ' + mobs('defender').length);
for (let i = 0; i < 200; i++) tickEnts(room, 0.05);
for (const m of [...mobs('villager'), ...mobs('defender')]) assert.ok(Math.hypot(m.x - v.X, m.z - v.Z) < 40, 'folk stay in the village');
const vil = mobs('villager')[0]; vil.x = p.x; vil.z = p.z + 2; vil.y = p.y; vil.aux = 0;
sent.length = 0; handle(room, p, { t: 'mobuse', id: vil.id });
const tr = sent.find((m) => m.t === 'trade'); assert.ok(tr && tr.name === 'Farmer' && tr.offers.length === JOBS[0].offers.length, 'the trade offers are sent');
p.inv.fill(null); p.inv[0] = mk(I.WHEAT, 12);
handle(room, p, { t: 'trade', id: vil.id, i: 0 });
assert.ok(p.inv.some((s) => s && s.id === I.IRON_INGOT && s.n === 1) && !p.inv.some((s) => s && s.id === I.WHEAT), 'wheat traded for iron');
handle(room, p, { t: 'trade', id: vil.id, i: 0 }); assert.equal(p.inv.filter((s) => s && s.id === I.IRON_INGOT).reduce((a, s) => a + s.n, 0), 1, 'cannot trade without the goods');
const defs = mobs('defender'); for (const d of defs) { d.x = p.x + 3; d.z = p.z; d.y = p.y; }
const hp0 = p.hp; for (let i = 0; i < 120; i++) tickEnts(room, 0.05);
assert.equal(p.hp, hp0, 'defenders do not attack an innocent player');
hurtMob(room, vil, 1, p, [0, 0, 0]);
assert.ok(defs.every((d) => d.anger > 0 && d.angerBy === p.id), 'defenders turn on the attacker');
for (const d of defs) { d.x = p.x + 1.2; d.z = p.z; d.y = p.y; d.atkT = 0; }
for (let i = 0; i < 20; i++) tickEnts(room, 0.05);
assert.ok(p.hp < hp0, 'and hit them');
p.hp = 20;
for (const [id, m] of [...room.mobs]) if (m.type === 'defender') room.mobs.delete(id);
assert.ok(startRaid(room, v, 3)); const raid = room.raids.get(v.key); assert.equal(raid.n, 3); raid.nextAt = 0; // (the game waits real seconds between waves)
let ships = 0, landed = 0;
for (let i = 0; i < 3000 && !landed; i++) { p.hp = 20; p.x = v.X + 0.5; p.z = v.Z + 6.5; room.folkT = 0; tickEnts(room, 0.05); ships = Math.max(ships, [...shipsOf(room).values()].filter((s) => s.raid === raid).length); landed = [...room.mobs.values()].filter((m) => m.raid === raid && m.type === 'pirate' && !m.shipId).length; }
assert.ok(ships >= 1, 'raid ships appeared'); assert.ok(landed >= 1, 'pirates jumped off at the shore and are on foot (' + landed + ')');
const rp = [...room.mobs.values()].find((m) => m.raid === raid && !m.shipId), d0 = Math.hypot(rp.x - v.X, rp.z - v.Z);
for (let i = 0; i < 200; i++) { p.hp = 20; tickEnts(room, 0.05); }
console.log('raider distance to village', Math.round(d0), '->', Math.round(Math.hypot(rp.x - v.X, rp.z - v.Z)));
for (let i = 0; i < 40000 && room.raids.has(v.key); i++) { if (!raid.waveActive) raid.nextAt = 0; p.hp = 20; p.x = v.X + 0.5; p.z = v.Z + 6.5; for (const m of [...room.mobs.values()]) if (m.raid === raid) hurtMob(room, m, 999, p, [0, 0, 0]); room.folkT = 0; tickEnts(room, 0.05); }
assert.ok(!room.raids.has(v.key), 'the raid ran its course (' + raid.wave + ' waves)'); assert.equal(raid.wave, 3);
const s0 = sh[0], p2 = { ...p, id: 2, x: s0.X + 0.5, y: s0.L + 3, z: s0.Z + 12.5 }; room.players.delete(1); room.players.set(2, p2);
for (let i = 0; i < 40; i++) tickEnts(room, 0.05);
const sk = [...room.mobs.values()].filter((m) => m.type === 'skeleton' && m.shrine); assert.ok(sk.length >= 10, 'the shrine is full of skeletons: ' + sk.length);
console.log('folk tests ok');
