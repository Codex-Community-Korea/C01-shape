import { planet } from './world-size.js';

export const PHYSICS_STEP = 1 / 120;
export const MIN_POWER = .3; // Backup power starts essential machinery at this exact ratio.
// World size and shared helpers. The world wraps around in X and Z: walk straight and you come home.
export const W = planet.width;          // world width/depth in blocks (wraps)
export const H = 64;           // world height
export const CS = 16;          // chunk size (x/z)
export const NC = W / CS;      // chunks per axis
export const SEED = 1729;

export const GRAVITY = 13.5;   // low "Mars" gravity, floaty jumps
export const JUMP_V = 7.2;
export const WALK = 4.6;
export const SPRINT = 7.4;
export const REACH = 6.5;

export const DAY_LENGTH = 360; // seconds per full day
export const CURVE = W > 288 ? 0.00115 : 0.0042;   // planet curvature amount (visual)

// Repeat the original metre-scale detail evenly across the larger grids.
export const DETAIL_SPAN = W > 288 ? 192 : W;
// Match Float32 sub-millimetre precision at both ends of a 1536 m wrap.
export const surfaceCoord = v => W > 288 ? Math.round(v * 8192) / 8192 : v;
export const HALF = W / 2;
export const wrapi = (v) => ((v % W) + W) % W;
export const wrapf = (v) => ((v % W) + W) % W;
// shortest signed difference a - b on the torus
export function wdelta(a, b) {
  let d = (a - b) % W;
  if (d > HALF) d -= W; else if (d < -HALF) d += W;
  return d;
}
export function wdist2(ax, az, bx, bz) {
  const dx = wdelta(ax, bx), dz = wdelta(az, bz);
  return dx * dx + dz * dz;
}
export function wdist(ax, az, bx, bz) { return Math.sqrt(wdist2(ax, az, bx, bz)); }
// Bring a wrapped coordinate next to a reference (for rendering relative to the camera/player)
export const near = (v, ref) => ref + wdelta(v, ref);

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
