import * as T from 'three';

const { sin, cos, PI } = Math;
const V = (...p) => new T.Vector3(...p);
const light = (color, opacity = 1) => new T.MeshBasicMaterial({
  color, transparent: opacity < 1, opacity, depthWrite: opacity === 1, toneMapped: false,
});

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// Perturb equal vertices by the same amount, keeping the low-poly shell closed.
export function stone(radius, seed, ice = false) {
  const geo = new T.IcosahedronGeometry(1, radius > 1 ? 3 : 1);
  const vertices = geo.attributes.position, tints = [];
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    const layer = sin(7 * y + 3 * z + seed) * cos(5 * x + y);
    const r = 1 + .14 * layer + .085 * sin(6 * x - 3 * z + seed) + .035 * sin(22 * y + z);
    vertices.setXYZ(i, x * r, y * r, z * r);
    const band = .78 + .22 * sin(14 * y + 4 * layer + seed) + .2 * layer;
    tints.push(band, band, .94 * band);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(tints, 3));
  geo.computeVertexNormals();
  const material = new T.MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: ice ? .19 : .95,
    color: ice ? 0xb3f3ff : 0xc99f7c, emissive: ice ? 0x177bac : 0x321d18,
  });
  const body = new T.Mesh(geo, material);
  body.scale.setScalar(radius);
  return body;
}

// One draw per orbit of fragments. The same positions define the tunnel
// opening in stage2.js, including the final fissure in the collapsing body.
function orbit(parent, count, rx, ry, size, depth) {
  const base = stone(1, rx);
  const rocks = new T.InstancedMesh(base.geometry, base.material, count);
  const item = new T.Object3D();
  for (let i = 0; i < count; i++) {
    const a = i * 2 * PI / count;
    item.position.set(rx * cos(a), ry * sin(a), sin(i * 3.1) * depth);
    item.scale.set(size * (1 + .12 * sin(i)), size * 1.24, size * .93);
    item.rotation.set(i * .71, a, a + sin(i) * .26);
    item.updateMatrix();
    rocks.setMatrixAt(i, item.matrix);
    rocks.setColorAt(i, new T.Color(i % 3 === 0 ? 0x939ab0 : 0xffdfc6));
  }
  parent.add(rocks);
  return rocks;
}

function hoop(parent, r, color, width, z = 0) {
  return mesh(parent, new T.TorusGeometry(r, width, 5, 64), light(color), 0, 0, z);
}

export function gate(rx, ry, large) {
  const group = new T.Group();
  const r = large ? 4.5 : 1.3;
  orbit(group, large ? 16 : 22, rx + r, ry + r, r, r * .65);
  if (large) orbit(group, 21, rx + 14, ry + 14, 6.8, 5);
  const rim = hoop(group, rx, 0x7effce, .075, r * .9);
  rim.scale.y = ry / rx;
  return group;
}

export function comet(tail) {
  const group = new T.Group(), body = stone(1.9, 5, true);
  group.add(body);
  // Narrow end of the ice stream sits on the nucleus. Its axis also drives
  // the slowing volume, so slipping behind a broken comet is safe.
  for (let i = 0; i < 3; i++) {
    const geo = new T.ConeGeometry(2.7 - i * .65, tail.length(), 12, 1, true);
    const gas = mesh(group, geo, light(i === 2 ? 0xe4ffff : 0x75eaff, .13 + .09 * i));
    gas.position.copy(tail).multiplyScalar(.5);
    gas.quaternion.setFromUnitVectors(V(0, -1, 0), tail.clone().normalize());
  }
  hoop(group, 2.35, 0xaaffff, .065);
  return { model: group, body };
}

export function dwarf() {
  const group = new T.Group();
  group.add(stone(4.1, 15));
  for (let i = 0; i < 3; i++) {
    const orbit = hoop(group, 6 + i * 1.9, i === 0 ? 0xb9bfff : 0x827de5, .05);
    orbit.rotation.set(.86 + .13 * i, .5, 0);
  }
  orbit(group, 60, 8, 8, .31, .6).rotation.x = 1.05;
  return group;
}

export function collisionPath() {
  const model = new T.Group();
  const left = stone(6, 10), right = stone(6, 13);
  model.add(left, right);
  const path = mesh(model, new T.BoxGeometry(68, .12, .12), light(0xff633b));
  const target = hoop(model, 2.7, 0xffb461, .11);
  return { model, left, right, path, target };
}

export function meteor() {
  const body = stone(.63, 1);
  body.material.emissive.setHex(0xff6817);
  const flame = mesh(body, new T.ConeGeometry(.75, 12, 6), light(0xffaf52, .68), 0, 0, -6);
  flame.rotation.x = -PI / 2;
  return body;
}

export function vent() {
  const group = new T.Group();
  orbit(group, 16, 3.25, 3.25, 1.22, .6).rotation.x = PI / 2;
  const mouth = hoop(group, 2.7, 0xff7026, .36);
  mouth.rotation.x = PI / 2;
  const jet = new T.Group();
  group.add(jet);
  for (let i = 0; i < 8; i++) {
    const h = i === 0 ? 1 : .7 + .25 * sin(i * 3.8);
    const x = i === 0 ? 0 : 1.56 * cos(i * 6.28 / 7);
    const z = i === 0 ? 0 : 1.56 * sin(i * 6.28 / 7);
    mesh(jet, new T.CylinderGeometry(.1, i === 0 ? 1.9 : 1, h, 6),
      light(i === 0 ? 0xffef9e : 0xff5318, .82), x, h * .5, z);
  }
  jet.scale.y = 0;
  return { group, mouth, jet };
}

export function heart() {
  const model = new T.Group();
  const core = stone(3.6, 7);
  core.material.emissive.setHex(0xff5d15);
  model.add(core);
  hoop(model, 4.3, 0xffdf9a, .14, 1);
  orbit(model, 15, 9, 9, 4.3, 3);
  orbit(model, 20, 19, 19, 8.6, 5);
  return { model, core };
}
