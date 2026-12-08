// Artwork: if a Minecraft-layout texture folder is present (public/textures, see README) the real textures are used; anything missing
// falls back to art drawn in code, so the game always works. Covers block textures, item icons, mining cracks, sun, moon and water.
import { BLOCKS, isPlant, COLOR_RGB } from './shared/world.js';
import { GRASS, FOLIAGE, WATER_TINT, BLOCK_TILES, BLOCK_FILES, ITEM_FILE, ENV_FILES, GUI_FILES, ENTITY_FILES } from './shared/texture-files.js';
import { ITEMS, MATS, ARMOR_MATS, TOOL_KINDS, ARMOR_TYPES, I, dyeId, boatId, bedItemId, leatherDyedId, dyedArmorId, hoeId, toolId, armorId, battleAxeId, spearId } from './shared/items.js';

export const TILE = 16, COLS = 8, ROWS = 24, AW = TILE * COLS, AH = TILE * ROWS;
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/* ---------- optional real textures: public/textures/{block,item,environment}/*.png (run `npm run textures`) ---------- */
export const PACK = { on: false, block: {}, item: {}, env: {}, gui: {}, entity: {} };
const loadImg = (url) => new Promise((res) => {
  const i = new Image(), t = setTimeout(() => res(null), 6000);
  i.onload = () => { clearTimeout(t); res(i.width ? i : null); }; i.onerror = () => { clearTimeout(t); res(null); }; i.src = url;
});
await (async () => {
  const stone = await loadImg('textures/block/stone.png'); // one probe: no texture folder means no further requests
  if (!stone) return;
  PACK.on = true; PACK.block.stone = stone;
  const jobs = [];
  for (const n of BLOCK_FILES) if (n !== 'stone') jobs.push(loadImg(`textures/block/${n}.png`).then((i) => { if (i) PACK.block[n] = i; }));
  for (const [id, n] of Object.entries(ITEM_FILE)) jobs.push(loadImg(`textures/item/${n}.png`).then((i) => { if (i) PACK.item[id] = i; }));
  for (const [key, paths] of ENV_FILES) jobs.push((async () => { for (const p of paths) { const i = await loadImg(`textures/${p}.png`); if (i) { PACK.env[key] = i; return; } } })());
  for (const p of GUI_FILES) jobs.push(loadImg(`textures/${p}.png`).then((i) => { if (i) PACK.gui[p.split('/').pop()] = i; }));
  for (const [key, p] of ENTITY_FILES) jobs.push(loadImg(`textures/${p}.png`).then((i) => { if (i) PACK.entity[key] = i; }));
  await Promise.all(jobs);
})();

/* ---------- block texture atlas ---------- */
export const atlas = mk(AW, AH);
(() => {
  const g = atlas.getContext('2d');
  let s = 1337;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const px = (t, x, y, r, gr, b, a = 1) => { g.fillStyle = `rgba(${r | 0},${gr | 0},${b | 0},${a})`; g.fillRect((t % COLS) * TILE + x, ((t / COLS) | 0) * TILE + y, 1, 1); };
  const fill = (t, c, j) => { for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const n = (rnd() - 0.5) * j; px(t, x, y, c[0] + n, c[1] + n, c[2] + n); } };
  const rect = (t, x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(t, x, y, c[0], c[1], c[2]); };
  const stone = [125, 125, 128], dirt = [121, 85, 58], plank = [168, 132, 82];
  fill(0, [88, 160, 62], 22);
  fill(1, dirt, 20); for (let x = 0; x < TILE; x++) for (let y = 0, h = 4 + ((rnd() * 2) | 0); y < h; y++) px(1, x, y, 88 + rnd() * 14, 160 + rnd() * 14, 62);
  fill(2, dirt, 20); fill(3, stone, 22); fill(4, [219, 207, 142], 14); fill(5, [48, 96, 205], 10);
  fill(6, [104, 82, 50], 14); for (let x = 0; x < TILE; x += 4) for (let y = 0; y < TILE; y++) px(6, x, y, 80, 62, 36);
  fill(7, [162, 132, 84], 12);
  for (const r of [3, 6]) for (let t = r; t < TILE - r; t++) { px(7, t, r, 120, 92, 56); px(7, t, TILE - 1 - r, 120, 92, 56); px(7, r, t, 120, 92, 56); px(7, TILE - 1 - r, t, 120, 92, 56); }
  fill(8, [50, 118, 38], 40); fill(9, [244, 248, 250], 8);
  fill(10, plank, 12); for (let y = 3; y < TILE; y += 4) for (let x = 0; x < TILE; x++) px(10, x, y, 120, 90, 52);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) px(11, x, y, 210, 235, 255, x === 0 || y === 0 || x === TILE - 1 || y === TILE - 1 ? 0.9 : 0.18);
  fill(12, [150, 72, 60], 14);
  for (let y = 0; y < TILE; y += 4) {
    for (let x = 0; x < TILE; x++) px(12, x, y, 200, 190, 180);
    for (let x = ((y / 4) % 2) * 4 + 2; x < TILE; x += 8) for (let k = 1; k < 4; k++) px(12, x, y + k, 200, 190, 180);
  }
  fill(13, [52, 52, 56], 50);
  const ore = (t, c, hi) => {
    fill(t, stone, 22);
    for (let n = 0; n < 12; n++) { const x = (rnd() * 14) | 0, y = (rnd() * 14) | 0; for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) px(t, x + dx, y + dy, c[0], c[1], c[2]); if (hi) px(t, x, y, hi[0], hi[1], hi[2]); }
  };
  ore(14, [30, 30, 32]); ore(15, [214, 168, 130]); ore(16, [250, 214, 60]);
  // cobblestone: staggered irregular stones with dark seams
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const row = y >> 2, col = (x + (row & 1) * 3) % 8, cell = ((x + (row & 1) * 3) >> 3) + row * 3, seam = y % 4 === 3 || col === 0;
    const v = seam ? 70 : 118 + ((Math.imul(cell + 7, 2654435761) >>> 24) % 28) + (rnd() - 0.5) * 14;
    px(17, x, y, v, v, v + 3);
  }
  fill(18, [132, 127, 122], 70); for (let n = 0; n < 26; n++) { const v = 70 + rnd() * 50; px(18, (rnd() * 16) | 0, (rnd() * 16) | 0, v, v - 4, v - 8); }
  ore(19, [92, 236, 226], [225, 255, 250]);
  fill(20, plank, 12); rect(20, 0, 0, 15, 0, [96, 66, 34]); rect(20, 0, 15, 15, 15, [96, 66, 34]); rect(20, 0, 0, 0, 15, [96, 66, 34]); rect(20, 15, 0, 15, 15, [96, 66, 34]);
  for (const k of [5, 10]) { rect(20, k, 1, k, 14, [110, 76, 40]); rect(20, 1, k, 14, k, [110, 76, 40]); }
  fill(21, plank, 12); rect(21, 0, 0, 15, 3, [112, 78, 42]); rect(21, 0, 4, 15, 4, [80, 54, 28]);
  rect(21, 2, 6, 5, 8, [150, 154, 160]); rect(21, 3, 9, 4, 13, [90, 62, 32]); rect(21, 8, 6, 13, 7, [205, 208, 212]); rect(21, 11, 8, 12, 13, [90, 62, 32]);
  fill(22, [112, 112, 116], 16); rect(22, 0, 0, 15, 0, [80, 80, 84]); rect(22, 0, 15, 15, 15, [80, 80, 84]); rect(22, 0, 0, 0, 15, [80, 80, 84]); rect(22, 15, 0, 15, 15, [80, 80, 84]); rect(22, 3, 3, 12, 12, [70, 70, 74]);
  fill(23, [122, 122, 126], 16); rect(23, 3, 4, 12, 12, [34, 34, 38]); rect(23, 3, 4, 12, 5, [150, 150, 156]);
  for (let x = 4; x < 12; x += 2) rect(23, x, 6, x, 8, [60, 60, 66]);
  px(23, 5, 11, 200, 90, 30); px(23, 9, 12, 220, 120, 30); px(23, 10, 11, 170, 60, 20);
  fill(24, [150, 100, 44], 14); rect(24, 0, 0, 15, 0, [96, 60, 24]); rect(24, 0, 15, 15, 15, [96, 60, 24]); rect(24, 0, 0, 0, 15, [96, 60, 24]); rect(24, 15, 0, 15, 15, [96, 60, 24]);
  fill(25, [150, 100, 44], 14); rect(25, 0, 0, 15, 0, [96, 60, 24]); rect(25, 0, 15, 15, 15, [96, 60, 24]); rect(25, 0, 5, 15, 5, [88, 54, 22]); rect(25, 6, 4, 9, 8, [196, 198, 204]); rect(25, 7, 6, 8, 8, [60, 60, 66]);
  fill(32, [20, 12, 34], 12); for (let i = 0; i < 26; i++) px(32, (rnd() * TILE) | 0, (rnd() * TILE) | 0, 60 + rnd() * 40, 30 + rnd() * 30, 100 + rnd() * 60); // obsidian: black glass with violet streaks
  fill(33, [214, 84, 8], 50); for (let i = 0; i < 34; i++) px(33, (rnd() * TILE) | 0, (rnd() * TILE) | 0, 255, 190 + rnd() * 60, 40); // lava
  fill(26, [236, 236, 236], 12); for (let y = 2; y < TILE; y += 4) for (let x = 0; x < TILE; x++) px(26, x, y, 214, 214, 216);
})();

// Torch (tile 27), bed foot top (28), bed head top (29) and bed side (30): drawn here, replaced by real textures when a pack is installed.
(() => {
  const g = atlas.getContext('2d'), put = (t, x, y, w, h, c) => { g.fillStyle = c; g.fillRect((t % COLS) * TILE + x, ((t / COLS) | 0) * TILE + y, w, h); };
  g.clearRect((27 % COLS) * TILE, ((27 / COLS) | 0) * TILE, TILE, TILE);
  put(27, 7, 6, 2, 1, '#fff0a0'); put(27, 7, 7, 2, 1, '#f2b134'); put(27, 7, 8, 1, 8, '#8a6a3a'); put(27, 8, 8, 1, 8, '#6f522b');
  for (const t of [28, 29]) { put(t, 0, 0, 16, 16, '#b3322a'); for (let y = 0; y < 16; y += 2) put(t, 0, y, 16, 1, '#a42d26'); put(t, 0, 0, 1, 16, '#8f261f'); put(t, 15, 0, 1, 16, '#8f261f'); }
  put(28, 0, 14, 16, 2, '#7c201a');
  put(29, 1, 1, 14, 5, '#f4f4f4'); put(29, 1, 5, 14, 1, '#d6d6d6'); put(29, 0, 0, 16, 1, '#8f261f');
  put(30, 0, 0, 16, 6, '#b3322a'); put(30, 0, 5, 16, 1, '#7c201a'); put(30, 0, 6, 16, 10, '#a07a45');
  for (let y = 8; y < 16; y += 3) put(30, 0, y, 16, 1, '#8a6a38');
})();
// Desert and cold tiles: 34 cactus side, 35 cactus top, 36 cactus bottom, 37 dead bush, 38 spruce log, 39 spruce log top, 40 spruce leaves, 41 packed snow.
(() => {
  const g = atlas.getContext('2d'), put = (t, x, y, w, h, c) => { g.fillStyle = c; g.fillRect((t % COLS) * TILE + x, ((t / COLS) | 0) * TILE + y, w, h); };
  let n = 99; const rn = () => ((n = (Math.imul(n, 1103515245) + 12345) >>> 0) >>> 16) / 65536;
  const speckle = (t, r, gr, b, j) => { for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const v = (rn() - 0.5) * j; put(t, x, y, 1, 1, `rgb(${r + v | 0},${gr + v | 0},${b + v | 0})`); } };
  speckle(34, 14, 128, 38, 22); for (const x of [2, 6, 10, 14]) put(34, x, 0, 1, 16, '#0b5f1c'); for (let y = 1; y < 16; y += 3) for (const x of [2, 6, 10, 14]) put(34, x - 1, y, 1, 1, '#e8e6b0');
  speckle(35, 20, 142, 44, 22); put(35, 0, 0, 16, 1, '#0b5f1c'); put(35, 0, 15, 16, 1, '#0b5f1c'); put(35, 0, 0, 1, 16, '#0b5f1c'); put(35, 15, 0, 1, 16, '#0b5f1c'); put(35, 5, 5, 6, 6, '#12781f');
  speckle(36, 14, 120, 36, 22); put(36, 0, 0, 16, 1, '#0b5f1c'); put(36, 0, 15, 16, 1, '#0b5f1c');
  g.clearRect((37 % COLS) * TILE, ((37 / COLS) | 0) * TILE, TILE, TILE);
  for (const [x0, y0, x1, y1] of [[8, 15, 8, 7], [8, 12, 4, 7], [8, 12, 12, 6], [8, 9, 6, 3], [8, 9, 11, 2], [4, 7, 2, 4], [12, 6, 14, 3]]) { const st = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= st; i++) put(37, Math.round(x0 + ((x1 - x0) * i) / st), Math.round(y0 + ((y1 - y0) * i) / st), 1, 1, i % 3 ? '#8a6a3b' : '#6e522b'); }
  speckle(38, 74, 56, 40, 16); for (let x = 0; x < TILE; x += 3) put(38, x, 0, 1, 16, '#4a3626');
  speckle(39, 128, 100, 62, 14); for (const r of [3, 6]) { put(39, r, r, 16 - 2 * r, 1, '#6a5030'); put(39, r, 15 - r, 16 - 2 * r, 1, '#6a5030'); put(39, r, r, 1, 16 - 2 * r, '#6a5030'); put(39, 15 - r, r, 1, 16 - 2 * r, '#6a5030'); }
  speckle(40, 40, 86, 52, 34);
  speckle(41, 206, 224, 244, 10);
})();
// Chunk Saver (tile 31): carved stone with gold studs and a glowing diamond in the middle. Always drawn in code, a texture pack does not replace it.
(() => {
  const g = atlas.getContext('2d'), put = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect((31 % COLS) * TILE + x, ((31 / COLS) | 0) * TILE + y, w, h); };
  let n = 7;
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { n = (Math.imul(n, 1103515245) + 12345) >>> 0; const j = (n >>> 16) % 18; put(x, y, 1, 1, `rgb(${116 + j},${124 + j},${134 + j})`); }
  put(0, 0, 16, 1, '#4c535b'); put(0, 15, 16, 1, '#4c535b'); put(0, 0, 1, 16, '#4c535b'); put(15, 0, 1, 16, '#4c535b');
  put(1, 1, 14, 1, '#a9b2bc'); put(1, 1, 1, 14, '#a9b2bc');
  for (const [x, y] of [[2, 2], [12, 2], [2, 12], [12, 12]]) { put(x, y, 2, 2, '#f2b134'); put(x, y, 1, 1, '#ffe08a'); }
  const rows = [[7, 2], [6, 4], [5, 6], [4, 8], [5, 10], [6, 12], [7, 14]]; // a diamond shape, widest in the middle
  for (let i = 0; i < 7; i++) { const w = [2, 4, 6, 8, 6, 4, 2][i], x = 8 - w / 2, y = 4 + i; put(x, y, w, 1, '#2ec4b6'); if (w > 2) put(x + 1, y, w - 2, 1, '#7ff3ff'); }
  put(7, 6, 2, 2, '#ffffff'); void rows;
})();
// Sandstone (tile 44 side, 45 top and bottom), deepslate (46) and seaweed (47, see-through): always drawn in code.
(() => {
  const g = atlas.getContext('2d'), put = (t, x, y, w, h, c) => { g.fillStyle = c; g.fillRect((t % COLS) * TILE + x, ((t / COLS) | 0) * TILE + y, w, h); };
  let sd = 11; const rnd = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return (sd >>> 8) / 16777216; };
  for (const [t, base, spk] of [[44, '#dccb8c', 'rgba(150,120,60,'], [45, '#e3d396', 'rgba(170,140,80,'], [46, '#4b4b53', 'rgba(15,15,22,']]) {
    put(t, 0, 0, 16, 16, base);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (rnd() < 0.35) put(t, x, y, 1, 1, spk + (0.08 + rnd() * 0.16).toFixed(2) + ')');
  }
  for (const y of [3, 4, 10]) put(44, 0, y, 16, 1, 'rgba(150,120,60,0.30)'); put(44, 0, 6, 16, 1, 'rgba(255,245,200,0.25)'); put(44, 0, 13, 16, 2, 'rgba(255,245,200,0.18)');
  for (const [y, h] of [[2, 1], [7, 2], [12, 1]]) { put(46, 0, y, 16, h, 'rgba(10,10,18,0.35)'); put(46, 0, y + h, 16, 1, 'rgba(120,120,135,0.16)'); }
  for (let i = 0; i < 6; i++) put(46, (rnd() * 14) | 0, (rnd() * 14) | 0, 2, 1, 'rgba(120,125,140,0.30)');
  const g47 = g; g47.clearRect((47 % COLS) * TILE, ((47 / COLS) | 0) * TILE, TILE, TILE);
  for (const [bx, ph, col] of [[3, 0, '#2e7d3b'], [8, 2, '#3a9a49'], [12, 4, '#276d33']]) for (let y = 0; y < 16; y++) {
    const x = bx + Math.round(Math.sin(y * 0.55 + ph) * 1.6), w = y > 12 ? 1 : 2; put(47, x, 15 - y, w, 1, y % 5 === 3 ? '#4fb85c' : col);
    if (y % 6 === 4) put(47, x + (ph % 4 === 0 ? -1 : w), 15 - y, 1, 1, '#4fb85c');
  }
})();
// Door pictures (tile 42 lower half, 43 upper half with windows): planks with a darker frame. Always drawn in code.
(() => {
  const g = atlas.getContext('2d'), put = (t, x, y, w, h, c) => { g.fillStyle = c; g.fillRect((t % COLS) * TILE + x, ((t / COLS) | 0) * TILE + y, w, h); };
  for (const t of [42, 43]) {
    put(t, 0, 0, 16, 16, '#9c7440');
    for (let y = 3; y < 16; y += 4) put(t, 1, y, 14, 1, '#876234');
    put(t, 0, 0, 16, 1, '#5e4224'); put(t, 0, 15, 16, 1, '#5e4224'); put(t, 0, 0, 1, 16, '#5e4224'); put(t, 15, 0, 1, 16, '#5e4224');
    put(t, 1, 1, 14, 1, '#b48a52'); put(t, 1, 1, 1, 14, '#b48a52');
  }
  for (const [x, y] of [[3, 3], [9, 3], [3, 8], [9, 8]]) { put(43, x - 1, y - 1, 6, 6, '#5e4224'); put(43, x, y, 4, 4, '#bfe0ee'); put(43, x, y, 2, 1, '#eaf7fb'); }
  for (const y of [2, 9]) { put(42, 3, y, 10, 5, '#5e4224'); put(42, 4, y + 1, 8, 3, '#8a6638'); put(42, 4, y + 1, 8, 1, '#a98050'); }
  put(42, 12, 0, 2, 2, '#e8d27a'); put(42, 12, 0, 1, 1, '#fff2b0'); put(42, 12, 2, 2, 1, '#8a6a1a');
})();
// Generation 7 tiles, drawn in code: 48 birch log side, 49 birch log top, 50 birch leaves, 51 birch planks, 52 spruce planks, 53 grass, 54 tall grass, 55..61 the seven flowers
// (red, orange, yellow, green, blue, indigo, violet). Coloured wool (62..68) and beds (69..86) are made from the wool and red bed pictures further down.
(() => {
  const g = atlas.getContext('2d'), put = (t, x, y, w, h, c) => { g.fillStyle = c; g.fillRect((t % COLS) * TILE + x, ((t / COLS) | 0) * TILE + y, w, h); };
  let n = 4242; const rn = () => ((n = (Math.imul(n, 1103515245) + 12345) >>> 0) >>> 16) / 65536;
  const speckle = (t, r, gr, b, j) => { for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const v = (rn() - 0.5) * j; put(t, x, y, 1, 1, `rgb(${r + v | 0},${gr + v | 0},${b + v | 0})`); } };
  speckle(48, 226, 222, 210, 12); for (let i = 0; i < 9; i++) { const x = (rn() * 13) | 0, y = (rn() * 15) | 0; put(48, x, y, 2 + ((rn() * 3) | 0), 1, '#2a2622'); if (i % 2) put(48, x + 1, y + 1, 1, 1, '#4a443c'); }
  speckle(49, 196, 170, 112, 12); for (const r of [3, 6]) { put(49, r, r, 16 - 2 * r, 1, '#9a7a48'); put(49, r, 15 - r, 16 - 2 * r, 1, '#9a7a48'); put(49, r, r, 1, 16 - 2 * r, '#9a7a48'); put(49, 15 - r, r, 1, 16 - 2 * r, '#9a7a48'); }
  put(49, 0, 0, 16, 1, '#e2ded0'); put(49, 0, 15, 16, 1, '#e2ded0'); put(49, 0, 0, 1, 16, '#e2ded0'); put(49, 15, 0, 1, 16, '#e2ded0');
  speckle(50, 112, 156, 72, 40);
  speckle(51, 196, 180, 124, 12); for (let y = 3; y < TILE; y += 4) put(51, 0, y, 16, 1, '#a89868');
  speckle(52, 118, 88, 54, 12); for (let y = 3; y < TILE; y += 4) put(52, 0, y, 16, 1, '#5a4228');
  for (const t of [53, 54]) g.clearRect((t % COLS) * TILE, ((t / COLS) | 0) * TILE, TILE, TILE);
  const blade = (t, x, h, col, lean) => { for (let i = 0; i < h; i++) put(t, x + Math.round((lean * i) / h * 2), 15 - i, 1, 1, i > h - 3 ? '#8fd060' : col); };
  for (const [x, h, c, l] of [[2, 7, '#4f9a3a', -1], [5, 9, '#5aa844', 0], [8, 6, '#4f9a3a', 1], [10, 10, '#5aa844', -1], [13, 8, '#468a34', 1]]) blade(53, x, h, c, l);
  for (const [x, h, c, l] of [[1, 12, '#4f9a3a', 1], [3, 14, '#5aa844', 0], [5, 10, '#468a34', -1], [7, 15, '#5aa844', 1], [9, 11, '#4f9a3a', -1], [11, 14, '#468a34', 0], [13, 12, '#5aa844', 1], [14, 9, '#4f9a3a', -1]]) blade(54, x, h, c, l);
  for (const t of [55, 56, 57, 58, 59, 60, 61]) g.clearRect((t % COLS) * TILE, ((t / COLS) | 0) * TILE, TILE, TILE);
  const stem = (t, x, y0, y1) => { put(t, x, y0, 1, y1 - y0 + 1, '#3f8a2c'); put(t, x - 1, y1 - 3, 1, 2, '#4f9a3a'); put(t, x + 1, y1 - 5, 1, 2, '#4f9a3a'); };
  // 55 poppy: a red cup with a dark middle
  stem(55, 8, 7, 15); put(55, 6, 3, 5, 5, '#d63630'); put(55, 5, 4, 7, 3, '#e04840'); put(55, 8, 5, 1, 1, '#2a1a1a'); put(55, 7, 4, 1, 1, '#f2766e');
  // 56 tulip: an upright orange bud
  stem(56, 8, 8, 15); put(56, 6, 3, 5, 6, '#f08a24'); put(56, 5, 4, 1, 4, '#f08a24'); put(56, 11, 4, 1, 4, '#f08a24'); put(56, 8, 2, 1, 2, '#f6a448'); put(56, 7, 4, 1, 3, '#ffb866');
  // 57 dandelion: a yellow fluffy head
  stem(57, 8, 7, 15); put(57, 5, 3, 7, 5, '#f2d036'); put(57, 6, 2, 5, 1, '#f6dc58'); put(57, 6, 8, 5, 1, '#d8b420'); put(57, 8, 4, 1, 2, '#c89c10');
  // 58 green clover: three round leaves and a pale green bloom
  stem(58, 8, 6, 15); put(58, 5, 7, 3, 3, '#4cac3a'); put(58, 9, 7, 3, 3, '#4cac3a'); put(58, 7, 4, 3, 3, '#5cc048'); put(58, 7, 2, 3, 2, '#b8e888'); put(58, 8, 1, 1, 1, '#e6f8c8');
  // 59 cornflower: a blue star
  stem(59, 8, 7, 15); put(59, 6, 3, 5, 5, '#3a6ee0'); put(59, 8, 2, 1, 7, '#5a8af0'); put(59, 5, 5, 7, 1, '#5a8af0'); put(59, 8, 5, 1, 1, '#1e3a8a');
  // 60 indigo bellflower: drooping dark blue bells on a bent stem
  put(60, 7, 5, 1, 11, '#3f8a2c'); put(60, 8, 4, 1, 1, '#3f8a2c'); put(60, 9, 4, 2, 4, '#4e3aa8'); put(60, 10, 8, 2, 1, '#6a56c8'); put(60, 5, 7, 2, 4, '#4e3aa8'); put(60, 4, 11, 2, 1, '#6a56c8'); put(60, 6, 3, 3, 3, '#5c48b8'); put(60, 7, 12, 1, 3, '#3f8a2c');
  // 61 allium: a round violet ball on a tall stem
  put(61, 8, 7, 1, 9, '#3f8a2c'); put(61, 5, 2, 7, 6, '#9a4cd0'); put(61, 6, 1, 5, 1, '#9a4cd0'); put(61, 6, 8, 5, 1, '#8a3cc0'); for (const [x, y] of [[6, 3], [9, 4], [7, 6], [10, 6], [5, 5]]) put(61, x, y, 1, 1, '#c890ec');
})();
// Generation 8 tiles, drawn in code: 88 dry farmland (top), 89 watered farmland (top, darker), 90..97 wheat from a seedling (90) to ripe (97).
(() => {
  const g = atlas.getContext('2d'), put = (t, x, y, w, h, c) => { g.fillStyle = c; g.fillRect((t % COLS) * TILE + x, ((t / COLS) | 0) * TILE + y, w, h); };
  let n = 8181; const rn = () => ((n = (Math.imul(n, 1103515245) + 12345) >>> 0) >>> 16) / 65536;
  for (const [t, base, furrow, hi] of [[88, [134, 96, 62], '#6d4c2e', '#9a6f45'], [89, [84, 56, 34], '#47301c', '#5f4026']]) {
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const v = (rn() - 0.5) * 14; put(t, x, y, 1, 1, `rgb(${base[0] + v | 0},${base[1] + v | 0},${base[2] + v | 0})`); }
    for (const y of [3, 7, 11, 15]) { put(t, 0, y, 16, 1, furrow); put(t, 0, y - 1, 16, 1, hi); } // ploughed rows
  }
  for (const t of [90, 91, 92, 93, 94, 95, 96, 97]) g.clearRect((t % COLS) * TILE, ((t / COLS) | 0) * TILE, TILE, TILE);
  for (let s = 0; s < 8; s++) {
    const t = 90 + s, h = Math.round(3 + s * 1.7), green = s < 3 ? ['#4f9a3a', '#6ab84e'] : s < 5 ? ['#6aa63a', '#86bf4a'] : s < 7 ? ['#a8a838', '#c4c050'] : ['#c9a23a', '#e6c862'];
    for (const x of [1, 4, 7, 10, 13]) {
      const hh = h - ((x * 7 + s) % 3), lean = x % 2 ? 1 : -1;
      for (let i = 0; i < hh; i++) put(t, x + (i > hh * 0.6 ? lean * (i % 2 === 0 ? 0 : 0) : 0), 15 - i, 1, 1, i > hh - 3 ? green[1] : green[0]);
      if (s === 7) { put(t, x, 15 - hh, 1, 3, '#f0d878'); put(t, x - 1, 15 - hh + 1, 1, 2, '#e6c862'); put(t, x + 1, 15 - hh + 1, 1, 2, '#e6c862'); }
      else if (s >= 5) put(t, x, 15 - hh, 1, 2, green[1]);
    }
  }
})();
// Generation 10 tiles, drawn in code: 106 jungle log side, 107 top, 108 jungle planks, 109 jungle leaves, 110 banana log side, 111 top, 112 banana leaves, 113..118 saplings (oak, spruce, birch, pine, jungle, banana),
// 119..130 berry bushes (blackberry, strawberry, huckleberry; four growth stages each), 131 cocoa pod, 132 sugar cane. Pine wood and needles (102..105) are made from the spruce pictures further down.
(() => {
  const g = atlas.getContext('2d'), put = (t, x, y, w, h, c) => { g.fillStyle = c; g.fillRect((t % COLS) * TILE + x, ((t / COLS) | 0) * TILE + y, w, h); };
  let n = 1010; const rn = () => ((n = (Math.imul(n, 1103515245) + 12345) >>> 0) >>> 16) / 65536;
  const speckle = (t, r, gr, b, j) => { for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const v = (rn() - 0.5) * j; put(t, x, y, 1, 1, `rgb(${r + v | 0},${gr + v | 0},${b + v | 0})`); } };
  const rings = (t, c) => { for (const r of [3, 6]) { put(t, r, r, 16 - 2 * r, 1, c); put(t, r, 15 - r, 16 - 2 * r, 1, c); put(t, r, r, 1, 16 - 2 * r, c); put(t, 15 - r, r, 1, 16 - 2 * r, c); } };
  speckle(106, 92, 72, 46, 16); for (const x of [1, 5, 9, 13]) put(106, x, 0, 1, 16, '#4a3a24'); for (let i = 0; i < 10; i++) put(106, (rn() * 16) | 0, (rn() * 16) | 0, 1, 2, '#5a7a3a');
  speckle(107, 168, 128, 80, 12); rings(107, '#8a6a3a');
  speckle(108, 172, 122, 86, 12); for (let y = 3; y < TILE; y += 4) put(108, 0, y, 16, 1, '#7a5230');
  speckle(109, 30, 118, 26, 46);
  speckle(110, 178, 170, 108, 14); for (let y = 2; y < TILE; y += 4) put(110, 0, y, 16, 1, '#8a7c48'); for (let i = 0; i < 6; i++) put(110, (rn() * 16) | 0, (rn() * 16) | 0, 1, 1, '#9ab05a');
  speckle(111, 150, 162, 92, 12); rings(111, '#7a8a44');
  speckle(112, 96, 208, 52, 36);
  for (let t = 113; t <= 132; t++) g.clearRect((t % COLS) * TILE, ((t / COLS) | 0) * TILE, TILE, TILE);
  const disc = (t, cx, cy, r, c, hi) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + 1 && rn() > 0.08) put(t, cx + x, cy + y, 1, 1, rn() < 0.28 ? hi : c); };
  const stem = (t, c, y0 = 9) => put(t, 7, y0, 2, 16 - y0, c);
  const cone = (t, top, bot, c, hi) => { for (let y = top; y <= bot; y++) { const w = 1 + Math.floor((y - top) * 0.55); for (let x = -w; x <= w; x++) put(t, 8 + x, y, 1, 1, (x + y) % 3 === 0 ? hi : c); } };
  stem(113, '#6b4a24'); disc(113, 8, 7, 4, '#3f8a2c', '#62b04a');
  stem(114, '#5a4028', 11); cone(114, 2, 11, '#2f5a38', '#44805a');
  stem(115, '#e6e2d2'); put(115, 7, 11, 1, 1, '#2a2622'); disc(115, 8, 6, 4, '#7ab04c', '#a2d46a');
  stem(116, '#7a5a38', 11); cone(116, 2, 11, '#3f7a48', '#62a06a');
  stem(117, '#6a4a2a', 8); disc(117, 4, 7, 3, '#2e9a2a', '#58c04a'); disc(117, 12, 7, 3, '#2e9a2a', '#58c04a'); disc(117, 8, 4, 3, '#3aaa32', '#6ad05a');
  stem(118, '#8a9a4a', 7); for (const [x, y] of [[3, 6], [4, 5], [5, 4], [6, 4], [10, 4], [11, 4], [12, 5], [13, 6], [7, 2], [8, 2]]) put(118, x, y, 2, 1, (x + y) & 1 ? '#7ed03a' : '#9ae85a');
  const PAL = [{ l: ['#2f6a2a', '#3f8a34', '#245a22'], b: '#2a1a3a', h: '#6a58a0', f: '#f4e8f0' }, { l: ['#3a8a30', '#4aa23c', '#2c7026'], b: '#d8262c', h: '#ff8a80', f: '#ffffff' }, { l: ['#3c7a38', '#4c9446', '#2e6630'], b: '#4a5ab8', h: '#8a9ae0', f: '#fff0f8' }];
  for (let k = 0; k < 3; k++) for (let st = 0; st < 4; st++) {
    const t = 119 + k * 4 + st, P = PAL[k], hgt = [3, 7, 10, 13][st], hw = [2, 4, 6, 7][st];
    if (st === 0) { for (const [x, y, w] of [[7, 13, 2], [6, 12, 1], [9, 12, 1], [5, 11, 1], [10, 11, 1]]) put(t, x, y, w, 1, P.l[(x + y) % 3]); put(t, 7, 14, 2, 2, '#5a3a20'); continue; }
    for (let y = 0; y < hgt; y++) {
      const wid = Math.max(1, Math.round(hw * Math.sqrt(1 - (y / hgt) ** 2 * 0.9))); if (y < 2) put(t, 7, 15 - y, 2, 1, '#5a3a20');
      for (let x = -wid; x <= wid; x++) if (y >= 2 || Math.abs(x) > 1) put(t, 8 + x, 15 - y, 1, 1, P.l[Math.floor(rn() * 3)]);
    }
    const spots = []; for (let i = 0; i < 40 && spots.length < (st === 3 ? 9 : 4); i++) { const x = 8 + Math.round((rn() - 0.5) * 2 * (hw - 1)), y = 15 - 2 - Math.floor(rn() * (hgt - 3)); if (!spots.some(([a, b]) => Math.abs(a - x) < 2 && Math.abs(b - y) < 2)) spots.push([x, y]); }
    if (st === 3) for (const [x, y] of spots) { put(t, x, y, 2, 2, P.b); put(t, x, y, 1, 1, P.h); }
    else if (st === 2) for (const [x, y] of spots) put(t, x, y, 1, 1, P.f); // flowers
  }
  put(131, 0, 0, 16, 16, '#96562a'); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (rn() < 0.3) put(131, x, y, 1, 1, rn() < 0.5 ? '#7a4220' : '#b06a38');
  for (const x of [3, 7, 11]) put(131, x, 0, 1, 16, '#5a3014'); put(131, 0, 0, 16, 1, '#6a8a2a'); put(131, 0, 0, 16, 1, '#4a6a1a');
  for (const [bx, hh] of [[3, 15], [8, 16], [12, 14]]) for (let y = 0; y < hh; y++) { put(132, bx, 15 - y, 2, 1, '#7dc24a'); put(132, bx, 15 - y, 1, 1, '#9ae060'); if (y % 5 === 4) put(132, bx - 1, 15 - y, 4, 1, '#4f8a32'); }
  for (const [x, y] of [[0, 6], [1, 5], [14, 9], [15, 8], [5, 2], [6, 1]]) put(132, x, y, 1, 1, '#6ab038');
})();
// Generation 12 tiles, drawn in code: 133 block of coal, 134 block of iron, 135 block of gold, 136 block of diamond (a texture pack's coal_block, iron_block, gold_block and diamond_block replace them).
(() => {
  const g = atlas.getContext('2d'), put = (t, x, y, w, h, c) => { g.fillStyle = c; g.fillRect((t % COLS) * TILE + x, ((t / COLS) | 0) * TILE + y, w, h); };
  let n = 1212; const rn = () => ((n = (Math.imul(n, 1103515245) + 12345) >>> 0) >>> 16) / 65536;
  const slab = (t, base, edge, hi, lo, j) => { // a bevelled slab: darker rim, lighter inner face, a little noise
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const v = (rn() - 0.5) * j, c = base.map((q) => Math.max(0, Math.min(255, q + v | 0))); put(t, x, y, 1, 1, `rgb(${c[0]},${c[1]},${c[2]})`); }
    put(t, 0, 0, 16, 1, edge); put(t, 0, 15, 16, 1, edge); put(t, 0, 0, 1, 16, edge); put(t, 15, 0, 1, 16, edge);
    put(t, 1, 1, 14, 1, hi); put(t, 1, 1, 1, 14, hi); put(t, 1, 14, 14, 1, lo); put(t, 14, 1, 1, 14, lo);
  };
  slab(133, [34, 34, 38], '#0c0c0e', '#4a4a52', '#16161a', 18);
  for (let i = 0; i < 9; i++) { const x = 2 + ((rn() * 10) | 0), y = 2 + ((rn() * 10) | 0); put(133, x, y, 2, 2, '#55555e'); put(133, x, y, 1, 1, '#7a7a86'); }
  slab(134, [214, 217, 220], '#8d9296', '#ffffff', '#aeb3b8', 10);
  for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) { put(134, x, y, 1, 1, '#7a7f84'); put(134, x + 1, y + 1, 1, 1, '#f4f6f7'); }
  put(134, 4, 7, 8, 2, '#c4c8cc'); put(134, 4, 7, 8, 1, '#eef0f2');
  slab(135, [246, 214, 66], '#b8891a', '#fff39a', '#d4a52a', 14);
  for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) { put(135, x, y, 1, 1, '#a07514'); put(135, x + 1, y + 1, 1, 1, '#fffbc8'); }
  put(135, 4, 7, 8, 2, '#e8be3a'); put(135, 4, 7, 8, 1, '#fff6b0');
  slab(136, [88, 232, 220], '#1f9c94', '#c8fffa', '#36c4ba', 16);
  for (const [x, y, w] of [[3, 3, 3], [9, 5, 4], [4, 9, 4], [10, 11, 3]]) { put(136, x, y, w, 2, '#aefff7'); put(136, x, y + 2, w, 1, '#2cb8ae'); }
  for (const [x, y] of [[2, 2], [13, 8], [7, 13]]) { put(136, x, y, 1, 1, '#ffffff'); }
})();
// Generation 12: the steering wheel (tile 137 side, 140 planks), the cannon (138 side with a muzzle ring, 139 top with a fuse hole).
(() => {
  const g = atlas.getContext('2d'), put = (t, x, y, w, h, c) => { g.fillStyle = c; g.fillRect((t % COLS) * TILE + x, ((t / COLS) | 0) * TILE + y, w, h); };
  for (const t of [137, 140]) { put(t, 0, 0, 16, 16, '#a8844f'); for (let y = 3; y < 16; y += 4) put(t, 0, y, 16, 1, '#7a5c32'); for (let y = 1; y < 16; y += 4) put(t, (y * 5) % 12 + 2, y, 2, 1, '#bd9a62'); }
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5), ax = Math.abs(x - 7.5), ay = Math.abs(y - 7.5);
    if (d < 1.9) put(137, x, y, 1, 1, '#2e1c0c');
    else if (d > 4.6 && d < 6.4) put(137, x, y, 1, 1, '#5a3a1c');
    else if (d < 6.4 && (ax < 0.8 || ay < 0.8 || Math.abs(ax - ay) < 0.9)) put(137, x, y, 1, 1, '#7a4f26');
    else if (d >= 6.4 && d < 7.7 && (ax < 1.1 || ay < 1.1 || Math.abs(ax - ay) < 1.1)) put(137, x, y, 1, 1, '#2e1c0c'); // the handles
  }
  put(138, 0, 0, 16, 16, '#3b3d42'); put(138, 0, 0, 16, 2, '#55585f'); put(138, 0, 14, 16, 2, '#2a2b2f'); put(138, 0, 3, 16, 1, '#2a2b2f');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const d = Math.hypot(x - 7.5, y - 8); if (d < 3.4) put(138, x, y, 1, 1, '#0e0f10'); else if (d < 4.6) put(138, x, y, 1, 1, '#6a6d74'); else if (((x * 7 + y * 13) & 7) === 0) put(138, x, y, 1, 1, '#47494e'); }
  put(139, 0, 0, 16, 16, '#45474c'); put(139, 0, 0, 16, 1, '#5d6066'); put(139, 0, 15, 16, 1, '#2d2e32'); put(139, 6, 6, 4, 4, '#2a2b2f'); put(139, 7, 7, 2, 2, '#0e0f10'); put(139, 7, 3, 1, 3, '#8a6a3a'); put(139, 7, 2, 1, 1, '#ffb030');
})();
// Slime block (tile 141): a bright jelly cube with a darker rim, a glassy inner square and a few bubbles (a texture pack's slime_block replaces it).
(() => {
  const g = atlas.getContext('2d'), put = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect((141 % COLS) * TILE + x, ((141 / COLS) | 0) * TILE + y, w, h); };
  let n = 1414; const rn = () => ((n = (Math.imul(n, 1103515245) + 12345) >>> 0) >>> 16) / 65536;
  put(0, 0, 16, 16, '#5b9a3a'); put(1, 1, 14, 14, '#76c24d');
  for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) { const v = rn(); put(x, y, 1, 1, v < 0.25 ? '#8bd95d' : v < 0.4 ? '#69b343' : '#7ccb52'); }
  put(2, 2, 12, 1, '#a5ec7c'); put(2, 2, 1, 12, '#a5ec7c'); put(2, 13, 12, 1, '#5aa036'); put(13, 2, 1, 12, '#5aa036');
  for (const [x, y] of [[4, 5], [9, 4], [6, 9], [10, 10], [4, 11]]) { put(x, y, 2, 2, '#b9f58f'); put(x, y, 1, 1, '#e2ffc8'); }
})();
// Generation 12 tiles (drawn in code): 142 ruby ore, 143 sapphire ore, 144 deepslate ruby ore, 145 mossy cobblestone, 146 cobweb, 147 road block top, 148 road block side,
// 149..152 carrots (four growth stages), 153..156 potatoes (four growth stages).
(() => {
  const g = atlas.getContext('2d'), at = (t) => [(t % COLS) * TILE, ((t / COLS) | 0) * TILE], put = (t, x, y, w, h, c) => { const [ax, ay] = at(t); g.fillStyle = c; g.fillRect(ax + x, ay + y, w, h); };
  let n = 1212; const rn = () => ((n = (Math.imul(n, 1103515245) + 12345) >>> 0) >>> 16) / 65536;
  const speckle = (t, r, gr, b, j) => { for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const v = (rn() - 0.5) * j; put(t, x, y, 1, 1, `rgb(${r + v | 0},${gr + v | 0},${b + v | 0})`); } };
  const gems = (t, base, dark, mid, light) => { // stone with a few clusters of faceted gems
    speckle(t, base[0], base[1], base[2], 22);
    for (let k = 0; k < 7; k++) {
      const x = 1 + ((rn() * 12) | 0), y = 1 + ((rn() * 12) | 0);
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [rn() < 0.5 ? -1 : 2, rn() < 0.5 ? 0 : 1]]) put(t, x + dx, y + dy, 1, 1, mid);
      put(t, x, y, 1, 1, light); put(t, x + 1, y + 1, 1, 1, dark);
    }
  };
  gems(142, [125, 125, 128], '#7a0c18', '#d8202e', '#ff8c94');
  gems(143, [125, 125, 128], '#14288a', '#2f5fe0', '#a8c4ff');
  gems(144, [75, 75, 83], '#7a0c18', '#d8202e', '#ff8c94');
  // generation 13: blocks of ruby (157) and sapphire (158): a bevelled slab of the gem, with cut facets
  const gemBlock = (t, base, edge, hi, lo, dark, light) => {
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const v = (rn() - 0.5) * 14, q = base.map((k) => Math.max(0, Math.min(255, k + v | 0))); put(t, x, y, 1, 1, `rgb(${q[0]},${q[1]},${q[2]})`); }
    put(t, 0, 0, 16, 1, edge); put(t, 0, 15, 16, 1, edge); put(t, 0, 0, 1, 16, edge); put(t, 15, 0, 1, 16, edge);
    put(t, 1, 1, 14, 1, hi); put(t, 1, 1, 1, 14, hi); put(t, 1, 14, 14, 1, lo); put(t, 14, 1, 1, 14, lo);
    for (const [x, y, w] of [[3, 3, 4], [9, 4, 3], [4, 9, 3], [9, 10, 4]]) { put(t, x, y, w, 2, light); put(t, x, y + 2, w, 1, dark); put(t, x + w, y, 1, 3, dark); } // (four facets)
    for (const [x, y] of [[2, 12], [12, 2], [7, 7]]) put(t, x, y, 1, 1, '#ffffff');
  };
  gemBlock(157, [200, 28, 44], '#5a0610', '#ff7a86', '#8c0f1e', '#7a0c18', '#ff8c94');
  gemBlock(158, [40, 84, 214], '#0c1a5e', '#9cb8ff', '#1a3aa0', '#14288a', '#a8c4ff');
  // mossy cobblestone: the cobblestone picture with green moss growing over it
  { const [sx, sy] = at(17), [dx, dy] = at(145); g.drawImage(atlas, sx, sy, TILE, TILE, dx, dy, TILE, TILE);
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const m = rn(); if (m < 0.34 + (((x + y) & 3) === 0 ? 0.08 : 0)) put(145, x, y, 1, 1, m < 0.12 ? '#4f8a35' : m < 0.24 ? '#3f7a2c' : '#5f9a42'); } }
  // cobweb: see-through, thin white threads out from the corners and the middle
  { const [ax, ay] = at(146); g.clearRect(ax, ay, TILE, TILE);
    for (let i = 0; i < 16; i++) { put(146, i, i, 1, 1, '#f2f2f2'); put(146, 15 - i, i, 1, 1, '#e4e4e4'); put(146, i, 7, 1, 1, i % 2 ? '#d8d8d8' : '#ececec'); put(146, 7, i, 1, 1, i % 2 ? '#d8d8d8' : '#ececec'); }
    for (const r of [3, 5, 7]) for (let a = 0; a < 48; a++) { const t = (a / 48) * 6.2832, x = Math.round(7.5 + Math.cos(t) * r), y = Math.round(7.5 + Math.sin(t) * r); if (a % 2 === 0) put(146, x, y, 1, 1, '#e8e8e8'); } }
  // road block: packed tan earth on top, the same earth with a darker dirt edge on the sides
  speckle(147, 156, 128, 82, 26); for (let k = 0; k < 14; k++) put(147, (rn() * 16) | 0, (rn() * 16) | 0, 1 + ((rn() * 2) | 0), 1, 'rgba(104,82,50,0.55)'); for (let k = 0; k < 8; k++) put(147, (rn() * 16) | 0, (rn() * 16) | 0, 1, 1, 'rgba(196,170,120,0.6)');
  speckle(148, 121, 85, 58, 20); for (let x = 0; x < 16; x++) { const h = 2 + ((rn() * 2) | 0); for (let y = 0; y < h; y++) put(148, x, y, 1, 1, `rgb(${152 + (rn() * 14) | 0},${124 + (rn() * 14) | 0},${80 + (rn() * 10) | 0})`); }
  // carrots and potatoes: a patch of leaves that grows, and (stage 3) the orange tops of the carrots or the pale flowers over the potatoes
  for (let st = 0; st < 4; st++) for (const [t0, root] of [[149, 0], [153, 1]]) {
    const t = t0 + st, [ax, ay] = at(t); g.clearRect(ax, ay, TILE, TILE);
    const h = [4, 7, 10, 12][st];
    for (const bx of [2, 5, 8, 11, 14]) { const lh = h - ((bx * 7) % 3); for (let y = 0; y < lh; y++) { const x = bx + (y > lh - 3 ? ((y + bx) & 1 ? 1 : -1) : 0); put(t, x, 15 - y, 1, 1, y > lh - 3 ? '#5cb848' : '#3f8c32'); if (y > 1 && y < lh - 2 && (y + bx) % 3 === 0) { put(t, x - 1, 15 - y, 1, 1, '#4ca03a'); put(t, x + 1, 15 - y, 1, 1, '#4ca03a'); } } }
    if (st === 3) { if (!root) for (const bx of [2, 5, 8, 11, 14]) { put(t, bx, 14, 1, 1, '#f08a1c'); put(t, bx, 15, 1, 1, '#d8700a'); } else for (const bx of [3, 7, 11]) { put(t, bx, 3 + (bx % 3), 1, 1, '#f4f0b8'); put(t, bx + 1, 3 + (bx % 3), 1, 1, '#d8d49a'); put(t, bx, 15, 2, 1, '#c8a064'); } }
  }
})();
// Paint the real textures over the code-drawn ones. Only the first square frame is used (water and other strips are animated in the real game).
function frameOf(img, tint, size = TILE) {
  const c = mk(size, size), g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0, img.width, img.width, 0, 0, size, size);
  if (tint) { const d = g.getImageData(0, 0, size, size), a = d.data; for (let i = 0; i < a.length; i += 4) { a[i] = (a[i] * tint[0]) / 255; a[i + 1] = (a[i + 1] * tint[1]) / 255; a[i + 2] = (a[i + 2] * tint[2]) / 255; } g.putImageData(d, 0, 0); }
  return c;
}
if (PACK.on) {
  const g = atlas.getContext('2d'); g.imageSmoothingEnabled = false;
  const put = (t, c) => { const x = (t % COLS) * TILE, y = ((t / COLS) | 0) * TILE; g.clearRect(x, y, TILE, TILE); g.drawImage(c, 0, 0, TILE, TILE, x, y, TILE, TILE); };
  for (const [t, [name, tint]] of Object.entries(BLOCK_TILES)) if (PACK.block[name]) put(+t, frameOf(PACK.block[name], tint));
  if (PACK.block.grass_block_side) { // dirt with the green fringe: the real side texture plus its grey overlay, tinted like the top
    const c = frameOf(PACK.block.grass_block_side), cg = c.getContext('2d');
    if (PACK.block.grass_block_side_overlay) cg.drawImage(frameOf(PACK.block.grass_block_side_overlay, GRASS), 0, 0);
    put(1, c);
  }
  if (PACK.block.red_wool) { // bed: red blanket, white pillow, and a planks frame
    const red = frameOf(PACK.block.red_wool), white = PACK.block.white_wool && frameOf(PACK.block.white_wool), planks = PACK.block.oak_planks && frameOf(PACK.block.oak_planks);
    const make = (draw) => { const c = mk(TILE, TILE); draw(c.getContext('2d')); return c; }, shade = (cg, x, y, w, h, a) => { cg.fillStyle = `rgba(0,0,0,${a})`; cg.fillRect(x, y, w, h); };
    put(28, make((cg) => { cg.drawImage(red, 0, 0); shade(cg, 0, 14, 16, 2, 0.3); shade(cg, 0, 0, 1, 16, 0.15); shade(cg, 15, 0, 1, 16, 0.15); }));
    put(29, make((cg) => { cg.drawImage(red, 0, 0); if (white) cg.drawImage(white, 0, 0, 16, 5, 1, 1, 14, 5); shade(cg, 1, 5, 14, 1, 0.12); shade(cg, 0, 0, 1, 16, 0.15); shade(cg, 15, 0, 1, 16, 0.15); }));
    put(30, make((cg) => { cg.drawImage(red, 0, 0, 16, 6, 0, 0, 16, 6); if (planks) cg.drawImage(planks, 0, 6, 16, 10, 0, 6, 16, 10); shade(cg, 0, 5, 16, 1, 0.3); }));
  }
  if (PACK.block.spruce_leaves) {
    const c = mk(TILE, TILE), cg = c.getContext('2d'); cg.fillStyle = 'rgb(26,50,32)'; cg.fillRect(0, 0, TILE, TILE);
    cg.drawImage(frameOf(PACK.block.spruce_leaves, [97, 153, 97]), 0, 0); put(40, c);
  }
  if (PACK.block.birch_leaves) {
    const c = mk(TILE, TILE), cg = c.getContext('2d'); cg.fillStyle = 'rgb(70,100,44)'; cg.fillRect(0, 0, TILE, TILE);
    cg.drawImage(frameOf(PACK.block.birch_leaves, [128, 167, 85]), 0, 0); put(50, c);
  }
  if (PACK.block.jungle_leaves) {
    const c = mk(TILE, TILE), cg = c.getContext('2d'); cg.fillStyle = 'rgb(20,66,14)'; cg.fillRect(0, 0, TILE, TILE);
    cg.drawImage(frameOf(PACK.block.jungle_leaves, [86, 190, 36]), 0, 0); put(109, c);
  }
  if (PACK.block.oak_leaves) { // keep leaves solid (no see-through holes): tinted leaf over a dark green backing
    const c = mk(TILE, TILE), cg = c.getContext('2d'); cg.fillStyle = 'rgb(36,66,20)'; cg.fillRect(0, 0, TILE, TILE);
    cg.drawImage(frameOf(PACK.block.oak_leaves, FOLIAGE), 0, 0); put(8, c);
  }
}
// Pine wood and pine needles (tiles 102 log side, 103 log top, 104 planks, 105 leaves) are the spruce pictures a little lighter (so a texture pack's spruce carries over).
(() => {
  const g = atlas.getContext('2d'), at = (t) => [(t % COLS) * TILE, ((t / COLS) | 0) * TILE];
  for (const [src, dst] of [[38, 102], [39, 103], [52, 104], [40, 105]]) {
    const [sx, sy] = at(src), d = g.getImageData(sx, sy, TILE, TILE), a = d.data;
    for (let i = 0; i < a.length; i += 4) { a[i] = Math.min(255, a[i] * 1.22 + 12); a[i + 1] = Math.min(255, a[i + 1] * 1.22 + 12); a[i + 2] = Math.min(255, a[i + 2] * 1.14 + 6); }
    const [dx, dy] = at(dst); g.putImageData(d, dx, dy);
  }
})();
// Coloured wool (tiles 62..68) is the white wool picture in each colour; the six other beds (69..86) are the red bed's three pictures recoloured, so a texture pack's wool and bed carry over.
(() => {
  const g = atlas.getContext('2d'), at = (t) => [(t % COLS) * TILE, ((t / COLS) | 0) * TILE];
  const wool = (() => { const [x, y] = at(26); return g.getImageData(x, y, TILE, TILE); })();
  COLOR_RGB.forEach((col, c) => {
    const d = g.createImageData(TILE, TILE);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = Math.min(255, wool.data[i] * col[0] / 236); d.data[i + 1] = Math.min(255, wool.data[i + 1] * col[1] / 236); d.data[i + 2] = Math.min(255, wool.data[i + 2] * col[2] / 236); d.data[i + 3] = wool.data[i + 3]; }
    const [x, y] = at(62 + c); g.putImageData(d, x, y);
  });
  for (let c = 1; c <= 6; c++) for (let k = 0; k < 3; k++) {
    const [sx, sy] = at(28 + k), src = g.getImageData(sx, sy, TILE, TILE), d = g.createImageData(TILE, TILE), col = COLOR_RGB[c];
    for (let i = 0; i < src.data.length; i += 4) {
      const r = src.data[i], gr = src.data[i + 1], b = src.data[i + 2], reddish = r > 70 && r > gr * 1.5 && r > b * 1.5, f = reddish ? Math.min(1.25, r / 185) : 1;
      d.data[i] = reddish ? Math.min(255, col[0] * f) : r; d.data[i + 1] = reddish ? Math.min(255, col[1] * f) : gr; d.data[i + 2] = reddish ? Math.min(255, col[2] * f) : b; d.data[i + 3] = src.data[i + 3];
    }
    const [x, y] = at(69 + (c - 1) * 3 + k); g.putImageData(d, x, y);
  }
})();
if (PACK.entity.chest) { // faces of the real chest model (64 x 64 skin): lid top, and lid front + base front with the latch
  const img = PACK.entity.chest, u = img.width / 64, g = atlas.getContext('2d'); g.imageSmoothingEnabled = false;
  const tile = (t, draw) => { const x = (t % COLS) * TILE, y = ((t / COLS) | 0) * TILE; g.clearRect(x, y, TILE, TILE); draw(x, y); };
  const cut = (sx, sy, sw, sh, x, y, w, h) => g.drawImage(img, sx * u, sy * u, sw * u, sh * u, x, y, w, h);
  tile(24, (x, y) => cut(14, 0, 14, 14, x, y, TILE, TILE));
  tile(25, (x, y) => { cut(14, 14, 14, 5, x, y, TILE, 5); cut(14, 33, 14, 10, x, y + 5, TILE, 11); cut(1, 1, 2, 4, x + 7, y + 4, 2, 4); });
}
// Water is drawn from a strip of frames that the game scrolls through, so it shimmers like the real thing.
export const WATER_FRAMES = PACK.block.water_still ? Math.max(1, Math.min(32, Math.floor(PACK.block.water_still.height / PACK.block.water_still.width))) : 8;
export const waterStrip = (() => {
  const c = mk(TILE, TILE * WATER_FRAMES), g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  const w = PACK.block.water_still;
  if (w) {
    for (let f = 0; f < WATER_FRAMES; f++) g.drawImage(w, 0, f * w.width, w.width, w.width, 0, f * TILE, TILE, TILE);
    const d = g.getImageData(0, 0, TILE, TILE * WATER_FRAMES), a = d.data;
    for (let i = 0; i < a.length; i += 4) { a[i] = (a[i] * WATER_TINT[0]) / 255; a[i + 1] = (a[i + 1] * WATER_TINT[1]) / 255; a[i + 2] = (a[i + 2] * WATER_TINT[2]) / 255; a[i + 3] = 255; }
    g.putImageData(d, 0, 0);
  } else {
    // Calm water: the picture never moves; every pixel only twinkles a little on its own rhythm (a scrolling picture would look like a current).
    const sx = (5 % COLS) * TILE, sy = ((5 / COLS) | 0) * TILE, base = atlas.getContext('2d').getImageData(sx, sy, TILE, TILE).data;
    for (let f = 0; f < WATER_FRAMES; f++) {
      const d = g.createImageData(TILE, TILE), a = d.data;
      for (let i = 0; i < TILE * TILE; i++) {
        const ph = ((i * 2654435761) >>> 0) / 4294967296 * 6.2832, k = 0.93 + 0.07 * Math.sin((f / WATER_FRAMES) * 6.2832 + ph);
        a[i * 4] = base[i * 4] * k; a[i * 4 + 1] = base[i * 4 + 1] * k; a[i * 4 + 2] = base[i * 4 + 2] * k; a[i * 4 + 3] = 255;
      }
      g.putImageData(d, 0, f * TILE);
    }
  }
  return c;
})();
// Flowing water has its own, larger (32 x 32) animation. We also work out which way its frames scroll, so the game can turn the picture
// to run along the direction the water is flowing: FLOW_DIR is 1 when the pattern moves down the image from frame to frame, -1 when up.
const FW = 32, fl = PACK.block.water_flow;
export const FLOW_FRAMES = fl ? Math.max(1, Math.min(64, Math.floor(fl.height / fl.width))) : 16;
export const flowStrip = (() => {
  const c = mk(FW, FW * FLOW_FRAMES), g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  if (fl) {
    for (let f = 0; f < FLOW_FRAMES; f++) g.drawImage(fl, 0, f * fl.width, fl.width, fl.width, 0, f * FW, FW, FW);
    const d = g.getImageData(0, 0, FW, FW * FLOW_FRAMES), a = d.data;
    for (let i = 0; i < a.length; i += 4) { a[i] = (a[i] * WATER_TINT[0]) / 255; a[i + 1] = (a[i + 1] * WATER_TINT[1]) / 255; a[i + 2] = (a[i + 2] * WATER_TINT[2]) / 255; a[i + 3] = 255; }
    g.putImageData(d, 0, 0);
  } else { // built-in art: the still water pattern, repeated 2 x 2 and sliding downward
    const sx = (5 % COLS) * TILE, sy = ((5 / COLS) | 0) * TILE, t = mk(FW, FW), tg = t.getContext('2d');
    for (let i = 0; i < 4; i++) tg.drawImage(atlas, sx, sy, TILE, TILE, (i & 1) * TILE, (i >> 1) * TILE, TILE, TILE);
    for (let f = 0; f < FLOW_FRAMES; f++) { const s = (f * 2) % FW; g.drawImage(t, 0, 0, FW, FW - s, 0, f * FW + s, FW, FW - s); if (s) g.drawImage(t, 0, FW - s, FW, s, 0, f * FW, FW, s); }
  }
  return c;
})();
export const FLOW_DIR = (() => {
  const d = flowStrip.getContext('2d').getImageData(0, 0, FW, FW * FLOW_FRAMES).data, lum = (f, x, y) => { const i = ((f * FW + ((y + FW) % FW)) * FW + x) * 4; return d[i] + d[i + 1] + d[i + 2]; };
  let best = 0, bestErr = Infinity;
  for (const s of [0, 1, -1, 2, -2, 3, -3]) { // ties favour 0, which reads as the default direction (down)
    let err = 0;
    for (let f = 0; f < Math.min(FLOW_FRAMES - 1, 8); f++) for (let y = 0; y < FW; y++) for (let x = 0; x < FW; x++) err += Math.abs(lum(f + 1, x, y) - lum(f, x, y - s));
    if (err < bestErr) { bestErr = err; best = s; }
  }
  return best < 0 ? -1 : 1;
})();
// Lava is a strip of animation frames that the game scrolls through, like water (the real lava texture when a pack is installed).
export const LAVA_FRAMES = PACK.block.lava_still ? Math.max(1, Math.min(40, Math.floor(PACK.block.lava_still.height / PACK.block.lava_still.width))) : 12;
export const lavaStrip = (() => {
  const c = mk(TILE, TILE * LAVA_FRAMES), g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  const l = PACK.block.lava_still;
  if (l) for (let f = 0; f < LAVA_FRAMES; f++) g.drawImage(l, 0, f * l.width, l.width, l.width, 0, f * TILE, TILE, TILE);
  else {
    const sx = (33 % COLS) * TILE, sy = ((33 / COLS) | 0) * TILE;
    for (let f = 0; f < LAVA_FRAMES; f++) { const s = f % TILE; g.drawImage(atlas, sx, sy + s, TILE, TILE - s, 0, f * TILE, TILE, TILE - s); if (s) g.drawImage(atlas, sx, sy, TILE, s, 0, f * TILE + TILE - s, TILE, s); }
  }
  return c;
})();
// Generation 8: deepslate ores (tiles 98..101) are the stone ore's specks drawn on the deepslate picture. The specks are whatever differs from the plain stone tile, so a texture pack's ores carry over.
(() => {
  const g = atlas.getContext('2d'), rd = (t) => g.getImageData((t % COLS) * TILE, ((t / COLS) | 0) * TILE, TILE, TILE);
  const stone = rd(3).data, base = rd(46), lim = PACK.on ? 40 : 90;
  for (const [src, dst] of [[14, 98], [15, 99], [16, 100], [19, 101]]) {
    const o = rd(src).data, out = new ImageData(new Uint8ClampedArray(base.data), TILE, TILE), d = out.data;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(o[i] - stone[i]) + Math.abs(o[i + 1] - stone[i + 1]) + Math.abs(o[i + 2] - stone[i + 2]) > lim) { d[i] = o[i]; d[i + 1] = o[i + 1]; d[i + 2] = o[i + 2]; d[i + 3] = 255; }
    g.putImageData(out, (dst % COLS) * TILE, ((dst / COLS) | 0) * TILE);
  }
})();
// Generation 15: the Underworld's block pictures (tiles 159..169), drawn in code like the rest (a texture pack does not cover them).
(() => {
  const g = atlas.getContext('2d');
  let s = 4242;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const px = (t, x, y, r, gr, b, a = 1) => { g.fillStyle = `rgba(${r | 0},${gr | 0},${b | 0},${a})`; g.fillRect((t % COLS) * TILE + x, ((t / COLS) | 0) * TILE + y, 1, 1); };
  const fill = (t, c, j) => { for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const n = (rnd() - 0.5) * j; px(t, x, y, c[0] + n, c[1] + n, c[2] + n); } };
  const rect = (t, x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(t, x, y, c[0], c[1], c[2]); };
  const clear = (t) => g.clearRect((t % COLS) * TILE, ((t / COLS) | 0) * TILE, TILE, TILE);
  const basalt = (t) => { // dark blue-grey rock with faint vertical columns
    fill(t, [58, 60, 70], 16);
    for (let x = 3; x < TILE; x += 5) for (let y = 0; y < TILE; y++) if (rnd() < 0.8) px(t, x, y, 36, 37, 46);
    for (let n = 0; n < 14; n++) { const v = 84 + rnd() * 22; px(t, (rnd() * TILE) | 0, (rnd() * TILE) | 0, v, v + 2, v + 10); }
  };
  const specks = (t, c, hi) => { for (let n = 0; n < 11; n++) { const x = (rnd() * 14) | 0, y = (rnd() * 14) | 0; for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) px(t, x + dx, y + dy, c[0], c[1], c[2]); if (hi) px(t, x, y, hi[0], hi[1], hi[2]); } };
  basalt(159);
  basalt(160); specks(160, [14, 14, 16], [70, 70, 76]);
  basalt(161); specks(161, [250, 214, 60], [255, 250, 190]);
  basalt(162); specks(162, [176, 60, 226], [245, 180, 255]);
  fill(163, [125, 125, 128], 22); specks(163, [176, 60, 226], [245, 180, 255]); // adamantine ore in plain stone
  fill(164, [110, 44, 168], 14); // a block of adamantine: violet metal plates with bright edges and a glint
  rect(164, 0, 0, 15, 0, [190, 110, 240]); rect(164, 0, 0, 0, 15, [190, 110, 240]); rect(164, 0, 15, 15, 15, [60, 20, 100]); rect(164, 15, 0, 15, 15, [60, 20, 100]);
  rect(164, 7, 1, 8, 14, [86, 30, 134]); rect(164, 1, 7, 14, 8, [86, 30, 134]);
  for (const [x, y] of [[3, 3], [11, 4], [4, 11], [12, 12]]) { px(164, x, y, 245, 190, 255); px(164, x + 1, y, 214, 140, 250); px(164, x, y + 1, 214, 140, 250); }
  clear(165); clear(169); // flames: ragged tongues, red at the foot, yellow at the tip (the cinder flame is redder and white-hot at the tip)
  for (const [t, cols] of [[165, [[200, 40, 10], [255, 140, 20], [255, 228, 90]]], [169, [[120, 16, 12], [255, 72, 22], [255, 238, 214]]]]) {
    for (let x = 1; x < 15; x++) {
      const h = Math.max(3, Math.round(6 + 6 * Math.abs(Math.sin(x * 0.85 + (t === 169 ? 1.7 : 0))) + rnd() * 3));
      for (let y = 0; y < h; y++) { const f = y / h, c = f < 0.45 ? cols[0] : f < 0.8 ? cols[1] : cols[2], j = (rnd() - 0.5) * 24; px(t, x, 15 - y, c[0] + j, c[1] + j, c[2]); }
    }
  }
  fill(166, [38, 16, 14], 14); // cracked magma: dark rock with glowing cracks
  for (let k = 0; k < 5; k++) { let x = (rnd() * 16) | 0, y = (rnd() * 16) | 0; for (let n = 0; n < 12; n++) { px(166, x & 15, y & 15, 255, 110 + rnd() * 40, 20); if (rnd() < 0.3) px(166, x & 15, y & 15, 255, 210, 80); x += ((rnd() * 3) | 0) - 1; y += ((rnd() * 3) | 0) - 1; } }
  fill(167, [34, 30, 28], 10); for (let x = 1; x < TILE; x += 3) for (let y = 0; y < TILE; y++) if (rnd() < 0.7) px(167, x, y, 18, 16, 15); // charred log: black bark with a few embers
  for (let n = 0; n < 4; n++) px(167, (rnd() * 16) | 0, (rnd() * 16) | 0, 210, 80, 20);
  fill(168, [30, 26, 24], 8); for (const r of [3, 5]) for (let t = 8 - r; t <= 7 + r; t++) { px(168, t, 8 - r, 52, 42, 36); px(168, t, 7 + r, 52, 42, 36); px(168, 8 - r, t, 52, 42, 36); px(168, 7 + r, t, 52, 42, 36); }
  rect(168, 6, 6, 9, 9, [64, 50, 40]);
})();
export const UV = [];
for (let t = 0; t < COLS * ROWS; t++) {
  const c = t % COLS, r = (t / COLS) | 0, e = 0.05;
  UV.push([(c * TILE + e) / AW, 1 - ((r + 1) * TILE - e) / AH, ((c + 1) * TILE - e) / AW, 1 - (r * TILE + e) / AH]);
}
const colorCache = [];
export function tileColor(t) { // average colour of a tile, used for break particles
  if (colorCache[t]) return colorCache[t];
  const d = atlas.getContext('2d').getImageData((t % COLS) * TILE, ((t / COLS) | 0) * TILE, TILE, TILE).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  return (colorCache[t] = n ? [r / n / 255, g / n / 255, b / n / 255] : [0.8, 0.9, 1]);
}

/* ---------- pixel-art item icons ---------- */
const grid = () => Array.from({ length: 16 }, () => Array(16).fill(null));
function fromRows(rows, pal) { const g = grid(); rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) g[y][x] = pal[ch]; })); return g; }
function outline(g, c = '#17110d') {
  const o = grid();
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) o[y][x] = g[y][x];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (!g[y][x] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => g[y + dy] && g[y + dy][x + dx])) o[y][x] = c;
  return o;
}
const T = {
  battleaxe: ['................', '...LLL....LLL...', '..LMMML..LMMML..', '.LMMMMMLLMMMMML.', '.LMMMMMDsMMMMMD.', '.LMMMMD.st.DMMD.', '..LMMD..st..DD..', '...DD...st......', '........st......', '........st......', '........st......', '........st......', '........st......', '.......DDD......'],
  spear: ['..............LL', '.............LMM', '............LMMD', '...........LMMD.', '..........DMD...', '.........st.....', '........st......', '.......st.......', '......st........', '.....st.........', '....st..........', '...st...........', '..st............', '.st.............'],
  pick: ['................', '....LLLLLL......', '..LLMMMMMMLL....', '.LMMDD..DDMML...', 'LMD........DML..', 'MD..........DM..', 'D.....st....D...', '.....st.........', '....st..........', '...st...........', '..st............', '.st.............', 'st..............', '................'],
  axe: ['................', '.....LLL........', '....LMMML.......', '...LMMMMMD......', '...LMMMMD.......', '....LMMD.st.....', '.....DD.st......', '.......st.......', '......st........', '.....st.........', '....st..........', '...st...........', '..st............', '.st.............'],
  shovel: ['................', '..........LLL...', '.........LMMML..', '.........LMMMD..', '.........LMMMD..', '..........DDD...', '.........st.....', '........st......', '.......st.......', '......st........', '.....st.........', '....st..........', '...st...........', '..st............', '.st.............'],
  sword: ['..............LL', '.............LML', '............LMMD', '...........LMMD.', '..........LMMD..', '.........LMMD...', '........LMMD....', '.......LMMD.....', '..D...LMMD......', '...D.LMMD.......', '....DMMD........', '.....DDD........', '....sD.D........', '...st...........', '..st............', '.st.............'],
  helmet: ['................', '....DDDDDDDD....', '...DMMMMMMMMD...', '..DMLLLLLLLLMD..', '..DMLMMMMMMLMD..', '..DML......LMD..', '..DML......LMD..', '..DMD......DMD..'],
  chest: ['................', '..DDD......DDD..', '.DMMMD....DMMMD.', '.DMLMMDDDDMMLMD.', '.DMLMMMMMMMMLMD.', '.DMLMMMMMMMMLMD.', '..DMMMMMMMMMMD..', '..DMLMMMMMMLMD..', '..DMLMMMMMMLMD..', '..DMMMMMMMMMMD..', '...DDDDDDDDDD...'],
  legs: ['................', '...DDDDDDDDDD...', '..DMMMMMMMMMMD..', '..DMLMMMMMMLMD..', '..DMLMMDDMMLMD..', '..DMLMD..DMLMD..', '..DMLMD..DMLMD..', '..DMMMD..DMMMD..', '..DDDDD..DDDDD..'],
  fish: ['................', '................', '................', '.........DDDD...', '.......DDMMMMD..', '.D....DMMLLMMMD.', '.DD..DMMMMMMMMD.', '.DMDDMMMMMMWMMD.', '..DMMMMMMMMMMD..', '.DMDDMMMMMMMD...', '.DD..DMMMMMD....', '.D....DDDDD.....'],
  door: ['................', '....DDDDDDDD....', '....DPPPPPPD....', '....DPLLLLPD....', '....DPLLLLPD....', '....DPLLLLPD....', '....DPPPPPPD....', '....DPPPPPPD....', '....DPLLLLPD....', '....DPLLLLPD....', '....DPLLLLPD....', '....DPLLLLPD....', '....DPPPPKPD....', '....DPPPPPPD....', '....DDDDDDDD....', '................'],
  bed: ['................', '................', '................', '................', '................', '.WWWWW..........', '.WWWWWRRRRRRRR..', 'DWWWWWRRRRRRRRD.', 'DRRRRRRRRRRRRRD.', 'DRRRRRRRRRRRRRD.', 'DPPPPPPPPPPPPPD.', 'DPPPPPPPPPPPPPD.', 'D.............D.', 'D.............D.'],
  shield: ['................', '...DDDDDDDDDD...', '..DBBBBBBBBBBD..', '.DBPPPPPPPPPPBD.', '.DBPPPPPPPPPPBD.', '.DBPPPPPPPPPPBD.', '.DBPPPPBBPPPPBD.', '.DBPPPPBBPPPPBD.', '.DBPPPPPPPPPPBD.', '..DBPPPPPPPPBD..', '..DBPPPPPPPPBD..', '...DBPPPPPPBD...', '....DBPPPPBD....', '.....DBPPBD.....', '......DBBD......', '.......DD.......'],
  bucket: ['................', '................', '................', '....DDDDDDDD....', '...DLLLLLLLLD...', '...DKKKKKKKKD...', '...DMMMMMMMMD...', '...DMLMMMMMMD...', '....DMLMMMMD....', '....DMLMMMMD....', '....DMMMMMMD....', '.....DMMMMD.....', '.....DDDDDD.....'],
  boots: ['................', '................', '..DDDD....DDDD..', '..DMMD....DMMD..', '..DMLD....DMLD..', '.DDMMD....DMMDD.', '.DMMMD....DMMMD.', '.DDDDD....DDDDD.'],
  bow: ['................', '.......ss.......', '......s..w......', '.....s....w.....', '....s.....w.....', '....s.....w.....', '...s......w.....', '...s......w.....', '...s......w.....', '....s.....w.....', '....s.....w.....', '.....s....w.....', '......s..w......', '.......ss.......'],
  arrow: ['................', '............GGG.', '...........GGGG.', '..........sGGG..', '.........ss.G...', '........ss......', '.......ss.......', '......ss........', '.....ss.........', '....ss..........', '...ss.f.........', '..ssf.f.........', '.ff.ff..........', '.ff.............'],
  stick: ['................', '..............ss', '.............st.', '............st..', '...........st...', '..........st....', '.........st.....', '........st......', '.......st.......', '......st........', '.....st.........', '....st..........', '...st...........', '..st............'],
  coal: ['................', '................', '....MMMM........', '...MKKKKM.......', '..MKKLKKKM......', '..MKKKKKKM......', '..MKKKLKKM......', '...MKKKKM.......', '....MMMM........'],
  ingot: ['................', '................', '.....LLLLLLL....', '....LMMMMMMMD...', '...LMMMMMMMMMD..', '..LLLLLLLLLLMD..', '..MMMMMMMMMMMD..', '..MMMMMMMMMMDD..', '...DDDDDDDDD....'],
  gem: ['................', '................', '.....LLLLL......', '....LWWLLLL.....', '...LLMMMMMLL....', '..LMMMMMMMMML...', '..DMMMMMMMMMD...', '...DMMMMMMMD....', '....DMMMMMD.....', '.....DMMMD......', '......DMD.......', '.......D........'],
  fas: ['................', '................', '.........KK.....', '........KLKK....', '..SSSS...KKK....', '.SssssS.........', '.Ss..SsD........', '.Ss..SsD..F.....', '.Ss..SsD.FFF....', '.SsssssD..F.....', '..SDDDD.........'],
  flint: ['................', '................', '.......KK.......', '......KLKK......', '.....KLKKKK.....', '....KKLKKKK.....', '....KKKKKK......', '.....KKKK.......'],
  steak: ['................', '................', '....DDDDDD......', '...DMMMMMMD.....', '..DMLLMMMMMD....', '..DMLMMMMMMMD...', '..DMMMMMMMMMD...', '...DMMMMMMMD....', '....DDDDDD......'],
  leg: ['................', '......MMMM......', '.....MLLMMM.....', '....MLLMMMMD....', '....MMMMMMMD....', '.....MMMMMD.....', '......MMMD......', '.......Dbb......', '........bbb.....', '.........bb.....'],
  apple: ['................', '.......gg.......', '......g.s.......', '....RRRsRR......', '...RLLRRRRR.....', '..RLRRRRRRRD....', '..RRRRRRRRRD....', '..RRRRRRRRRD....', '...RRRRRRRD.....', '....RRRRRD......', '.....DDDD.......'],
  rotten: ['................', '................', '....MMMM........', '...MGMMGM.......', '..MMMKMMMM......', '..MGMMMMKM......', '..MMMKMGMM......', '...MMMMMM.......', '....MMMM........'],
  bone: ['................', '.............bb.', '............bbbb', '...........bbb..', '..........bbb...', '.........bbb....', '........bbb.....', '.......bbb......', '......bbb.......', '.....bbb........', '..bb.bb.........', '.bbbb...........', '.bb.............'],
  string: ['................', '................', '.........ww.....', '........w..w....', '.......w.....w..', '......w......w..', '.....w......w...', '....w......w....', '...w......w.....', '..w......w......', '.w......w.......', '.ww....w........'],
  feather: ['................', '..............FF', '.............FFL', '............FFL.', '...........FFL..', '..........FFL...', '.........FFL....', '........FFL.....', '.......FFL......', '......FFL.......', '.....sL.........', '....s...........', '...s............'],
  leather: ['................', '................', '...DDDDDDDDD....', '..DMMMMMMMMMD...', '..DMLMMMMMMMD...', '..DMMMMMMMLMD...', '..DMMMMLMMMMD...', '..DMMMMMMMMMD...', '...DDDDDDDDD....'],
  powder: ['................', '................', '................', '.....MM.........', '....MLMM..M.....', '...MMMMMMMLM....', '..MLMMMMMMMMM...', '.MMMMLMMMMMLMM..', '.MMMMMMMMMMMMM..'],
  slime: ['................', '................', '.....MMMM.......', '....MLLMMM......', '...MLMMMMMM.....', '...MMMMMMMM.....', '...MMMMMMMM.....', '....MMMMMM......', '.....MMMM.......'],
};
T.bboat = ['................', '................', '.ss..........ss.', '.sYY........YYs.', '..YYY......YYY..', '..YLYYYYYYYYLY..', '...YYLLLLLLYY...', '....YYYYYYYY....', '.....DDDDDD.....'];
T.boat = ['................', '................', '................', '...D........D...', '..DMD......DMD..', '..DMMDDDDDDMMD..', '...DMMMMMMMMD...', '....DLLLLLLD....', '.....DDDDDD.....'];
T.kelp = ['................', '.....g..........', '....gG..........', '....gG....g.....', '.....gG...Gg....', '.....gG..gG.....', '....gG...gG.....', '....gG....gG....', '.....gG...gG....', '.....gG..gG.....', '....gG...gG.....', '....gG...gG.....'];
T.dye = ['................', '................', '.....DDDD.......', '....DLLMMD......', '...DLMMMMMD.....', '...DMMMMMMD.....', '...DMMMMMMD.....', '....DMMMMD......', '.....DDDD.......'];
T.hoe = ['................', '.....LLLLLL.....', '....LMMMMMMD....', '....DDDDDMMD....', '..........DMD...', '.........st.....', '........st......', '.......st.......', '......st........', '.....st.........', '....st..........', '...st...........', '..st............', '.st.............'];
T.wheat = ['................', '...y....y.......', '..yYy..yYy..y...', '..yYy..yYy.yYy..', '..yYy..yYy.yYy..', '...Y....Y..yYy..', '...g....g...g...', '...g....g...g...', '....g..g...g....', '.....g.g..g.....', '......ggg.g.....', '.....bbbbb......', '.....bbbbb......'];
T.seeds = ['................', '................', '................', '.....gg.........', '....gGGg........', '.....gg...gg....', '.........gGGg...', '..gg......gg....', '.gGGg...........', '..gg............'];
T.bread = ['................', '................', '................', '....DDDDDDDD....', '...DLLLLLLLLD...', '..DLMMMMMMMMLD..', '..DMMMMMMMMMMD..', '..DMMMMMMMMMMD..', '...DMMMMMMMMD...', '....DDDDDDDD....'];
T.rod = ['................', '..............ss', '.............stw', '............st.w', '...........st..w', '..........st...w', '.........st....w', '........st.....w', '.......st......R', '......st.......W', '.....st.........', '....st..........', '...st...........', '..st............'];
T.berry = ['................', '......gg........', '.....gGgg.......', '....BBB.BB......', '...BLBBBBLB.....', '...BBBBBBBB.....', '....BBBBBB......', '.....BLBB.......', '.....BBBB.......'];
T.straw = ['................', '.....g.gg.g.....', '......gggg......', '....RRRRRRRR....', '...RLRRsRRRRR...', '...RRRRRRRsRR...', '...RsRRRRRRRR...', '....RRRsRRRR....', '.....RRRRRR.....', '......RsRR......', '.......RR.......'];
T.banana = ['................', '.............ss.', '............sYY.', '...........YYYL.', '..........YYYY..', '.........YYYYY..', '........YYYYY...', '.......YYYYYL...', '..YY..YYYYY.....', '.YYYYYYYYY......', '.YLYYYYYY.......', '..YYYYY.........'];
T.sap = ['................', '.......A........', '......AA........', '.....AAAA.......', '....AALAAA......', '....ALAAAA......', '....AAAAAA......', '.....AAAA.......'];
T.cocoa = ['................', '................', '....CC....CC....', '...CLCC..CLCC...', '...CCCC..CCCC...', '....CC.CC.CC....', '.......CLCC.....', '.......CCCC.....', '........CC......'];
T.choc = ['................', '................', '...KKKKKKKKKK...', '...KLKKLKKLKK...', '...KKKKKKKKKK...', '...KLKKLKKLKK...', '...KKKKKKKKKK...', '...KLKKLKKLKK...', '...KKKKKKKKKK...'];
T.cookie = ['................', '................', '.....MMMMMM.....', '....MMMLMMMM....', '...MMcMMMMMcM...', '...MMMMMcMMMM...', '...LMMMMMMMMM...', '...MMcMMMcMMM...', '....MMMMMMMM....', '.....MMMMMM.....'];
T.musket = ['..............gG', '.............BBB', '............gGD.', '...........gGD..', '..........BBB...', '.........gGD....', '........gGD.....', '.......gGD......', '......gGD.......', '....Sssyy.......', '...Sssyy........', '..SssD..........', '.Sss..D.........', 'sss.............', 'Ss..............', 'ss..............'];
T.ball = ['................', '................', '................', '................', '......DDD.......', '.....DMMLD......', '....DMMMLMD.....', '....DMMMMMD.....', '.....DMMMD......', '......DDD.......'];
T.flintlock = ['................', '............gG..', '...........gGD..', '..........BBB...', '.........gGD....', '........gGD.....', '.......gGD......', '......yGD.......', '.....SssyD......', '....Sss.D.......', '...Sss..........', '..Ss............', '..s.............'];
T.shotgun = ['..............gG', '.............gGD', '............gGD.', '...........gGD..', '..........gGD...', '.........BBB....', '........ssSD....', '.......gGD.s....', '......gGD...S...', '.....yGD........', '....SssD........', '...Sss..........', '..Sss...........', '.Ss.............'];
T.shell = ['................', '................', '................', '.....DRRRRD.....', '....DRLRRRRD....', '....DRLRRRRD....', '....DRRRRRRD....', '....DRRRRRRD....', '....DyyyyyyD....', '....DyLyyyyD....', '.....DDDDDD.....'];
T.paper = ['................', '................', '...DDDDDDDDD....', '..DWWWWWWWWWD...', '..DWLLLLLLLWD...', '..DWWWWWWWWWD...', '..DWLLLLLWWWD...', '..DWWWWWWWWWD...', '...DDDDDDDDD....'];
T.carrot = ['................', '..........g.gg..', '.........gGgGg..', '..........gGg...', '.........OOo....', '........OOLOD...', '.......OOLOOD...', '......OOLOOD....', '.....OOOOOD.....', '....OOLOOD......', '...OOOOOD.......', '..oOOOOD........', '...oOOD.........', '....oD..........'];
T.potato = ['................', '................', '.....DDDDDD.....', '...DDPPPPPPDD...', '..DPPLPPPPPPPD..', '.DPPPPPPdPPPPD..', '.DPPPPPPPPPLPD..', '.DPPdPPPPPPPPD..', '..DPPPPPPdPPD...', '...DDPPPPPPD....', '.....DDDDDD.....'];
const wood = { M: '#b8945f', L: '#d8bb86', D: '#7a5a30' }, stoneP = { M: '#8c8c90', L: '#b6b6ba', D: '#58585c' }, ironP = { M: '#cfd3d6', L: '#f6f8f9', D: '#8d9296' };
const goldP = { M: '#f2c93c', L: '#fff08a', D: '#b8891a' }, diaP = { M: '#4fe0d6', L: '#aefff7', D: '#1f9c94' }, leatherP = { M: '#a06a42', L: '#c48a5a', D: '#6b4527' };
const adaP = { M: '#a63ad8', L: '#f0b0ff', D: '#4c1470' };
const MATP = [wood, stoneP, ironP, goldP, diaP, adaP], ARMP = [leatherP, ironP, goldP, diaP, adaP];
const STICK = { s: '#8a6a3a', t: '#5a4020' };
const meat = (L, M, D) => ({ tpl: 'steak', pal: { L, M, D } });
const SPEC = {
  [I.STICK]: { tpl: 'stick', pal: STICK }, [I.COAL]: { tpl: 'coal', pal: { K: '#25252a', L: '#5a5a62', M: '#3a3a40' } },
  [I.IRON_INGOT]: { tpl: 'ingot', pal: ironP }, [I.GOLD_INGOT]: { tpl: 'ingot', pal: goldP }, [I.DIAMOND]: { tpl: 'gem', pal: { ...diaP, W: '#ffffff' } },
  [I.FLINT]: { tpl: 'flint', pal: { K: '#4a4a50', L: '#8a8a92' } }, [I.APPLE]: { tpl: 'apple', pal: { R: '#d8262c', L: '#ff8a8a', D: '#8e1218', g: '#4cb43a', s: '#6b4a24' } },
  [I.ROTTEN]: { tpl: 'rotten', pal: { M: '#8a7a3a', G: '#5f8a3a', K: '#4a3c20' } }, [I.BONE]: { tpl: 'bone', pal: { b: '#ece8dc' } },
  [I.STRING]: { tpl: 'string', pal: { w: '#eeeeee' } }, [I.ARROW]: { tpl: 'arrow', pal: { G: '#9a9ea4', s: '#8a6a3a', f: '#f4f4f4' } },
  [I.FEATHER]: { tpl: 'feather', pal: { F: '#f2f2f2', L: '#cfd2d6', s: '#b8b8b8' } }, [I.LEATHER]: { tpl: 'leather', pal: leatherP },
  [I.GUNPOWDER]: { tpl: 'powder', pal: { M: '#6f6f74', L: '#a2a2a8' } }, [I.SLIME]: { tpl: 'slime', pal: { M: '#6fd24a', L: '#d4ffbc' } },
  [I.RAW_PORK]: meat('#f6b9bd', '#e58e98', '#a9525d'), [I.COOKED_PORK]: meat('#c98a52', '#9b5a2e', '#5e3318'),
  [I.RAW_BEEF]: meat('#e06b6b', '#b83a3a', '#7a2020'), [I.STEAK]: meat('#a8683c', '#7a4021', '#47230f'),
  [I.RAW_MUTTON]: meat('#e8868c', '#c8545e', '#8a2c36'), [I.COOKED_MUTTON]: meat('#b87a4a', '#8a4b26', '#552b14'),
  [I.RAW_RABBIT]: meat('#f0a898', '#d9806c', '#a2503e'), [I.COOKED_RABBIT]: meat('#c8905c', '#995f31', '#5c3519'),
  [I.RAW_CHICKEN]: { tpl: 'leg', pal: { L: '#fbd2c2', M: '#eaa890', D: '#b86f58', b: '#ece8dc' } }, [I.COOKED_CHICKEN]: { tpl: 'leg', pal: { L: '#e0a458', M: '#b8742a', D: '#74441a', b: '#ece8dc' } },
  [I.BOW]: { tpl: 'bow', pal: { s: '#8a6a3a', w: '#eeeeee' } },
  [I.RAW_SALMON]: { tpl: 'fish', pal: { D: '#3a2a24', M: '#c9786a', L: '#e39a88', W: '#ffffff' } }, [I.COOKED_SALMON]: { tpl: 'fish', pal: { D: '#3a2216', M: '#b8672f', L: '#d99455', W: '#f4e6c8' } },
  [I.DOOR]: { tpl: 'door', pal: { D: '#2a1c12', P: '#a07a45', L: '#8a6638', K: '#e8d27a' } }, [I.BED]: { tpl: 'bed', pal: { D: '#2a1c12', W: '#f2f2f2', R: '#b3322a', P: '#a07a45' } }, [I.SHIELD]: { tpl: 'shield', pal: { D: '#2a1c12', B: '#b9bec5', P: '#a07a45' } },
  [I.BUCKET]: { tpl: 'bucket', pal: { ...ironP, K: '#2c2c32' } }, [I.WATER_BUCKET]: { tpl: 'bucket', pal: { ...ironP, K: '#3f76e4' } },
};
{ // generation 7 items
  const hex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0')).join('')}`, shade = (c, f) => c.map((v) => v * f);
  const pal = (c) => ({ M: hex(c), L: hex(shade(c, 1.28).map((v, i) => v + 20 + i * 0)), D: hex(shade(c, 0.6)) });
  const woods = [{ M: '#b8945f', L: '#d8bb86', D: '#7a5a30' }, { M: '#7a5a34', L: '#977048', D: '#4a3420' }, { M: '#c8b77a', L: '#e2d4a0', D: '#8c7c48' }, { M: '#94714a', L: '#b08c60', D: '#5e4529' }, { M: '#a06c46', L: '#c08a62', D: '#69432a' }];
  for (let k = 0; k < 5; k++) SPEC[boatId(k)] = { tpl: 'boat', pal: woods[k] };
  SPEC[boatId(5)] = { tpl: 'bboat', pal: { Y: '#f2d23a', L: '#fff08a', D: '#c0a020', s: '#6a5a2a' } };
  SPEC[I.TROPICAL_FISH] = { tpl: 'fish', pal: { D: '#2a1a30', M: '#f28c1e', L: '#ffe08a', W: '#ffffff' } };
  SPEC[I.SEAWEED] = { tpl: 'kelp', pal: { g: '#2e7d3b', G: '#4fb85c' } };
  COLOR_RGB.forEach((col, c) => {
    SPEC[dyeId(c)] = { tpl: 'dye', pal: pal(col) };
    SPEC[leatherDyedId(c)] = { tpl: 'leather', pal: pal(col) };
    if (c > 0) SPEC[bedItemId(c)] = { tpl: 'bed', pal: { D: '#2a1c12', W: '#f2f2f2', R: hex(col), P: '#a07a45' } };
    ARMOR_TYPES.forEach((_, ti) => { SPEC[dyedArmorId(ti, c)] = { tpl: ['helmet', 'chest', 'legs', 'boots'][ti], pal: pal(col) }; });
  });
}
SPEC[I.WHEAT_SEEDS] = { tpl: 'seeds', pal: { g: '#3f7a2a', G: '#7fc24a' } }; SPEC[I.WHEAT] = { tpl: 'wheat', pal: { y: '#f0d86a', Y: '#d8b340', g: '#8aa83a', b: '#b8892a' } };
SPEC[I.BREAD] = { tpl: 'bread', pal: { D: '#4a2a12', L: '#e0aa5a', M: '#b87a30' } };
SPEC[I.GOLDEN_APPLE] = { tpl: 'apple', pal: { R: '#f2c93c', L: '#fff6a8', D: '#b8891a', g: '#4cb43a', s: '#6b4a24' } };
{ // generation 10 items
  const lf = { g: '#3f8a2c', G: '#6ab84e' };
  SPEC[I.BLACKBERRY] = { tpl: 'berry', pal: { B: '#2c1f45', L: '#6a58a0', ...lf } }; SPEC[I.HUCKLEBERRY] = { tpl: 'berry', pal: { B: '#3f4fb0', L: '#8fa0ee', ...lf } };
  SPEC[I.STRAWBERRY] = { tpl: 'straw', pal: { R: '#d8262c', L: '#ff8a80', s: '#f6e27a', g: '#3f8a2c' } };
  SPEC[I.BANANA] = { tpl: 'banana', pal: { Y: '#f2d23a', L: '#fff08a', s: '#6a5a2a' } };
  SPEC[I.PINE_SAP] = { tpl: 'sap', pal: { A: '#d89a2a', L: '#ffd86a' } };
  SPEC[I.SUGAR] = { tpl: 'powder', pal: { M: '#f2f2f2', L: '#ffffff' } };
  SPEC[I.COCOA] = { tpl: 'cocoa', pal: { C: '#7a4a24', L: '#a26a3a' } };
  SPEC[I.CHOCOLATE] = { tpl: 'choc', pal: { K: '#5a3418', L: '#7a4a26' } };
  SPEC[I.COOKIE] = { tpl: 'cookie', pal: { M: '#d8a65a', L: '#ecc47e', c: '#4a2a14' } };
  SPEC[I.LAVA_BUCKET] = { tpl: 'bucket', pal: { ...ironP, K: '#f0640c' } };
}
SPEC[I.MUSKET] = { tpl: 'musket', pal: { G: '#7c8086', g: '#c9ced3', D: '#3d4046', B: '#4e5258', s: '#8a5a2c', S: '#5f3d1c', y: '#d8b340' } }; SPEC[I.MUSKET_BALL] = { tpl: 'ball', pal: { M: '#4a4d54', L: '#8d929b', D: '#202226' } };
SPEC[I.CANNONBALL] = { tpl: 'ball', pal: { M: '#2e3035', L: '#6a6e76', D: '#111214' } };
SPEC[I.EXPLOSIVE_CANNONBALL] = { tpl: 'ball', pal: { M: '#8a2a18', L: '#f0922a', D: '#2a0c06' } };
SPEC[I.ADAMANTINE] = { tpl: 'gem', pal: { M: '#a63ad8', L: '#f0b0ff', D: '#4c1470', W: '#ffffff' } }; SPEC[I.SOOT] = { tpl: 'powder', pal: { M: '#2a2a30', L: '#55555e' } };
SPEC[I.FLINT_AND_STEEL] = { tpl: 'fas', pal: { K: '#4a4a50', L: '#9a9aa2', S: '#cfd3d6', s: '#8d9296', D: '#3a3d40', F: '#ff9a2a' } };
SPEC[I.RUBY] = { tpl: 'gem', pal: { M: '#d8202e', L: '#ff8c94', D: '#7a0c18', W: '#ffffff' } }; SPEC[I.SAPPHIRE] = { tpl: 'gem', pal: { M: '#2f5fe0', L: '#a8c4ff', D: '#14288a', W: '#ffffff' } };
SPEC[I.CARROT] = { tpl: 'carrot', pal: { O: '#f08a1c', L: '#ffb860', D: '#a85008', o: '#d8700a', g: '#3f8c32', G: '#5cb848' } };
SPEC[I.POTATO] = { tpl: 'potato', pal: { P: '#c8a064', L: '#e8c88a', D: '#6e4a24', d: '#8a6234' } }; SPEC[I.BAKED_POTATO] = { tpl: 'potato', pal: { P: '#d89a40', L: '#f4c870', D: '#6a3a10', d: '#a86a20' } };
SPEC[I.FLINTLOCK] = { tpl: 'flintlock', pal: { G: '#7c8086', g: '#c9ced3', D: '#3d4046', B: '#d8b340', s: '#8a5a2c', S: '#5f3d1c', y: '#d8b340' } };
SPEC[I.SHOTGUN] = { tpl: 'shotgun', pal: { G: '#6a6e74', g: '#b4b9bf', D: '#33363b', B: '#4e5258', s: '#9a6a34', S: '#5f3d1c', y: '#d8b340' } };
SPEC[I.SHOTGUN_SHELL] = { tpl: 'shell', pal: { R: '#c8302a', L: '#ee7a6e', D: '#5a1410', y: '#d8b340' } };
SPEC[I.PAPER] = { tpl: 'paper', pal: { W: '#f4f2ea', L: '#ffffff', D: '#a8a494' } };
SPEC[I.RAW_DUCK] = { tpl: 'leg', pal: { L: '#e8b8c8', M: '#c98aa0', D: '#8a4a62', b: '#ece8dc' } }; SPEC[I.COOKED_DUCK] = { tpl: 'leg', pal: { L: '#d99a4a', M: '#a8641e', D: '#64380e', b: '#ece8dc' } };
SPEC[I.RAW_SEAGLE] = { tpl: 'leg', pal: { L: '#d8909a', M: '#b05a6a', D: '#6e2e3c', b: '#ece8dc' } }; SPEC[I.COOKED_SEAGLE] = { tpl: 'leg', pal: { L: '#c07c40', M: '#8e4e1c', D: '#52280c', b: '#ece8dc' } };
SPEC[I.FISHING_ROD] = { tpl: 'rod', pal: { ...STICK, w: '#eeeeee', R: '#d8262c', W: '#ffffff' } };
MATS.forEach((m, mi) => { SPEC[battleAxeId(mi)] = { tpl: 'battleaxe', pal: { ...MATP[mi], ...STICK } }; SPEC[spearId(mi)] = { tpl: 'spear', pal: { ...MATP[mi], ...STICK } }; });
MATS.forEach((m, mi) => { SPEC[hoeId(mi)] = { tpl: 'hoe', pal: { ...MATP[mi], ...STICK } }; });
TOOL_KINDS.forEach((k, ki) => MATS.forEach((m, mi) => { SPEC[toolId(k, mi)] = { tpl: k === 'pickaxe' ? 'pick' : k, pal: { ...MATP[mi], ...STICK } }; }));
ARMOR_TYPES.forEach((_, ti) => ARMOR_MATS.forEach((m, mi) => { SPEC[armorId(ti, mi)] = { tpl: ['helmet', 'chest', 'legs', 'boots'][ti], pal: ARMP[mi] }; }));
export const itemGrid = (id) => { const s = SPEC[id]; return s ? outline(fromRows(T[s.tpl], s.pal)) : null; };

function blockIcon(id) { // little isometric cube made from the block's own textures
  const c = mk(32, 32), g = c.getContext('2d'), def = BLOCKS[id];
  g.imageSmoothingEnabled = false;
  const tile = (t, m, shade) => {
    g.save(); g.setTransform(...m);
    g.drawImage(atlas, (t % COLS) * TILE, ((t / COLS) | 0) * TILE, TILE, TILE, 0, 0, TILE, TILE);
    if (shade) { g.fillStyle = `rgba(0,0,0,${shade})`; g.fillRect(0, 0, TILE, TILE); }
    g.restore();
  };
  tile(def.t[2], [1, 0.5, 0, 1, 0, 8], 0.22); // left face
  tile(def.t[2], [1, -0.5, 0, 1, 16, 16], 0.42); // right face
  tile(def.t[0], [1, 0.5, -1, 0.5, 16, 0], 0); // top face
  return c;
}
const iconCache = new Map(), urlCache = new Map();
export function iconCanvas(id) { // 32 x 32
  if (iconCache.has(id)) return iconCache.get(id);
  const it = ITEMS.get(id), c = mk(32, 32), g = c.getContext('2d');
  if (it && (it.block === 31 || (it.block && isPlant(it.block)))) { const t = it.block === 31 ? 27 : BLOCKS[it.block].t[0]; g.imageSmoothingEnabled = false; g.drawImage(atlas, (t % COLS) * TILE, ((t / COLS) | 0) * TILE, TILE, TILE, 0, 0, 32, 32); } // a torch is drawn flat, like the real game's inventory
  else if (it && it.block) g.drawImage(blockIcon(it.block), 0, 0);
  else if (PACK.item[id]) { g.imageSmoothingEnabled = false; g.drawImage(PACK.item[id], 0, 0, PACK.item[id].width, PACK.item[id].width, 0, 0, 32, 32); }
  else {
    const gr = itemGrid(id);
    if (gr) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (gr[y][x]) { g.fillStyle = gr[y][x]; g.fillRect(x * 2, y * 2, 2, 2); }
  }
  iconCache.set(id, c);
  return c;
}
export const iconURL = (id) => { if (!urlCache.has(id)) urlCache.set(id, iconCanvas(id).toDataURL()); return urlCache.get(id); };

/* ---------- HUD icons (hearts, hunger, armor, air) ---------- */
const HUDT = {
  heart: ['.XX...XX.', 'XHXX.XXXX', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...XXX...', '....X....'],
  food: ['......XXX', '.....XHXX', '....XXXXX', '...XXXXX.', '..XXXXX..', '.bXXXX...', 'bbbXX....', '.bb......'],
  armor: ['.XX...XX.', 'XHXX.XXXX', 'XXXXXXXXX', 'XXXXXXXXX', '.XXXXXXX.', '.XXXXXXX.', '.XXXXXXX.', '..XXXXX..', '...XXX...'],
  bubble: ['..XXXXX..', '.XHHXXXX.', 'XHXXXXXXX', 'XHXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..'],
};
const HUDP = {
  heart: { X: '#e3222c', H: '#ff9a9f', e: '#3a2326' }, food: { X: '#b8742a', H: '#e8a85c', b: '#efe9d8', e: '#3a3226' },
  armor: { X: '#cfd3d7', H: '#ffffff', e: '#3a3a42' }, bubble: { X: '#43a8ff', H: '#d6f0ff', e: '#233a52' },
};
export const hudIcons = {};
(() => {
  for (const k of Object.keys(HUDT)) for (const state of ['full', 'half', 'empty']) {
    const rows = HUDT[k], c = mk(11, 11), g = c.getContext('2d'), pal = HUDP[k];
    const cells = rows.map((r) => [...r].map((ch, x) => {
      if (ch === '.') return null;
      if (state === 'full') return pal[ch] || pal.X;
      if (state === 'half') return x < 5 ? pal[ch] || pal.X : pal.e;
      return ch === 'b' ? pal.b : pal.e;
    }));
    const at = (x, y) => (cells[y] ? cells[y][x] : null);
    for (let y = -1; y <= rows.length; y++) for (let x = -1; x <= 9; x++) {
      const col = at(x, y);
      if (col) { g.fillStyle = col; g.fillRect(x + 1, y + 1, 1, 1); }
      else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy))) { g.fillStyle = '#120d0a'; g.fillRect(x + 1, y + 1, 1, 1); }
    }
    hudIcons[`${k}-${state}`] = c.toDataURL();
  }
  const sheet = PACK.gui.icons; // the real health, hunger, armor and air sprites (9 x 9 pixels each) from the icons sheet
  if (sheet) {
    const u = sheet.width / 256, sprite = (...cells) => { const c = mk(9, 9), g = c.getContext('2d'); g.imageSmoothingEnabled = false; for (const [x, y] of cells) g.drawImage(sheet, x * u, y * u, 9 * u, 9 * u, 0, 0, 9, 9); return c.toDataURL(); };
    Object.assign(hudIcons, {
      'heart-empty': sprite([16, 0]), 'heart-half': sprite([16, 0], [61, 0]), 'heart-full': sprite([16, 0], [52, 0]),
      'food-empty': sprite([16, 27]), 'food-half': sprite([16, 27], [61, 27]), 'food-full': sprite([16, 27], [52, 27]),
      'armor-empty': sprite([16, 9]), 'armor-half': sprite([25, 9]), 'armor-full': sprite([34, 9]),
      'bubble-full': sprite([16, 18]), 'bubble-empty': mk(9, 9).toDataURL(), 'bubble-half': mk(9, 9).toDataURL(),
    });
  }
})();

/* ---------- mining cracks ---------- */
export const crackCanvas = mk(TILE * 10, TILE);
(() => {
  const g = crackCanvas.getContext('2d'); let s = 99;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pts = [];
  for (let a = 0; a < 7; a++) {
    let x = 7.5 + (rnd() - 0.5) * 2, y = 7.5 + (rnd() - 0.5) * 2, ang = (a / 7) * 6.283 + rnd();
    for (let step = 0; step < 11; step++) { ang += (rnd() - 0.5) * 0.9; x += Math.cos(ang); y += Math.sin(ang); if (x < 0 || y < 0 || x >= 16 || y >= 16) break; pts.push([x | 0, y | 0, step + a * 0.15]); }
  }
  for (let st = 0; st < 10; st++) { g.fillStyle = 'rgba(10,8,6,0.78)'; for (const [x, y, b] of pts) if (b <= (st + 1) * 1.15) g.fillRect(st * TILE + x, y, 1, 1); }
  if (Array.from({ length: 10 }, (_, i) => PACK.block[`destroy_stage_${i}`]).every(Boolean)) { // the real crack frames
    g.clearRect(0, 0, TILE * 10, TILE); g.imageSmoothingEnabled = false;
    for (let st = 0; st < 10; st++) { const im = PACK.block[`destroy_stage_${st}`]; g.drawImage(im, 0, 0, im.width, im.width, st * TILE, 0, TILE, TILE); }
  }
})();
