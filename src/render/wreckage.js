import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from '../core/state.js';
import { rockGeometry } from './sky.js';
import { rockGrain } from './scatter.js';
import { curveMaterial } from './curve.js';

// Reuse the terrain scan at two scales. Long abrasions expose metal in the
// sliding direction, while dirt collects unevenly along the buried edges.
export function wornMetal(shader) {
  shader.uniforms.uWearScan = { value: G.terrainTex.alb };
  shader.vertexShader = 'varying vec3 vWear;\n' + shader.vertexShader
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vWear = vec3(position.xz + instanceMatrix[3].xz * .25, position.y);`);
  shader.fragmentShader = 'uniform highp sampler2DArray uWearScan; varying vec3 vWear;\n' +
    shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 panel = vWear.xy + vWear.z * vec2(.15, .51);
      float grit = texture(uWearScan, vec3(panel * .91, 15.)).r;
      float scrape = texture(uWearScan, vec3(panel * vec2(.07, 1.22), 15.)).r;
      float bare = smoothstep(.22, .36, scrape) * smoothstep(.085, .23, grit);
      float dirt = 1. - smoothstep(.005, .135, vWear.z + .36 * (.15 - grit));
      // The panel's long axis follows the slide. Resolve bright scratches
      // only nearby and stain the lower paint where it meets the regolith.
      float groove = texture(uWearScan,vec3(panel*vec2(.36,8.2),15.)).r;
      float streak = smoothstep(.21,.385,groove) * smoothstep(.12,.29,scrape);
      bare = max(bare, streak * (1. - smoothstep(.004,.025,fwidth(panel.y))));
      diffuseColor.rgb *= mix(vec3(1.), vec3(.84,.50,.37), dirt*.73);
      diffuseColor.rgb *= clamp(.56 + 1.85 * grit, .48, 1.08);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .48, .40), bare);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.20, .067, .034), dirt * .67);`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor - bare * .23, .92, dirt);`)
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      metalnessFactor = (metalnessFactor + bare * .29) * (1. - dirt);`);
}

// Torn sheet metal with an exposed core and a fold along the long edge.
export function shardGeometry() {
  const vertices = [], colors = [];
  const edge = [[-.56, -.21], [.29, -.31], [.27, -.19], [.39, -.23], [.53, -.17], [.41, .05],
    [.27, .06], [.43, .13], [.46, .24], [-.19, .32], [-.24, .24], [-.51, .23]];
  const top = edge.map(([x, z]) => [x, .024 + Math.max(0, z - .08) * .47, z]);
  const base = top.map(([x, y, z]) => [x, y - .056, z]);
  function triangle(a, b, c, tint) {
    vertices.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) colors.push(tint, tint, tint);
  }
  for (let i = 0; i < edge.length; i++) {
    const j = (i + 1) % edge.length;
    triangle([0, .038, 0], top[j], top[i], 1);
    triangle([0, -.024, 0], base[i], base[j], .38);
    triangle(top[i], top[j], base[i], .58);
    triangle(top[j], base[j], base[i], .58);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

// One draw for the two sheared service panels, including their ribs,
// torn insulation, warning stripe, bolts, and an exposed cable loop.
export function serviceGeometry() {
  const pieces = [];
  function add(g, tint, x, y, z) {
    const part = g.index ? g.toNonIndexed() : g;
    part.deleteAttribute('uv');
    part.translate(x, y, z);
    const rgb = new T.Color(tint);
    const colors = new Float32Array(part.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    part.setAttribute('color', new T.BufferAttribute(colors, 3));
    pieces.push(part);
  }
  const bar = (x,y,z,w,h,d,tint) => add(new T.BoxGeometry(w,h,d), tint, x,y,z);
  const steel = 0x888381, iron = 0x34292a, ivory = 0xcbb795;
  bar(0, 0, 0, 1.25, .14, .54, iron);
  bar(-.12, .08, -.01, .99, .056, .58, 0x912c1f);
  bar(-.39, .11, -.01, .088, .008, .58, ivory);
  bar(-.30, .11, -.01, .024, .008, .58, ivory);
  bar(.02, .112, 0, .49, .014, .36, iron);
  for (let i = 0; i < 7; i++) {
    const x = -.18 + i * .066;
    if (i === 4) {
      // The broken cooling fin turns up at the tear, exposing its dark channel.
      bar(x, .13, -.112, .031, .035, .096, steel);
      add(new T.BoxGeometry(.031, .035, .112).rotateX(.39), steel, x, .15, .103);
    } else {
      bar(x, .13, 0, .031, .035, .32, steel);
    }
  }
  for (const side of [-1, 1]) {
    bar(-.11, .057, side * .293, 1.09, .064, .038, steel);
    add(new T.BoxGeometry(.24, .064, .038).rotateY(-side * .29).rotateZ(.17),
      steel, .548, .077, side * .327);
    for (const x of [-.54, .32]) {
      add(new T.CylinderGeometry(.022,.022,.018,6), steel, x,.116,side * .227);
    }
  }
  for (let i = 0; i < 4; i++) {
    const x = .42 + .062 * i;
    bar(x, .075, 0, .027, .081, .5, i % 2 ? 0x57463a : 0xb57947);
  }
  // The severed cable reveals twisted conductors beneath its dark sheath.
  const cable = new T.CatmullRomCurve3([[.46,.125,.075],[.60,.18,.14],
    [.71,.21,.19],[.75,.175,.28]].map(v => new T.Vector3(...v)));
  add(new T.TubeGeometry(cable,9,.023,6),0x292327,0,0,0);
  for (let i=0;i<3;i++) {
    const strand = new T.CatmullRomCurve3([[.75,.175,.28],[.79+i*.014,.166+i*.014,.33],
      [.84+i*.029,.15+i*.021,.365-i*.012]].map(v => new T.Vector3(...v)));
    add(new T.TubeGeometry(strand,5,.006,4),i===0?0xad4422:0xcf8848,0,0,0);
  }
  const wire = new T.CatmullRomCurve3([[.46,.11,-.15],[.65,.17,-.16],
    [.76,.23,-.06],[.91,.14,.10],[.73,.14,.22],[.54,.11,.13]]
    .map(v => new T.Vector3(...v)));
  add(new T.TubeGeometry(wire, 20,.016,6), 0xc27638, 0,0,0);
  return mergeGeometries(pieces);
}

export function ejectaMesh() {
  const geo = rockGeometry(269, 1);
  const pos = geo.attributes.position;
  const colors = [];
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const shade = Math.max(.12, .29 + .72 * y + .11 * Math.sin(11 * pos.getX(i) + 7 * pos.getZ(i)));
    colors.push(shade, shade, shade);
    pos.setY(i, Math.min(y, .50 - .21 * pos.getX(i), .73 + .55 * pos.getX(i)));
  }
  geo.computeVertexNormals();
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const mat = curveMaterial(new T.MeshStandardMaterial({ vertexColors: true, roughness: .98 }), rockGrain, 'ejecta');
  return new T.InstancedMesh(geo, mat, 128);
}
