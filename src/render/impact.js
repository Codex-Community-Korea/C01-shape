import { CS, NC, clamp, wdelta, wrapi } from '../core/constants.js';
import { cut } from '../cuts.js';

// Local X runs from the stopped engines to the first strike. Positive Z is
// always the damaged wing, even when the pilot comes down on the other side.
export const ENGINE = 2.8;
const smooth = v => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};
const bell = x => Math.exp(-x * x);

export function relief(x, z, axis, progress) {
  const s = (x - ENGINE) / axis.dx;
  const sweep = smooth((s + progress - 1 + .16) / .18) * smooth((1.22 - s) / .3)
    * smooth(progress / .09);
  if (!sweep) return 0;
  const cross = (z - s * axis.dz) * axis.side;
  const wobble = .12 * Math.sin(x * 2.1) + .06 * Math.cos(x * 4.7);
  const wing = cross - 1.55 - wobble;
  const dirt = .83 + .16 * Math.sin(x * 3.2 + cross) + .11 * Math.cos(5.4 * cross - x);
  const berm = .158 * bell((wing - .92) / .65) + .086 * bell((cross + 1.18) / .55);
  const groove = .145 * bell(wing / .57) + .095 * bell(cross / .76);
  if(cut(2)){
    // The damaged wing ploughs a deep furrow. Two narrower tracks follow
    // the belly, with a broken ridge of displaced soil alongside each one.
    const runners=Math.abs(cross+.19-wobble*.5)-.62;
    const ridges=.092*bell((runners-.34)/.3)-.112*bell(runners/.23);
    return sweep*clamp(1.57*berm*dirt-1.48*groove+ridges,-.29,.31);
  }
  return sweep * (berm * dirt - groove);
}

// Only adjust render vertices. Cache their original values so a second
// landing, a rebuilt chunk or a replay never accumulates deformation.
function collect(geometry, ox, oz, wreck) {
  if (!geometry) return [];
  const { position, normal, aMat } = geometry.attributes;
  const points = [];
  for (let i = 0; i < position.count; i++) {
    const x = wdelta(ox + position.getX(i), wreck.cx);
    const z = wdelta(oz + position.getZ(i), wreck.cz);
    const y = position.getY(i);
    if (x < .5 || x > 16 || Math.abs(z) > 7 || Math.abs(y - wreck.y - 1) > .4) continue;
    // Surface Nets stores the three layer indices at every triangle corner.
    if (aMat.array[3 * i + i % 3] > 3 || normal.getY(i) < .8) continue;
    points.push({ i, x, y, z, nx: normal.getX(i), ny: normal.getY(i), nz: normal.getZ(i) });
  }
  return points;
}

function sculpt(patch, axis, progress) {
  if (!patch.points.length) return;
  const { position, normal } = patch.geometry.attributes;
  for (const { i, x, y, z, nx, ny, nz } of patch.points) {
    const h = progress ? relief(x, z, axis, progress) : 0;
    position.setY(i, y + h);
    if (!h) {
      normal.setXYZ(i, nx, ny, nz);
      continue;
    }
    const dx = (relief(x + .2, z, axis, progress) - relief(x - .2, z, axis, progress)) / .4;
    const dz = (relief(x, z + .2, axis, progress) - relief(x, z - .2, axis, progress)) / .4;
    const length = Math.hypot(nx - dx, ny, nz - dz);
    normal.setXYZ(i, (nx - dx) / length, ny / length, (nz - dz) / length);
  }
  position.needsUpdate = normal.needsUpdate = true;
}

export class ImpactBed {
  patches = [];

  update(renderer, wreck, axis, progress) {
    if (this.wreck !== wreck || this.renderer !== renderer) {
      for (const patch of this.patches) sculpt(patch, null, 0);
      this.patches = [];
      this.wreck = wreck;
      this.renderer = renderer;
      if (!wreck || !renderer) return false;
      for (let z = Math.floor((wreck.cz - 9) / CS); z <= Math.floor((wreck.cz + 9) / CS); z++) {
        for (let x = Math.floor((wreck.cx - 2) / CS); x <= Math.floor((wreck.cx + 18) / CS); x++) {
          const key = wrapi(z * CS) / CS * NC + wrapi(x * CS) / CS;
          this.patches.push({ chunk: renderer.chunks[key], x: x * CS, z: z * CS, points: [] });
        }
      }
    }
    const moved = progress !== this.progress || axis !== this.axis;
    this.progress = progress;
    this.axis = axis;
    let changed = false;
    for (const patch of this.patches) {
      const geometry = patch.chunk.meshes.terrain?.geometry;
      if (geometry !== patch.geometry) {
        patch.geometry = geometry;
        patch.points = collect(geometry, patch.x, patch.z, wreck);
      } else if (!moved) continue;
      sculpt(patch, axis, progress);
      changed = true;
    }
    return changed;
  }
}
