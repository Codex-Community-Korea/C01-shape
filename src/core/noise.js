// Seeded RNG and periodic gradient noise (tiles seamlessly on the torus world).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, z, seed = 0) {
  let h = (x * 374761393 + z * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function hash3(x, y, z, seed = 0) {
  let h = (x * 374761393 + y * 1442695041 + z * 668265263 + seed * 2654435761) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

// 2D periodic perlin. (x,z) in lattice units, period p (integer lattice cells).
export function pnoise2(x, z, p, seed = 0, gradients) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const g = (ix, iz, dx, dz) => {
    const i = ((ix % p) + p) % p, j = ((iz % p) + p) % p;
    if (gradients) {
      const k = 2 * (j * p + i);
      return gradients[k] * dx + gradients[k + 1] * dz;
    }
    const a = hash2(i, j, seed) * Math.PI * 2;
    return Math.cos(a) * dx + Math.sin(a) * dz;
  };
  const u = fade(xf), v = fade(zf);
  const n00 = g(xi, zi, xf, zf), n10 = g(xi + 1, zi, xf - 1, zf);
  const n01 = g(xi, zi + 1, xf, zf - 1), n11 = g(xi + 1, zi + 1, xf - 1, zf - 1);
  const x1 = n00 + (n10 - n00) * u, x2 = n01 + (n11 - n01) * u;
  return (x1 + (x2 - x1) * v) * 1.414;
}

// fBm over a world of width `size`, base cells across the world `cells` (doubles each octave)
export function fbm2(wx, wz, size, cells, octaves, seed = 0, gain = 0.5, tables) {
  let amp = 1, sum = 0, norm = 0, c = cells;
  for (let o = 0; o < octaves; o++) {
    sum += amp * pnoise2((wx / size) * c, (wz / size) * c, c, seed + o * 101, tables?.[o]);
    norm += amp; amp *= gain; c *= 2;
  }
  return sum / norm;
}

// The survey reuses a small periodic lattice for every metre of each octave.
// Keep both trigonometric components at full precision for identical terrain.
export function surveyNoise2(size, cells, octaves, seed) {
  const tables = Array.from({ length: octaves }, (_, o) => {
    const p = cells * 2 ** o, gradients = new Float64Array(2 * p * p);
    let k = 0;
    for (let j = 0; j < p; j++) for (let i = 0; i < p; i++) {
      const a = hash2(i, j, seed + o * 101) * Math.PI * 2;
      gradients[k++] = Math.cos(a);
      gradients[k++] = Math.sin(a);
    }
    return gradients;
  });
  return (x, z) => fbm2(x, z, size, cells, octaves, seed, .5, tables);
}

// 3D noise periodic in x and z (y unbounded) — used for caves
const G3 = [];
for (let i = 0; i < 12; i++) {
  const v = [[1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],[1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]][i];
  G3.push(v);
}
// Cache the fixed gradients for a bounded volume. The extra row and
// column contain the wrapped edge, so adjacent voxels use the same eight
// gradients without recomputing their hashes for every sample.
export function volumeNoise3(p, height, seed) {
  const stride = p + 1, levels = Math.ceil(height);
  const table = new Int8Array(3 * stride * stride * (levels + 1));
  let i = 0;
  for (let y = 0; y <= levels; y++) {
    for (let z = 0; z <= p; z++) for (let x = 0; x <= p; x++) {
      const g = G3[Math.floor(hash3(x % p, y, z % p, seed) * 12)];
      table[i++] = g[0]; table[i++] = g[1]; table[i++] = g[2];
    }
  }
  const dot = (k, x, y, z) => table[k] * x + table[k+1] * y + table[k+2] * z;
  const mix = (a, b, t) => a + (b - a) * t;
  const row = 3 * stride, layer = row * stride;
  return (x, y, z) => {
    if (x < 0 || x >= p || z < 0 || z >= p || y < 0 || y >= levels) return pnoise3(x,y,z,p,seed);
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const k = iy * layer + iz * row + 3 * ix;
    const m = k + row;
    const dx = x - ix, dy = y - iy, dz = z - iz;
    const u = fade(dx), v = fade(dy), w = fade(dz);
    return mix(
      mix(mix(dot(k, dx, dy, dz), dot(k+3, dx-1, dy, dz), u),
          mix(dot(k+layer, dx, dy-1, dz), dot(k+layer+3, dx-1, dy-1, dz), u), v),
      mix(mix(dot(m, dx, dy, dz-1), dot(m+3, dx-1, dy, dz-1), u),
          mix(dot(m+layer, dx, dy-1, dz-1), dot(m+layer+3, dx-1, dy-1, dz-1), u), v),
      w);
  };
}

export function pnoise3(x, y, z, p, seed = 0, table = null) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const g = (ix, iy, iz, dx, dy, dz) => {
    const grad = table ? table[(iy * (p + 1) + iz) * (p + 1) + ix]
      : Math.floor(hash3(((ix % p) + p) % p, iy, ((iz % p) + p) % p, seed) * 12);
    const gg = G3[grad];
    return gg[0] * dx + gg[1] * dy + gg[2] * dz;
  };
  const u = fade(xf), v = fade(yf), w = fade(zf);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(g(xi, yi, zi, xf, yf, zf), g(xi + 1, yi, zi, xf - 1, yf, zf), u),
      l(g(xi, yi + 1, zi, xf, yf - 1, zf), g(xi + 1, yi + 1, zi, xf - 1, yf - 1, zf), u), v),
    l(l(g(xi, yi, zi + 1, xf, yf, zf - 1), g(xi + 1, yi, zi + 1, xf - 1, yf, zf - 1), u),
      l(g(xi, yi + 1, zi + 1, xf, yf - 1, zf - 1), g(xi + 1, yi + 1, zi + 1, xf - 1, yf - 1, zf - 1), u), v),
    w);
}
