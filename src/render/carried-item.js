// One mesh on the glove. Its parent supplies all motion, even when switching
// tools mid-stride, so the selected item only needs work on a slot change.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BLOCKS } from '../data/blocks.js';
import { ITEMS } from '../data/content.js';
import { curveMaterial } from './curve.js';

const byAtlas = new WeakMap();
let supplies;

function blockGeometry(def, atlas) {
  const edge = .26;
  const box = new T.BoxGeometry(edge, edge, edge).translate(0, edge / 2, 0);
  const { normal, uv } = box.attributes;
  // BoxGeometry's face orientation matches the world mesher.
  for (let i = 0; i < uv.count; i++) {
    const tile = def.tex[1 - normal.getY(i)]; // top, side, bottom
    const [u0, v0, u1, v1] = atlas.uv[tile];
    uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
  }
  return box;
}

// Bake colours into one draw per supply. The capsule has two-tone enamel.
function paint(geometry, top, bottom = top) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const { position } = g.attributes;
  const rgb = new Float32Array(position.count * 3);
  const upper = new T.Color(top), lower = new T.Color(bottom);
  for (let i = 0; i < position.count; i++) {
    (position.getY(i) < 0 ? lower : upper).toArray(rgb, i * 3);
  }
  return g.setAttribute('color', new T.BufferAttribute(rgb, 3));
}

function medkit() {
  const { c1, c2 } = ITEMS.medkit.icon;
  const parts = [paint(new RoundedBoxGeometry(.232, .176, .104, 1, .019), c1)];
  const box = (color, x, y, w, h, d) =>
    parts.push(paint(new T.BoxGeometry(w, h, d), color).translate(x, y, 0));
  // Raised cross on both faces, split at the centre to avoid coplanar faces.
  box(c2, 0, 0, .038, .116, .112);
  for (const side of [-1, 1]) {
    box(c2, side * .0385, 0, .039, .038, .112);
    box(0x293744, side * .044, .098, .016, .032, .028);
    box(0x557082, side * .081, .079, .023, .024, .105);
  }
  box(0x293744, 0, .117, .104, .015, .028);
  return mergeGeometries(parts).translate(0, .087, 0);
}

function oxygen() {
  const { c1, c2 } = ITEMS.o2can.icon;
  const band = (color, radius, height) =>
    paint(new T.CylinderGeometry(radius, radius, height, 16), color);
  return mergeGeometries([
    paint(new T.CapsuleGeometry(.066, .13, 4, 16, 8), c1, c2),
    band(0x164968, .071, .029),
    band(c2, .073, .011),
    band(0x254157, .029, .022).translate(0, .134, 0),
  ]).translate(0, .122, 0);
}

function modelsFor(atlas) {
  if (byAtlas.has(atlas)) return byAtlas.get(atlas);
  if (!supplies) {
    const material = curveMaterial(new T.MeshStandardMaterial({
      vertexColors: true, roughness: .42, metalness: .12,
    }));
    supplies = new Map([
      ['medkit', { geometry: medkit(), material }],
      ['o2can', { geometry: oxygen(), material }],
    ]);
  }
  if (!atlas) return supplies; // Headless checkpoints have no terrain atlas.
  const models = new Map(supplies);
  const common = { map: atlas.map, emissiveMap: atlas.emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.4 };
  const solid = curveMaterial(new T.MeshStandardMaterial({ ...common, roughness: .93 }));
  const glass = curveMaterial(new T.MeshStandardMaterial({
    ...common, transparent: true, depthWrite: false, roughness: .1, metalness: .2,
  }));
  for (const [key, item] of Object.entries(ITEMS)) {
    if (item.kind !== 'block') continue;
    const def = BLOCKS[item.block];
    models.set(key, {
      geometry: blockGeometry(def, atlas),
      material: def.render === 'glass' ? glass : solid,
    });
  }
  byAtlas.set(atlas, models);
  return models;
}

export class CarriedItem {
  constructor(model, atlas) {
    this.models = modelsFor(atlas);
    const { geometry, material } = this.models.get('medkit');
    const mesh = this.mesh = new T.Mesh(geometry, material);
    mesh.name = 'carried-item';
    mesh.visible = false;
    mesh.receiveShadow = true;
    // The drill's palm socket, shifted 2 cm toward the fingertips. Counter
    // the shoulder roll and turn the box slightly to show the adjacent face.
    const { forearm } = model.joints.arms.find(({ arm }) => arm === model.parts.armR);
    forearm.worldToLocal(model.parts.drill.getWorldPosition(mesh.position));
    mesh.position.y -= .02;
    mesh.rotation.set(Math.PI / 2, -.24, .21, 'XZY');
    forearm.add(mesh);
  }

  update(sel) {
    if (sel === this.selected) return;
    this.selected = sel;
    const model = this.models.get(sel);
    const mesh = this.mesh;
    mesh.visible = !!model;
    if (!model) return;
    mesh.geometry = model.geometry;
    mesh.material = model.material;
    mesh.castShadow = !model.material.transparent;
  }
}
