// SOLACE: the player's racer-style ship (crashed wreck / intro flight) and the escape launcher built in act 3.
// Smooth lathe hulls with a painted livery (canvas texture), extruded swept wings and fins, PBR detail.
import * as THREE from 'three';
import { pbr, detailify } from './pbr.js';

const RED = '#c4121f';
const texCache = {};

function canvasTex(key, w, h, draw) {
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (texCache[key] = t);
}
// text along the hull: rot = +1 reads nose-to-tail on the +Z side, -1 on the -Z side
function sideText(g, x, y, rot, text, size, color, squash = 0.62) {
  g.save(); g.translate(x, y); g.rotate(rot * Math.PI / 2); g.scale(squash, 1);
  g.fillStyle = color; g.font = `italic 900 ${size}px "Barlow Condensed", "DIN Condensed", "Avenir Next Condensed", "Bahnschrift", "Arial Narrow", Impact, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 0, 0); g.restore();
}

// Lathe UV: u runs bottom(0) -> +Z(0.25) -> top(0.5) -> -Z(0.75); v runs tail(0) -> nose(1) = canvas bottom -> top.
function racerLivery(soot) {
  return canvasTex('racer' + soot, 1024, 1024, (g, W, H) => {
    const grd = g.createLinearGradient(0, 0, W, 0);
    grd.addColorStop(0, '#5a070d'); grd.addColorStop(0.3, '#c4121f'); grd.addColorStop(0.5, '#d8192a'); grd.addColorStop(0.7, '#c4121f'); grd.addColorStop(1, '#5a070d');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    g.fillStyle = '#16171b'; g.fillRect(0, 0, W * 0.1, H); g.fillRect(W * 0.9, 0, W * 0.1, H); // carbon belly
    g.fillStyle = '#f4f1ea'; // twin top stripes
    g.fillRect(W * 0.47, H * 0.04, W * 0.018, H * 0.9); g.fillRect(W * 0.512, H * 0.04, W * 0.018, H * 0.9);
    g.fillStyle = '#16171b'; g.fillRect(W * 0.495, H * 0.04, W * 0.01, H * 0.9);
    for (const [cx, rot] of [[W * 0.25, 1], [W * 0.75, -1]]) {
      // side flash: white chevron band sweeping back from the nose
      g.save(); g.fillStyle = '#f4f1ea';
      g.beginPath(); g.moveTo(cx - 70, H * 0.16); g.lineTo(cx + 40, H * 0.12); g.lineTo(cx + 40, H * 0.2); g.lineTo(cx - 70, H * 0.24); g.closePath(); g.fill();
      g.fillStyle = '#16171b'; g.fillRect(cx - 130, H * 0.62, 260, 14); g.fillRect(cx - 130, H * 0.65, 260, 5);
      g.restore();
      sideText(g, cx + 6, H * 0.44, rot, 'SOLACE', 120, '#f4f1ea');
      sideText(g, cx - 92, H * 0.44, rot, 'DEEP RANGE · MK IV', 30, '#ffd9c8', 0.8);
      // racing number roundel
      g.fillStyle = '#f4f1ea'; g.beginPath(); g.ellipse(cx, H * 0.78, 74, 44, 0, 0, Math.PI * 2); g.fill();
      sideText(g, cx, H * 0.78, rot, '07', 92, '#16171b', 0.5);
    }
    // warning marks and panel numbers near the tail
    g.fillStyle = '#ffcf3a';
    for (let i = 0; i < 6; i++) g.fillRect(W * 0.18 + i * 18, H * 0.93, 10, 26);
    if (soot) { // scorch from re-entry and the crash
      for (let i = 0; i < 26; i++) {
        const x = Math.random() * W, y = H * (0.05 + Math.random() * 0.55), r = 40 + Math.random() * 140;
        const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(18,12,10,0.7)'); s.addColorStop(1, 'rgba(18,12,10,0)');
        g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
  });
}
function rocketLivery() {
  // u wraps around the body; v runs base(0) -> top(1)
  return canvasTex('rocket', 1024, 1024, (g, W, H) => {
    g.fillStyle = '#efece6'; g.fillRect(0, 0, W, H);
    g.fillStyle = RED; g.fillRect(0, H * 0.06, W, H * 0.07); g.fillRect(0, H * 0.86, W, H * 0.05);
    g.fillRect(W * 0.2, H * 0.13, W * 0.1, H * 0.73); g.fillRect(W * 0.7, H * 0.13, W * 0.1, H * 0.73);
    g.fillStyle = '#16171b';
    for (let i = 0; i < 8; i++) if (i % 2) { g.fillRect(W * i / 8, H * 0.14, W / 8, H * 0.05); g.fillRect(W * ((i + 1) % 8) / 8, H * 0.80, W / 8, H * 0.05); }
    for (const x of [W * 0.25, W * 0.75]) {
      g.save(); g.translate(x, H * 0.5); g.rotate(-Math.PI / 2); g.fillStyle = '#f4f1ea';
      g.font = 'italic 900 150px "Barlow Condensed", "DIN Condensed", "Avenir Next Condensed", "Bahnschrift", "Arial Narrow", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.scale(1, 0.55); g.fillText('SOLACE II', 0, 0); g.restore();
    }
    g.fillStyle = '#ffcf3a'; for (let i = 0; i < 10; i++) g.fillRect(W * 0.45 + i * 14, H * 0.03, 8, 20);
  });
}

function lathe(profile, seg = 64, phiStart = -Math.PI / 2) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0005), y)), seg, phiStart);
}
function extrude(points, depth, bevel = 0.04) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -depth / 2);
  return g;
}
function mesh(parent, geo, mat, x = 0, y = 0, z = 0, name = '') {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.name = name;
  m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
// additive plume: bright at the nozzle (y=0), fading out along -y
function plumeGeometry(r, len, color) {
  const g = new THREE.CylinderGeometry(r, r * 0.25, len, 24, 8, true); g.translate(0, -len / 2, 0);
  const p = g.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color(color);
  for (let i = 0; i < p.count; i++) { const k = Math.pow(Math.max(0, 1 + p.getY(i) / len), 1.6); c[i * 3] = col.r * k; c[i * 3 + 1] = col.g * k; c[i * 3 + 2] = col.b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const plumeMat = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });

// ------------------------------------------------------------ racer
function racerHull(soot) {
  const pts = [], L = 13.2, N = 30;
  for (let i = 0; i <= N; i++) {
    const t = i / N; // 0 nose .. 1 tail
    let r;
    if (t < 0.42) r = 1.45 * Math.sqrt(Math.max(0, 1 - Math.pow(1 - t / 0.42, 2)));
    else if (t < 0.78) r = 1.45 - (t - 0.42) * 0.3;
    else r = 1.342 - (t - 0.78) / 0.22 * 0.36;
    pts.push([r, 7.2 - t * L]);
  }
  pts.push([0, -6.0]);
  pts.reverse(); // tail -> nose so the lathe faces outward
  const g = lathe(pts);
  g.rotateZ(Math.PI / 2); g.scale(1, 0.7, 1); // lie along X with the nose at -X, oval section (applyMatrix keeps normals right)
  const m = new THREE.MeshStandardMaterial({ map: racerLivery(soot), roughness: 0.22, metalness: 0.3 });
  detailify(m, 0.45);
  return { g, m };
}

export function createSolaceModel() {
  const group = new THREE.Group(); group.name = 'wreck-solace';
  const parts = { fireAnchors: [] };
  const ship = new THREE.Group(); ship.name = 'wrecked-fuselage'; ship.position.set(0, 1.25, 0); ship.rotation.set(0.12, 0, 0.26); group.add(ship);
  const red = pbr(RED, 'gloss'), white = pbr('#efece6', 'gloss'), carbon = pbr('#17181c', 'dark'), metal = pbr('#8d939c', 'metal'), dark = pbr('#2a2d33', 'metal');
  const { g, m } = racerHull(true);
  mesh(ship, g, m, 0, 0, 0, 'central-hull');
  // canopy and its frame
  const can = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2);
  mesh(ship, can, pbr('#0a1626', 'glass'), -3.3, 0.55, 0, 'canopy').scale.set(2.3, 0.75, 0.82);
  mesh(ship, new THREE.TorusGeometry(1, 0.05, 8, 48, Math.PI), carbon, -3.3, 0.56, 0, 'canopy-frame').scale.set(2.3, 0.76, 1);
  // swept wings: right one intact, left one torn off near the root
  const wing = extrude([[-1.4, 0], [2.0, 4.4], [3.5, 4.5], [4.4, 0]], 0.16);
  wing.rotateX(Math.PI / 2);
  mesh(ship, wing, red, -0.4, -0.25, 0.95, 'wing-r');
  const tip = new THREE.BoxGeometry(1.6, 0.2, 0.22); mesh(ship, tip, white, 2.4, -0.25, 5.4, 'wing-tip-r').rotation.y = -0.15;
  const torn = extrude([[-1.4, 0], [0.2, 2.0], [0.9, 1.4], [1.3, 2.1], [1.9, 1.2], [2.6, 1.5], [3.2, 0]], 0.16);
  torn.rotateX(-Math.PI / 2);
  mesh(ship, torn, red, -0.4, -0.25, -0.95, 'torn-wing');
  for (let i = 0; i < 5; i++) { // exposed spars at the tear
    const r = mesh(ship, new THREE.CylinderGeometry(0.035, 0.05, 1.1 + (i % 2) * 0.6, 8), metal, 0.1 + i * 0.55, -0.25, -2.6 - (i % 3) * 0.2, 'exposed-rib');
    r.rotation.x = Math.PI / 2 + (i - 2) * 0.12; r.rotation.z = (i - 2) * 0.1;
  }
  // canted tail fins
  for (const s of [1, -1]) {
    const fin = extrude([[2.6, 0], [5.0, 2.3], [6.0, 2.35], [6.3, 0]], 0.12);
    const f = mesh(ship, fin, s > 0 ? red : white, 0, 0.55, s * 0.55, 'tail-fin'); f.rotation.x = -s * 0.42;
  }
  // engine nacelles with blue cores (cold) and a fire in the damaged one
  const parts2 = [];
  for (const s of [1, -1]) {
    const nac = lathe([[0, -1.5], [0.5, -1.45], [0.6, -1.1], [0.62, 0.8], [0.5, 1.4], [0.0, 1.45]], 40);
    nac.rotateZ(-Math.PI / 2);
    mesh(ship, nac, s > 0 ? carbon : dark, 5.0, -0.15, s * 1.25, 'nacelle');
    mesh(ship, new THREE.TorusGeometry(0.55, 0.06, 10, 40), red, 4.0, -0.15, s * 1.25, 'nacelle-ring').rotation.y = Math.PI / 2;
    const nz = mesh(ship, new THREE.CylinderGeometry(0.42, 0.52, 0.5, 32, 1, true), dark, 6.6, -0.15, s * 1.25, 'nozzle'); nz.rotation.z = Math.PI / 2;
    const core = mesh(ship, new THREE.CircleGeometry(0.4, 32), new THREE.MeshStandardMaterial({ color: '#58c8ff', emissive: '#58c8ff', emissiveIntensity: 1.2 }), 6.55, -0.15, s * 1.25, 'engine-core');
    core.rotation.y = Math.PI / 2; parts2.push(core);
  }
  const fire = mesh(ship, new THREE.SphereGeometry(0.4, 16, 12), new THREE.MeshStandardMaterial({ color: '#ffb347', emissive: '#ffb347', emissiveIntensity: 3.2 }), 6.9, -0.15, -1.25, 'engine-fire');
  fire.castShadow = false;
  const fireMat = fire.material;
  // sensor spine, intake scoops, antenna
  mesh(ship, new THREE.CapsuleGeometry(0.16, 2.4, 6, 16), carbon, 1.4, 0.95, 0, 'spine').rotation.z = Math.PI / 2;
  for (const s of [1, -1]) mesh(ship, extrude([[0, 0], [1.6, 0.0], [1.6, 0.35], [0.3, 0.2]], 0.3, 0.06), carbon, -0.6, 0.42, s * 1.32, 'intake');
  mesh(ship, new THREE.CylinderGeometry(0.02, 0.03, 1.2, 6), metal, 2.4, 1.5, 0.2, 'antenna').rotation.z = -0.5;
  parts.fireAnchors = [[-3.5, 2.2, 0.4], [0.2, 2.6, -0.5], [3.7, 2.8, 0.5], [6.8, 2.4, 0]].map((p, i) => { const n = new THREE.Group(); n.name = `fire-anchor-${i}`; n.position.set(...p); group.add(n); return n; });
  return {
    group, parts,
    update(dt = 1 / 60, ctx = {}) {
      fireMat.emissiveIntensity = ctx.damaged === false ? 2.2 : 3.2 + Math.random() * 0.8;
      fire.scale.setScalar(0.8 + Math.sin((ctx.t ?? 0) * 7) * 0.18);
      for (const c of parts2) c.material.emissiveIntensity = 0.8 + 0.4 * Math.sin((ctx.t ?? 0) * 2.3);
    },
  };
}

// ------------------------------------------------------------ launcher
export function createSolaceRocket() {
  const group = new THREE.Group(); group.name = 'escape-rocket';
  const parts = {}, sections = {}, accents = [];
  const holoMat = new THREE.MeshStandardMaterial({ color: '#5ff3ff', emissive: '#5ff3ff', emissiveIntensity: 2.2, transparent: true, opacity: 0.18, depthWrite: false });
  const bodyMat = new THREE.MeshStandardMaterial({ map: rocketLivery(), roughness: 0.25, metalness: 0.2 }); detailify(bodyMat, 0.5);
  const red = pbr(RED, 'gloss'), white = pbr('#efece6', 'gloss'), dark = pbr('#22252b', 'metal', { side: THREE.DoubleSide }), carbon = pbr('#17181c', 'dark');
  const glowMat = () => new THREE.MeshStandardMaterial({ color: '#7fd0ff', emissive: '#7fd0ff', emissiveIntensity: 0.2 });
  const section = (key, build) => {
    const solid = new THREE.Group(), holo = new THREE.Group(); solid.name = `rocket-${key}`; holo.name = `rocket-${key}-hologram`;
    build(solid, (m) => m); build(holo, () => holoMat, true);
    group.add(solid, holo); sections[key] = { solid, holo };
  };
  section('hull', (root, M, isHolo) => {
    const body = lathe([[1.32, 1.8], [1.33, 4], [1.3, 8], [1.26, 11.45]], 64, Math.PI);
    mesh(root, body, M(bodyMat), 0, 0, 0, 'hull-body');
    if (isHolo) return;
    for (const y of [1.85, 6.6, 11.4]) mesh(root, new THREE.TorusGeometry(1.31, 0.06, 10, 64), dark, 0, y, 0, 'hull-collar').rotation.x = Math.PI / 2;
    for (let i = 0; i < 4; i++) {
      const fin = extrude([[0, 0], [1.5, -0.6], [1.7, -2.2], [0, -1.1]], 0.12);
      const f = mesh(root, fin, i % 2 ? white : red, 0, 3.6, 0, 'fin');
      f.rotation.y = i * Math.PI / 2 + Math.PI / 4; f.position.set(Math.cos(-f.rotation.y) * 1.25, 3.6, Math.sin(-f.rotation.y) * 1.25);
    }
  });
  section('shield', (root, M, isHolo) => {
    const prof = []; for (let i = 0; i <= 20; i++) { const t = i / 20; prof.push([1.26 * Math.sqrt(Math.max(0, 1 - t * t)) * (1 - 0.15 * t), 11.4 + t * 4.6]); }
    mesh(root, lathe(prof, 64), M(red), 0, 0, 0, 'nose');
    if (!isHolo) mesh(root, new THREE.SphereGeometry(0.16, 16, 10), carbon, 0, 15.95, 0, 'nose-tip');
    mesh(root, new THREE.CylinderGeometry(1.45, 1.45, 0.36, 64), M(carbon), 0, 1.6, 0, 'heat-shield');
  });
  section('engines', (root, M, isHolo) => {
    for (const [x, z] of [[0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]]) {
      mesh(root, lathe([[0.55, 0], [0.45, 0.45], [0.33, 1.0], [0.27, 1.5]], 40), M(dark), x, 0, z, 'engine-bell');
      if (isHolo) continue;
      const gl = mesh(root, new THREE.CircleGeometry(0.44, 32), glowMat(), x, 0.06, z, 'engine-glow'); gl.rotation.x = Math.PI / 2; accents.push(gl);
    }
  });
  section('tanks', (root, M, isHolo) => {
    for (const x of [-1.85, 1.85]) {
      const prof = [[0.4, 0.6], [0.52, 1.0], [0.52, 7.4]]; for (let i = 1; i <= 8; i++) { const t = i / 8; prof.push([0.52 * Math.sqrt(1 - t * t), 7.4 + t * 1.6]); }
      mesh(root, lathe(prof, 40), M(white), x, 0, 0, 'fuel-tank');
      if (isHolo) continue;
      for (const y of [1.6, 6.8]) mesh(root, new THREE.TorusGeometry(0.53, 0.05, 8, 40), red, x, y, 0, 'tank-band').rotation.x = Math.PI / 2;
      mesh(root, new THREE.CylinderGeometry(0.1, 0.1, 1.2, 10), dark, x * 0.84, 6.9, 0, 'strut').rotation.z = Math.PI / 2;
    }
  });
  section('nav', (root, M, isHolo) => {
    const visor = new THREE.CylinderGeometry(1.29, 1.29, 0.62, 48, 1, true, -0.8, 1.6);
    const v = mesh(root, visor, isHolo ? holoMat : new THREE.MeshStandardMaterial({ color: '#0a1626', emissive: '#5ff3ff', emissiveIntensity: 1.6, roughness: 0.05, metalness: 0.8, side: THREE.DoubleSide }), 0, 9.7, 0, 'navigation-window');
    if (!isHolo) accents.push(v);
    mesh(root, new THREE.TorusGeometry(1.32, 0.05, 8, 64), isHolo ? holoMat : new THREE.MeshStandardMaterial({ color: '#5ff3ff', emissive: '#5ff3ff', emissiveIntensity: 2.5 }), 0, 9.3, 0, 'navigation-ring').rotation.x = Math.PI / 2;
  });
  // blue plumes, one per bell plus a soft outer sheath
  parts.exhaust = new THREE.Group(); parts.exhaust.name = 'exhaust'; parts.exhaust.position.y = 0.05; group.add(parts.exhaust);
  const plumes = [];
  for (const [x, z] of [[0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]]) {
    plumes.push(mesh(parts.exhaust, plumeGeometry(0.5, 6.5, '#6fb8ff'), plumeMat(), x, 0, z, 'plume'));
    plumes.push(mesh(parts.exhaust, plumeGeometry(0.28, 3.2, '#e8f6ff'), plumeMat(), x, 0, z, 'plume-core'));
  }
  plumes.push(mesh(parts.exhaust, plumeGeometry(1.6, 12, '#2b5cff'), plumeMat(), 0, 0, 0, 'plume-sheath'));
  for (const p of plumes) { p.castShadow = false; p.receiveShadow = false; }
  parts.exhaust.visible = false;
  const setParts = (built = {}) => {
    for (const [key, s] of Object.entries(sections)) { const on = built[key] ?? false; s.solid.visible = on; s.holo.visible = !on; }
  };
  setParts({});
  return {
    group, parts, setParts,
    update(dt = 1 / 60, ctx = {}) {
      const fire = THREE.MathUtils.clamp(ctx.fire ?? 0, 0, 1), t = ctx.t ?? 0;
      for (const m of accents) if (m.name === 'engine-glow') m.material.emissiveIntensity = 0.15 + fire * 4.5;
      parts.exhaust.visible = fire > 0.01;
      parts.exhaust.scale.set(Math.max(0.1, fire), Math.max(0.1, fire) * (0.92 + 0.08 * Math.sin(t * 43) + 0.05 * Math.sin(t * 71)), Math.max(0.1, fire));
    },
  };
}
