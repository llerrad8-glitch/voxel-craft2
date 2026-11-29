// Villager trading. Gold ingots are the money: a villager buys what it needs for gold and sells what it makes for gold. Each job has its own list (see VILLAGER_JOBS in shared/mobs.js).
import { I, toolId, armorId, dyeId, boatId } from '../public/shared/items.js';
import { VILLAGER_JOBS } from '../public/shared/mobs.js';
import { B as WB } from '../public/shared/world.js';
import { mk, addToInv, closeWin, newWin } from './inventory.js';
import { send } from './net.js';
import { spawnItem } from './ents.js';

const G = I.GOLD_INGOT, O = (g, gn, r, rn) => [g, gn, r, rn]; // [give id, give n, get id, get n]
export const TRADES = [
  /* Farmer */ [O(I.WHEAT, 16, G, 1), O(G, 1, I.BREAD, 6), O(G, 1, I.WHEAT_SEEDS, 10), O(G, 1, I.APPLE, 4), O(G, 3, I.GOLDEN_APPLE, 1)],
  /* Blacksmith */ [O(I.IRON_INGOT, 5, G, 1), O(I.COAL, 14, G, 1), O(G, 3, toolId('sword', 2), 1), O(G, 3, toolId('pickaxe', 2), 1), O(G, 2, I.SHIELD, 1), O(G, 3, armorId(0, 1), 1), O(G, 6, armorId(1, 1), 1), O(G, 5, armorId(2, 1), 1), O(G, 3, armorId(3, 1), 1)],
  /* Butcher */ [O(I.RAW_BEEF, 8, G, 1), O(I.RAW_CHICKEN, 8, G, 1), O(I.LEATHER, 6, G, 1), O(G, 1, I.STEAK, 6), O(G, 1, I.COOKED_PORK, 6), O(G, 1, I.COOKED_CHICKEN, 7), O(G, 1, I.COOKED_MUTTON, 6)],
  /* Fisherman */ [O(I.RAW_SALMON, 10, G, 1), O(I.TROPICAL_FISH, 14, G, 1), O(G, 1, I.COOKED_SALMON, 6), O(G, 1, I.FISHING_ROD, 1), O(G, 2, boatId(0), 1), O(G, 1, I.BUCKET, 1)],
  /* Shepherd */ [O(WB.WOOL, 12, G, 1), O(I.STRING, 12, G, 1), O(G, 1, WB.WOOL, 8), O(G, 1, dyeId(0), 4), O(G, 1, dyeId(2), 4), O(G, 1, dyeId(4), 4), O(G, 2, I.BED, 1)],
  /* Gunsmith */ [O(I.GUNPOWDER, 10, G, 1), O(I.FLINT, 12, G, 1), O(G, 1, I.MUSKET_BALL, 8), O(G, 1, I.GUNPOWDER, 6), O(G, 2, I.SHOTGUN_SHELL, 4), O(G, 2, I.CANNONBALL, 4), O(G, 6, I.FLINTLOCK, 1), O(G, 10, I.MUSKET, 1), O(G, 12, I.SHOTGUN, 1)],
  /* Baker */ [O(I.WHEAT, 12, G, 1), O(I.SUGAR, 8, G, 1), O(G, 1, I.BREAD, 8), O(G, 1, I.COOKIE, 10), O(G, 2, I.CHOCOLATE, 6)],
  /* Carpenter */ [O(WB.LOG, 16, G, 1), O(G, 1, WB.PLANKS, 16), O(G, 1, I.DOOR, 3), O(G, 2, WB.CHEST, 2), O(G, 2, WB.TABLE, 1), O(G, 2, boatId(0), 1), O(G, 1, WB.TORCH, 8)],
];
const count = (p, id) => p.inv.reduce((n, s) => n + (s && s.id === id ? s.n : 0), 0);

export function openTrade(room, p, m) {
  const job = (m.aux | 0) % TRADES.length, offers = TRADES[job];
  for (const st of closeWin(p)) spawnItem(room, st, p.x, p.y + 1, p.z);
  p.win = { kind: 'trade', ext: [], w: 0, pos: [m.x, m.y, m.z], vid: m.id, job };
  p.dirtyInv = true;
  send(p.ws, { t: 'trade', id: m.id, name: `${VILLAGER_JOBS[job]}`, offers });
  send(p.ws, { t: 'open', kind: 'trade' });
}

export function doTrade(room, p, msg) {
  const w = p.win; if (!w || w.kind !== 'trade' || p.dead) return;
  const m = room.mobs.get(w.vid); if (!m || Math.hypot(m.x - p.x, m.z - p.z) > 7) { for (const st of closeWin(p)) spawnItem(room, st, p.x, p.y + 1, p.z); send(p.ws, { t: 'wclose' }); return; }
  const o = TRADES[w.job][msg.i | 0]; if (!o) return;
  const [gid, gn, rid, rn] = o; if (count(p, gid) < gn) return;
  let need = gn; for (let i = 0; i < p.inv.length && need > 0; i++) { const s = p.inv[i]; if (!s || s.id !== gid) continue; const t = Math.min(need, s.n); s.n -= t; need -= t; if (s.n <= 0) p.inv[i] = null; }
  const left = addToInv(p.inv, mk(rid, rn, 0)); if (left > 0) spawnItem(room, mk(rid, left, 0), p.x, p.y + 1, p.z);
  p.dirtyInv = true; p.dirtyEq = true;
}
