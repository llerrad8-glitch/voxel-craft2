// Villager trading. Rubies and sapphires are the money of the villages. There is no fixed worth for either: every offer names its own price in whatever it asks for, a sapphire always buys far
// more than a ruby does, and nobody changes a ruby into a sapphire or back. A villager buys what it needs from you for a ruby or two (always for less than the goods are worth: it sells for much more
// than it pays), sells what it makes for rubies (and its best goods for sapphires), and swaps things for things. Each offer can be used only so many times; the stock comes back with time
// (and faster when villagers trade among themselves, see npcs.js). Each job has its own list (see VILLAGER_JOBS in shared/mobs.js).
import { I, hoeId, toolId, armorId, dyedArmorId, dyeId, boatId, bedItemId, leatherDyedId } from '../public/shared/items.js';
import { VILLAGER_JOBS } from '../public/shared/mobs.js';
import { B as WB, WOOL0 } from '../public/shared/world.js';
import { mk, addToInv, closeWin, newWin } from './inventory.js';
import { send } from './net.js';
import { spawnItem } from './ents.js';
import { award } from './achievements.js';

const Rb = I.RUBY, Sp = I.SAPPHIRE;
// [give id, give n, get id, get n, uses]
const sell = (id, n, r = 1, uses = 12) => [id, n, Rb, r, uses];          // you sell to the villager for rubies (the villager pays little)
const buy = (item, n, r = 1, uses = 8) => [Rb, r, item, n, uses];        // you buy with rubies
const prem = (item, n, s = 1, uses = 3) => [Sp, s, item, n, uses];       // you buy with sapphires (the very best goods)
const sellS = (id, n, s = 1, uses = 3) => [id, n, Sp, s, uses];          // a villager that will pay a sapphire for something precious or plentiful
const swap = (gid, gn, rid, rn, uses = 8) => [gid, gn, rid, rn, uses];   // things for things
const T = toolId, A = armorId;

export const TRADES = [
  /* 0 Farmer */ [sell(I.WHEAT, 20), sell(I.CARROT, 16), sell(I.POTATO, 16), sell(I.WHEAT_SEEDS, 28), sell(I.APPLE, 12),
    buy(I.BREAD, 5), buy(I.CARROT, 5), buy(I.POTATO, 5), buy(I.WHEAT_SEEDS, 10), buy(I.APPLE, 5), buy(I.BAKED_POTATO, 4), buy(I.WHEAT, 8), buy(I.GOLDEN_APPLE, 1, 4, 4),
    swap(I.WHEAT, 9, I.CARROT, 4), swap(I.CARROT, 8, I.POTATO, 6), swap(I.POTATO, 10, I.BREAD, 3), prem(I.GOLDEN_APPLE, 8), prem(hoeId(4), 1)],
  /* 1 Blacksmith */ [sell(I.IRON_INGOT, 12), sell(I.COAL, 24), sell(I.GOLD_INGOT, 7), sell(I.FLINT, 20),
    buy(T('sword', 2), 1, 2), buy(T('pickaxe', 2), 1, 2), buy(T('axe', 2), 1, 2), buy(T('shovel', 2), 1, 1), buy(I.SHIELD, 1, 1), buy(A(0, 1), 1, 2), buy(A(1, 1), 1, 4), buy(A(2, 1), 1, 3), buy(A(3, 1), 1, 2),
    buy(I.IRON_INGOT, 4), buy(I.ARROW, 16), buy(I.BUCKET, 1, 1), buy(T('sword', 1), 1, 1), buy(T('pickaxe', 1), 1, 1),
    swap(I.IRON_INGOT, 6, I.COAL, 16), swap(WB.COBBLE, 32, I.IRON_INGOT, 2),
    prem(T('pickaxe', 4), 1), prem(T('sword', 4), 1), prem(A(1, 3), 1, 2, 2), prem(I.DIAMOND, 2), prem(WB.IRON_BLOCK, 6)],
  /* 2 Butcher */ [sell(I.RAW_BEEF, 12), sell(I.RAW_PORK, 12), sell(I.RAW_CHICKEN, 14), sell(I.RAW_MUTTON, 12), sell(I.LEATHER, 8), sell(I.BONE, 16), sell(I.FEATHER, 24),
    buy(I.STEAK, 5), buy(I.COOKED_PORK, 5), buy(I.COOKED_CHICKEN, 6), buy(I.COOKED_MUTTON, 5), buy(I.COOKED_RABBIT, 6), buy(I.LEATHER, 4), buy(I.RAW_BEEF, 8), buy(I.BONE, 6),
    swap(I.RAW_BEEF, 6, I.STEAK, 4), swap(I.RAW_PORK, 6, I.COOKED_PORK, 4), swap(I.RAW_CHICKEN, 8, I.COOKED_CHICKEN, 5), prem(I.STEAK, 28), prem(I.GOLDEN_APPLE, 6)],
  /* 3 Fisherman */ [sell(I.RAW_SALMON, 10), sell(I.TROPICAL_FISH, 14), sell(I.SEAWEED, 24), sell(I.STRING, 14),
    buy(I.COOKED_SALMON, 5), buy(I.RAW_SALMON, 8), buy(I.TROPICAL_FISH, 10), buy(I.FISHING_ROD, 1, 1), buy(boatId(0), 1, 2), buy(boatId(1), 1, 2), buy(I.BUCKET, 1, 1), buy(I.WATER_BUCKET, 1, 2), buy(I.SEAWEED, 10),
    swap(I.RAW_SALMON, 6, I.COOKED_SALMON, 4), swap(I.STRING, 8, I.RAW_SALMON, 6), prem(boatId(5), 1), prem(I.COOKED_SALMON, 32), prem(I.BOW, 1)],
  /* 4 Shepherd */ [sell(WB.WOOL, 14), sell(I.STRING, 16), sell(I.FEATHER, 20), sell(dyeId(0), 10), sell(I.RAW_MUTTON, 14),
    buy(WB.WOOL, 8), buy(WOOL0, 6), buy(WOOL0 + 2, 6), buy(WOOL0 + 4, 6), buy(WOOL0 + 6, 6), buy(dyeId(0), 6), buy(dyeId(2), 6), buy(dyeId(4), 6), buy(I.BED, 1, 2), buy(bedItemId(3), 1, 2), buy(bedItemId(5), 1, 2), buy(I.STRING, 6),
    swap(WB.WOOL, 6, dyeId(1), 4), swap(I.STRING, 10, WB.WOOL, 4), prem(WOOL0 + 6, 32), prem(bedItemId(6), 4)],
  /* 5 Gunsmith */ [sell(I.GUNPOWDER, 12), sell(I.FLINT, 16), sell(I.IRON_INGOT, 14), sell(I.MUSKET_BALL, 16),
    buy(I.MUSKET_BALL, 10), buy(I.GUNPOWDER, 6), buy(I.SHOTGUN_SHELL, 4), buy(I.CANNONBALL, 3), buy(I.EXPLOSIVE_CANNONBALL, 2, 2, 6), buy(I.FLINTLOCK, 1, 4, 4), buy(I.MUSKET, 1, 6, 3), buy(I.SHOTGUN, 1, 7, 3), buy(I.ARROW, 12), buy(I.FLINT, 8),
    swap(I.IRON_INGOT, 5, I.MUSKET_BALL, 12), swap(I.GUNPOWDER, 10, I.SHOTGUN_SHELL, 4), swap(I.IRON_INGOT, 6, I.CANNONBALL, 5),
    prem(I.EXPLOSIVE_CANNONBALL, 14), prem(I.SHOTGUN, 1), prem(WB.CANNON, 1)],
  /* 6 Baker */ [sell(I.WHEAT, 18), sell(I.SUGAR, 12), sell(I.COCOA, 10), sell(I.POTATO, 18), sell(I.APPLE, 14),
    buy(I.BREAD, 6), buy(I.COOKIE, 8), buy(I.CHOCOLATE, 4), buy(I.BAKED_POTATO, 6), buy(I.SUGAR, 8), buy(I.COCOA, 6), buy(I.APPLE, 6), buy(I.GOLDEN_APPLE, 1, 4, 3),
    swap(I.WHEAT, 12, I.BREAD, 3), swap(I.POTATO, 8, I.BAKED_POTATO, 5), swap(I.SUGAR, 6, I.COOKIE, 5), prem(I.COOKIE, 28), prem(I.GOLDEN_APPLE, 6)],
  /* 7 Carpenter */ [sell(WB.LOG, 20), sell(WB.PLANKS, 32), sell(I.STICK, 40), sell(WB.SPRUCE_LOG, 20),
    buy(WB.PLANKS, 16), buy(I.DOOR, 3), buy(WB.CHEST, 2, 1), buy(WB.TABLE, 2, 1), buy(boatId(0), 1, 2), buy(WB.TORCH, 8), buy(I.STICK, 16), buy(WB.GLASS, 6), buy(I.BOW, 1, 2),
    swap(WB.LOG, 8, WB.PLANKS, 24), swap(WB.PLANKS, 16, I.DOOR, 6), prem(WB.CANNON, 1), prem(WB.STEERING_WHEEL, 3), prem(WB.CHEST, 12)],
  /* 8 Miner */ [sell(I.COAL, 20), sell(I.IRON_INGOT, 10), sell(I.GOLD_INGOT, 6), sell(WB.COBBLE, 48), sell(I.DIAMOND, 3), sell(WB.IRON, 10),
    buy(T('pickaxe', 1), 1, 1), buy(T('pickaxe', 2), 1, 2), buy(T('shovel', 2), 1, 1), buy(WB.TORCH, 12), buy(I.COAL, 10), buy(I.IRON_INGOT, 4), buy(I.GUNPOWDER, 5), buy(WB.COBWEB, 4, 1), buy(WB.FURNACE, 1, 1),
    swap(WB.COBBLE, 40, I.COAL, 8), swap(I.COAL, 12, WB.TORCH, 24), swap(I.IRON_INGOT, 5, I.GOLD_INGOT, 2),
    prem(T('pickaxe', 4), 1), prem(WB.IRON_BLOCK, 8), prem(WB.COAL_BLOCK, 16)],
  /* 9 Jeweler */ [sell(I.GOLD_INGOT, 6), sell(I.DIAMOND, 3), sell(WB.GOLD, 6), sell(WB.GOLD_BLOCK, 1, 2, 4),
    buy(I.GOLD_INGOT, 3), buy(I.DIAMOND, 1, 3, 4), buy(WB.GOLD_BLOCK, 1, 4, 4), buy(A(0, 2), 1, 2), buy(A(1, 2), 1, 3), buy(A(2, 2), 1, 3), buy(A(3, 2), 1, 2), buy(T('sword', 3), 1, 2), buy(I.GOLDEN_APPLE, 1, 3, 4), buy(WB.GLASS, 8),
    swap(I.GOLD_INGOT, 6, I.GOLDEN_APPLE, 1, 4), swap(I.DIAMOND, 2, WB.GOLD_BLOCK, 2, 4),
    prem(I.DIAMOND, 3), prem(WB.DIAMOND_BLOCK, 1, 2, 2), prem(T('sword', 4), 1), prem(A(0, 3), 1)],
  /* 10 Tanner */ [sell(I.LEATHER, 8), sell(I.RAW_BEEF, 14), sell(I.FEATHER, 20), sell(dyeId(3), 10),
    buy(I.LEATHER, 5), buy(A(0, 0), 1, 1), buy(A(1, 0), 1, 2), buy(A(2, 0), 1, 2), buy(A(3, 0), 1, 1), buy(dyedArmorId(0, 4), 1, 2), buy(dyedArmorId(1, 0), 1, 2), buy(dyedArmorId(2, 6), 1, 2), buy(dyedArmorId(3, 2), 1, 2), buy(leatherDyedId(3), 3, 1), buy(I.SHIELD, 1, 2),
    swap(I.LEATHER, 5, leatherDyedId(1), 4), swap(I.LEATHER, 12, A(1, 0), 1), prem(I.LEATHER, 32), prem(dyedArmorId(1, 5), 1)],
  /* 11 Mason */ [sell(WB.COBBLE, 48), sell(WB.SAND, 32), sell(WB.GRAVEL, 32), sell(WB.STONE, 32),
    buy(WB.BRICKS, 8), buy(WB.MOSSY, 8), buy(WB.GLASS, 10), buy(WB.STONE, 16), buy(WB.SANDSTONE, 12), buy(WB.ROAD, 24), buy(WB.COBBLE, 32), buy(WB.FURNACE, 1, 1), buy(WB.GRAVEL, 24),
    swap(WB.COBBLE, 8, WB.MOSSY, 6), swap(WB.SAND, 16, WB.GLASS, 12), swap(WB.STONE, 12, WB.BRICKS, 8), prem(WB.BRICKS, 64), prem(WB.GLASS, 48)],
];
export const BARTER_NOTE = 'No fixed price: a sapphire is worth far more than a ruby.';
const jobOf = (m) => (m.aux | 0) % TRADES.length;
const count = (p, id) => p.inv.reduce((n, s) => n + (s && s.id === id ? s.n : 0), 0);
// How many times each offer can still be used, for a villager.
const left = (m, job) => TRADES[job].map((o, i) => Math.max(0, o[4] - ((m.used && m.used[i]) | 0)));
export const stockOf = (m) => left(m, jobOf(m));

// Trades come back with time: every four minutes each used-up offer gets half its uses back.
export function restock(m, dt) {
  m.rsT = (m.rsT || 0) + dt; if (m.rsT < 240) return; m.rsT = 0;
  if (!m.used) return; const job = jobOf(m);
  for (const k of Object.keys(m.used)) { const o = TRADES[job][k]; if (!o) { delete m.used[k]; continue; } m.used[k] = Math.max(0, m.used[k] - Math.ceil(o[4] / 2)); if (!m.used[k]) delete m.used[k]; }
}
// A villager trading with another one: one used-up offer comes back.
export function restockOne(m) {
  if (!m.used) return; const ks = Object.keys(m.used); if (!ks.length) return;
  const k = ks[(Math.random() * ks.length) | 0]; m.used[k] = Math.max(0, m.used[k] - 1); if (!m.used[k]) delete m.used[k];
}

export function openTrade(room, p, m) {
  const job = jobOf(m), offers = TRADES[job], lf = left(m, job);
  for (const st of closeWin(p)) spawnItem(room, st, p.x, p.y + 1, p.z);
  p.win = { kind: 'trade', ext: [], w: 0, pos: [m.x, m.y, m.z], vid: m.id, job };
  p.dirtyInv = true;
  send(p.ws, { t: 'trade', id: m.id, name: `${VILLAGER_JOBS[job]}`, offers: offers.map((o, i) => [o[0], o[1], o[2], o[3], lf[i]]), note: BARTER_NOTE });
  send(p.ws, { t: 'open', kind: 'trade' });
}

export function doTrade(room, p, msg) {
  const w = p.win; if (!w || w.kind !== 'trade' || p.dead) return;
  const m = room.mobs.get(w.vid); if (!m || Math.hypot(m.x - p.x, m.z - p.z) > 7) { for (const st of closeWin(p)) spawnItem(room, st, p.x, p.y + 1, p.z); send(p.ws, { t: 'wclose' }); return; }
  const i = msg.i | 0, o = TRADES[w.job][i]; if (!o) return;
  const [gid, gn, rid, rn] = o; if (count(p, gid) < gn) return;
  if (((m.used && m.used[i]) | 0) >= o[4]) return; // sold out for now
  let need = gn; for (let k = 0; k < p.inv.length && need > 0; k++) { const s = p.inv[k]; if (!s || s.id !== gid) continue; const t = Math.min(need, s.n); s.n -= t; need -= t; if (s.n <= 0) p.inv[k] = null; }
  let rest = rn; while (rest > 0) { const part = Math.min(rest, 64), left2 = addToInv(p.inv, mk(rid, part, 0)); if (left2 > 0) spawnItem(room, mk(rid, left2, 0), p.x, p.y + 1, p.z); rest -= part; }
  (m.used ||= {})[i] = (((m.used[i]) | 0) + 1); m.keep = true;
  p.dirtyInv = true; p.dirtyEq = true; award(room, p, 'trade');
  const lf = left(m, w.job); send(p.ws, { t: 'trade', id: m.id, name: VILLAGER_JOBS[w.job], offers: TRADES[w.job].map((q, k) => [q[0], q[1], q[2], q[3], lf[k]]), note: BARTER_NOTE, keep: 1 });
}
