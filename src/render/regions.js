// Continuous fields for a wrapping planet. The same values drive ground
// weathering and atmospheric colour. They do not move voxels or resources.
import * as THREE from 'three';
import { W, DETAIL_SPAN, clamp, wdist, wdelta } from '../core/constants.js';
import { planet } from '../core/world-size.js';
import { districtWeight } from '../world/relief.js';
import { FRONTIER } from '../world/frontier.js';
import { SITES, canyonCenter } from '../world/worldgen.js';

export const waterline = { value: -10 };
function falloff(distance, inner, outer) {
  const v = clamp((outer - distance) / (outer - inner), 0, 1);
  return v * v * (3 - 2 * v);
}

const mineral = {
  polar:[0,.96,0,.2], sea:[.1,1,0,0], volcano:[0,0,.89,.12],
  basalt:[0,0,.5,.44], lava:[0,0,.66,.06],
  red:[.55,0,0,0], storm:[1,.1,.03,0],
};
export function geologyAt(x, z) {
  const range = site => wdist(x, z, site.x, site.z);
  const extent = Math.max(Math.abs(wdelta(x,96)),Math.abs(wdelta(z,96)));
  if (FRONTIER.length && extent > 112) {
    const weights = [0,0,0,0];
    for (const site of FRONTIER) {
      const strength = planet.wild ? districtWeight(x,z,site) : falloff(range(site),site.r*.44,site.r*1.24);
      if (!strength) continue;
      for (let i=0;i<4;i++) weights[i] = Math.min(1,weights[i]+strength*mineral[site.id][i]);
    }
    const edge = falloff(extent,112,124);
    if (!edge) return weights;
    const center = surveyAt(x,z,range);
    return weights.map((v,i) => v + (center[i]-v)*edge);
  }
  return surveyAt(x,z,range);
}
function surveyAt(x,z,range) {
  const channel = canyonCenter(z);
  const trough = falloff(Math.abs(wdelta(x, channel)), 6, 17);
  const basin = falloff(range(SITES.crater), SITES.crater.r * .68, SITES.crater.r + 5);
  const aeolian = falloff(range(SITES.dunes), 10, 26);
  const impact = Math.max(...SITES.oldMeteors.map(site => falloff(range(site), 2.8, 8.7)));
  const hive = falloff(range(SITES.hive), 16, 32);
  return [aeolian, Math.max(basin, trough), impact, hive];
}

// Build once. The GPU interpolates neighbouring metres, including the seam.
const step = Math.max(1,W / 384);
function geologyMap() {
  const data = new Uint8Array((W / step) ** 2 * 4);
  for (let z = 0; z < W; z+=step) for (let x = 0; x < W; x+=step) {
    const weights = geologyAt(x, z);
    for (let c = 0; c < 4; c++) data[(z / step * W / step + x / step) * 4 + c] = Math.round(weights[c] * 255);
  }
  const tex = new THREE.DataTexture(data, W / step, W / step);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}
export const geology = { value: geologyMap() };

export const regionGLSL = /* glsl */`
uniform sampler2D uGeology;
uniform float uWaterline;
const vec2 WIND_DIR = vec2(.976,.218);
void weathering(inout TOut o, vec3 p, vec3 N, float stone, float soil, float wind, float m) {
  vec4 field = texture2D(uGeology, (p.xz + ${step}.0*.5) / ${W}.);
  // Slip faces show finer ochre dust. The same mineral palette runs into
  // smaller sand patches away from the survey beacon.
  float up = smoothstep(.48, .95, N.y);
  float sand = max(field.r, smoothstep(.61, .83, soil) * .45);
  float lee = clamp(.25 + .74 * wind + .68 * dot(N.xz, WIND_DIR), 0., 1.);
  vec3 tint = mix(vec3(1.), mix(vec3(1.07,1.17,1.1),vec3(1.21,1.63,1.46),lee),sand*up);
  // Low sediment ledges trace former lake levels on canyon walls. Sharper
  // bands near the water become sporadic mineral deposits at the rim.
  float strand = field.g * (1. - smoothstep(21., 35., p.y));
  float band = p.y + (m-.5)*2.8 + .28*wind + .21*o.h;
  float seam = abs(fract(.56 * band)-.5);
  float salt = (1. - smoothstep(.025,.14,seam)) * smoothstep(.31,.75,wind);
  tint *= mix(vec3(1.),vec3(.67,.85,1.05),strand);
  // Winds scour exposed high ground. Bands of sediment at constant
  // elevation still line up when they cross chunk or world boundaries.
  float high = smoothstep(34.,49.,p.y+4.*(m-.5));
  float ledge = smoothstep(.25,.8,wind)*smoothstep(.12,.32,abs(fract(.29*band)-.5));
  tint *= mix(vec3(1.),vec3(.82,.83,.91) + vec3(.32,.34,.28)*ledge,high);
  vec3 rock = o.alb*tint;
  rock += vec3(.158,.105,.064)*salt*strand*(1.-.82*up);
  // Winding former channels leave fine salt and dark gravel in the
  // trough. Use periodic harmonics to close the north/south river seam.
  float alluvium = strand * up * soil;
  if (alluvium > .01) {
    vec2 a = p.xz * (6.2831853 / ${DETAIL_SPAN}.0);
    float grit = tNoise(p,.375);
    float stream = dot(a,vec2(28.,5.)) + .87*sin(23.*a.y) + 3.8*wind + 2.4*m
                 + 1.46*grit + .91*o.h + 2.72*sin(6.*a.x+4.*a.y);
    float bar = sin(stream) + .32*sin(2.7*p.y+2.*stream+o.h);
    float silt = smoothstep(.08,.95,bar+.43*(wind-.5));
    float saltline = 1.-smoothstep(.01,.18,abs(bar-.5+.24*o.h));
    rock *= 1.-alluvium*(.31*silt+.13*(1.-o.h));
    float flakes = smoothstep(.48,.76,.54*grit+.46*wind+.12*(o.h-.5));
    rock += alluvium*saltline*flakes*vec3(.087,.074,.066);
  }
  // Glassy, scorched ejecta breaks up over distance, including old impacts
  // that overlap the river bed. Keep the mineable core's own material.
  float heat = smoothstep(.08,.83,field.b * (.65+.85*wind));
  rock *= mix(vec3(1.),vec3(.42,.4,.49),heat);
  rock *= mix(vec3(1.),vec3(.58,.59,.89),field.a);
  float wet = smoothstep(-.84,.05,uWaterline-p.y+.17*(o.h-.5));
  rock *= mix(vec3(1.),vec3(.5,.59,.64),wet);
  o.rough = mix(o.rough,.45,stone*max(heat*.72,wet));
  o.alb = mix(o.alb,rock,stone);
}
`;
