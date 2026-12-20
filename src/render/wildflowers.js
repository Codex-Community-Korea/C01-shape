// Ground cover shares the warm tips and folded leaves of the starwood canopy.
// All parts of a clump meet at one buried root. The two render paths use the
// same shapes, as cached chunk templates or as short, instanced wildflowers.
import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';
import { B } from '../data/blocks.js';

const tau = Math.PI * 2;
const root = new Vector3(0, -.044, 0);
const origin = new Vector3();
function radial(p, angle, r, y, side = 0) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return new Vector3(p.x + c*r - s*side, p.y + y, p.z + s*r + c*side);
}

function plant() {
  const positions = [], colors = [], glow = [];
  const tint = new Color();
  function vertex(p, color, light) {
    positions.push(p.x, p.y, p.z);
    tint.setHex(color);
    colors.push(tint.r, tint.g, tint.b);
    glow.push(light);
  }
  function tri(a, b, c, ca, cb = ca, cc = ca, light = 0) {
    vertex(a, ca, light);
    vertex(b, cb, light);
    vertex(c, cc, light);
  }
  function finish() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.setAttribute('aGlow', new Float32BufferAttribute(glow, 1));
    geometry.computeVertexNormals();
    return geometry;
  }
  return { tri, finish };
}

// Two facets per side catch the sun along a pale, raised midrib.
function leaf(m, foot, a, h, reach, width, dry = false) {
  const left = radial(foot, a, reach*.3, h*.57, width);
  const right = radial(foot, a, reach*.3, h*.57, -width);
  const rib = radial(foot, a, reach*.3 - width*.38, h*.57 + width*.35);
  const tip = radial(foot, a, reach, h, width*.42);
  const base = 0x273e33, side = dry ? 0x948353 : 0x547553;
  const center = dry ? 0xc8ab68 : 0x87a66c, end = dry ? 0xecd094 : 0xc0cc8f;
  m.tri(foot, left, rib, base, side, center);
  m.tri(foot, rib, right, base, center, side);
  m.tri(left, tip, rib, side, end, center);
  m.tri(rib, tip, right, center, end, side);
}

function tuft(m, count, height, reach) {
  for (let i = 0; i < count; i++) {
    const age = i / count, a = i * 2.4;
    leaf(m, root, a, height*(1 - age*.57 + .09*Math.sin(a*3)),
      reach*(.19 + .85*age), reach*(.095 + .051*Math.cos(a)), i%7 === 5);
  }
}

function stem(m, top, radius, fungus = false) {
  const n = fungus ? 6 : 3;
  for (let i = 0; i < n; i++) {
    const a = i*tau/n, b = (i+1)*tau/n;
    const l = radial(root, a, radius, 0), r = radial(root, b, radius, 0);
    const u = radial(top, a, radius*.67, 0), v = radial(top, b, radius*.67, 0);
    const base = fungus ? 0x836356 : 0x293f32;
    const tip = fungus ? 0xf2dbb1 : 0x789353;
    m.tri(l, u, r, base, tip, base);
    m.tri(r, u, v, base, tip, tip);
  }
}

const drift = [
  [0xc66632, 0xf1a447, 0xffdb83],
  [0xa94250, 0xe47e83, 0xffbbac],
  [0xc78a4b, 0xede0b7, 0xfff3d9],
];
const blue = [0x405b99, 0x6a9cca, 0xd3e4ec];
const rose = [0x842742, 0xcf3d51, 0xff8b7e];

// Tilt the entire whorl. At grazing angles some flowers show the throat
// and others show the rim, independent of the camera.
function whorl(p, r, axis, slope) {
  return (a, d, h, w = 0) => {
    const tilt = d*Math.cos(a-axis) - w*Math.sin(a-axis);
    return radial(p, a, d*r, (h + slope*tilt)*r, w*r);
  };
}

function bloom(m, p, r, angle, colors, light, pointed = false, petals = 5) {
  const [inside, main, tip] = colors;
  const at = whorl(p, r, angle + 1.1, .43);
  const pollen = radial(p, 0, 0, .34*r);
  const width = 1.75 / petals;
  for (let i = 0; i < petals; i++) {
    const a = angle + i*tau/petals;
    const l = at(a, .64, .16, width), b = at(a, .64, .16, -width);
    const end = at(a, 1 + .06*Math.sin(i*4), .38, .04);
    if (pointed) {
      const rib = at(a, .64, .09);
      m.tri(p, l, rib, inside, main, tip, light);
      m.tri(p, rib, b, inside, tip, main, light);
      m.tri(l, end, rib, main, tip, tip, light);
      m.tri(rib, end, b, tip, tip, main, light);
    } else {
      m.tri(p, l, b, inside, main, main, light);
      m.tri(l, end, b, main, tip, main, light);
    }
    m.tri(pollen, at(a + tau/petals, .31, .025), at(a, .31, .025),
      0xffdf88, 0xd98131, 0xd98131, light * .42);
  }
}

function rosette(m, p, r) {
  // Stagger two rings of upturned, overlapping petals around the bud.
  for (let k = 0; k < 2; k++) {
    const n = 7 - k*2, outer = r*(1 - k*.42);
    for (let i = 0; i < n; i++) {
      const a = i*tau/n + k*.65;
      const h = r*(.77 + .22*k + .09*Math.sin(a*3));
      const l = radial(p, a, outer*.67, h*.48, outer*.38);
      const b = radial(p, a, outer*.67, h*.48, -outer*.38);
      const u = radial(p, a, outer*.92, h*.88, outer*.46);
      const v = radial(p, a, outer*.92, h*.79, -outer*.44);
      const t = radial(p, a, outer, h, outer*.09);
      m.tri(p, l, b, rose[0], rose[1], rose[1], .12);
      m.tri(l, u, t, rose[1], rose[1], rose[2], .18);
      m.tri(l, t, b, rose[1], rose[2], rose[1], .18);
      m.tri(b, t, v, rose[1], rose[2], rose[1], .18);
    }
  }
  // The throat meets the stem inside the cup.
  const bud = radial(p, 0, 0, r*.72);
  for (let i = 0; i < 5; i++)
    m.tri(p, radial(bud, i*tau/5, r*.21, 0), radial(bud, (i+1)*tau/5, r*.21, 0),
      rose[0], rose[1], rose[1], .13);
  bloom(m, bud, r*.44, 1, rose, .24);
}

function mushroom(m, p, r, n) {
  stem(m, p, r*.25, true);
  const crown = radial(p, 0, 0, r*.68);
  const rim = a => radial(p, a, r, r*(.06 + .08*Math.cos(3*a)));
  for (let i = 0; i < n; i++) {
    const a = i*tau/n, b = (i+1)*tau/n;
    const l = radial(p, a, r*.58, r*.53), q = radial(p, b, r*.58, r*.53);
    const u = rim(a), v = rim(b);
    const s = radial(u, a, -r*.04, -r*.12), t = radial(v, b, -r*.04, -r*.12);
    const gill = i % 2 ? 0x789f96 : 0xb2d4b7;
    m.tri(crown, q, l, 0xbedcbd, 0x529d98, 0x529d98, .17);
    m.tri(l, q, u, 0x529d98, 0x529d98, 0x276369, .13);
    m.tri(u, q, v, 0x276369, 0x529d98, 0x276369, .13);
    m.tri(u, v, s, 0x97d9bc, 0x97d9bc, 0xf8e5b8, .72);
    m.tri(s, v, t, 0xf8e5b8, 0x97d9bc, 0xf8e5b8, .72);
    m.tri(p, s, t, 0x614637, gill, gill, .31);
  }
}

// A fan of three faces gives each petal a broad, curled lip. The same
// per-instance pigment tints the open cup and its younger, folded bud.
function openCup(m, p, r) {
  const inside = 0x963a2f, mid = 0xe8b999, edge = 0xfff2e2;
  const axis = 2, at = whorl(p, r, axis, .64);
  const pollen = at(axis + Math.PI, .11, .31);
  for (let i = 0; i < 5; i++) {
    const a = .44 + i*tau/5;
    const l = at(a, .48, .08, .35), b = at(a, .48, .08, -.35);
    const h = .32 + .1*Math.sin(4*i);
    const u = at(a, .94, h, .2), v = at(a, .99, h-.09, -.18);
    m.tri(p, l, b, inside, mid, mid, 1);
    m.tri(l, u, b, mid, edge, mid, 1);
    m.tri(b, u, v, mid, edge, edge, 1);
    m.tri(pollen, at(a + tau/5, .32, .03), at(a, .32, .03),
      0xffdc70, 0xc95b23, 0xc95b23, .35);
  }
}

// Both branches use the same three vertices at the fork so the bud
// stays attached when the wind shader bends the stalk. Two sides are
// sufficient for the double-sided scatter material.
function floweringStem(m, p, bud, fork) {
  const fold = (point, w) => [radial(point, -tau/12, w, 0), point, radial(point, -tau/4, w, 0)];
  const joint = fold(fork, .02);
  function segment(a, b, base, tip) {
    for (let i = 0; i < 2; i++) {
      m.tri(a[i], b[i], a[i+1], base, tip, base);
      m.tri(a[i+1], b[i], b[i+1], base, tip, tip);
    }
  }
  segment(fold(root, .026), joint, 0x20392d, 0x557347);
  segment(joint, fold(p, .013), 0x557347, 0x88a059);
  segment(joint, fold(bud, .012), 0x557347, 0x88a059);
}

export function flowerGeometry() {
  const m = plant();
  const p = radial(origin, .82, .094, .402);
  const bud = radial(origin, 3, .114, .276);
  const fork = radial(origin, .7, .018, .079);
  floweringStem(m, p, bud, fork);
  openCup(m, p, .115);

  // Only the three tips of the second flower have opened above the sepals.
  const waist = radial(bud, 3, .01, .044);
  const opening = radial(bud, 3, .022, .095);
  for (let i = 0; i < 3; i++) {
    const a = 1.12 + i*tau/3;
    const l = radial(waist, a, .041, 0), b = radial(waist, a + tau/3, .041, 0);
    const tip = radial(opening, a + tau/6, .032, .008*Math.sin(a));
    m.tri(bud, l, b, 0x3b5935, 0xd68e78, 0xd68e78, .26);
    m.tri(l, tip, b, 0xef9878, 0xffefdf, 0xef9878, 1);
  }
  for (const [a, h, d] of [[.63, .135, .168], [3.8, .055, .138]]) {
    const tip = radial(fork, a, d, h);
    const l = radial(fork, a, d*.41, h*.54 + .026, .032);
    const b = radial(fork, a, d*.41, h*.54 + .026, -.032);
    m.tri(fork, l, tip, 0x213c32, 0x587b49, 0xbac482);
    m.tri(fork, tip, b, 0x213c32, 0xbac482, 0x426747);
  }
  return m.finish();
}

export function grassGeometry() {
  const m = plant();
  tuft(m, 4, .4, .245);
  return m.finish();
}

export function fieldPlant(id, variant) {
  const m = plant();
  if (id === B.TALLGRASS) {
    tuft(m, 13, variant ? .51 : .7, .42);
    if (variant) {
      for (const [a, h, d, r] of [[.3, .61, .12, .144], [3.3, .46, .23, .106]]) {
        const p = radial(origin, a + variant*.52, d, h);
        stem(m, p, .016);
        bloom(m, p, r, a, drift[variant - 1], .08, false, [5, 4, 6][variant - 1]);
      }
    }
  } else if (id === B.MUSHROOM) {
    mushroom(m, new Vector3(.067, .355, -.04), .222, 10);
    mushroom(m, new Vector3(-.207, .218, .065), .148, 8);
    mushroom(m, new Vector3(.096, .148, .22), .095, 6);
  } else {
    const red = id === B.ROSE;
    const p = new Vector3(.074, red ? .64 : .68, -.054);
    stem(m, p, .024);
    tuft(m, 7, .36, .31);
    leaf(m, root.clone().lerp(p, .43), 3.2, .155, .238, .069);
    leaf(m, root.clone().lerp(p, .65), .52, .104, .18, .065);
    if (red) rosette(m, p, .202);
    else bloom(m, p, .211, .13, blue, .24, true);
    const bud = new Vector3(-.217, .473, .063);
    stem(m, bud, .018);
    if (red) rosette(m, bud, .104);
    else {
      bloom(m, bud, .131, 2.9, blue, .22);
      const small = new Vector3(.123, .375, .225);
      stem(m, small, .015);
      bloom(m, small, .087, 1.1, drift[2], .11);
    }
  }
  return m.finish();
}
