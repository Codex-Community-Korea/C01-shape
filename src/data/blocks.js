// Block definitions and their procedural 16x16 pixel-art textures.
import { hash2 } from '../core/noise.js';

export const B = {
  AIR: 0, REGOLITH: 1, SAND: 2, BASALT: 3, BEDROCK: 4, ICE: 5, IRON_ORE: 6, TI_ORE: 7, SILICA: 8,
  CRYSTAL: 9, METEORITE: 10, SCRAP: 11, BRICK: 12, GLASS: 13, PANEL: 14, LAMP: 15, FOUNDATION: 16,
  GRASS: 17, LOG: 18, LEAVES: 19, LEAVES2: 20, TALLGRASS: 21, ROSE: 22, FLOWER: 23, MUSHROOM: 24,
  HIVE: 25, BARRIER: 26, CRYSTAL_LAMP: 27, DARKSAND: 28,
};

// render: cube | glass | cross | none
// hard: seconds to mine with the basic drill. drop: item key. light: block light emitted (0..15)
const D = [];
const def = (id, o) => { D[id] = Object.assign({ id, solid: true, render: 'cube', hard: 0.5, drop: null, light: 0, tex: null }, o); };
def(B.AIR, { name: '공기', solid: false, render: 'none', hard: 0 });
def(B.REGOLITH, { name: '레골리스', hard: 0.32, drop: 'regolith', tex: ['regolith_top', 'regolith_side', 'regolith_bot'] });
def(B.SAND, { name: '붉은 모래', hard: 0.28, drop: 'sand', tex: ['sand', 'sand', 'sand'] });
def(B.DARKSAND, { name: '검은 모래', hard: 0.3, drop: 'sand', tex: ['darksand', 'darksand', 'darksand'] });
def(B.BASALT, { name: '현무암', hard: 0.75, drop: 'basalt', tex: ['basalt', 'basalt', 'basalt'] });
def(B.BEDROCK, { name: '기반암', hard: Infinity, tex: ['bedrock', 'bedrock', 'bedrock'] });
def(B.ICE, { name: '지하 얼음', hard: 0.55, drop: 'ice', tex: ['ice', 'ice', 'ice'] });
def(B.IRON_ORE, { name: '철광석', hard: 0.95, drop: 'iron_ore', tex: ['iron_ore', 'iron_ore', 'iron_ore'] });
def(B.TI_ORE, { name: '티타늄 광석', hard: 1.3, tier: 3, drop: 'ti_ore', tex: ['ti_ore', 'ti_ore', 'ti_ore'] });
def(B.SILICA, { name: '규사 결정', hard: 0.5, drop: 'silica', tex: ['silica', 'silica', 'silica'] });
def(B.CRYSTAL, { name: '오로라이트 결정', hard: 1.1, tier: 2, drop: 'crystal', light: 11, tex: ['crystal', 'crystal', 'crystal'] });
def(B.METEORITE, { name: '운석 (이리듐)', hard: 1.0, tier: 2, drop: 'iridium', light: 8, tex: ['meteorite', 'meteorite', 'meteorite'] });
def(B.SCRAP, { name: '우주선 잔해', hard: 0.6, drop: 'scrap', tex: ['scrap', 'scrap', 'scrap'] });
def(B.BRICK, { name: '레골리스 벽돌', hard: 0.6, drop: 'brick', tex: ['brick', 'brick', 'brick'] });
def(B.GLASS, { name: '유리', hard: 0.3, drop: 'glass', render: 'glass', tex: ['glass', 'glass', 'glass'] });
def(B.PANEL, { name: '금속 패널', hard: 0.7, drop: 'panel', tex: ['panel', 'panel', 'panel'] });
def(B.LAMP, { name: '조명 블록', hard: 0.3, drop: 'lamp', light: 15, tex: ['lamp', 'lamp', 'lamp'] });
def(B.CRYSTAL_LAMP, { name: '결정 조명', hard: 0.3, drop: 'clamp', light: 14, tex: ['crystal_lamp', 'crystal_lamp', 'crystal_lamp'] });
def(B.FOUNDATION, { name: '기초 콘크리트', hard: 0.9, drop: 'basalt', tex: ['foundation', 'foundation', 'foundation'] });
def(B.GRASS, { name: '이끼 토양', hard: 0.35, drop: 'regolith', tex: ['grass_top', 'grass_side', 'regolith_bot'] });
def(B.LOG, { name: '별나무 줄기', hard: 0.6, drop: 'log', tex: ['log_top', 'log_side', 'log_top'] });
def(B.LEAVES, { name: '별꽃 잎', solid: false, hard: 0.15, drop: null, render: 'glass', tex: ['leaves_pink', 'leaves_pink', 'leaves_pink'] });
def(B.LEAVES2, { name: '청록 잎', solid: false, hard: 0.15, drop: null, render: 'glass', tex: ['leaves_teal', 'leaves_teal', 'leaves_teal'] });
def(B.TALLGRASS, { name: '풀', hard: 0.05, solid: false, render: 'cross', tex: ['tallgrass'] });
def(B.ROSE, { name: '붉은 장미', hard: 0.05, solid: false, render: 'cross', light: 5, tex: ['rose'] });
def(B.FLOWER, { name: '푸른 별꽃', hard: 0.05, solid: false, render: 'cross', light: 3, tex: ['flower_blue'] });
def(B.MUSHROOM, { name: '발광 버섯', hard: 0.05, solid: false, render: 'cross', light: 9, tex: ['mushroom'] });
def(B.HIVE, { name: '외계 군락 지각', hard: 1.0, drop: 'basalt', light: 4, tex: ['hive', 'hive', 'hive'] });
def(B.BARRIER, { name: '구조물', hard: Infinity, render: 'none' });
export const BLOCKS = D;

export const isSolid = (id) => D[id].solid;
// opaque: hides neighbour faces
export const isOpaque = (id) => D[id].render === 'cube';

// texture painters
// Each painter fills a 16x16 tile. p(x,y,r,g,b,a=255) sets color, e(x,y,r,g,b) sets emissive.
const N = 16;
function vnoise(x, y, cell, seed) {
  // smooth, tile-periodic value noise within a 16px tile
  const c = N / cell;
  const gx = x / cell, gy = y / cell;
  const x0 = Math.floor(gx), y0 = Math.floor(gy);
  const fx = gx - x0, fy = gy - y0;
  const h = (i, j) => hash2(((i % c) + c) % c, ((j % c) + c) % c, seed);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = h(x0, y0) + (h(x0 + 1, y0) - h(x0, y0)) * sx;
  const b = h(x0, y0 + 1) + (h(x0 + 1, y0 + 1) - h(x0, y0 + 1)) * sx;
  return a + (b - a) * sy;
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const jit = (c, amt, r) => { const k = 1 + (r - 0.5) * amt; return [c[0] * k, c[1] * k, c[2] * k]; };

function ground(p, base, dark, light, seed, vary = 0.18) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = vnoise(x, y, 4, seed);
    let c = n < 0.4 ? mix(dark, base, n / 0.4) : mix(base, light, (n - 0.4) / 0.6 * 0.7);
    c = jit(c, vary, hash2(x, y, seed + 7));
    p(x, y, ...c);
  }
}
function specks(p, color, density, seed, size = 1) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (hash2(x, y, seed) < density) {
      for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) p((x + dx) % N, (y + dy) % N, ...jit(color, 0.2, hash2(x + dx, y + dy, seed + 3)));
    }
  }
}
function clusters(p, e, cols, count, seed, glow = null) {
  for (let i = 0; i < count; i++) {
    const cx = Math.floor(hash2(i, 1, seed) * 14) + 1, cy = Math.floor(hash2(i, 2, seed) * 14) + 1;
    const shape = [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]];
    const n = 3 + Math.floor(hash2(i, 3, seed) * 4);
    for (let k = 0; k < n; k++) {
      const [dx, dy] = shape[k];
      const x = (cx + dx + N) % N, y = (cy + dy + N) % N;
      const c = cols[(k + i) % cols.length];
      p(x, y, ...jit(c, 0.15, hash2(x, y, seed + 9)));
      if (glow && hash2(x, y, seed + 11) < 0.7) e(x, y, ...glow);
    }
  }
}

const REG = [176, 84, 50], REG_D = [132, 58, 38], REG_L = [212, 118, 70];
const BAS = [84, 66, 62], BAS_D = [52, 42, 42], BAS_L = [116, 96, 90];

export const PAINTERS = {
  regolith_top(p) { ground(p, REG, REG_D, REG_L, 11); specks(p, [110, 52, 36], 0.05, 12); specks(p, [230, 150, 100], 0.03, 13); },
  regolith_bot(p) { ground(p, [140, 64, 42], [100, 46, 34], [168, 84, 56], 14); specks(p, BAS_D, 0.06, 15); },
  regolith_side(p) {
    ground(p, [140, 64, 42], [100, 46, 34], [168, 84, 56], 16); specks(p, BAS_D, 0.05, 17);
    for (let x = 0; x < N; x++) {
      const d = 3 + Math.floor(hash2(x, 0, 18) * 3);
      for (let y = 0; y < d; y++) p(x, y, ...jit(mix(REG, REG_L, vnoise(x, y, 4, 19) * 0.6), 0.15, hash2(x, y, 20)));
    }
  },
  sand(p) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const wave = Math.sin((x * 0.55 + y * 1.6 + Math.sin(x * 0.7) * 1.5)) * 0.5 + 0.5;
      const c = mix([206, 124, 70], [236, 160, 98], wave * 0.8);
      p(x, y, ...jit(c, 0.1, hash2(x, y, 21)));
    }
  },
  darksand(p) { ground(p, [70, 52, 56], [46, 34, 40], [96, 76, 80], 22); specks(p, [150, 120, 120], 0.04, 23); },
  basalt(p) {
    ground(p, BAS, BAS_D, BAS_L, 24);
    for (let i = 0; i < 3; i++) { // cracks
      let x = Math.floor(hash2(i, 0, 25) * N), y = Math.floor(hash2(i, 1, 25) * N);
      for (let k = 0; k < 7; k++) { p(x % N, y % N, 40, 32, 32); x += hash2(i, k, 26) < 0.5 ? 1 : 0; y += 1; }
    }
    specks(p, [128, 110, 104], 0.04, 27);
  },
  bedrock(p) { ground(p, [40, 32, 36], [20, 16, 20], [70, 58, 62], 28, 0.3); specks(p, [90, 76, 80], 0.08, 29, 2); },
  ice(p, e) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const n = vnoise(x, y, 8, 30);
      let c = mix([150, 210, 240], [214, 244, 255], n);
      if (((x + y * 2 + Math.floor(n * 6)) % 11) === 0) c = [245, 252, 255];
      p(x, y, ...jit(c, 0.06, hash2(x, y, 31)));
      if (n > 0.72) e(x, y, 20, 70, 100);
    }
    let x = 3, y = 0; for (let k = 0; k < 16; k++) { p(x % N, y, 110, 170, 215); e(x % N, y, 30, 110, 160); y++; if (hash2(k, 0, 32) < 0.4) x++; }
  },
  iron_ore(p, e) { PAINTERS.basalt(p, e); clusters(p, e, [[198, 112, 62], [232, 156, 96], [220, 206, 196], [160, 82, 50]], 5, 33); },
  ti_ore(p, e) { PAINTERS.basalt(p, e); clusters(p, e, [[214, 226, 240], [160, 180, 210], [250, 252, 255], [120, 140, 170]], 5, 34, [20, 30, 50]); },
  silica(p, e) { PAINTERS.sand(p, e); clusters(p, e, [[250, 246, 255], [220, 210, 245], [255, 255, 255], [196, 180, 230]], 5, 35, [30, 26, 40]); },
  crystal(p, e) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const f = ((x + y) % 8 < 4) !== ((x - y + 16) % 8 < 4);
      const n = vnoise(x, y, 4, 36);
      let c = f ? mix([84, 36, 150], [150, 80, 240], n) : mix([50, 22, 100], [110, 60, 200], n);
      if ((x + y) % 8 === 0 || (x - y + 16) % 8 === 0) c = [120, 230, 255];
      p(x, y, ...c);
      const g = (x + y) % 8 === 0 || (x - y + 16) % 8 === 0;
      e(x, y, ...(g ? [90, 220, 255] : f ? [120, 50, 200] : [50, 20, 90]));
    }
  },
  crystal_lamp(p, e) {
    PAINTERS.crystal(p, e);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const d = Math.hypot(x - 7.5, y - 7.5); if (d < 4.5) { p(x, y, 200, 250, 255); e(x, y, 150, 240, 255); } }
  },
  meteorite(p, e) {
    ground(p, [38, 32, 36], [18, 14, 18], [64, 56, 60], 37, 0.25);
    specks(p, [190, 180, 170], 0.05, 38);
    for (let i = 0; i < 4; i++) {
      let x = Math.floor(hash2(i, 0, 39) * N), y = Math.floor(hash2(i, 1, 39) * N);
      for (let k = 0; k < 9; k++) {
        p(x % N, y % N, 255, 150, 60); e(x % N, y % N, 255, 110, 30);
        if (hash2(i, k, 40) < 0.5) x++; else y++;
      }
    }
  },
  scrap(p) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let c = mix([112, 118, 130], [150, 156, 168], vnoise(x, y, 8, 41));
      if (x === 0 || y === 0 || x === 8) c = [70, 72, 82];
      if ((x === 2 || x === 13) && (y === 2 || y === 13)) c = [180, 184, 194];
      if (vnoise(x, y, 4, 42) > 0.72) c = mix(c, [150, 84, 50], 0.7);
      if (y >= 11 && y <= 13 && x > 8) c = ((x + y) % 4 < 2) ? [230, 180, 40] : [40, 40, 44];
      p(x, y, ...jit(c, 0.08, hash2(x, y, 43)));
    }
  },
  brick(p) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const row = Math.floor(y / 4), off = row % 2 ? 4 : 0;
      const mortar = y % 4 === 3 || (x + off) % 8 === 7;
      const id = Math.floor((x + off) / 8) + row * 3;
      const c = mortar ? [176, 150, 130] : jit([184, 92, 60], 0.25, hash2(id, row, 44));
      p(x, y, ...jit(c, 0.08, hash2(x, y, 45)));
    }
  },
  glass(p) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const edge = x === 0 || y === 0 || x === 15 || y === 15;
      if (edge) p(x, y, 210, 236, 255, 255);
      else if (x - y === 4 || x - y === 6 || x - y === 5) p(x, y, 230, 245, 255, 150);
      else p(x, y, 150, 205, 250, 55);
    }
  },
  panel(p) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let c = mix([136, 146, 162], [168, 178, 194], vnoise(x, y, 8, 46));
      if (x === 0 || y === 0) c = [196, 204, 216];
      if (x === 15 || y === 15) c = [86, 92, 104];
      if (y === 8) c = [96, 102, 116];
      if ((x === 2 || x === 13) && (y === 2 || y === 13)) c = [210, 214, 224];
      p(x, y, ...jit(c, 0.05, hash2(x, y, 47)));
    }
  },
  lamp(p, e) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const edge = x < 2 || y < 2 || x > 13 || y > 13;
      if (edge) p(x, y, 80, 82, 92);
      else { p(x, y, 255, 236, 190); e(x, y, 255, 210, 140); }
    }
  },
  foundation(p) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let c = jit([128, 128, 134], 0.12, hash2(x, y, 48));
      if (x % 8 === 0 || y % 8 === 0) c = [98, 98, 106];
      p(x, y, ...c);
    }
  },
  grass_top(p, e) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const n = vnoise(x, y, 4, 49);
      let c = mix([46, 140, 100], [110, 214, 130], n);
      if (hash2(x, y, 50) < 0.08) c = [170, 240, 170];
      p(x, y, ...jit(c, 0.12, hash2(x, y, 51)));
    }
  },
  grass_side(p, e) {
    PAINTERS.regolith_bot(p, e);
    for (let x = 0; x < N; x++) {
      const d = 3 + Math.floor(hash2(x, 0, 52) * 4);
      for (let y = 0; y < d; y++) p(x, y, ...jit(mix([46, 140, 100], [100, 200, 124], vnoise(x, y, 4, 53)), 0.12, hash2(x, y, 54)));
    }
  },
  log_side(p) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const grain = (x+Math.floor(hash2(x>>2, y>>3, 52)*2))%5;
      const wood = grain===0 ? [97,52,43] : grain===1 ? [195,117,72] : [149,81,53];
      p(x, y, ...jit(wood, 0.16, hash2(x, y >> 2, 55)));
    }
  },
  log_top(p) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      const ring = Math.floor(d) % 3 === 0;
      p(x, y, ...(d > 7 ? [113, 64, 44] : ring ? [186, 109, 63] : [245, 193, 126]));
    }
  },
  leaves_pink(p, e) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const h = hash2(x, y, 56);
      if (h < 0.16) { p(x, y, 0, 0, 0, 0); continue; }
      let c = mix([172, 65, 50], [245, 156, 93], vnoise(x, y, 4, 57));
      if (h > 0.94) { c = [255, 224, 160]; e(x, y, 31, 15, 6); }
      p(x, y, ...jit(c, 0.1, hash2(x, y, 58)));
    }
  },
  leaves_teal(p, e) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const h = hash2(x, y, 59);
      if (h < 0.16) { p(x, y, 0, 0, 0, 0); continue; }
      let c = mix([35, 93, 83], [114, 179, 133], vnoise(x, y, 4, 60));
      if (h > 0.95) { c = [215, 230, 163]; e(x, y, 9, 24, 17); }
      p(x, y, ...jit(c, 0.1, hash2(x, y, 61)));
    }
  },
  tallgrass(p) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) p(x, y, 0, 0, 0, 0);
    for (let b = 0; b < 6; b++) {
      let x = 2 + b * 2 + (hash2(b, 0, 62) < 0.5 ? 0 : 1);
      const hgt = 7 + Math.floor(hash2(b, 1, 62) * 8);
      for (let k = 0; k < hgt; k++) {
        const y = 15 - k; if (k > 4 && hash2(b, k, 63) < 0.3) x += hash2(b, k, 64) < 0.5 ? -1 : 1;
        p(Math.max(0, Math.min(15, x)), y, ...mix([40, 130, 90], [140, 230, 150], k / hgt));
      }
    }
  },
  rose(p, e) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) p(x, y, 0, 0, 0, 0);
    for (let y = 7; y < 16; y++) p(8, y, 50, 140, 70);
    p(9, 11, 60, 160, 80); p(10, 10, 60, 160, 80); p(6, 12, 60, 160, 80); p(7, 12, 60, 160, 80);
    const petals = [[6, 3], [7, 2], [8, 2], [9, 3], [5, 4], [6, 4], [7, 4], [8, 4], [9, 4], [10, 4], [6, 5], [7, 5], [8, 5], [9, 5], [7, 6], [8, 6], [7, 3], [8, 3]];
    for (const [x, y] of petals) { const c = (x + y) % 3 === 0 ? [255, 90, 120] : [220, 20, 60]; p(x, y, ...c); e(x, y, 120, 10, 30); }
  },
  flower_blue(p, e) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) p(x, y, 0, 0, 0, 0);
    for (const fx of [4, 11]) {
      for (let y = 8; y < 16; y++) p(fx, y, 50, 140, 70);
      for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1], [0, 0]]) { const x = fx + dx, y = 6 + dy; p(x, y, ...(dx === 0 && dy === 0 ? [255, 240, 140] : [100, 150, 255])); e(x, y, 30, 60, 140); }
    }
  },
  mushroom(p, e) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) p(x, y, 0, 0, 0, 0);
    for (let y = 9; y < 16; y++) { p(7, y, 230, 236, 240); p(8, y, 210, 220, 230); }
    for (let y = 4; y < 9; y++) for (let x = 3; x < 13; x++) {
      if (Math.hypot((x - 7.5) / 5, (y - 8.5) / 4.5) < 1) { p(x, y, 90, 240, 255); e(x, y, 60, 210, 255); }
    }
  },
  hive(p, e) {
    ground(p, [56, 28, 76], [30, 14, 44], [86, 46, 110], 65);
    for (let i = 0; i < 2; i++) {
      let x = Math.floor(hash2(i, 0, 66) * N), y = 0;
      for (let k = 0; k < 16; k++) { p(x % N, y, 220, 70, 190); e(x % N, y, 120, 20, 100); y++; x += hash2(i, k, 67) < 0.5 ? 0 : 1; }
    }
  },
};

export const TILE_NAMES = Object.keys(PAINTERS);
