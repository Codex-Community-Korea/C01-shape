import * as T from 'three';
import { W } from '../core/constants.js';
import { curveMaterial } from './curve.js';

// One tile for the whole settlement. Damage never consumes a simulation
// random number, and the same burn survives a reload or a world wrap.
let grain;
function soot() {
  const bytes = new Uint8Array(64 * 64 * 4);
  let seed = 71223;
  for (let i = 0; i < bytes.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes[i] = seed >>> 24;
  }
  const map = new T.DataTexture(bytes, 64, 64);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

// Sample the flat surface before the planet bend. This keeps one continuous
// fracture across separate panel trays, glass, braces and distant LODs.
function scorch(shader) {
  shader.uniforms.uSoot = { value: grain ??= soot() };
  shader.vertexShader = 'varying vec4 vBurn;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vec4 point = vec4(transformed, 1.);
    #ifdef USE_INSTANCING
      point = instanceMatrix * point;
    #endif
    vBurn = vec4((modelMatrix * point).xyz * ${Math.round(W / 96) / W}, position.y);`);
  shader.fragmentShader = 'varying vec4 vBurn; uniform sampler2D uSoot;\n' +
    shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`
    #include <color_fragment>
    vec2 plane = vec2(vBurn.x + vBurn.z, vBurn.y - vBurn.z);
    vec4 coarse = texture2D(uSoot, plane + .207);
    vec4 chips = texture2D(uSoot, 4. * vec2(vBurn.x - vBurn.z, vBurn.y + vBurn.z));
    vec4 dust = texture2D(uSoot, 17. * plane);
    float fault = coarse.r - .5 + .16 * (chips.r - .5) + .032 * (dust.r - .5);
    float seam = abs(fault);
    float soot = smoothstep(.26, .72, .62 * coarse.g + .24 * chips.g + .14 * dust.g);
    float width = clamp(fwidth(fault), .0008, .049);
    float split = 1. - smoothstep(0., .002 + .97 * width, seam);
    float rim = 1. - smoothstep(.005, .029 + width, seam);
    vec3 paint = diffuseColor.rgb * vec3(.49,.44,.39);
    vec3 ash = vec3(.026,.023,.022) * (.34 + dust.b);
    diffuseColor.rgb = mix(paint, ash, max(soot, rim));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.21,.073,.027), rim * (1. - split) * chips.b);
    float heat = split * smoothstep(.29,.74, .64 * chips.a + .36 * dust.a);
    #ifdef BROKEN_GLASS
      // Measure the fine glass splinters in pixels so shallow gradients
      // cannot turn a hairline into a broad stripe.
      float hair = coarse.b - .5 + .11 * (chips.g - .5);
      float branch = (abs(hair) + max(0., .39 - coarse.r)) / clamp(fwidth(hair), .0008, .049);
      float glint = 1. - smoothstep(0., 1.14, min(seam / width, branch));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.67,.62,.55), glint * (.51 + .43 * dust.b));
      diffuseColor.a = max(diffuseColor.a, .15 + .37 * soot + .46 * glint);
      heat = .14 * heat + .052 * glint;
    #endif
    #ifdef BURNT_BEARING
      // The burnt azimuth collar remains visible below an edge-on array.
      float collar = abs(vBurn.w - 1.35 + .029 * (dust.b - .5));
      heat = max(heat, (.47 + .47 * chips.b) * (1. - smoothstep(.011, .043, collar)));
    #endif
    totalEmissiveRadiance += vec3(.54,.063,.008) * heat;
    `);
}

// The cache only contains static finishes. Lamps may have private materials
// on the live model. Repeated dead fixtures can share one piece of dark glass.
const finishes = new Map();
const projections = new Set(['hologram-planet', 'hologram-orbit', 'flare', 'shield-orbit',
  'seismic-pulse', 'field-bead', 'outer-field', 'ring-coupler', 'coil-field', 'plasma-ring']);
function finish(mesh) {
  const { name, material: m } = mesh;
  const field = projections.has(name);
  const plant = name === 'crop' || name === 'sprout-crown';
  const lens = !plant && !m.transparent && m.emissive.getHex() !== 0;
  // ContactGrid ignores translucent pulses below half opacity. Preserve
  // that distinction even for fields suppressed by the colour pass.
  const faint = m.transparent && m.opacity < .5;
  const bearing = name === 'solar-pedestal';
  const glass = m.transparent || name === 'solar-cells';
  const key = field ? 'field' + faint : plant ? 'plant' : lens ? 'lens' :
    [m.color.getHex(), m.map?.id, m.vertexColors, m.transparent, m.side, m.opacity, glass, bearing].join('/');
  if (!finishes.has(key)) {
    const burnt = new T.MeshStandardMaterial(field ? { visible: false, transparent: faint, opacity: faint ? 0 : 1 } :
      plant ? { color: 0x9e6029, vertexColors: true, side: T.DoubleSide, roughness: .93 } :
      lens ? { color: 0x221c1d, roughness: .77 } :
      { color: m.color, map: m.map, vertexColors: m.vertexColors, side: m.side,
        transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite,
        metalness: .09, roughness: m.transparent ? .5 : .84 });
    burnt.emissiveIntensity = 0;
    const scar = !field && !lens && !plant;
    if (glass && scar) burnt.defines.BROKEN_GLASS = 1;
    if (bearing) burnt.defines.BURNT_BEARING = 1;
    finishes.set(key, curveMaterial(burnt, scar ? scorch : null, scar ? 'scorched' : ''));
  }
  return finishes.get(key);
}

// Called only at the damage edge. Exclude later additions such as the
// launch ship and foundation. Contact, shadows and geometry stay in place.
export function showDamage(group, count) {
  const original = new Map();
  function char(mesh) {
    // The story can trip the shield without breaking its mast.
    if (!mesh.isMesh || mesh.name === 'shield-pylon') return;
    original.set(mesh, mesh.material);
    mesh.material = finish(mesh);
  }
  for (let i = 0; i < count; i++) group.children[i].traverse(char);
  return () => {
    for (const [mesh, material] of original) mesh.material = material;
  };
}
