// Decorative mineral faces. The terrain voxel is still the only mining target.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { W, H, wdelta } from '../core/constants.js';
import { G } from '../core/state.js';
import { B } from '../data/blocks.js';
import { curveMaterial } from './curve.js';

const faces = [[0,1,0], [1,0,0], [-1,0,0], [0,0,1], [0,0,-1], [0,-1,0]];
const steps = faces.map(([dx,dy,dz]) => (dy * W + dz) * W + dx);
export const OUTCROP = new Uint8Array(256);
for (const id of [B.IRON_ORE, B.ICE, B.SILICA, B.TI_ORE, B.METEORITE]) OUTCROP[id] = 1;

// Store a single exposed face, in chunk-local coordinates. No ray or contact grid.
export function collectOutcrop(spots, id, x, y, z, wx, wz, read, seed, blocks) {
  if (!OUTCROP[id]) return;
  // A continuous ice shelf needs a few cleaved faces, not a spike on each cell.
  if (W>288 && id===B.ICE && Math.max(Math.abs(wdelta(wx,96)),Math.abs(wdelta(wz,96)))>112 &&
      seed(wx,y,wz,89)>.062) return;
  // Most deposits are buried. Probe the six adjacent bytes directly in
  // the interior, preserving face priority and the wrapped boundary reader.
  let i = 0;
  if (blocks && wx > 0 && wx < W-1 && wz > 0 && wz < W-1 && y > 0 && y < H-1) {
    const index = (y * W + wz) * W + wx;
    while (i < faces.length && blocks[index + steps[i]] !== B.AIR) i++;
  } else {
    for (; i < faces.length; i++) {
      const [dx,dy,dz] = faces[i];
      if (read(wx + dx, y + dy, wz + dz) === B.AIR) break;
    }
  }
  if (i === faces.length) return;
  const [dx,dy,dz] = faces[i];
  if (!spots.has(id)) spots.set(id, []);
  spots.get(id).push({ x, y, z, dx, dy, dz, spin: seed(wx, y, wz, 83) * Math.PI * 2,
    size: 0.78 + 0.22 * seed(wx, y, wz, 84), height: seed(wx, y, wz, 85),
    width: seed(wx, y, wz, 86), weather: seed(wx, y, wz, 87) });
}

const templates = new Map();
function cluster(id) {
  if (templates.has(id)) return templates.get(id);
  const parts = [];
  // Cleave each prism at a different angle. The buried end stays full width.
  function cleave(g, slope, bevel) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y > 0) p.setY(i, y + slope * z - bevel * Math.abs(x + .4 * z));
    }
    return g;
  }
  // Broad darker roots seat each cluster into the rounded terrain face.
  function add(geometry, x, y, z, tilt, color) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.rotateZ(tilt).translate(x, y, z);
    const p = g.attributes.position, base = new THREE.Color(color);
    const colors = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
    for (let i = 0; i < p.count; i++) {
      // Extend the buried ends towards the voxel centre on rounded ledges.
      const y = p.getY(i);
      if (y < 0) p.setY(i, Math.max(-.43, 1.68 * y - .06));
      const k = THREE.MathUtils.clamp(0.32 + y * 2.74, 0.17, 1.18);
      colors.setXYZ(i, base.r * k, base.g * k, base.b * k);
    }
    g.computeVertexNormals();
    parts.push(g.setAttribute('color', colors));
  }
  if (id === B.IRON_ORE) {
    // Rust-coloured nodules, with a lighter freshly broken face.
    add(cleave(new THREE.IcosahedronGeometry(.245), -.19, .26), -.10, .07, 0, .4, '#c96938');
    add(new THREE.IcosahedronGeometry(.18).scale(1, .92, .74), .15, .055, .10, -.5, '#efae78');
    add(new THREE.IcosahedronGeometry(.14).scale(.74, .94, 1), .125, .09, -.145, .18, '#b86742');
  } else if (id === B.ICE) {
    // Overlapping, translucent-looking plates, rendered opaque for stable depth.
    const plate = (r, h, slope) => cleave(new THREE.CylinderGeometry(r, .24, h, 6)
      .scale(.49, 1, 1), slope, .63);
    add(plate(.16, .48, .41), -.012, .054, -.035, -.31, '#aff3ff');
    add(plate(.108, .36, -.49), .125, .022, .06, -.69, '#57b5dc');
    add(plate(.134, .31, .25), -.146, .013, .086, .21, '#79ceef');
  } else if (id === B.SILICA) {
    for (let i = -1; i <= 1; i++) {
      const shard = new THREE.OctahedronGeometry(1).scale(.112, i ? .262 + .07 * i : .37, .12);
      add(shard, i * .142, .095, i ? .06 : -.065, -.12 - i * .43, i ? '#dbcbff' : '#fff8eb');
    }
  } else if (id === B.TI_ORE) {
    for (let i = -1; i <= 1; i++) {
      const pillar = new THREE.CylinderGeometry(0.098, 0.12, 0.51 + i * 0.12, 5);
      add(cleave(pillar, .52 * i, .65), i * .17, .08 + i * .06,
        i ? .04 : -.055, .13 - i * .18, i ? '#9fb6dc' : '#ecf6ff');
    }
  } else {
    for (const side of [-1, 1]) {
      const shell = new THREE.IcosahedronGeometry(0.24).scale(0.61, 1.2, 1);
      add(cleave(shell, .27 * side, .26), side * .15, .025, 0, -side * .22, '#584352');
    }
    add(new THREE.OctahedronGeometry(1).scale(0.07, 0.27, 0.165), 0, 0.105, 0, 0, '#ff9136');
  }
  const merged = mergeGeometries(parts);
  templates.set(id, merged);
  return merged;
}

// Keep the same mineral colours in shadow. Project grain in crystal-local
// coordinates so the inclusions turn with the vein, even at the world seam.
function inclusions(shader) {
  shader.uniforms.uMineralScan = { value: G.terrainTex.alb };
  shader.vertexShader = 'varying vec2 vGrain;\n' + shader.vertexShader
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vGrain = position.xz + position.y * vec2(.81, -.57) + .23 * instanceMatrix[3].xz;`);
  shader.fragmentShader = 'uniform highp sampler2DArray uMineralScan; varying vec2 vGrain;\n' +
    shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float mineral = texture(uMineralScan, vec3(vGrain * .81, 15.)).r;
      diffuseColor.rgb *= clamp(.42 + mineral * 2.85, .47, 1.25);`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      // Only meteorites emit. The orange interior stays legible in deep shadow.
      totalEmissiveRadiance *= diffuseColor.rgb;`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + .55 * (.19 - mineral), .22, .81);`);
}
function mineralMaterial(roughness, metalness, emissive = 0) {
  return curveMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness, emissive }),
    inclusions, 'ore-inclusions');
}
const materials = {
  [B.IRON_ORE]: mineralMaterial(.57, .29), [B.ICE]: mineralMaterial(.34, 0),
  [B.SILICA]: mineralMaterial(.43, 0), [B.TI_ORE]: mineralMaterial(.32, .53),
  [B.METEORITE]: mineralMaterial(.47, .36, 0xe6a261),
};
const tint = new THREE.Color();
const up = new THREE.Vector3(0, 1, 0);
const normal = new THREE.Vector3();
const pose = new THREE.Object3D();

// One draw per visible mineral type in a nearby chunk. Reuse all five templates.
export function buildOutcrops(spots) {
  const group = new THREE.Group();
  for (const [id, samples] of spots) {
    const mesh = new THREE.InstancedMesh(cluster(id), materials[id], samples.length);
    samples.forEach(({ x, y, z, dx, dy, dz, spin, size, height, width, weather }, i) => {
      normal.set(dx, dy, dz);
      pose.position.set(x + 0.5, y + 0.5, z + 0.5).addScaledVector(normal, 0.445);
      pose.quaternion.setFromUnitVectors(up, normal);
      pose.rotateY(spin);
      pose.scale.set(size, size * (.67 + .37 * height), size * (.65 + .36 * width));
      tint.setScalar(.73 + .42 * weather);
      if (id === B.IRON_ORE) {
        // Vary the exposed fresh face and oxidation within a single seam.
        pose.rotateX((weather - .5) * .54);
        tint.g *= .56 + .49 * width;
        tint.b *= .53 + .52 * width;
      }
      mesh.setColorAt(i, tint);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    });
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // The curvature shader shifts the projected bounds.
    group.add(mesh);
  }
  return group;
}
