// Passenger capsule. Each rigid finish shares a draw, including all four bells.
// Angles run from the open hatch (+Z) around the pressure vessel.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { detailify } from './pbr.js';

const ivory = 0xe8e2d4, ceramic = 0xcac5b7, steel = 0x899496, clay = 0xd9612c;
const basalt = 0x313e48, seal = 0x15212a, carbon = 0x47515a, bronze = 0xb88352;
const tau = 2 * Math.PI;
const paint = detailify(new T.MeshStandardMaterial({ vertexColors: true, metalness: .17, roughness: .49 }), .54);
const alloy = detailify(new T.MeshStandardMaterial({ vertexColors: true, metalness: .4, roughness: .41 }), .35);
const glass = new T.MeshStandardMaterial({ vertexColors: true, metalness: .52, roughness: .15 });
const light = new T.MeshBasicMaterial({ vertexColors: true });

function assembly(draw) {
  const pieces = [];
  function put(tint, g, x = 0, y = 0, z = 0, yaw = 0) {
    g.translate(x, y, z).rotateY(yaw);
    const n = g.attributes.position.count;
    const rgb = new Float32Array(n * 3), color = new T.Color(tint);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    g.deleteAttribute('uv');
    if (!g.index) g.setIndex(Array.from({length:n}, (_, i) => i));
    pieces.push(g);
  }
  // Flat pressings on a tangent plane with optional clipped corners.
  function box(c, x, y, z, w, h, d, yaw = 0, cut = 0) {
    if (!cut) return put(c, new T.BoxGeometry(w, h, d), x, y, z, yaw);
    const a = w / 2, b = h / 2;
    const shape = new T.Shape([
      [-a + cut, -b], [a - cut, -b], [a, -b + cut], [a, b - cut],
      [a - cut, b], [-a + cut, b], [-a, b - cut], [-a, -b + cut],
    ].map(([u, v]) => new T.Vector2(u, v)));
    put(c, new T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }), x, y, z - d / 2, yaw);
  }
  function turn(c, profile, n = 32, start = 0, arc = tau, x = 0, z = 0) {
    put(c, new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), n, start, arc), x, 0, z);
  }
  function disc(c, r, y, down = false, n = 24, x = 0, z = 0) {
    put(c, new T.CircleGeometry(r, n).rotateX((down ? 1 : -1) * Math.PI / 2), x, y, z);
  }
  draw({put, box, turn, disc});
  return mergeGeometries(pieces);
}

const bays = [-1.09, 1.09, Math.PI];
function cabin({put, box, turn, disc}) {
  // A real gap between the pressure shell and lining. The two cut edges
  // terminate inside the jambs, outside the suit and the moving ramp.
  const wall = (c, path) => turn(c, path, 32, .61, tau - 1.22);
  wall(ivory, [[.95,.31], [.926,2.32]]);
  wall(basalt, [[.899,2.31], [.92,.34]]);
  wall(steel, [[.954,.395], [.96,.426], [.947,.463]]);
  wall(steel, [[.944,1.32], [.944,1.336]]);
  disc(basalt, .934, .375);
  box(carbon, 0, .36, .38, 1.04, .06, 1.17);
  disc(carbon, .915, 2.263, true, 32);
  for (const s of [-1, 1]) {
    box(steel, s * .465, 1.31, -.72, .09, 1.93, .18);
    box(seal, s * .465, 1.35, -.622, .056, 1.55, .032);
    box(seal, s * .554, 1.28, .799, .152, 1.932, .297);
    box(clay, s * .581, 1.29, .898, .114, 1.90, .131);
    box(steel, s * .564, 1.34, .972, .069, .35, .04, 0, .025);
    box(seal, s * .564, 1.34, .992, .044, .23, .03);
    for (const y of [.57, 2.02]) box(basalt, s * .596, y, .905, .102, .081, .155);
    // Only the axle ends protrude beyond the ramp's swept width.
    put(basalt, new T.CylinderGeometry(.075, .075, .126, 10).rotateZ(Math.PI / 2), s * .582, .36, .998);
    put(steel, new T.CylinderGeometry(.043, .043, .024, 8).rotateZ(Math.PI / 2), s * .65, .36, .998);
    // Outboard longerons protect the feed lines behind each inspection bay.
    for (const a of [s * 1.61, s * 2.48]) {
      box(basalt, 0, 1.335, .928, .10, 1.96, .093, a);
      box(ceramic, 0, 1.417, .972, .066, 1.56, .042, a);
      box(clay, 0, .73, .976, .082, .116, .054, a);
    }
  }
  box(seal, 0, 2.245, .801, 1.247, .16, .294, 0, .042);
  box(clay, 0, 2.242, .925, 1.29, .104, .076, 0, .032);
  box(basalt, 0, 2.32, .953, .768, .10, .12, 0, .033);
  for (const a of bays) {
    // Recessed viewport, drip rail, and a separate louvred service hatch.
    box(steel, 0, 1.782, .898, .704, .536, .151, a, .118);
    box(seal, 0, 1.782, .976, .647, .477, .064, a, .099);
    box(ivory, 0, 2.048, .95, .534, .044, .178, a);
    box(carbon, 0, .899, .922, .536, .626, .094, a, .061);
    box(ceramic, 0, .899, .968, .501, .591, .032, a, .052);
    box(seal, 0, .82, .985, .378, .217, .017, a);
    for (const y of [.758,.82,.882]) box(steel, 0, y, .998, .35, .025, .026, a);
    box(basalt, -.082, 1.073, .984, .177, .043, .017, a);
    box(clay, .129, 1.073, .985, .078, .044, .018, a);
  }

  // Eight tapered insulation panels lead up to the docking seal.
  turn(seal, [[.892,2.26], [.948,2.296], [.955,2.42], [.762,2.837], [.476,3.13]]);
  turn(clay, [[.959,2.363], [.961,2.419], [.941,2.441]]);
  for (let i = 0; i < 8; i++) {
    turn(i % 2 ? ivory : 0xded8cb, [[.93,2.435], [.963,2.465], [.906,2.685], [.717,2.968], [.492,3.153]],
      4, (i - .5) * tau / 8 + .009, tau / 8 - .018);
  }
  turn(basalt, [[.576,3.065], [.568,3.137], [.472,3.181], [.466,3.31]], 24);
  turn(steel, [[.447,3.265], [.508,3.286], [.508,3.358], [.483,3.38], [.36,3.38], [.355,3.295]], 24);
  disc(seal, .442, 3.303);
  disc(ceramic, .293, 3.313);
  for (let i = 0; i < 6; i++) {
    box(i === 0 ? clay : steel, 0, 3.222, .484, .141, .108, .103, i * tau / 6, .021);
  }
  box(carbon, 0, 3.324, 0, .303, .022, .058);
}

function shield({turn, disc}, anchors) {
  // The thermal blanket surrounds a real recessed central bell. Its skirt
  // stands above the four smaller nozzles that support the pod on the deck.
  disc(seal, .251, .235, true);
  turn(carbon, [[.244,.236], [.391,.046], [.469,.091]], 24);
  turn(steel, [[.361,.07], [.39,.03], [.436,.031], [.464,.067]], 24);
  turn(seal, [[.442,.078], [.926,.078], [1.015,.177], [1.015,.278], [.914,.351]]);
  for (let i = 0; i < 12; i++) {
    turn(i % 2 ? carbon : basalt, [[.479,.069], [.923,.069], [1.026,.168], [1.026,.257]],
      3, i * tau / 12 + .012, tau / 12 - .024);
  }
  turn(steel, [[1.023,.276], [.978,.349], [.937,.357]]);
  for (const {position:{x,z}} of anchors) {
    disc(seal, .118, .058, true, 8, x, z);
    turn(steel, [[.114,.059], [.145,0], [.189,0], [.192,.062]], 8, 0, tau, x, z);
    turn(basalt, [[.187,.046], [.198,.172], [.157,.333]], 8, 0, tau, x, z);
    turn(bronze, [[.172,.289], [.162,.336]], 8, 0, tau, x, z);
    turn(carbon, [[.159,.326], [.14,.437], [.088,.52]], 8, 0, tau, x, z);
    disc(steel, .088, .52, false, 8, x, z);
  }
}

function doorSkin({box}, {length, half}) {
  // The rear face carries the treads. Keep the thicker external hardware
  // near the hinge so that the far lip can lie flat on the painted deck.
  box(steel, 0, length / 2, 0, 1.03, length, 2 * half);
  box(seal, 0, .683, .032, .892, .99, .023, 0, .089);
  box(ceramic, 0, .683, .045, .856, .953, .02, 0, .074);
  box(clay, 0, 1.22, .032, 1.02, .074, .017);
  box(seal, 0, 1.48, .036, .644, .369, .023, 0, .082);
  box(basalt, 0, .909, .055, .421, .127, .026, 0, .033);
  box(steel, 0, .912, .068, .288, .04, .028);
  box(clay, .146, .912, .081, .039, .048, .021);
  for (const s of [-1, 1]) {
    box(steel, s * .41, .486, .043, .105, .121, .047);
    box(basalt, s * .481, .921, -half, .044, 1.756, .008);
    for (const y of [.167,1.666]) box(clay, s * .481, y, -half - .004, .046, .215, .006);
  }
}

export function attachPodShell(group, parts, ramp, cache, partMesh) {
  function attach(parent, name, mat, draw) {
    const g = cache('pod:' + name, () => assembly(draw));
    return partMesh(parent, name, g, mat, 0, 0, 0, 1, 1, 1, {tiny: mat === light || mat === glass});
  }
  attach(group, 'pod-shell', paint, cabin);
  attach(group, 'heat-shield', alloy, kit => shield(kit, parts.thrusters));
  attach(group, 'pod-ports', glass, ({box}) => {
    for (const a of bays) box(0x284962, 0, 1.782, 1.008, .542, .36, .017, a, .075);
  });
  attach(group, 'pod-lamps', light, ({box}) => {
    box(0xffdfaa, 0, 2.31, 1.014, .59, .035, .012);
    for (const s of [-1, 1]) box(0xffd79d, s * .465, 1.46, -.6, .024, .58, .014);
  });
  attach(parts.door, 'pod-door', paint, kit => doorSkin(kit, ramp));
  attach(parts.door, 'pod-window', glass, ({box}) => box(0x284962, 0, 1.48, .047, .539, .278, .015, 0, .056));
  const fire = attach(group, 'pod-exhaust', light, ({turn, disc}) => {
    const hot = new T.Color(0xffdb9b).multiplyScalar(2.4);
    disc(hot, .248, .218, true);
    turn(0xff9447, [[.248,.219], [.334,.105]], 24);
    for (const {position:{x,z}} of parts.thrusters) disc(0xffb970, .094, .051, true, 8, x, z);
  });
  fire.visible = false;
  return fire;
}
