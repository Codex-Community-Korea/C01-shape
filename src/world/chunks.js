// Chunk meshes on the GPU, placed at the wrapped image nearest to the camera every frame.
import * as THREE from 'three';
import { G } from '../core/state.js';
import { W, CS, NC, near, wdelta } from '../core/constants.js';
import { meshChunk } from './mesher.js';
import { meshSmooth } from './smooth.js';
import { bindSalvage, seatSalvage } from './salvage.js';
import { makeTerrainMaterial } from '../render/terrainmat.js';
import { buildProps, makeDecoMaterial } from '../render/props.js';
import { curveMaterial } from '../render/curve.js';
import { buildOutcrops } from '../render/outcrops.js';
import { studyOn } from '../study.js';

import { LOW_VIEW, SurfaceStream } from './stream.js';
import { finishSteps } from './terrain-work.js';
import { Horizon } from '../render/horizon.js';

const VIEW = 118;

export function makeTerrainMaterials(atlas) {
  const lightPatch = (shader) => {
    shader.uniforms.uBlockLight = terrainU.uBlockLight;
    shader.uniforms.uSkyMin = terrainU.uSkyMin;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aLight;\nvarying vec2 vLight;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvLight = aLight;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vLight;\nuniform vec3 uBlockLight;\nuniform float uSkyMin;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uBlockLight * pow(clamp(vLight.y, 0.0, 1.0), 1.7) * 1.5;')
      .replace('#include <lights_fragment_end>', 'irradiance *= mix(uSkyMin, 1.0, sqrt(clamp(vLight.x, 0.0, 1.0)));\n#include <lights_fragment_end>');
  };
  const common = { map: atlas.map, emissiveMap: atlas.emissiveMap, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 1.4, vertexColors: true, roughness: 0.93, metalness: 0.0 };
  const opaque = curveMaterial(new THREE.MeshStandardMaterial({ ...common }), lightPatch, 'terrain');
  const cutout = curveMaterial(new THREE.MeshStandardMaterial({ ...common, alphaTest: 0.5, side: THREE.DoubleSide }), lightPatch, 'terrain');
  const glass = curveMaterial(new THREE.MeshStandardMaterial({ ...common, transparent: true, depthWrite: false, roughness: 0.1, metalness: 0.2 }), lightPatch, 'terrain');
  return { opaque, cutout, glass };
}
export const terrainU = {
  uBlockLight: { value: new THREE.Color(1.0, 0.82, 0.62) },
  uSkyMin: { value: 0.24 },
};

export class ChunkRenderer {
  constructor(scene, world, atlas, terrainTex) {
    this.scene = scene; this.world = world; this.atlas = atlas;
    this.mats = makeTerrainMaterials(atlas);
    this.mats.terrain = makeTerrainMaterial(terrainTex);
    this.mats.deco = makeDecoMaterial();
    this.salvageChunks = new Set();
    this.pending = new Set();
    this.chunks = new Array(NC * NC).fill(null).map((_, k) => ({ k, cx: k % NC, cz: Math.floor(k / NC), group: null, meshes: {} }));
    this.root = new THREE.Group(); scene.add(this.root);
    if (W > 288) {
      this.stream = new SurfaceStream(this);
      this.horizon = new Horizon(scene,world);
    }
  }
  buildGeo(d) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(d.col, 3));
    g.setAttribute('aLight', new THREE.BufferAttribute(d.lit, 2));
    g.setIndex(new THREE.BufferAttribute(d.idx, 1));
    return g;
  }
  buildSmooth(d) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(d.mat, 3));
    if (G.renderTier === 'low') {
      // Keep exact Float32 contact positions and triangle IDs. Only the
      // solid batch has unit-range sky/block/AO (foliage also stores tags).
      const normals = new Int16Array(d.nor.length);
      const light = new Uint8ClampedArray(d.lit.length);
      for (let i=0; i<normals.length; i++) {
        normals[i] = Math.round(d.nor[i]*32767);
        light[i] = d.lit[i]*255;
      }
      g.setAttribute('normal', new THREE.BufferAttribute(normals, 3, true));
      g.setAttribute('aLit', new THREE.BufferAttribute(new Uint8Array(light.buffer), 3, true));
    } else {
      g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
      g.setAttribute('aLit', new THREE.BufferAttribute(d.lit, 3));
    }
    return g;
  }
  buildDeco(d) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(d.col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(d.gl, 1));
    g.setAttribute('aSway', new THREE.BufferAttribute(d.sw, 1));
    g.setAttribute('aLit', new THREE.BufferAttribute(d.lit, 3, d.lit instanceof Uint8Array));
    d.shoots?.bind(g);
    return g;
  }
  // The generated planet has no contact props outside the wreckage. A saved
  // world may have lamps or moved salvage anywhere, so prepare it in full.
  startup(fx, fz, fromSave) {
    // Five rings cover the full 50 m opening in the horizon mesh even from a
    // chunk corner. Let the stream finish the outer band during entry.
    if (this.stream) return this.stream.start(fx, fz, !fromSave && (G.renderTier ?? G.settings.quality) === 'low' ? 5 : 6);
    if (fromSave || W <= 2 * VIEW) return this.chunks;
    const first = [], later = [];
    for (const c of this.chunks) {
      // Stable group order also keeps transparent surfaces in the same order.
      c.group = new THREE.Group();
      c.group.visible = false;
      this.root.add(c.group);
      const dx = wdelta((c.cx + .5) * CS, fx), dz = wdelta((c.cz + .5) * CS, fz);
      const distance = Math.hypot(dx, dz);
      if (distance < VIEW + CS / 2) first.push(c);
      else later.push({ k:c.k, distance });
    }
    for (const { k } of later.sort((a,b) => a.distance - b.distance)) this.pending.add(k);
    return first;
  }
  // Process at most one hidden mesh per idle callback, nearest first.
  warmRemaining() {
    if (!this.pending.size) return;
    const next = () => {
      if (!this.pending.size) return;
      if (window.requestIdleCallback) window.requestIdleCallback(step, { timeout:250 });
      else requestAnimationFrame(step);
    };
    const step = deadline => {
      if (!this.pending.size) return;
      if (!deadline.timeRemaining || deadline.didTimeout || deadline.timeRemaining() > 5)
        this.rebuild(this.pending.values().next().value);
      next();
    };
    next();
  }
  rebuild(k) {
    this.pending.delete(k);
    const c = this.chunks[k];
    this.stream?.live.add(c);
    const res = meshChunk(this.world, this.atlas.uv, c.cx, c.cz);
    const ground = meshSmooth(this.world, c.cx, c.cz);
    const props = buildProps(this.world, c.cx, c.cz, ground, true);
    if (c.outcrops) {
      c.group.remove(c.outcrops);
      for (const mesh of c.outcrops.children) mesh.dispose();
      c.outcrops = null;
    }
    c.spots = props.outcrops;
    if (c.contacts) for (const key of c.contacts.keys()) this.world.propContacts.delete(key);
    c.contacts=props.contacts;
    for (const [key,entry] of c.contacts) this.world.propContacts.set(key,entry);
    res.terrain = props.terrain;
    res.deco = props.deco;
    if (!c.group) { c.group = new THREE.Group(); this.root.add(c.group); }
    for (const kind of ['terrain', 'deco', 'opaque', 'cutout', 'glass']) {
      const m = c.meshes[kind];
      if (m) { m.geometry.dispose(); c.group.remove(m); c.meshes[kind] = null; }
      if (res[kind]) {
        const mesh = new THREE.Mesh(kind === 'terrain' ? this.buildSmooth(res[kind]) : kind === 'deco' ? this.buildDeco(res[kind]) : this.buildGeo(res[kind]), this.mats[kind]);
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        mesh.castShadow = kind !== 'glass';
        if (kind === 'glass') mesh.renderOrder = 2;
        c.group.add(mesh); c.meshes[kind] = mesh;
      }
    }
    bindSalvage(c, props, ground?.count || 0);
    if (c.salvage) this.salvageChunks.add(c);
    else this.salvageChunks.delete(c);
  }
  seatScrap(scatter) {
    for (const c of this.salvageChunks) seatSalvage(this, c, scatter);
  }
  *rebuildSteps(list) {
    for (let i = 0; i < list.length; i++) {
      this.rebuild(list[i].k);
      yield (i + 1) / list.length;
    }
  }
  *resetSteps(x,z) {
    this.horizon?.invalidate();
    yield* this.rebuildSteps(this.stream ? this.stream.start(x,z) : this.chunks);
    if (!this.stream) { this.world.dirty.clear(); this.world.growthDirty?.clear(); }
  }
  reset(x,z) { finishSteps(this.resetSteps(x,z)); }
  buildAll(onProgress) {
    if (this.stream) return this.reset(96,96);
    for (let k = 0; k < this.chunks.length; k++) { this.rebuild(k); if (onProgress) onProgress(k / this.chunks.length); }
    this.world.dirty.clear();
    this.world.growthDirty?.clear();
  }
  // Keep interactive edits nearest-first. Only spread passive work in a
  // live frame, never when a load or a chapter asks for the entire batch.
  flush(fx, fz, budget = 4, growthBudget = budget) {
    const { dirty, growthDirty: growth } = this.world;
    if (this.stream && dirty.size) {
      // Beds and the coarse landscape can use the final heights immediately.
      // The remaining frames only build nearby detailed meshes.
      const version = this.world.editVersion;
      if (version == null || this.horizonVersion !== version) {
        this.horizon.invalidate(dirty);
        this.horizonVersion = version;
      }
      for (const k of dirty) if (!this.stream.live.has(this.chunks[k])) {
        dirty.delete(k);
        growth?.delete(k);
      }
    }
    if (!dirty.size) return;
    this.edited = true;
    const list = [...dirty];
    const paceGrowth = growthBudget < budget && growth?.size > 0;
    if (paceGrowth) {
      // A typical bed spans 4–9 chunks. Catch up on wider lighting
      // changes or consecutive pulses at very low frame rates.
      const urgent = list.length - growth.size;
      budget = Math.min(budget, Math.max(urgent, growthBudget, Math.ceil(growth.size / 10)));
    }
    if (list.length > budget) {
      list.sort((a, b) => {
        if (paceGrowth && growth.has(a) !== growth.has(b)) return growth.has(a) ? 1 : -1;
        const ca = this.chunks[a], cb = this.chunks[b];
        const da = Math.abs(wdelta(ca.cx * CS + 8, fx)) + Math.abs(wdelta(ca.cz * CS + 8, fz));
        const db = Math.abs(wdelta(cb.cx * CS + 8, fx)) + Math.abs(wdelta(cb.cz * CS + 8, fz));
        return da - db;
      });
    }
    for (let i = 0; i < Math.min(budget, list.length); i++) {
      dirty.delete(list[i]);
      growth?.delete(list[i]);
      this.rebuild(list[i]);
    }
  }
  // position every chunk at the image nearest to the focus point
  place(fx, fz, viewDist = VIEW, shadowDist = 44) {
    if (this.stream) {
      const playing = G.mode === 'play';
      const low = playing && G.renderTier === 'low' && !G.photoCam && !G.filmMode && !G.testSettlement?.shot;
      if (low) viewDist = Math.min(viewDist, LOW_VIEW);
      this.stream.tick(fx,fz,playing && G.expedition?.riding,low,this.edited);
      this.edited = false;
      this.horizon.update(fx,fz);
    }
    const showOutcrops = studyOn();
    // On the large map skip distant corners hidden by the horizon.
    // Keep half a chunk diagonal beyond the normal surface fog.
    const radius = Math.min(viewDist, Math.max(110, (this.scene.fog?.far ?? 0) + CS * Math.SQRT1_2));
    for (const c of this.stream?.live ?? this.chunks) {
      if (!c.group) continue;
      const x = near(c.cx * CS + CS / 2, fx) - CS / 2, z = near(c.cz * CS + CS / 2, fz) - CS / 2;
      c.group.position.set(x, 0, z);
      const dx = Math.abs(x + CS / 2 - fx), dz = Math.abs(z + CS / 2 - fz);
      const d = Math.max(dx, dz);
      c.group.visible = d < viewDist && (W <= 2 * viewDist || dx * dx + dz * dz < radius * radius);
      // A camera cut or teleport may outrun idle work. Resolve every visible
      // mesh before this frame is rendered, independent of the edit budget.
      if (c.group.visible && this.pending.has(c.k)) this.rebuild(c.k);
      const nearby = showOutcrops && d < 24 && c.spots?.size > 0;
      if (nearby && !c.outcrops) {
        c.outcrops = buildOutcrops(c.spots);
        c.group.add(c.outcrops);
      }
      if (c.outcrops) c.outcrops.visible = nearby;
      const sh = d < shadowDist;
      for (const kind in c.meshes) { const m = c.meshes[kind]; if (m) m.castShadow = sh && kind !== 'glass'; }
    }
  }
}
export { W };
