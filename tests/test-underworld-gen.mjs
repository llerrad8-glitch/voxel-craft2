// Headless checks for the Underworld's terrain (generation 15): layers, obsidian, bedrock, ores, lava, fire, and that the overworld above it is unchanged.
import assert from 'node:assert/strict';
import { B, CS, CH, UW, CHT, NEW_GEN, yOff, yMin, genChunk, isFire, isBasalt, isFlammable, normGen, BLOCKS, PLACEABLE } from '../public/shared/world.js';
import { uwShape, uwFloor, UW_LAVA } from '../public/shared/underworld.js';
import { ITEMS } from '../public/shared/items.js';

assert.equal(NEW_GEN, 15); assert.equal(normGen(15), 15); assert.equal(UW, 150); assert.equal(yOff(15), 150); assert.equal(yOff(14), 0); assert.equal(yMin(15), -150);
assert.ok(CHT === CH + UW);
const at = (d, x, y, z) => d[x + CS * (z + CS * (y + UW))]; // world height y (-150 .. 255) in a generation-15 chunk array
const SEEDS = [41, 7, 12345];
let total = {}, cols = 0, thick = { 6: 0, 7: 0, other: 0 }, exposedBed = 0, exposedObs = 0, maxRun = 0, fireOnBasalt = 0, fireElsewhere = 0, logs = 0, waterN = 0;
for (const seed of SEEDS) for (let cz = -3; cz <= 2; cz++) for (let cx = -3; cx <= 2; cx++) {
  const d = genChunk(cx, cz, seed, 15), d14 = genChunk(cx, cz, seed, 14);
  assert.equal(d.length, CS * CS * CHT);
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    cols++;
    // the overworld part is generation 14's exactly, except that its bedrock floor is obsidian and a few deep stones are adamantine ore
    for (let y = 0; y < CH; y++) {
      const a = at(d, x, y, z), b = d14[x + CS * (z + CS * y)];
      if (a !== b) assert.ok((y === 0 && b === B.BEDROCK && a === B.OBSIDIAN) || (a === B.ADAMANTINE_ORE && (b === B.STONE || b === B.DEEPSLATE) && y >= 3 && y <= 22), `overworld differs at ${y}: ${a} vs ${b}`);
    }
    assert.equal(at(d, x, 0, z), B.OBSIDIAN, 'the old bedrock layer is obsidian');
    assert.notEqual(at(d, x, 1, z), B.BEDROCK);
    assert.equal(at(d, x, -150, z), B.BEDROCK, 'bedrock under the Underworld');
    // obsidian layer: count down from y = 0
    let run = 0; for (let y = 0; y >= -20 && at(d, x, y, z) === B.OBSIDIAN; y--) run++;
    maxRun = Math.max(maxRun, run); thick[run === 6 ? 6 : run === 7 ? 7 : 'other']++;
    assert.ok(run >= 3, 'obsidian at least 3 deep even where a cave cuts it');
    for (let y = -150; y < 0; y++) {
      const id = at(d, x, y, z); total[id] = (total[id] || 0) + 1;
      if (isFire(id)) { if (isBasalt(at(d, x, y - 1, z))) fireOnBasalt++; else fireElsewhere++; }
      if (id === B.CHARRED_LOG) logs++;
      if (id === 5 || (id >= 23 && id <= 30)) waterN++;
    }
    if (at(d, x, -149, z) === 0 || at(d, x, -149, z) === B.LAVA) exposedBed++;
    if (at(d, x, -6, z) === 0 || at(d, x, -3, z) === 0) exposedObs++;
  }
}
console.log('columns', cols, 'obsidian thickness', thick, 'max run', maxRun, 'bedrock exposed by a cave', exposedBed, 'obsidian exposed by a cave', exposedObs);
assert.ok(maxRun <= 7, 'obsidian is never deeper than 7');
assert.ok((thick[6] + thick[7]) / cols > 0.9, 'obsidian is 6 or 7 deep almost everywhere (caves cut the rest)');
assert.ok(thick[6] > cols * 0.2 && thick[7] > cols * 0.2, 'both thicknesses occur');
assert.ok(exposedBed / cols < 0.08 && exposedObs / cols < 0.08, 'bedrock and obsidian are only exposed by the occasional cave');
for (const id of [B.LAVA, B.BASALT, B.BS_COAL, B.BS_GOLD, B.BS_ADAMANTINE, B.MAGMA, B.OBSIDIAN, B.FIRE, B.CHARRED_LOG, B.DEAD_BUSH, B.BEDROCK, 0]) assert.ok(total[id] > 0, 'the Underworld has block ' + id);
assert.ok(total[B.BS_ADAMANTINE] < total[B.BS_GOLD] && total[B.BS_GOLD] < total[B.BS_COAL], 'adamantine is rarer than gold, gold rarer than coal: ' + [total[B.BS_ADAMANTINE], total[B.BS_GOLD], total[B.BS_COAL]]);
assert.equal(waterN, 0, 'no water in the Underworld');
assert.ok(fireOnBasalt > 20 && fireElsewhere === 0, 'fire stands on basalt: ' + fireOnBasalt + ' / ' + fireElsewhere);
assert.ok(total[B.LAVA] > total[B.BASALT] * 0.05, 'lava oceans');
// the open space is covered by a thick roof, and the ground is thick: the layers cannot show by themselves
for (let x = -800; x < 800; x += 7) for (let z = -800; z < 800; z += 7) {
  const s = uwShape(x, z, 41);
  assert.ok(s.c <= -32, 'roof underside is deep'); assert.ok(s.c + 0 <= -s.t - 20, 'at least 20 blocks of roof between the open space and the obsidian'); assert.ok(s.f >= -143 && s.f <= -58); assert.ok([6, 7].includes(s.t));
}
// the same chunk twice is the same chunk
{ const a = genChunk(5, -4, 99, 15), b = genChunk(5, -4, 99, 15); assert.ok(a.every((v, i) => v === b[i]), 'deterministic'); }
// older generations are untouched: arrays 256 tall, bedrock floor
{ const d = genChunk(0, 0, 41, 14); assert.equal(d.length, CS * CS * CH); assert.equal(d[0], B.BEDROCK); }
// items and blocks
for (const id of [B.BASALT, B.BS_COAL, B.BS_GOLD, B.BS_ADAMANTINE, B.ADAMANTINE_ORE, B.ADAMANTINE_BLOCK, B.MAGMA, B.CHARRED_LOG]) assert.ok(ITEMS.has(id) && PLACEABLE.has(id), 'item ' + BLOCKS[id].n);
assert.ok(!ITEMS.has(B.FIRE) && !ITEMS.has(B.CINDER_FLAME), 'a flame is not an item');
assert.ok(isFlammable(B.LOG) && isFlammable(B.LEAVES) && isFlammable(B.WOOL) && isFlammable(B.GRASS_PLANT) && isFlammable(B.GRASS) && isFlammable(B.PLANKS) && !isFlammable(B.STONE) && !isFlammable(B.BASALT) && !isFlammable(B.OBSIDIAN));
// overworld adamantine ore exists but is very rare
{ let n = 0, diamonds = 0; for (let cz = 0; cz < 8; cz++) for (let cx = 0; cx < 8; cx++) { const d = genChunk(cx, cz, 41, 15); for (let y = 0; y < 40; y++) for (let i = 0; i < 256; i++) { const v = d[(y + UW) * 256 + i]; if (v === B.ADAMANTINE_ORE) n++; if (v === B.DIAMOND || v === B.DS_DIAMOND) diamonds++; } }
  console.log('overworld adamantine', n, 'diamonds', diamonds); assert.ok(n > 0 && n < diamonds, 'adamantine ore is rarer than diamond'); }
console.log('underworld terrain tests ok');
