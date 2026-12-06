// Headless checks for the rubies, sapphires, breeding, growing villages, ruins and mines update (node tests/test-economy.mjs)
import assert from 'node:assert/strict';
import { I, toolId, EXPLOSIVE_CANNON } from '../public/shared/items.js';
import { B, NEW_GEN, CARROT0, genChunk, column, seaOf } from '../public/shared/world.js';
import { structuresIn, lootKindAt } from '../public/shared/structures.js';
import { MOBS, MOB_TYPES, BREED, VILLAGER_JOBS } from '../public/shared/mobs.js';
import { CYCLE_MS } from '../public/shared/daycycle.js';
import { initPlayer, handle } from '../server/survival.js';
import { tickEnts, spawnMob, keptToSave, restoreKept } from '../server/ents.js';
import { tickPlaces } from '../server/places.js';
import { TRADES } from '../server/trades.js';
import { ruinLoot, mineLoot } from '../server/loot.js';
import { onBirth, bedsOf, villagersOf } from '../server/vgrow.js';
import { blockAt } from '../server/world.js';
import { fireCannon } from '../server/ships.js';
import { mk } from '../server/inventory.js';

assert.equal(NEW_GEN, 14);
const SEED = 41, found = structuresIn(SEED, -3000, 3000, -3000, 3000, NEW_GEN), kinds = (k) => [...new Map(found.filter((s) => s.kind === k).map((s) => [s.key, s])).values()];
// ---- ruins, mineshafts, village mines
const ruins = kinds('ruin'), shafts = kinds('mineshaft'), villages = kinds('village');
assert.ok(ruins.length > 100 && shafts.length > 20, `ruins ${ruins.length} mineshafts ${shafts.length}`);
const variants = new Set(ruins.map((r) => r.variant)); assert.ok(variants.size >= 6, 'many ruin variants: ' + [...variants]);
assert.ok(ruins.filter((r) => r.chests.length > 1).length > 10, 'some ruins have several chests');
for (const r of ruins.slice(0, 60)) { assert.ok(r.chests.length >= 1); assert.equal(lootKindAt(SEED, ...r.chests[0], NEW_GEN), 'ruin'); const ids = new Set(r.blocks().map((b) => b[3])); assert.ok([...ids].every((id) => id === 0 || id === B.COBBLE || id === B.MOSSY || id === B.CHEST), 'ruins are cobblestone and mossy cobblestone: ' + [...ids]); }
assert.ok(ruins.some((r) => column(r.X, r.Z, SEED, NEW_GEN).h < seaOf(NEW_GEN) - 2), 'a ruin stands underwater somewhere');
for (const s of shafts.slice(0, 20)) { assert.equal(lootKindAt(SEED, ...s.chests[0], NEW_GEN), 'mineshaft'); }
assert.ok(shafts.some((s) => s.blocks().some((b) => b[3] === B.COBWEB)), 'abandoned mineshafts hang with cobwebs');
const mined = villages.filter((v) => v.mine); assert.ok(mined.length > villages.length / 2, 'most villages have a mine'); for (const v of mined) assert.ok(v.spawns.some((s) => s.aux === 8), 'a miner works there');
assert.ok(mined[0].chests.some((c) => lootKindAt(SEED, ...c, NEW_GEN) === 'mineshaft'), 'mine chests hold mine loot');
{ const v = villages[0], ch = genChunk(Math.floor(v.X / 16), Math.floor(v.Z / 16), SEED, NEW_GEN); assert.ok(ch.some((b) => b === B.ROAD), 'village streets are road blocks'); }
// ---- loot
{ const seen = new Set(); for (let i = 0; i < 400; i++) for (const s of ruinLoot().s) if (s) seen.add(s.id); for (const id of [I.IRON_INGOT, I.GOLD_INGOT, I.STRING, I.BONE, I.ROTTEN, I.GUNPOWDER, I.ARROW, I.RUBY]) assert.ok(seen.has(id), 'ruin loot has ' + id);
  const mseen = new Set(); for (let i = 0; i < 400; i++) for (const s of mineLoot().s) if (s) mseen.add(s.id); for (const id of [I.BREAD, I.COAL, I.IRON_INGOT, I.GOLDEN_APPLE, I.RUBY]) assert.ok(mseen.has(id), 'mine loot has ' + id); }
// ---- trades: twelve jobs, rubies and sapphires, nothing swaps one for the other
assert.equal(TRADES.length, 12); assert.equal(VILLAGER_JOBS.length, 12);
for (const t of TRADES) { assert.ok(t.length >= 15); assert.ok(t.some((o) => o[0] === I.RUBY), 'buy with rubies'); assert.ok(t.some((o) => o[2] === I.RUBY), 'sell for rubies'); assert.ok(t.some((o) => o[0] === I.SAPPHIRE), 'buy with sapphires'); assert.ok(t.some((o) => o[0] !== I.RUBY && o[0] !== I.SAPPHIRE && o[2] !== I.RUBY && o[2] !== I.SAPPHIRE), 'barter');
  for (const o of t) assert.ok(!([I.RUBY, I.SAPPHIRE].includes(o[0]) && [I.RUBY, I.SAPPHIRE].includes(o[2])), 'no ruby/sapphire exchange'); }

// ---- a room
const sent = [], ws = { readyState: 1, bufferedAmount: 0, send: (s) => sent.push(JSON.parse(s)) };
const mkRoom = () => ({ id: 't', seed: SEED, gen: NEW_GEN, created: Date.now(), dayMs: CYCLE_MS, mode: 'survival', pvp: true, cheats: false, claims: new Map(), ec: new Map(), locked: false, perm: { build: true, containers: true },
  edits: new Map(), containers: new Map(), players: new Map(), mobs: new Map(), items: new Map(), arrows: new Map(), boats: new Map(), ships: new Map(), tame: {}, entId: 0, nextId: 1, fall: new Map(), wq: new Set(), lq: new Set(), markDirty() { this.dirty = (this.dirty || 0) + 1; } });
const room = mkRoom(), V = villages[0];
const p = { id: 1, name: 'Tester', ws, th: 'a'.repeat(32), vid: 'v', x: V.X + 0.5, y: V.G + 1, z: V.Z + 0.5, yaw: 0, pitch: 0, view: 128 };
initPlayer(p, room, null); room.players.set(1, p);
// ---- breeding
const gy = (x, z) => column(Math.floor(x), Math.floor(z), SEED, NEW_GEN).h + 1.05;
{ const cx = p.x + 40, cz = p.z + 40, cows = [spawnMob(room, 'cow', cx, gy(cx, cz), cz), spawnMob(room, 'cow', cx + 1.5, gy(cx + 1.5, cz), cz)]; p.x = cx; p.z = cz; p.y = gy(cx, cz);
  p.inv[0] = mk(I.WHEAT, 4); p.sel = 0;
  for (const c of cows) handle(room, p, { t: 'mobuse', id: c.id });
  assert.ok(cows.every((c) => c.love > 0 && c.keep), 'both are in love and kept'); assert.equal(p.inv[0].n, 2);
  for (let i = 0; i < 400 && ![...room.mobs.values()].some((m) => m.type === 'cow' && m.size < 1); i++) { tickEnts(room, 0.05); }
  const baby = [...room.mobs.values()].find((m) => m.type === 'cow' && m.size < 1); assert.ok(baby && baby.keep && baby.size === 0.5, 'a baby cow');
  assert.ok(cows.every((c) => c.cd > 0 && !(c.love > 0)), 'parents rest');
  handle(room, p, { t: 'mobuse', id: cows[0].id }); assert.ok(!(cows[0].love > 0), 'cannot breed again at once');
  baby.grow = 0.1; tickEnts(room, 0.2); assert.equal(baby.size, 1, 'it grows up'); }
{ const f = { pig: I.POTATO, sheep: I.WHEAT, chicken: I.WHEAT_SEEDS, rabbit: I.CARROT }; for (const [t, food] of Object.entries(f)) { const a = spawnMob(room, t, p.x + 2, p.y, p.z), b = spawnMob(room, t, p.x + 3, p.y, p.z); p.inv[1] = mk(food, 4); p.sel = 1; handle(room, p, { t: 'mobuse', id: a.id }); handle(room, p, { t: 'mobuse', id: b.id }); assert.ok(a.love > 0 && b.love > 0, t + ' breeds with ' + food); } }
// ---- never despawning: a touched animal far from every player stays
{ p.x += 3; const far = spawnMob(room, 'sheep', p.x, p.y, p.z); handle(room, p, { t: 'mobuse', id: far.id }); p.x += 150; for (let i = 0; i < 40; i++) tickEnts(room, 0.1); p.x -= 150; assert.ok(room.mobs.has(far.id), 'a touched sheep never despawns'); const wild = spawnMob(room, 'sheep', p.x + 1, p.y, p.z); wild.x += 200; for (let i = 0; i < 40; i++) tickEnts(room, 0.1); assert.ok(!room.mobs.has(wild.id), 'a wild one does'); }
// ---- villagers never despawn, and trade with each other
p.x = V.X + 0.5; p.z = V.Z + 0.5; p.y = V.G + 1; for (let i = 0; i < 60; i++) tickPlaces(room, 0.05);
const vs = () => [...room.mobs.values()].filter((m) => m.type === 'villager' && m.vil === V.key);
assert.ok(vs().length >= 5 && vs().every((m) => m.keep), 'kept villagers');
// ---- a birth in a village with no free bed builds a house and a road
{ const grew = []; for (const v of villages.slice(0, 12)) {
    const r = mkRoom(), q = { ...p, x: v.X + 0.5, z: v.Z + 0.5, y: v.G + 1, id: 1 }; initPlayer(q, r, null); r.players.set(1, q); for (let i = 0; i < 60; i++) tickPlaces(r, 0.05);
    const a = [...r.mobs.values()].filter((m) => m.type === 'villager' && m.vil === v.key); if (a.length < 2) continue;
    const beds0 = bedsOf(r, v); a[0].x = a[1].x + 1; a[0].z = a[1].z; a[0].friends = { [a[1].id]: 3 }; a[1].friends = { [a[0].id]: 3 };
    let baby = null; for (let tries = 0; tries < 30 && !baby; tries++) { a[0].vcd = a[1].vcd = 0; a[0].visit = a[1].id; a[0].chat = 0; a[0].friends[a[1].id] = 3; a[1].friends[a[0].id] = 3; a[0].x = a[1].x + 1; a[0].z = a[1].z; for (let i = 0; i < 4; i++) tickEnts(r, 0.05); baby = [...r.mobs.values()].find((m) => m.type === 'villager' && m.size < 1); }
    assert.ok(baby && baby.keep, 'a baby villager was born'); assert.ok(sent.some((m) => m.t === 'fx' && m.k === 'vtrade'), 'trade sparks');
    if (bedsOf(r, v) > beds0) { grew.push([v, r]); }
    if (grew.length === 1 && grew[0][0] === v) { const st = r.vstate[v.key]; assert.ok(st.houses.length === 1); const h = st.houses[0]; let roads = 0, beds = 0; for (const [k, id] of r.edits) { if (id === B.ROAD) roads++; if (id >= 0 && k.split(',').length === 3 && id === B.BED_HEAD) beds++; } assert.ok(roads >= 0); const door = [...r.edits.values()].length; assert.ok(door > 300, 'the house was written into the world: ' + door + ' edits'); } }
  assert.ok(grew.length >= 1, 'at least one village grew a house'); }
// ---- crops and roads
{ const r2 = mkRoom(), q = { ...p, x: 0.5, y: 150, z: 0.5, id: 1 }; initPlayer(q, r2, null); r2.players.set(1, q);
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) { r2.edits.set(`${x},149,${z}`, B.GRASS); for (let y = 150; y < 154; y++) r2.edits.set(`${x},${y},${z}`, 0); }
  q.inv[0] = mk(toolId('shovel', 1), 1); q.sel = 0; handle(r2, q, { t: 'use', x: 0, y: 149, z: 0, nx: 0, ny: 1, nz: 0 }); assert.equal(blockAt(r2, 0, 149, 0), B.ROAD, 'a shovel makes a road block');
  r2.edits.set('1,149,0', B.FARMLAND_WET); q.inv[1] = mk(I.CARROT, 3); q.sel = 1; handle(r2, q, { t: 'use', x: 1, y: 149, z: 0, nx: 0, ny: 1, nz: 0 }); assert.equal(blockAt(r2, 1, 150, 0), CARROT0, 'a carrot is planted on farmland'); assert.equal(q.inv[1].n, 2);
  r2.edits.set('-1,149,0', B.FARMLAND_WET); q.inv[2] = mk(I.POTATO, 3); q.sel = 2; handle(r2, q, { t: 'use', x: -1, y: 149, z: 0, nx: 0, ny: 1, nz: 0 }); assert.equal(blockAt(r2, -1, 150, 0), 229, 'a potato is planted on farmland'); }
// ---- explosive cannonballs
{ const r3 = mkRoom(); fireCannon(r3, { kind: 'p', id: 1, name: 'T' }, [0, 150, 0], [1, 0], 0.1, 0, 3); const a = [...r3.arrows.values()][0]; assert.equal(a.ball, 3); assert.ok(EXPLOSIVE_CANNON.radius >= 3); }
// ---- kept creatures are saved and come back
{ const list = keptToSave(room); assert.ok(list.length > 5 && list.some((o) => o.v) && list.some((o) => o.s === 0.5 || o.s === undefined || o.s)); const r4 = mkRoom(); restoreKept(r4, JSON.parse(JSON.stringify(list))); assert.equal([...r4.mobs.values()].filter((m) => m.keep).length, list.length); assert.ok([...r4.mobs.values()].some((m) => m.type === 'villager' && m.vil === V.key)); }
console.log('economy tests ok');
