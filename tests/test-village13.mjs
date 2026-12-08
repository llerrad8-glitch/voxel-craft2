// Generation 13: rubies and sapphires in blocks, doors in the village houses, villages that lay themselves out differently every time, and land that blends into what stands on it.
import assert from 'node:assert/strict';
import { B, BLOCKS, NEW_GEN, yOff, genChunk, column, seaOf, isDoor, doorUpper, doorOpen, isSolid, CS, CH, idx } from '../public/shared/world.js';
import { I, matchRecipe, blockDrops, canHarvest } from '../public/shared/items.js';
import { structuresIn } from '../public/shared/structures.js';
import { tickDoors } from '../server/doors.js';
import { blockAt } from '../server/world.js';
import { spawnMob } from '../server/ents.js';

assert.equal(NEW_GEN, 15);
// ---- blocks of ruby and sapphire: nine gems make one, one makes nine again, and they have a texture, a name and a hardness
for (const [gem, blk, name] of [[I.RUBY, B.RUBY_BLOCK, 'Block of Ruby'], [I.SAPPHIRE, B.SAPPHIRE_BLOCK, 'Block of Sapphire']]) {
  assert.equal(BLOCKS[blk].n, name); assert.ok(BLOCKS[blk].t[0] >= 157);
  const r = matchRecipe(new Array(9).fill(gem), 3, 3); assert.equal(r && r.out, blk, name + ' from nine gems');
  const back = matchRecipe([blk, 0, 0, 0, 0, 0, 0, 0, 0], 3, 3); assert.ok(back && back.out === gem && back.n === 9, 'nine gems back from ' + name);
  assert.equal(blockDrops(blk, { id: 292 })[0][0], blk, name + ' drops itself with an iron pickaxe'); assert.ok(canHarvest(blk, { id: 292 }) && canHarvest(blk, { id: 294 }), 'iron and diamond pickaxes mine it'); assert.ok(!canHarvest(blk, null) && !canHarvest(blk, { id: 291 }), 'bare hands and stone do not');
}

const SEED = 41, found = structuresIn(SEED, -2500, 2500, -2500, 2500, NEW_GEN);
const villages = [...new Map(found.filter((s) => s.kind === 'village').map((s) => [s.key, s])).values()];
assert.ok(villages.length >= 25, 'villages: ' + villages.length);
// ---- every house has a door (two blocks, a lower and an upper half, closed), with room to walk through it, and a villager inside
let houses = 0, doors = 0; const sigs = new Set(), sizes = new Set(), arms = new Set(), counts = new Set();
for (const v of villages) {
  const bl = v.blocks(), at = new Map(bl.map(([x, y, z, id]) => [x + ',' + y + ',' + z, id]));
  const ds = bl.filter(([, , , id]) => isDoor(id) && !doorUpper(id));
  assert.equal(ds.length, v.houses, v.key + ': one door per house'); houses += v.houses; doors += ds.length;
  for (const [x, y, z, id] of ds) {
    assert.ok(!doorOpen(id), 'closed'); assert.ok(doorUpper(at.get(`${x},${y + 1},${z}`)), 'its upper half'); assert.ok(isSolid(at.get(`${x},${y - 1},${z}`) ?? B.STONE) || at.get(`${x},${y - 1},${z}`) === undefined, 'a floor under it');
    let free = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = at.get(`${x + dx},${y},${z + dz}`); if (a === undefined || a === 0) free++; }
    assert.ok(free >= 1, 'the door can be walked through: ' + v.key);
  }
  assert.ok(v.houses >= 4 && v.villagers >= 5 && v.chests.length >= 3 && v.spawns.filter((s) => s.t === 'defender').length >= 4, v.key + ' is a populated village');
  counts.add(v.houses); arms.add(v.streets.length); sigs.add(v.houses + ':' + v.streets.map((s) => `${s.ax},${s.az},${s.len}`).join('/')); sizes.add(bl.length);
  // the houses stand along streets: every house door has a road block within three cells
  const roads = new Set(bl.filter(([, , , id]) => id === B.ROAD).map(([x, , z]) => x + ',' + z));
  for (const [x, , z] of ds) { let near = false; for (let dx = -3; dx <= 3 && !near; dx++) for (let dz = -3; dz <= 3; dz++) if (roads.has((x + dx) + ',' + (z + dz))) { near = true; break; } assert.ok(near, 'a door opens onto a street: ' + v.key); }
}
assert.ok(doors === houses && houses >= 150, 'doors: ' + doors);
assert.ok(sigs.size >= villages.length * 0.95, 'villages differ from each other: ' + sigs.size + ' layouts in ' + villages.length);
assert.ok(counts.size >= 6 && arms.size >= 3, 'different sizes and street plans: ' + [...counts].sort() + ' / ' + [...arms].sort());

// ---- the people open the doors: a villager that walks up to a closed door opens it, and it shuts after he leaves
const v0 = villages.find((v) => v.houses >= 5), [dx0, dy0, dz0] = v0.blocks().find(([, , , id]) => isDoor(id) && !doorUpper(id));
const room = { id: 't', seed: SEED, gen: NEW_GEN, created: Date.now(), mode: 'survival', claims: new Map(), ec: new Map(), edits: new Map(), containers: new Map(), players: new Map(), mobs: new Map(), items: new Map(), arrows: new Map(), boats: new Map(), ships: new Map(), tame: {}, entId: 0, nextId: 1, fall: new Map(), wq: new Set(), lq: new Set(), markDirty() { this.dirty = (this.dirty || 0) + 1; } };
const lo = () => blockAt(room, dx0, dy0, dz0, true);
assert.ok(isDoor(lo()) && !doorOpen(lo()), 'a closed door in the world');
const m = spawnMob(room, 'villager', dx0 + 0.5, dy0, dz0 + 3.5); m.type = 'villager';
for (let i = 0; i < 8; i++) tickDoors(room, 0.25); assert.ok(!doorOpen(lo()), 'nobody near: it stays shut');
m.x = dx0 + 1.4; m.z = dz0 + 0.5; for (let i = 0; i < 3; i++) tickDoors(room, 0.25); assert.ok(doorOpen(lo()), 'a villager beside the door opens it'); assert.ok(!isSolid(lo()), 'an open door can be walked through');
m.x = dx0 + 8; m.z = dz0 + 8; for (let i = 0; i < 8; i++) tickDoors(room, 0.25); assert.ok(!doorOpen(lo()) && isDoor(lo()), 'and it swings shut again behind him');
room.claims.set(`${Math.floor(dx0 / CS)},${Math.floor(dz0 / CS)}`, { dirty: false }); m.x = dx0 + 1.4; m.z = dz0 + 0.5; for (let i = 0; i < 4; i++) tickDoors(room, 0.25); assert.ok(!doorOpen(lo()), 'a protected chunk keeps its doors shut');

// ---- the land blends into the village: where the plan changes the ground, the ground changes gradually
const GROUND = new Set([B.GRASS, B.DIRT, B.SAND, B.STONE, B.SNOW, B.GRAVEL, B.SANDSTONE, B.PACKED_SNOW, B.ROAD, B.FARMLAND_WET]), SL = seaOf(NEW_GEN);
let cols = 0, steep = 0, worst = 0;
for (const v0 of villages.slice(0, 8)) {
  const v = structuresIn(SEED, v0.X, v0.X, v0.Z, v0.Z, NEW_GEN).find((q) => q.key === v0.key), T = v.terra, R = T.R, [x0, x1, z0, z1] = [v.box[0] - R, v.box[1] + R, v.box[2] - R, v.box[3] + R], W = x1 - x0 + 1, H = new Int16Array(W * (z1 - z0 + 1));
  for (let cz = Math.floor(z0 / CS); cz <= Math.floor(z1 / CS); cz++) for (let cx = Math.floor(x0 / CS); cx <= Math.floor(x1 / CS); cx++) { const d = genChunk(cx, cz, SEED, NEW_GEN); for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) { const wx = cx * CS + x, wz = cz * CS + z; if (wx < x0 || wx > x1 || wz < z0 || wz > z1) continue; let y = CH - 1; while (y > 0 && !GROUND.has(d[idx(x, y + yOff(NEW_GEN), z)])) y--; H[(wz - z0) * W + wx - x0] = y; } }
  const dist = (x, z) => { let m = 1e9; for (const r of T.rects) { const a = Math.max(r[0] - x, 0, x - r[1]), b = Math.max(r[2] - z, 0, z - r[3]); m = Math.min(m, Math.hypot(a, b)); } return m; };
  for (let z = z0 + 1; z <= z1; z++) for (let x = x0 + 1; x <= x1; x++) { const q = dist(x, z); if (q < 0.5 || q > 8) continue; const h = H[(z - z0) * W + x - x0]; if (h <= SL) continue; for (const o of [H[(z - z0) * W + x - 1 - x0], H[(z - 1 - z0) * W + x - x0]]) { if (o <= SL) continue; const s = Math.abs(h - o); cols++; if (s >= 3) steep++; worst = Math.max(worst, s); } }
  // inside the plan the ground is exactly the village's level (on the cells nothing was built on)
  const built = new Set(v.blocks().map(([x, , z]) => x + ',' + z)); let flatN = 0, flatOk = 0;
  for (const r of T.rects.slice(0, 6)) for (let z = r[2]; z <= r[3]; z += 2) for (let x = r[0]; x <= r[1]; x += 2) { if (built.has(x + ',' + z) || column(x, z, SEED, NEW_GEN).h < SL) continue; flatN++; if (H[(z - z0) * W + x - x0] === v.G) flatOk++; }
  assert.ok(flatN > 5 && flatOk >= flatN * 0.97, `the plan is levelled to the village: ${flatOk} of ${flatN}`);
}
assert.ok(cols > 2000 && steep / cols < 0.02, `the first eight blocks round a village are not cliffs: ${(100 * steep / cols).toFixed(2)}% of ${cols} steps are 3 or more (worst ${worst})`);

// ---- the desert fades in: beside the sea the dunes are low, and the grass gives way to sand in patches
{
  let landEdge = 0, sandInGrass = 0, n = 0;
  for (let x = -2400; x <= 2400; x += 24) for (let z = -2400; z <= 2400; z += 24) { const c = column(x, z, SEED, NEW_GEN); if (c.b !== 1) continue; if (column(x + 24, z, SEED, NEW_GEN).h < SL || column(x - 24, z, SEED, NEW_GEN).h < SL || column(x, z + 24, SEED, NEW_GEN).h < SL || column(x, z - 24, SEED, NEW_GEN).h < SL) { landEdge++; n++; if (c.h > SL + 12) sandInGrass++; } }
  assert.ok(landEdge >= 5 && sandInGrass / n < 0.1, 'desert next to the sea stays low: ' + sandInGrass + ' of ' + n);
  let mixed = 0, tried = 0; for (let x = -2400; x <= 2400; x += 7) for (let z = -2400; z <= 2400; z += 40) { const c = column(x, z, SEED, NEW_GEN); if (c.b === 0 && c.h > SL + 6) { tried++; if (c.k === 1) mixed++; } }
  assert.ok(mixed > 0 && mixed / tried < 0.2, 'a little sand in the grass near the desert, not all of it: ' + mixed + '/' + tried);
}
console.log(`generation 13 tests ok (${villages.length} villages, ${houses} doors, ${sigs.size} layouts)`);
