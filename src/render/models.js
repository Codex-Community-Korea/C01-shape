import * as THREE from 'three';
import { MIN_POWER } from '../core/constants.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { detailify } from './pbr.js';
import { showDamage } from './facility-damage.js';
import { createSolaceModel, createSolaceRocket } from './ship.js';

import { attachPodShell } from './pod-shell.js';
import { addHabitat } from './habitat-shell.js';
import { mountGlasshouse } from './glasshouse.js';
import { buildFoundry } from './foundry.js';
import { solarArray, radioTower, landingDeck, taskLight, colonyFlag } from './power-yard.js';

const geometryCache = new Map();
const detailLevels = new WeakMap();
const materialCache = new Map();
const C = {
  hull: '#e8e4dc', grey: '#a8a29a', metal: '#3a3d44', orange: '#e8742c',
  yellow: '#f2c230', navy: '#1b2a52', glass: '#9fd8ff', cyan: '#5ff3ff',
  warm: '#ffb347', magenta: '#ff4fd8', green: '#7dff9a', red: '#ff4b32',
  soil: '#714332', dark: '#20242a', plant: '#548a55', violet: '#8789ff', sand: '#b49b77'
};

function geometry(key, make, pitch, coarse) {
  if (!geometryCache.has(key)) {
    const g = make();
    geometryCache.set(key, g);
    if (coarse) detailLevels.set(g, { pitch, coarse, geometry: null });
  }
  return geometryCache.get(key);
}

// The threshold is metres per pixel in model space. Keep the same radii,
// closed ends and smooth normals, with fewer samples around small curves.
// Custom shells, glass and unregistered meshes always keep their originals.
export function buildingDetail(mesh, metresPerPixel) {
  const level = detailLevels.get(mesh.geometry);
  if (!level || mesh.material.transparent || level.pitch * mesh.matrixWorld.getMaxScaleOnAxis() > metresPerPixel) return;
  return level.geometry ??= level.coarse();
}

function boxGeo(x, y, z) {
  // bevelled edges catch highlights; the radius follows the thinnest side so slabs and rods stay crisp
  const r = Math.min(0.07, Math.min(x, y, z) * 0.2);
  return geometry(`box:${x}:${y}:${z}`, () => new RoundedBoxGeometry(x, y, z, 2, r),
    r / 2, () => new RoundedBoxGeometry(x, y, z, 1, r));
}
function cylinderGeo(rt, rb, h, seg = 16) {
  return geometry(`cyl:${rt}:${rb}:${h}:${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, Math.max(seg, 28)),
    Math.max(rt, rb) / 12, () => new THREE.CylinderGeometry(rt, rb, h, 12));
}
function sphereGeo(x, y = x, z = x, w = 16, h = 12) {
  return geometry(`sphere:${x}:${y}:${z}:${w}:${h}`, () => new THREE.SphereGeometry(1, Math.max(w, 32), Math.max(h, 22)),
    1 / 16, () => new THREE.SphereGeometry(1, 16, 10));
}
function torusGeo(r, tube, seg = 16, tubeSeg = 6) {
  return geometry(`torus:${r}:${tube}:${seg}:${tubeSeg}`, () => new THREE.TorusGeometry(r, tube, Math.max(tubeSeg, 10), Math.max(seg, 40)));
}

function material(color, opts = {}) {
  if (color && color.isMaterial) return color;
  const key = `${color}:${JSON.stringify(opts)}`;
  if (!materialCache.has(key)) {
    // metal-ish greys and darks read as bare metal, everything else as painted composite
    const c = new THREE.Color(color), lum = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
    const metallic = color === C.metal || color === C.dark || color === C.grey;
    const m = new THREE.MeshStandardMaterial({ color, roughness: metallic ? 0.38 : 0.48, metalness: metallic ? 0.75 : 0.06, ...opts });
    if (!opts.transparent && !opts.emissive) detailify(m, lum < 0.08 ? 0.5 : 1);
    materialCache.set(key, m);
  }
  return materialCache.get(key);
}
function glowMaterial(color, intensity = 2.8, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: intensity, ...opts
  });
}
function glassMaterial() {
  return material(C.glass, { transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.1, depthWrite: false });
}

function node(parent, name, x = 0, y = 0, z = 0) {
  const obj = new THREE.Group();
  obj.name = name;
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}
function partMesh(parent, name, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, opts = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = opts.castShadow !== false && !opts.tiny;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function cube(parent, name, x, y, z, sx, sy, sz, color, opts) {
  return partMesh(parent, name, boxGeo(sx, sy, sz), opts?.glow ? glowMaterial(color, opts.intensity, opts.material) : material(color, opts?.material), x, y, z, 1, 1, 1, opts);
}
function cyl(parent, name, x, y, z, rt, rb, h, color, seg = 16, opts = {}) {
  return partMesh(parent, name, cylinderGeo(rt, rb, h, seg), opts.glow ? glowMaterial(color, opts.intensity, opts.material) : material(color, opts.material), x, y, z, 1, 1, 1, opts);
}
function ball(parent, name, x, y, z, sx, sy, sz, color, opts = {}) {
  return partMesh(parent, name, sphereGeo(), opts.glow ? glowMaterial(color, opts.intensity, opts.material) : material(color, opts.material), x, y, z, sx, sy, sz, opts);
}
function ring(parent, name, x, y, z, radius, tube, color, opts = {}) {
  return partMesh(parent, name, torusGeo(radius, tube), opts.glow ? glowMaterial(color, opts.intensity, opts.material) : material(color, opts.material), x, y, z, 1, 1, 1, opts);
}
function orientX(obj) { obj.rotation.x = Math.PI / 2; return obj; }
function line(parent, name, a, b, radius, color) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
  const delta = end.clone().sub(start);
  const m = cyl(parent, name, ...(start.clone().add(end).multiplyScalar(0.5).toArray()), radius, radius, delta.length(), color, 8, { tiny: true });
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  return m;
}
function makeResult(group, parts = {}, update = () => {}) { return { group, parts, update }; }
function updateGlow(meshes, power, active, night) {
  // Exterior lighting stays dim at the emergency set point.
  const mult = active && power > MIN_POWER ? 1 : 0.15;
  for (const mesh of meshes) mesh.material.emissiveIntensity = (mesh.userData.baseGlow ?? 2.0) * mult * (1 + night * 0.15);
}
function trackGlow(mesh, list, intensity = 2.8) {
  mesh.userData.baseGlow = intensity;
  list.push(mesh);
  return mesh;
}
function addWindow(parent, x, y, z, radius = 0.18, color = C.warm, intensity = 2.8) {
  const w = ball(parent, 'window-glow', x, y, z, radius, radius, radius * 0.4, color, { glow: true, intensity, tiny: true });
  return w;
}
function addFan(parent, x, y, z, radius, blades = 4) {
  const rotor = node(parent, 'fan-rotor', x, y, z);
  cyl(rotor, 'fan-hub', 0, 0, 0, radius * 0.14, radius * 0.14, 0.1, C.metal, 12, { tiny: true });
  for (let i = 0; i < blades; i++) {
    const blade = cube(rotor, 'fan-blade', 0, 0, 0, radius * 0.9, 0.055, 0.13, C.grey, { tiny: true });
    blade.rotation.y = (i / blades) * Math.PI * 2;
    blade.position.x = Math.cos(blade.rotation.y) * radius * 0.42;
    blade.position.z = Math.sin(blade.rotation.y) * radius * 0.42;
  }
  return rotor;
}

export const BUILDING_TYPES = [
  'hab', 'solar', 'extractor', 'oxygen', 'battery', 'refinery', 'greenhouse', 'turret',
  'shield', 'atmos', 'heater', 'comet', 'seeder', 'comms', 'house', 'pad', 'lab',
  'factory', 'reactor', 'launchpad', 'lamp', 'flag', 'rose', 'stabilizer', 'medbay', 'magnet', 'bunker'
];

// Merged industrial shells have one origin below the casing. Keep explicit
// local service points so staff look at the equipment rather than the floor.
const servicePoints = {
  factory: [[2.03, 1.21, 3.14]],
  battery: [[0, .82, .556]],
  reactor: [[1.28, 1.89, 1.11]],
  extractor: [[1.38, 1.06, -.44]],
  refinery: [[-1.58, 1.57, 0]],
  pad: [[3.09, 1.07, 2.65]],
  seeder: [[0, 1.6, 0]],
  greenhouse: [-1,1].flatMap(s => [-2.2,0,2.2].map(z => [1.54*s, .83, z])),
};

export function createBuildingModel(type) {
  if (!BUILDING_TYPES.includes(type)) throw new Error(`Unknown building type: ${type}`);
  const group = new THREE.Group();
  group.name = `building-${type}`;
  const parts = {};
  const glow = [];
  const fans = [];
  const animators = [];
  const addGlow = (mesh, intensity) => trackGlow(mesh, glow, intensity);

  switch (type) {
    case 'hab':
    case 'house': {
      animators.push(addHabitat(group, type, addGlow, geometry));
      break;
    }
    case 'solar': { // The bearing slews in azimuth before the hinge tilts.
      const panel = parts.panel = node(group, 'solar-panel', 0, 1.64, 0);
      panel.rotation.order = 'YXZ';
      solarArray(group, panel, geometry);
      addGlow(cube(group, 'status-light', 0, .934, .363, .205, .045, .023, '#ffd091',
        { glow: true, intensity: 2.6, tiny: true }), 2.6);
      animators.push((ctx, dt) => {
        if (!ctx.active) return;
        const sun = ctx.sunDir;
        const day = sun && sun.y >= 0;
        const desired = day ? Math.atan2(sun.x, sun.z) - group.rotation.y : 0;
        const delta = desired - panel.rotation.y;
        const tilt = day ? Math.acos(THREE.MathUtils.clamp(sun.y, 0, 1)) : 0;
        panel.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-2 * dt));
        panel.rotation.x = THREE.MathUtils.damp(panel.rotation.x, tilt, 2, dt);
      });
      break;
    }
    case 'comms': { // The feed and obstruction beacon turn with the reflector.
      const dish = parts.dish = node(group, 'comms-dish', 0, 6.26, 0);
      radioTower(group, dish, geometry);
      const warning = addGlow(cyl(dish, 'warning-light', 0, 1.514, -.35, .066, .074, .171, C.red, 12,
        { glow: true, intensity: 3, tiny: true }), 3);
      animators.push(ctx => {
        if (ctx.active) {
          dish.rotation.y = ctx.t * .28;
          warning.visible = Math.sin(ctx.t * 5) > 0;
        } else warning.visible = true;
      });
      break;
    }
    case 'pad': { // Recessed lights chase around the touchdown markings.
      landingDeck(group, geometry);
      const lens = addGlow(cube(group, 'landing-light', 0, .357, 0, .309, .058, .098, '#ffc279',
        { glow: true, intensity: 2.5, tiny: true }), 2.5);
      const lights = [];
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        const light = i ? lens.clone() : lens;
        if (i) group.add(light);
        light.rotation.y = a;
        light.position.set(Math.sin(a) * 3.05, .357, Math.cos(a) * 3.05);
        lights.push(light);
      }
      animators.push(ctx => {
        const powered = ctx.active;
        for (let i = 0; i < lights.length; i++) lights[i].visible = !powered || Math.floor(ctx.t * 4 + i) % 12 < 4;
      });
      break;
    }
    case 'lamp': { // Shielded, warm pool of light under a cantilevered hood.
      taskLight(group, geometry);
      const lamp = addGlow(cube(group, 'lamp-head', .287, 3.058, 0, .556, .103, .323, '#ffcc8d',
        { glow: true, intensity: 3.2, tiny: true }), 3.2);
      animators.push(ctx => { lamp.material.emissiveIntensity = (ctx.active && ctx.power > MIN_POWER ? 1 : .15) * (.8 + ctx.night * 1.6); });
      break;
    }
    case 'flag': {
      const cloth = parts.cloth = node(group, 'flag-cloth', -.32, 2.86, 0);
      const wave = colonyFlag(group, cloth, geometry);
      animators.push(ctx => {
        if (ctx.active) wave(ctx.t);
      });
      break;
    }
    case 'extractor':
    case 'oxygen':
    case 'battery':
    case 'refinery':
    case 'atmos':
    case 'heater':
    case 'factory':
    case 'reactor':
      buildFoundry(type, { group, parts, fans, animators, addGlow, geometry, partMesh, glowMaterial, node });
      break;
    case 'greenhouse': {
      animators.push(mountGlasshouse(type, group, geometry, addGlow));
      break;
    }
    case 'seeder': {
      animators.push(mountGlasshouse(type, group, geometry, addGlow));
      break;
    }
    case 'turret': { // Yawing mount with an independently pitching barrel.
      cyl(group, 'octagonal-base', 0, 0.22, 0, 0.88, 0.88, 0.44, C.metal, 8);
      const head = node(group, 'turret-head', 0, 0.95, 0);
      parts.head = head;
      ball(head, 'armored-head', 0, 0.35, 0, 0.7, 0.55, 0.65, C.hull);
      const barrel = node(head, 'turret-barrel', 0, 0.42, 0.3);
      parts.barrel = barrel;
      for (const x of [-0.2, 0.2]) {
        orientX(cyl(barrel, 'gun-barrel', x, 0, 0.38, 0.09, 0.11, 0.8, C.metal, 12));
        addGlow(orientX(cyl(barrel, 'muzzle-glow', x, 0, 0.83, 0.07, 0.07, 0.12, C.cyan, 12, { glow: true, intensity: 3.4, tiny: true })), 3.4);
      }
      parts.muzzle = node(barrel, 'muzzle', 0, 0, 0.92);
      animators.push((ctx) => {
        if (ctx.active) {
          head.rotation.y = ctx.aimYaw ?? 0;
          barrel.rotation.x = -(ctx.aimPitch ?? 0);
        }
        for (const m of glow) if (m.name === 'muzzle-glow') m.material.emissiveIntensity = 3.4 * (ctx.fire ?? 0);
      });
      break;
    }
    case 'shield': { // Core pylon surrounded by slowly orbiting field rings.
      cyl(group, 'shield-pylon', 0, 1.25, 0, 0.65, 0.85, 2.5, C.metal);
      addGlow(ball(group, 'shield-core', 0, 2.5, 0, 0.6, 0.6, 0.6, C.cyan, { glow: true, intensity: 3.5 }), 3.5);
      for (const [y, r] of [[2.3, 1.15], [2.65, 1.35], [2.9, 1.05]]) {
        const orb = ring(group, 'shield-orbit', 0, y, 0, r, 0.035, C.cyan, { glow: true, intensity: 2.6, tiny: true });
        orb.rotation.x = Math.PI / 2 + y * 0.4;
        animators.push((ctx, dt) => { if (ctx.active) orb.rotation.y += dt * (y - 2.1); });
        addGlow(orb, 2.6);
      }
      break;
    }
    case 'comet': { // Rotating guidance dish and elevated beacon.
      cyl(group, 'beacon-tower', 0, 2.65, 0, 0.18, 0.3, 5.3, C.metal);
      const dish = node(group, 'guidance-dish', 0, 5.2, 0);
      parts.dish = dish;
      const dishGeo = geometry('dish:0.95:16', () => new THREE.SphereGeometry(0.95, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2));
      const bowl = partMesh(dish, 'dish-bowl', dishGeo, material(C.hull), 0, 0, 0, 1, 0.35, 1);
      bowl.rotation.x = Math.PI;
      line(dish, 'dish-support', [0, 0, 0], [0, -0.7, 0], 0.055, C.grey);
      const beacon = addGlow(ball(group, 'magenta-beacon', 0, 5.78, 0, 0.2, 0.2, 0.2, C.magenta, { glow: true, intensity: 3.5 }), 3.5);
      animators.push((ctx) => {
        if (ctx.active) {
          dish.rotation.y = (ctx.t ?? 0) * 0.35;
          beacon.material.emissiveIntensity = 2.7 + Math.sin((ctx.t ?? 0) * 2) * 0.6;
        }
      });
      break;
    }
    case 'lab': { // Research block topped by a hovering holographic planet.
      cube(group, 'lab-body', 0, 1, 0, 4.2, 2, 4.2, C.hull);
      ball(group, 'glass-dome', 0, 2.8, 0, 1.9, 1.35, 1.9, C.glass, { material: { transparent: true, opacity: 0.35, roughness: 0.05, depthWrite: false } });
      for (const x of [-1.45, 1.45]) for (const z of [-1.45, 1.45]) cube(group, 'corner-pillar', x, 1.05, z, 0.28, 2.1, 0.28, C.grey);
      const holo = node(group, 'hologram', 0, 4.15, 0);
      parts.hologram = holo;
      addGlow(ball(holo, 'hologram-planet', 0, 0, 0, 0.42, 0.42, 0.42, C.cyan, { glow: true, intensity: 3 }), 3);
      ring(holo, 'hologram-orbit', 0, 0, 0, 0.7, 0.025, C.cyan, { glow: true, intensity: 2.4, tiny: true }).rotation.x = Math.PI / 2;
      animators.push((ctx) => {
        if (ctx.active) {
          holo.rotation.y = (ctx.t ?? 0) * 0.5;
          holo.position.y = 4.15 + Math.sin((ctx.t ?? 0) * 1.6) * 0.12;
        }
      });
      break;
    }
    case 'stabilizer': { // Hydraulic ram suspended from a three-legged drill frame.
      cyl(group, 'bore-collar', 0, 0.09, 0, 0.47, 0.57, 0.18, C.dark);
      cyl(group, 'hydraulic-cylinder', 0, 2.3, 0, 0.32, 0.37, 1.7, C.metal);
      cyl(group, 'cylinder-gland', 0, 1.49, 0, 0.39, 0.36, 0.2, C.grey);
      cyl(group, 'tripod-hub', 0, 3.37, 0, 0.46, 0.56, 0.54, C.metal);
      ball(group, 'hub-cover', 0, 3.62, 0, 0.46, 0.35, 0.46, C.orange);
      const piston = node(group, 'piston');
      cyl(piston, 'piston-rod', 0, 0.97, 0, 0.18, 0.18, 1.65, C.hull);
      cyl(piston, 'piston-head', 0, 0.31, 0, 0.29, 0.22, 0.3, C.grey);

      for (let i = 0; i < 3; i++) {
        const leg = node(group, 'tripod-leg');
        leg.rotation.y = i * Math.PI * 2 / 3;
        cube(leg, 'anchor-foot', 0, 0.15, 1.17, 0.53, 0.3, 0.58, C.metal);
        line(leg, 'main-strut', [0, 0.28, 1.19], [0, 3.41, 0.39], 0.21, C.grey);
        line(leg, 'lower-brace', [0, 0.4, 1.03], [0, 2.05, 0.34], 0.1, C.metal);
        ball(leg, 'upper-joint', 0, 3.2, 0.47, 0.25, 0.27, 0.24, C.metal);
        cube(leg, 'beacon-housing', 0, 1.67, 0.99, 0.34, 0.26, 0.24, C.dark);
        addGlow(ball(leg, 'warning-beacon', 0, 1.69, 1.11, 0.1, 0.08, 0.06, C.warm, { glow: true, tiny: true }), 2.2);
      }

      const pulses = [0, 1].map(() => orientX(addGlow(ring(group, 'seismic-pulse', 0, 0.075, 0, 0.66, 0.031, C.warm, {
        glow: true, tiny: true, material: { transparent: true, opacity: 0, depthWrite: false }
      }), 2.5)));
      let pulseTime = 0;
      let pumpTime = 0;
      animators.push((ctx, dt) => {
        const powered = ctx.active;
        if (powered) pulseTime += dt * 0.65;
        if (ctx.active && !ctx.damaged) pumpTime += dt * 1.35;
        piston.position.y = Math.sin(pumpTime) * 0.13;
        for (const [i, pulse] of pulses.entries()) {
          const phase = (pulseTime + i * 0.5) % 1;
          const scale = 1 + phase * 1.1;
          pulse.scale.set(scale, scale, 1);
          pulse.material.opacity = powered ? 0.78 * (1 - phase) : 0;
          if (powered) pulse.material.emissiveIntensity = pulse.userData.baseGlow;
        }
      });
      break;
    }
    case 'medbay': { // Rounded clinic with a lit observation window and entry scanner.
      cube(group, 'clinic-plinth', 0, 0.15, 0, 3.74, 0.3, 3.56, C.metal);
      partMesh(group, 'clinic-shell', geometry('medbay-shell', () => new RoundedBoxGeometry(3.62, 2.58, 2.92, 4, 0.4)),
        material(C.hull), 0, 1.62, -0.12);
      cube(group, 'roof-inset', 0, 2.94, -0.33, 1.8, 0.12, 1.35, C.grey);
      for (const x of [-1.79, 1.79]) {
        cube(group, 'lower-side-trim', x, 0.64, -0.12, 0.12, 0.16, 2.35, C.grey);
        cube(group, 'roof-rail', x * 0.73, 2.93, -0.35, 0.14, 0.14, 1.72, C.hull);
      }
      cube(group, 'window-surround', -0.74, 1.38, 1.35, 1.7, 1.16, 0.18, C.metal);
      cube(group, 'window-backing', -0.74, 1.38, 1.46, 1.49, 0.95, 0.06, C.navy);
      for (const x of [-1.2, -0.74, -0.28]) addGlow(addWindow(group, x, 1.44, 1.51, 0.16, C.warm, 1.8), 1.8);
      cube(group, 'observation-glass', -0.74, 1.38, 1.64, 1.49, 0.95, 0.06, glassMaterial(), { castShadow: false });
      cube(group, 'window-mullion', -0.97, 1.38, 1.69, 0.047, 0.99, 0.055, C.grey, { tiny: true });
      cube(group, 'cross-panel', -0.73, 2.38, 1.35, 0.75, 0.66, 0.16, C.hull);
      addGlow(cube(group, 'cross-upright', -0.73, 2.38, 1.45, 0.15, 0.48, 0.05, C.red, { glow: true, tiny: true }), 1.25);
      addGlow(cube(group, 'cross-bar', -0.73, 2.38, 1.46, 0.48, 0.15, 0.05, C.red, { glow: true, tiny: true }), 1.25);

      cube(group, 'entry-surround', 0.89, 1.18, 1.4, 1.21, 1.9, 0.19, C.metal);
      cube(group, 'entry-door', 0.89, 1.16, 1.53, 0.89, 1.68, 0.1, C.grey);
      cube(group, 'entry-seam', 0.89, 1.16, 1.59, 0.035, 1.58, 0.025, C.dark, { tiny: true });
      cube(group, 'threshold-step', 0.89, 0.21, 1.68, 1.26, 0.17, 0.6, C.grey);
      for (const x of [0.37, 1.41]) {
        cyl(group, 'scanner-post', x, 1.12, 1.75, 0.085, 0.11, 1.67, C.grey);
        ball(group, 'scanner-joint', x, 1.96, 1.75, 0.12, 0.13, 0.12, C.hull);
      }
      line(group, 'scanner-lintel', [0.37, 1.96, 1.75], [1.41, 1.96, 1.75], 0.09, C.hull);
      addGlow(ball(group, 'clinic-status', 0.89, 2.19, 1.51, 0.072, 0.072, 0.047, C.green, { glow: true, tiny: true }), 2.1);
      const scanBar = addGlow(cube(group, 'scanner-light-bar', 0.89, 1.1, 1.77, 0.97, 0.038, 0.052, C.cyan, { glow: true, tiny: true }), 2.4);
      let scanTime = 0;
      animators.push((ctx, dt) => {
        if (ctx.active) scanTime += dt * 2;
        scanBar.position.y = 1.1 + Math.sin(scanTime) * 0.68;
      });
      break;
    }
    case 'magnet': { // Stacked field coils and a rotating ring around the upper mast.
      cyl(group, 'tower-foundation', 0, 0.17, 0, 1.39, 1.55, 0.34, C.metal);
      cyl(group, 'mast-socket', 0, 0.5, 0, 0.64, 0.94, 0.48, C.grey);
      cyl(group, 'coil-mast', 0, 2.97, 0, 0.25, 0.42, 5.22, C.metal);
      for (let i = 0; i < 3; i++) {
        const angle = i * Math.PI * 2 / 3;
        const x = Math.cos(angle), z = Math.sin(angle);
        line(group, 'mast-brace', [x * 1.17, 0.32, z * 1.17], [x * 0.32, 1.54, z * 0.32], 0.11, C.grey);
      }
      for (const [y, radius] of [[1.45, 1.17], [2.34, 1.1], [3.23, 1.03], [4.12, 0.96], [5.01, 0.84]]) {
        cyl(group, 'coil-spool', 0, y, 0, radius - 0.08, radius - 0.08, 0.22, C.navy);
        orientX(ring(group, 'coil-winding', 0, y, 0, radius, 0.14, C.metal));
        orientX(addGlow(ring(group, 'coil-field', 0, y + 0.08, 0, radius + 0.09, 0.048, C.violet, { glow: true, tiny: true }), 2.5));
      }
      cyl(group, 'terminal-collar', 0, 5.45, 0, 0.38, 0.32, 0.22, C.grey);
      addGlow(ball(group, 'terminal-core', 0, 5.66, 0, 0.27, 0.29, 0.27, C.violet, { glow: true }), 3.2);

      const rotor = node(group, 'outer-field-rotor', 0, 4.25, 0);
      const hoop = node(rotor, 'tilted-field-ring');
      hoop.rotation.x = 0.38;
      addGlow(ring(hoop, 'outer-field', 0, 0, 0, 1.63, 0.057, C.violet, { glow: true, tiny: true }), 2.8);
      for (const x of [-1.63, 1.63]) ball(hoop, 'ring-coupler', x, 0, 0, 0.12, 0.15, 0.12, C.hull, { tiny: true });
      const orbit = node(group, 'upper-field-orbit', 0, 5.47, 0);
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 2 / 5;
        addGlow(ball(orbit, 'field-bead', Math.cos(angle) * 0.7, Math.sin(angle) * 0.18, Math.sin(angle) * 0.7,
          0.083, 0.083, 0.083, C.cyan, { glow: true, tiny: true }), 2.6);
      }
      animators.push((ctx, dt) => {
        if (ctx.active) {
          rotor.rotation.y += dt * 0.62;
          orbit.rotation.y -= dt * 1.35;
        }
      });
      break;
    }
    case 'bunker': { // Low concrete shelter with a sloped hatch and rooftop vents.
      cube(group, 'concrete-footing', 0, 0.13, 0, 4.68, 0.26, 4.7, C.grey);
      ball(group, 'buried-shell', 0, 0.27, -0.33, 2.22, 1.36, 1.98, C.grey);
      cube(group, 'entry-apron', 0, 0.22, 1.63, 2.56, 0.14, 1.42, C.metal);
      for (const x of [-1.26, 1.26]) {
        const cheek = cube(group, 'concrete-cheek', x, 0.73, 1.25, 0.43, 0.95, 1.7, C.grey);
        cheek.rotation.x = 0.33;
      }

      const entry = node(group, 'sloped-entry', 0, 0.99, 1.49);
      entry.rotation.x = -0.46;
      cube(entry, 'reinforced-door-frame', 0, 0, 0, 2.37, 1.65, 0.32, C.metal);
      cube(entry, 'frame-gasket', 0, 0, 0.17, 1.98, 1.38, 0.09, C.dark);
      cube(entry, 'armoured-hatch', 0, 0, 0.24, 1.83, 1.24, 0.14, C.grey);
      cube(entry, 'hatch-spine', 0, 0.04, 0.32, 0.09, 0.84, 0.065, C.metal);
      line(entry, 'hatch-grab-bar', [0.19, 0.04, 0.373], [0.53, 0.04, 0.373], 0.043, C.dark);
      for (let i = 0; i < 8; i++) {
        const stripe = cube(entry, 'hazard-stripe', (i - 3.5) * 0.205, -0.45, 0.322,
          0.18, 0.17, 0.037, i % 2 === 0 ? C.yellow : C.dark, { tiny: true });
        stripe.rotation.z = -0.24;
      }
      const doorLight = addGlow(ball(entry, 'door-status', 0, 0.72, 0.22, 0.093, 0.062, 0.063, C.green, { glow: true, tiny: true }), 2.3);

      const ventFans = [];
      for (const x of [-0.67, 0.67]) {
        cyl(group, 'vent-stack', x, 1.47, -0.59, 0.31, 0.37, 0.84, C.metal);
        cyl(group, 'vent-opening', x, 1.83, -0.59, 0.32, 0.32, 0.13, C.dark);
        orientX(ring(group, 'vent-rim', x, 1.92, -0.59, 0.3, 0.043, C.grey, { tiny: true }));
        ventFans.push(addFan(group, x, 1.92, -0.59, 0.25, 2));
      }
      for (const x of [-1.78, 1.78]) {
        for (const z of [1.12, 1.64]) {
          const bag = ball(group, 'sandbag', x, 0.27, z, 0.39, 0.16, 0.25, C.sand);
          bag.rotation.y = x * 0.2;
        }
      }
      animators.push((ctx, dt) => {
        const running = ctx.active;
        const color = running ? C.green : C.red;
        doorLight.material.color.set(color);
        doorLight.material.emissive.set(color);
        if (running) for (const fan of ventFans) fan.rotation.y += dt * 0.85;
      });
      break;
    }
    case 'launchpad': { // Gantry and trench remain clear around the rocket stand.
      cube(group, 'launchpad-slab', 0, 0.5, 0, 11, 1, 11, C.grey);
      for (let x = -5.2; x < 5.2; x += 1.2) {
        cube(group, 'edge-hazard', x, 1.01, -5.35, 0.36, 0.025, 0.22, Math.round(x * 10) % 2 ? C.yellow : C.dark, { tiny: true });
        cube(group, 'edge-hazard', x, 1.01, 5.35, 0.36, 0.025, 0.22, Math.round(x * 10) % 2 ? C.yellow : C.dark, { tiny: true });
      }
      cube(group, 'flame-trench', 0, 1.02, -3.3, 4.8, 0.06, 1.4, C.dark, { tiny: true });
      for (let x = -2; x <= 2; x += 0.4) addGlow(cube(group, 'trench-glow', x, 0.85, -3.3, 0.08, 0.18, 1.2, C.orange, { glow: true, intensity: 2.5, tiny: true }), 2.5);
      for (const x of [4.1, 5.35]) {
        for (const z of [-1.15, 1.15]) cube(group, 'gantry-leg', x, 9.5, z, 0.28, 17, 0.28, C.metal);
        for (let y = 2; y < 18; y += 2) {
          cube(group, 'gantry-crossbar', x, y, 0, 0.22, 0.12, 2.7, C.grey, { tiny: true });
          line(group, 'gantry-brace', [x, y, -1.15], [x, y + 1.96, 1.15], 0.035, C.grey);
        }
      }
      for (const y of [11, 14]) {
        cube(group, 'service-arm', 3.35, y, 0, 1.5, 0.28, 0.36, C.orange);
        cube(group, 'service-pad', 2.65, y - 0.12, 0, 0.1, 0.5, 0.6, C.grey, { tiny: true });
      }
      for (const z of [-1.15, 1.15]) addGlow(ball(group, 'aircraft-warning', 4.7, 17.84, z, 0.14, 0.14, 0.14, C.red, { glow: true, intensity: 3, tiny: true }), 3);
      break;
    }
    case 'rose': { // Glass-covered rose monument with a glowing flower.
      cyl(group, 'stone-pedestal', 0, 0.5, 0, 1.05, 1.25, 1, C.grey, 8);
      cyl(group, 'pedestal-cap', 0, 1.1, 0, 1.2, 1.2, 0.2, C.hull, 8);
      const jar = partMesh(group, 'glass-bell', cylinderGeo(0.82, 0.82, 1.55, 16), glassMaterial(), 0, 2.05, 0, 1, 1, 1);
      jar.material = glassMaterial();
      ball(group, 'bell-top', 0, 2.8, 0, 0.82, 0.18, 0.82, C.glass, { material: { transparent: true, opacity: 0.25, depthWrite: false } });
      cyl(group, 'rose-stem', 0, 1.95, 0, 0.035, 0.045, 1.25, C.plant, 8, { tiny: true });
      for (let i = 0; i < 6; i++) {
        const petal = ball(group, 'rose-petal', 0, 2.65, 0, 0.16, 0.09, 0.25, C.red, { glow: true, intensity: 2.8, tiny: true });
        petal.rotation.y = i * Math.PI / 3;
        petal.position.x = Math.cos(petal.rotation.y) * 0.13;
        petal.position.z = Math.sin(petal.rotation.y) * 0.13;
        addGlow(petal, 2.8);
      }
      addGlow(ball(group, 'rose-heart', 0, 2.68, 0, 0.12, 0.12, 0.12, C.warm, { glow: true, intensity: 2.6, tiny: true }), 2.6);
      break;
    }
  }

  for (const point of servicePoints[type] ?? []) node(group, 'service-point', ...point);
  const bodyCount = group.children.length;
  let restore;
  const update = (dt = 1 / 60, ctx = {}) => {
    if (ctx.damaged) {
      restore ??= showDamage(group, bodyCount);
      return;
    }
    if (restore) { restore(); restore = null; }
    const power = ctx.power ?? 1;
    const state = {
      t: ctx.t ?? 0, power, active: (ctx.active ?? true) && power >= MIN_POWER,
      night: ctx.night ?? 0, charge: ctx.charge ?? 1, foodProgress: ctx.foodProgress,
      sunDir: ctx.sunDir, aimYaw: ctx.aimYaw, aimPitch: ctx.aimPitch, fire: ctx.fire ?? 0
    };
    updateGlow(glow, state.power, state.active, state.night);
    for (const fan of fans) if (state.active) fan.rotation.y += dt * 5;
    for (const animate of animators) animate(state, dt);
  };
  return makeResult(group, parts, update);
}

export function createWreckModel() { return createSolaceModel(); }

export function createRocketModel() { return createSolaceRocket(); }

export function createDropPodModel() {
  const group = new THREE.Group();
  group.name = 'colonist-drop-pod';
  const parts = { thrusters: [] };
  const door = node(group, 'pod-door-hinge', 0, .36, .998);
  parts.door = door;
  const length = 1.85, half = .03;
  // Rest the outer lip on the deck, clear of the perimeter lights.
  const angle = Math.PI / 2 + Math.asin((door.position.y - half) / length);
  const treads = geometry('pod:treads', () => {
    const shape = [];
    for (let i = 0; i < 9; i++) {
      const y = .13 + i * .195;
      shape.push(new THREE.Shape().moveTo(-.454, y).lineTo(.454, y).lineTo(.454, y + .035).lineTo(-.454, y + .035));
    }
    return new THREE.ShapeGeometry(shape).rotateY(Math.PI);
  });
  partMesh(door, 'pod-treads', treads, material(C.metal), 0, 0, -half - .002);
  for (const x of [-0.68, 0.68]) for (const z of [-0.68, 0.68]) {
    parts.thrusters.push(node(group, 'thruster-anchor', x, 0.12, z));
  }
  const ramp = { length, half, angle };
  const exhaust = attachPodShell(group, parts, ramp, geometry, partMesh);
  return {
    group, parts, ramp,
    setDoorOpen(f) { door.rotation.x = THREE.MathUtils.clamp(f, 0, 1) * angle; },
    update(dt, { fire = 0 } = {}) { exhaust.visible = fire > 0; }
  };
}

export function createSupplyCrateModel() {
  const group = new THREE.Group();
  group.name = 'supply-crate';
  const beaconMat = glowMaterial(C.cyan, 2.8);
  cube(group, 'cargo-body', 0, 0.6, 0, 1.2, 1.2, 1.2, C.metal);
  for (const y of [0.25, 0.95]) for (const x of [-0.62, 0.62]) cube(group, 'crate-rib', x, y, 0, 0.08, 0.12, 1.25, C.grey, { tiny: true });
  for (const z of [-0.62, 0.62]) cube(group, 'cyan-stripe', 0, 0.62, z, 1.18, 0.08, 0.035, C.cyan, { glow: true, intensity: 2.4, tiny: true });
  const beacon = partMesh(group, 'crate-beacon', sphereGeo(), beaconMat, 0, 1.28, 0, 0.12, 0.12, 0.12, { tiny: true });
  return makeResult(group, {}, (dt = 1 / 60, ctx = {}) => {
    beacon.material.emissiveIntensity = 1.3 + (Math.sin((ctx.t ?? 0) * 4) > 0 ? 2 : 0.2);
  });
}

export function createProbeModel() {
  const group = new THREE.Group();
  group.name = 'abandoned-probe';
  cube(group, 'probe-body', 0, 0.8, 0, 0.9, 0.7, 0.8, C.orange);
  cube(group, 'probe-top', 0, 1.2, 0, 0.72, 0.18, 0.68, C.grey, { tiny: true });
  for (const side of [-1, 1]) {
    cube(group, 'solar-wing', side * 0.95, 0.92, 0, 1.05, 0.08, 0.72, C.navy);
    for (let x = 0.5; x < 1.45; x += 0.22) cube(group, 'dusty-cell-grid', side * x, 0.97, 0, 0.025, 0.02, 0.69, C.grey, { tiny: true });
  }
  cyl(group, 'camera-mast', 0, 1.7, 0, 0.045, 0.06, 1, C.metal, 10, { tiny: true });
  ball(group, 'camera-head', 0, 2.2, 0, 0.22, 0.18, 0.25, C.metal, { tiny: true });
  const led = ball(group, 'green-led', 0.32, 1.1, 0.42, 0.07, 0.07, 0.07, C.green, { glow: true, intensity: 2.5, tiny: true });
  return makeResult(group, {}, (dt = 1 / 60, ctx = {}) => {
    led.material.emissiveIntensity = Math.sin((ctx.t ?? 0) * 1.5) > 0.7 ? 2.8 : 0.3;
  });
}
