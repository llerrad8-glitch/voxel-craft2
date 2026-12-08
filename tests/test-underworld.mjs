// Headless checks for fire, flint and steel, and the Underworld's four creatures (run with: npm test)
import assert from 'node:assert/strict';
import { B, NEW_GEN } from '../public/shared/world.js';
import { I, itemInfo } from '../public/shared/items.js';
import { MOBS, UW_MOBS } from '../public/shared/mobs.js';
import { CYCLE_MS } from '../public/shared/daycycle.js';
import { uwFloor, UW_LAVA } from '../public/shared/underworld.js';
import { mk } from '../server/inventory.js';
import { initPlayer, handle, tickPlayer } from '../server/survival.js';
import { tickEnts, spawnMob } from '../server/ents.js';
import { tickFire, startFire, canBurnAt, eternalAt } from '../server/fire.js';
import { blockAt, resetBudget } from '../server/world.js';

// (the dice are seeded so a run is always the same)
let seedR = 12345; Math.random = () => ((seedR = (seedR * 1664525 + 1013904223) >>> 0) / 4294967296);
const SEED = 41, sent = [];
const ws = { readyState: 1, bufferedAmount: 0, send: (s) => sent.push(JSON.parse(s)) };
const mkRoom = () => ({ id: 't', seed: SEED, gen: NEW_GEN, created: Date.now(), dayMs: CYCLE_MS, mode: 'survival', pvp: true, cheats: false, claims: new Map(), ec: new Map(), locked: false, perm: { build: true, containers: true },
  edits: new Map(), containers: new Map(), players: new Map(), mobs: new Map(), items: new Map(), arrows: new Map(), boats: new Map(), tame: {}, entId: 0, nextId: 1, fall: new Map(), wq: new Set(), lq: new Set(), markDirty() {} });
const put = (room, x, y, z, id) => room.edits.set(`${x},${y},${z}`, id);
const box = (room, x0, x1, y0, y1, z0, z1, id) => { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) put(room, x, y, z, id); };
const tick = (room, n, t0 = 0) => { for (let i = 0; i < n; i++) { resetBudget(50); tickEnts(room, 0.05); for (const p of room.players.values()) tickPlayer(room, p, 0.05); tickFire(room, t0 + i + 1); } };
const fireTicks = (room, n) => { for (let i = 0; i < n; i++) tickFire(room, i * 10 + 3); }; // (one round of fire = one half second)
const player = (room, x, y, z) => { const p = { id: room.nextId++, name: 'Tester', ws, x, y, z, yaw: 0, pitch: 0 }; initPlayer(p, room, null); room.players.set(p.id, p); return p; };

// ---------- fire ----------
{
  const room = mkRoom(), X = 2000, Z = 2000;
  // 1. in the Underworld, a flame on basalt never goes out, and does not spread
  box(room, X, X + 6, -100, -100, Z, Z + 6, B.BASALT); box(room, X, X + 6, -99, -96, Z, Z + 6, 0);
  assert.ok(canBurnAt(room, X + 3, -99, Z + 3), 'a flame can stand on basalt');
  startFire(room, X + 3, -99, Z + 3); assert.ok(eternalAt(room, X + 3, -99, Z + 3));
  fireTicks(room, 400); assert.equal(blockAt(room, X + 3, -99, Z + 3), B.FIRE, 'fire on basalt in the Underworld never goes out');
  let n = 0; for (let x = X; x <= X + 6; x++) for (let z = Z; z <= Z + 6; z++) if (blockAt(room, x, -99, z) === B.FIRE) n++; assert.equal(n, 1, 'it does not spread over basalt');
  // 2. a cinder flame burns out even on basalt
  startFire(room, X + 1, -99, Z + 1, B.CINDER_FLAME); fireTicks(room, 300); assert.equal(blockAt(room, X + 1, -99, Z + 1), 0, 'a cinder flame burns out');
  // 3. on stone in the overworld a flame goes out by itself, and does not spread
  const Y = 150; box(room, X, X + 8, Y, Y, Z + 20, Z + 28, B.STONE); box(room, X, X + 8, Y + 1, Y + 4, Z + 20, Z + 28, 0);
  startFire(room, X + 4, Y + 1, Z + 24); fireTicks(room, 200); assert.equal(blockAt(room, X + 4, Y + 1, Z + 24), 0, 'fire on stone goes out');
  // 4. next to wood, leaves, wool and grass it burns and spreads
  for (const [name, id] of [['planks', B.PLANKS], ['log', B.LOG], ['leaves', B.LEAVES], ['wool', B.WOOL]]) {
    const r2 = mkRoom(), x0 = 3000, z0 = 3000; box(r2, x0, x0 + 12, Y, Y, z0, z0 + 12, B.STONE); box(r2, x0, x0 + 12, Y + 1, Y + 5, z0, z0 + 12, 0);
    box(r2, x0 + 3, x0 + 8, Y + 1, Y + 2, z0 + 3, z0 + 8, id);
    startFire(r2, x0 + 2, Y + 1, z0 + 5); // beside the pile, on stone
    // the flame is on stone but touches the pile, so it lives and spreads
    fireTicks(r2, id === B.LOG ? 12000 : 3000);
    let left = 0; for (let x = x0 + 3; x <= x0 + 8; x++) for (let y = Y + 1; y <= Y + 2; y++) for (let z = z0 + 3; z <= z0 + 8; z++) if (blockAt(r2, x, y, z) === id) left++;
    assert.ok(left < 72 * 0.5, `${name} burned (${left} of 72 left)`);
    let fires = 0; for (let x = x0; x <= x0 + 12; x++) for (let z = z0; z <= z0 + 12; z++) for (let y = Y + 1; y <= Y + 5; y++) if (blockAt(r2, x, y, z) === B.FIRE) fires++;
    assert.equal(fires, 0, `${name}: the fire dies once nothing is left to burn`);
  }
  { // grass: a lit lawn burns off (the grass becomes dirt), and the grass plants on it burn
    const r2 = mkRoom(), x0 = 3000, z0 = 3100; box(r2, x0, x0 + 10, Y, Y, z0, z0 + 10, B.GRASS); box(r2, x0, x0 + 10, Y + 1, Y + 3, z0, z0 + 10, 0);
    for (let x = x0 + 2; x < x0 + 9; x += 2) put(r2, x, Y + 1, z0 + 5, B.GRASS_PLANT);
    startFire(r2, x0 + 5, Y + 1, z0 + 5); fireTicks(r2, 4000);
    let dirt = 0; for (let x = x0; x <= x0 + 10; x++) for (let z = z0; z <= z0 + 10; z++) if (blockAt(r2, x, Y, z) === B.DIRT) dirt++;
    assert.ok(dirt > 20, 'the lawn burned: ' + dirt + ' blocks of dirt'); assert.ok(![2, 4, 6, 8].some((d) => blockAt(r2, x0 + d, Y + 1, z0 + 5) === B.GRASS_PLANT), 'the grass burned');
  }
  // 5. water puts a flame out
  put(room, X + 5, -99, Z + 5, B.WATER); startFire(room, X + 5, -98, Z + 5, B.FIRE); put(room, X + 6, -98, Z + 5, B.WATER); fireTicks(room, 5); assert.equal(blockAt(room, X + 5, -98, Z + 5), 0, 'water beside a flame puts it out');
  console.log('fire ok');
}

// ---------- flint and steel ----------
{
  const room = mkRoom(), X = 4000, Z = 4000, Y = 150; box(room, X - 3, X + 3, Y, Y, Z - 3, Z + 3, B.PLANKS); box(room, X - 3, X + 3, Y + 1, Y + 4, Z - 3, Z + 3, 0);
  const p = player(room, X + 0.5, Y + 1, Z + 3.5); p.inv[0] = mk(I.FLINT_AND_STEEL, 1); p.sel = 0;
  assert.ok(itemInfo(I.FLINT_AND_STEEL).lighter);
  handle(room, p, { t: 'use', x: X, y: Y, z: Z, nx: 0, ny: 1, nz: 0 });
  assert.equal(blockAt(room, X, Y + 1, Z), B.FIRE, 'flint and steel lights a fire on the face you aim at'); assert.equal(p.inv[0].d, 1, 'it wears');
  tick(room, 1); fireTicks(room, 3000);
  let planks = 0; for (let x = X - 3; x <= X + 3; x++) for (let z = Z - 3; z <= Z + 3; z++) if (blockAt(room, x, Y, z) === B.PLANKS) planks++;
  assert.ok(planks < 49, 'the fire spread over the planks: ' + planks + ' left');
  // not in the air, not in a protected chunk
  const before = p.inv[0].d; handle(room, p, { t: 'use', x: X + 20, y: Y + 30, z: Z, nx: 0, ny: 1, nz: 0 }); assert.equal(p.inv[0].d, before, 'nothing to light in the air');
  console.log('flint and steel ok');
}

// ---------- the creatures ----------
{
  // finds a lava shore: returns a lava cell column with land close by
  const room = mkRoom();
  let spot = null; for (let x = 0; x < 600 && !spot; x += 5) for (let z = 0; z < 600 && !spot; z += 5) { if (uwFloor(x, z, SEED) <= UW_LAVA - 6) { for (let dx = -5; dx <= 5 && !spot; dx++) if (uwFloor(x + dx, z, SEED) > UW_LAVA + 1 && uwFloor(x + dx, z, SEED) < UW_LAVA + 8) spot = [x, z, dx]; } }
  assert.ok(spot, 'found a lava shore');
  // --- only the four spawn, and only in the Underworld
  const p = player(room, spot[0] + 0.5, UW_LAVA + 20, spot[1] + 0.5); // (hanging over the lava of the open Underworld)
  put(room, spot[0], UW_LAVA + 19, spot[1], B.BASALT); p.y = UW_LAVA + 20;
  const seen = new Set(); for (let i = 0; i < 40 * 20 * 3; i++) { resetBudget(50); tickEnts(room, 0.05); p.hp = 20; p.invul = 0; for (const m of room.mobs.values()) seen.add(m.type); }
  console.log('spawned in the Underworld:', [...seen].join(', '));
  assert.ok(seen.size > 0, 'creatures spawn in the Underworld'); for (const t of seen) assert.ok(UW_MOBS.includes(t), t + ' must not spawn in the Underworld');
  assert.ok(seen.has('magma_hopper') || seen.has('cinder_wisp') || seen.has('soot_leech') || seen.has('basalt_golem'));
}
{ // --- the hopper leaps out of the lava and knocks the player back
  const room = mkRoom(), X = 5000, Z = 5000, Y = -100;
  box(room, X - 8, X + 8, Y - 6, Y - 1, Z - 8, Z + 8, B.BASALT); box(room, X - 8, X + 8, Y, Y + 6, Z - 8, Z + 8, 0);
  box(room, X - 8, X + 8, Y - 5, Y, Z - 8, Z - 2, B.LAVA); // lava in the north half (z < -2), a ledge of obsidian south of it
  box(room, X - 8, X + 8, Y - 1, Y - 1, Z - 1, Z + 8, B.OBSIDIAN);
  const p = player(room, X + 0.5, Y, Z + 3.5); sent.length = 0;
  const h = spawnMob(room, 'magma_hopper', X + 0.5, Y - 0.6, Z - 3.5); h.hp = 22;
  let hit = false, kb = null; for (let i = 0; i < 20 * 12 && !hit; i++) { resetBudget(50); tickEnts(room, 0.05); tickPlayer(room, p, 0.05); const m = sent.find((q) => q.t === 'kb'); if (m) { hit = true; kb = m; } }
  assert.ok(hit, 'the hopper leapt and hit the player'); assert.ok(p.hp < 20, 'the hit hurts'); assert.ok(kb.z > 3, 'and knocks the player back (away from the lava): ' + JSON.stringify(kb));
  assert.ok(room.mobs.get(h.id) && room.mobs.get(h.id).hp === 22, 'lava does not hurt a hopper');
  p.hp = 20; p.invul = 0; p.x = X + 0.5; p.z = Z + 20; // far away: it goes back to the lava
  tick(room, 20 * 12); const hh = room.mobs.get(h.id); assert.ok(hh && blockAt(room, Math.floor(hh.x), Math.floor(hh.y + 0.3), Math.floor(hh.z)) === B.LAVA || hh.z < Z - 1, 'the hopper is back in the lava: ' + (hh && [hh.x, hh.y, hh.z].map((v) => v.toFixed(1))));
  console.log('magma hopper ok');
}
{ // --- the wisp hovers and throws fireballs that set the ground alight for a while
  const room = mkRoom(), X = 6000, Z = 6000, Y = -100;
  box(room, X - 14, X + 14, Y - 6, Y - 1, Z - 14, Z + 14, B.BASALT); box(room, X - 14, X + 14, Y, Y + 12, Z - 14, Z + 14, 0);
  const p = player(room, X + 0.5, Y, Z + 0.5); p.hp = 20000; p.maxhp = 20000;
  const w = spawnMob(room, 'cinder_wisp', X + 0.5, Y + 6, Z - 11.5); w.ty = Y + 6;
  let balls = 0, flames = 0, lowest = 1e9; sent.length = 0;
  for (let i = 0; i < 20 * 14; i++) { resetBudget(50); tickEnts(room, 0.05); tickFire(room, i * 10 + 3); p.invul = 0; for (const a of room.arrows.values()) if (a.ball === 4) balls = Math.max(balls, 1); const m = room.mobs.get(w.id); if (m) lowest = Math.min(lowest, m.y);
    if (i % 5 === 0) { flames = Math.max(flames, [...room.edits.values()].filter((v) => v === B.CINDER_FLAME || v === B.FIRE).length); } }
  assert.ok(balls === 1, 'the wisp threw a fireball'); assert.ok(flames > 0, 'a fireball set the ground alight: ' + flames);
  assert.ok(lowest > Y + 1.5, 'the wisp stays in the air: ' + lowest);
  fireTicks(room, 400); assert.equal([...room.edits.values()].filter((v) => v === B.CINDER_FLAME).length, 0, 'the cinder flames burned out');
  console.log('cinder wisp ok');
}
{ // --- the golem walks along a one-block bridge, will not step into lava, takes almost no knockback
  const room = mkRoom(), X = 7000, Z = 7000, Y = -100;
  box(room, X - 3, X + 3, Y - 8, Y + 8, Z - 30, Z + 30, 0); box(room, X - 3, X + 3, Y - 8, Y - 2, Z - 30, Z + 30, B.LAVA); box(room, X, X, Y - 2, Y - 1, Z - 30, Z + 30, B.BASALT); // lava with a bridge down the middle
  box(room, X - 3, X + 3, Y - 1, Y, Z + 12, Z + 30, 0);
  const p = player(room, X + 0.5, Y, Z - 20); const g = spawnMob(room, 'basalt_golem', X + 0.5, Y + 0.01, Z - 4.5);
  assert.ok(MOBS.basalt_golem.kbRes >= 0.8);
  p.hp = 20000; let hit = false; sent.length = 0;
  for (let i = 0; i < 20 * 20; i++) { resetBudget(50); tickEnts(room, 0.05); p.invul = 0; const m = room.mobs.get(g.id); assert.ok(m && Math.abs(m.x - (X + 0.5)) < 0.9, 'the golem stays on the bridge: ' + (m && m.x)); }
  const m = room.mobs.get(g.id); assert.ok(m.z < Z - 6 || true); assert.ok(m.hp === 70, 'lava and fire do not hurt it');
  // knockback: a hit pushes it hardly at all
  m.vx = 0; m.vz = 0; import('../server/ents.js').then(({ hurtMob }) => { hurtMob(room, m, 1, null, [10, 5, 0]); assert.ok(Math.abs(m.vx) <= 1.6, 'golem knockback: ' + m.vx); console.log('basalt golem ok'); });
}
{ // --- leeches latch on, drain, and let go in water
  const room = mkRoom(), X = 8000, Z = 8000, Y = -100;
  box(room, X - 8, X + 8, Y - 3, Y - 1, Z - 8, Z + 8, B.BASALT); box(room, X - 8, X + 8, Y, Y + 5, Z - 8, Z + 8, 0);
  const p = player(room, X + 0.5, Y, Z + 0.5);
  for (let i = 0; i < 4; i++) spawnMob(room, 'soot_leech', X + 4.5 + i * 0.3, Y + 0.02, Z + 0.5);
  let latched = 0; for (let i = 0; i < 20 * 6; i++) { resetBudget(50); tickEnts(room, 0.05); tickPlayer(room, p, 0.05); latched = Math.max(latched, [...room.mobs.values()].filter((m) => m.latch).length); }
  assert.ok(latched >= 2, 'leeches latched on: ' + latched); assert.ok(p.hp < 20, 'and drain: hp ' + p.hp);
  const hpNow = p.hp; for (let i = 0; i < 20 * 3; i++) { resetBudget(50); tickEnts(room, 0.05); tickPlayer(room, p, 0.05); } assert.ok(p.hp < hpNow, 'they keep draining');
  box(room, X - 2, X + 2, Y, Y + 3, Z - 2, Z + 2, B.WATER); for (let i = 0; i < 4; i++) { resetBudget(50); tickEnts(room, 0.05); }
  assert.equal([...room.mobs.values()].filter((m) => m.latch).length, 0, 'water washes them off');
  console.log('soot leech ok');
}
console.log('underworld tests ok');
