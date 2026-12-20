import * as T from 'three';

// Author the three small sRGB maps in texels, bottom row first. The same
// maps work in thumbnails, the curved scene and CPU-only model checks.
function surface(w, h, pixel, options) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    pixel(data, i, x + .5, y + .5);
    data[i + 3] = 255;
  }
  const map = new T.DataTexture(new Uint8Array(data.buffer), w, h);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return new T.MeshStandardMaterial({ map, ...options });
}

let silicon, bunting, ceramic;

// Six by nine cut-corner cells per wing. Thin parallel contacts, paired
// collector bars and a wider break between the three replaceable strings.
export function solarGlass() {
  return silicon ??= surface(288, 432, (data, i, x, y) => {
    const u = Math.abs(x % 48 - 24), v = Math.abs(y % 48 - 24);
    const edge = Math.max(u, v, (u + v + 7) / 2);
    const cell = (Math.floor(x / 48) * 5 + Math.floor(y / 48) * 3) % 7;
    const sheen = .5 + .5 * Math.cos((x - y * .52) * .021 + cell * .24);
    let r = 22 + 25 * sheen, g = 42 + 37 * sheen + cell, b = 80 + 50 * sheen + cell;
    if (edge > 22.5) {
      r = 103; g = 132; b = 156;
      if (edge > 23.5 || Math.abs(y % 144 - 72) > 70) { r = 13; g = 26; b = 43; }
    } else if (Math.abs(u - 10.5) < .6) {
      r = 131; g = 158; b = 181;
    } else if (y % 4 < 1) {
      r += 15; g += 17; b += 18;
    }
    // A thin deposit collects where the lower seal traps dust.
    const dust = Math.max(0, 1 - y / 15);
    data[i] = r + 42 * dust; data[i + 1] = g + 18 * dust; data[i + 2] = b;
  }, { metalness: .32, roughness: .24 });
}

// The colony colours carry a long-pointed ivory star above a rising planet.
// Keep the pattern independent of the folds so the reverse shows the same ink.
export function flagFabric() {
  return bunting ??= surface(360, 240, (data, i, x, y) => {
    const horizon = 71 - (x - 134) ** 2 * .00155;
    const dx = Math.abs(x - 145), dy = Math.abs(y - 150) * .95;
    const star = Math.max(dx, dy) + 2.45 * Math.min(dx, dy);
    let color = 0x1f375b;
    if (y < horizon) color = 0xc95934;
    if (Math.abs(y - horizon - 7) < 3 || star < 60 ||
        Math.abs(x - 234) + Math.abs(y - 176) * .72 < 11 ||
        Math.abs(x - 267) + Math.abs(y - 147) * .72 < 6 || x < 15) color = 0xf4e6c9;
    const hem = Math.min(x, 360 - x, y, 240 - y);
    const shade = hem < 7 ? .78 : 1;
    data[i] = (color >> 16) * shade;
    data[i + 1] = (color >> 8 & 255) * shade;
    data[i + 2] = (color & 255) * shade;
  }, { roughness: .92, side: T.DoubleSide });
}

// A heat-darkened tiled centre and four approach marks. Paint goes on the
// deck itself, keeping the touchdown surface clear of raised lines.
export function landingPaint() {
  if (ceramic) return ceramic;
  // Mirror a single quadrant to retain close-range markings at 1/4 the cost.
  ceramic = surface(256, 256, (data, i, x, y) => {
    const u = 256 - x, v = 256 - y;
    const a = Math.max(u, v), b = Math.min(u, v);
    const radius = Math.sqrt(a * a + b * b);
    const angle = Math.atan2(b, a);
    const joint = Math.min(Math.abs(radius - 129), Math.abs(radius - 229),
      radius < 129 ? Math.min(Math.abs(u % 52 - 26), Math.abs(v % 52 - 26))
        : Math.abs(Math.sin(angle * 8)) * radius / 8);
    const ivory = radius > 193 && radius < 203 && b > 24 ||
      b < 25 && Math.abs(a - b * .76 - 177) < 6 ||
      b < 5 && a > 46 && a < 74;
    const red = b < 17 && a > 207 && a < 227 || radius > 230 && b < 58;
    const anchor = Math.abs(radius - 216) < 3 && Math.abs(Math.cos(angle * 8)) < .11;
    const seam = radius < 129 ? Math.min(1, joint / 14) : 1;
    const base = 86 + Math.min(radius, 117) * .53 + 8 * seam - (radius > 229 ? 55 : 0);
    const darken = anchor || joint < 1 ? .43 : joint < 2 ? .8 : 1;
    data[i] = (ivory ? 237 : red ? 193 : base) * darken;
    data[i + 1] = (ivory ? 224 : red ? 79 : base - 4) * darken;
    data[i + 2] = (ivory ? 193 : red ? 42 : base - 9) * darken;
  }, { roughness: .76, metalness: .13 });
  ceramic.map.wrapS = ceramic.map.wrapT = T.MirroredRepeatWrapping;
  ceramic.map.repeat.set(2, 2);
  return ceramic;
}
