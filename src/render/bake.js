// Draw-call diet for articulated models: under every joint, merge the plain leaf meshes that share a material
// into one mesh (transforms baked relative to the joint). Joints keep animating; meshes the animation code
// touches directly (anything reachable from `parts`) are left alone.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const cache = new Map(); // merged geometry per (model kind, joint path, material) so every colonist shares it

function protectedSet(parts) {
  const keep = new Set();
  const add = (v) => {
    if (!v) return;
    if (Array.isArray(v)) { v.forEach(add); return; }
    if (v.isObject3D) keep.add(v);
    else if (typeof v === 'object') Object.values(v).forEach(add);
  };
  add(parts);
  return keep;
}

// probe: run the animation through its states and protect every mesh it moves, hides or shows
const PROBES = [
  { t: 0, speed: 0, grounded: true, tool: 'drill' }, { t: 1.3, speed: 5, grounded: true, mining: true, tool: 'drill' },
  { t: 2.1, speed: 0, grounded: false, jet: true, aiming: true, tool: 'blaster', aimPitch: 0.4, helmetOff: true, lamp: true },
  { t: 3.4, speed: 2, grounded: true, tool: null, helmetOff: false, lamp: false, talking: true, alert: true },
];

export function bakeModel(group, parts, kind = 'model', anim = null) {
  const keep = protectedSet(parts);
  if (anim) {
    const snap = new Map();
    group.traverse((o) => { if (o.isMesh) snap.set(o, [o.position.clone(), o.quaternion.clone(), o.scale.clone(), o.visible]); });
    for (const o of PROBES) { try { anim(0.1, o); } catch { /* probe only */ } }
    group.traverse((o) => { const s = snap.get(o); if (s && (!s[0].equals(o.position) || !s[1].equals(o.quaternion) || !s[2].equals(o.scale) || s[3] !== o.visible)) keep.add(o); });
    try { anim(0.1, PROBES[0]); } catch { /* ignore */ }
  }
  let path = 0;
  const visit = (node) => {
    const id = kind + ':' + path++;
    const buckets = new Map();
    for (const c of node.children) {
      if (!c.isMesh || c.children.length || keep.has(c) || !c.visible || Array.isArray(c.material) || c.isInstancedMesh || c.isSkinnedMesh) continue;
      const g = c.geometry;
      const sig = c.material.uuid + '|' + Object.keys(g.attributes).sort().join(',') + '|' + (g.index ? 'i' : 'n') + '|' + c.castShadow + c.receiveShadow + '|' + c.renderOrder;
      if (!buckets.has(sig)) buckets.set(sig, []);
      buckets.get(sig).push(c);
    }
    let b = 0;
    for (const [, list] of buckets) {
      if (list.length < 2) continue;
      b++;
      const key = id + ':' + list.map((m) => { m.updateMatrix(); return m.geometry.uuid + '@' + m.matrix.elements.map((v) => v.toFixed(3)).join(','); }).join('|');
      let merged = cache.get(key);
      if (!merged) {
        const geos = list.map((m) => { m.updateMatrix(); return m.geometry.clone().applyMatrix4(m.matrix); });
        merged = mergeGeometries(geos, false);
        geos.forEach((g) => g.dispose());
        if (!merged) continue;
        cache.set(key, merged);
      }
      const mesh = new THREE.Mesh(merged, list[0].material);
      mesh.castShadow = list[0].castShadow; mesh.receiveShadow = list[0].receiveShadow; mesh.renderOrder = list[0].renderOrder;
      for (const m of list) node.remove(m);
      node.add(mesh);
    }
    for (const c of [...node.children]) {
      if (!c.isMesh || c.children.length) visit(c);
      else if (kind === 'colonist' && c.matrixAutoUpdate && c.visible && !keep.has(c) && !c.isSkinnedMesh && !c.isInstancedMesh) {
        // Fixed suit details still inherit the moving joint's world matrix.
        c.updateMatrix();
        c.matrixAutoUpdate = false;
      }
    }
  };
  visit(group);
  if (kind === 'colonist') {
    // Sheltered and distant residents have no pose to draw. Three normally
    // walks invisible subtrees too. The root recomposes on its first visible
    // frame. Direct joint queries use the separate updateWorldMatrix path.
    const update = group.updateMatrixWorld;
    group.updateMatrixWorld = function (force) {
      if (this.visible) update.call(this, force);
    };
  }
  return group;
}
