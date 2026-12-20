import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from '../core/state.js';
import { W, CS, NC, clamp, lerp, near, wdelta, wrapi, surfaceCoord } from '../core/constants.js';
import { hash2 } from '../core/noise.js';
import { B, BLOCKS } from '../data/blocks.js';
import { curveMaterial, curveU } from './curve.js';
import { InstanceVisibility, mainSurfaceView } from './instance-visibility.js';
import { findDeposits, stonePosition } from './talus.js';
import { rockGeometry } from './sky.js';
import { grassGeometry, flowerGeometry } from './wildflowers.js';

const TILE = 8;
const TILES = W / TILE;
const RANGE = 40;
const LOW_RANGE = 18;
const RING = Math.ceil(RANGE / TILE);
const MAX_TILES = (2 * RING + 1) ** 2;
const PEBBLE_SIZES = [[0.05, 0.105], [0.105, 0.2], [0.2, 0.35]];
const TALUS_SIZES = [[0.1, 0.2], [0.22, 0.4], [0.52, 0.85], [0.29, 0.56]];
const ATTEMPTS = [6, 4, 2, 5, 10, 2];
const GROUND = {
  [B.REGOLITH]: 0x985637, [B.SAND]: 0xbc804b, [B.DARKSAND]: 0x584248,
  [B.BASALT]: 0x67514a, [B.GRASS]: 0x855b42,
};
const FOOTPRINT_PAD = 0.3;
const UP = new THREE.Vector3(0, 1, 0);
const stoneTints = new Map();

function shapeStone(entry, id, cliff, random) {
  const { kind, dx, dz, stone } = entry;
  const wear = random(51);
  if (!cliff && (id === B.SAND || id === B.DARKSAND)) {
    // Thin wind-polished flakes lie along the dune crests (see windRelief).
    if (!stone || wear < .76) entry.yaw = 1.35 + (random(53) - .5) * .79;
    entry.height *= .74;
    entry.width *= .81;
    if (wear < .33) entry.tint = id === B.SAND ? 0x915436 : 0x76615f;
  } else if (cliff || id === B.BASALT || dx * dx + dz * dz > .21) {
    // Split slabs collect across the fall line, chunkier rubble between them.
    if (wear < .46) entry.tint = id === B.BASALT ? 0x493f46 : 0x754334;
    if (kind >= 2 && dx * dx + dz * dz > .015) {
      entry.yaw = Math.atan2(dx, dz) + (random(53) - .5) * 1.25;
      entry.width *= .83;
    } else if (id === B.BASALT) entry.height *= 1.19;
  }
}

function pebbleGeometry(seed, detail) {
  const geometry = rockGeometry(seed, detail);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const width = Math.max(max.x - min.x, max.z - min.z);
  geometry.scale(1 / width, 1 / width, 1 / width);
  // Darken the buried edge and break the rounded silhouette of larger chips.
  const position = geometry.attributes.position;
  const colors = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const cut = Math.min(y, 0.27 + x * 0.22 - z * 0.12, 0.39 - x * 0.55);
    // Clip one corner rather than leaving the slab with a circular footprint.
    position.setXYZ(i, Math.min(x, 0.35 - 0.57 * z), cut - 0.055, z);
    const shade = clamp(0.21 + cut * 3.72, 0.17, 1.22);
    colors.push(shade, shade, shade, 1);
  }
  geometry.computeVertexNormals();
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.deleteAttribute('uv');

  // The inner contact follows a chipped rock's footprint. Only the
  // penumbra drifts down-sun. Both share the rock's tangent and draw.
  const segments = 12;
  const shadow = new THREE.RingGeometry(.001,.91,segments,3).rotateX(-Math.PI/2);
  shadow.deleteAttribute('uv');
  const pts = shadow.attributes.position;
  const rgba = new THREE.BufferAttribute(new Float32Array(pts.count*4),4);
  const opacity = [.99,.84,.22,0];
  for (let i=0; i<pts.count; i++) {
    const band = Math.floor(i / (segments+1));
    rgba.setW(i,opacity[band]);
    pts.setX(i,Math.min(pts.getX(i),.35+.18*band-.57*pts.getZ(i)));
  }
  shadow.setAttribute('color',rgba);
  const parts = [mergeVertices(geometry),shadow];
  // The largest split rocks shed small, angular spalls. Share one instance,
  // the tilted contact plane and the same range fade with the parent rock.
  if (seed === 79 || seed === 101) {
    for (let i=0; i<3; i++) {
      const a = 1.25 + i * .83 + seed, r = .52 + .17 * hash2(seed,i,41);
      const w = .052 + .071 * hash2(seed,i,77);
      const chip = new THREE.OctahedronGeometry(w);
      chip.scale(1.25, .52, .71).rotateY(a + i).rotateZ(.17);
      chip.translate(Math.cos(a)*r,.003,Math.sin(a)*r);
      chip.deleteAttribute('uv');
      const p = chip.attributes.position, c = [];
      for (let j=0; j<p.count; j++) {
        const light = p.getY(j) > .01 ? 1.18 : .43;
        c.push(light,light*.96,light*.89,1);
      }
      chip.setAttribute('color',new THREE.Float32BufferAttribute(c,4));
      parts.push(mergeVertices(chip));
    }
  }
  return mergeGeometries(parts);
}

export function rockGrain(shader) {
  // Project the existing boulder scan onto the chips. The offset repeats
  // after a world wrap. Blend in fine grain without changing the soil hue.
  shader.uniforms.uRockScan = { value: G.terrainTex.alb };
  shader.vertexShader = 'varying vec2 vChipUV;\n' + shader.vertexShader
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vChipUV = position.xz * 0.58 + position.y * vec2(0.24, -0.31)
        + instanceMatrix[3].xz * 0.25;`);
  shader.fragmentShader = 'uniform highp sampler2DArray uRockScan; varying vec2 vChipUV;\n' +
    shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float grain = texture(uRockScan, vec3(vChipUV, 15.0)).r;
      diffuseColor.rgb *= clamp(0.42 + grain * 2.68, 0.5, 1.39);`);
}

function bendPlants(shader, uniforms) {
  shader.uniforms.uScatterContact = uniforms.contact;
  shader.uniforms.uScatterTrail = uniforms.trail;
  shader.vertexShader = `
    uniform vec4 uScatterContact, uScatterTrail;
    // Rotate both the stem and its lighting in the plane of the lean.
    vec3 tiltStem(vec3 p, vec2 lean, float up) {
      float along = dot(p.xz, lean);
      p.xz += lean * (p.y - along / (1.0 + up));
      p.y = p.y * up - along;
      return p;
    }
    ${shader.vertexShader}
  `.replace('#include <beginnormal_vertex>', `
    #include <beginnormal_vertex>
    vec3 stem = position;
    vec3 offset = instanceMatrix[3].xyz - uScatterContact.xyz;
    vec2 side = uScatterTrail.zw;
    bool riding = dot(side, side) > .5;
    if (uScatterContact.w > 0.0 && dot(offset, offset) < (riding ? 36. : 6.25) && position.y > 0.0) {
      // On foot both axes are zero. The six wheels run along
      // two strips, with a gap below the middle of the chassis.
      vec2 axis = vec2(-side.y, side.x);
      vec2 d = offset.xz - axis * clamp(dot(offset.xz, axis), -1.1, 1.1);
      vec2 trail = uScatterTrail.xy;
      float span = dot(trail, trail);
      vec2 back = trail * inversesqrt(span + .05);
      float behind = dot(d, back);
      d -= trail * clamp(dot(d, trail) / max(span, .04), 0., 1.);
      float across = dot(d, side);
      float r = length(d - side * clamp(across, -1.02, 1.02));
      float force = smoothstep(0., 1., uScatterContact.w) * (1. - smoothstep(.2, .82, r))
        * (1. - smoothstep(.18, .6, abs(offset.y))) * (1. - .7 * smoothstep(0., 1., behind));
      if (riding) force *= smoothstep(.38, .95, abs(across));
      // Keep stems swept forward as the heel passes instead of snapping back.
      d -= back * max(dot(d, back) + .14, 0.);
      // Each plant has its own yaw and surface normal. Project the world
      // push into that tangent plane before turning the tips outwards.
      vec2 lean = vec2(dot(d, instanceMatrix[0].xz), dot(d, instanceMatrix[2].xz));
      lean *= .5 * force * smoothstep(0., .31, position.y) * inversesqrt(.024 + dot(lean, lean));
      float up = sqrt(1. - dot(lean, lean));
      stem = tiltStem(stem, lean, up);
      objectNormal = tiltStem(objectNormal, lean, up);
    }
  `);
}

function scatterMaterial(uniforms, kind) {
  const plant = kind >= 4;
  const flower = kind === 5;
  // Keep the small details out of GTAO's override pass, which cannot apply their vertex motion.
  const material = new THREE.MeshStandardMaterial({
    roughness: 0.98, vertexColors: true, side: plant ? THREE.DoubleSide : THREE.FrontSide,
    transparent: true, blending: plant ? THREE.NoBlending : THREE.NormalBlending, forceSinglePass: true, depthWrite: true,
  });
  return curveMaterial(material, (shader) => {
    shader.uniforms.uScatterPlayer = uniforms.player;
    shader.uniforms.uScatterRange = uniforms.range;
    if (!plant) {
      rockGrain(shader);
      shader.uniforms.uScatterSun = G.sky.u.uSunDir;
    }
    if (plant) {
      bendPlants(shader, uniforms);
      shader.uniforms.uScatterGreen = uniforms.green;
      shader.uniforms.uScatterWind = uniforms.wind;
      shader.uniforms.uScatterTime = uniforms.time;
    }
    if (flower) {
      shader.uniforms.uScatterGlow = uniforms.glow;
      shader.fragmentShader = 'uniform float uScatterGlow;\nvarying float vScatterBloom;\n' +
        shader.fragmentShader.replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          totalEmissiveRadiance += diffuseColor.rgb * vScatterBloom * uScatterGlow;
        `);
    }
    shader.vertexShader = `
      uniform vec2 uScatterPlayer;
      uniform float uScatterRange;
      ${plant ? 'uniform float uScatterGreen, uScatterWind, uScatterTime; attribute float aScatterSeed;' : 'uniform vec3 uScatterSun;'}
      ${flower ? 'attribute float aGlow; varying float vScatterBloom;' : ''}
      ${shader.vertexShader}
    `.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec2 scatterCenter = instanceMatrix[3].xz;
      float scatterFade = 1.0 - smoothstep(uScatterRange-6., uScatterRange, distance(scatterCenter, uScatterPlayer));
      ${plant ? `
        transformed = stem;
        float scatterGrowth = smoothstep(aScatterSeed, aScatterSeed + 0.13, uScatterGreen);
        float scatterPhase = dot(scatterCenter, vec2(0.31, 0.23)) + uScatterTime * 1.9;
        transformed.x += sin(scatterPhase) * position.y * position.y * uScatterWind;
        transformed.z += cos(scatterPhase * 0.8) * position.y * position.y * uScatterWind * 0.55;
        scatterFade *= scatterGrowth;
      ` : ''}
      ${!plant ? `
        // Project the sun into each stone's tangent plane. Only the translucent
        // disk shifts, and the shadow returns under the stone at dusk.
        if (color.a < 1.0) {
          vec2 sun = vec2(dot(uScatterSun, normalize(instanceMatrix[0].xyz)),
                          dot(uScatterSun, normalize(instanceMatrix[2].xyz)));
          float shift = mix(.36,.045,color.a) * smoothstep(.0,.22,uScatterSun.y);
          transformed.xz -= sun * shift;
        }
      ` : ''}
      ${flower ? `
        // Only petals take the clump's pigment. Keep the stems sage and
        // the pollen warm. Reuse the existing persistent seed per instance.
        float tone = fract(aScatterSeed * 7.0);
        vec3 pigment = tone < .38 ? vec3(1., .56, .17)
          : tone < .68 ? vec3(.97, .37, .43) : vec3(1., .96, .79);
        vColor.rgb *= mix(vec3(1.), pigment, aGlow);
        vScatterBloom = aGlow * scatterGrowth;` : ''}
      transformed *= scatterFade;
    `);
  }, flower ? 'scatter-wildflower-bend' : plant ? 'scatter-sage-bend' : 'scatter-stone');
}

// Bin upward-facing Surface Nets triangles by column. Chunk geometry is replaced on remesh,
// so the WeakMap entries always describe the same vertices and expire with their geometry.
const BIN_PAD = 2;
const BIN_WIDTH = CS + 2 * BIN_PAD;
// Temporary cell/triangle pairs shared by synchronous chunk builds.
const binScratch = [];
export function surfaceBins(positions) {
  const offsets = new Uint32Array(BIN_WIDTH ** 2 + 1);
  const inverse = new Float64Array(positions.length / 9);
  let used = 0;
  for (let i = 0; i < positions.length; i += 9) {
    const ax = positions[i], az = positions[i + 2];
    const bx = positions[i + 3], bz = positions[i + 5];
    const cx = positions[i + 6], cz = positions[i + 8];
    const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (area >= -0.00001) continue;
    const tri = i / 9;
    inverse[tri] = 1 / area;
    const x0 = Math.max(-BIN_PAD, Math.floor(Math.min(ax, bx, cx)));
    const z0 = Math.max(-BIN_PAD, Math.floor(Math.min(az, bz, cz)));
    const x1 = Math.min(CS + BIN_PAD - 1, Math.floor(Math.max(ax, bx, cx)));
    const z1 = Math.min(CS + BIN_PAD - 1, Math.floor(Math.max(az, bz, cz)));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const cell = (z + BIN_PAD) * BIN_WIDTH + x + BIN_PAD;
      offsets[cell]++;
      binScratch[used++] = cell;
      binScratch[used++] = tri;
    }
  }
  // Convert cell counts to end offsets, then fill backwards so each cell
  // retains the original triangle order and the first hit wins height ties.
  for (let i = 1; i < offsets.length; i++) offsets[i] += offsets[i - 1];
  const Index = inverse.length <= 65536 ? Uint16Array : Uint32Array;
  const triangles = new Index(used / 2);
  for (let i = used - 2; i >= 0; i -= 2) triangles[--offsets[binScratch[i]]] = binScratch[i + 1];
  return { positions, offsets, triangles, inverse };
}

export function surfaceY(chunks, x, z, top, slope) {
  let y = -Infinity;
  for (const chunk of chunks) {
    const px = x - chunk.x, pz = z - chunk.z;
    const ix = Math.floor(px) + BIN_PAD, iz = Math.floor(pz) + BIN_PAD;
    if (ix < 0 || iz < 0 || ix >= BIN_WIDTH || iz >= BIN_WIDTH) continue;
    const { positions: p, offsets, triangles, inverse } = chunk.data;
    const cell = iz * BIN_WIDTH + ix;
    for (let j = offsets[cell]; j < offsets[cell + 1]; j++) {
      const tri = triangles[j], i = tri * 9, inv = inverse[tri];
      const dx = px - p[i], dz = pz - p[i + 2];
      const u = (dx * (p[i + 8] - p[i + 2]) - dz * (p[i + 6] - p[i])) * inv;
      const v = ((p[i + 3] - p[i]) * dz - (p[i + 5] - p[i + 2]) * dx) * inv;
      if (u < -1e-5 || v < -1e-5 || u + v > 1.00001) continue;
      const hit = p[i + 1] + u * (p[i + 4] - p[i + 1]) + v * (p[i + 7] - p[i + 1]);
      if (Math.abs(hit - top) > 0.92 || hit <= y) continue;
      y = hit;
      if (slope) {
        const ab = p[i + 4] - p[i + 1], ac = p[i + 7] - p[i + 1];
        slope.dx = (ab * (p[i + 8] - p[i + 2]) - ac * (p[i + 5] - p[i + 2])) * inv;
        slope.dz = (ac * (p[i + 3] - p[i]) - ab * (p[i + 6] - p[i])) * inv;
      }
    }
  }
  return y;
}

function sourceUnchanged(source) {
  if (G.chunks.chunks[source.key] !== source.chunk) return false;
  const geometry = source.chunk.meshes.terrain?.geometry;
  return geometry?.id === source.id && geometry?.attributes.position.version === source.version;
}

// Keep an intentionally cleared patch bare. Otherwise a harvested flower
// can be immediately replaced by its decorative counterpart on the next mesh.
function occupiedOrCleared(world, x, y, z) {
  return BLOCKS[world.get(x, y, z)]?.render === 'cross' ||
    world.edits?.get(world.idx(x, y, z)) === B.AIR;
}

function tileChecksum(world, tile) {
  let hash = 0x811c9dc5;
  // Include the material as well as the height so same-height replacements invalidate the tile.
  for (let z = tile.z - 2; z < tile.z + TILE + 2; z++) {
    for (let x = tile.x - 2; x < tile.x + TILE + 2; x++) {
      const y = world.groundY(x, z);
      const cover = occupiedOrCleared(world, x, y + 1, z) ? 1 << 16 : 0;
      hash = Math.imul(hash ^ (cover | y << 8 | world.get(x, y, z)), 0x01000193);
    }
  }
  return hash;
}

function overlapsBuilding(tile, b) {
  const dx = Math.abs(wdelta(tile.x + TILE / 2, b.cx)) - TILE / 2;
  const dz = Math.abs(wdelta(tile.z + TILE / 2, b.cz)) - TILE / 2;
  const radius = (b.def.ls || 0) + FOOTPRINT_PAD;
  return (dx < b.w / 2 + FOOTPRINT_PAD && dz < b.d / 2 + FOOTPRINT_PAD) ||
    (b.def.ls && Math.max(0, dx) ** 2 + Math.max(0, dz) ** 2 < radius ** 2);
}

function insideBuilding(x, z, buildings, stone = false) {
  return buildings.some((b) => {
    const dx = wdelta(x, b.cx), dz = wdelta(z, b.cz);
    return (Math.abs(dx) < b.w / 2 + FOOTPRINT_PAD && Math.abs(dz) < b.d / 2 + FOOTPRINT_PAD) ||
      // The wreck's breathable field extends well beyond its physical footprint.
      (b.def.ls && !(stone && b.type === 'wreck') && dx * dx + dz * dz < (b.def.ls + FOOTPRINT_PAD) ** 2);
  });
}

// Visibility compacts an ordered prefix. A newly exposed slot can still
// match the CPU copy from an earlier view, even when its last upload was
// shorter. Grow the upload on that transition, including the colour or seed.
function uploadPrefix(batch) {
  const { mesh, extra } = batch, { instanceMatrix, count } = mesh;
  if (!count) return;
  if (batch.version === instanceMatrix.version) {
    if (count <= batch.count) return;
    instanceMatrix.needsUpdate = extra.needsUpdate = true;
  }
  batch.version = instanceMatrix.version;
  batch.count = count;
  for (const attr of [instanceMatrix, extra]) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count * attr.itemSize);
  }
}

export class Scatter {
  constructor(scene) {
    this.scene = scene;
    this.tiles = new Map();
    this.surfaceCache = new WeakMap();
    this.buildings = [];
    this.uniforms = {
      range: { value: RANGE },
      player: { value: new THREE.Vector2() }, green: { value: 0 }, time: { value: 0 },
      wind: { value: .18 }, glow: { value: .08 },
      contact: { value: new THREE.Vector4(0, 0, 0, 0) }, trail: { value: new THREE.Vector4(0, 0, 0, 0) },
    };
    const geometries = [
      pebbleGeometry(31, 0), pebbleGeometry(53, 1), pebbleGeometry(79, 1),
      pebbleGeometry(101, 0), grassGeometry(), flowerGeometry(),
    ];
    this.meshes = geometries.map((geometry, kind) => {
      const capacity = ATTEMPTS[kind] * MAX_TILES;
      if (kind >= 4) {
        const seeds = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
        geometry.setAttribute('aScatterSeed', seeds.setUsage(THREE.DynamicDrawUsage));
      }
      const mesh = new THREE.InstancedMesh(geometry, scatterMaterial(this.uniforms, kind), capacity);
      mesh.name = ['Small pebbles', 'Medium pebbles', 'Large pebbles', 'Shards and ripples', 'Grass tufts', 'Alien flowers'][kind];
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Allocate before shader warmup so instancing colors are part of the rock programs.
      if (kind < 4) mesh.setColorAt(0, new THREE.Color());
      if (mesh.instanceColor) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    });
    this.uploads = this.meshes.map(mesh => ({
      mesh, extra: mesh.instanceColor ?? mesh.geometry.attributes.aScatterSeed,
    }));
    this.lastView = { projection: new THREE.Matrix4(), inverse: new THREE.Matrix4() };
    this.normal = new THREE.Vector3();
    this.yaw = new THREE.Quaternion();
    // No Object3D Euler synchronisation is needed to compose each instance.
    this.orientation = new THREE.Quaternion();
    this.instance = new THREE.Object3D();
    this.color = new THREE.Color();
    this.poll = 0;
  }

  updateContact(p, dt) {
    const { contact, trail, green } = this.uniforms;
    const point = contact.value, sweep = trail.value;
    if (!green.value) { point.w = 0; return; }
    const rover = G.expedition?.riding ? G.expedition : null;
    const actor = rover ?? G.player;
    if (this.world !== G.world || actor !== this.contactActor) {
      this.contactActor = actor;
      point.w = 0;
    }
    // Release the last footprint in place when the pilot leaves the ground.
    if (!actor.body?.grounded || actor.jetting || actor.swimming || actor.dead) {
      point.w = Math.max(0, point.w - dt * 5);
      return;
    }
    const x = rover ? near(rover.p.x, p.x) : p.x, z = rover ? near(rover.p.z, p.z) : p.z;
    const y = rover ? rover.rideHeight ?? rover.p.y : p.y + (actor.footOff || 0);
    const dx = wdelta(point.x, x), dz = wdelta(point.z, z);
    // Integrate a moving target over the frame so the trail has the same
    // length at low frame rates. Drop it on cuts and changes of floor.
    const continuous = point.w > 0 && dx*dx + dz*dz < 4 && Math.abs(y - point.y) < .7;
    const decay = continuous ? Math.exp(-8 * dt) : 0;
    const travel = continuous && dt > 0 ? (1 - decay) / (8 * dt) : decay;
    sweep.set(sweep.x * decay + dx * travel, sweep.y * decay + dz * travel,
      rover ? Math.cos(rover.yaw) : 0, rover ? -Math.sin(rover.yaw) : 0);
    if (sweep.x*sweep.x + sweep.y*sweep.y < 1e-6) sweep.x = sweep.y = 0;
    point.set(x, y, z, Math.min(1, point.w + dt * 12));
  }

  update(dt, tileBudget = Infinity) {
    const world = G.world, p = G.player?.p;
    if (!world || !p) return;
    const u = this.uniforms;
    u.player.value.set(p.x, p.z);
    u.green.value = clamp(((G.terraform?.s?.bio ?? 0) - 1) / 99, 0, 1);
    u.time.value += dt;
    u.wind.value = .18 + .24 * (G.env.storm || 0);
    u.glow.value = .08 + .1 * (G.sky?.night ?? 0);
    this.updateContact(p, dt);

    const tx = Math.floor(p.x / TILE), tz = Math.floor(p.z / TILE);
    const range = G.renderTier === 'low' ? LOW_RANGE : RANGE;
    let repack = world !== this.world || tx !== this.tx || tz !== this.tz || u.range.value !== range;
    u.range.value = range;
    if (world !== this.world) {
      this.world = world;
      this.tiles.clear();
    }
    if (repack) this.selectTiles(tx, tz);

    const buildings = G.buildings?.list ?? [];
    const buildingsChanged = buildings.length !== this.buildings.length ||
      this.buildings.some((b, i) => b !== buildings[i]);
    if (buildingsChanged) {
      const changed = this.buildings.filter((b) => !buildings.includes(b))
        .concat(buildings.filter((b) => !this.buildings.includes(b)));
      this.buildings = buildings.slice();
      for (const tile of this.tiles.values()) {
        if (changed.some((b) => overlapsBuilding(tile, b))) tile.entries = null;
      }
    }
    this.poll -= dt;
    const poll = this.poll <= 0;
    if (poll) this.poll = 0.5;
    // Remeshing can move the surface even if this tile's top voxels
    // haven't changed. Refresh affected tiles on the same frame as the mesh.
    if (G.chunks?.world === world) {
      // Adjacent tiles share surface chunks. Check each geometry once in
      // steady state, then use the tile lists to rebuild just the affected area.
      if (repack || buildingsChanged || !this.sources?.every(sourceUnchanged)) {
        const sources = new Map();
        for (const tile of this.tiles.values()) {
          if (!tile.entries || !tile.sources?.every(sourceUnchanged)) {
            // The high approach never sees nearby pebbles. Keep the source
            // cache invalid until the full batch can be published, even
            // when a checkpoint skips the rest of the approach.
            if (tileBudget <= 0) {
              this.sources = null;
              this.packPending = true;
              for (const mesh of this.meshes) mesh.count = 0;
              return;
            }
            tileBudget--;
            this.buildTile(world, tile);
            repack = true;
          }
          for (const source of tile.sources) sources.set(source.key, source);
        }
        this.sources = [...sources.values()];
      }
    } else if (repack || this.packPending || buildingsChanged || poll) {
      this.sources = null;
      for (const tile of this.tiles.values()) {
        if (tile.entries && !poll) continue;
        const checksum = tileChecksum(world, tile);
        if (tile.entries && tile.checksum === checksum) continue;
        this.buildTile(world, tile);
        tile.checksum = checksum;
        repack = true;
      }
    }
    repack ||= this.packPending;
    if (repack) {
      this.pack(p);
      this.packPending = false;
    }
    for (let kind = 4; kind < this.meshes.length; kind++) {
      this.meshes[kind].visible = u.green.value > 0;
    }
    const cam = G.camera;
    // A cut or teleport can move the player before the camera catches up.
    if ((G.renderTier ?? G.settings.quality) !== 'high' && mainSurfaceView(G, this.scene, cam) &&
        !this.meshes.some(mesh => mesh.castShadow || mesh.parent !== this.scene) &&
        Math.hypot(cam.position.x - p.x, cam.position.z - p.z) <= RANGE) {
      // Wind, growth and colour animate in the shader inside the same bounds.
      // Only reuse a selection after checking the current camera transform.
      const last = this.lastView, curve = curveU.uCurve.value, plants = u.green.value > 0;
      if (this.view && !repack && last.x === p.x && last.z === p.z && last.plants === plants &&
          last.cx === cam.position.x && last.cz === cam.position.z && last.curve === curve &&
          last.system === cam.coordinateSystem && last.reversed === cam.reversedDepth) {
        cam.updateWorldMatrix(true, false);
        if (last.projection.equals(cam.projectionMatrix) && last.inverse.equals(cam.matrixWorldInverse)) return;
      }
      // The shadow slides up to .36 local units and the blades bend in wind.
      if (!this.view) this.view = new InstanceVisibility(this.meshes, .4);
      else if (repack) this.view.capture();
      this.view.select(cam, null, (sphere, frustum) => {
        const { x, z } = sphere.center;
        const range2 = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (range2 > (range + .01) ** 2) return false;
        if (range2 < 12 ** 2 && range === RANGE) return true;
        const d2 = (x - cam.position.x) ** 2 + (z - cam.position.z) ** 2;
        sphere.center.y -= curve * d2;
        // Cover the change in curvature over the whole instance.
        sphere.radius *= 1 + Math.abs(curve) * (2 * Math.sqrt(d2) + sphere.radius);
        return frustum.intersectsSphere(sphere);
      });
      last.projection.copy(cam.projectionMatrix);
      last.inverse.copy(cam.matrixWorldInverse);
      last.x = p.x; last.z = p.z; last.plants = plants; last.curve = curve;
      last.cx = cam.position.x; last.cz = cam.position.z;
      last.system = cam.coordinateSystem; last.reversed = cam.reversedDepth;
    } else if (this.view) {
      if (!repack) this.view.restore();
      this.view = null;
    }
    for (const batch of this.uploads) uploadPrefix(batch);
  }

  selectTiles(tx, tz) {
    const tiles = new Map();
    for (let dz = -RING; dz <= RING; dz++) for (let dx = -RING; dx <= RING; dx++) {
      // Include every tile that could be visible from anywhere in the player's current tile.
      const sx = Math.max(0, Math.abs(dx) - 1) * TILE;
      const sz = Math.max(0, Math.abs(dz) - 1) * TILE;
      if (sx * sx + sz * sz >= this.uniforms.range.value ** 2) continue;
      const x = wrapi((tx + dx) * TILE), z = wrapi((tz + dz) * TILE);
      const key = z / TILE * TILES + x / TILE;
      tiles.set(key, this.tiles.get(key) ?? { key, x, z, entries: null });
    }
    this.tiles = tiles;
    this.tx = tx;
    this.tz = tz;
  }

  *chunkOrigins(tile) {
    // A Surface Nets triangle can extend just past its owning chunk's bounds.
    for (let cz = Math.floor((tile.z - 2) / CS); cz <= Math.floor((tile.z + TILE + 1) / CS); cz++) {
      for (let cx = Math.floor((tile.x - 2) / CS); cx <= Math.floor((tile.x + TILE + 1) / CS); cx++) {
        const key = wrapi(cz * CS) / CS * NC + wrapi(cx * CS) / CS;
        yield { key, x: cx * CS, z: cz * CS };
      }
    }
  }

  // Height edits leave X/Z unchanged, so the existing triangle bins stay valid.
  surfaceChunk(geometry, x, z) {
    if (!this.surfaceCache.has(geometry)) this.surfaceCache.set(geometry, surfaceBins(geometry.attributes.position.array));
    return { x, z, data: this.surfaceCache.get(geometry) };
  }

  buildTile(world, tile) {
    const buildings = this.buildings.filter((b) => overlapsBuilding(tile, b));
    const renderer = G.chunks?.world === world ? G.chunks : null;
    const chunks = [];
    tile.sources = renderer ? [] : null;
    if (renderer) for (const origin of this.chunkOrigins(tile)) {
      const chunk = renderer.chunks[origin.key];
      const geometry = chunk.meshes.terrain?.geometry;
      tile.sources.push({ key: origin.key, chunk, id: geometry?.id, version: geometry?.attributes.position.version });
      if (!geometry) continue;
      chunks.push(this.surfaceChunk(geometry, origin.x, origin.z));
    }

    const deposits = findDeposits(world, tile, TILE,
      (x, z, id) => GROUND[id] && !insideBuilding(x, z, buildings, true));
    tile.entries = [];
    for (let kind = 0; kind < ATTEMPTS.length; kind++) for (let i = 0; i < ATTEMPTS[kind]; i++) {
      // Trade one loose pebble on open ground for denser deposits at walls.
      if (!deposits.length && kind === 0 && i === ATTEMPTS[0] - 1) continue;
      const slot = kind * 16 + i;
      const random = (channel) => hash2(tile.key, slot, channel);
      const pebble = kind < 3;
      const ripple = kind === 3 && i >= 3;
      const stone = pebble || (kind === 3 && !ripple);
      const point = stone ? stonePosition(tile, TILE, deposits, kind, i, random) :
        { x: tile.x + random(11) * TILE, z: tile.z + random(19) * TILE };
      if (!point) continue;
      const { x, z, cliff } = point;
      const ix = Math.floor(x), iz = Math.floor(z);
      const ground = world.groundY(ix, iz);
      const id = world.get(ix, ground, iz);
      if (!GROUND[id] || insideBuilding(x, z, buildings, stone)) continue;
      if (kind >= 4 && occupiedOrCleared(world, ix, ground + 1, iz)) continue;
      const left = world.groundY(ix - 1, iz), right = world.groundY(ix + 1, iz);
      const back = world.groundY(ix, iz - 1), front = world.groundY(ix, iz + 1);
      if (Math.max(ground, left, right, back, front) - Math.min(ground, left, right, back, front) > 1.5) continue;
      const slope = { dx: (right - left) / 2, dz: (front - back) / 2 };
      // groundY is the top voxel's index. Its flat upper face is one metre above it.
      const top = ground + 1;
      const y = renderer ? surfaceY(chunks, x, z, top, stone ? slope : null) :
        top + slope.dx * (x - ix - 0.5) + slope.dz * (z - iz - 0.5);
      const { dx, dz } = slope;
      if (stone && dx * dx + dz * dz > 1.2) continue;
      if (!Number.isFinite(y)) continue;

      if (ripple && id !== B.SAND && id !== B.DARKSAND && id !== B.REGOLITH) continue;
      const r = random(23);
      const sizes = cliff ? TALUS_SIZES[kind] : PEBBLE_SIZES[kind];
      const size = sizes ? lerp(sizes[0], sizes[1], r) :
        kind === 3 ? lerp(0.18, ripple ? 0.46 : 0.37, r) : lerp(0.66, 1.22, r);
      const height = kind === 2 ? lerp(0.52, 0.82, random(47)) : ripple ? 0.17 :
        kind === 3 ? 0.4 : pebble ? lerp(0.61, 1.05, random(47)) : 1;
      const width = ripple ? 0.37 : stone ? lerp(0.54, 1.04, random(43)) : 1;
      const seed = kind >= 4 ? lerp(id === B.GRASS ? 0 : 0.12, kind === 5 ? 0.86 : 0.82, random(41)) : 0;
      const entry = {
        kind, stone, x, y: y + (kind < 4 ? 0.002 : -0.012), z, dx, dz, size, height, width, seed,
        yaw: random(31) * Math.PI * 2, tint: GROUND[id],
        shade: lerp(stone ? 0.63 : 0.76, ripple ? 1.32 : 1.16, random(37)),
      };
      if (stone || ripple) shapeStone(entry, id, cliff, random);
      // Read neighbouring seams after excavation, without placing objects on
      // ore, ice or hive crust. These neighbours are in the tile checksum.
      if (stone && random(57) < .63) {
        const edge = [world.get(ix - 1, left, iz), world.get(ix + 1, right, iz),
          world.get(ix, back, iz - 1), world.get(ix, front, iz + 1)];
        if (edge.includes(B.HIVE)) entry.tint = 0x60485d;
        else if (edge.includes(B.ICE)) entry.tint = 0x938581;
        else if (edge.includes(B.METEORITE)) entry.tint = 0x524042;
        else if (edge.includes(B.IRON_ORE)) entry.tint = 0x91452c;
      }
      tile.entries.push(entry);
    }
  }

  pack(p) {
    for (const mesh of this.meshes) mesh.count = 0;
    const obj = this.instance;
    for (const tile of this.tiles.values()) {
      const offsetX = near(tile.x, p.x) - tile.x, offsetZ = near(tile.z, p.z) - tile.z;
      for (const e of tile.entries) {
        const mesh = this.meshes[e.kind], index = mesh.count++;
        obj.position.set(surfaceCoord(e.x + offsetX), e.y, surfaceCoord(e.z + offsetZ));
        this.normal.set(-e.dx, 1, -e.dz).normalize();
        this.yaw.setFromAxisAngle(UP, e.yaw);
        this.orientation.setFromUnitVectors(UP, this.normal).multiply(this.yaw);
        obj.scale.set(e.size, e.size * e.height, e.size * e.width);
        obj.matrix.compose(obj.position, this.orientation, obj.scale);
        mesh.setMatrixAt(index, obj.matrix);
        if (e.kind < 4) {
          if (!stoneTints.has(e.tint)) stoneTints.set(e.tint, new THREE.Color(e.tint));
          mesh.setColorAt(index, this.color.copy(stoneTints.get(e.tint)).multiplyScalar(e.shade));
        } else mesh.geometry.attributes.aScatterSeed.setX(index, e.seed);
      }
    }
    for (const mesh of this.meshes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      else mesh.geometry.attributes.aScatterSeed.needsUpdate = true;
    }
  }
}
