import { outpostLight } from './outpost-light.js';
import { planet } from '../core/world-size.js';
import { G } from '../core/state.js';
import { runSteps } from '../world/terrain-work.js';
import { roadDistance } from '../world/trails.js';
// Photographic terrain: triplanar PBR layers (CC0 scans from Poly Haven) in two texture arrays,
// blended per triangle with barycentric + height weights, plus procedural ore veins and glow.
import * as THREE from 'three';
import { geology, waterline, regionGLSL } from './regions.js';
import { strataGLSL } from './strata.js';
import { impactShadow } from './contact-shadow.js';
import { ENGINE } from './impact.js';
import { W, DETAIL_SPAN, wdelta, clamp } from '../core/constants.js';
import { curveMaterial } from './curve.js';

export const NLAYERS = 16;
const sourceSide = 1024;

// tint rgb + brightness; params: tile size (world units, must divide 192), roughness, metalness, effect id
// effects: 0 none, 1 ice, 2 iron, 3 titanium, 4 silica, 5 crystal, 6 meteorite, 7 hive, 8 grass, 9 sand, 10 concrete
const LAYERS = [
  { tint: [1.12, 0.80, 0.66], tile: 4, rough: 0.94, metal: 0, fx: 0 },   // 0 regolith
  { tint: [1.10, 0.66, 0.46], tile: 3, rough: 0.97, metal: 0, fx: 9 },   // 1 sand dunes
  { tint: [0.78, 0.62, 0.58], tile: 4, rough: 0.95, metal: 0, fx: 0 },   // 2 dark sand
  { tint: [0.92, 0.66, 0.56], tile: 6, rough: 0.9, metal: 0, fx: 0 },    // 3 basalt strata
  { tint: [0.56, 0.72, 0.86], tile: 6, rough: 0.3, metal: 0, fx: 1 },    // 4 ice
  { tint: [1.02, 0.74, 0.60], tile: 3, rough: 0.8, metal: 0, fx: 2 },    // 5 iron ore
  { tint: [0.82, 0.84, 0.88], tile: 4, rough: 0.7, metal: 0, fx: 3 },    // 6 titanium ore
  { tint: [0.6, 0.5, 0.46], tile: 4, rough: 0.72, metal: 0, fx: 4 },     // 7 silica
  { tint: [0.52, 0.44, 0.62], tile: 4, rough: 0.5, metal: 0, fx: 5 },    // 8 aurorite crystal
  { tint: [0.60, 0.54, 0.52], tile: 3, rough: 0.45, metal: 0.55, fx: 6 },// 9 meteorite
  { tint: [0.82, 1.0, 0.78], tile: 3, rough: 0.92, metal: 0, fx: 8 },    // 10 moss / grass
  { tint: [0.52, 0.38, 0.66], tile: 4, rough: 0.6, metal: 0, fx: 7 },    // 11 hive crust
  { tint: [0.80, 0.80, 0.84], tile: 4, rough: 0.8, metal: 0, fx: 10 },   // 12 foundation concrete
  { tint: [1.0, 0.86, 0.8], tile: 2, rough: 0.88, metal: 0, fx: 0 },     // 13 regolith brick (placed blocks)
  { tint: [0.95, 0.95, 0.98], tile: 2, rough: 0.42, metal: 0.5, fx: 12 },// 14 painted hull plate (panels, debris)
  { tint: [0.95, 0.74, 0.62], tile: 3, rough: 0.92, metal: 0, fx: 0 },   // 15 boulder rock
];

function loadImage(url) {
  const image = new Image();
  if (image.decode) {
    image.src = url;
    return image.decode().then(() => image);
  }
  return new Promise((resolve, reject) => {
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('지형 재질 이미지를 읽을 수 없습니다.'));
    image.src = url;
  });
}
// A decoded sheet alone is 64 MiB. Own one bitmap at a time so it can be
// closed before the next decode, including in the self-contained file.
async function loadSheet(url, side) {
  if (globalThis.createImageBitmap) {
    try {
      const blob = url.startsWith('data:') && Uint8Array.fromBase64
        ? new Blob([Uint8Array.fromBase64(url.slice(url.indexOf(',') + 1))], {type:'image/jpeg'})
        : await (await fetch(url)).blob();
      return await createImageBitmap(blob, {
        resizeWidth:side, resizeHeight:side * NLAYERS, resizeQuality:'medium',
      });
    } catch { /* Some browsers support Image but reject very tall bitmaps. */ }
  }
  return loadImage(url);
}
function arrayTexture(data, format, colorSpace, side) {
  const t = new THREE.DataArrayTexture(data, side, side, NLAYERS);
  t.format = format; t.type = THREE.UnsignedByteType;
  t.colorSpace = colorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = side < sourceSide ? 2 : 8;
  t.needsUpdate = true;
  return t;
}

export async function loadTerrainTextures(progress) {
  // Pin the atlas size at boot. Dynamic resolution changes must never
  // decode both source sheets or replace live texture arrays mid-frame.
  const S = G.renderTier === 'low' ? sourceSide / 2 : sourceSide;
  // Read a single layer at a time, avoiding a 64 MiB canvas per sheet.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const readLayer = (image, layer) => {
    const width = image.width || sourceSide;
    ctx.drawImage(image, 0, layer * width, width, width, 0, 0, S, S);
    return ctx.getImageData(0, 0, S, S).data;
  };
  // sRGB conversion only touches RGB. Its linear alpha can store the original
  // height byte, leaving just the two normal components in the other array.
  const rgba = new Uint8Array(S * S * NLAYERS * 4);
  const rg = new Uint8Array(S * S * NLAYERS * 2);
  function* layers(image, relief) {
    for (let layer = 0; layer < NLAYERS; layer++) {
      const start = layer * S * S;
      const src = readLayer(image, layer);
      if (!relief) rgba.set(src, start * 4);
      else for (let i = 0, j = start * 2, h = start * 4 + 3; i < src.length; i += 4, h += 4) {
        rg[j++] = src[i];
        rg[j++] = src[i + 1];
        rgba[h] = src[i + 2];
      }
      yield (layer + 1) / NLAYERS;
    }
  }
  async function pack(url, relief) {
    const image = await loadSheet(url, S);
    try { await runSteps(layers(image, relief), p => progress?.((Number(relief) + p) / 2)); }
    finally { image.close?.(); }
  }
  try {
    await pack('./tex/terrain_albedo.jpg', false);
    await pack('./tex/terrain_nrh.jpg', true);
  }
  finally { canvas.width = 0; }
  return {
    alb: arrayTexture(rgba, THREE.RGBAFormat, THREE.SRGBColorSpace, S),
    nrh: arrayTexture(rg, THREE.RGFormat, THREE.NoColorSpace, S),
  };
}

// One rolling patch for all recorded tracks. Its 192 m period divides every
// expedition world size, so sampling is continuous through both world seams.
// RGBA stores distance + vehicle bit, height and a continuous tread phase.
const resolution=4, patch=DETAIL_SPAN*resolution, edge=86*resolution;
let stamps, stampSurvey, centreX, centreZ, lastPath, lastPoint, travel;

// A camera shift changes only the edges of the periodic texture. Retain
// the same world texels in the overlap. Rerasterize the two outer metres
// on both sides because the coarse segment cull can clip a wheel there.
let ink=0;
function retainPatch(x,z) {
  const dx=wdelta(x,centreX)*resolution, dz=wdelta(z,centreZ)*resolution;
  const safe=edge-2*resolution;
  const l=Math.max(-safe,dx-safe), r=Math.min(safe,dx+safe);
  const b=Math.max(-safe,dz-safe), t=Math.min(safe,dz+safe);
  if(l>r||b>t)return null;
  const words=new Uint32Array(stamps.buffer);
  const col0=((centreX*resolution-edge)%patch+patch)%patch;
  function erase(row,start,end) {
    let col=(col0+start+edge)%patch;
    for(let i=start;i<=end;i++){
      if(words[row+col]!==0xffffffff){words[row+col]=0xffffffff;ink--;}
      if(++col===patch)col=0;
    }
  }
  for(let j=-edge;j<=edge;j++) {
    const row=((centreZ*resolution+j)%patch+patch)%patch*patch;
    if(j<b||j>t)erase(row,-edge,edge);
    else {erase(row,-edge,l-1);erase(row,r+1,edge);}
  }
  return {l:l-dx,r:r-dx,b:b-dz,t:t-dz};
}

function stampTrack(a,b,keep) {
  const x=wdelta(a.x,centreX), z=wdelta(a.z,centreZ);
  const u=wdelta(b.x,a.x), v=wdelta(b.z,a.z);
  const len=Math.hypot(u,v);
  if(len<.01 || len>24)return;
  const start=travel;
  travel+=len;
  if(Math.abs(x)>87+len || Math.abs(z)>87+len)return;
  const rover=b.rover, extent=rover?2.45:.75;
  const lx=Math.max(-edge,Math.floor((Math.min(x,x+u)-extent)*resolution));
  const lz=Math.max(-edge,Math.floor((Math.min(z,z+v)-extent)*resolution));
  const hx=Math.min(edge,Math.ceil((Math.max(x,x+u)+extent)*resolution));
  const hz=Math.min(edge,Math.ceil((Math.max(z,z+v)+extent)*resolution));
  if(keep&&lx>=keep.l&&hx<=keep.r&&lz>=keep.b&&hz<=keep.t)return;
  let changed=false;
  for(let j=lz;j<=hz;j++)for(let i=lx;i<=hx;i++) {
    if(keep&&i>=keep.l&&i<=keep.r&&j>=keep.b&&j<=keep.t)continue;
    const dx=(i+.5)/resolution-x,dz=(j+.5)/resolution-z;
    const t=clamp((dx*u+dz*v)/(len*len),0,1);
    const d=Math.hypot(dx-u*t,dz-v*t);
    if(d>=extent) continue;
    const k=4*(((j+centreZ*resolution)%patch+patch)%patch*patch+
               ((i+centreX*resolution)%patch+patch)%patch);
    // At intersections a wheel path takes precedence over a footpath.
    const old=stamps[k], dist=Math.round((rover?126:63)*d/extent);
    if(rover ? dist>=old : old<128 || dist>=Math.abs(old-191))continue;
    if(old===255)ink++;
    changed=true;
    // Signed footpath distance lets the shader alternate left/right steps.
    stamps[k]=rover?dist:191+(u*dz-v*dx>0?dist:-dist);
    // Encode mode in both channels. Filtering at the boundary between
    // two kinds of path then rejects interpolated, false centre lines.
    stamps[k+1]=Math.round((a.y+(b.y-a.y)*t)*2)+(rover?0:128);
    const phase=(start+len*t)*Math.PI*2/(rover?1.12:1.36);
    stamps[k+2]=Math.round(127.5+127.5*Math.cos(phase));
    stamps[k+3]=Math.round(127.5+127.5*Math.sin(phase));
  }
  return changed;
}

// Append only new metres. Rebuild the patch on long moves or save changes.
// The 86 m raster bounds include 18 m camera travel plus the 64 m far fade.
export function updateTrail(survey,cam) {
  if(!stamps)return;
  const paths=survey.paths;
  const reset=survey!==stampSurvey || Math.abs(wdelta(cam.x,centreX))>18 ||
    Math.abs(wdelta(cam.z,centreZ))>18 || lastPath>=paths.length ||
    lastPoint>(paths[lastPath]?.length??0);
  const wasPath=lastPath, wasPoint=lastPoint;
  let keep,dirty=false;
  if(reset){
    if(!paths.length && survey===stampSurvey && lastPoint===0)return;
    const x=Math.round(cam.x),z=Math.round(cam.z), before=ink;
    if(ink&&survey===stampSurvey&&lastPoint<=paths[lastPath]?.length)keep=retainPatch(x,z);
    if(ink&&!keep){stamps.fill(255);ink=0;}
    dirty=before!==ink;
    centreX=x;centreZ=z;stampSurvey=survey;
    lastPath=0;lastPoint=0;travel=0;
  }
  for(let i=lastPath;i<paths.length;i++) {
    const line=paths[i];
    if(i!==lastPath){lastPoint=0;travel=0;}
    for(let j=Math.max(1,lastPoint);j<line.length;j++) {
      // Newly appended segments have never been stamped in the overlap.
      const existing=i<wasPath||(i===wasPath&&j<wasPoint);
      if(stampTrack(line[j-1],line[j],existing?keep:null))dirty=true;
    }
    lastPath=i;lastPoint=line.length;
  }
  if(dirty)terrainU.uTrail.value.needsUpdate=true;
}

export const terrainU = {
  ...outpostLight.uniforms,
  uBedShadow: {value:impactShadow}, uPrintStrength:{value:0},
  uGeology: geology, uWaterline: waterline,
  uBlockLight: { value: new THREE.Color(1.0, 0.78, 0.55) },
  uSkyMin: { value: 0.24 },
  uWindRelief: { value: 1 },
  uSoilRain: { value: 0 },
  uTime: { value: 0 },
  // drill target painted onto the surface (xyz = cell centre, w = 1 when shown) and drilling progress 0..1
  uTgt: { value: new THREE.Vector4(0, 0, 0, 0) },
  uSkid: {value:new THREE.Vector4(0,0,1,0)},
  uStop: {value:new THREE.Vector3()},
  uTgtProg: { value: 0 },
};

// A lattice has only four horizontal coordinates. Wrap those once, retaining
// both mod operations for the fractional cell sizes used in tracks and cracks.
// Keep the exact hash and interpolation order of the original terrain.
const compactNoise = /* glsl */`
float tHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
vec4 tCorners(vec2 i, float cell) {
  return mod(mod(vec4(i, i + 1.), ${W}.0 / cell) * cell, ${W}.0);
}
vec2 tRow(vec4 xz, float y, float fx) {
  return mix(vec2(tHash(vec3(xz.x, y, xz.y)), tHash(vec3(xz.x, y, xz.w))),
             vec2(tHash(vec3(xz.z, y, xz.y)), tHash(vec3(xz.z, y, xz.w))), fx);
}
float tNoise(vec3 p, float cell) {
  vec3 q = p / cell, i = floor(q), f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  vec4 xz = tCorners(i.xz, cell);
  vec2 row = mix(tRow(xz, i.y * cell, f.x), tRow(xz, (i.y + 1.) * cell, f.x), f.y);
  return mix(row.x, row.y, f.z);
}
// At y=0 the upper four corners have exactly zero weight.
float tGroundNoise(vec2 p, float cell) {
  vec2 q = p / cell, f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  vec2 row = tRow(tCorners(floor(q), cell), 0., f.x);
  return mix(row.x, row.y, f.y);
}
`;

// Project both screen derivatives with the same linear maps as the UVs.
// Topsoil slip is differentiated before the layer loop.
const compactProjection = /* glsl */`
struct TUV { vec2 x; vec2 y; vec2 z; };
struct TFootprint {
  vec3 dx; vec3 dy; vec3 rock; vec3 rockDx; vec3 rockDy;
  vec2 slip; vec2 slipDx; vec2 slipDy;
};
TUV tUV(int L, vec3 p, vec3 rock, float s) {
  vec3 side = L == 3 ? rock : p;
  TUV uv = TUV(side.zy * s, p.xz * s, side.xy * s);
  if (L == 1) uv.y = vec2(-uv.y.y, uv.y.x);
  if (L < 3) {
    uv.x = vec2(p.z, p.y + p.z * .125) / 4.;
    uv.z = vec2(p.x, p.y - p.x * .125) / 4.;
  }
  return uv;
}
// The compact shader fades out minor projections before normalisation.
void tScan(float weight, vec3 uv, vec2 dx, vec2 dy, out vec4 a, out vec2 n) {
  a = vec4(0.);
  n = vec2(0.);
  if (weight > 0.) {
    a = textureGrad(tAlb, uv, dx, dy);
    n = textureGrad(tNrh, uv, dx, dy).rg * 2.0 - 1.0;
  }
}
`;

function terrainGLSL(compact) {
  return /* glsl */`
uniform highp sampler2DArray tAlb;
uniform highp sampler2DArray tNrh;
uniform vec4 uTint[${NLAYERS}];
uniform vec4 uPar[${NLAYERS}];
uniform vec3 uBlockLight;
uniform float uSkyMin;
uniform float uWindRelief;
uniform float uTime;
uniform float uSoilRain;
uniform vec4 uTgt;
uniform sampler2D uBedShadow;
${planet.wild ? 'uniform sampler2D uTrail;' : ''}
uniform float uPrintStrength;
uniform vec4 uSkid;
uniform vec3 uStop;
uniform float uTgtProg;
flat in vec3 vMat;
varying vec3 vBary;
varying vec3 vWPos;
varying vec3 vWNor;
varying vec3 vLit;

// value noise, periodic in x/z with the world size so wrapped chunks line up
${compact ? compactNoise : `
float tHash(vec3 p) { p = vec3(mod(p.x, ${W}.0), p.y, mod(p.z, ${W}.0)); return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float tNoise(vec3 p, float cell) {
  vec3 q = p / cell; vec3 i = floor(q); vec3 f = fract(q); f = f * f * (3.0 - 2.0 * f);
  float P = ${W}.0 / cell;
  #define TH(o) tHash(vec3(mod(i.x + o.x, P), i.y + o.y, mod(i.z + o.z, P)) * cell)
  float a = TH(vec3(0,0,0)), b = TH(vec3(1,0,0)), c = TH(vec3(0,1,0)), d = TH(vec3(1,1,0));
  float e = TH(vec3(0,0,1)), f2 = TH(vec3(1,0,1)), g = TH(vec3(0,1,1)), h = TH(vec3(1,1,1));
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, f2, f.x), mix(g, h, f.x), f.y), f.z);
}`}
float tRidge(vec3 p, float cell) { return 1.0 - abs(tNoise(p, cell) * 2.0 - 1.0); }

struct TOut { vec3 alb; vec3 n; float h; float rough; float metal; vec3 emis; float growth; };
${outpostLight.glsl}

${strataGLSL}
${regionGLSL}

// Two planes of weakness meet at a chipped edge. Integer x/z frequencies
// keep the main seam and the shorter offshoots continuous across a wrap.
// Returns distance to the vein, mineral coverage and its broad wave phase.
vec3 mineralFault(vec3 p, float height) {
  vec2 a = p.xz / ${DETAIL_SPAN}.0;
  float phase = dot(a, vec2(31., -23.)) * 6.2831853 + .94 * p.y;
  float fold = sin(phase) + .54 * sin(dot(a, vec2(79., 57.)) * 6.2831853 - 1.36 * p.y);
  float split = abs(fract(dot(a, vec2(143., -79.)) + .83 * p.y) - .5);
  float shear = abs(fract(dot(a, vec2(91., 131.)) - .79 * p.y + .21 * fold) - .5);
  float cut = .21 * fold + .4 * split - .35 * shear + .108 * (height - .5);
  float vein = abs(fract(dot(a, vec2(59., 103.)) + .46 * p.y + cut) - .5);
  float spur = abs(fract(dot(a, vec2(-133., 89.)) + .23 * p.y - .67 * cut) - .5);
  float coverage = smoothstep(-.97, .84, fold + height - .5);
  // Strain widens some faults while other sections pinch out entirely.
  float mainCut = vein + .086 * smoothstep(.13, .43, shear - .22 * coverage);
  return vec3(min(mainCut, 1.36 * spur + .19 * (1. - coverage)), coverage, phase);
}

vec3 sandField(vec2 p, float period);

// Keep the same 24 m topsoil displacement and smooth joins on both tiers.
vec2 tTopsoilSlip(vec2 xz) {
  vec2 slip = fract(mat2(3., 2., -2., 3.) * xz / 24.);
  slip *= 1. - slip;
  return 1.16 * slip * slip;
}
${compact ? compactProjection : ''}
TOut tLayer(int L, vec3 p, vec3 w, vec3 N${compact ? ', TFootprint fp' : ''}) {
  TOut o;
  o.growth = 0.;
  float s = 1.0 / uPar[L].x; float l = float(L);
  bool topsoil = L == 0 || L == 10;
  ${compact ? `
  TUV uv = tUV(L, p, fp.rock, s);
  TUV dx = tUV(L, fp.dx, fp.rockDx, s), dy = tUV(L, fp.dy, fp.rockDy, s);
  if (topsoil) {
    uv.y += fp.slip;
    dx.y += fp.slipDx;
    dy.y += fp.slipDy;
  }
  float side = L < 3 ? 3. : l;
  float top = L == 1 ? 0. : l;
  vec4 ax, ay, az;
  vec2 tx, ty, tz;
  tScan(w.x, vec3(uv.x, side), dx.x, dy.x, ax, tx);
  tScan(w.y, vec3(uv.y, top), dx.y, dy.y, ay, ty);
  tScan(w.z, vec3(uv.z, side), dx.z, dy.z, az, tz);` : `
  vec2 ux = p.zy * s, uy = p.xz * s, uz = p.xy * s;
  if (topsoil) uy += tTopsoilSlip(p.xz);
  if (L == 1) {
    // Use the finer regolith grain in place of wheel marks baked into
    // the dune scan. Rotate it relative to the adjacent clay.
    uy = vec2(-uy.y, uy.x);
  }
  if (L == 3) { // basalt scan is stacked slabs: bend, tilt and slide the strata so walls never read as stacked blocks
    float bend = (tNoise(vec3(p.x, 0.0, p.z), 12.0) - 0.5) * 3.0 + (tNoise(p, 3.0) - 0.5) * 0.84 + (p.x + p.z) * (5.0 / 32.0);
    float slide = (tNoise(p + 13.0, 4.0) - 0.5) * 2.2;
    ux = vec2(p.z + slide, p.y + bend) * s; uz = vec2(p.x + slide, p.y + bend) * s;
  }
  // Loose soil collects on top. Expose a broken basalt face on the
  // vertical projections without another texture fetch or a hard slope cutoff.
  float side = l;
  if (L < 3) {
    side = 3.;
    ux = vec2(p.z, p.y + p.z * .125) / 4.;
    uz = vec2(p.x, p.y - p.x * .125) / 4.;
  }
  float top = L == 1 ? 0. : l;
  vec4 ax = texture(tAlb, vec3(ux, side)), ay = texture(tAlb, vec3(uy, top)), az = texture(tAlb, vec3(uz, side));
  vec2 tx = texture(tNrh, vec3(ux, side)).rg * 2.0 - 1.0;
  vec2 ty = texture(tNrh, vec3(uy, top)).rg * 2.0 - 1.0;
  vec2 tz = texture(tNrh, vec3(uz, side)).rg * 2.0 - 1.0;`}
  if (topsoil) ty *= .76;
  if (L == 1) {
    // Match the mean colour and height of the dune scan on top only.
    ay.rgb = mix(ay.rgb * vec3(1.48,2.78,3.96), vec3(.112,.085,.073), .25);
    ay.a = min(ay.a + .23, 1.);
    ty = vec2(ty.y, -ty.x) * .65;
  }
  o.alb = (ax.rgb * w.x + ay.rgb * w.y + az.rgb * w.z) * uTint[L].rgb;
  o.h = ax.a * w.x + ay.a * w.y + az.a * w.z;
  float bump = uTint[L].a * (L == 7 ? .64 : 1.);
  o.n = normalize(vec3(0.0, tx.y, tx.x) * w.x * bump + vec3(ty.x, 0.0, ty.y) * w.y * bump + vec3(tz.x, tz.y, 0.0) * w.z * bump + N);
  o.rough = clamp(uPar[L].y + (0.5 - o.h) * 0.12, 0.04, 1.0);
  o.metal = uPar[L].z; o.emis = vec3(0.0);
  int fx = int(uPar[L].w + 0.5);
  if (fx >= 1 && fx <= 6) {
    vec3 fault = mineralFault(p, o.h);
    float d = fault.x, grade = fault.y;
    float nearField = 1. - smoothstep(14., 43., length(cameraPosition - p));
    float halo = 1. - smoothstep(.015, .18, d);
    float core = (1. - smoothstep(.004, .032, d)) * nearField;
    if (fx == 1) {
      // Clear blue fracture beneath a chalky rim. Frost settles on top.
      float frost = smoothstep(.21, .94, .29 * grade + .25 * N.y + .85 * (o.h - .31));
      float lip = (1. - smoothstep(.006, .036, abs(d - .044))) * nearField;
      vec3 ice = mix(o.alb * vec3(.45,1.45,2.12), vec3(.062,.238,.399), .48);
      o.alb = mix(ice, vec3(.32,.63,.75), .77 * frost);
      o.alb = mix(o.alb, vec3(.018,.102,.23), .24 * halo + .44 * core * (.4 + .6 * grade));
      o.alb += vec3(.108,.115,.106) * lip * (.24 + .76 * grade);
      // Parallel hairline cracks at a second depth below the frost.
      vec3 underIce = p + .115 * refract(normalize(p-cameraPosition),N,.762);
      vec3 seam = mineralFault(underIce,.45);
      float hair = (1.-smoothstep(.003,.023,seam.x))*nearField*seam.y;
      float flakes = smoothstep(.42,.72,tNoise(p,.1875)+.31*(o.h-.48));
      o.alb *= 1.-.39*hair*(1.-frost);
      o.alb += vec3(.123,.162,.183) * (lip+.14) * flakes * nearField;
      o.rough = mix(.24,.73,frost) + .09*flakes;
      o.emis = vec3(.008,.026,.043) * (1. - core) * (.74 + .26 * frost);
    } else if (fx == 2 || fx == 3) {
      // Rust flecks in iron, silvery veins in blue-grey titanium ore.
      bool iron = fx == 2;
      float streak = (1. - smoothstep(.017, .105, d)) * (.43 + .57 * grade);
      float flake = smoothstep(.6, .84, o.h + .11 * grade) * nearField;
      float ore = max(streak, flake * (.24 + .55 * halo));
      vec3 host = iron ? vec3(.264,.055,.017) : vec3(.07,.115,.18);
      vec3 metal = iron ? vec3(.76,.246,.055) : vec3(.58,.79,.98);
      o.alb = mix(mix(o.alb, host, .4), metal, ore);
      o.metal = .18 + .68 * ore;
      o.rough = mix(.82, iron ? .36 : .23, ore);
      o.emis = metal * (.032 * ore + .12 * core);
    } else if (fx == 4) {
      // Quartz chips catch light along exposed edges, without square flashes.
      float quartz = smoothstep(.53, .84, o.h + .14 * halo);
      float flash = nearField * smoothstep(.73, .88, o.h + .14 * core);
      o.alb = mix(o.alb, vec3(.352,.18,.078), .66 * (1. - quartz));
      o.alb = mix(o.alb, vec3(.61,.66,.74), .58 * quartz);
      o.rough = mix(.81, .38, quartz);
      o.emis = vec3(.38,.48,.63) * (flash * .54 + core * quartz * .16);
    } else if (fx == 5) {
      // The opaque heart of a geode carries a second, offset fracture.
      // Refract into the stone before sampling it, keeping the wisps rooted
      // as the viewer walks past a cave mouth or crosses the planet seam.
      vec3 ray = refract(normalize(p-cameraPosition),N,1./1.54);
      vec3 inner = mineralFault(p + ray * (.09 + .22*o.h), o.h);
      float film = (1.-smoothstep(.009,.059,inner.x)) * inner.y * nearField;
      float edge = 1. - clamp(abs(dot(normalize(cameraPosition-p),N)),0.,1.);
      float sheen = edge * edge * (.18+.82*grade);
      // The seam is fixed in stone. Only its violet light pulses.
      float pulse = .83 + .17 * sin(1.7 * uTime + fault.z);
      float glint = smoothstep(.53, .84, o.h);
      vec3 amethyst = mix(vec3(.045,.014,.109), vec3(.137,.048,.256), glint * grade);
      o.alb = mix(o.alb, amethyst, .74) + vec3(.14,.055,.29) * core;
      o.alb *= vec3(.63,.68,.82);
      o.n = normalize(mix(o.n,N,.54));
      o.rough = mix(.39,.145,max(halo,glint));
      o.metal = .13;
      o.emis = (vec3(.026,.009,.071) * (.52 + glint + halo)
              + vec3(.38,.16,.84) * core * (.19 + .55 * grade + .26 * glint)) * pulse;
      o.emis += film * vec3(.044,.112,.245) + sheen * vec3(.062,.086,.143);
    } else {
      // Dark iridium crust and a narrow incandescent centre inside the fissure.
      float heat = (.51 + .49 * grade) * (.89 + .11 * sin(2.3 * uTime + fault.z));
      o.alb = o.alb * vec3(.94,1.08,1.45) + vec3(.105,.027,.008) * halo;
      o.rough = mix(.58, .26, o.h);
      o.emis = (vec3(.44,.056,.006) * halo * halo + vec3(2.3,.72,.091) * core) * heat;
    }
    // Broken rock interrupts seams on vertical exposures. Keep the tops
    // of ice deposits and every selectable ore's bright core readable.
    if (fx <= 4 && abs(N.y) < .84) {
      float wall = 1.-smoothstep(.33,.84,abs(N.y));
      float wash = tNoise(p,1.5)*.63 + tNoise(p,.375)*.37;
      float oxide = wall*smoothstep(.35,.72,wash+.22*(.53-o.h)+.18*(.5-grade));
      float stain = oxide*(1.-.63*core);
      vec3 matrix = mix(vec3(.046,.015,.014),vec3(.272,.089,.047),o.h);
      // Keep the seam in its enclosing stratum on the shaded wall.
      float bed = cliffBed(p) + .29*wash - .2*o.h;
      float flake = abs(fract(bed*.83)-.5);
      float ledge = 1.-smoothstep(.014,.086,flake);
      stain = min(.96,stain + wall * ledge * (.27+.41*wash));
      matrix *= 1.-.36*ledge;
      o.alb = mix(o.alb,matrix,stain*.86);
      o.rough = mix(o.rough,.87,stain);
      o.metal *= 1.-stain;
      o.emis *= 1.-.82*stain;
    }
  } else if (fx == 7) {
    // The colony grows in lobes. A narrow pulse runs along raised ridges.
    float vein = abs(tNoise(p, 1.5) - .5 + .117 * (o.h - .56));
    float skin = 1. - smoothstep(.02, .133, vein);
    float vessel = (1. - smoothstep(.003, .028, vein)) * smoothstep(.18, .69, o.h);
    float pulse = .64 + .36 * sin(uTime * 2. + dot(p.xz, vec2(29., -14.)) * (6.2831853 / ${DETAIL_SPAN}.0));
    o.alb = o.alb * vec3(.68,.77,1.33) + vec3(.06,.015,.064) * skin;
    o.emis = vec3(.08,.006,.045) * skin + vec3(.59,.044,.21) * vessel * pulse;
    float colony = sin(dot(p.xz,vec2(19.,13.)) * (6.2831853 / ${DETAIL_SPAN}.0) + .6*p.y);
    o.emis *= .17 + .72 * smoothstep(-.77,.55,colony + .52*(o.h-.5));
    // Conductive side branches cross the darker crust at a much finer
    // scale. Restrict them to the living edge of an established vein.
    float branching = abs(tNoise(p,.375)-.5+.1*(o.h-.5));
    float threads = (1.-smoothstep(.004,.036,branching))*skin*(1.-vessel);
    float ebb = .5+.5*sin(1.6*uTime + 5.*colony + 14.*vein);
    o.emis += vec3(.19,.051,.46)*threads*ebb*(1.-smoothstep(5.,14.,length(p-cameraPosition)));
    o.rough = mix(.82, .45, skin);
  } else if (fx == 12) { // painted hull: white paint, orange stripes, chipped bare metal, dust on top
    float chip = smoothstep(0.55, 0.7, tNoise(p, 1.0) * 0.7 + o.h * 0.5);
    float stripe = step(0.82, fract(dot(p.xz, vec2(54., 47.)) / ${DETAIL_SPAN}.0));
    vec3 paint = mix(vec3(0.86, 0.85, 0.82), vec3(0.95, 0.42, 0.12), stripe);
    o.alb = mix(paint * (0.75 + 0.25 * o.h), o.alb * 0.8, chip);
    o.metal = mix(0.05, 0.85, chip); o.rough = mix(0.5, 0.35, chip);
    o.alb = mix(o.alb, vec3(0.62, 0.36, 0.24), smoothstep(0.5, 0.95, N.y) * 0.45);
    if (vLit.z < .9) {
      // Only the torn pieces carry baked occlusion. Construction panels
      // keep their intact finish and bright paint.
      float ash = smoothstep(.18,.78,tNoise(p, 1.)*.81 + o.h*.29);
      float wear = smoothstep(.23,.78, chip*.63 + ash*.51);
      vec3 alloy = mix(vec3(.155,.151,.145),vec3(.36,.31,.28),o.h);
      vec3 primer = mix(vec3(.52,.45,.36),vec3(.73,.19,.042),stripe);
      o.alb = mix(primer,alloy,wear) * (.92-.32*ash);
      o.metal = mix(.21,.64,wear);
      o.rough = .52+.21*ash;
    }
  } else if (fx == 8) {
    // The moss scan is mostly brown. Let cool green collect in the hollows,
    // with sunlit yellow-green lichen on the raised parts of the same scan.
    float cover = smoothstep(.22, .72, N.y - .63 * o.h);
    vec3 habitat = sandField(mat2(5., -3., 3., 5.) * p.xz / 6., ${W/6}.);
    float wet = smoothstep(.04, .96, .5 + .56 * habitat.x + .78 * (.36 - o.h));
    vec3 moss = mix(vec3(.77,1.14,.72), vec3(.365,.82,.83), wet);
    float lichen = smoothstep(.445,.66,o.h + .055 * (1. - wet) + .128 * habitat.z);
    moss = mix(moss, vec3(1.38,1.17,.81), .7 * lichen);
    o.alb *= mix(vec3(1.12,.48,.32), moss, cover);
    o.rough = mix(.94, .71, wet * cover);
    o.growth = clamp(.5 + .315 * habitat.y + .235 * habitat.x + 1.7 * (o.h - .36), 0., 1.);
  } else if (fx == 10) {
    // Cast slabs weather at the joints and collect rusty dust in recesses.
    vec3 g = abs(fract(p * .5 + .5) - .5) * 2.;
    float gap = dot(w, min(g.yzx, g.zxy));
    float joint = 1. - smoothstep(.006, .033, gap);
    float dust = smoothstep(.58, .88, .81 - o.h + .58 * tNoise(p, 4.) + .15 * N.y);
    o.alb = mix(o.alb * vec3(2.54,2.94,3.37), vec3(.19,.09,.05), .64 * dust);
    o.alb *= 1. - .53 * joint;
    o.rough = mix(.72, .95, max(joint, dust));
  }
  return o;
}

vec3 sandHash(vec2 index) {
  vec3 r = fract(index.xyx * vec3(.1031, .11369, .13787));
  r += dot(r, r.yzx + 19.19);
  return fract((r.xxy + r.yzz) * r.zyx);
}

// Rotate each noise octave by an integer matrix after scaling to its
// tile count. The lattice therefore closes on both world seams.
vec3 sandField(vec2 p, float period) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  vec2 a = mod(i, period), b = mod(i + 1., period);
  return mix(mix(sandHash(a), sandHash(vec2(b.x,a.y)), f.x),
             mix(sandHash(vec2(a.x,b.y)), sandHash(b), f.x), f.y) * 2. - 1.;
}

// A sparse scatter of angular grains on exposed gravel. Keep each chip
// inside its cell, including the antialiased contact edge.
void gritRelief(inout TOut o, vec2 xz, float pixel, float strength) {
  vec2 cell = mat2(5., -3., 3., 5.) * xz;
  vec3 r = sandHash(mod(floor(cell), ${W}.0));
  float size = .042 + .142 * r.z * r.z;
  vec2 q = fract(cell) - .5 - (r.xy - .5) * (.68 - 2. * size);
  vec2 edge = abs(vec2(q.x + q.y * (r.y - .5), q.y * (1. + .5 * r.x)));
  float d = max(max(edge.x, edge.y), .73 * (edge.x + edge.y)) - size;
  float aa = clamp(3. * pixel, .01, .068);
  float chip = 1. - smoothstep(-aa, aa, d);
  float rim = 1. - smoothstep(-aa, aa + .058, d);
  float flake = fract(r.x * 3.4 + r.z * 7.3);
  strength *= smoothstep(.19, .47, flake);
  vec3 mineral = mix(vec3(.46,.4,.38), vec3(1.53,1.6,1.48), smoothstep(.68,.98,flake));
  o.alb *= 1. + strength * (chip * mineral - .65 * rim);
  vec2 tilt = mat2(5., 3., -3., 5.) * q;
  o.n = normalize(o.n + vec3(tilt.x, 0., tilt.y) * (strength * chip));
}

// Sum two local wave directions as phasors. Their crests can merge or
// terminate at a cancellation, without a discontinuous angle or UV seam.
void windRelief(inout TOut o, vec3 N, vec2 xz, float pixel, float strength, float bed, float soil) {
  vec2 a = xz * (6.2831853 / ${DETAIL_SPAN}.0);
  vec3 drift = sandField(mat2(2., -1., 1., 2.) * xz / 6., ${W/6}.);
  vec3 gust = sandField(mat2(3., 1., -1., 3.) * xz / 3., ${W/3}.);
  float sand = smoothstep(.54, .84, soil);
  float lee = dot(N.xz, WIND_DIR);
  float deposit = bed + .35 * drift.y + .32 * gust.y + .47 * lee;
  float cover = smoothstep(.24, .89, deposit + .13 * sand + .23 * (o.h - .4));
  float loose = strength * cover;
  // Sand gathers on the lee side. Windward faces are more corrugated,
  // while compact clay holds only a faint trace of the same ridges.
  float exposed = 1. - smoothstep(.06,.53,lee);
  float relief = strength * mix(.16 * cover, .12 + .88 * cover, sand) * exposed;

  float swell = dot(a,vec2(92., 18.)) + 2.7 * drift.x + 1.1 * gust.x;
  // Crosswind shear curves the short crests around scoured hollows.
  float shear = dot(a,vec2(-33.,142.)) + 2.7 * gust.y + 3.8 * drift.z;
  float bend = 8.4 * drift.x + 2.6 * gust.x + 4. * (bed - .5)
             + .97 * sin(swell) + 1.06 * sin(shear);
  float phase = dot(a,vec2(468., 175.)) + bend;
  float fork = dot(a,vec2(591., 51.)) + .74 * bend + 3.8 * drift.z - 1.71 * gust.z;
  float branch = .12 + .76 * smoothstep(-.85, .88, drift.z + .79 * gust.z);
  vec2 wave = mix(vec2(sin(phase),cos(phase)),vec2(sin(fork),cos(fork)),branch);
  float hollow = smoothstep(-.49,.37, gust.z + .62 * drift.y - .34 * cos(swell));
  float nearField = (1. - smoothstep(.023,.088,pixel)) * (.47 + .53 * hollow);
  float crest = wave.x * (1. + .38 * wave.x) - .19 * dot(wave,wave);
  float slope = wave.y * (1. + .76 * wave.x);
  vec2 flow = WIND_DIR + vec2(-.218,.976) * (.29 * cos(shear) + .14 - .28 * branch);
  vec2 bump = flow * relief * (.086 * cos(swell) + .16 * nearField * slope);
  o.n = normalize(mix(o.n, N, .41 * loose) - vec3(bump.x,0.,bump.y));
  o.alb *= 1. + loose * (.11 + .16 * gust.y + .12 * drift.y)
                + relief * .097 * sin(swell)
                + loose * nearField * mix(.016, .185, sand) * crest;
  // Scoured clay shows through the lighter dust in broken windward bands.
  float wear = .64 * drift.z - .57 * gust.y + .39 * (.5 - bed);
  float pan = smoothstep(-.08, .62, wear + 1.35 * (.32 - o.h) + .135 * nearField * crest);
  float clay = strength * smoothstep(.18, .53, soil) * (1. - sand) * smoothstep(.06, .84, vWPos.y - uWaterline);
  o.alb *= 1. + clay * mix(vec3(.16,.255,.31), vec3(-.39,-.49,-.58), pan);
  float grit = (1. - smoothstep(.014,.042,pixel)) * (1. - .78 * cover);
  if (grit > .001) gritRelief(o, xz, pixel, 1.34 * grit * strength);
}

float looseSoil(int layer) {
  // Regolith, sand and dark sand respectively. Never add relief to ore.
  return layer == 0 ? .54 : layer == 1 ? .84 : layer == 2 ? .72 : 0.;
}

TOut tBlend() {
  vec3 N = normalize(vWNor);
  vec3 w = pow(abs(N), vec3(4.0));
  ${compact ? 'w = max(w - .025, 0.);' : ''}
  w /= (w.x + w.y + w.z);
  vec3 p = vWPos;
  int m0 = int(vMat.x + 0.5), m1 = int(vMat.y + 0.5), m2 = int(vMat.z + 0.5);
  // Evaluate derivatives outside material branches and fade before aliasing.
  float pixel = length(fwidth(p.xz));
  float wallPixel = length(fwidth(p));
  vec3 stone = 1. - step(vec3(3.5), vMat);
  float wall = stone.x;
  float soil = looseSoil(m0);
  bool mossEdge = false;
  ${compact ? `
  vec3 rock = p;
  rock.y += (p.x + p.z) * (5.0 / 32.0);
  // Differentiate before the material loop, where neighbouring pixels may
  // have a different layer count. The offset is in UV units, independent of s.
  vec2 slip = tTopsoilSlip(p.xz);
  TFootprint fp = TFootprint(dFdx(p), dFdy(p), rock, dFdx(rock), dFdy(rock),
                             slip, dFdx(slip), dFdy(slip));
  // One call site for all the material effects. The flat triangle IDs
  // determine the trip count, so drivers needn't inline three copies.
  int count = 1 + int(m1 != m0) + int(m2 != m0 && m2 != m1);
  TOut a, b, c;
  for (int i = 0; i < count; ++i) {
    int id = i == 0 ? m0 : (i == 1 && m1 != m0 ? m1 : m2);
    TOut layer = tLayer(id, p, w, N, fp);
    if (i == 0) a = layer;
    else if (i == 1) b = layer;
    else c = layer;
  }
  TOut o = a;
  if (count > 1) {
    if (m0 == m1) { c = b; b = a; }
    else if (m0 == m2) c = a;
    else if (m1 == m2) c = b;` : `
  TOut o = tLayer(m0, p, w, N);
  if (m0 != m1 || m0 != m2) {
    // aMat repeats the same triplet at all three vertices. Sample each
    // distinct layer once, keeping separate barycentric weights even for a pair.
    TOut a = o, b = tLayer(m0 == m1 ? m2 : m1, p, w, N), c;
    if (m0 == m1) { c = b; b = a; }
    else if (m0 == m2) c = a;
    else if (m1 == m2) c = b;
    else c = tLayer(m2, p, w, N);`}
    vec3 hb = vBary + vec3(a.h, b.h, c.h) * 0.6;
    if (abs(N.y) < .84 && min(stone.x,min(stone.y,stone.z)) < .5) {
      // Let host rock break up the straight sides of a buried seam.
      float split = tNoise(p,.5) + .38*tNoise(p,.125) - .63;
      hb += stone * split * (1.-smoothstep(.42,.84,abs(N.y))) * 1.48;
    }
    // Ease only the transition from moss back to bare soil. Keep ore
    // edges sharp. The interpolated weight stays continuous on each edge.
    bool sod = m0 == 10 || m1 == 10 || m2 == 10;
    mossEdge = sod && (m0 <= 3 || m0 == 10) && (m1 <= 3 || m1 == 10) && (m2 <= 3 || m2 == 10);
    float mx = max(hb.x, max(hb.y, hb.z));
    vec3 k = max(hb - mx + .22, 0.0); k /= (k.x + k.y + k.z);
    if (mossEdge) {
      // Damp tufts extend farther. Read their growth once even when two
      // corners share the scan. Keep zero weights across shared edges.
      float area = 1. - dot(vBary, stone);
      float growth = max(a.growth, max(b.growth, c.growth));
      float detail = smoothstep(.58, .92, N.y) * (1. - smoothstep(.035, .16, pixel));
      float reach = 1.7 * detail * (smoothstep(.12, .87, area + growth - .5) - .5);
      float cover = smoothstep(0., .42, area);
      vec3 h = vec3(a.h,b.h,c.h);
      vec3 fringe = vBary * mix((.24 + 2.3 * h * cover) * (1. + reach), (.32 + h) * (1. - reach), stone);
      k = fringe / dot(fringe, vec3(1.));
    }
    wall = dot(k, stone);
    soil = dot(k, vec3(soil, looseSoil(m1), looseSoil(m2)));
    o.alb = a.alb * k.x + b.alb * k.y + c.alb * k.z;
    o.n = normalize(a.n * k.x + b.n * k.y + c.n * k.z);
    o.h = a.h * k.x + b.h * k.y + c.h * k.z;
    o.rough = a.rough * k.x + b.rough * k.y + c.rough * k.z;
    o.metal = a.metal * k.x + b.metal * k.y + c.metal * k.z;
    o.emis = a.emis * k.x + b.emis * k.y + c.emis * k.z;
  }
  // break up tiling with large-scale colour and brightness drift
  ${compact ? `
  // Keep the scanned grain and the regional tint. One wrapped 2D field
  // replaces three volumetric octaves and a second layer of grit.
  float m = tGroundNoise(p.xz, 8.);
  o.alb *= mix(vec3(.81), vec3(1.17,1.07,1.02), m);
  float relief = 0.;
  float bed = clamp(.55*m + .45*o.h, 0., 1.);` : `
  float m = tNoise(p, 24.0) * 0.6 + tNoise(p, 8.0) * 0.4;
  o.alb *= mix(0.8, 1.12, m) * mix(vec3(1.0), vec3(1.06, 0.95, 0.9), tNoise(p + 50.0, 32.0));
  float relief = uWindRelief * soil * smoothstep(.67, .93, N.y)
               * (1. - smoothstep(.09, .24, pixel));
  float bed = 0.;`}
  if (wall > .001) {
    // Use the same height weights as the scans, including at ore boundaries.
    float level = smoothstep(.65, .95, N.y);
    ${compact ? '' : 'bed = tNoise(vec3(p.x, 0., p.z), 3.);'}
    float dust = smoothstep(.21, .80, bed + .22 * (o.h - .4));
    vec3 rock = mix(o.alb, vec3(.205,.058,.032), .25);
    vec3 oxide = mix(vec3(.382,.125,.055), vec3(.535,.222,.111), dust);
    vec3 sand = mix(o.alb * vec3(1.84,2.04,1.72), oxide, .32);
    o.alb = mix(o.alb, mix(rock, sand, level), wall);
    o.n = normalize(mix(o.n, N, wall * (.16 + (.09 + .16 * dust) * level)));
  }
  weathering(o, p, N, wall, soil, bed, m);
  ${planet.pioneer ? `
  vec4 road = texture2D(uTrail,p.xz / ${DETAIL_SPAN}.0);
  float trackRange = length(cameraPosition.xz-p.xz);
  if(road.r < .995 && N.y>.39 && trackRange<64. && m0<12) {
    bool driven = road.r < .5;
    float d = driven ? road.r*(255.*2.45/126.) : (road.r*255.-191.)/84.;
    float trackHeight = (road.g*255.-(driven?0.:128.))*.5;
    float contact = (1.-smoothstep(.85,1.85,abs(trackHeight-p.y)))
      * smoothstep(.39,.80,N.y) * (1.-smoothstep(45.,64.,trackRange));
    float ripple = tNoise(p, .58) - .5;
    float grit = tNoise(p, .085) - .5;
    float phase = atan(road.a-.5,road.b-.5+1e-5);
    float r = d + .13*ripple + .19*grit;
    float groove = abs(r - (driven?1.023:.15*cos(phase)));
    float band = 1. - smoothstep(.079,(driven?.295:.155)+min(.18,pixel),groove);
    if (!driven) band *= smoothstep(.39,.72,abs(cos(phase)));
    float tread = sin(phase*(driven?6.:2.)-groove*15.);
    float closeDetail=1.-smoothstep(.033,.12,pixel);
    float cut = band * (.87 + .19*closeDetail*tread);
    float lip = 1. - smoothstep(.02,.15,abs(groove-.29));
    if (!driven) lip *= .28*band;
    float shoulder = 1.-smoothstep(driven?1.2:.18,driven?2.38:.63,abs(r));
    float press = contact*(.85+.27*grit+.42*ripple);
    o.alb *= 1. + press*(vec3(.13,.22,.28)*shoulder + .36*lip - vec3(.64,.61,.56)*cut);
    o.rough = mix(o.rough,.74,press*band*.68);
    relief *= 1.-.77*contact*shoulder;
  }` : planet.wild ? `
  // Compacted wheel paths, broken by drifts and loose pebbles.
  float roadD = texture2D(uTrail, p.xz / ${W}.0).r * 6.;
  if (roadD < 5.8 && N.y > .65 && abs(p.y - 32.) < .75) {
    float ripple = tNoise(p, .73) - .5;
    float grit = tNoise(p, .13) - .5;
    float r = roadD + .19*ripple + .47*grit;
    float track = 1. - smoothstep(.07,.38 + min(.25,pixel),abs(r-1.07));
    float fan = 1. - smoothstep(2.0,5.5,r+.7*ripple);
    float press = smoothstep(.65,.95,N.y)*(.79 + .33*grit + .45*ripple);
    o.alb *= 1. + press*(vec3(.27,.38,.44)*fan - vec3(.54,.51,.47)*track);
    o.rough = mix(o.rough, .78, track*.48);
    relief *= 1. - .77*fan;
  }` : ''}
  if (uSkid.w > 0. && (soil > .01 || m0 == 3 || m0 == 15)) {
    vec3 q = p - uStop;
    q.xz = mod(q.xz + ${W/2}.0, ${W}.0) - ${W/2}.0;
    if (abs(q.y) < .72 && abs(q.z) < 7. && abs(q.x) < 16.) {
      float s = (q.x - ${ENGINE}) / uSkid.x;
      float crossTrack = (q.z - s * uSkid.y) * uSkid.z;
      float grit = tNoise(p, .25) - .5;
      float clod = tNoise(p, .75) - .5;
      float swath = smoothstep(.84 - uSkid.w, 1.02 - uSkid.w, s + .07 * grit)
                  * (1. - smoothstep(.94, 1.24, s + .14 * clod + .08 * grit))
                  * smoothstep(0., .09, uSkid.w);
      float stopHeat = exp(-.064 * q.x*q.x - .24 * q.z*q.z) * smoothstep(.35, 1., uSkid.w);
      float z = crossTrack + .23 * grit + .39 * clod + .12 * (o.h - .5);
      float wing = z - 1.55 - .12 * sin(q.x * 2.1) - .06 * cos(q.x * 4.7);
      float trench = 1. - smoothstep(.09, .65, abs(wing));
      float keel = 1. - smoothstep(.13, 1.15, abs(z));
      float bank = (1. - smoothstep(.08, .83, abs(wing - .93)))
                 + .68 * (1. - smoothstep(.04, .57, abs(z + 1.16)));
      float burn = swath * (.86 * trench + .54 * keel) + stopHeat * .78;
      float contact = (1. - smoothstep(.26, .72, abs(q.y))) * (m0 == 15 ? .78 : smoothstep(.55, .91, N.y));
      // Fade the scar before the soil cutoff leaves a dark diagonal
      // on the last mixed triangle under a regrown patch.
      if (mossEdge) contact *= smoothstep(.025, .48, wall);
      float charred = clamp(burn * contact * (1.1 + .46 * grit), 0., 1.);
      float ridge = clamp(bank * swath * contact * (1. + .84 * clod), 0., 1.);
      relief *= 1. - clamp(charred + ridge, 0., 1.);
      // Hot oxide edges, charcoal centres and fine parallel scoring in the exposed soil.
      float phase = crossTrack * 43. + .84 * sin(crossTrack * 15. + .65 * q.x) + grit * 1.6;
      float score = (1. - smoothstep(.016, .065, pixel)) * charred;
      float torn = smoothstep(.24, .74, o.h + .45 * grit);
      float scuff = 1. - smoothstep(.014, .09, abs(wing + .42 + .08 * clod));
      o.alb *= 1. + ridge * vec3(.76,.52,.28) * (.32 + 1.32 * torn);
      o.alb *= 1. + .71 * scuff * swath * contact * torn;
      o.alb *= mix(vec3(1.), vec3(.87,.42,.28), 4. * charred * (1. - charred));
      o.alb = mix(o.alb, o.alb * vec3(.09,.145,.20) + vec3(.006,.004,.004), charred);
      o.alb *= 1. + score * (.25 * cos(phase) + .42 * (torn - .5));
      if (uPrintStrength > 0. && q.x > 0. && m0 != 15) {
        float printAO = texture2D(uBedShadow, vec2(q.x,q.z+8.)/16.).r * contact;
        o.alb *= 1. - printAO * vec3(.91,.88,.77);
      }
      // The centre is compressed and polished, the lips are powdery.
      float glaze = score * smoothstep(.48,.86,torn+.26*cos(phase));
      o.rough = mix(o.rough, .85 + .14 * grit, charred) - .34*glaze;
      o.alb += vec3(.021,.012,.008)*glaze;
      vec3 across = vec3(-uSkid.y / uSkid.x, 0., 1.) * uSkid.z;
      o.n = normalize(o.n + across * (.15 * score * sin(phase) + .27 * ridge * grit));
    }
  }
  ${compact ? '' : `
  // Fade the extra detail out on ore transitions and flat, sandy paths.
  wall = smoothstep(.60, .99, wall) * (1. - smoothstep(.42, .84, abs(N.y)))
       * (1. - smoothstep(.16, .44, wallPixel));
  if (wall > .001) rockFace(o, p, N, wallPixel, wall);
  if (relief > .001) windRelief(o, N, p.xz, pixel, relief, bed, soil);`}
  // Wet porous ground darkens before it shines. Downward and sheltered
  // surfaces, glassy ore and the silhouette of the crash scar stay readable.
  if (uSoilRain > .001 && (m0 < 4 || m0 == 10 || m0 == 12)) {
    float film = uSoilRain * smoothstep(.16,.82,N.y) * smoothstep(.48,.96,vLit.x);
    float hollow = smoothstep(.28,.72,m + .54*(.5-o.h));
    o.alb *= 1. - film * vec3(.36,.33,.29);
    o.rough = mix(o.rough, .59-.31*hollow, film);
  }
  outpostLight(o, p, N);
  return o;
}
`;
}

export function makeTerrainMaterial(tex) {
  // Decide once for the material's lifetime. Budget changes while playing
  // must not cause another terrain program to compile. Keep a low-tier A/B URL.
  const compact = G.renderTier === 'low' &&
    new URLSearchParams(globalThis.location?.search).get('terrainShader') !== 'reference';
  const common = terrainGLSL(compact);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const tint = LAYERS.map((l) => new THREE.Vector4(l.tint[0], l.tint[1], l.tint[2], l.fx === 1 ? 0.6 : 1.0));
  const par = LAYERS.map((l) => new THREE.Vector4(l.tile, l.rough, l.metal, l.fx));
  if (planet.wild && !terrainU.uTrail) {
    if(planet.pioneer) stamps=new Uint8Array(patch*patch*4).fill(255);
    const road=planet.pioneer ? new THREE.DataTexture(stamps,patch,patch) :
      new THREE.DataTexture(roadDistance,W,W,THREE.RedFormat);
    road.wrapS=road.wrapT=THREE.RepeatWrapping;
    road.minFilter=road.magFilter=THREE.LinearFilter;
    road.needsUpdate=true;
    terrainU.uTrail={value:road};
  }
  mat.userData.windRelief = terrainU.uWindRelief;
  mat.userData.tint = tint; // debug and tuning access
  return curveMaterial(mat, (shader) => {
    Object.assign(shader.uniforms, { tAlb: { value: tex.alb }, tNrh: { value: tex.nrh }, uTint: { value: tint }, uPar: { value: par } }, terrainU);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 aMat;
attribute vec3 aLit;
flat out vec3 vMat; varying vec3 vBary; varying vec3 vWPos; varying vec3 vWNor; varying vec3 vLit;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNor = normal; vMat = aMat; vLit = aLit;
int tk = gl_VertexID % 3; vBary = vec3(tk == 0 ? 1.0 : 0.0, tk == 1 ? 1.0 : 0.0, tk == 2 ? 1.0 : 0.0);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + common)
      .replace('#include <map_fragment>', 'TOut T = tBlend();\ndiffuseColor.rgb = T.alb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = T.rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = T.metal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(T.n, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += T.emis + diffuseColor.rgb * uBlockLight * pow(clamp(vLit.y, 0.0, 1.0), 1.7) * 1.4;
float tr = uTgt.w > 0.5 ? length(vWPos - uTgt.xyz) : 99.0;
if (tr < 1.0) {
  // Tint the selected voxel, with a high-contrast rim where the cell meets the terrain.
  vec3 box = abs(vWPos - uTgt.xyz);
  float extent = max(max(box.x, box.y), box.z);
  float rim = 1.0 - smoothstep(0.012, 0.032, abs(extent - 0.505));
  totalEmissiveRadiance += vec3(1.0, .68, .32) * rim * .48;
  float focus = 1.0 - smoothstep(0.38, 0.88, tr);
  diffuseColor.rgb *= 1.0 + 0.38 * focus;
  totalEmissiveRadiance += vec3(0.105, 0.064, 0.035) * focus;
  // drilling: molten cracks spread outwards from the drill point as progress grows
  // the surface sits ~0.5 from the cell centre, so spread is measured from there
  float sr = max(0.0, tr - 0.45);
  float reach = 0.06 + 0.34 * uTgtProg;
  float inside = (1.0 - smoothstep(reach * 0.55, reach, sr)) * step(0.001, uTgtProg);
  float cracks = inside > 0.0 ? smoothstep(0.9 - 0.14 * uTgtProg, 0.97, tRidge(vWPos, 0.35)) : 0.0;
  float core = 1.0 - smoothstep(0.0, 0.06 + 0.16 * uTgtProg, sr);
  float flick = 0.75 + 0.25 * sin(uTime * 31.0);
  diffuseColor.rgb *= 1.0 - 0.55 * cracks * inside;
  totalEmissiveRadiance += vec3(2.8, 0.95, 0.25) * (cracks * inside * 1.4 + core * uTgtProg * 0.9) * flick;
}`)
      .replace('#include <lights_fragment_end>', `{
  float caveK = mix(uSkyMin, 1.0, sqrt(clamp(vLit.x, 0.0, 1.0)));
  irradiance *= caveK * vLit.z;
  #if defined( RE_IndirectSpecular )
  iblIrradiance *= caveK * vLit.z; radiance *= caveK * mix(0.4, 1.0, vLit.z);
  #endif
}
#include <lights_fragment_end>`);
    if (W > 288) {
      // Retain slope and stratum contrast where several ridges meet the haze.
      shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', `#ifdef USE_FOG
        float aerial = smoothstep(fogNear, fogFar, vFogDepth);
        float aspect = dot(normalize(vWNor),vec3(.42,.75,-.51));
        vec3 distant = fogColor * ( .78 + .18*aspect + .035*sin(1.34*vWPos.y) );
        float veil = smoothstep(48.,92.,fogFar) * smoothstep(35.,85.,vFogDepth);
        ${planet.wild ? `
        float backlit = .5 + .5*aspect;
        vec3 tint = clamp(gl_FragColor.rgb,vec3(.03),vec3(.88));
        distant = fogColor * (.54+.34*backlit+.04*sin(1.34*vWPos.y))
                  + tint * (.23 + .16*backlit);
        ${planet.pioneer?`
        float clearAir=smoothstep(46.,90.,fogFar);
        float dust=1.-smoothstep(65.,111.,vFogDepth);
        aerial*=1.-clearAir*(.46*dust+.1)*smoothstep(16.,55.,vFogDepth);
        distant=mix(distant,distant*vec3(.92,.89,.88)+.16*tint,clearAir);`:
        'aerial *= 1. - .32 * veil * (1.-smoothstep(70.,112.,vFogDepth));'}` : ''}
        gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor,distant,veil), aerial);
      #endif`);
    }
  }, compact ? 'terrain-pbr-wind-strata-impact-moss-loop' : 'terrain-pbr-wind-strata-impact-moss');
}
