// Industrial buildings share paint and a scale in metres. Pack each rigid
// assembly once. Only bearings, cargo and powered lamps need separate draws.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from '../core/state.js';
import { hash2 } from '../core/noise.js';
import { coat, foundryPaint } from './foundry-paint.js';

const ivory = 0xddd5c3, ash = 0xaba99f, zinc = 0x778183, basalt = 0x273039;
const recess = 0x121c23, ochre = 0xcb8736, copper = 0xaa6442, glass = 0x3c5861;
const frost = 0xadc4c4, warm = 0xffce87, white = 0xffffff;
const halfPi = Math.PI / 2;

function assemble(draw, coarse) {
  const pieces = [];
  const sides = coarse ? 12 : 24;
  function add(g, tint, x, y, z, rotation) {
    if (rotation) g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rotation)));
    g.translate(x, y, z);
    const count = g.attributes.position.count;
    coat(g, tint);
    // Rounded housings are non-indexed. Give only those a sequential
    // index so the cylinders, elbows and toruses keep their shared vertices.
    if (!g.index) g.setIndex(Array.from({ length: count }, (_, i) => i));
    pieces.push(g);
  }
  function box(c, x, y, z, w, h, d, bevel = 0, rotation) {
    add(bevel && !coarse ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new T.BoxGeometry(w, h, d),
      c, x, y, z, rotation);
  }
  function drum(c, x, y, z, r, h, bottom = r, rotation) {
    // Narrow pivots and handrails do not need the tower's radial sampling.
    const segments = !rotation && Math.max(r,bottom) < .24 ? (coarse ? 8 : 12) : sides;
    add(new T.CylinderGeometry(r, bottom, h, segments), c, x, y, z, rotation);
  }
  function tank(c, x, y, z, r, h = r) {
    add(new T.SphereGeometry(1, sides, sides / 2).scale(r, h, r), c, x, y, z);
  }
  function hoop(c, x, y, z, r, tube, vertical = false) {
    add(new T.TorusGeometry(r, tube, coarse ? 4 : 8, sides), c, x, y, z, vertical ? null : [halfPi, 0, 0]);
  }
  function rod(c, start, end, radius) {
    const a = new T.Vector3(...start), b = new T.Vector3(...end), mid = a.clone().lerp(b, .5);
    const g = new T.CylinderGeometry(radius, radius, a.distanceTo(b), coarse ? 6 : 10);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize()));
    add(g, c, mid.x, mid.y, mid.z);
  }
  // Round only the corners. Long straight runs should stay hard against the plant.
  function pipe(c, radius, ...points) {
    const path = new T.CurvePath(), p = points.map(v => new T.Vector3(...v));
    let start = p[0];
    for (let i = 1; i < p.length - 1; i++) {
      const at = p[i], bend = q => at.clone().lerp(q, Math.min(.45, radius * 2 / at.distanceTo(q)));
      const a = bend(p[i-1]), b = bend(p[i+1]);
      path.add(new T.LineCurve3(start, a));
      path.add(new T.QuadraticBezierCurve3(a, at, b));
      start = b;
    }
    path.add(new T.LineCurve3(start, p.at(-1)));
    add(new T.TubeGeometry(path, (coarse ? 4 : 8) * (p.length - 1), radius, coarse ? 4 : 8), c, 0, 0, 0);
  }
  draw({ add, box, drum, tank, hoop, rod, pipe, sides, coarse });
  const merged = mergeGeometries(pieces);
  // Expose the same size contract as the primitive building LODs.
  merged.computeBoundingBox();
  const size = merged.boundingBox.getSize(new T.Vector3());
  merged.parameters = { width: size.x, height: size.y, depth: size.z };
  return merged;
}

export function buildFoundry(type, kit) {
  const { group, geometry, partMesh, addGlow, glowMaterial } = kit;
  function body(name, draw, { parent = group, pitch = .026, material = foundryPaint(), tiny = false } = {}) {
    const geo = geometry('foundry:' + type + ':' + name, () => assemble(draw, false), pitch,
      pitch ? () => assemble(draw, true) : null);
    return partMesh(parent, name, geo, material, 0, 0, 0, 1, 1, 1, { tiny });
  }
  function lamp(name, draw, tint = warm, intensity = 1.35, pitch = 0) {
    const mesh = body(name, draw, { pitch, tiny: true, material: glowMaterial(tint, intensity) });
    mesh.userData.noContact = true;
    return addGlow(mesh, intensity);
  }
  const build = { factory, atmos, refinery, heater, extractor, oxygen, battery, reactor }[type];
  build({ ...kit, body, lamp });
}

// A common double-walled flue. Both ends seat in a wider collar.
function stack({ drum }, x, z, base, top, r) {
  drum(basalt, x, (base + top) / 2, z, r * .78, top - base, r);
  drum(zinc, x, base + .12, z, r * 1.1, .28, r * 1.27);
  drum(ochre, x, top - .33, z, r * .86, .16, r * .9);
  drum(ash, x, top - .07, z, r * .91, .14);
  drum(recess, x, top + .004, z, r * .72, .012);
}

// A hot jet loses lift before the crosswind dies out. Use the existing
// soft points so the last wisp can drift away after a power cut.
function steam(group, mouth, width) {
  const origin = new T.Vector3();
  return ({ active, power, night, t }, dt) => {
    if (!active || dt <= 0 || G.mode !== 'play' || G.paused || G.menu || G.renderTier === 'low' ||
        !group.visible || !group.parent || !G.camera || !G.particles?.emit) return;
    // BuildingSystem has placed this copy near the pilot. Check the
    // registered footprint to exclude previews hovering over the same cell.
    const p = group.position;
    if (p.distanceToSquared(G.camera.position) >= 32*32 || p.distanceToSquared(G.player.p) >= 38*38) return;
    const b = G.buildings?.findAt?.(Math.floor(p.x), p.y, Math.floor(p.z));
    if (b?.model.group !== group || b.hidden || b.build < 1 || b.damaged) return;
    const phase = hash2(b.x0, b.z0);
    const beat = Math.floor(t * 8 + phase);
    if (beat === Math.floor((t - dt) * 8 + phase)) return;
    const { sun, hemi } = G.sky;
    const { norm } = G.particles;
    if (!sun || !hemi || (norm && norm.n >= .75 * norm.max)) return;
    // The factory needs operators and space for at least one product.
    if (b.def.prod) {
      if (G.buildings.population < b.def.needPop) return;
      let room = false;
      for (const k in b.def.prod) if (G.inv.room(k) >= b.def.prod[k][0]) { room = true; break; }
      if (!room) return;
    }
    group.localToWorld(origin.copy(mouth));
    const { x, y, z } = origin;
    if (G.world.groundY(x, z) >= b.y + b.def.h || G.water?.level >= y) return;
    const d2 = origin.distanceToSquared(G.camera.position);
    const fade = T.MathUtils.smoothstep(d2, .5, 4) * (1 - T.MathUtils.smoothstep(d2, 18*18, 30*30));
    if (fade <= 0) return;

    // Vary individual wisps by site and launch time, independent of FPS
    // and simulation RNG. Match the ESE drift of dust and seeder tufts.
    const launch = (beat - phase) / 8;
    const angle = 2 * Math.PI * hash2(b.x0, b.z0, beat);
    const u = Math.cos(angle), v = Math.sin(angle);
    const wind = .9 + .24 * Math.sin(launch * .94) + .11 * Math.sin(launch * 2.21) + .95 * G.env.storm;
    const pulse = Math.sin(launch * 4.3 + phase * 11);
    // The unlit pool needs a dimmer moonlit value than the painted tower.
    const light = c => Math.min(.94, (1 - .44 * night) *
      (.2 * sun.color[c] * sun.intensity + .24 * hemi.color[c] * hemi.intensity));
    G.particles.emit({
      x: x + width * .055 * u, y: y + .03, z: z + width * .055 * v,
      vx: wind + .17 * u, vz: .22 * wind + .2 * v, vy: 1.13 + .41 * power + .14 * pulse,
      gravity: .56, drag: .16, life: 1.54 + .16 * u,
      size: width * (.86 + .05 * v), size1: 1.2 + width + .21 * v,
      color: [light('r'), light('g'), light('b')], additive: false,
      alpha: (.115 + .029 * pulse) * (.47 + .53 * power) * fade,
    });
  };
}

function factory({ group, parts, body, lamp, node, animators }) {
  const flue = new T.Vector3(1.71, 4.87, -1.43);
  animators.push(steam(group, flue, .84));
  body('factory-hall', ({ box }) => {
    box(basalt, 0, .21, -.09, 5.48, .42, 4.58, .08);
    box({ base: ash, left: 'roof', right: 'roof' }, 0, 1.7, -.09, 5.14, 2.76, 4.3, .11);
    box(basalt, 0, 3.06, -.09, 5.44, .2, 4.56, .055);
    // The wide roller door and the person-sized service hatch set the scale.
    box(recess, -.48, 1.61, 2.09, 3.48, 2.47, .18);
    box({ base: zinc, front: 'gate' }, -.48, 1.58, 2.19, 3.14, 2.24, .07);
    for (let i = 0; i < 6; i++) box(basalt, -.48, .7 + i * .34, 2.23, 3.13, .034, .025);
    box(basalt, 1.92, 1.3, 2.08, 1.03, 2.17, .17);
    box({ base: ivory, front: 'door' }, 1.92, 1.3, 2.17, .81, 1.99, .08);
    box({ base: glass, front: 'glass' }, 1.92, 1.83, 2.23, .55, .32, .05);
    box(basalt, 2.16, 1.25, 2.23, .074, .26, .065);
    box(ochre, 1.92, 2.44, 2.24, 1.12, .11, .51);
    for (const s of [-1, 1]) {
      box(basalt, 2.59 * s, 1.88, -.04, .14, 1.39, 3.82);
      for (let i = 0; i < 4; i++) box(zinc, 2.68 * s, 1.46 + .27 * i, -.04, .12, .1, 3.69);
      for (const z of [-2.03, 0, 1.99]) box(ivory, 2.61 * s, 1.66, z, .32, 2.74, .25, .035);
      box(ochre, s * 2.48, 1.78, 2.09, .28, 2.42, .19);
    }
    box(basalt, 0, 1.34, -2.27, 3.87, 1.99, .15);
    for (const x of [-1.31, 0, 1.31]) box({ base: ivory, back: 'door' }, x, 1.35, -2.36, 1.18, 1.75, .09, .04);
  });
  body('sawtooth-roof', ({ add, box, drum, pipe }) => {
    // Each northlight is a closed triangular wedge with a glazed upright face.
    for (const z of [-1.55, -.1, 1.35]) {
      const wedge = new T.BoxGeometry(3.68, .7, 1.4);
      const p = wedge.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0 && p.getZ(i) < 0) p.setY(i, -.28);
      wedge.computeVertexNormals();
      add(wedge, zinc, -.76, 3.51, z);
      box({ base: ivory, top: 'roof' }, -.76, 3.55, z, 3.83, .13, 1.57, 0, [-.423, 0, 0]);
      box(zinc, -.76, 3.93, z + .704, 3.8, .047, .078);
      box({ base: glass, front: 'glass' }, -.76, 3.49, z + .703, 3.48, .47, .04);
      for (const x of [-1.37, -.15]) box(basalt, x, 3.49, z + .738, .065, .55, .045);
    }
    box(zinc, 1.85, 3.3, -.12, 1.43, .35, 4.25, .06);
    stack({ drum }, flue.x, flue.z, 3.4, flue.y, .39);
    box(basalt, 1.67, 3.65, .96, .88, .48, 1.39, .09);
    for (let i = 0; i < 5; i++) box(ash, 1.67, 3.91, .46 + .24*i, .71, .05, .12);
    pipe(copper, .095, [1.71, 3.74, -1.24], [1.71, 3.74, -.16], [1.71, 3.66, .41]);
    box(ochre, 2.54, 4.24, -.15, .065, .07, 4.05);
    for (const z of [-2.14, -.13, 1.84]) box(ochre, 2.54, 3.81, z, .06, .87, .06);
  });
  body('conveyor-frame', ({ box }) => {
    for (const x of [-2.06, 0, 2.06]) box(zinc, x, .36, 2.71, .28, .72, .51);
    box({ base: basalt, top: 'ribs' }, 0, .69, 2.7, 4.86, .24, .74, .05);
    box(ochre, 0, .71, 3.075, 4.75, .065, .03);
    for (const x of [-2.03, 2.03]) {
      box(zinc, x, 1.2, 2.34, .68, .87, .15);
      box(ivory, x, 1.59, 2.7, .72, .18, .94, .045);
      box({ base: basalt, front: 'panel' }, x, 1.21, 3.085, .68, .81, .11);
    }
    box(basalt, -1.23, 2.73, 2.44, .54, .45, .72);
  });
  lamp('roof-skylight', ({ box }) => {
    box(white, 1.92, 2.35, 2.4, .64, .069, .08);
    for (const x of [-2.03, 2.03]) box(white, x, 1.475, 3.146, .34, .041, .03);
    for (const z of [-.8, .65, 2.1]) box(white, -.76, 3.28, z, 3.46, .065, .042);
  }, 0xffd6a2, .95);
  const crates = [];
  for (let i = 0; i < 3; i++) {
    const crate = body('conveyor-crate', ({ box, coarse }) => {
      box(ochre, 0, .26, 0, .54, .5, .49, .04);
      for (const x of [-.17, .17]) box(basalt, x, .26, 0, .045, .52, .51);
      if (!coarse) box(ivory, 0, .35, .246, .17, .093, .012);
    }, { tiny: true });
    crate.position.set(-1.35 + i * 1.35, .81, 2.7);
    crates.push(crate);
  }
  const arm = parts.arm = node(group, 'robot-arm', -1.23, 2.62, 2.67);
  body('arm-segment', ({ rod, drum, box }) => {
    rod(ochre, [0,0,0], [.6,-.35,0], .122);
    rod(ash, [.6,-.35,0], [1,-.84,0], .086);
    for (const [x, y] of [[0,0], [.6,-.35]]) {
      drum({ base: basalt, top: 'pivot' }, x, y, 0, .17, .29, .17, [halfPi,0,0]);
    }
    box(ochre, 1, -.85, 0, .34, .16, .32);
    box(basalt, 1, -.965, 0, .21, .09, .21);
  }, { parent: arm });
  animators.push(({ active, t }) => {
    if (!active) return;
    // One inspection stroke per passing crate. The two covered ends
    // conceal the belt loop so the cargo never rolls past an open edge.
    const distance = t * .49, phase = (distance + .5) * Math.PI * 2 / 1.35;
    arm.rotation.y = Math.sin(phase) * .13;
    arm.rotation.z = -.12 - .135 * Math.cos(phase);
    for (let i = 0; i < crates.length; i++) {
      crates[i].position.x = T.MathUtils.euclideanModulo(distance + (i + .5) * 1.35, 4.05) - 2.025;
    }
  });
}

// Broad, pitched tips draw air into the casing as the hub spins on local Y.
function impeller({ add, drum }) {
  drum(ochre, 0, .04, 0, .14, .18, .23);
  const blade = new T.BoxGeometry();
  const p = blade.attributes.position;
  for (let i=0; i<p.count; i++) {
    const tip = p.getX(i) > 0, edge = p.getZ(i);
    p.setXYZ(i, tip ? .722 : .13, p.getY(i)*.047 + edge*(tip ? .12 : .037),
      tip ? .083 + edge*.347 : edge*.149);
  }
  blade.computeVertexNormals();
  for (let i=0; i<6; i++) {
    add(blade.clone().rotateY(i*Math.PI/3), i%2 ? zinc : 0x92a09d, 0, 0, 0);
  }
}

function atmos({ group, parts, body, lamp, node, fans, animators }) {
  body('tower-base', ({ box, drum, hoop }) => {
    box(basalt, 0, .18, 0, 4.24, .36, 3.97, .08);
    box(ash, 0, 1.13, -.11, 3.96, 1.75, 3.61, .15);
    box(basalt, 0, 2, -.1, 4.13, .21, 3.74, .045);
    box(recess, 0, 1.19, -1.92, 3.61, 1.07, .12);
    for (let i = 0; i < 4; i++) box(zinc, 0, .83 + .24 * i, -2, 3.54, .1, .12);
    for (const s of [-1, 1]) {
      const x = 1.01 * s;
      drum(basalt, x, 1.12, 1.7, .94, .57, .9, [halfPi,0,0]);
      drum(recess, x, 1.12, 1.992, .81, .035, .81, [halfPi,0,0]);
      hoop(ivory, x, 1.12, 2.05, .86, .111, true);
      box({ base: ivory, left: 'door', right: 'door' }, 1.97*s, 1.09, -.3, .33, 1.64, 1.42, .1);
      box(ochre, 2.145*s, 1.48, -.3, .041, .21, 1.31);
    }
  });
  for (const x of [-1.01, 1.01]) {
    const rotor = node(group, 'fan-rotor', x, 1.12, 2.085);
    rotor.rotation.x = halfPi;
    fans.push(rotor);
    body('fan-blades', impeller, { parent: rotor, tiny: true });
  }
  body('tapered-chimney', ({ add, drum, hoop, sides }) => {
    // The intake skirt contracts into a waist and flares to a hollow lip.
    const profile = [[1.4,2.08],[1.45,2.32],[1.22,2.87],[.98,3.61],[.84,4.4],
      [.815,5.16],[.84,5.65],[.97,6.25],[.84,6.25],[.74,5.72]];
    add(new T.LatheGeometry(profile.map(([r,y]) => new T.Vector2(r,y)), sides), { base: ivory, wall: 'chimney' }, 0, 0, 0);
    drum({ base: basalt, wall: 'ribs' }, 0, 2.31, 0, 1.47, .44, 1.56);
    drum(zinc, 0, 2.6, 0, 1.4, .16, 1.5);
    drum(ochre, 0, 5.92, 0, .949, .31, .878);
    drum(recess, 0, 6.14, 0, .89, .045);
    hoop(basalt, 0, 6.38, 0, .94, .125);
    hoop(zinc, 0, 6.24, 0, .98, .055);
    hoop(zinc, 0, 3.69, 0, .978, .05);
    hoop(basalt, 0, 4.48, 0, .99, .19);
    hoop(ochre, 0, 5.13, 0, 1.12, .036);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      drum(ochre, 1.12 * Math.cos(a), 4.85, 1.12 * Math.sin(a), .027, .59);
    }
  });
  body('service-riser', ({ box, pipe }) => {
    pipe(copper, .11, [1.66, 2, .24], [1.66, 4.13, .24], [.73, 4.13, .24]);
    for (const x of [-.63, -.18]) box(zinc, x, 3.35, 1.39, .052, 2.57, .072);
    for (let i = 0; i < 9; i++) box(ash, -.405, 2.31 + i * .275, 1.39, .48, .044, .069);
    box(basalt, -.405, 4.54, 1.2, .58, .08, .48);
  }, { tiny: true });
  parts.chimneyTop = node(group, 'chimney-mouth', 0, 6.5, 0);
  animators.push(steam(group, parts.chimneyTop.position, 1.2));
  lamp('orange-vent', ({ box }) => {
    // Seat the lights on the exposed fan bezels and the ladder landing.
    for (const x of [-1.01, 1.01]) box(white, x, 2.083, 2.131, .43, .052, .073);
    box(white, -.405, 4.521, 1.432, .32, .034, .031);
  });
}

function refinery({ body, lamp, animators }) {
  body('main-fuel-tank', ({ box, drum, tank, hoop }) => {
    box(basalt, -.04, .13, -.34, 3.55, .26, 2.68, .08);
    const x = -.85;
    drum(zinc, x, .38, 0, .75, .38, .86);
    drum({ base: ivory, wall: 'tank' }, x, 1.57, 0, .73, 2.13);
    tank(ivory, x, 2.61, 0, .73, .38);
    drum(ochre, x, 2.2, 0, .744, .29);
    for (const y of [.64, 2.58]) hoop(zinc, x, y, 0, .732, .04);
    drum(basalt, x, 2.98, 0, .29, .14);
    drum(ash, x, 3.08, 0, .23, .11);
  });
  body('spherical-tank', ({ box, drum, tank, hoop }) => {
    tank(frost, .87, 1.44, -.09, .81);
    hoop(basalt, .87, 1.44, -.09, .817, .038);
    drum(basalt, .87, 2.23, -.09, .19, .16);
    drum(zinc, .87, .82, -.09, .66, .2);
    for (const x of [.45, 1.29]) for (const z of [-.45, .27]) box(ash, x, .52, z, .16, .6, .16);
  });
  body('catwalk', ({ box, pipe, drum }) => {
    pipe(copper, .086, [-.85, 3.08, 0], [-.85, 3.39, 0], [.87, 3.39, 0], [.87, 2.22, -.09]);
    drum(zinc, .87, 2.57, -.05, .14, .08);
    stack({ drum }, 1.32, -1.31, .23, 3.68, .19);
    pipe(zinc, .095, [.86, 1.64, -.75], [.86, 1.64, -1.31], [1.32, 1.64, -1.31]);
    box({ base: basalt, top: 'ribs' }, 0, 1.09, 1.03, 3.4, .15, .64);
    for (const x of [-1.48, 0, 1.48]) box(zinc, x, .55, 1.04, .11, 1.1, .43);
    box(ochre, -.27, 1.82, 1.33, 2.8, .067, .058);
    for (const x of [-1.64, -.27, 1.09]) box(ochre, x, 1.47, 1.33, .055, .69, .055);
    for (const x of [1.12, 1.64]) box(zinc, x, .59, 1.369, .067, 1.18, .075);
    for (let i = 0; i < 4; i++) box(ash, 1.38, .19 + i * .263, 1.369, .58, .055, .089);
  });
  const flare = lamp('flare', ({ add }) => {
    add(new T.ConeGeometry(.1, .265, 10), white, 0, .126, 0);
  }, 0xff9d4c, 1.74);
  flare.position.set(1.32, 3.68, -1.31);
  lamp('walkway-light', ({ box }) => box(white, 0, 1.069, 1.36, .56, .065, .045));
  animators.push(({ active, t }) => {
    flare.visible = active;
    if (flare.visible) flare.scale.y = .9 + Math.sin(t * 7.1) * .095;
  });
}

function heater({ group, parts, body, lamp, node }) {
  parts.stacks = [];
  for (const x of [-.9, .9]) parts.stacks.push(node(group, 'stack-top', x, 3.95, -.7));
  body('factory-body', ({ box }) => {
    box(basalt, 0, .18, 0, 3.64, .36, 3.43, .075);
    box({ base: ash, back: 'roof' }, 0, 1.23, 0, 3.4, 1.95, 3.15, .14);
    box(basalt, 0, 2.2, 0, 3.6, .22, 3.34, .06);
    box({ base: ivory, front: 'heat' }, 0, 1.23, 1.61, .58, 1.76, .23, .055);
    for (const s of [-1, 1]) {
      box(basalt, s, 1.23, 1.57, 1.11, 1.52, .25, .08);
      box({ base: recess, front: 'burner' }, s, 1.23, 1.7, .86, 1.28, .055);
      box(basalt, s * 1.705, 1.23, 0, .2, 1.38, 2.63);
      for (let i = 0; i < 5; i++) box(zinc, s * 1.81, .75 + i * .24, 0, .07, .095, 2.45);
    }
  });
  body('smokestack', ({ box, drum, pipe }) => {
    for (const x of [-.9, .9]) {
      box({ base: ivory, front: 'ribs', back: 'ribs', top: 'roof' }, x, 2.49, -.12, 1.43, .54, 2.47, .14);
      stack({ drum }, x, -.7, 2.69, 3.94, .43);
      pipe(copper, .15, [x, 2.67, .77], [x, 3.15, .77], [x, 3.15, -.47]);
      box(zinc, x, 2.91, .2, .48, .43, .15);
    }
  });
  lamp('heat-coil', ({ box }) => {
    for (const x of [-1,1]) for (let i = 0; i < 4; i++) box(white, x, .82 + i * .28, 1.735, .69, .088, .035);
  }, 0xff813f, 1.55);
}

function extractor({ parts, body, lamp, animators }) {
  body('wellhead', ({ drum, rod, pipe, tank, box }) => {
    drum({ base: basalt, wall: 'ribs' }, 0, .19, 0, .79, .38, .86);
    drum(zinc, 0, .46, 0, .58, .19, .7);
    drum(basalt, 0, .63, 0, .28, .21, .37);
    drum(ochre, 0, .75, 0, .3, .08);
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3 - halfPi;
      const x = Math.cos(a) * 1.22, z = Math.sin(a) * 1.22;
      drum(basalt, x, .099, z, .2, .196, .27);
      rod({ base: ivory, wall: 'collar' }, [x,.15,z], [x*.13,2.69,z*.13], .108);
    }
    drum(basalt, 0, 2.32, 0, .29, .8, .24);
    drum(ochre, 0, 2.76, 0, .36, .34, .46);
    drum(ash, 0, 2.95, 0, .27, .1, .34);
    // A small surge vessel stands behind the right foot, fed from the well.
    drum(zinc, 1.04, .18, -.44, .36, .36, .4);
    drum({ base: frost, wall: 'tank' }, 1.04, 1.06, -.44, .349, 1.47);
    tank(frost, 1.04, 1.79, -.44, .349, .18);
    for (const y of [.46,1.69]) drum(zinc, 1.04, y, -.44, .36, .105);
    box(basalt, 1.04, 1.08, -.09, .19, 1.05, .08);
    pipe(copper, .063, [1.04, 1.93, -.44], [1.04, 2.23, -.44], [.15, 2.23, -.1]);
  });
  const drill = parts.drill = body('moving-drill', ({ drum }) => {
    drum(ash, 0, 0, 0, .134, 1.96);
    drum(ochre, 0, -.12, 0, .211, .38);
    drum(basalt, 0, -.31, 0, .23, .08);
  });
  drill.position.y = 1.35;
  lamp('water-column', ({ box }) => box(white, 1.04, 1.02, -.041, .082, .73, .025), 0x93cbd1, 1.1);
  animators.push(({ active, t }) => {
    if (active) drill.position.y = 1.35 + Math.sin(t * 4) * .19;
  });
}

// A through-flow separator with three filter cassettes. The status bands
// sit clear of the cartridge drum, below the fixed rim of the rotating fan.
function oxygen({ group, body, lamp, node, fans }) {
  body('oxygenator-body', ({ add, box, drum, sides, coarse }) => {
    // Retain the placement envelope of the original tapered drum at its
    // foot, exposed shoulder ring and upper rim, including the walking cap.
    const foot = new T.CylinderGeometry(.9 - .12 * .5 / 2.3, .9, .5, coarse ? sides : 28);
    add(foot, basalt, 0, .25, 0);
    drum(zinc, 0, .496, 0, .79, .089, .864);
    drum({ base: basalt, wall: 'filter' }, 0, 1.39, 0, .754, 1.87);
    for (let i=0; i<3; i++) {
      const a = i*Math.PI*2/3, x = .739*Math.sin(a), z = .739*Math.cos(a);
      box({ base: ivory, front: 'leg' }, x, 1.394, z, .34, 1.766, .133, .031, [0,a,0]);
      for (const y of [.56,2.21]) box(0x357671, x, y, z, .352, .12, .147, 0, [0,a,0]);
    }
    const ring = new T.TorusGeometry(.8, .045, coarse ? 4 : 10, coarse ? sides : 40);
    add(ring, zinc, 0, 2.03, 0, [halfPi,0,0]);
    add(new T.CylinderGeometry(.83,.78,.18,coarse ? sides : 28), recess, 0, 2.36, 0);
  });
  const rotor = node(group, 'fan-rotor', 0, 2.53, 0);
  fans.push(rotor);
  body('fan-blades', ({ add, drum, coarse }) => {
    drum(ochre, 0, 0, 0, .0784, .1);
    for (let i=0; i<4; i++) {
      const a = i*halfPi;
      const blade = coarse ? new T.BoxGeometry(.504,.055,.13) : new RoundedBoxGeometry(.504,.055,.13,2,.011);
      add(blade, ash, .2352*Math.cos(a), 0, -.2352*Math.sin(a), [0,a,0]);
    }
  }, { parent: rotor, tiny: true });
  lamp('oxygen-glow-ring', ({ hoop }) => {
    for (const y of [.7, 1.45, 2.117]) hoop(white, 0, y, 0, .758, .028);
  }, 0x81e7b3, 1.4, .02);
}

function battery({ body, lamp, animators }) {
  body('battery-cell', ({ box }) => {
    box(basalt, 0, .11, 0, 1.89, .22, 1.22, .047);
    for (const x of [-.58, 0, .58]) {
      const h = x ? 1.21 : 1.59;
      const jacket = x ? { base: ash, back: 'door', [x<0 ? 'left' : 'right']: 'cell' }
        : { base: ivory, back: 'cell' };
      box(jacket, x, .16 + .5*h, 0, .55, h, .99, .078);
      box(basalt, x, .15 + h, 0, .56, .14, 1.02, .025);
      box(ochre, x, .216 + h, -.14, .35, .075, .25);
      box(basalt, x, .2 + h*.5, .49, .445, h*.71, .079, .029);
      for (let j = 0; j < 3; j++) box(zinc, x, h - .28 + j*.094, .54, .32, .039, .028);
    }
  });
  const bars = [];
  for (let i = 0; i < 5; i++) {
    const bar = lamp('charge-bar-' + i, ({ box }) => {
      for (const x of [-.58, 0, .58]) box(white, x + (i - 2) * .075, x ? .63 : .82, .54, .043, .18, .033);
    }, i < 2 ? 0x9ecfa9 : 0x8fc4c7, 1.25);
    bar.userData.chargeStep = i + 1;
    bars.push(bar);
  }
  animators.push(({ charge }) => {
    for (const bar of bars) bar.visible = bar.userData.chargeStep <= Math.ceil(charge * 5);
  });
}

function reactor({ group, body, lamp, node, animators }) {
  const frame = node(group, 'tokamak-frame', 0, 2.5, 0);
  body('support-pylon', ({ box, drum, hoop }) => {
    drum(basalt, 0, .21, 0, 1.69, .42, 1.92);
    drum(ash, 0, .52, 0, 1.43, .27, 1.64);
    drum({ base: basalt, wall: 'ribs' }, 0, 1.22, 0, .92, 1.2, 1.29);
    hoop(zinc, 0, 1.73, 0, 1.05, .15);
    for (let i = 0; i < 4; i++) {
      const a = halfPi * (i + .5), x = Math.cos(a) * 1.57, z = Math.sin(a) * 1.57;
      box(basalt, x, 2.38, z, .48, 4.19, .52, .065, [0,-a,0]);
      box({ base: ivory, right: 'leg' }, x * 1.155, 2.93, z * 1.155, .18, 3.22, .47, 0, [0,-a,0]);
      box(ochre, x * 1.155, 4.13, z * 1.155, .205, .26, .49, 0, [0,-a,0]);
    }
    hoop({ base: ash, wall: 'coupling' }, 0, 4.42, 0, 1.48, .203);
    hoop(basalt, 0, 4.5, 0, 1.29, .092);
  });
  body('tokamak-shell', ({ box, drum, hoop }) => {
    hoop(copper, 0, 0, 0, 1.18, .425);
    drum(basalt, 0, .08, 0, .54, 1.94, .67);
    drum(ash, 0, 1.1, 0, .42, .21, .56);
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      box(zinc, Math.cos(a) * 1.41, 0, Math.sin(a) * 1.41, .61, 1.18, .24, 0, [0,-a,0]);
      box(i%3 ? basalt : copper, Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7, .12, .86, .27, 0, [0,-a,0]);
    }
  }, { parent: frame });
  const plasma = lamp('plasma-ring', ({ hoop }) => {
    hoop(white, 0, 2.5, 0, 1.595, .059);
    hoop(white, 0, 2.76, 0, .614, .063);
  }, 0x8ccbd1, 1.55, .02);
  animators.push(({ active, t }) => {
    if (active) plasma.material.emissiveIntensity *= 1 + .085 * Math.sin(t * 1.4);
  });
}
