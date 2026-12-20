import * as T from 'three';
import { MIN_POWER } from '../core/constants.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { habitatSurfaces, paneTiles } from './habitat-surfaces.js';

const ivory = 0xe6dfcf, graphite = 0x273039, seal = 0x141d23, alloy = 0x909692;
const clay = 0xd96132, lamp = 0xffdfac;
const warm = new T.Color(lamp), alarm = new T.Color(0xff0805);
const hardware = new T.MeshStandardMaterial({ vertexColors: true, metalness: .23, roughness: .47 });
const fittings = new Map();
const sections = new WeakMap();
export const habitatSections = geometry => sections.get(geometry);

// Radius, height and painted blanket row (measured from the bottom).
// The field module has a wide, compressed vault. The residential shell
// rises to a second bank of clerestory windows under a ventilated crown.
const profiles = {
  hab: [
    [0, 0, 0], [2.92, 0, 0], [3.1, .09, 12], [3.1, .35, 50], [2.88, .45, 58],
    [2.98, .77, 94], [3.02, 1.23, 148], [3.02, 2.12, 244], [2.98, 2.54, 286],
    [2.87, 2.94, 326], [2.66, 3.26, 357], [2.26, 3.56, 394], [1.77, 3.79, 437],
    [1.18, 3.95, 474], [.54, 4.04, 512],
  ],
  house: [
    [0, 0, 0], [2.92, 0, 0], [3.1, .09, 12], [3.1, .35, 50], [2.91, .45, 58],
    [2.95, .77, 94], [2.92, 1.23, 148], [2.77, 2.12, 244], [2.59, 2.64, 286],
    [2.34, 3.19, 326], [2.08, 3.62, 357], [1.8, 3.99, 393], [1.42, 4.36, 439],
    [1, 4.61, 474], [.54, 4.77, 512],
  ],
};

function pressureShell(profile, depth, segments) {
  const geo = new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), segments, -Math.PI / 8);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, profile[i % profile.length][2] / 512);
  return geo.scale(1, 1, depth);
}

function octagon(w, h, c) {
  const x = w / 2, y = h / 2;
  return new T.Shape([
    [-x + c, -y], [x - c, -y], [x, -y + c], [x, y - c],
    [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c],
  ].map(([u, v]) => new T.Vector2(u, v)));
}

function fabricate(type, geometry) {
  const house = type === 'house', depth = house ? 1 : .84;
  const frame = [], panes = [], plates = [], lights = [];
  // Keep the vertex ranges of fittings that move together during deployment.
  // The finished module still draws one merged mesh per material.
  const batches = new Map([frame, panes, plates, lights].map(parts => [parts, []]));
  function endPart(name, centre) {
    for (const [parts, ranges] of batches) {
      const start = ranges.at(-1)?.end ?? 0;
      const end = parts.reduce((n, g) => n + g.attributes.position.count, 0);
      if (end > start) ranges.push({ name, start, end, centre });
    }
  }
  function merge(parts) {
    const g = mergeGeometries(parts);
    if (!house) sections.set(g, batches.get(parts));
    return g;
  }
  function put(g, paint, x, y, z, place) {
    if (g.index) g = g.toNonIndexed();
    g.translate(x, y, z);
    if (place) place(g);
    if (paint === lamp) return lights.push(g);
    const tint = new T.Color(paint);
    const rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) tint.toArray(rgb, i);
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    frame.push(g);
  }
  function box(paint, x, y, z, w, h, d, c = 0, place) {
    const g = c ? new T.ExtrudeGeometry(octagon(w, h, c), {
      depth: d, bevelEnabled: false,
    }).translate(0, 0, -d / 2) : new T.BoxGeometry(w, h, d);
    put(g, paint, x, y, z, place);
  }
  function cylinder(paint, x, y, z, r, h, base = r, sides = 10) {
    put(new T.CylinderGeometry(r, base, h, sides), paint, x, y, z);
  }
  function panel(list, slot, x, y, z, w, h, corner, place, flip = false) {
    const g = new T.ShapeGeometry(octagon(w, h, corner));
    // Leave a two-texel inset for filtering between adjacent window views.
    const tile = list === panes && paneTiles[slot];
    const { position, uv } = g.attributes;
    for (let i = 0; i < uv.count; i++) {
      const u = position.getX(i) / w + .5, v = position.getY(i) / h + .5;
      if (tile) {
        const [left, top, width, height] = tile;
        uv.setXY(i, (left + 2 + (width - 4) * (flip ? 1 - u : u)) / 512,
          1 - (top + 2 + (height - 4) * (1 - v)) / 128);
      } else uv.setXY(i, (slot + .01 + .98 * u) / 4, v);
    }
    g.translate(x, y, z);
    if (place) place(g);
    list.push(g.toNonIndexed());
  }

  // The flat gasketed panes sit against tangent planes on the curved shell.
  // Tilt the whole assembly together, including the overhanging sunshade.
  function bay(angle, y, r, tilt, w, h, room, flip = angle < 0) {
    const place = g => g.rotateX(-tilt).translate(0, y, r).rotateY(angle).scale(1, 1, depth);
    box(alloy, 0, 0, -.13, w + .27, h + .25, .34, .18, place);
    box(graphite, 0, 0, .057, w + .19, h + .17, .09, .14, place);
    panel(panes, room, 0, 0, .111, w, h, .08, place, flip);
    box(ivory, 0, h / 2 + .1, .017, w + .18, .06, .21, 0, place);
    if (w > 1.45) box(graphite, 0, 0, .118, .052, h + .04, .047, 0, place);
    if (!house) endPart('bay', y);
  }
  const radius = house ? 2.84 : 3.008, tilt = house ? .17 : 0;
  for (const sign of [-1, 1]) {
    const flip = house ? sign < 0 : sign > 0;
    bay(sign * Math.PI / 2, 1.86, radius, tilt, 1.68, .75, 0, flip);
    bay(sign * (house ? Math.PI / 4 : .94), 1.86, radius, tilt, 1.17, .7, 1, flip);
    bay(sign * Math.PI * .75, 1.86, radius, tilt, 1.42, .7, 2);
  }
  if (house) {
    bay(Math.PI, 1.86, 2.84, .17, 1.68, .75, 0);
    for (let i = 0; i < 4; i++) bay(i * Math.PI / 2, 3.42, 2.22, .54, 1.13, .48, 2, i % 2 === 1);
  } else {
    bay(0, 2.77, 2.93, .27, 1.76, .51, 2);
    bay(Math.PI, 2.29, 3.01, .1, 1.58, .68, 1);
  }

  // Nested pressure seals, split leaves, grab rails, an inspection port
  // and a louvred threshold on each lock. Local +Z faces the access path.
  function lock(x, z) {
    box(graphite, x, 1.12, z - .87, 1.62, 2.2, 1.74, .24);
    box(ivory, x, 1.12, z - .46, 1.68, 2.21, .83, .25);
    box(clay, x, 1.12, z - .68, 1.69, 2.22, .16, .25);
    box(clay, x, 1.08, z + .014, 1.34, 2.04, .06, .22);
    box(seal, x, 1.08, z + .06, 1.23, 1.94, .065, .18);
    box(0xb5b2a5, x, 1.08, z + .094, 1.08, 1.82, .026, .14);
    panel(plates, house ? 2 : Number(x > 0), x, 1.08, z + .116, 1.08, 1.82, .14);
    if (!house) {
      const side = Math.sign(x);
      panel(plates, 3, 0, 0, 0, .38, 1.22, .04,
        g => g.rotateY(side * Math.PI / 2).translate(x + side * .85, 1.12, z - .32));
    }
    box(graphite, x, 1.08, z + .117, .03, 1.82, .01);
    box(graphite, x, 1.45, z + .129, .71, .48, .042, .09);
    panel(panes, 3, x, 1.45, z + .159, .59, .36, .08, null, x <= 0);
    box(graphite, x, 2.13, z + .018, .97, .16, .27);
    box(lamp, x, 2.098, z + .161, .78, .061, .026);
    for (const s of [-1, 1]) {
      const jamb = x + s * .73;
      box(clay, jamb, 1.12, z + .108, .054, .66, .058);
      for (const y of [.8, 1.44]) box(alloy, jamb, y, z + .047, .072, .074, .13);
      box(graphite, x + s * .11, .98, z + .144, .055, .24, .059);
    }
    if (!house) endPart(x < 0 ? 'left' : 'right');
    box(graphite, x, .073, z + .06, 1.4, .146, .41);
    for (let i = -3; i <= 3; i++) box(alloy, x + i * .16, .15, z + .19, .122, .014, .134);
    if (!house) endPart('sill');
  }
  if (house) {
    lock(0, 3.04);
    // Recessed planters keep the landing clear in front of the tunnel.
    for (const side of [-1, 1]) {
      const x = side * 1.86;
      box(graphite, x, .2, 2.54, 1.07, .36, .52);
      box(clay, x, .35, 2.54, 1.1, .094, .55);
      box(0x593d30, x, .4, 2.54, 1, .03, .48);
      for (let j = -1; j <= 1; j++) {
        for (let i = 0; i < 5; i++) {
          const leaf = new T.ConeGeometry(.094, .41, 4).scale(1, 1, .51)
            .translate(0, .19, 0).rotateX(i ? .79 : .12).rotateY(i * Math.PI / 2 + j * .72);
          put(leaf, i % 2 ? 0x688960 : 0x98ad68, x + j * .32, .392, 2.54);
        }
      }
    }
  } else {
    lock(-1.08, 3.21);
    lock(1.08, 3.21);
    // Three oxygen bottles retained by a shared cradle and feed manifold.
    box(graphite, 0, .82, -2.51, 1.8, 1.58, .28, .1);
    endPart('tanks');
    box(graphite, 0, .115, -2.73, 1.8, .165, .45);
    endPart('sill');
    for (const x of [-.84, .84]) box(alloy, x, .78, -2.73, .1, 1.34, .42);
    for (const x of [-.52, 0, .52]) {
      cylinder(ivory, x, .76, -2.74, .205, 1.23);
      cylinder(alloy, x, 1.432, -2.74, .085, .124, .205);
      cylinder(clay, x, 1.54, -2.74, .072, .155);
    }
    for (const y of [.24, 1.13]) box(graphite, 0, y, -2.912, 1.81, .109, .085);
    box(lamp, 0, 1.13, -2.959, .91, .059, .02);
    box(0xc28b57, 0, 1.617, -2.74, 1.34, .06, .068);
    endPart('tanks');
    // Mount the whip on the aft shoulder instead of suspending it in air.
    cylinder(graphite, 1.68, 3.44, -1.43, .14, .33, .23);
    endPart('collar');
    cylinder(alloy, 1.68, 3.91, -1.43, .03, .81, .054);
    cylinder(clay, 1.68, 4.29, -1.43, .049, .12);
    endPart('antenna');
  }
  const top = house ? 4.79 : 4.06;
  cylinder(graphite, 0, top - .048, 0, .595, .13, .74, 16);
  cylinder(ivory, 0, top + .033, 0, .48, .072, .525, 16);
  for (let i = -2; i <= 2; i++) box(graphite, 0, top + .071, i * .108, .55, .021, .053);
  if (!house) endPart('cap');

  // Keep a vertex at each cardinal point and panel seam at both resolutions.
  const shell = segments => pressureShell(profiles[type], depth, segments);
  return {
    shell: geometry('pressure-shell:' + type, () => shell(48), .022, () => shell(32)),
    frame: merge(frame), plates: merge(plates), panes: merge(panes), lights: merge(lights),
  };
}

export function addHabitat(group, type, addGlow, geometry) {
  if (!fittings.has(type)) fittings.set(type, fabricate(type, geometry));
  const kit = fittings.get(type), surfaces = habitatSurfaces();
  const house = type === 'house';
  function attach(name, geo, mat, solid) {
    const mesh = new T.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = solid;
    mesh.receiveShadow = true;
    mesh.userData.noContact = !solid;
    group.add(mesh);
    return mesh;
  }
  attach(house ? 'residential-dome' : 'inflatable-vault', kit.shell, surfaces.blanket, true);
  attach(house ? 'entry-tunnel' : 'airlock', kit.frame, hardware, true);
  attach('airlock-hatch', kit.plates, surfaces.doors, false);
  const windows = addGlow(attach(house ? 'house-window' : 'window-glow', kit.panes, surfaces.glass.clone(), false), .4);
  const task = new T.MeshStandardMaterial({ color: lamp, emissive: lamp, emissiveIntensity: 1 });
  addGlow(attach('airlock-light', kit.lights, task, false), 1);
  return ({ active, power, night, t }) => {
    const powered = active && power > MIN_POWER;
    windows.material.emissiveIntensity = powered ? .24 + night * (house ? 1.3 : .96) : .035;
    // Both airlocks and the rear tank cradle share one light mesh.
    const seconds = powered && group.userData.blastIn;
    if (seconds) {
      task.color.copy(alarm).multiplyScalar(.12);
      task.emissive.copy(alarm);
      task.emissiveIntensity = .8 + .76 * Math.sin(t * (seconds <= 15 ? 8 : 4));
    } else {
      task.color.copy(warm);
      task.emissive.copy(warm);
      const pulse = house ? 0 : .06 * Math.sin(t * 1.4);
      task.emissiveIntensity = powered ? .95 + night * .84 + pulse : .09;
    }
  };
}
