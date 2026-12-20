// Smooth EVA, drone, and crystal-creature character assets.
import * as THREE from 'three';
import { curveMaterial } from './curve.js';
import { studyOn } from '../study.js';
import { buildFieldDrill } from './field-drill.js';
import { createMiningPose } from './mining-pose.js';
import { beat, createBootRig, createPilotStride } from './suit-motion.js';
import { pilotPortrait } from './pilot-portrait.js';
import { fitPilotShell } from './pilot-shell.js';
import { createSuitBatches, hardware, suitBox, suitFinish } from './suit-batches.js';
import { chestPanel, crownPanel, pressureFabric, visorFilm } from './suit-surfaces.js';
import { createFieldLumi } from './lumi-shell.js';

const geoC = new Map();
const matC = new Map();
const cachedGeo = (key, make) => {
  if (!geoC.has(key)) geoC.set(key, make());
  return geoC.get(key);
};
const sphere = (r = 1, w = 24, h = 16) => cachedGeo(`s${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h));
const capsule = (r, len, radial = 16, cap = 6) => cachedGeo(`cap${r},${len},${radial},${cap}`, () => new THREE.CapsuleGeometry(r, len, cap, radial));
const cylinder = (top, bottom, height, radial = 16) => cachedGeo(`c${top},${bottom},${height},${radial}`, () => new THREE.CylinderGeometry(top, bottom, height, radial));
const cone = (r, h, radial = 12) => cachedGeo(`cone${r},${h},${radial}`, () => new THREE.ConeGeometry(r, h, radial));
const torus = (r, tube, radial = 10, tubular = 32) => cachedGeo(`t${r},${tube},${radial},${tubular}`, () => new THREE.TorusGeometry(r, tube, radial, tubular));
const octa = (r, detail = 0) => cachedGeo(`o${r},${detail}`, () => new THREE.OctahedronGeometry(r, detail));
const ico = (r, detail = 0) => cachedGeo(`i${r},${detail}`, () => new THREE.IcosahedronGeometry(r, detail));
const dodeca = (r, detail = 0) => cachedGeo(`d${r},${detail}`, () => new THREE.DodecahedronGeometry(r, detail));

function std(color, options = {}) {
  const key = `${color}:${JSON.stringify(options)}`;
  if (!matC.has(key)) matC.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, ...options }));
  return matC.get(key);
}
function physical(color, options = {}) {
  const key = `${color}:${JSON.stringify(options)}`;
  if (!matC.has(key)) matC.set(key, new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, metalness: 0.15, ...options }));
  return matC.get(key);
}
function m(geo, mat, x = 0, y = 0, z = 0, parent) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (parent) parent.add(mesh);
  return mesh;
}
function pivot(parent, x, y, z) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}
function fabricNormal() {
  if (fabricNormal.tex) return fabricNormal.tex;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(64, 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const weave = ((x % 4 === 0) !== (y % 4 === 0)) ? 12 : 0;
      const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const grain = Math.floor((n - Math.floor(n)) * 5);
      const i = (y * 64 + x) * 4;
      image.data[i] = 128 + weave;
      image.data[i + 1] = 128 + grain;
      image.data[i + 2] = 250;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  fabricNormal.tex = new THREE.CanvasTexture(canvas);
  fabricNormal.tex.wrapS = fabricNormal.tex.wrapT = THREE.RepeatWrapping;
  fabricNormal.tex.repeat.set(2, 2);
  fabricNormal.tex.colorSpace = THREE.NoColorSpace;
  return fabricNormal.tex;
}
fabricNormal.tex = null;

let glowTex = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}
export function glowSprite(color, size) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }));
  curveMaterial(sprite.material);
  sprite.frustumCulled = false;
  sprite.scale.set(size, size, size);
  return sprite;
}

// Astronaut
function astronautMaterial(key, make) {
  const id = 'eva:' + key;
  if (!matC.has(id)) matC.set(id, make());
  return matC.get(id);
}

function astronautInsignia(kind) {
  return astronautMaterial(kind, () => {
    const canvas = document.createElement('canvas');
    const tape = kind === 'name tape';
    canvas.width = tape ? 256 : 128;
    canvas.height = tape ? 72 : 128;
    const ctx = canvas.getContext('2d');

    if (tape) {
      ctx.fillStyle = '#26343a';
      ctx.fillRect(0, 0, 256, 72);
      ctx.strokeStyle = '#a4ada9';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 2;
      ctx.strokeRect(5, 5, 246, 62);
      ctx.font = 'bold 40px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ece8d6';
      ctx.fillText('SOLACE', 128, 49);
    } else {
      ctx.beginPath();
      ctx.moveTo(15, 14); ctx.lineTo(113, 14); ctx.lineTo(106, 84);
      ctx.quadraticCurveTo(94, 103, 64, 119);
      ctx.quadraticCurveTo(34, 103, 22, 84);
      ctx.closePath();
      ctx.fillStyle = '#233949'; ctx.fill();
      ctx.strokeStyle = '#c8b689'; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = '#75959e'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(64, 64, 37, 13, -0.44, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#d68d4b';
      ctx.beginPath(); ctx.arc(64, 59, 22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f1ebd9';
      ctx.beginPath();
      ctx.moveTo(72, 31); ctx.lineTo(65, 57); ctx.lineTo(41, 68);
      ctx.lineTo(64, 65); ctx.lineTo(71, 83); ctx.lineTo(74, 57); ctx.lineTo(91, 49);
      ctx.lineTo(75, 50); ctx.closePath(); ctx.fill();
    }

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map, roughness: 0.88, alphaTest: tape ? 0 : 0.5 });
  });
}

// Mirrored at the shoulder. Raise, cross, open, bend, turn the glove, tilt the wrist.
// The technician checks a cuff, the courier works the chest radio, the grower
// leans down and the surveyor shades the visor.
const inspections = {
  technician: [.675, .87, .047, 1.18, .63, 0],
  courier: [.36, .55, .24, 1.86, .48, -.27],
  grower: [.75, .18, .05, .105, .15, 0],
  surveyor: [1.95, .79, .23, 1.19, .58, -.05],
};

// Civilian suits share the pilot's skeleton. Their stride comes from distance
// walked, so a planted boot must travel backwards at exactly the root speed.
function createCrewPose(group, { torso, head }, hips, hipHeight, legs, arms) {
  const { clamp, smoothstep, lerp } = THREE.MathUtils;
  const { feet, plant, pivot } = createBootRig(hips, legs);
  const turn = Math.PI * 2, midStance = .24, toeOff = .55, startDuration = .165;
  let walk = 0, elapsed = 1, moving, lastPhase, bias = 0, planted;
  let travel = 0, transfer = 1;
  let gesture, lastAge = 0, variation = 0, crouch = 0;

  return (dt, o, smooth) => {
    const t = o.t || 0, rawPhase = o.stridePhase || 0;
    const length = (o.strideLength || 1.28) / group.scale.z;
    const inMotion = o.speed > .01;
    if (moving !== undefined && moving !== inMotion) {
      // Settle one boot at a time. On departure begin at the loaded boot,
      // so neither foot slides apart as the body accelerates.
      elapsed = 0;
      planted = Math.sin(lastPhase + bias) >= 0 ? feet[1] : feet[0];
      if (planted.lift > .00001) planted = planted === feet[0] ? feet[1] : feet[0];
      if (inMotion) {
        const stance = midStance - planted.z / length;
        bias = (stance - (planted.side < 0 ? .5 : 0)) * turn - lastPhase;
        // If interrupted while stopping, land the free foot by toe-off.
        transfer = (toeOff - stance) * length;
        travel = 0;
      }
      const stagger = clamp(planted.z, -.078, .078);
      for (const step of feet) {
        step.from = step.z;
        step.fromPitch = step.pitch;
        step.fromLift = step.lift;
        step.rest = step === planted ? stagger : -stagger;
      }
    }
    moving = inMotion;
    lastPhase = rawPhase;
    elapsed += dt;
    const phase = rawPhase + bias;
    if (moving && elapsed < startDuration) travel += o.speed * dt / group.scale.z;
    const entry = Math.max(smoothstep(elapsed, 0, startDuration), smoothstep(travel, 0, transfer));
    walk = smooth(walk, smoothstep(o.speed || 0, 0, 1.1));
    const support = Math.sin(phase - .15), reach = Math.cos(phase);
    const weight = lerp(Math.sin(t * .71) * .72 + Math.sin(t * .32) * .28, support, walk);
    hips.position.x = weight * .023;
    hips.rotation.set(0, -.077 * reach * walk, .018 * weight);
    for (const step of feet) {
      const { side } = step;
      if (moving) {
        const cycle = THREE.MathUtils.euclideanModulo(phase / turn + (side < 0 ? .5 : 0), 1);
        // Rock from heel to toe, then return the boot in the air. The eased
        // return meets the ground at the same velocity as the planted foot.
        const swing = smoothstep(cycle, toeOff, 1);
        const heel = cycle < .5 ? 1 - smoothstep(cycle, 0, .11) : smoothstep(cycle, .81, .96);
        const toe = smoothstep(cycle, .4, .595) * (1 - smoothstep(cycle, .6, .82));
        const enter = step === planted ? 1 : entry;
        step.z = lerp(step.from, (midStance - cycle + swing) * length, enter);
        step.pitch = lerp(step.fromPitch, .66 * toe - .23 * heel, enter);
        step.lift = lerp(step.fromLift, Math.sin(Math.PI * swing) * .098, enter);
      } else {
        const delay = step === planted ? .22 : 0;
        const settle = smoothstep(elapsed, delay, delay + .22);
        step.z = lerp(step.from, step.rest, settle);
        step.pitch = step.fromPitch * (1 - settle);
        step.lift = step.fromLift * (1 - settle) + .04 * Math.sin(Math.PI * settle) *
          smoothstep(Math.abs(step.rest - step.from), 0, .16);
      }
    }

    // One accent per speaking turn and a delayed response. Start time also
    // varies the hand and timing without adding randomness to the frame loop.
    const age = o.gestureTime || 0;
    if (gesture !== o.gesture || age < lastAge) {
      gesture = o.gesture;
      variation = Math.sin((t - age) * 2.37);
    }
    lastAge = age;
    const hand = variation < 0 ? -1 : 1, emphasis = Math.abs(variation);
    const time = age * (1 + variation * .09);
    const talk = gesture === 'talk' ? beat(time, .08, .37, .84, 1.46) : 0;
    const accent = talk * beat(time, .26, .44, .5, .78);
    const listen = gesture === 'listen' ? beat(time, .11, .5, 1.22, 1.68) : 0;
    const nod = listen * beat(time, .45, .72, .75, 1.11);
    const wave = gesture === 'wave' ? beat(time, .04, .42, .98, 1.42) : 0;
    const point = gesture === 'point' ? beat(time, .1, .52, 1.06, 1.57) : 0;
    const inspect = gesture === 'inspect' ? beat(time, 0, .53, 1.36, 1.94) : 0;
    const grow = o.role === 'grower' ? inspect : 0;
    const survey = o.role === 'surveyor' ? inspect : 0;
    const tap = o.role === 'technician' ? inspect * beat(time, .38, .78, 1, 1.35) : 0;
    const check = inspect - grow - survey;
    const [raise, cross, open, bend, palm, tilt] = inspections[o.role] ?? inspections.technician;
    const look = o.lookYaw || 0;
    // A short glance, hold and return instead of a continuously oscillating head.
    const glance = THREE.MathUtils.euclideanModulo(t + .35 * Math.sin(t * .34), 9.7);
    const scan = gesture || Math.abs(look) > .025 ? 0 :
      (beat(glance, .22, .61, 1.32, 2) - .68 * beat(glance, 6.3, 6.64, 7.03, 7.55)) * (1 - .6 * walk);
    const breath = Math.sin(t * 1.85 + .24 * Math.sin(t * .66)) * .004;
    const intent = talk + wave + point + inspect;
    const height = hipHeight - .006 - (.012 + .05 * Math.cos(phase + .13) ** 2) * walk;
    crouch = smooth(crouch, .049 * grow);
    pivot(dt, group.rotation.y, !moving && elapsed > .44);
    // On a hatch ramp the boots may straddle two surfaces. Sample each
    // tread independently, retaining the normal heel strike and toe roll.
    if (o.footing) for (const step of feet) {
      step.flatPitch = step.pitch;
      step.flatLift = step.lift;
      // The outside edge still bears weight when turning off the lip.
      const left = step.leg.position.x - .06, right = step.leg.position.x + .06;
      const heel = Math.max(o.footing(left, step.z - .0355), o.footing(right, step.z - .0355));
      const toe = Math.max(o.footing(left, step.z + .1455), o.footing(right, step.z + .1455));
      step.pitch += clamp(Math.atan2(heel - toe, .181), -.24, .24);
      const rise = .181 * Math.sin(step.pitch);
      step.lift += Math.max(heel - Math.max(0, rise), toe + Math.min(0, rise));
    }
    // Lower the pelvis before the lead boot reaches the step off the pad.
    const drop = o.footing ? Math.min(0, o.footing(0, .36 * length) + .03) : 0;
    plant(height - crouch + drop);
    if (o.footing) for (const step of feet) {
      step.pitch = step.flatPitch;
      step.lift = step.flatLift;
    }
    torso.position.set(hips.position.x, hips.position.y + breath, 0);
    torso.rotation.set(
      smooth(torso.rotation.x, .022 + walk * .052 + check * .109 + grow * .29 +
        listen * .043 + point * .065 + nod * .033 + breath * 2),
      smooth(torso.rotation.y, .24 * look + .1 * walk * reach + .04 * scan -
        hand * (.075 * talk + .116 * inspect + .16 * point + .07 * wave)),
      smooth(torso.rotation.z, -.028 * weight - hand * (.031 * intent + .037 * grow))
    );
    head.rotation.set(
      smooth(head.rotation.x, -(o.aimPitch || 0) - torso.rotation.x + .183 * nod + .24 * check +
        .31 * grow - .16 * survey + .067 * accent - .038 * wave - .041 * scan),
      smooth(head.rotation.y, look - torso.rotation.y + .21 * scan + .009 * Math.sin(t * 1.12)),
      smooth(head.rotation.z, -.7 * torso.rotation.z + listen * variation * .095 + hand * .055 * wave)
    );
    for (const { arm, forearm, side } of arms) {
      const swing = side * walk * Math.cos(phase - .22);
      const lead = side === hand;
      const speak = lead ? talk : talk * (.04 + emphasis * .24);
      const signal = lead ? wave : 0, direct = lead ? point : 0;
      const job = lead ? inspect : 0;
      const touch = lead ? 0 : tap;
      const brace = lead ? 0 : grow;
      const flick = signal * Math.sin((time - .38) * 13);
      arm.rotation.set(
        smooth(arm.rotation.x, .064 + .355 * swing - (.27 + .17 * emphasis) * speak -
          raise * job - .52 * touch - .3 * brace - 1.92 * signal -
          (1.58 + (o.aimPitch || 0)) * direct + .019 * Math.sin(t * .93 + side)),
        smooth(arm.rotation.y, -side * (.27 * speak + cross * job +
          .967 * touch - .18 * signal - .11 * direct)),
        smooth(arm.rotation.z, side * (.123 + .14 * speak + open * job - .04 * touch -
          .109 * brace + .59 * signal + .06 * direct + .012 * weight))
      );
      forearm.rotation.set(
        smooth(forearm.rotation.x, -.204 - .155 * (walk - swing) - (.94 - .21 * emphasis) * speak -
          (lead ? .265 * accent : 0) - bend * job - 1.245 * touch - 1.08 * signal - .167 * direct + side * weight * .038),
        smooth(forearm.rotation.y, side * (.65 * speak + palm * job + .36 * signal)),
        smooth(forearm.rotation.z, side * (.45 * flick + .12 * speak + tilt * job - .07 * touch))
      );
    }
  };
}

export function createAstronaut(opts = {}) {
  const pilot = !!opts.scarf && opts.pilotShell !== false;
  const suit = opts.suit ?? '#e9e1ce';
  const accentColor = opts.accent ?? '#c95a27';
  const glow = opts.glow ?? '#86c7d3';
  const textile = (name, color, options = {}) => astronautMaterial(name + ':' + color, () =>
    new THREE.MeshPhysicalMaterial({
      color, roughness: 0.83, sheen: 0.43, sheenRoughness: 0.69, sheenColor: '#c8b89f',
      normalMap: fabricNormal(), normalScale: new THREE.Vector2(0.36, 0.36), ...options,
    }));
  const fabric = textile('suit', suit, { vertexColors: true });
  const panel = textile('panel', new THREE.Color(suit).multiplyScalar(0.67).getHex(), { roughness: 0.87 });
  const accent = textile('patch', accentColor);
  const rubber = std('#282f34', { roughness: 0.89 });
  const webbing = textile('webbing', '#54616a');
  const frame = std('#303f49', { roughness: 0.56, metalness: 0.36 });
  const titanium = std('#879ba3', { roughness: 0.42, metalness: 0.68 });
  const shell = physical(suit, { roughness: 0.46, metalness: 0.14, clearcoat: 0.27 });
  const display = std('#446475', { emissive: glow, emissiveIntensity: 0.68, roughness: 0.34 });
  const visor = astronautMaterial('gold visor', () => {
    const film = visorFilm();
    const material = new THREE.MeshPhysicalMaterial({
      map: film, metalness: 0.77, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.09,
      envMapIntensity: 1.35, emissive: '#ffffff', emissiveMap: film, emissiveIntensity: 0.085,
    });
    // r187 uses the scene's intensity when a material inherits its environment map.
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',
        THREE.ShaderChunk.envmap_physical_pars_fragment.replaceAll('envMapIntensity', '(envMapIntensity * 1.35)'));
    };
    material.customProgramCacheKey = () => 'eva-gold-visor';
    return material;
  });
  const lampMaterial = (level) => std('#dbeaf0', {
    emissive: '#cdf5ff', emissiveIntensity: 0.15 + level * 0.16, roughness: 0.25,
  });

  const group = new THREE.Group();
  const P = {};
  const woven = astronautMaterial('woven finish', () => suitFinish(fabric.clone()));
  const finishes = new Map([
    [fabric, woven], [panel, woven], [webbing, woven],
    [frame, hardware], [titanium, hardware], [rubber, hardware],
  ]);
  const { add, mount, offsets } = createSuitBatches(finishes, opts.scarf ? null : woven);
  const oval = (parent, material, x, y, z, w, h, d, geo = sphere(1, 6, 4)) => {
    const mesh = add(parent, geo, material, x, y, z);
    mesh.scale.set(w, h, d);
    return mesh;
  };
  const box = (parent, material, x, y, z, w, h, d, radius) =>
    add(parent, cachedGeo(`eva:box:${w},${h},${d},${radius}`, () => suitBox(w, h, d, radius)),
      material, x, y, z);
  const plate = (parent, material, x, y, z, w, h, d, r) => {
    const geometry = cachedGeo(`eva:plate:${w},${h},${d},${r}`, () => {
      const shape = new THREE.Shape();
      const x = w * 0.5, y = h * 0.5;
      shape.moveTo(-x + r, -y);
      for (const [px, py] of [[x - r, -y], [x, -y + r], [x, y - r], [x - r, y],
        [-x + r, y], [-x, y - r], [-x, -y + r]]) shape.lineTo(px, py);
      shape.closePath();
      return new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }).translate(0, 0, -d * 0.5);
    });
    return add(parent, geometry, material, x, y, z);
  };
  const profile = (parent, material, label, points, segments, zScale) => {
    const geometry = cachedGeo('eva:profile:' + label, () =>
      material === fabric ? pressureFabric(points, segments) :
        new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments));
    const mesh = add(parent, geometry, material, 0, 0, 0);
    mesh.scale.z = zScale;
    return mesh;
  };
  const tube = (parent, material, points, radius, segments, sides = 3) => {
    const geometry = cachedGeo(`eva:tube:${points.join(';')}:${radius}:${segments}:${sides}`, () =>
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
        segments, radius, sides));
    return add(parent, geometry, material, 0, 0, 0);
  };
  const ring = (parent, material, y, r, thickness, depth = 1, segments = 10) => {
    const mesh = add(parent, torus(r, thickness, 3, segments), material, 0, y, 0, Math.PI / 2);
    mesh.scale.y = depth;
    return mesh;
  };
  const bellows = (parent, y, r, depth = 1, step = 0.017) => {
    // Two broad seal ribs share a single wall at the valley.
    const shape = [[0.96, -1.55], [1.075, -0.8], [0.97, 0], [1.08, 0.8], [0.96, 1.55]];
    const geometry = cachedGeo(`eva:bellows:${r}:${step}`, () =>
      new THREE.LatheGeometry(shape.map(([radius, offset]) =>
        new THREE.Vector2(r * radius, step * offset)), 10));
    add(parent, geometry, rubber, 0, y, 0).scale.z = depth;
  };

  const hipHeight = 0.936;
  const hips = pivot(group, 0, hipHeight, 0);
  profile(hips, panel, 'pelvis', [[0, -0.082], [0.181, -0.051],
    [0.198, 0.033], [0.169, 0.107], [0, 0.115]], 12, 0.72);
  add(hips, cylinder(0.185, 0.2, 0.049, 12), webbing, 0, 0.056, 0).scale.z = 0.758;
  plate(hips, frame, 0, 0.062, 0.143, 0.073, 0.043, 0.023, 0.007);
  for (const side of [-1, 1]) {
    const pouch = plate(hips, panel, side * 0.17, 0.027, 0.091, 0.088, 0.123, 0.071, 0.016);
    pouch.rotation.y = side * 0.61;
    const flap = plate(hips, webbing, side * 0.181, 0.057, 0.112, 0.086, 0.037, 0.028, 0.007);
    flap.rotation.y = pouch.rotation.y;
  }

  P.legL = pivot(hips, -0.113, -0.018, 0);
  P.legR = pivot(hips, 0.113, -0.018, 0);
  const legs = [];
  for (const [leg, side] of [[P.legL, -1], [P.legR, 1]]) {
    profile(leg, fabric, 'thigh', [[0, -0.411], [0.063, -0.408, 0, 0.48],
      [0.079, -0.371, 0.007], [0.074, -0.357, 0.009, 0.72], [0.085, -0.338, 0.01],
      [0.082, -0.312, 0.01, 0.8], [0.092, -0.262, 0.007], [0.096, -0.128],
      [0.091, -0.106, 0.011, 0.83], [0.096, -0.074, 0.011], [0.067, 0.018], [0, 0.024]], 10, 1.06);
    // Keep the sample pouch on the free-hand side. Its inward face buries
    // into the rounded thigh; the flap clears the hand during a stride.
    if (side > 0) {
      const pouch = plate(leg, panel, 0.09, -0.21, -0.012, 0.113, 0.148, 0.039, 0.018);
      const flap = plate(leg, webbing, 0.108, -0.166, -0.012, 0.115, 0.052, 0.019, 0.009);
      pouch.rotation.y = flap.rotation.y = Math.PI / 2;
    }
    const shin = pivot(leg, 0, -0.405, 0.004);
    bellows(leg, -0.405, 0.063, 1.02);
    profile(shin, fabric, 'shin', [[0, -0.391], [0.047, -0.385, 0, 0.42],
      [0.054, -0.323, 0.006, 0.6], [0.064, -0.279, 0.009],
      [0.06, -0.264, 0.009, 0.69], [0.069, -0.231, 0.008], [0.073, -0.15],
      [0.067, -0.096, 0.008, 0.74], [0.071, -0.076, 0.008], [0.063, -0.047], [0, 0.002]], 10, 1.08);
    if (!pilot) {
      plate(shin, webbing, 0, -0.042, 0.068, 0.123, 0.136, 0.056, 0.025);
      plate(shin, panel, 0, -0.046, 0.092, 0.106, 0.118, 0.025, 0.021);
      add(shin, cylinder(0.065, 0.058, 0.075, 10), webbing, 0, -0.337, 0).scale.z = 1.09;
    }
    const foot = pivot(shin, 0, -0.392, -0.005);
    bellows(foot, 0.001, 0.049, 1.06, 0.012);
    box(foot, rubber, 0, -0.093, 0.058, 0.133, 0.044, 0.249, 0.018);
    if (!pilot) {
      plate(foot, panel, 0, -0.044, 0.028, 0.125, 0.093, 0.17, 0.024);
      plate(foot, rubber, 0, -0.063, 0.131, 0.124, 0.059, 0.099, 0.013);
    }
    for (const edge of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        add(foot, cachedGeo('eva:tread', () => new THREE.BoxGeometry(0.035, 0.018, 0.025)),
          rubber, edge * 0.046, -0.112, -0.023 + i * 0.052);
      }
    }
    legs.push({ leg, shin, foot, side });
  }

  P.torso = pivot(group, 0, hipHeight, 0);
  const chest = profile(P.torso, fabric, 'torso', [[0, 0.048], [0.156, 0.056, 0, 0.57],
    [0.169, 0.102, 0.008], [0.162, 0.125, 0.009, 0.78], [0.173, 0.156, 0.012],
    [0.166, 0.181, 0.009, 0.79], [0.195, 0.296], [0.224, 0.426],
    [0.206, 0.464], [0.104, 0.523, 0, 0.74], [0, 0.533]], 16, 0.69);
  // A single chest unit receives both hoses. Keep the glass inside its bezel.
  box(P.torso, frame, 0, 0.303, 0.149, 0.193, 0.118, 0.077, 0.018);
  plate(P.torso, titanium, 0, 0.305, 0.185, 0.171, 0.092, 0.015, 0.012);
  plate(P.torso, rubber, 0, 0.317, 0.193, 0.14, 0.041, 0.009, 0.006);
  const screen = cachedGeo('eva:screen', () => new THREE.PlaneGeometry(0.086, 0.017));
  add(P.torso, screen, display, -0.013, 0.317, 0.198);
  plate(P.torso, accent, 0.045, 0.279, 0.193, 0.034, 0.019, 0.016, 0.003);
  for (const [kind, x, y, w, h] of [['name tape', -0.077, 0.398, 0.079, 0.027],
    ['mission patch', 0.086, 0.396, 0.056, 0.056]]) {
    const tab = cachedGeo('eva:' + kind, () => chestPanel(chest, 6, 1,
      (u, v) => [x + (u - 0.5) * w, y + (v - 0.5) * h]));
    add(P.torso, tab, astronautInsignia(kind), 0, 0, 0);
  }
  for (const side of [-1, 1]) {
    const strap = cachedGeo('eva:strap:' + side, () => {
      // Stay within a single angular panel and follow the profile rings so
      // neither edge sinks into the cloth as the strap curves over the chest.
      const path = [[0.092, 0.306], [0.125, 0.359], [0.142, 0.426], [0.129, 0.464], [0.056, 0.523]];
      return chestPanel(chest, 1, path.length - 1, (u, v) => {
        const [x, y] = path[Math.round(v * (path.length - 1))];
        return [side * x + (u - 0.5) * 0.03, y];
      });
    });
    add(P.torso, strap, webbing, 0, 0, 0);
  }

  // A removable filter cassette and an externally strapped reserve cylinder.
  // The nozzles and jets below retain the original pack pivot and outlets.
  const pack = pivot(P.torso, 0, 0.302, -0.219);
  offsets.add(pack);
  box(pack, frame, 0, 0, 0, 0.355, 0.437, 0.218, 0.041);
  box(pack, shell, -0.05, -0.009, -0.085, 0.238, 0.363, 0.139, 0.037);
  plate(pack, accent, -0.05, 0.132, -0.099, 0.246, 0.105, 0.124, 0.026);
  plate(pack, frame, -0.05, 0.026, -0.155, 0.176, 0.095, 0.015, 0.014);
  for (let i = 0; i < 3; i++) {
    add(pack, cachedGeo('eva:vent', () => new THREE.BoxGeometry(0.145, 0.009, 0.014)),
      titanium, -0.05, 0.003 + i * 0.023, -0.163, 0.38);
  }
  plate(pack, frame, -0.05, -0.118, -0.154, 0.134, 0.039, 0.013, 0.007);
  plate(pack, display, -0.065, -0.118, -0.161, 0.074, 0.012, 0.004, 0.002);
  const reserve = profile(pack, shell, 'reserve', [[0, -0.176], [0.034, -0.166],
    [0.044, -0.134], [0.044, 0.127], [0.036, 0.153], [0.019, 0.163], [0, 0.163]], 12, 1.17);
  reserve.position.set(0.121, 0, -0.104);
  for (const y of [-0.097, 0.088]) {
    add(pack, cylinder(0.049, 0.049, 0.041, 12), frame, 0.121, y, -0.104).scale.z = 1.17;
  }
  add(pack, cylinder(0.025, 0.025, 0.029, 10), titanium, 0.121, 0.17, -0.104);
  P.jets = [];
  const flame = astronautMaterial('exhaust', () => new THREE.MeshBasicMaterial({
    color: '#558bff', opacity: 0.54, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const core = std('#70b7f0', {
    emissive: '#a6f3ff', emissiveIntensity: 2.15, transparent: true, opacity: 0.86,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const exhaust = cachedGeo('eva:exhaust', () => new THREE.ConeGeometry(0.039, 0.39, 10).translate(0, 0.19, 0));
  for (const side of [-1, 1]) {
    tube(P.torso, rubber, [[side * 0.155, 0.178, -0.237], [side * 0.191, 0.138, -0.184],
      [side * 0.204, 0.105, -0.074], [side * 0.197, 0.116, 0.061],
      [side * 0.145, 0.172, 0.14], [side * 0.078, 0.248, 0.174]], 0.014, 10, 5);
    add(P.torso, cylinder(0.018, 0.018, 0.023, 8), titanium, side * 0.078, 0.245, 0.172);
    const x = side * 0.116;
    add(pack, cylinder(0.034, 0.048, 0.073, 12), titanium, x, -0.22, -0.08);
    const nozzle = pivot(pack, x, -0.257, -0.08);
    offsets.add(nozzle);
    ring(nozzle, frame, 0, 0.037, 0.008, 1, 9);
    add(nozzle, cone(0.033, 0.025, 8), frame, 0, 0.009, 0);
    const jet = m(exhaust, flame, 0, 0.002, 0, nozzle);
    jet.visible = false;
    jet.rotation.x = Math.PI;
    m(cone(0.024, 0.21, 8), core, 0, 0.084, 0, jet);
    P.jets.push(jet);
  }

  P.head = pivot(P.torso, 0, 0.554, 0);
  P.helmet = pivot(P.head, 0, 0, 0);
  ring(P.torso, rubber, 0.53, 0.099, 0.014, 0.91);
  ring(P.helmet, titanium, 0.006, 0.106, 0.013, 0.92, 12);
  profile(P.helmet, frame, 'helmet coupling', [[0.085, -0.036], [0.1, 0.008], [0.099, 0.026],
    [0.091, 0.043]], 12, 0.92);
  const dome = sphere(1, 20, 12);
  const helmetShell = m(dome, shell, 0, 0.165, -0.006, P.helmet);
  helmetShell.scale.set(0.142, 0.165, 0.145);
  add(P.helmet, cachedGeo('eva:crown', crownPanel), accent, 0, 0, 0);
  const visorPoint = (u, v) => {
    const phi = 0.37 + (Math.PI - 0.74) * u;
    const taper = (2 * u - 1) ** 4;
    const theta = THREE.MathUtils.lerp(0.68 + 0.27 * taper, 2.16 - 0.29 * taper, v);
    return [-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)];
  };
  const visorGeometry = cachedGeo('eva:visor', () => {
    const geo = new THREE.SphereGeometry(1, 20, 7, 0.37, Math.PI - 0.74, 0.68, 1.48);
    const { position, normal, uv } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      const point = visorPoint(uv.getX(i), 1 - uv.getY(i));
      position.setXYZ(i, ...point);
      normal.setXYZ(i, ...point);
    }
    return geo;
  });
  oval(P.helmet, visor, 0, 0.162, 0.003, 0.148, 0.169, 0.153, visorGeometry);
  const visorRim = (u, v) => {
    const [x, y, z] = visorPoint(u, v);
    return [0.148 * x, 0.162 + 0.169 * y, 0.003 + 0.153 * z];
  };
  if (!pilot) {
    for (const edge of [0, 1]) {
      tube(P.helmet, frame, Array.from({ length: 7 }, (_, i) => visorRim(i / 6, edge)), 0.0055, 9);
      tube(P.helmet, frame, Array.from({ length: 5 }, (_, i) => visorRim(edge, i / 4)), 0.0055, 5);
    }
    for (const side of [-1, 1]) {
      const radio = plate(P.helmet, titanium, side * 0.136, 0.168, -0.009, 0.087, 0.092, 0.038, 0.02);
      radio.rotation.y = side * Math.PI / 2;
    }
  }
  plate(P.helmet, frame, -0.133, 0.181, 0.055, 0.062, 0.057, 0.079, 0.011);
  add(P.helmet, cylinder(0.024, 0.024, 0.014, 12), titanium, -0.136, 0.185, 0.095, Math.PI / 2);
  P.lamp = m(cylinder(0.017, 0.017, 0.006, 12), lampMaterial(0), -0.136, 0.185, 0.103, P.helmet);
  P.lamp.rotation.x = Math.PI / 2;
  plate(P.helmet, frame, 0.134, 0.19, 0.047, 0.053, 0.046, 0.072, 0.01);
  add(P.helmet, cylinder(0.014, 0.015, 0.012, 10), titanium, 0.136, 0.192, 0.083, Math.PI / 2);
  add(P.helmet, cylinder(0.009, 0.009, 0.004, 10), physical('#1a2e3e', { clearcoat: 1 }),
    0.136, 0.192, 0.09, Math.PI / 2);

  P.face = pivot(P.head, 0, 0, 0);
  P.face.visible = false;
  if (pilot) {
    const skin = new THREE.Color(opts.skin ?? '#c9906b').getHex();
    const hair = new THREE.Color(opts.hair ?? '#302622').getHex();
    const portrait = cachedGeo(`eva:portrait:${skin}:${hair}`, () => pilotPortrait(skin, hair));
    add(P.face, portrait, hardware, 0, 0, 0);
  } else {
    P.face.scale.set(1.04, 1.12, 1.03);
    const skinColor = new THREE.Color(opts.skin ?? '#c9906b');
    const skin = physical(skinColor.getHex(), {
      roughness: 0.63, metalness: 0, sheen: 0.36, sheenColor: '#c9826d', sheenRoughness: 0.8,
      clearcoat: 0.15, clearcoatRoughness: 0.71,
    });
    const lips = std(skinColor.clone().lerp(new THREE.Color('#7c3a37'), 0.31).getHex(), { roughness: 0.63 });
    const sockets = std(skinColor.clone().lerp(new THREE.Color('#3e2723'), 0.38).getHex(), { roughness: 0.82 });
    const hair = std(opts.hair ?? '#302622', { roughness: 0.81 });
    const sclera = std('#c7beb0', { roughness: 0.48 });
    const iris = std('#38413a', { roughness: 0.37 });
    for (const detail of [lips, sockets, sclera, iris]) finishes.set(detail, hardware);
    add(P.face, cylinder(0.045, 0.055, 0.097, 10), skin, 0, 0.03, 0);
    const contours = [
      [0, 0.046, 0.041], [0.027, 0.049, 0.042], [0.045, 0.063, 0.021],
      [0.059, 0.083, 0.015], [0.07, 0.108, 0.008], [0.077, 0.135, 0],
      [0.079, 0.166, -0.006], [0.079, 0.194, -0.008], [0.065, 0.228, -0.009],
      [0.04, 0.248, -0.013], [0, 0.253, -0.015],
    ];
    const faceDepth = (r, z, center) => {
      const front = r > 0 ? Math.max(0, z / r) : 0;
      return z * (z > 0 ? 0.95 : 1.12) + center + r * 0.22 * front * (1 - front);
    };
    const skull = cachedGeo('eva:skull', () => {
      const geo = new THREE.LatheGeometry(contours.map(([r, y]) => new THREE.Vector2(r, y)), 20);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const [r, , center] = contours[i % contours.length];
        pos.setZ(i, faceDepth(r, pos.getZ(i), center));
      }
      geo.computeVertexNormals();
      const normal = geo.attributes.normal;
      const first = new THREE.Vector3(), last = new THREE.Vector3();
      for (let i = 0; i < contours.length; i++) {
        const j = normal.count - contours.length + i;
        first.fromBufferAttribute(normal, i).add(last.fromBufferAttribute(normal, j)).normalize();
        normal.setXYZ(i, first.x, first.y, first.z);
        normal.setXYZ(j, first.x, first.y, first.z);
      }
      return geo;
    });
    add(P.face, skull, skin, 0, 0, 0);
    const hairCap = cachedGeo('eva:hair', () => {
      const geo = new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
      const { position, uv } = geo.attributes;
      for (let i = 0; i < position.count; i++) {
        const phi = uv.getX(i) * Math.PI * 2;
        const front = Math.sin(phi);
        const hairline = 0.153 + front * 0.047 + Math.cos(phi) * front * 0.014;
        const v = 1 - uv.getY(i);
        const y = 0.253 - (0.253 - hairline) * v ** 2;
        const hi = contours.findIndex(([, height]) => height >= y);
        const [r0, y0, z0] = contours[hi - 1];
        const [r1, y1, z1] = contours[hi];
        const f = (y - y0) / (y1 - y0);
        const r = THREE.MathUtils.lerp(r0, r1, f);
        const center = THREE.MathUtils.lerp(z0, z1, f);
        const bulk = 0.008 * Math.min(1, v * 6);
        position.setXYZ(i, -(r + bulk) * Math.cos(phi), y + 0.009 * (1 - v),
          faceDepth(r, r * front, center) + bulk * front);
      }
      geo.computeVertexNormals();
      return geo;
    });
    add(P.face, hairCap, hair, 0, 0, 0);
    for (const side of [-1, 1]) {
      oval(P.face, skin, side * 0.075, 0.123, -0.001, 0.012, 0.025, 0.015, sphere(1, 7, 4));
      oval(P.face, sockets, side * 0.03, 0.152, 0.067, 0.016, 0.007, 0.007, sphere(1, 6, 4)).rotation.y = side * 0.26;
      oval(P.face, sclera, side * 0.03, 0.152, 0.071, 0.0125, 0.0043, 0.004, sphere(1, 6, 4)).rotation.y = side * 0.26;
      oval(P.face, iris, side * 0.029, 0.152, 0.0748, 0.0044, 0.0042, 0.0017, sphere(1, 6, 4));
      tube(P.face, hair, [[side * 0.015, 0.168, 0.073], [side * 0.029, 0.171, 0.071],
        [side * 0.044, 0.167, 0.062]], 0.0022, 5);
    }
    oval(P.face, skin, 0, 0.131, 0.073, 0.012, 0.026, 0.015, sphere(1, 7, 4)).rotation.x = -0.27;
    oval(P.face, skin, 0, 0.119, 0.083, 0.015, 0.009, 0.011, sphere(1, 7, 4));
    tube(P.face, lips, [[-0.022, 0.092, 0.066], [-0.009, 0.091, 0.077], [0, 0.09, 0.079],
      [0.009, 0.091, 0.077], [0.022, 0.092, 0.066]], 0.0031, 7);
  }

  P.armL = pivot(P.torso, 0.222, 0.425, 0);
  P.armR = pivot(P.torso, -0.222, 0.425, 0);
  const arms = [];
  for (const [arm, side] of [[P.armL, 1], [P.armR, -1]]) {
    profile(arm, fabric, 'upper arm', [[0, -0.282], [0.045, -0.28, 0, 0.48],
      [0.063, -0.228, 0.007], [0.059, -0.211, 0.008, 0.75], [0.067, -0.191, 0.009],
      [0.065, -0.151], [0.066, -0.101], [0.065, -0.025], [0.051, 0.03], [0, 0.047]], 10, 1.04);
    const shoulder = m(sphere(1, 10, 6), panel, side * 0.031, -0.048, 0, arm);
    shoulder.scale.set(0.058, 0.098, 0.079);
    shoulder.rotation.z = side * 0.2;
    if (!pilot) {
      add(arm, cylinder(0.073, 0.073, 0.047, 10), accent, 0, -0.163, 0).scale.z = 1.07;
    }
    const forearm = pivot(arm, 0, -0.277, 0);
    bellows(arm, -0.278, 0.049, 1.03, 0.012);
    profile(forearm, fabric, 'forearm', [[0, -0.239], [0.039, -0.236, 0, 0.41],
      [0.048, -0.195, 0.007], [0.044, -0.177, 0.007, 0.72], [0.055, -0.144, 0.006],
      [0.057, -0.076], [0.051, -0.047, 0.006, 0.72], [0.053, -0.033, 0.006],
      [0.039, 0.005], [0, 0.011]], 10, 1.04);
    add(forearm, cylinder(0.053, 0.048, 0.037, 10), rubber, 0, -0.207, 0).scale.z = 1.05;
    add(forearm, cylinder(0.049, 0.049, 0.012, 10), titanium, 0, -0.231, 0).scale.z = 1.05;
    oval(forearm, rubber, 0, -0.272, 0, 0.046, 0.051, 0.031);
    oval(forearm, panel, side * 0.015, -0.273, 0.009, 0.037, 0.026, 0.028, sphere(1, 7, 4));
    const digit = sphere(1, 5, 3);
    const fingerSegment = (x, y, z, length, rx, rz = 0) => {
      const mesh = oval(forearm, rubber, x, y, z, 0.0105, length, 0.009, digit);
      mesh.rotation.set(rx, 0, rz);
    };
    for (let i = 0; i < 4; i++) {
      const x = side * (i - 1.5) * 0.018;
      fingerSegment(x, -0.313 + Math.abs(i - 1) * 0.003, 0, 0.019, -0.28);
      fingerSegment(x, -0.332 + Math.abs(i - 1) * 0.003, 0.01, 0.013, -0.65);
    }
    fingerSegment(-side * 0.04, -0.283, 0.019, 0.02, -0.47, -side * 0.38);
    fingerSegment(-side * 0.047, -0.3, 0.029, 0.014, -0.8, -side * 0.26);
    arms.push({ arm, forearm, side, shoulder });
  }

  P.drill = pivot(P.armR, 0, 0, 0);
  const fieldDrill = opts.scarf && opts.drillModel !== false ? buildFieldDrill(P) : null;
  if (!fieldDrill) {
    oval(P.drill, frame, 0, 0.005, 0.092, 0.052, 0.06, 0.116);
    oval(P.drill, accent, 0, 0.036, 0.093, 0.054, 0.034, 0.095);
    add(P.drill, cylinder(0.039, 0.05, 0.051, 10), titanium, 0, 0.002, 0.184, Math.PI / 2);
    const shaft = cachedGeo('eva:drill shaft', () =>
      new THREE.CylinderGeometry(0.011, 0.032, 0.217, 10).translate(0, 0.109, 0));
    P.bit = m(shaft, titanium, 0, 0.002, 0.218, P.drill);
    const flights = cachedGeo('eva:drill flight', () => {
      const path = Array.from({ length: 23 }, (_, i) => {
        const angle = i / 22 * Math.PI * 5;
        const radius = 0.036 - i / 22 * 0.022;
        return new THREE.Vector3(Math.cos(angle) * radius, i / 22 * 0.207, Math.sin(angle) * radius);
      });
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 26, 0.006, 3);
    });
    add(P.bit, flights, shell, 0, 0, 0);
    // The positive end of the bit's local Y axis points along the barrel (+Z).
    P.bit.rotation.x = Math.PI / 2;
  }
  const weaponGlow = std('#5ff3ff', { emissive: '#5ff3ff', emissiveIntensity: 2.2 });
  P.blaster = pivot(P.armR, 0, 0, 0);
  P.blaster.visible = false;
  oval(P.blaster, frame, 0, 0.02, 0.117, 0.048, 0.054, 0.171);
  oval(P.blaster, titanium, 0, 0.06, 0.104, 0.044, 0.022, 0.13);
  add(P.blaster, cylinder(0.025, 0.043, 0.094, 10), frame, 0, 0.02, 0.263, Math.PI / 2);
  add(P.blaster, cachedGeo('eva:power strip', () => new THREE.PlaneGeometry(0.11, 0.012)),
    weaponGlow, -0.048, 0.022, 0.122, 0, -Math.PI / 2);
  P.muzzle = pivot(P.blaster, 0, 0.02, 0.312);
  add(P.muzzle, cylinder(0.015, 0.015, 0.006, 8), weaponGlow, 0, 0, 0, Math.PI / 2);
  const rightForearm = arms[1].forearm;
  let gripPitch = 0;
  const syncTools = () => {
    rightForearm.updateMatrix();
    P.drill.position.set(0, -0.285, 0.032).applyMatrix4(rightForearm.matrix);
    P.drill.rotation.x = rightForearm.rotation.x + gripPitch;
    P.blaster.position.copy(P.drill.position);
    P.blaster.rotation.x = P.drill.rotation.x;
  };

  if (opts.scarf) {
    const scarfMaterial = textile('scarf', '#ae3d34', { side: THREE.DoubleSide });
    ring(P.torso, scarfMaterial, 0.511, 0.119, 0.018, 0.93);
    oval(P.torso, scarfMaterial, 0.105, 0.499, -0.087, 0.038, 0.034, 0.038);
    tube(P.torso, scarfMaterial, [[0.115, 0.504, -0.083], [0.163, 0.511, -0.123],
      [0.21, 0.506, -0.158]], 0.019, 4, 4);
    const sectionLength = 0.106;
    const length = sectionLength * 5;
    const cloth = cachedGeo('eva:scarf cloth', () => {
      const geo = new THREE.PlaneGeometry(1, length, 3, 10);
      geo.rotateX(-Math.PI / 2).translate(0, 0, -length / 2);
      const { position, uv } = geo.attributes;
      const indices = [], weights = [];
      for (let i = 0; i < position.count; i++) {
        const v = uv.getY(i);
        const u = position.getX(i);
        position.setX(i, u * (0.101 - v * 0.047));
        position.setY(i, 0.009 * Math.sin(u * Math.PI * 3) * Math.sin(v * 9));
        const section = Math.min(4, v * 5);
        const bone = Math.floor(section);
        const weight = section - bone;
        indices.push(bone, Math.min(4, bone + 1), 0, 0);
        weights.push(1 - weight, weight, 0, 0);
      }
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
      geo.computeVertexNormals();
      return geo;
    });
    const ribbon = new THREE.SkinnedMesh(cloth, scarfMaterial);
    ribbon.position.set(0.21, 0.506, -0.158);
    ribbon.castShadow = ribbon.receiveShadow = true;
    P.torso.add(ribbon);
    P.scarf = [];
    let parent = ribbon;
    for (let i = 0; i < 5; i++) {
      const bone = new THREE.Bone();
      bone.position.z = i ? -sectionLength : 0;
      P.scarf.push(bone);
      parent.add(bone);
      parent = bone;
    }
    ribbon.updateWorldMatrix(true, false);
    ribbon.bind(new THREE.Skeleton(P.scarf));
    ribbon.frustumCulled = false;
    P.scarf.forEach((bone, i) => bone.rotation.set(i ? 0.031 : -0.83, i ? 0.02 : -0.33, 0));
  }

  // The game curves the entire suit. Standalone grip previews apply
  // curvature only to the shell and drill, so retain separate draws there.
  if (pilot) fitPilotShell(P, opts.batchShell ? (joint, geometry, paint, name, yaw) => {
    finishes.set(paint, hardware);
    add(joint, geometry, paint, 0, 0, 0, 0, yaw).name = name;
  } : undefined);
  mount();
  const miningPose = opts.scarf && opts.grip !== false ? createMiningPose(P, arms) : null;
  for (const { arm, forearm, side } of arms) {
    arm.rotation.z = side * 0.095;
    forearm.rotation.x = -0.12;
  }
  syncTools();

  // Only the pilot wears the scarf. Keep the shared civilian fabrics unchanged.
  const fieldShell = opts.scarf && curveMaterial(physical('#f4ead5', {
    roughness: 0.43, clearcoat: 0.31, emissive: '#d6cdbb', emissiveIntensity: 0.065,
  }));
  let bright = false;
  function syncSuit() {
    if (!fieldShell || bright === studyOn()) return;
    bright = studyOn();
    helmetShell.material = bright ? fieldShell : shell;
    P.helmet.scale.setScalar(bright ? 1.1 : 1);
    for (const { shoulder } of arms) {
      shoulder.material = bright ? fieldShell : panel;
      shoulder.scale.set(bright ? 0.067 : 0.058, bright ? 0.11 : 0.098, bright ? 0.094 : 0.079);
    }
  }
  syncSuit();

  let gait = 0, spin = 0, jetPower = 0, lampLevel = 0;
  let crewPose, stride;
  const pilotPose = (dt, o, smooth) => {
    miningPose?.restore();
    syncSuit();
    const speed = Math.max(0, o.speed || 0);
    const t = o.t || 0;
    const pitch = o.aimPitch || 0;
    const swim = o.swimming;
    stride ??= createPilotStride(group, hips, hipHeight, legs);
    const { walk, run, reach, weight, turn, kick, fall } = stride(dt, o, smooth);
    const air = !o.grounded;
    const aim = o.aiming || o.mining;
    const breath = Math.sin(t * 1.91 + .33 * Math.sin(t * .73)) * .004;
    const glance = THREE.MathUtils.euclideanModulo(t + .43 * Math.sin(t * .41), 12);
    const scan = aim || air ? 0 : (1 - walk) *
      (.143 * beat(glance, 1.2, 1.54, 2.44, 3.2) - .104 * beat(glance, 7, 7.29, 7.87, 8.55));
    gait = smooth(gait, Math.min(speed / 4.6, 1.38));

    // Pelvis and chest counter-rotate. The arms follow, while the helmet
    // looks into a turn and keeps a level horizon under the pack's weight.
    P.torso.position.set(hips.position.x, hips.position.y + breath, 0);
    P.torso.rotation.set(
      smooth(P.torso.rotation.x, swim ? .22 + .05 * kick : air ? .082 + .096 * fall :
        .025 + .05 * walk + .077 * run + breath * 2),
      smooth(P.torso.rotation.y, swim ? .12 * kick : .115 * reach + .09 * turn + .22 * scan),
      smooth(P.torso.rotation.z, swim ? -.085 * kick : -.038 * weight - .066 * walk * turn)
    );
    for (const { arm, forearm, side } of arms) {
      const active = side === -1 && aim;
      const carry = side === -1 && o.carrying && !swim;
      const swing = side * reach;
      let shoulder = swim ? -.68 + .4 * kick * side : air ? -.38 - .27 * fall :
        .068 + swing * (.37 + .19 * run) + .016 * Math.sin(t * .92 + side);
      let elbow = swim ? -.78 - .27 * kick * side : air ? -.48 + .1 * fall :
        -.213 - .17 * (walk - swing) - .34 * run + side * weight * .038;
      let spread = swim ? .61 + .19 * kick * side : air ? .32 + .23 * fall : .118 + .036 * run;
      if (active) {
        shoulder = -1.13 - pitch - P.torso.rotation.x;
        elbow = -.44;
        spread = .075;
      } else if (carry) {
        shoulder = -.40 + swing * .035;
        elbow = -1.08 - swing * .045;
        spread = .28;
      } else if (side === -1 && o.tool === 'blaster' && !swim) {
        shoulder = -.21 + .105 * swing;
        elbow = -.75 - .11 * swing;
        spread = .18;
      }
      arm.rotation.x = smooth(arm.rotation.x, shoulder);
      arm.rotation.y = smooth(arm.rotation.y, carry ? -.25 : active ? -P.torso.rotation.y : 0);
      arm.rotation.z = smooth(arm.rotation.z, side * spread);
      forearm.rotation.x = smooth(forearm.rotation.x, elbow);
    }
    gripPitch = smooth(gripPitch, aim ? Math.PI / 2 : o.tool === 'blaster' ? 1.33 : 0);
    syncTools();
    if (opts.scarf && opts.grip !== false && o.tool === 'drill') P.drill.rotation.x = rightForearm.rotation.x + Math.PI / 2;
    spin = smooth(spin, o.mining ? 42 : 0);
    P.bit.rotation.y = (P.bit.rotation.y + dt * spin) % (Math.PI * 2);
    P.head.rotation.set(
      smooth(P.head.rotation.x, -pitch * (aim ? .53 : .44) - P.torso.rotation.x * .61 + breath - .14 * scan),
      smooth(P.head.rotation.y, -P.torso.rotation.y * .71 + .23 * turn + scan + .012 * Math.sin(t * 1.15)),
      smooth(P.head.rotation.z, -P.torso.rotation.z * .64)
    );
  };
  const anim = (dt, o) => {
    const blend = 1 - Math.exp(-12 * dt);
    const smooth = (value, target) => value + (target - value) * blend;
    if (o.crew) {
      crewPose ??= createCrewPose(group, P, hips, hipHeight, legs, arms);
      crewPose(dt, o, smooth);
    } else {
      pilotPose(dt, o, smooth);
    }
    const t = o.t || 0;
    const air = !o.grounded;
    P.drill.visible = o.tool === 'drill';
    P.blaster.visible = o.tool === 'blaster';
    P.helmet.visible = !o.helmetOff;
    P.face.visible = !!o.helmetOff;
    lampLevel = smooth(lampLevel, o.lamp ? 24 : 0);
    const level = Math.round(lampLevel);
    if (level !== P.lamp.userData.level) {
      const next = lampMaterial(level);
      if (P.lamp.material.userData.curved) curveMaterial(next);
      P.lamp.material = next;
      P.lamp.userData.level = level;
    }
    jetPower = smooth(jetPower, +!!o.jet);
    for (let i = 0; i < P.jets.length; i++) {
      const jet = P.jets[i];
      jet.visible = jetPower > 0.012;
      const flicker = 0.96 + Math.sin(t * 47 + i * 1.9) * 0.11 + Math.sin(t * 73) * 0.06;
      jet.scale.set(0.45 + jetPower * 0.55, jetPower * flicker, 0.45 + jetPower * 0.55);
    }
    P.scarf?.forEach((seg, i) => {
      const hang = i === 0 ? -0.83 + gait * 0.55 + (air ? 0.18 : 0) : 0.031;
      seg.rotation.x = smooth(seg.rotation.x, hang + Math.sin(t * 5 - i * 0.88) * (0.07 + gait * 0.085));
      seg.rotation.y = smooth(seg.rotation.y, (i ? 0.02 : -0.33) + Math.sin(t * 3.6 - i * 0.72) * 0.15);
      seg.rotation.z = smooth(seg.rotation.z, Math.cos(t * 4.9 - i) * (0.05 + gait * 0.09));
    });
    const activity = miningPose?.(dt, o) ?? Number(!!o.mining);
    if (opts.drillResponse !== false) fieldDrill?.(dt, activity, t);
  };
  return { group, parts: P, anim, syncSuit, joints: { hips, arms, legs }, restoreToolPose: miningPose?.restore };
}

// LUMI drone
export { createFieldLumi as createDrone };
export function createClassicDrone() {
  const g = new THREE.Group();
  const bodyMat = physical('#f4f2ee', { roughness: 0.2, metalness: 0.2, clearcoat: 1 });
  m(sphere(0.24, 32, 24), bodyMat, 0, 0, 0, g);
  const bandMat = std('#202a34', { roughness: 0.26, metalness: 0.48 });
  const band = m(torus(0.215, 0.045, 12, 40), bandMat, 0, 0, 0, g);
  band.rotation.x = Math.PI / 2;
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#5ff3ff', emissive: '#5ff3ff', emissiveIntensity: 3.5, metalness: 0.2, roughness: 0.2 });
  const eye = m(sphere(0.075, 20, 14), eyeMat, 0, 0.02, 0.237, g);
  const finMat = physical('#e8742c', { roughness: 0.3, metalness: 0.3 });
  for (const side of [-1, 1]) {
    const fin = m(cone(0.085, 0.21, 12), finMat, side * 0.27, 0, 0, g);
    fin.rotation.z = side * Math.PI / 2;
  }
  const antenna = m(cylinder(0.009, 0.012, 0.18, 8), metalMatForDrone(), 0, 0.3, 0, g);
  void antenna;
  m(sphere(0.035, 16, 12), std('#ff4fd8', { emissive: '#ff4fd8', emissiveIntensity: 3 }), 0, 0.39, 0, g);
  const halo = glowSprite('#5ff3ff', 0.72);
  halo.material.opacity = 0.2;
  g.add(halo);
  const ring = m(torus(0.34, 0.012, 8, 40), std('#5ff3ff', { emissive: '#5ff3ff', emissiveIntensity: 2.5 }), 0, -0.05, 0, g);
  ring.rotation.x = Math.PI / 2;
  const anim = (dt, s) => {
    const t = s.t || 0;
    ring.rotation.z += dt * 2;
    ring.scale.setScalar(1 + Math.sin(t * 3) * 0.06);
    eye.scale.y = (Math.sin(t * 0.9) > 0.985) ? 0.15 : 1;
    eyeMat.emissive.set(s.alert ? '#ff4b5c' : s.talking ? '#a8ffef' : '#5ff3ff');
    eyeMat.emissiveIntensity = s.talking ? 3 + Math.sin(t * 20) * 1.2 : 3.2;
  };
  return { group: g, anim };
}
function metalMatForDrone() {
  return std('#8b98a1', { roughness: 0.3, metalness: 0.8 });
}

// Crystal aliens
function crystalMat(color, glow, intensity = 0.35) {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.58,
    roughness: 0.16,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    iridescence: 0.8,
    iridescenceIOR: 1.3,
    iridescenceThicknessMinimum: 250, iridescenceThicknessMaximum: 600,
    emissive: glow,
    emissiveIntensity: intensity,
    flatShading: true,
  });
}
export function createAlien(kind) {
  const g = new THREE.Group();
  const P = { legs: [] };
  let body, bodyMat, coreMat;
  const gem = (parent, geo, mat, x, y, z, scale) => {
    const mesh = m(geo, mat, x, y, z, parent);
    if (scale) mesh.scale.set(...scale);
    return mesh;
  };
  if (kind === 'shardling') {
    bodyMat = crystalMat('#5a2fb0', '#7a3cff');
    coreMat = std('#ff6ae6', { emissive: '#ff4fd8', emissiveIntensity: 3 });
    P.body = pivot(g, 0, 0.6, 0);
    body = gem(P.body, octa(0.5), bodyMat, 0, 0, 0, [0.9, 0.62, 1.25]);
    gem(P.body, ico(0.16), coreMat, 0, 0.05, 0.25);
    for (const [x, z, r] of [[0, -0.25, 0.3], [0.15, 0.0, 0.5], [-0.15, 0.1, 0.5]]) {
      const spire = gem(P.body, cone(0.08, 0.5, 6), bodyMat, x, 0.35, z);
      spire.rotation.x = -r;
      spire.rotation.z = x * 2;
    }
    const eyes = std('#9ff8ff', { emissive: '#5ff3ff', emissiveIntensity: 4 });
    gem(P.body, octa(0.055), eyes, 0.12, 0.1, 0.6, [1.2, 0.65, 0.5]);
    gem(P.body, octa(0.055), eyes, -0.12, 0.1, 0.6, [1.2, 0.65, 0.5]);
    for (let i = 0; i < 4; i++) {
      const side = i < 2 ? 1 : -1;
      const fz = i % 2 ? -0.25 : 0.25;
      const lp = pivot(g, side * 0.3, 0.6, fz);
      const upper = gem(lp, octa(0.13), bodyMat, side * 0.12, -0.14, 0, [0.75, 1.65, 0.8]);
      upper.rotation.z = side * 0.55;
      const lower = gem(lp, octa(0.11), bodyMat, side * 0.27, -0.45, 0.02, [0.55, 1.7, 0.6]);
      lower.rotation.z = -side * 0.1;
      P.legs.push(lp);
    }
  } else if (kind === 'spitter') {
    bodyMat = crystalMat('#1f6b6a', '#2affd0');
    coreMat = std('#b6ff6a', { emissive: '#8aff4a', emissiveIntensity: 3 });
    P.body = pivot(g, 0, 0.95, 0);
    body = gem(P.body, dodeca(0.52), bodyMat, 0, 0, 0, [0.8, 1.1, 0.72]);
    P.sac = gem(P.body, ico(0.3, 1), coreMat, 0, 0.62, 0.05, [1, 1.12, 0.9]);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      const spire = gem(P.body, cone(0.06, 0.45, 5), bodyMat, Math.cos(a) * 0.25, 0.75, Math.sin(a) * 0.25);
      spire.rotation.z = Math.cos(a) * 0.6;
      spire.rotation.x = -Math.sin(a) * 0.6;
    }
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      const lp = pivot(g, Math.cos(a) * 0.3, 0.5, Math.sin(a) * 0.3);
      const upper = gem(lp, octa(0.14), bodyMat, Math.cos(a) * 0.08, -0.12, Math.sin(a) * 0.08, [0.8, 1.5, 0.8]);
      upper.rotation.z = Math.cos(a) * 0.5;
      upper.rotation.x = -Math.sin(a) * 0.5;
      gem(lp, octa(0.12), bodyMat, Math.cos(a) * 0.15, -0.43, Math.sin(a) * 0.15, [0.6, 1.6, 0.65]);
      P.legs.push(lp);
    }
    P.mouth = pivot(P.body, 0, 0.62, 0.3);
    gem(P.mouth, octa(0.095), std('#fdffd2', { emissive: '#aaff65', emissiveIntensity: 2 }), 0, 0, 0, [1.3, 0.65, 0.55]);
  } else if (kind === 'brute') {
    bodyMat = crystalMat('#7a2050', '#ff3c8a');
    coreMat = std('#ffd0f0', { emissive: '#ff4fd8', emissiveIntensity: 3.5 });
    P.body = pivot(g, 0, 1.3, 0);
    body = gem(P.body, dodeca(0.8), bodyMat, 0, 0, 0, [1.1, 1, 0.9]);
    gem(P.body, octa(0.3), coreMat, 0, 0.1, 0.62);
    gem(P.body, dodeca(0.45), bodyMat, 0, 0.95, 0.1, [1, 1.1, 0.85]);
    for (const side of [1, -1]) {
      const ap = pivot(P.body, side * 0.85, 0.35, 0);
      P.legs.push(ap);
      const arm = gem(ap, dodeca(0.42), bodyMat, side * 0.2, -0.55, 0.1, [0.7, 1.5, 0.7]);
      arm.rotation.z = side * 0.14;
      gem(ap, octa(0.24), bodyMat, side * 0.2, -0.94, 0.12, [1.35, 0.75, 1]);
      const lp = pivot(g, side * 0.4, 0.8, 0);
      P.legs.push(lp);
      gem(lp, dodeca(0.3), bodyMat, 0, -0.4, 0, [0.9, 1.35, 0.9]);
      gem(lp, octa(0.3), bodyMat, 0, -0.79, 0.08, [1.4, 0.55, 1.2]);
    }
  } else {
    bodyMat = crystalMat('#3b1d7a', '#a64dff', 0.5);
    coreMat = std('#fff2ff', { emissive: '#ff4fd8', emissiveIntensity: 5 });
    P.body = pivot(g, 0, 3.6, 0);
    body = gem(P.body, octa(1.6), bodyMat, 0, 0, 0, [1, 1.5, 0.8]);
    P.core = gem(P.body, ico(0.5, 1), coreMat, 0, 0.3, 1.05);
    const crown = pivot(P.body, 0, 2.2, 0);
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2;
      const spire = gem(crown, cone(0.22, 1.6 + (i % 2) * 0.8, 6), bodyMat, Math.cos(a) * 0.7, 0.5, Math.sin(a) * 0.5);
      spire.rotation.z = -Math.cos(a) * 0.4;
      spire.rotation.x = Math.sin(a) * 0.4;
    }
    const eyes = std('#ffffff', { emissive: '#5ff3ff', emissiveIntensity: 5 });
    for (const x of [-0.45, 0.45]) gem(P.body, octa(0.13), eyes, x, 1.2, 0.95, [1.3, 0.55, 0.5]);
    P.wings = [];
    for (const side of [1, -1]) {
      for (let k = 0; k < 3; k++) {
        const wp = pivot(P.body, side * 1.1, 0.6 - k * 0.6, -0.3);
        const blade = gem(wp, octa(0.5), bodyMat, side * 1.2, 0, 0, [2.6 - k * 0.5, 0.35, 0.6]);
        blade.rotation.z = side * 0.12;
        P.wings.push(wp);
      }
    }
    P.ring = pivot(g, 0, 2.2, 0);
    const ringMat = physical('#6a3cff', {
      metalness: 0.58, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08,
      iridescence: 0.8, iridescenceIOR: 1.3, iridescenceThicknessMinimum: 250, iridescenceThicknessMaximum: 600,
      emissive: '#5ff3ff', emissiveIntensity: 0.9, flatShading: true,
    });
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      const shard = gem(P.ring, octa(0.3), ringMat, Math.cos(a) * 3.4, 0, Math.sin(a) * 3.4, [0.6, 1.4, 0.6]);
      shard.rotation.z = Math.cos(a) * 0.18;
    }
    for (let i = 0; i < 4; i++) {
      const lp = pivot(g, (i < 2 ? 1 : -1) * 1.0, 2.2, (i % 2 ? -0.7 : 0.7));
      P.legs.push(lp);
      const leg = gem(lp, octa(0.3), bodyMat, 0, -1.1, 0, [0.7, 4, 0.7]);
      leg.rotation.z = (i < 2 ? 1 : -1) * 0.35;
      gem(lp, octa(0.18), bodyMat, 0, -2.05, 0.05, [1.2, 0.8, 1]);
    }
    const aura = glowSprite('#ff4fd8', 2.8);
    aura.position.y = 3.6;
    aura.material.opacity = 0.18;
    g.add(aura);
  }
  if (kind !== 'queen') {
    const aura = glowSprite(kind === 'spitter' ? '#2affd0' : '#a64dff', kind === 'brute' ? 1.5 : 1.05);
    aura.position.y = P.body.position.y;
    aura.material.opacity = 0.16;
    g.add(aura);
  }
  const baseEm = bodyMat.emissiveIntensity;
  let ph = Math.random() * 10;
  const anim = (dt, s) => {
    ph += dt * (2 + (s.speed || 0) * 2.2);
    const t = s.t || 0;
    P.legs.forEach((leg, i) => {
      leg.rotation.x = Math.sin(ph * 2 + i * Math.PI * 0.5) * 0.5 * Math.min(1, (s.speed || 0) / 2 + 0.15);
    });
    P.body.position.y += (((kind === 'queen' ? 3.6 + Math.sin(t * 1.3) * 0.3 : kind === 'brute' ? 1.3 : kind === 'spitter' ? 0.95 : 0.6) + Math.abs(Math.sin(ph * 2)) * 0.05) - P.body.position.y) * 0.5;
    bodyMat.emissiveIntensity = baseEm + (s.flash || 0) * (kind === 'queen' ? 1.1 : 2.6);
    bodyMat.emissive.set((s.flash || 0) > 0.05 ? '#ffffff' : (kind === 'spitter' ? '#2affd0' : kind === 'brute' ? '#ff3c8a' : kind === 'queen' ? '#a64dff' : '#7a3cff'));
    coreMat.emissiveIntensity = (kind === 'queen' ? 5 : 3) + Math.sin(t * 6) * 1 + (s.charge || 0) * 6;
    if (P.sac) P.sac.scale.setScalar(1 + (s.charge || 0) * 0.5 + Math.sin(t * 5) * 0.05);
    if (P.ring) {
      P.ring.rotation.y += dt * (0.6 + (s.rage || 0) * 2);
      P.ring.position.y = 2.2 + Math.sin(t) * 0.3;
    }
    if (P.wings) P.wings.forEach((wing, i) => { wing.rotation.z = Math.sin(t * 2 + i) * 0.15 * (i < 3 ? 1 : -1); });
    P.body.rotation.z = Math.sin(ph) * 0.04;
  };
  return { group: g, parts: P, anim, mats: [bodyMat, coreMat] };
}
