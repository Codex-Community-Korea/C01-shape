import { Box3, Frustum, Matrix4, Mesh, Vector3 } from 'three';
import { G } from '../core/state.js';
import { bendBounds } from './curve.js';
import { buildingDetail } from './models.js';
import { roverDetail } from './rover.js';
import { SettlementBatches } from './settlement-batches.js';

// Fracture cuts and seat draw ranges only remove triangles. A custom
// vertex shader or render callback could move them beyond the hull.
function rigidHullPart(o) {
  return o.constructor === Mesh && (o.material.isMeshStandardMaterial || o.material.isMeshBasicMaterial) &&
    o.onBeforeRender === Mesh.prototype.onBeforeRender && o.onAfterRender === Mesh.prototype.onAfterRender;
}

// Buildings and suits disable ordinary mesh culling because their vertices
// bend below the flat terrain bounds. Limit the visibility change to the
// colour pass. Animation, interactions and contact sampling see the full model.
export class SettlementView {
  constructor() {
    this.hidden = [];
    this.parts = [];
    this.swaps = [];
    this.batches = new SettlementBatches();
    this.frustum = new Frustum();
    this.matrix = new Matrix4();
    this.eye = new Vector3();
    this.box = new Box3();
    const centre = new Vector3(), half = new Vector3();
    this.extend = o => {
      if (o === this.beam && !o.castShadow) return;
      // A future local light, billboard or skinned attachment may affect
      // pixels beyond the current rigid meshes. Leave that assembly intact.
      if (o.isLight || o.isSprite || o.isSkinnedMesh || o.isInstancedMesh ||
          o.isPoints || o.isLine || o.material?.displacementMap ||
          o.geometry?.morphAttributes?.position?.length) {
        this.uncertain = true;
        if (o.isLight && o.castShadow) this.shadowed = true;
        return;
      }
      if (!o.geometry) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      this.parts.push(o);
      if (!o.material?.userData?.curved) this.curved = false;
      // Transform the centre and project the three half axes. This gives
      // the same AABB as transforming all eight corners of the local box.
      const bounds = o.geometry.boundingBox, m = o.matrixWorld.elements;
      bounds.getCenter(centre).applyMatrix4(o.matrixWorld);
      bounds.getSize(half).multiplyScalar(.5);
      const x = Math.abs(m[0])*half.x + Math.abs(m[4])*half.y + Math.abs(m[8])*half.z;
      const y = Math.abs(m[1])*half.x + Math.abs(m[5])*half.y + Math.abs(m[9])*half.z;
      const z = Math.abs(m[2])*half.x + Math.abs(m[6])*half.y + Math.abs(m[10])*half.z;
      this.box.min.min(half.set(centre.x-x, centre.y-y, centre.z-z));
      this.box.max.max(half.set(centre.x+x, centre.y+y, centre.z+z));
    };
  }

  begin(scene, camera, height = 0) {
    // Off-camera occluders can cast shadows into the frame. Keep the
    // complete scene on the shadowed profile, including the AO pass.
    if (!scene.matrixWorldAutoUpdate || !G.buildings?.list || G.renderTier === 'high' || G.sky?.sun?.castShadow !== false ||
        !camera.isPerspectiveCamera || camera.isArrayCamera) return;
    for (const light of scene.children) if (light.isLight && light.visible && light.castShadow) return;
    // Do the renderer's normal matrix walk here once. Culling, instance
    // placement and the colour pass all need the same transforms.
    scene.updateMatrixWorld();
    this.shadowed = false;
    this.scene = scene;
    scene.matrixWorldAutoUpdate = false;
    camera.updateWorldMatrix(true, false);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix, camera.coordinateSystem, camera.reversedDepth);
    const focal = G.renderTier === 'low' ? height * camera.projectionMatrix.elements[5] * .5 : 0;
    for (const b of G.buildings.list) {
      if (b.type === 'wreck') this.checkWreck(scene, camera, b.model);
      else if (b.type !== 'launchpad') this.check(scene, b.model.group, null, focal);
      if (b.bubble) this.check(scene, b.bubble);
    }
    for (const resident of G.entities?.colonists ?? []) this.check(scene, resident.model.group);
    for (const animal of G.wildlife?.animals ?? []) {
      if (animal.active) animal.view.cull(this);
    }
    const rover = G.expedition;
    if (rover?.model?.group) {
      this.check(scene, rover.model.group, rover.model.beam, focal);
      for (const site of rover.sites ?? []) this.check(scene, site.mesh);
      for (const relay of rover.relays ?? []) this.check(scene, relay.mesh);
      if (rover.dock) this.check(scene, rover.dock.mesh);
      if (rover.surveyBeacon) this.check(scene, rover.surveyBeacon);
    }
    // A nested shadow light (including the rover beam) can need casters
    // outside the camera frustum. Restore all original meshes for that pass.
    if (this.shadowed) this.end();
    else this.batches.begin(scene);
  }

  bounds(scene, root, beam = null) {
    if (!root.visible || root.parent !== scene) return;
    this.beam = beam;
    this.parts.length = 0;
    // Recompute from the current hinges and joints, including fully raised
    // solar panels, rotating machinery, construction scales and the roof.
    this.uncertain = false;
    this.curved = true;
    const box = this.box.makeEmpty();
    root.traverseVisible(this.extend);
    if (this.uncertain || box.isEmpty()) return;
    return bendBounds(box, this.eye, this.curved).expandByScalar(.08);
  }

  checkWreck(scene, camera, { group, parts, clip }) {
    // During descent and launch the rig moves to a separate flight group.
    // Grounded, include the live canopy, service collars and rally equipment.
    // Fire particles and the walking pilot have independent scene roots.
    const { post } = G, rig = clip?.frame, body = parts?.body;
    if (!rig || rig !== G.recovery?.rig || rig.parent !== body || body?.parent !== group ||
        scene !== G.scene || camera !== G.camera || camera.parent || !camera.matrixWorldAutoUpdate ||
        post?.settlement !== this || post.scenePass.camera !== camera || post.scenePass.overrideMaterial ||
        scene.overrideMaterial || post.gtao.enabled || post.renderer.xr?.isPresenting) return;
    const box = this.bounds(scene, group);
    if (!box || !this.curved || !this.parts.every(rigidHullPart)) return;
    if (!this.frustum.intersectsBox(box)) {
      this.hidden.push(group);
      group.visible = false;
      return;
    }
    // The spread wings and engine collars can keep the group's box on
    // screen even when the cockpit and most hull panels are behind the eye.
    // Never drop a parent that might contain another visible attachment.
    for (const part of this.parts) {
      if (part.children.length) continue;
      const geo = part.geometry;
      box.copy(geo.boundingBox).applyMatrix4(part.matrixWorld);
      if (!geo.drawRange.count || !this.frustum.intersectsBox(bendBounds(box, this.eye).expandByScalar(.08))) {
        this.hidden.push(part);
        part.visible = false;
      }
    }
  }

  check(scene, root, beam = null, focal = 0) {
    const box = this.bounds(scene, root, beam);
    if (!box) return;
    const { min, max } = box;
    if (!this.frustum.intersectsBox(box)) {
      // Keep the rover's spot light and target active even when all of
      // its bodywork is behind the camera.
      if (beam) {
        for (const part of this.parts) {
          this.hidden.push(part);
          part.visible = false;
        }
      } else {
        this.hidden.push(root);
        root.visible = false;
      }
    } else if (root.scale.x === root.scale.y && root.scale.x === root.scale.z && !scene.overrideMaterial) {
      // The non-uniform construction animation can shear a rotated child.
      if (focal > 0) {
        // Clip W is camera depth. Use the nearest corner of the curved box
        // for every part so close structures retain full detail throughout.
        const m = this.matrix.elements;
        const depth = m[15] + Math.min(min.x*m[3], max.x*m[3]) +
          Math.min(min.y*m[7], max.y*m[7]) + Math.min(min.z*m[11], max.z*m[11]);
        const rover = root === G.expedition?.model?.group;
        if (rover || depth > 6) for (const part of this.parts) {
          if (rover && part.userData.roverTrim && depth > focal * .012) {
            this.hidden.push(part);
            part.visible = false;
            continue;
          }
          const detail = rover ? roverDetail(part) : buildingDetail(part, depth / focal);
          if (!detail) continue;
          this.swaps.push(part, part.geometry);
          part.geometry = detail;
        }
      }
      for (const part of this.parts) if (part.visible) this.batches.collect(part);
    }
  }

  end() {
    if (this.scene) {
      this.scene.matrixWorldAutoUpdate = true;
      this.scene = null;
    }
    this.batches.end();
    for (let i = 0; i < this.swaps.length; i += 2) this.swaps[i].geometry = this.swaps[i + 1];
    this.swaps.length = 0;
    for (const root of this.hidden) root.visible = true;
    this.hidden.length = 0;
  }
}
