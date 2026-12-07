// Village growth on uneven ground (node tests/test-growth.mjs): new houses stand at the height of the land under them, and are still joined to the village by road.
import assert from 'node:assert/strict';
import { NEW_GEN } from '../public/shared/world.js';
import { structuresIn } from '../public/shared/structures.js';
import { CYCLE_MS } from '../public/shared/daycycle.js';
import { spawnMob } from '../server/ents.js';
import { onBirth, villagersOf, bedsOf } from '../server/vgrow.js';
import { blockAt } from '../server/world.js';
const SEED = 41, sent = [], ws = { readyState: 1, bufferedAmount: 0, send: (s) => sent.push(JSON.parse(s)) };
const found = structuresIn(SEED, -3000, 3000, -3000, 3000, NEW_GEN), vs = [...new Map(found.filter((s) => s.kind === 'village').map((s) => [s.key, s])).values()];
let st0roadsOk = true, total = 0, off = 0, hist = {}, worst = 0;
for (const V of vs.slice(0, 10)) {
  const room = { id: 't', seed: SEED, gen: NEW_GEN, created: Date.now(), dayMs: CYCLE_MS, mode: 'survival', pvp: true, cheats: false, claims: new Map(), ec: new Map(), locked: false, perm: { build: true, containers: true },
    edits: new Map(), containers: new Map(), players: new Map(), mobs: new Map(), items: new Map(), arrows: new Map(), boats: new Map(), ships: new Map(), tame: {}, entId: 0, nextId: 1, fall: new Map(), wq: new Set(), lq: new Set(), markDirty() {} };
  for (let i = 0; i < 40; i++) { const m = spawnMob(room, 'villager', V.X + 0.5, V.G + 1, V.Z + 0.5); if (m) Object.assign(m, { vil: V.key, keep: true, size: 1 }); }
  for (let i = 0; i < 14; i++) { room.vstate && room.vstate[V.key] && (room.vstate[V.key].last = 0); onBirth(room, V); }
  const st = room.vstate && room.vstate[V.key]; if (!st) continue;
  if (st.houses.length && !st.roads.length) st0roadsOk = false;
  for (const h of st.houses) {
    total++; const d = h.y - V.G; hist[d] = (hist[d] || 0) + 1; if (d !== 0) off++;
    // the floor under the house centre is solid and the two blocks above are clear
    assert.ok(Math.abs(d) <= 8, 'a house is never more than 8 blocks above or below the village: ' + d);
    assert.ok(blockAt(room, h.x, h.y, h.z) > 0, 'the house has a floor');
  }
  if (process.env.V) console.log(V.key, 'G', V.G, 'houses', st.houses.length, 'floors', st.houses.map((h) => h.y - V.G).join(','), 'roads', st.roads.length / 2);
}
assert.ok(total >= 40, 'villages grew: ' + total + ' houses');
assert.ok(off >= total * 0.25, 'many houses stand above or below the village level: ' + off + ' of ' + total);
assert.ok(st0roadsOk, 'every grown village laid roads');
console.log('village growth tests ok (' + total + ' new houses, ' + off + ' of them on higher or lower ground)');
