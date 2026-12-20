// Texture atlas (color + emissive) generated from the pixel painters, plus UI item icons.
import * as THREE from 'three';
import { PAINTERS, TILE_NAMES, BLOCKS } from '../data/blocks.js';
import { ITEMS } from '../data/content.js';

const T = 16, SLOT = 32, PAD = 8, COLS = 8;
export const ATLAS_SIZE = SLOT * COLS; // 256 -> grows if needed
const tileIndex = {};
const tilePixels = {}; // Retain only color pixels for tileAverage.

function paintTile(name) {
  const c = new Uint8ClampedArray(T * T * 4), e = new Uint8ClampedArray(T * T * 4);
  for (let i = 0; i < T * T; i++) { c[i * 4 + 3] = 255; e[i * 4 + 3] = 255; }
  const p = (x, y, r, g, b, a = 255) => { const i = (y * T + x) * 4; c[i] = r; c[i + 1] = g; c[i + 2] = b; c[i + 3] = a; };
  const ex = (x, y, r, g, b) => { const i = (y * T + x) * 4; e[i] = r; e[i + 1] = g; e[i + 2] = b; };
  PAINTERS[name](p, ex);
  return { c, e };
}

export function buildAtlas() {
  const rows = Math.ceil(TILE_NAMES.length / COLS);
  const size = SLOT * Math.max(COLS, rows);
  const cc = document.createElement('canvas'); cc.width = cc.height = size;
  const ec = document.createElement('canvas'); ec.width = ec.height = size;
  const cx = cc.getContext('2d'), exx = ec.getContext('2d');
  const cimg = cx.createImageData(size, size), eimg = exx.createImageData(size, size);
  // Copy whole RGBA pixels with native-endian views on both sides.
  const color = new Uint32Array(cimg.data.buffer), glow = new Uint32Array(eimg.data.buffer);
  TILE_NAMES.forEach((name, i) => {
    tileIndex[name] = i;
    const px = paintTile(name); tilePixels[name] = px.c;
    const ox = (i % COLS) * SLOT, oy = Math.floor(i / COLS) * SLOT;
    const c = new Uint32Array(px.c.buffer), e = new Uint32Array(px.e.buffer);
    // Clamp edge texels into the mipmap padding. paintTile sets emissive alpha to 255.
    for (let y = 0; y < SLOT; y++) {
      const row = Math.min(T - 1, Math.max(0, y - PAD)) * T;
      const dst = (oy + y) * size + ox;
      for (let x = 0; x < SLOT; x++) {
        const src = row + Math.min(T - 1, Math.max(0, x - PAD));
        color[dst + x] = c[src];
        glow[dst + x] = e[src];
      }
    }
  });
  cx.putImageData(cimg, 0, 0); exx.putImageData(eimg, 0, 0);
  const mk = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };
  const map = mk(cc, true), emissiveMap = mk(ec, true);
  // uv rect per tile
  const uv = {};
  for (const name of TILE_NAMES) {
    const i = tileIndex[name];
    const ox = (i % COLS) * SLOT + PAD, oy = Math.floor(i / COLS) * SLOT + PAD;
    uv[name] = [ox / size, 1 - (oy + T) / size, (ox + T) / size, 1 - oy / size]; // u0,v0,u1,v1 (flipY)
  }
  return { map, emissiveMap, uv, size, canvas: cc };
}

// Average color of a tile (for particles, the planet map, block break debris)
const avgCache = {};
export function tileAverage(name) {
  if (avgCache[name]) return avgCache[name];
  const px = tilePixels[name] || paintTile(name).c;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < T * T; i++) { if (px[i * 4 + 3] < 100) continue; r += px[i * 4]; g += px[i * 4 + 1]; b += px[i * 4 + 2]; n++; }
  return (avgCache[name] = n ? [r / n / 255, g / n / 255, b / n / 255] : [1, 1, 1]);
}
export function blockColor(id, face = 0) {
  const d = BLOCKS[id]; if (!d || !d.tex) return [1, 0, 1];
  return tileAverage(d.tex[Math.min(face, d.tex.length - 1)]);
}

// UI icons
const iconCache = {};
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function drawShape(ctx, ic, S) {
  const { draw, c1, c2 } = ic; const u = S / 64;
  ctx.save(); ctx.scale(u, u); ctx.lineJoin = 'round';
  const glow = (c, b = 10) => { ctx.shadowColor = c; ctx.shadowBlur = b; };
  // Workbench parts share a dark cut edge and a cool highlight from the upper left.
  const edge = '#17212b', glint = '#f2f9ff';
  function ramp(x1, y1, x2, y2, ...colors) {
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    return g;
  }
  function paint(path, fill, stroke, width = 2) {
    const p = new Path2D(path);
    if (fill) { ctx.fillStyle = fill; ctx.fill(p); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(p); }
  }
  function line(path, color, width) { paint(path, null, color, width); }
  function patch(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); }
  switch (draw) {
    case 'drop': {
      paint('M32 5C38 17 51 29 51 40A19 19 0 0 1 13 40C13 29 26 17 32 5Z',
        ramp(21, 17, 41, 57, c2, c1, '#22669c'), '#174872');
      paint('M17 39Q23 42 32 37T47 35Q50 51 34 55Q18 55 17 39Z', '#9cffff57');
      line('M18 40Q18 33 27 22', '#edffff', 3.5);
      line('M36 54Q45 50 46 42', '#9aeaff', 2.5);
      break;
    }
    case 'plate': {
      const steel = ramp(7, 26, 56, 14, '#909fac', c2, c1, '#c2cbd0');
      // Stacked sheet stock has a pair of visible cut edges, unlike a fitted panel.
      for (const y of [13, 6, 0]) {
        ctx.save(); ctx.translate(0, y);
        paint('M6 21L44 11 58 27V32L21 43 6 27Z', '#627586', edge);
        paint('M21 38L58 27V31L21 42Z', '#96a7b7');
        paint('M6 21L44 11 58 27 21 38Z', steel, '#495764', 1.5);
        line('M7 21L21 37 57 27', glint, 2);
        ctx.restore();
      }
      paint('M16 19L26 16 43 31 33 34Z', '#ffffff40');
      line('M20 23L43 17M24 27L47 21', '#657480', 1.7);
      line('M21 24L44 18M25 28L48 22', '#ffffffbc', 1.3);
      for (const [x, y] of [[15, 21], [23, 31], [43, 15], [51, 25]]) {
        ctx.fillStyle = '#435161'; ctx.beginPath(); ctx.ellipse(x, y, 2, 1.5, 0, 0, 7); ctx.fill();
      }
      break;
    }
    case 'chip': {
      paint('M9 10H46L55 19V50H49V57H15V50H9Z', '#16463e', edge, 3);
      paint('M9 8H45L55 18V47H9Z', ramp(15, 8, 43, 47, '#60c79b', c1, '#12604d'), '#173831');
      line('M10 44V9H45L54 18', '#a5efd3');
      line('M12 17H17L23 23M12 29H22M12 41H17L23 35M52 20H47L41 26M52 38H47L41 32M28 12V22M36 12V22', c2, 2.5);
      for (let x = 16; x <= 44; x += 7) patch(x, 48, 4, 8, c2);
      paint('M19 20L23 16H44V41H19Z', edge, '#92aaab');
      patch(23, 20, 17, 17, '#3a4b53');
      patch(26, 23, 11, 11, '#8ee6ce');
      paint('M26 23H37L26 34Z', '#d8fff3');
      patch(47, 41, 5, 3, c2);
      break;
    }
    case 'cell': {
      const metal = ramp(15, 0, 49, 0, '#647383', glint, '#a7b3c1', '#475765');
      paint('M25 11V5H39V11L48 16V52L43 59H21L16 52V16Z', metal, edge, 2.5);
      paint('M17 18H47V50H17Z', '#2b3141', edge);
      paint('M21 19H43V49H21Z', ramp(0, 19, 0, 49, c2, '#804fbc', c1));
      patch(21, 19, 3, 30, '#f6c8ff8c');
      patch(40, 19, 3, 30, '#48187c80');
      paint('M34 21L24 36H31L29 47 40 31H33L36 21Z', '#fff7e9', '#4e2777', 1.3);
      line('M20 15H44M22 55H42', '#465261', 3);
      patch(26, 11, 12, 2, glint);
      patch(27, 54, 10, 2, '#d2a1ff');
      break;
    }
    case 'ingot': {
      paint('M5 42L12 23 38 11 52 17 59 35 27 53Z', '#697c99', edge, 2.5);
      paint('M6 42L12 23 26 29 27 52Z', ramp(9, 25, 24, 52, c1, '#71849d', '#43546c'));
      paint('M26 29L52 17 58 35 27 52Z', ramp(27, 45, 58, 32, '#7489ae', '#abbfdc', '#7084a3'));
      paint('M12 23L38 11 52 17 26 29Z', ramp(16, 24, 46, 14, c1, c2, '#c6dbee'));
      paint('M31 27L39 23 48 40 40 45Z', '#e7faff59');
      line('M7 41L12 23 26 29 52 17M26 29L27 51', glint);
      line('M18 22L38 13', '#7386a4', 1.4);
      line('M45 24L49 35M49 22L53 33', '#4a6486', 2.5);
      paint('M12 34L21 38 16 42Z', '#d0e4f6');
      break;
    }
    case 'can': {
      const shell = ramp(14, 0, 50, 0, '#be5221', c2, c1, '#ae4322');
      paint('M24 14V6H40V14L50 21V53L46 58H18L14 53V21Z', shell, edge, 2.5);
      patch(23, 6, 18, 8, '#70808a');
      patch(24, 6, 12, 3, glint);
      patch(13, 22, 38, 5, '#63382b');
      patch(13, 48, 38, 5, '#63382b');
      line('M15 22H49M15 48H49', '#ffdc98');
      line('M22 30V43M32 30V43M22 36H32', '#552e22', 3);
      line('M36 37H42V40H36V44H43', '#552e22', 2);
      break;
    }
    case 'food': {
      paint('M9 41Q10 27 27 24C40 18 56 21 56 36Q55 51 37 55C23 59 9 54 9 41Z',
        ramp(24, 23, 37, 55, '#ffd198', c1, '#884926'), '#482f21');
      paint('M32 28Q13 29 13 11Q29 9 32 22Q34 8 51 7Q52 26 32 28Z',
        ramp(25, 9, 36, 26, '#cbe795', c2, '#45805e'), '#214938');
      line('M19 16L32 27 44 14', '#538955');
      line('M14 39Q16 33 23 31', '#ffe5af', 2.5);
      for (const [x, y] of [[24, 39], [35, 46], [46, 32], [44, 42]]) {
        ctx.fillStyle = '#8b502a'; ctx.beginPath(); ctx.arc(x, y, 2, 0, 7); ctx.fill();
      }
      break;
    }
    case 'capsule': {
      ctx.save(); ctx.translate(32, 32); ctx.rotate(-0.6);
      ctx.fillStyle = c1; rr(ctx, -12, -24, 24, 48, 12); ctx.fill();
      glow(c2, 10); ctx.fillStyle = c2; rr(ctx, -12, 0, 24, 24, 12); ctx.fill(); ctx.fillRect(-12, 0, 24, 6);
      ctx.restore(); ctx.fillStyle = '#0a3a55'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('O₂', 26, 30); break;
    }
    case 'medkit': {
      ctx.fillStyle = c1; rr(ctx, 10, 16, 44, 36, 6); ctx.fill(); ctx.fillStyle = '#ccc'; ctx.fillRect(24, 10, 16, 7);
      ctx.fillStyle = c2; ctx.fillRect(28, 22, 8, 24); ctx.fillRect(20, 30, 24, 8); break;
    }
    case 'core': {
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 24); g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, c2); g.addColorStop(1, c1);
      glow(c1, 18); ctx.fillStyle = g; ctx.beginPath();
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = i % 2 ? 12 : 25; ctx.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); }
      ctx.closePath(); ctx.fill(); break;
    }
    case 'gem': {
      const shard = 'M39 5L52 26 41 48 23 59 12 38 19 17Z';
      glow(c1, 7 * u);
      paint(shard, ramp(0, 7, 0, 55, c2, '#72baff', c1), '#393965', 2.5);
      ctx.shadowBlur = 0;
      paint('M39 5L34 24 19 17Z', '#ddffff');
      paint('M39 5L52 26 34 24Z', '#89edfa');
      paint('M34 24L52 26 41 48 29 42Z', '#4136bb8f');
      paint('M29 42L41 48 23 59Z', '#6542b7');
      paint('M12 38L19 17 23 35 29 42 23 59Z', '#c7e7ff7a');
      paint('M19 17L34 24 23 35Z', '#bafffa94');
      line('M13 37L20 17 38 6M20 17L34 24 29 42M35 24L51 26', '#eeffff', 1.8);
      line('M13 38L29 42 41 48', '#e5bcff', 1.5);
      break;
    }
    case 'rock': {
      const ore = 'M7 34L15 19 34 10 50 18 57 36 46 50 26 55 11 48Z';
      paint(ore, ramp(16, 14, 41, 53, '#80716c', '#554c50', c1), edge);
      paint('M15 19L34 10 40 20 26 28Z', '#968377');
      paint('M26 28L40 20 50 18 44 31 32 38Z', '#392f36');
      paint('M32 38L44 31 57 36 46 50Z', '#615456');
      paint('M7 34L24 36 26 55 11 48Z', '#ffffff19');
      const vein = 'M15 22L26 29 32 37 23 48M26 29L37 27 47 19M32 37L43 35 50 39M37 27L40 33';
      line(vein, '#522f24', 5);
      line(vein, c2, 3);
      line('M20 25L26 29 35 27M32 37L27 43', '#ffe6a3', 1.5);
      line('M11 30L16 20 32 12', '#d2b9a3');
      patch(17, 38, 3, 3, c2); patch(36, 19, 2, 2, c2);
      break;
    }
    case 'jetpack': {
      const shell = ramp(14, 10, 43, 43, glint, c1, '#8494a2');
      paint('M10 15H17V10L22 6H42L47 10V15H54L58 21V39L53 44H11L6 39V21Z', shell, edge, 2.5);
      paint('M16 14H48V39H16Z', '#394a55', edge);
      paint('M19 10H45V19H19Z', c2);
      patch(21, 22, 22, 14, '#192531');
      line('M24 25H40M24 29H40M24 33H35', '#9cabb4');
      for (const x of [16, 48]) {
        ctx.save(); ctx.translate(x, 0);
        paint('M-6 47L0 59 6 47Z', '#61dbff');
        paint('M-5 39H5L8 48H-8Z', '#768793', edge);
        line('M-7 24H7M-7 34H7', c2, 4);
        line('M-5 47H5', '#d4ffff');
        ctx.restore();
      }
      break;
    }
    case 'jet2': {
      paint('M17 43L24 54 27 49 32 60 37 49 40 54 47 43Z', c2);
      paint('M25 43L32 55 39 43Z', '#efffff');
      paint('M17 11L23 5H41L47 11V22L53 28V36L48 39 51 45H13L16 39 11 36V28L17 22Z',
        ramp(11, 0, 52, 0, '#74838f', glint, '#8b9caa', '#465865'), edge, 2.5);
      paint('M17 13H47V25L42 34H22L17 25Z', '#233443', edge);
      line('M21 22L32 16 43 22M22 30L32 24 42 30', c1, 4);
      line('M21 9H43M16 38H48', '#40505b', 3);
      line('M18 44H46', c2, 3);
      break;
    }
    case 'armor': {
      paint('M6 15L18 8H24L28 14H36L40 8H46L58 15V28L48 31V49L40 56H24L16 49V31L6 28Z',
        ramp(19, 11, 40, 55, glint, c1, '#6a8195'), edge, 2.5);
      paint('M20 9L25 19H39L44 9H39L35 13H29L25 9Z', '#394955');
      paint('M16 32L32 39 48 32V49L40 56H24L16 49Z', '#415263');
      paint('M21 38L32 42 43 38V48L38 52H26L21 48Z', '#97aaba');
      line('M8 24L16 21M48 21L56 24M17 27L32 33 47 27', c2, 4);
      line('M17 13L16 27M47 13L48 27M32 41V52', '#5e7181', 2.5);
      patch(27, 22, 10, 5, '#273747'); patch(29, 23, 6, 2, '#94f3f7');
      break;
    }
    case 'o2tank': {
      line('M18 17V10H46V17', '#8193a0', 6);
      patch(26, 5, 12, 9, edge); patch(27, 6, 10, 5, c2);
      for (const x of [20, 44]) {
        ctx.save(); ctx.translate(x, 0);
        const enamel = ramp(-10, 0, 10, 0, '#839daf', glint, c1, '#7796ac');
        paint('M-10 25Q-10 15 0 15Q10 15 10 25V52L6 58H-6L-10 52Z', enamel, edge, 2.5);
        patch(-10, 27, 20, 18, c2);
        patch(-6, 26, 4, 19, '#b2f3ffad');
        line('M-10 25H10M-10 47H10', '#284b5e', 3);
        ctx.restore();
      }
      patch(26, 32, 12, 9, '#365466'); patch(28, 34, 8, 4, glint);
      break;
    }
    case 'drill2':
    case 'drill3': {
      const wide = draw === 'drill3';
      paint('M11 35H29L26 43H22L21 54H9Z', '#9baab8', edge);
      paint('M8 50H24L27 57H6Z', c1, edge);
      line('M15 39L13 49', '#384857', 4);
      // The second drive head marks the area-mining upgrade.
      for (const y of wide ? [18, 35] : [26]) {
        ctx.save(); ctx.translate(0, y);
        paint('M31 -8L47 -7 60 0 47 7 31 8Z', ramp(0, -7, 0, 7, '#95a7b9', glint, '#748592'), edge);
        line('M39 -7L44 7M46 -6L50 5M52 -3L54 3', '#48596b', 3);
        ctx.restore();
      }
      paint('M5 19L12 11H31L36 18V36L30 41H9L5 36Z', ramp(0, 11, 0, 41, glint, c1, '#47556a'), edge, 2.5);
      paint('M9 20H26V35H9Z', edge);
      for (let i = 0; i < (wide ? 3 : 2); i++) patch(11, 22 + 5 * i, 13, 3, c2);
      patch(28, 13, 8, 27, '#324653');
      patch(30, 16, 4, 15, c1);
      break;
    }
    case 'blaster2': {
      paint('M15 31H34L31 43H25L21 56H8Z', '#9bb2c1', edge);
      paint('M16 37H22L19 51H12Z', '#384554');
      paint('M5 17L10 11H37L45 16H50V36L44 42H31L26 37H9L5 32Z',
        ramp(8, 12, 39, 42, glint, c1, '#586881'), edge, 2.5);
      paint('M11 17H46V36H21L11 31Z', '#213342');
      for (const y of [18, 26, 34]) {
        patch(43, y - 3, 16, 7, '#48505f');
        patch(52, y - 2, 7, 5, c2);
      }
      line('M15 21H40M18 26H40M22 31H40', c2, 3);
      patch(44, 13, 5, 26, '#95a9ba');
      line('M10 54H20', c2, 3);
      break;
    }
    case 'drill': {
      paint('M16 32H32L27 42H23L21 53H10Z', '#9aaeba', edge, 2.5);
      paint('M12 49H24L27 56H7Z', c1, edge);
      line('M14 45H21M16 40H22', '#2b333b', 3);
      paint('M5 20L10 15H28L35 22V34L29 38H8L5 34Z', ramp(0, 15, 0, 38, '#ffd064', c1, '#a6431f'), edge);
      paint('M32 17L60 27 32 37Z', ramp(0, 17, 0, 37, '#8696a9', c2, '#637286'), '#465260');
      line('M36 19L42 33M44 22L48 31M51 25L53 29', '#4d5b69', 3);
      paint('M26 15H33V39H26Z', '#455462', edge);
      patch(27, 19, 5, 7, '#b3c1c8');
      patch(9, 20, 14, 6, edge);
      patch(11, 22, 10, 2, '#8cfff6');
      line('M11 29L13 34M16 29L18 34M21 29L23 34', '#68351f', 2.5);
      line('M7 21L11 17H23', '#ffdc9f');
      break;
    }
    case 'blaster': {
      paint('M16 30H36L31 43H25L21 55H9Z', '#a0b2bf', edge, 2.5);
      paint('M18 36H23L19 50H14Z', c2);
      paint('M5 19H10L15 13H31L34 17H47L50 22H59V34H48L44 39H32L29 35H8Z', ramp(0, 13, 0, 38, '#aabac4', '#546474', c2), edge, 2.5);
      paint('M12 22H45V32H16L12 28Z', edge);
      patch(17, 24, 25, 6, c1);
      patch(48, 24, 10, 7, c1);
      patch(50, 20, 5, 15, '#586777');
      line('M7 20H43M14 16H28', '#deecef');
      line('M13 52H20', c1, 2.5);
      break;
    }
  }
  ctx.restore();
}

// Inventory art for block items: soil clods, rock chunks, crystals, bricks.
function chunkIcon(ctx, key, S) {
  ctx.save();
  ctx.scale(S / 100, S / 100);
  ctx.lineWidth = 2.5;
  ctx.lineJoin = ctx.lineCap = "round";
  const outline = "rgba(0,0,0,.35)";
  const white = "rgba(255,255,255,.65)";

  function stops(g, colors) {
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  function light(...colors) {
    return stops(ctx.createLinearGradient(23, 22, 76, 81), colors);
  }
  function radial(x, y, r, ...colors) {
    return stops(ctx.createRadialGradient(x, y, 0, x, y, r), colors);
  }
  function paint(path, fill, stroke, width = 2.5) {
    const p = typeof path === "string" ? new Path2D(path) : path;
    if (fill) { ctx.fillStyle = fill; ctx.fill(p); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(p); }
  }
  function oval(x, y, rx, ry, fill, stroke, width, angle = 0) {
    const p = new Path2D();
    p.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    paint(p, fill, stroke, width);
  }
  function glint(path, color = white, width = 1.5) {
    paint(path, null, color, width);
  }
  function glow(x, y, r, color) {
    oval(x, y, r, r, radial(x, y, r, color, "transparent"));
  }

  ctx.save();
  ctx.translate(51, 82);
  ctx.scale(1, .32);
  oval(0, 0, 45, 45, radial(0, 0, 45, "rgba(23,13,20,.52)", "rgba(23,13,20,.26)", "transparent"));
  ctx.restore();

  let seed = 2166136261;
  for (let i = 0; i < key.length; i++) seed = Math.imul(seed ^ key.charCodeAt(i), 16777619);
  function sample() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function grains(path, count, size, dark, pale) {
    ctx.save();
    ctx.clip(new Path2D(path));
    for (let i = 0; i < count; i++) {
      const x = 19 + 62 * sample(), y = 34 + 47 * sample(), r = size * (.45 + sample());
      oval(x, y, r, r * .56, dark, null, 0, -.4);
      if (pale) oval(x - r * .26, y - r * .26, r * .54, r * .24, pale);
    }
    ctx.restore();
  }
  function rivet(x, y, r = 2.3) {
    oval(x, y, r, r, radial(x - 1, y - 1, r * 1.8, "#f2f6fa", "#87939d", "#434c55"), "#46515b", .65);
  }
  function foot() {
    paint("M22 77 Q22 71 33 69 L66 69 Q78 70 79 77 L78 83 Q52 94 23 83Z",
      light("#c5cdd2", "#6b7480", "#303742"), outline);
    glint("M28 76 Q51 82 73 76", "#c3ced5", 1.2);
    rivet(32, 81, 1.5);
    rivet(68, 81, 1.5);
  }
  function prism(x, y, scale, angle, colors) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    const p = "M-14 0 L-14-36 -8-44 0-56 9-45 14-36 14 0 6 5 -6 5Z";
    paint(p, light(...colors));
    paint("M-14-36 L-6-30 -6 5 -14 0Z", "rgba(255,255,255,.27)");
    paint("M6-30 L14-36 14 0 6 5Z", "rgba(53,43,115,.25)");
    paint("M0-56 L6-30 -6-30Z", "rgba(255,255,255,.42)");
    paint("M-6-30 L6-30 6 5 -6 5Z", "rgba(255,255,255,.13)");
    paint(p, null, outline, 2);
    glint("M-13-35 L0-55 M-6-28 V-5", "rgba(255,255,255,.83)");
    ctx.restore();
  }

  switch (key) {
    case "regolith":
    case "sand": {
      const sand = key === "sand";
      const p = sand
        ? "M11 74 Q19 66 27 59 Q38 42 47 38 Q57 35 65 50 Q77 66 89 75 Q94 82 79 84 Q50 90 23 84 Q9 83 11 74Z"
        : "M11 72 Q11 59 26 55 Q29 40 43 40 Q57 30 68 44 Q80 45 82 58 Q91 63 89 76 Q84 88 59 86 Q34 90 18 81 Q12 79 11 72Z";
      paint(p, radial(38, 44, 52, sand ? "#e8a574" : "#c7774a", sand ? "#c9774a" : "#a4532f", sand ? "#884426" : "#6d3220"), outline);
      glint(sand ? "M25 66 Q36 57 43 45" : "M25 58 Q32 56 36 47 Q41 43 48 44", "rgba(255,202,157,.48)");
      grains(p, sand ? 73 : 26, sand ? .65 : 1.3, "rgba(76,34,20,.54)");
      break;
    }
    case "ice": {
      const p = "M12 62 Q10 58 16 51 L37 23 Q40 19 47 21 L72 27 Q76 28 79 34 L89 60 Q92 66 86 71 L65 84 Q60 87 53 85 L24 77 Q18 75 12 62Z";
      paint(p, light("rgba(225,249,255,.91)", "rgba(156,212,251,.89)", "rgba(90,160,216,.9)"));
      paint("M16 52 L38 25 52 47 32 62Z", "#ffffff45");
      paint("M38 25 L73 29 67 46 52 47Z", "#eafaff56");
      paint("M52 47 L67 46 86 65 60 82Z", "#438dc34d");
      paint("M14 61 L32 62 52 47 60 82 24 75Z", "#4e9fd22e");
      paint(p, null, outline);
      glint("M17 51 L39 24 58 25 M39 24 L52 47 67 46 74 32 M24 73 L32 62 47 51");
      break;
    }
    case "silica":
      paint("M18 74 Q23 64 39 66 L72 65 Q87 69 86 79 Q83 89 53 89 Q26 89 18 80Z", light("#f4dce5", "#ba9fae", "#79677a"), outline);
      prism(65, 74, .89, .38, ["#fff8fae8", "#edcfe6e8", "#9b83b9ef"]);
      prism(35, 78, .77, -.47, ["#fffcffe8", "#ebd5e9e8", "#9984b5ef"]);
      prism(49, 79, 1.17, -.09, ["#fff9fcee", "#eacedfeb", "#a58fb7ef"]);
      break;
    case "scrap":
      paint("M12 42 Q13 37 19 35 L65 21 Q71 19 75 24 L86 37 80 45 90 51 80 59 84 68 71 69 67 78 54 75 45 84 34 76 19 75 Q15 73 14 67Z", light("#fff6ef", "#cdd3d7", "#6d7882"), outline);
      paint("M16 54 L58 40 82 40 78 45 87 51 78 57 68 54 17 70Z", light("#f37a64", "#cf4945", "#8c292e"));
      paint("M58 40 L72 24 83 37 78 43Z M47 79 L55 72 66 75 70 65 80 65 77 61 68 59 61 68Z", "#83909a");
      glint("M19 40 L58 28 M58 41 L44 73");
      for (let i = 0; i < 5; i++) rivet(23 + i * 8, 46 - i * 2.6, 1.8);
      break;
    case "log":
      paint("M23 28 Q13 31 12 45 Q10 53 17 60 L61 84 Q75 89 85 73 Q94 58 82 50 L41 27 Q31 23 23 28Z", light("#a46f91", "#7a4a6a", "#482c46"), outline);
      glint("M21 35 Q28 29 39 33 L70 50", "#dbadca");
      glint("M15 46 Q21 41 32 47 L60 63 M20 57 Q25 55 35 61 L58 74", "#4c2c43", 2);
      oval(71, 67, 15, 20, radial(66, 57, 28, "#f4d2e2", "#e0b0c8", "#ae738e"), outline, 2.5, .48);
      for (let r = 4; r <= 12; r += 4) oval(70, 67, r, r * 1.32, null, "#a66a88", 1.1, .48);
      glint("M63 57 Q67 52 72 52");
      break;
    case "brick":
      for (const [x, y] of [[13, 60], [38, 47], [19, 32]]) {
        ctx.save();
        ctx.translate(x, y);
        paint("M0 9 Q0 5 5 4 L39 0 Q44-1 47 2 L53 7 Q55 9 55 13 V20 Q55 24 50 25 L9 30 Q5 30 2 27 L0 23Z", light("#dc946c", "#a8502e", "#6f3427"), outline);
        paint("M4 6 L40 1 Q44 0 47 3 L52 8 10 14Z", "#e2a07a");
        glint("M3 9 L10 16 51 11", "#f2b996");
        ctx.restore();
      }
      break;
    case "glass":
    case "panel": {
      const glass = key === "glass";
      const p = "M11 36 Q10 30 17 29 L66 19 Q72 18 76 24 L89 63 Q92 70 85 74 L34 85 Q27 87 24 80Z";
      paint(p, glass ? light("#d6fdff51", "#9ceafa19", "#479ab84a") : light("#e2e8ed", "#9aa4ad", "#65717d"), outline);
      glint("M16 35 L67 24 Q71 23 73 28 L85 65 Q86 69 81 70 L34 81 Q30 82 28 77Z", glass ? "#b9faffb8" : "#515c66", 1.4);
      ctx.save();
      ctx.clip(new Path2D(p));
      if (glass) {
        glint("M27 64 L54 27 M38 71 L69 29", "#ffffffa6", 2.7);
      } else {
        for (let i = 0; i < 14; i++) glint(`M20 ${37 + i * 3} l61 -12`, i % 2 ? "#ffffff24" : "#34414b21", .65);
        glint("M23 39 L67 30", "#f4f7fa", 1.5);
        [[23, 41], [66, 32], [34, 73], [78, 63]].forEach(([x, y]) => rivet(x, y));
      }
      ctx.restore();
      break;
    }
    case "lamp":
    case "clamp":
      if (key === "lamp") {
        glow(50, 43, 43, "#ffe9b0cc");
        foot();
        oval(50, 45, 24, 25, radial(42, 35, 40, "#fff", "#fff6d6", "#e6a64b"), outline);
        oval(43, 35, 7, 4, "#fff", null, 0, -.42);
      } else {
        glow(51, 47, 44, "#7ff6ffbd");
        foot();
        prism(48, 74, 1.08, .19, ["#d9ffff", "#43ddef", "#d24da5"]);
      }
      break;
    default: {
      const p = "M11 66 Q10 61 14 55 L29 33 Q32 27 40 26 L60 24 Q65 24 70 29 L85 47 Q90 53 89 64 L84 76 Q82 81 73 83 L43 87 Q35 88 29 84 L15 77 Q11 74 11 66Z";
      const metal = key === "iron_ore" || key === "ti_ore";
      const titanium = key === "ti_ore";
      const basalt = key === "basalt";
      paint(p, basalt || metal ? light("#746b64", "#4a4440", "#302d2c") : light("#aeafb2", "#77797e", "#505259"));
      paint("M14 57 L33 31 48 38 38 57Z", "#ffffff17");
      paint("M33 31 L61 25 70 33 62 44 48 38Z", "#ffffff24");
      paint("M38 57 L48 38 62 44 69 63 53 73Z", "#ffffff0e");
      paint("M62 44 L70 33 86 50 87 63 69 63Z", "#00000018");
      paint("M14 57 L38 57 53 73 44 86 31 82 16 75Z", "#00000020");
      paint("M53 73 L69 63 87 63 81 78 44 86Z", "#00000027");
      if (metal) {
        glint("M33 60 L42 56 51 58 61 50 M58 74 L67 69 73 71",
          titanium ? "#b8d4ee" : "#c46a2c", 2.6);
        grains(p, 40, 1.6, titanium ? "#b8d4ee" : "#c46a2c", titanium ? "#f0faff" : "#ffc27e");
      }
      paint(p, null, outline);
      glint("M25 44 L34 32 44 30", "rgba(255,255,255,.34)");
    }
  }
  ctx.restore();
}

// These suit upgrades are recipes, so they never enter the inventory or hotbar.
const gearArt = {
  jetpack: { draw: 'jetpack', c1: '#d2d4cd', c2: '#ed7c36' },
  jet2: { draw: 'jet2', c1: '#ffb34f', c2: '#61dbff' },
  armor: { draw: 'armor', c1: '#ccd6dc', c2: '#e67a39' },
  o2tank: { draw: 'o2tank', c1: '#cbe8f2', c2: '#32bded' },
  drill2: { draw: 'drill2', c1: '#ffb333', c2: '#aff4ff' },
  drill3: { draw: 'drill3', c1: '#9b80ec', c2: '#ffe19b' },
  blaster2: { draw: 'blaster2', c1: '#adbee1', c2: '#7cf3ff' },
};

export function gearIcon(id, size = 64) {
  return Object.hasOwn(gearArt, id) ? rasterIcon('gear:' + id, gearArt[id], size) : itemIcon(id, size);
}

export function itemIcon(key, size = 64) {
  return rasterIcon(key, ITEMS[key]?.icon, size);
}

function rasterIcon(key, icon, size) {
  const ck = key + '@' + size;
  if (iconCache[ck]) return iconCache[ck];
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  // These tiny icons are immediately read back and cached as data URLs.
  // Avoid synchronising with the in-flight 3D work at first focus.
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (icon && icon.block != null) chunkIcon(ctx, key, size);
  else if (icon) drawShape(ctx, icon, size);
  return (iconCache[ck] = cv.toDataURL());
}
