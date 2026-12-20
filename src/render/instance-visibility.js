import { Frustum, Matrix4, Sphere } from 'three';

// The live surface uses one perspective camera. Keep complete batches for
// secondary cameras, XR, and wider photo lenses applied after simulation.
export function mainSurfaceView(state, scene, camera) {
  const pass = state.post?.scenePass;
  return camera?.isPerspectiveCamera && !camera.isArrayCamera && !camera.parent &&
    camera.matrixWorldAutoUpdate && scene.matrixWorldAutoUpdate && !scene.overrideMaterial &&
    !state.renderer?.xr?.isPresenting &&
    (!pass || (pass.camera === camera && (!pass.scene || pass.scene === scene) && !pass.overrideMaterial)) &&
    !(state.filmMode && state.testSettlement?.shot?.fov > camera.fov);
}

// Compact the submitted prefix in original order. Copy each matrix with
// its colour and per-instance shader attributes.
export class InstanceVisibility {
  constructor(meshes, padding = 0) {
    this.clip = new Matrix4();
    this.frustum = new Frustum();
    this.sphere = new Sphere();
    this.batches = meshes.map(mesh => {
      const { geometry, instanceMatrix, instanceColor } = mesh;
      const extra = Object.values(geometry.attributes).filter(a => a.isInstancedBufferAttribute);
      const attributes = [instanceMatrix, instanceColor, ...extra].filter(Boolean).map(attr =>
        ({ attr, source: new Float32Array(attr.array.length) }));
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const bounds = geometry.boundingSphere;
      return { mesh, attributes, radius: bounds.radius + bounds.center.length() + padding,
        radii: new Float32Array(instanceMatrix.count), order: new Int32Array(instanceMatrix.count) };
    });
    this.capture();
  }

  // Call only when the owner has repacked the full, unfiltered instances.
  capture() {
    for (const batch of this.batches) {
      const { mesh, attributes, radii, radius, order } = batch;
      // Three also uses this sphere to sort transparent instances. Capture
      // it before clipping so a first frame facing away cannot bias the sort.
      if (mesh.count && !mesh.boundingSphere) mesh.computeBoundingSphere();
      batch.count = mesh.count;
      for (const { attr, source } of attributes) source.set(attr.array);
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, this.clip);
        radii[i] = radius * this.clip.getMaxScaleOnAxis() + .01;
        order[i] = i;
      }
    }
  }

  select(camera, frame, visible) {
    camera.updateWorldMatrix(true, false);
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (frame) this.clip.multiply(frame);
    this.frustum.setFromProjectionMatrix(this.clip, camera.coordinateSystem, camera.reversedDepth);
    const sphere = this.sphere;
    for (const { mesh, attributes, radii, count, order } of this.batches) {
      if (!mesh.visible) continue;
      const transforms = attributes[0].source;
      let n = 0, changed = false;
      for (let i = 0; i < count; i++) {
        sphere.center.fromArray(transforms, 16 * i + 12);
        sphere.radius = radii[i];
        if (!visible(sphere, this.frustum)) continue;
        if (order[n] !== i) {
          order[n] = i;
          changed = true;
          for (const { attr, source } of attributes) {
            const size = attr.itemSize;
            for (let j = 0; j < size; j++) attr.array[n * size + j] = source[i * size + j];
          }
        }
        n++;
      }
      mesh.count = n;
      if (changed) for (const { attr } of attributes) attr.needsUpdate = true;
    }
  }

  restore() {
    for (const { mesh, attributes, count } of this.batches) {
      mesh.count = count;
      for (const { attr, source } of attributes) {
        attr.array.set(source);
        attr.needsUpdate = true;
      }
    }
  }
}
