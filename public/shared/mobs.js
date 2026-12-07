// Creature stats shared by the server (behaviour) and the browser (names, hitboxes).
import { I, toolId } from './items.js';
import { B } from './world.js';


export const MOB_TYPES = ['pig', 'cow', 'sheep', 'chicken', 'rabbit', 'wolf', 'zombie', 'skeleton', 'spider', 'boomer', 'slime', 'salmon', 'tropical', 'duck', 'seagle', 'pirate', 'villager', 'defender', 'magma_hopper', 'cinder_wisp', 'basalt_golem', 'soot_leech'];
// kind: passive | neutral (fights back) | hostile. drops: [item, min, max, chance = 1]
export const MOBS = {
  pig: { name: 'Pig', hp: 10, w: 0.9, h: 0.9, speed: 1.6, kind: 'passive', drops: [[I.RAW_PORK, 1, 3]] },
  cow: { name: 'Cow', hp: 10, w: 0.9, h: 1.4, speed: 1.4, kind: 'passive', drops: [[I.RAW_BEEF, 1, 3], [I.LEATHER, 0, 2]] },
  sheep: { name: 'Sheep', hp: 8, w: 0.9, h: 1.3, speed: 1.5, kind: 'passive', drops: [[B.WOOL, 1, 1], [I.RAW_MUTTON, 1, 2]] },
  chicken: { name: 'Chicken', hp: 4, w: 0.4, h: 0.7, speed: 1.3, kind: 'passive', drops: [[I.RAW_CHICKEN, 1, 1], [I.FEATHER, 0, 2]] },
  rabbit: { name: 'Rabbit', hp: 3, w: 0.4, h: 0.5, speed: 2.4, kind: 'passive', hop: true, drops: [[I.RAW_RABBIT, 0, 1]] },
  wolf: { name: 'Wolf', hp: 8, w: 0.6, h: 0.85, speed: 3.4, kind: 'neutral', dmg: 3, drops: [] },
  zombie: { name: 'Zombie', hp: 20, w: 0.6, h: 1.95, speed: 2.5, kind: 'hostile', dmg: 3, sight: 22, burns: true, drops: [[I.ROTTEN, 0, 2], [I.IRON_INGOT, 1, 1, 0.03]] },
  skeleton: { name: 'Skeleton', hp: 20, w: 0.6, h: 1.95, speed: 2.3, kind: 'hostile', dmg: 3, sight: 18, burns: true, ranged: true, drops: [[I.BONE, 0, 2], [I.ARROW, 0, 2]] },
  spider: { name: 'Spider', hp: 16, w: 1.4, h: 0.9, speed: 3.6, kind: 'hostile', dmg: 2, sight: 18, drops: [[I.STRING, 0, 2]] },
  boomer: { name: 'Boomer', hp: 20, w: 0.6, h: 1.7, speed: 2.4, kind: 'hostile', sight: 18, drops: [[I.GUNPOWDER, 0, 2]] },
  salmon: { name: 'Salmon', hp: 3, w: 0.7, h: 0.4, speed: 2.2, kind: 'passive', swim: true, drops: [[I.RAW_SALMON, 1, 1], [I.BONE, 0, 1, 0.05]] },
  tropical: { name: 'Tropical Fish', hp: 3, w: 0.5, h: 0.4, speed: 2.0, kind: 'passive', swim: true, drops: [[I.TROPICAL_FISH, 1, 1]] }, // its size slot says which of the colour patterns it has (1 to 12)
  // Generation 12: birds. 'fly' birds are simulated in the air by the server (see thinkBird in server/ents.js).
  duck: { name: 'Duck', hp: 4, w: 0.5, h: 0.55, speed: 1.1, kind: 'passive', fly: true, drops: [[I.RAW_DUCK, 1, 2], [I.FEATHER, 0, 2]] },
  pirate: { name: 'Pirate', hp: 24, w: 0.6, h: 1.95, speed: 2.1, kind: 'hostile', dmg: 5, sight: 34, ship: true, drops: [[I.MUSKET_BALL, 0, 3], [I.GUNPOWDER, 0, 2], [I.IRON_INGOT, 0, 2, 0.5], [I.FLINTLOCK, 1, 1, 0.08], [toolId('sword', 2), 1, 1, 0.07]] }, // lives on a pirate ship or in an outpost, and runs about on its own when it is ashore; its look slot (aux) says what it carries: 0 an iron sword, 1 a flintlock pistol, 2 a shotgun
  seagle: { name: 'Seagle', hp: 6, w: 0.7, h: 0.6, speed: 5, kind: 'passive', fly: true, drops: [[I.RAW_SEAGLE, 1, 1], [I.FEATHER, 1, 3]] },
  // Generation 13: the people of a village. A villager (aux = its job, see VILLAGER_JOBS) trades and runs from danger; a defender is a villager with a weapon (aux 0 sword, 1 spear, 2 bow) who only fights back.
  villager: { name: 'Villager', hp: 20, w: 0.6, h: 1.95, speed: 1.5, kind: 'passive', drops: [] },
  defender: { name: 'Village Defender', hp: 30, w: 0.6, h: 1.95, speed: 2.5, kind: 'neutral', dmg: 5, sight: 30, drops: [] },
  slime: { name: 'Slime', hp: 4, w: 0.55, h: 0.55, speed: 2.4, kind: 'hostile', dmg: 2, sight: 16, hop: true, drops: [] },
  // Generation 15: the four hostile creatures of the Underworld (uw: true). Nothing else hostile spawns down there. They are never hurt by lava or fire (fireproof).
  // Magma hopper (an ambusher): lurks in lava (lava: true), leaps out onto the ledge where you stand and knocks you back. Cinder wisp (hover: true): floats over lava and lobs slow arcing fireballs that set the ground alight.
  // Basalt golem (kbRes: how much of any knockback it ignores): a slow, huge blocker that never steps into lava. Soot leech: comes in packs out of cracked magma, latches onto you and drains your health.
  magma_hopper: { name: 'Magma Hopper', hp: 22, w: 0.9, h: 1.0, speed: 2.4, kind: 'hostile', dmg: 5, sight: 15, hop: true, lava: true, fireproof: true, uw: true, drops: [[I.FLINT, 0, 2], [I.COAL, 0, 2], [I.SOOT, 0, 1, 0.5]] },
  cinder_wisp: { name: 'Cinder Wisp', hp: 12, w: 0.7, h: 0.9, speed: 2.6, kind: 'hostile', dmg: 3, sight: 28, hover: true, fireproof: true, uw: true, drops: [[I.GUNPOWDER, 0, 2], [I.SOOT, 0, 2, 0.6]] },
  basalt_golem: { name: 'Basalt Golem', hp: 70, w: 1.5, h: 3.0, speed: 1.15, kind: 'hostile', dmg: 8, sight: 22, kbRes: 0.85, edgeSafe: true, fireproof: true, uw: true, drops: [[B.BASALT, 1, 3], [I.GOLD_INGOT, 0, 2, 0.5], [I.ADAMANTINE, 1, 1, 0.07]] },
  soot_leech: { name: 'Soot Leech', hp: 3, w: 0.4, h: 0.3, speed: 3.6, kind: 'hostile', dmg: 1, sight: 16, fireproof: true, uw: true, drops: [[I.SOOT, 0, 1, 0.5]] },
};
export const UW_MOBS = ['magma_hopper', 'cinder_wisp', 'basalt_golem', 'soot_leech'];
export const TROPICAL_LOOKS = 12;
// A baby animal or villager has size 0.5 (the size slot means something else only for slimes, tropical fish and ducks, whose sizes are 1 or more), so "size below 1" is a baby everywhere.
export const mobDims = (type, size = 1) => (type === 'slime' ? { w: 0.55 * size, h: 0.55 * size } : size > 0 && size < 1 ? { w: MOBS[type].w * size, h: MOBS[type].h * size } : { w: MOBS[type].w, h: MOBS[type].h });
export const BABY_SIZE = 0.5;
// Generation 12: breeding. Two adults of a kind that are both fed their food (and are close together) have a baby; the baby grows up by itself.
// (The breeding food: sheep and cows eat wheat, chickens seeds, rabbits carrots, pigs potatoes. Times are in seconds.)
export const BREED_FOOD = { pig: I.POTATO, cow: I.WHEAT, sheep: I.WHEAT, chicken: I.WHEAT_SEEDS, rabbit: I.CARROT };
export const BREED = { loveS: 30, cooldownS: 300, growS: 600, villagerGrowS: 900, villagerCooldownS: 2700 };

export const VILLAGER_JOBS = ['Farmer', 'Blacksmith', 'Butcher', 'Fisherman', 'Shepherd', 'Gunsmith', 'Baker', 'Carpenter', 'Miner', 'Jeweler', 'Tanner', 'Mason'];
