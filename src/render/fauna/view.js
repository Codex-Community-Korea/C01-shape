import { Group, DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace,
  Sprite, SpriteMaterial } from 'three';
import { G } from '../../core/state.js';
import { bendBounds, curveMaterial, curveObject } from '../curve.js';
import { contactShadow } from '../contact-shadow.js';
import { glowSprite } from '../characters.js';
import { makeAnimal } from './models.mjs';

const species = new Map();
const markers = new Map();
const headroom = { titan: 3.42, red: 2.08, horn: 2.27, whisker: 1.96, sand: 1.7, frost: 2.26, coal: 1.55, tide: 2 };
let footprint;

// A herd shares its static silhouette. Only the visible close-ups borrow rigs.
// The first rig also bakes the distant geometry and then returns to the pool.
function pool(key, low) {
  const id = low ? key + ':low' : key;
  // Share immutable geometry within one species and tier. Animation state,
  // materials and instance matrices still belong to each rig.
  if (!species.has(id)) species.set(id, { low, free: [], far: null, shapes: {} });
  return species.get(id);
}

function takeRig(key, cache) {
  if (cache.free.length) return cache.free.pop();
  const rig = makeAnimal(key, cache.low, cache.shapes);
  curveObject(rig.root);
  return rig;
}

// A mint diamond, amber chevron or red warning triangle. Sprites retain depth
// testing, so the far side of a ridge or cave wall cannot give away an animal.
function markerMaterial(kind) {
  if (markers.has(kind)) return markers.get(kind);
  const size = 64, pixels = new Uint8Array(size * size * 4);
  const fill = kind === 'pet' ? [102, 255, 212] : kind === 'warning' ? [255, 79, 65] : [255, 171, 61];
  const ink = [25, 20, 32];
  for (let j = 0; j < size; ++j) for (let i = 0; i < size; ++i) {
    const x = Math.abs(i - 31.5), y = j - 31.5;
    let edge, detail = false;
    if (kind === 'pet') {
      edge = 29 - x - Math.abs(y);
      detail = x + Math.abs(y) < 10;
    } else if (kind === 'warning') {
      edge = Math.min(27 - y - 1.67*x, y + 23);
      detail = x < 3 && ((y > -8 && y < 10) || (y > -17 && y < -11));
    } else {
      edge = Math.min(29 - x, 10 - Math.abs(y + 11 - .8*x));
    }
    if (edge <= 0) continue;
    const offset = 4 * (j * size + i);
    pixels.set(edge < 3 || detail ? ink : fill, offset);
    pixels[offset + 3] = 255;
  }
  const map = new DataTexture(pixels, size, size);
  map.colorSpace = SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  const material = curveMaterial(new SpriteMaterial({ map, transparent: true, depthTest: true,
    depthWrite: false, toneMapped: false, opacity: .96 }));
  markers.set(kind, material);
  return material;
}

// Positions are already in the player's local copy of the wrapped world.
export function wildlifeView(scene, key) {
  const smooth = key === 'red' || key === 'sand' || key === 'tide';
  let cache;
  const pivot = new Group();
  pivot.name = 'fauna:' + key;
  const normalScale = key === 'horn' ? .79 : .82;
  const titan = key === 'titan';
  let animal, silhouette, shade, marker, halo;

  function releaseRig() {
    if (!animal) return;
    animal.root.removeFromParent();
    cache.free.push(animal);
    animal = null;
  }

  function show(position, yaw, time, mode, unfold, reply, range, options = {}) {
    const { scale = 1, detail = true, pet, hostile, warning, hurt } = options;
    if (!pivot.parent) scene.add(pivot);
    pivot.position.copy(position);
    pivot.rotation.y = yaw;
    pivot.scale.setScalar(normalScale * scale);

    // Hysteresis keeps the detail level stable near the distance threshold.
    // Keep the boss's windup and attack visible beyond the herd's rig budget.
    const distant = titan ? range > (silhouette?.parent ? 30 : 34)
      : !detail || range > (silhouette?.parent ? 14 : 16);
    // Only the three high-poly species have a second tessellation. Never
    // return a low rig to the full-detail pool after an automatic promotion.
    const low = smooth && G.renderTier === 'low';
    if (cache?.low !== low) {
      releaseRig();
      silhouette?.removeFromParent();
      silhouette = null;
      cache = pool(key, low);
    }
    if (distant) {
      if (!cache.far) {
        animal ??= takeRig(key, cache);
        cache.far = curveObject(animal.distant());
      }
      releaseRig();
      silhouette ??= cache.far.clone();
      if (!silhouette.parent) pivot.add(silhouette);
      silhouette.scale.y = 1 + .017 * Math.sin(2.5 * time);
    } else {
      if (silhouette?.parent) pivot.remove(silhouette);
      if (!animal) {
        animal = takeRig(key, cache);
        pivot.add(animal.root);
      }
      animal.animate(time, mode, unfold, reply);
    }

    if (!distant) {
      if (!shade) {
        footprint ??= curveObject(contactShadow(1.9, 2.7, .52));
        shade = footprint.clone();
        if (key === 'frost') shade.scale.set(.73, 1, .68);
        if (key === 'horn') shade.scale.set(1.17, 1, 1.16);
        if (titan) shade.scale.set(1.54, 1, 1.24);
      }
      if (!shade.parent) pivot.add(shade);
    } else if (shade?.parent) pivot.remove(shade);

    const kind = pet ? 'pet' : warning || hurt ? 'warning' : hostile ? 'hostile' : null;
    if (titan && !halo) {
      halo = glowSprite(0x52cdff, 1);
      halo.userData.noContact = true;
      pivot.add(halo);
    }
    if (!kind || range > (titan ? 32 : pet || warning ? 24 : 13)) {
      if (marker?.parent) pivot.remove(marker);
      if (halo) halo.visible = false;
      return;
    }
    const material = markerMaterial(kind);
    if (!marker) {
      marker = curveObject(new Sprite(material));
      marker.userData.noContact = true;
    }
    marker.material = material;
    if (!marker.parent) pivot.add(marker);
    const pulse = hurt ? 1.25 : warning ? 1.08 + .09 * Math.sin(10 * time) : 1;
    marker.scale.setScalar((titan ? .28 + range * .005 : Math.min(.49, .24 + range * .012)) * pulse);
    marker.position.y = headroom[key] + .03 * Math.sin(3 * time);
    if (halo) {
      halo.visible = true;
      halo.position.copy(marker.position);
      halo.scale.setScalar(marker.scale.x * 2.6);
      halo.material.color.setHex(hurt ? 0xffceb0 : warning ? 0xff4432 : 0x52cdff);
      halo.material.opacity = warning ? .65 + .15 * Math.sin(time * 10) : .48;
      marker.renderOrder = halo.renderOrder + 1;
    }
  }

  function hide() {
    releaseRig();
    if (pivot.parent) pivot.removeFromParent();
  }

  // Cull only the body during the unshadowed surface pass. The attack
  // indicators, contact shadow and sprite halo have independent extents.
  function cull({ box, eye, frustum, hidden }) {
    if (!pivot.parent || !pivot.visible) return;
    const body = animal?.root ?? silhouette;
    if (!body?.visible || body.parent !== pivot) return;
    box.setFromObject(body);
    if (box.isEmpty() || frustum.intersectsBox(bendBounds(box, eye).expandByScalar(.08))) return;
    hidden.push(body);
    body.visible = false;
  }

  return { show, hide, cull };
}
