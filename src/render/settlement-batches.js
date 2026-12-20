import { DynamicDrawUsage, Group, InstancedMesh } from 'three';

// Only the unshadowed colour pass uses these copies. Leave the authored
// hierarchy in place for collision sampling, animation and tool attachments.
export class SettlementBatches {
  constructor() {
    this.slots = new WeakMap();
    this.active = [];
    this.group = new Group();
    // The instance matrices already include the scene transform.
    this.group.matrixAutoUpdate = this.group.matrixWorldAutoUpdate = false;
  }

  collect(o) {
    const { material, geometry } = o;
    if (!o.isMesh || o.children.length || o.layers.mask !== 1 || o.renderOrder ||
        !(material.isMeshStandardMaterial || material.isMeshBasicMaterial) ||
        !material.visible || material.transparent || material.transmission) return;
    let materials = this.slots.get(geometry);
    if (!materials) this.slots.set(geometry, materials = new WeakMap());
    let flags = materials.get(material);
    if (!flags) materials.set(material, flags = []);
    // Near and far suits differ in castShadow. This pass has no shadow map,
    // so share their draw and leave each original mesh's shadow flags intact.
    const key = o.receiveShadow ? 1 : 0;
    const slot = flags[key] ??= { parts: [], mesh: null };
    if (!slot.parts.length) this.active.push(slot);
    slot.parts.push(o);
  }

  begin(scene) {
    for (const slot of this.active) {
      const { parts } = slot, n = parts.length;
      if (n < 2) continue;
      let { mesh } = slot;
      const first = parts[0];
      if (!mesh || mesh.instanceMatrix.count < n) {
        mesh?.dispose();
        mesh = slot.mesh = new InstancedMesh(first.geometry, first.material, 2 ** Math.ceil(Math.log2(n)));
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.frustumCulled = mesh.matrixAutoUpdate = false;
      }
      mesh.count = n;
      mesh.receiveShadow = first.receiveShadow;
      // Reuse the GPU buffer for stationary buildings and parked wheels.
      const buffer = mesh.instanceMatrix.array;
      let changed = false;
      for (let i = 0; i < n; i++) {
        const source = parts[i].matrixWorld.elements;
        for (let j = 0; j < 16; j++) {
          const value = Math.fround(source[j]), index = 16 * i + j;
          if (buffer[index] !== value) {
            buffer[index] = value;
            changed = true;
          }
        }
        parts[i].visible = false;
      }
      if (changed) mesh.instanceMatrix.needsUpdate = true;
      this.group.add(mesh);
    }
    if (this.group.children.length) scene.add(this.group);
  }

  end() {
    this.group.removeFromParent();
    this.group.clear();
    for (const { parts } of this.active) {
      if (parts.length > 1) for (const o of parts) o.visible = true;
      parts.length = 0;
    }
    this.active.length = 0;
  }
}
