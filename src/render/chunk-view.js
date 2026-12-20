// A terrain chunk spans both the visible surface and underground cavities.
// The GPU bends it relative to the actual camera, not the player or chunk
// pivot. Filter only the current camera's colour and normal passes.
import { Box3, Frustum, Matrix4, Mesh, PCFShadowMap, Vector3 } from 'three';
import { G } from '../core/state.js';
import { bendBounds } from './curve.js';
import { canSplit, sortSphere, SpanClip, splitBounds, trimRange } from './chunk-ranges.js';

function bounds(geometry, split) {
  const {position, aSway} = geometry.attributes;
  const ranges = split ? splitBounds(geometry) : null;
  if (!ranges) geometry.computeBoundingBox();
  const box = geometry.boundingBox.clone();
  // Small plants and tree canopies share the wind shader in props.js.
  // Both possible bends are enclosed for the entire animation.
  let wind = 0;
  if (aSway) {
    let peak = ranges?.peak ?? 0;
    if (!ranges) for (let i=0; i<aSway.count; i++) peak = Math.max(peak, aSway.getX(i));
    wind = 1.5 * Math.max(peak, .76 * peak * peak);
    box.min.x -= .07 * wind; box.max.x += .07 * wind;
    box.min.z -= .05 * wind; box.max.z += .05 * wind;
  }
  return { box, wind, spans:ranges?.spans, position, version:position.version,
    aSway, swayVersion:aSway?.version, draw:null, clip:null };
}

// Ordinary chunks only translate, including at the two world seams. Avoid
// projecting all eight corners and use the same transform for their spans.
function isTranslation(m) {
  return m[0] === 1 && m[5] === 1 && m[10] === 1 && m[15] === 1 &&
    m[1] === 0 && m[2] === 0 && m[3] === 0 && m[4] === 0 && m[6] === 0 &&
    m[7] === 0 && m[8] === 0 && m[9] === 0 && m[11] === 0;
}

export class ChunkView {
  constructor() {
    this.cache = new WeakMap();
    this.hidden = [];
    this.trimmed = [];
    this.clip = new SpanClip();
    this.box = new Box3();
    this.matrix = new Matrix4();
    this.frustum = new Frustum();
    this.eye = new Vector3();
  }
  begin(scene, camera, chunks, view) {
    const live = chunks?.stream?.live ?? chunks?.chunks;
    const tier = G.renderTier, high = tier === 'high';
    if (!live || G.sky?.sun?.castShadow !== high ||
        scene.overrideMaterial || !camera.isPerspectiveCamera || camera.isArrayCamera) return;
    if (view && !high) {
      // SettlementView has already checked lights and collected the live transforms.
      if (view.scene !== scene) return;
    } else {
      if (!scene.matrixWorldAutoUpdate) return;
      if (high) {
        // Only the main colour and AO passes share this camera. With PCF,
        // receivers never contribute to shadow maps unless they also cast.
        const {post} = G;
        if (!view || post?.settlement !== view || post.chunkView !== this ||
            post.scenePass.camera !== camera || post.scenePass.overrideMaterial ||
            post.gtao.camera !== camera || post.renderer.xr?.isPresenting ||
            !post.renderer.shadowMap?.enabled || post.renderer.shadowMap.type !== PCFShadowMap ||
            !camera.matrixWorldAutoUpdate || chunks.root?.parent !== scene || !chunks.root.visible) return;
        // SettlementView skips high. Leave the renderer's scene walk intact.
        chunks.root.updateWorldMatrix(true, false);
      } else {
        for (const o of scene.children) if (o.isLight && o.visible && o.castShadow) return;
        scene.updateMatrixWorld();
      }
      camera.updateWorldMatrix(true, false);
      this.eye.setFromMatrixPosition(camera.matrixWorld);
      this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.frustum.setFromProjectionMatrix(this.matrix,camera.coordinateSystem,camera.reversedDepth);
      view = this;
    }
    const {box,cache} = this;
    if (!high) this.clip.begin(view);
    // Share one vertex allowance across both edges and every low-tier mesh.
    // Exhausting it keeps the remaining spans at their original granularity.
    this.clip.remaining = tier === 'low' ? 12 * 1024 : 0;
    // Bound both a single large buffer and the time spent warming the
    // high tier. Draw uncached meshes until their bounds are available.
    let remaining = 128 * 1024, deadline;
    for (const c of live) {
      if (!c.group?.visible || (high && c.group.parent !== chunks.root)) continue;
      if (high) c.group.updateWorldMatrix(false, false, true);
      for (const key in c.meshes) {
        const m = c.meshes[key];
        if (!m?.visible || (high && m.castShadow !== false)) continue;
        if (!m.isMesh || m.isInstancedMesh || m.children.length || !m.material || m.material.displacementMap) continue;
        if (high && (m.constructor !== Mesh || m.parent !== c.group ||
            m.material !== chunks.mats?.[key] || m.material?.userData?.curved !== true)) continue;
        const g=m.geometry, {position,aSway}=g.attributes;
        if (!position || g.morphAttributes.position?.length) continue;
        if (high && (!position.isBufferAttribute || (aSway && !aSway.isBufferAttribute))) continue;
        const split = !high && (key === 'terrain' || key === 'deco') &&
          m.parent === c.group && m.material === chunks.mats?.[key] &&
          m.material.userData?.curved === true && canSplit(m, g, position, aSway);
        let local = cache.get(g);
        // Rebuilds replace geometry. Reseating salvage only changes its
        // position attribute in place, with a new version on the same buffer.
        if (!local || (split && !local.spans) || local.position!==position || local.version!==position.version ||
            local.aSway!==aSway || local.swayVersion!==aSway?.version) {
          if (high) {
            const cost = position.count + (aSway?.count ?? 0);
            if (cost > remaining) continue;
            const now = performance.now();
            deadline ??= now + 1;
            if (now >= deadline) { remaining = 0; continue; }
            remaining -= cost;
          }
          local=bounds(g, split);
          cache.set(g,local);
        }
        if (high) m.updateWorldMatrix(false, false, true);
        const matrix = m.matrixWorld.elements;
        const translated = isTranslation(matrix);
        if (translated) {
          const { min, max } = local.box;
          box.min.set(min.x + matrix[12], min.y + matrix[13], min.z + matrix[14]);
          box.max.set(max.x + matrix[12], max.y + matrix[13], max.z + matrix[14]);
        } else box.copy(local.box).applyMatrix4(m.matrixWorld);
        bendBounds(box, view.eye, m.material.userData?.curved === true);
        if (!view.frustum.intersectsBox(box.expandByScalar(.08)) ||
            (split && translated && !trimRange(m, camera, local, view, box, this.trimmed, this.clip))) {
          this.hidden.push(m);
          m.visible=false;
        } else if (split && g.boundingSphere === null && g.boundingBox) sortSphere(g, local.spans);
      }
    }
  }
  end() {
    for (const draw of this.trimmed) draw.clear();
    this.trimmed.length=0;
    for (const mesh of this.hidden) mesh.visible=true;
    this.hidden.length=0;
  }
}
