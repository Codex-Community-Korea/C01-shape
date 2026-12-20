import { DETAIL_SPAN } from '../core/constants.js';

// A bed has a resistant cap, then a softer undercut. The renderer uses
// the same height field in metres, including around the planet seam.
export const BED = 4.6;
const turn = 2 * Math.PI / DETAIL_SPAN;
export function bedHeight(x, y, z) {
  return y + 0.68 * Math.sin((3 * x - 2 * z) * turn)
           + 0.34 * Math.sin((5 * z + x) * turn)
           + 0.13 * Math.cos((11 * x + 9 * z) * turn)
           + 0.32 * Math.sin(0.935 * y + (2 * x + 3 * z) * turn);
}

// Stay inside the existing +/- 45 cm mesh envelope. The voxel map, ore
// anchors, flat build pads and ground collision are not displaced.
export function erodedWall(x, y, z, ny, layer, noise, normal, i) {
  const steep = 1 - Math.abs(ny);
  const scale = 0.45 * Math.min(1, Math.max(0, (steep - 0.2) / 0.45));
  if (layer > 3 || steep <= 0.26) return scale * noise;
  const h = bedHeight(x, y, z);
  const phase = h * (2 * Math.PI / BED) + 0.19 * noise;
  // Longer bays give each escarpment its own section. At a hard lip the
  // bed stands proud, then recedes into a steeper undercut.
  const basin = (7 * x - 9 * z) * turn;
  const bay = Math.sin(basin + 0.51 * Math.cos(phase));
  const frequency = (17 * x + 11 * z) * turn + 0.15 * y + 0.64 * noise + 1.26 * Math.sin(basin);
  const flute = Math.cos(frequency);
  const cut = Math.max(0, 1 - 2.5 * Math.abs(flute));
  const ledge = Math.sin(phase) + 0.29 * Math.sin(phase * 2);
  const influence = Math.min(1, (steep - 0.26) / 0.31);
  const shape = (0.51 + 0.12 * bay) * ledge + 0.33 * bay + 0.39 * noise - 0.38 * cut;
  // Approximate the slope of the two dominant folds. Project onto the
  // smooth tangent plane so lighting turns with the erosion, not the grid.
  // No neighbouring triangles are required, even at an unloaded chunk.
  if (normal) {
    const nx = normal[i], nz = normal[i + 2];
    const strength = influence * scale * .72;
    const ledgeSlope = (0.51 + 0.12 * bay) * (2 * Math.PI / BED)
                     * (Math.cos(phase) + 0.58 * Math.cos(phase * 2));
    const split = -0.95 * Math.sin(frequency) * Math.sign(flute) * Math.min(1, 5 * cut);
    const fold = 0.33 * Math.cos(basin + 0.51 * Math.cos(phase)) + 1.26 * Math.cos(basin) * split;
    const dx = strength * turn * (7 * fold + 17 * split);
    const dy = strength * (ledgeSlope + 0.15 * split);
    const dz = strength * turn * (-9 * fold + 11 * split);
    const k = 1 + dx * nx + dy * ny + dz * nz;
    const a = k * nx - dx, b = k * ny - dy, c = k * nz - dz;
    const w = 1 / Math.sqrt(a * a + b * b + c * c);
    normal[i] = w * a; normal[i + 1] = w * b; normal[i + 2] = w * c;
  }
  return scale * (noise + (Math.max(-1, Math.min(1, shape)) - noise) * influence);
}
