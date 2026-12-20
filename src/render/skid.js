import * as T from 'three';
import { G } from '../core/state.js';
import { near, clamp, wdist } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { hash2 } from '../core/noise.js';
import { touchdown, HIT, STOP } from '../game/touchdown.js';
import { curveMaterial } from './curve.js';
import { resetPrints, printDebris } from './contact-shadow.js';
import { terrainU } from './terrainmat.js';
import { ENGINE, ImpactBed } from './impact.js';
import { surfaceY } from './scatter.js';
import { wornMetal, shardGeometry, serviceGeometry, ejectaMesh } from './wreckage.js';

const UP = new T.Vector3(0, 1, 0);
const SOIL = new Set([B.REGOLITH, B.SAND, B.DARKSAND, B.BASALT]);
const PAINT = [0xae3627, 0x8b4d36, 0x686064, 0x50403d, 0xbda78b];
const STONE = [0x9d5b3b, 0xad6542, 0x6a392e, 0x854839];

export class Skid {
  constructor(scene) {
    const metal = curveMaterial(new T.MeshStandardMaterial({
      roughness: .57, metalness: .48, vertexColors: true,
    }), wornMetal, 'skid-metal');
    this.mesh = new T.InstancedMesh(shardGeometry(), metal, 36);
    this.panels = new T.InstancedMesh(serviceGeometry(), metal, 2);
    this.stones = ejectaMesh();
    this.mesh.name = 'Impact fragments';
    this.panels.name = 'Buried service panels';
    this.stones.name = 'Displaced rock';
    this.batches = [this.mesh, this.panels, this.stones];
    this.object = new T.Object3D();
    this.tilt = new T.Quaternion();
    this.normal = new T.Vector3();
    this.color = new T.Color();
    this.bed = new ImpactBed();
    for (const mesh of this.batches) {
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.count = 0;
      mesh.setColorAt(0, this.color);
      scene.add(mesh);
    }
    this.invalidate = () => { this.dirty = true; };
  }

  update() {
    const w = G.buildings.get('wreck'), p = G.player.p, world = G.world;
    const landing = G.cine?.cur?.kind === 'intro' ? G.cine.cur : null;
    const report = landing?.report ?? G.flight;
    const progress = landing ? 1 - clamp((STOP - landing.t) / (STOP - HIT), 0, 1) ** 2 : 1;
    if (this.world !== world) {
      if (this.world) this.world.listeners = this.world.listeners.filter(fn => fn !== this.invalidate);
      this.world = world;
      world.listeners.push(this.invalidate);
      this.dirty = true;
    }
    if (!this.axis || this.last !== report) {
      this.last = report;
      this.axis = touchdown(report);
      this.dirty = true;
    }
    const changed = this.bed.update(G.chunks, w, this.axis, progress);
    const { dx, dz, side } = this.axis;
    terrainU.uSkid.value.set(dx, dz, side, w ? progress : 0);
    if (w) terrainU.uStop.value.set(w.cx, w.y + 1, w.cz);
    const visible = !!w && progress > 0 && wdist(w.cx, w.cz, p.x, p.z) < 52;
    for (const mesh of this.batches) {
      mesh.visible = visible;
      if (visible) mesh.position.set(near(w.cx, p.x), w.y + 1, near(w.cz, p.z));
    }
    // A distant or removed wreck must not leave isolated contact marks.
    terrainU.uPrintStrength.value = visible ? 1 : 0;
    this.dirty ||= changed;
    if (!visible || !this.dirty) return;
    this.dirty = false;
    const chunks = this.bed.patches.filter(p => p.geometry)
      .map(p => G.scatter.surfaceChunk(p.geometry, p.x, p.z));
    for (const mesh of this.batches) mesh.count = 0;
    resetPrints();
    const heading = -Math.atan2(dz, dx);
    const place = (mesh, s, cross, size, height, width, pitch, yaw, roll, sink, tint) => {
      if (1 - s > progress) return;
      const x = ENGINE + dx * s, z = dz * s + side * cross;
      const X = w.cx + x, Z = w.cz + z;
      const y = world.groundY(X, Z);
      if (y !== w.y || !SOIL.has(world.get(Math.floor(X), y, Math.floor(Z)))) return;
      const slope = {};
      const h = surfaceY(chunks, X, Z, y + 1, slope);
      if (!Number.isFinite(h) || Math.abs(h - y - 1) > .43) return;
      const o = this.object;
      o.position.set(x, h - w.y - 1 - sink, z);
      o.rotation.set(pitch, heading + yaw, roll, 'YXZ');
      this.normal.set(-slope.dx, 1, -slope.dz).normalize();
      o.quaternion.premultiply(this.tilt.setFromUnitVectors(UP, this.normal));
      o.scale.set(size, height, width);
      o.updateMatrix();
      // Align the soft contact patch with the actual landed fragment.
      const panel = mesh === this.panels, stone = mesh === this.stones;
      printDebris(x,z,heading+yaw, size*(panel ? 1.06 : .87),
        width*(panel ? .61 : stone ? .82 : .57),panel ? .89 : .68);
      mesh.setMatrixAt(mesh.count, o.matrix);
      mesh.setColorAt(mesh.count++, this.color.setHex(tint));
    };
    // Two large remnants alongside the failed wing. Keep the repair side open.
    // Anchor the near panel at the aft edge of the hull footprint. A fixed
    // fraction of the run can put it inside the barrier on a short landing.
    const aft = (w.w * .5 - .25 - ENGINE) / dx;
    place(this.panels, aft, 2.72, 1.25, 1, 1, .36 * side, .39 * side, -.18, .035, 0xffffff);
    place(this.panels, .87, 2.14, .67, .8, .87, -.32 * side, .58 * side, -.32, .043, 0xd6bfaa);
    for (let i = 0; i < this.mesh.instanceMatrix.count; i++) {
      const r = n => hash2(i, n, 162);
      // Long shavings stay aligned with the gouge. Lighter scraps tumble
      // outwards and gather behind the two broken service panels.
      const s = i % 3 === 0 ? .06 + .96 * r(7) : (i % 2 ? .87 : aft) + .24 * (r(7) - .5);
      const spread = r(3) ** 2;
      const cross = i % 6 === 0 ? -1.14 - spread : 1.92 + (1.04 + s) * spread;
      const size = .14 + .67 * r(2) ** 2 * (1 - .41 * spread);
      place(this.mesh, s, cross, size, .19 + size, size * (.37 + .75 * r(5)),
        .17 + r(1) * .63, (r(4) - .5) * (.79 + 2.5 * spread), (r(8) - .5) * .73,
        size * .032, PAINT[i % PAINT.length]);
    }
    // Larger clods at the first strike and on the outside lip. Fine chips
    // spread farther out. The trailing shoulder has a lighter scatter.
    for (let i = 0; i < this.stones.instanceMatrix.count; i++) {
      const r = n => hash2(i, n, 385);
      const s = i % 3 ? .02 + r(1) : .84 + .27 * r(1);
      const spread = r(2) ** 2;
      const cross = i % 5 ? 2.11 + spread * 1.22 : -1.11 - spread * .85;
      const size = .042 + (.125 + .18 * s) * r(3) ** 2 * (1 - .44 * spread);
      place(this.stones, s, cross, size, size * (.43 + .53 * r(5)), size * (.51 + .42 * r(9)),
        .24 * r(6), 6.28 * r(7), -.36 * r(8), size * .09,
        Math.abs(cross) < 1.5 ? 0x563636 : STONE[i % 4]);
    }
    for (const mesh of this.batches) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }
}
