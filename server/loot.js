// Loot for the chests of generation 12 structures: rubbled towers (ruins) and mineshafts. Called from lootFor in ships.js.
import { I, toolId, armorId, leatherDyedId, dyedArmorId } from '../public/shared/items.js';
import { B } from '../public/shared/world.js';
import { newContainer, mk } from './inventory.js';

const rnd = Math.random;
const R = (a, b) => a + ((rnd() * (b - a + 1)) | 0);
const pickW = (list) => { let t = rnd() * list.reduce((s, [, w]) => s + w, 0); for (const [v, w] of list) if ((t -= w) <= 0) return v; return list[0][0]; };

// A ruin: iron, gold, string, bones and rotten flesh, tools (mostly stone, gold or iron; rarely wood or diamond), armor (leather, dyed leather, gold, iron; very rarely diamond), gunpowder and arrows.
export function ruinLoot() {
  const c = newContainer('chest'), slots = [...Array(27).keys()].sort(() => rnd() - 0.5), put = (id, n) => { if (slots.length && n > 0) c.s[slots.pop()] = mk(id, n, 0); };
  if (rnd() < 0.7) put(I.IRON_INGOT, R(1, 6)); if (rnd() < 0.55) put(I.GOLD_INGOT, R(1, 5)); if (rnd() < 0.6) put(I.STRING, R(2, 8)); if (rnd() < 0.65) put(I.BONE, R(2, 8)); if (rnd() < 0.7) put(I.ROTTEN, R(2, 8));
  if (rnd() < 0.5) put(I.GUNPOWDER, R(2, 7)); if (rnd() < 0.55) put(I.ARROW, R(3, 12)); if (rnd() < 0.3) put(I.COAL, R(2, 8)); if (rnd() < 0.25) put(I.FLINT, R(1, 4)); if (rnd() < 0.25) put(B.MOSSY, R(2, 8));
  for (let i = 0, n = R(1, 3); i < n; i++) { // tools: stone, gold or iron mostly; wood or diamond only rarely
    if (rnd() < 0.55) { const mat = pickW([[1, 4], [3, 3], [2, 3], [0, 1], [4, 0.25]]), kind = ['pickaxe', 'axe', 'shovel', 'sword'][R(0, 3)]; put(toolId(kind, mat), 1); }
  }
  for (let i = 0, n = R(0, 2); i < n; i++) { // armor: leather, dyed leather, gold, iron, and super rarely diamond
    const mat = pickW([['leather', 4], ['dyed', 3], [2, 2.5], [1, 2.5], [3, 0.15]]), piece = R(0, 3);
    if (mat === 'leather') put(armorId(piece, 0), 1); else if (mat === 'dyed') put(dyedArmorId(piece, R(0, 6)), 1); else put(armorId(piece, mat), 1);
  }
  if (rnd() < 0.18) put(I.RUBY, R(1, 2)); if (rnd() < 0.02) put(I.SAPPHIRE, 1); if (rnd() < 0.08) put(I.DIAMOND, 1); if (rnd() < 0.2) put(leatherDyedId(R(0, 6)), R(1, 2));
  if (rnd() < 0.15) put(I.MUSKET_BALL, R(2, 6)); if (rnd() < 0.15) put(I.EXPLOSIVE_CANNONBALL, R(1, 2)); if (rnd() < 0.2) put(I.CARROT, R(1, 4)); if (rnd() < 0.2) put(I.POTATO, R(1, 4));
  return c;
}

// A mineshaft chest, like the real game's: bread, coal, iron, gold, seeds, torches, a pickaxe, now and then a golden apple or a gem.
export function mineLoot() {
  const c = newContainer('chest'), slots = [...Array(27).keys()].sort(() => rnd() - 0.5), put = (id, n) => { if (slots.length && n > 0) c.s[slots.pop()] = mk(id, n, 0); };
  if (rnd() < 0.7) put(I.BREAD, R(1, 3)); if (rnd() < 0.8) put(I.COAL, R(3, 8)); if (rnd() < 0.7) put(I.IRON_INGOT, R(1, 5)); if (rnd() < 0.45) put(I.GOLD_INGOT, R(1, 3));
  if (rnd() < 0.5) put(I.WHEAT_SEEDS, R(2, 6)); if (rnd() < 0.5) put(B.TORCH, R(4, 16)); if (rnd() < 0.3) put(I.CARROT, R(2, 5)); if (rnd() < 0.3) put(I.POTATO, R(2, 5));
  if (rnd() < 0.25) put(toolId('pickaxe', 2), 1); if (rnd() < 0.1) put(toolId('pickaxe', 1), 1); if (rnd() < 0.2) put(I.STRING, R(2, 6)); if (rnd() < 0.15) put(B.COBWEB, R(1, 3));
  if (rnd() < 0.1) put(I.GOLDEN_APPLE, 1); if (rnd() < 0.1) put(I.DIAMOND, R(1, 2)); if (rnd() < 0.22) put(I.RUBY, R(1, 3)); if (rnd() < 0.015) put(I.SAPPHIRE, 1);
  if (rnd() < 0.15) put(B.PLANKS, R(4, 12)); if (rnd() < 0.12) put(I.BUCKET, 1);
  return c;
}
