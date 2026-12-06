// Generation 13: the doors of the village houses. A villager (or a village defender) that walks up to a closed door opens it, and the door swings shut again once nobody is near it.
// Doors the players have claimed stay as they are, so nobody wanders into a player's house.
import { isDoor, doorUpper, doorOpen, doorDir, doorId } from '../public/shared/world.js';
import { blockAt, setBlock, claimAt } from './world.js';

const fl = Math.floor, WALKERS = new Set(['villager', 'defender']);
const swing = (room, x, y, z, open) => { // both halves of the door at (x, y, z) (its lower half) swing open or shut together
  const lo = blockAt(room, x, y, z, false), hi = blockAt(room, x, y + 1, z, false);
  if (!isDoor(lo) || !isDoor(hi) || doorUpper(lo) || !doorUpper(hi) || doorOpen(lo) === open) return false;
  const dir = doorDir(lo); setBlock(room, x, y, z, doorId(false, open, dir)); setBlock(room, x, y + 1, z, doorId(true, open, dir)); return true;
};
const near = (m, x, y, z, r) => Math.abs(m.x - (x + 0.5)) < r && Math.abs(m.z - (z + 0.5)) < r && m.y > y - 1.2 && m.y < y + 2.2;

export function tickDoors(room, dt) {
  if (room.gen < 13) return;
  room.doorT = (room.doorT || 0) - dt; if (room.doorT > 0) return; room.doorT = 0.25;
  const open = room.autoDoors || (room.autoDoors = new Map());
  const walkers = []; for (const m of room.mobs.values()) if (WALKERS.has(m.type)) walkers.push(m);
  const watchers = [...walkers, ...room.players.values()];
  for (const m of walkers) { // a walker that is near a closed door opens it
    const bx = fl(m.x), by = fl(m.y + 0.2), bz = fl(m.z);
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 0; dy <= 1; dy++) {
      const x = bx + dx, y = by + dy, z = bz + dz, id = blockAt(room, x, y, z, false);
      if (!isDoor(id) || doorUpper(id) || doorOpen(id) || !near(m, x, y, z, 1.7) || claimAt(room, x, z)) continue;
      if (swing(room, x, y, z, true)) open.set(`${x},${y},${z}`, { x, y, z, t: 0 });
    }
  }
  for (const [k, d] of open) { // and every door they opened shuts again after a moment with nobody beside it
    const lo = blockAt(room, d.x, d.y, d.z, false); if (!isDoor(lo) || !doorOpen(lo)) { open.delete(k); continue; } // (somebody closed it, or it is gone)
    if (watchers.some((m) => !m.dead && near(m, d.x, d.y, d.z, 1.9))) { d.t = 0; continue; }
    d.t += 0.25; if (d.t >= 1) { swing(room, d.x, d.y, d.z, false); open.delete(k); }
  }
}
