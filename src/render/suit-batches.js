import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const cache = new Map();
const outerCloth = new WeakMap();
const indexCount = parts => parts.reduce((n, { geometry }) =>
  n + (geometry.index?.count ?? geometry.attributes.position.count), 0);

// Three builds a one-segment rounded box from a 3x3 grid per face and
// expands that grid to triangles. Restore the original index, preserving
// every face's UV seam and normals without tolerance-based welding.
let boxIndex;
export function suitBox(w, h, d, radius) {
  const geometry = new RoundedBoxGeometry(w, h, d, 1, radius);
  boxIndex ??= new T.BoxGeometry(1, 1, 1, 3, 3, 3).index;
  for (const [name, source] of Object.entries(geometry.attributes)) {
    const compact = new T.BufferAttribute(new Float32Array(6 * 4 * 4 * source.itemSize), source.itemSize);
    for (let i = 0; i < boxIndex.count; i++) compact.copyAt(boxIndex.getX(i), source, i);
    geometry.setAttribute(name, compact);
  }
  return geometry.setIndex(boxIndex);
}

// Keep the standard lighting model. A rigid part has one finish on all three
// vertices of each triangle, even where it meets a different fabric or metal.
export function suitFinish(material) {
  material.color.set(0xffffff);
  material.vertexColors = true;
  const woven = material.normalMap && material.sheen > 0;
  const format = woven ? 'vec3' : 'vec2';
  material.onBeforeCompile = shader => {
    shader.vertexShader = `attribute ${format} suitFinish; flat varying ${format} vSuitFinish;\n` +
      shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvSuitFinish = suitFinish;');
    shader.fragmentShader = `flat varying ${format} vSuitFinish;\n` + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSuitFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSuitFinish.y;');
    if (woven) {
      // Evaluate texture derivatives before selecting a finish. A metal or
      // rubber triangle keeps its geometric normal and has no cloth sheen.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if (vSuitFinish.z == 0.0) normal = nonPerturbedNormal;`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          if (vSuitFinish.z == 0.0) {
            material.sheenColor = vec3(0.0);
            material.specularColor = vec3(0.04);
            material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);
          }`);
    }
  };
  material.customProgramCacheKey = () => woven ? 'suit-finish-woven' : 'suit-finish';
  if (woven) {
    // Three sorts opaque materials by ID before depth. A second material
    // sharing this program keeps cuffs over the elbow seals at equal depth.
    const layer = material.clone();
    layer.onBeforeCompile = material.onBeforeCompile;
    layer.customProgramCacheKey = material.customProgramCacheKey;
    outerCloth.set(material, layer);
  }
  return material;
}

export const hardware = suitFinish(new T.MeshStandardMaterial());

// Plate extrusions repeat every triangle corner, and cylinder caps repeat
// their centre per segment. Share only identical Float32 rows. Triangle order,
// UV seams, hard edges and the cloth finish all survive unchanged.
function compactVertices(rows, stride, indices) {
  const bits = new Uint32Array(rows.buffer);
  const remap = new Uint32Array(rows.length / stride);
  const slots = new Uint32Array(2 * remap.length);
  let size = 0;
  for (let i = 0; i < remap.length; i++) {
    const from = i * stride;
    // A hash collision must never weld two different finishes.
    let hash = 0;
    for (let j = 0; j < stride; j++) hash = Math.imul(hash ^ bits[from + j], 16777619);
    let slot = ((hash ^ (hash >>> 16)) >>> 0) % slots.length;
    while (slots[slot]) {
      const to = (slots[slot] - 1) * stride;
      let n = 0;
      while (n < stride && bits[from + n] === bits[to + n]) n++;
      if (n === stride) break;
      slot = (slot + 1) % slots.length;
    }
    if (!slots[slot]) {
      if (size !== i) bits.copyWithin(size * stride, from, from + stride);
      slots[slot] = ++size;
    }
    remap[i] = slots[slot] - 1;
  }
  if (size === remap.length) return rows;
  for (let i = 0; i < indices.length; i++) indices[i] = remap[indices[i]];
  return rows.slice(0, size * stride);
}

function bake(parts, painted) {
  let vertices = 0, count = 0, key = '';
  for (const { geometry, material, position: p, rotation: r, scale: s } of parts) {
    const n = geometry.attributes.position.count;
    vertices += n;
    count += geometry.index?.count ?? n;
    // Uniform dyes and lamps share the same geometry across the whole crew.
    key += `${geometry.id}:${painted ? material.id : ''}:${p.x},${p.y},${p.z},${r.x},${r.y},${r.z},${s.x},${s.y},${s.z};`;
  }
  if (cache.has(key)) return cache.get(key);

  const uv = parts[0].geometry.attributes.uv;
  const woven = painted && parts.some(p => p.material.normalMap);
  // One static vertex buffer per joint and finish, including the UVs
  // needed for the cloth normal map. Drill flights have no UVs.
  const dyeOffset = uv ? 8 : 6, finishOffset = dyeOffset + 3;
  const finishSize = woven ? 3 : 2;
  const stride = painted ? finishOffset + finishSize : dyeOffset;
  const rows = new Float32Array(vertices * stride);
  const indices = new (vertices < 65536 ? Uint16Array : Uint32Array)(count);
  const matrix = new T.Matrix4(), rotation = new T.Quaternion(), normalMatrix = new T.Matrix3();
  const v = new T.Vector3();
  const clothBounds = woven && parts.some(p => !p.material.normalMap) && new T.Box3();
  let base = 0, offset = 0;
  for (const part of parts) {
    const { attributes: a, index } = part.geometry;
    const { color: dye, roughness, metalness, vertexColors } = part.material;
    matrix.compose(part.position, rotation.setFromEuler(part.rotation), part.scale);
    normalMatrix.getNormalMatrix(matrix);
    for (let i = 0; i < a.position.count; i++) {
      const j = (base + i) * stride;
      v.fromBufferAttribute(a.position, i).applyMatrix4(matrix);
      v.toArray(rows, j);
      if (clothBounds && part.material.normalMap) clothBounds.expandByPoint(v.fromArray(rows, j));
      v.fromBufferAttribute(a.normal, i).applyNormalMatrix(normalMatrix);
      v.toArray(rows, j + 3);
      if (uv) {
        rows[j + 6] = a.uv.getX(i);
        rows[j + 7] = a.uv.getY(i);
      }
      if (painted) {
        // Multiply in linear colour space, including recessed fabric stitches.
        v.set(dye.r, dye.g, dye.b);
        if (vertexColors) {
          v.x *= a.color.getX(i);
          v.y *= a.color.getY(i);
          v.z *= a.color.getZ(i);
        }
        v.toArray(rows, j + dyeOffset);
        rows[j + finishOffset] = roughness;
        rows[j + finishOffset + 1] = metalness;
        if (woven) rows[j + finishOffset + 2] = part.material.normalMap ? 1 : 0;
      }
    }
    const n = index?.count ?? a.position.count;
    for (let i = 0; i < n; i++) indices[offset++] = base + (index ? index.getX(i) : i);
    base += a.position.count;
  }
  const geometry = new T.BufferGeometry();
  const data = new T.InterleavedBuffer(compactVertices(rows, stride, indices), stride);
  const attribute = (name, size, offset) =>
    geometry.setAttribute(name, new T.InterleavedBufferAttribute(data, size, offset));
  attribute('position', 3, 0);
  attribute('normal', 3, 3);
  if (uv) attribute('uv', 2, 6);
  if (painted) {
    attribute('color', 3, dyeOffset);
    attribute('suitFinish', finishSize, finishOffset);
  }
  geometry.setIndex(new T.BufferAttribute(indices, 1));
  if (clothBounds) {
    // Keep Three's original cloth sort centre for overlapping hip pockets
    // and thighs. Enlarge the radius to enclose all the added hardware.
    geometry.computeBoundingSphere();
    const sphere = geometry.boundingSphere;
    clothBounds.getCenter(v);
    sphere.radius += sphere.center.distanceTo(v);
    sphere.center.copy(v);
  }
  cache.set(key, geometry);
  return geometry;
}

// Collect only authored rigid details. Moving attachments and skinned cloth
// stay on the original rig. The allowlist groups materials that differ only
// in colour, roughness and metalness; every other finish gets its own draw.
export function createSuitBatches(finishes, cloth = null) {
  const batches = new Map(), offsets = new Set();
  function add(parent, geometry, material, x, y, z, rx = 0, ry = 0, rz = 0) {
    const part = { geometry, material, parent, position: new T.Vector3(x, y, z),
      rotation: new T.Euler(rx, ry, rz), scale: new T.Vector3(1, 1, 1) };
    let joint = parent;
    while (offsets.has(joint)) joint = joint.parent;
    if (!batches.has(joint)) batches.set(joint, new Map());
    const materials = batches.get(joint), target = finishes.get(material) ?? material;
    if (!materials.has(target)) materials.set(target, []);
    materials.get(target).push(part);
    return part;
  }
  function mount() {
    const outer = outerCloth.get(cloth);
    for (const [joint, materials] of batches) {
      // Do not put a large metal assembly through the cloth shader just
      // for a small patch of fabric. Keep the backpack and soles separate.
      const woven = materials.get(cloth), hard = materials.get(hardware);
      if (outer && woven && hard && indexCount(hard) <= 2 * indexCount(woven)) {
        const layer = joint.children.some(child => batches.has(child)) ? cloth : outer;
        materials.delete(cloth);
        materials.delete(hardware);
        materials.set(layer, hard.concat(woven));
      }
      for (const [material, parts] of materials) {
        for (const part of parts) {
          for (let p = part.parent; p !== joint; p = p.parent) part.position.add(p.position);
        }
        const first = parts[0], painted = first.material !== material;
        const single = !painted && parts.length === 1;
        const mesh = new T.Mesh(single ? first.geometry : bake(parts, painted), material);
        if (single) {
          mesh.position.copy(first.position);
          mesh.rotation.copy(first.rotation);
          mesh.scale.copy(first.scale);
        }
        mesh.name = parts.find(part => part.name)?.name ?? '';
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.updateMatrix();
        mesh.matrixAutoUpdate = false;
        joint.add(mesh);
      }
    }
    batches.clear();
  }
  return { add, mount, offsets };
}
