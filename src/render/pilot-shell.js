import * as T from 'three';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { suitBox } from './suit-batches.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { curveObject } from './curve.js';

const ivory = 0xe9e1ce, graphite = 0x27343e, alloy = 0x778f9c;
const orange = 0xcc5a25, gasket = 0x1f282e, slate = 0x475967;
const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.21 });
const cache = new Map();
const fitted = new WeakSet();

// Bake the different finishes into one opaque surface per moving joint.
// All active lamps, gauges and the two exhaust plumes belong to the base rig.
function panelsFor(key, design) {
  if (!cache.has(key)) {
    const panels = [];
    const add = (colour, g, x = 0, y = 0, z = 0) => {
      g.translate(x, y, z);
      const rgb = new T.Color(colour);
      const data = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < data.length; i += 3) rgb.toArray(data, i);
      g.setAttribute('color', new T.BufferAttribute(data, 3));
      panels.push(g);
    };
    const box = (colour, x, y, z, w, h, d, radius = 0) =>
      add(colour, radius ? suitBox(w, h, d, radius) :
        new T.BoxGeometry(w, h, d), x, y, z);
    design(add, box);
    cache.set(key, mergeGeometries(panels));
  }
  return cache.get(key);
}

function attach(parent, geometry, material, name, yaw) {
  const mesh = new T.Mesh(geometry, material);
  mesh.name = name;
  mesh.rotation.y = yaw;
  mesh.castShadow = mesh.receiveShadow = true;
  curveObject(mesh);
  parent.add(mesh);
}

function helmet(add, box) {
  // Trace the tapered visor in characters.js, including its curved corners.
  function edge(u, v) {
    const phi = 0.37 + (Math.PI - 0.74) * u, taper = (2 * u - 1) ** 4;
    const theta = T.MathUtils.lerp(0.68 + 0.27 * taper, 2.16 - 0.29 * taper, v);
    return new T.Vector3(-0.15 * Math.cos(phi) * Math.sin(theta),
      0.162 + 0.171 * Math.cos(theta), 0.003 + 0.155 * Math.sin(phi) * Math.sin(theta));
  }
  const outline = [];
  for (let i = 0; i < 16; i++) outline.push(edge(i / 16, 0));
  for (let i = 0; i < 6; i++) outline.push(edge(1, i / 6));
  for (let i = 0; i < 16; i++) outline.push(edge(1 - i / 16, 1));
  for (let i = 0; i < 6; i++) outline.push(edge(0, 1 - i / 6));
  add(gasket, new T.TubeGeometry(new T.CatmullRomCurve3(outline, true), 48, 0.0095, 5, true));
  // Reinforced brow with a shallow lip over the visor.
  add(ivory, new ParametricGeometry((u, v, out) => {
    const point = edge(u, 0);
    const lip = Math.sin(Math.PI * u);
    out.set(point.x * (1 - v * 0.13), point.y + lip * (0.002 + v * 0.018),
      point.z + lip * (0.007 - v * 0.038));
  }, 18, 2));
  for (const side of [-1, 1]) {
    // Communications housing, inset hinge and a single recessed locking tab.
    box(graphite, side * 0.142, 0.164, -0.011, 0.051, 0.118, 0.128, 0.024);
    box(ivory, side * 0.166, 0.172, -0.018, 0.028, 0.104, 0.115, 0.014);
    add(slate, new T.CylinderGeometry(0.036, 0.036, 0.009, 12).rotateZ(Math.PI / 2),
      side * 0.179, 0.178, -0.011);
    box(alloy, side * 0.184, 0.178, -0.011, 0.005, 0.014, 0.046);
    box(orange, side * 0.159, 0.136, -0.064, 0.037, 0.041, 0.036, 0.008);
  }
  // Nape seal. Match the hemisphere radius instead of placing a flat plate
  // tangent to the back of the helmet.
  add(slate, new ParametricGeometry((u, v, out) => {
    const a = 3.02 * (u - 0.5), b = 1.956 + v * 0.62 - 0.118 * a * a;
    out.set(0.145 * Math.sin(a) * Math.sin(b), 0.165 + 0.168 * Math.cos(b),
      -0.006 - 0.148 * Math.cos(a) * Math.sin(b));
  }, 16, 4));
}

function harness(add, box) {
  // Catch rails and feet anchor the removable filter and tank to the frame.
  // Keep the top jetpack corners free for the scarf and both shoulder pivots.
  for (const s of [-1, 1]) {
    const x = s * 0.116;
    add(slate, new T.CylinderGeometry(0.048, 0.036, 0.045, 12), x, 0.102, -0.299);
    add(graphite, new T.CylinderGeometry(0.046, 0.048, 0.016, 12), x, 0.056, -0.299);
    add(orange, new T.CylinderGeometry(0.046, 0.046, 0.024, 12).scale(1, 1, 1.17),
      0.121, 0.298 + s * 0.14, -0.323);
    // Protective pads around the two hose crimps.
    box(graphite, s * 0.076, 0.251, 0.167, 0.044, 0.036, 0.049, 0.009);
  }
  box(slate, -0.158, 0.249, -0.359, 0.031, 0.249, 0.039, 0.011);
  box(alloy, -0.158, 0.221, -0.376, 0.033, 0.044, 0.015, 0.004);
  box(graphite, -0.05, 0.435, -0.38, 0.107, 0.032, 0.011, 0.005);
  box(alloy, -0.05, 0.435, -0.387, 0.078, 0.012, 0.009, 0.004);
  // Coolant return follows the exposed side of the pack to the lower inlet.
  const pipe = [[-0.14, 0.415, -0.3], [-0.184, 0.378, -0.28],
    [-0.187, 0.205, -0.253], [-0.158, 0.157, -0.24]];
  add(alloy, new T.TubeGeometry(new T.CatmullRomCurve3(pipe.map(p => new T.Vector3(...p))), 9, 0.011, 6));
}

function shoulder(add) {
  // The armature's soft pad forms the inner half. A textile band under a
  // continuous curved hard cap leaves the elbow free when aiming the drill.
  const cap = (colour, start, arc, r) => add(colour,
    new T.SphereGeometry(1, 14, 4, 0, 2 * Math.PI, start, arc)
      .rotateZ(-Math.PI / 2).scale(r, r + 0.044, r + 0.028).rotateZ(0.2),
    0.031, -0.048, 0);
  cap(orange, 0, 1.0, 0.077);
  cap(graphite, 1, 0.19, 0.077);
  add(slate, new T.CylinderGeometry(0.075, 0.074, 0.047, 12).scale(1, 1, 1.06), 0, -0.164, 0);
}

function knee(add, box) {
  // Extend both impact pads back to the side of the shin; on a bent knee
  // they stay clear of the ribbed fabric at the bottom of the thigh.
  box(graphite, 0, -0.039, 0.057, 0.141, 0.148, 0.093, 0.026);
  box(ivory, 0, -0.037, 0.089, 0.122, 0.126, 0.056, 0.022);
  box(slate, 0, -0.057, 0.113, 0.088, 0.041, 0.013, 0.006);
  add(slate, new T.CylinderGeometry(0.069, 0.062, 0.076, 12).scale(1, 1, 1.07), 0, -0.337, 0);
  add(orange, new T.CylinderGeometry(0.07, 0.068, 0.024, 12).scale(1, 1, 1.08), 0, -0.316, 0);
}

function boot(add, box) {
  // All overlays end above the existing tread and retain its contact points.
  box(graphite, 0, -0.08, 0.058, 0.151, 0.064, 0.26, 0.022);
  box(slate, 0, -0.052, 0.125, 0.145, 0.068, 0.132, 0.023);
  box(ivory, 0, -0.035, 0.037, 0.136, 0.088, 0.182, 0.032);
  box(slate, 0, -0.042, -0.043, 0.131, 0.085, 0.052, 0.016);
}

export function fitPilotShell(P, submit = attach) {
  if (!P.scarf || fitted.has(P)) return;
  fitted.add(P);
  const mount = (parent, key, design, yaw = 0) =>
    submit(parent, panelsFor(key, design), paint, 'pilot-' + key, yaw);
  mount(P.helmet, 'helmet', helmet);
  mount(P.torso, 'harness', harness);
  mount(P.armL, 'shoulder', shoulder);
  mount(P.armR, 'shoulder', shoulder, Math.PI);
  for (const leg of [P.legL, P.legR]) {
    const shin = leg.children.find(child => child.isGroup);
    const foot = shin.children.find(child => child.isGroup);
    mount(shin, 'knee', knee);
    mount(foot, 'boot', boot);
  }
}
