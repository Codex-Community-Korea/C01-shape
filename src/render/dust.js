import { Microclimate } from './microclimate.js';
import { Rain } from './rain.js';
import * as THREE from 'three';
import { G } from '../core/state.js';
import { CS, NC, clamp, near, wrapi, surfaceCoord } from '../core/constants.js';
import { hash2 } from '../core/noise.js';
import { geologyAt, waterline } from './regions.js';
import { surfaceY } from './scatter.js';
import { B } from '../data/blocks.js';
import { CURVE_VERT, curveU } from './curve.js';

const SOIL = new Set([B.REGOLITH, B.DARKSAND, B.SAND]);
const CELL = 8, RING = 6, SEGMENTS = 10, RANGE = 40;
const CROSSWIND = .22, SWAY = .32;
const COUNT = (2 * RING + 1) ** 2 * (SEGMENTS + 1) * 2;

// Each strip follows the soil profile along the prevailing wind. Only the
// density travels. No camera-facing sprites, extra depth pass or shadow map.
const vertexShader = /* glsl */ `
${CURVE_VERT}
attribute vec4 drift;
varying vec4 vDrift;
varying float vFade, vGlare;
uniform vec3 sun;
uniform float uWaterline;
void main() {
  vec3 ray = position - cameraPosition;
  float d = length(ray);
  vGlare = max(0., dot(ray / max(.001,d), sun));
  vFade = smoothstep(5., 11., d) * (1. - smoothstep(29., ${RANGE}., d));
  // Avoid edge-on lines and hard cuts where a strip crosses a cliff.
  float incidence = abs(dot(ray.xz, vec2(-.218,.976))) / max(.001,d);
  vFade *= smoothstep(.09,.38,incidence) * drift.w;
  // The sea keeps rising between strip rebuilds.
  vDrift = vec4(drift.xyz, position.y-uWaterline);
  gl_Position = projectionMatrix * viewMatrix * curveWorld(vec4(position,1.));
}`;
const fragmentShader = /* glsl */ `
varying vec4 vDrift;
varying float vFade, vGlare;
uniform float time, opacity, daylight, storm;
float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float field(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
             mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
void main() {
  if (vFade <= 0.) discard;
  float u=vDrift.x, h=vDrift.y, seed=vDrift.z;
  vec2 flow=vec2(u*3.8-time*(.38+.19*fract(seed)),h*2.4+seed);
  float gust=field(flow);
  float fine=field(flow*vec2(3.6,2.7)+vec2(-time*.19,3.*gust));
  float edge=smoothstep(0.,.22,min(u,1.-u));
  float height=.19+gust*.48+fine*.24;
  // Let the dense foot soften into the soil at contact.
  float column=smoothstep(-.035,.1,h)*(1.-smoothstep(.06,height,h));
  // Stronger gusts peel a thin, fast filament from the dense foot.
  float skirt=field(vec2(flow.x*2.6-time*.38,seed+fine*.47));
  column+=.56*skirt*smoothstep(-.03,.05,h)*(1.-smoothstep(.025,.23,h));
  float alpha=vFade*opacity*edge*column*smoothstep(.29,.79,.68*gust+.32*fine);
  alpha*=smoothstep(0.,.12,vDrift.w);
  if (alpha<.003) discard;
  vec3 light=mix(vec3(.58,.274,.152),vec3(1.,.63,.36),vGlare*vGlare);
  light=mix(light,vec3(.55,.29,.169),storm);
  gl_FragColor=vec4(mix(vec3(.061,.048,.079),light,daylight),alpha);
}`;

export class GroundDust {
  constructor(scene) {
    this.climate = new Microclimate(scene, G.sky);
    this.rain = new Rain(scene, G.sky);
    const geometry = new THREE.BufferGeometry();
    this.points = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3);
    this.drift = new THREE.BufferAttribute(new Float32Array(COUNT * 4), 4);
    this.indices = new THREE.BufferAttribute(new Uint16Array(COUNT * 3), 1);
    for (const attr of [this.points, this.drift, this.indices]) attr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.points);
    geometry.setAttribute('drift', this.drift);
    geometry.setIndex(this.indices);
    this.u = {
      uCurve: curveU.uCurve, uWaterline: waterline, sun: G.sky.u.uSunDir, daylight: G.sky.u.uDay,
      storm: G.sky.u.uStorm, time: G.sky.u.uTime, opacity: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader, fragmentShader, transparent: true,
      side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'Windblown regolith';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    scene.add(this.mesh);
    this.refresh = 0;
  }

  rebuild(world, camera, water) {
    let i = 0, k = 0;
    const tx = Math.floor(camera.x / CELL), tz = Math.floor(camera.z / CELL);
    const midX = (tx + .5) * CELL, midZ = (tz + .5) * CELL;
    const chunks = G.chunks?.world === world && G.scatter ? G.chunks.chunks : null;
    const nearby = [];
    this.tx = tx;
    this.tz = tz;
    for (let a = -RING; a <= RING; a++) for (let b = -RING; b <= RING; b++) {
      const x = wrapi((tx + a) * CELL), z = wrapi((tz + b) * CELL);
      const cx = near(x + CELL * hash2(x,z,1), camera.x);
      const cz = near(z + CELL * hash2(x,z,2), camera.z);
      const width = 8 + 7 * hash2(x,z,3), seed = 83 * hash2(x,z,4);
      // The camera can move anywhere in its cell before the next rebuild.
      const rx = width*.5, rz = rx*CROSSWIND + SWAY;
      const dx = Math.max(0, Math.abs(cx - midX) - CELL*.5 - rx);
      const dz = Math.max(0, Math.abs(cz - midZ) - CELL*.5 - rz);
      if (dx*dx + dz*dz > RANGE*RANGE) continue;
      const [dune, basin, , hive] = geologyAt(cx,cz);
      const height = (.65 + .95 * hash2(x,z,5)) * (1 + .38*dune - .28*basin);
      const density = 1 + .33*dune - .37*basin - .6*hive;
      // Reuse the terrain bins from the pebbles. Include a two-metre
      // overlap where smoothed triangles reach across a chunk boundary.
      nearby.length = 0;
      if (chunks) {
        const x0 = Math.floor((cx-rx-2)/CS), x1 = Math.floor((cx+rx+2)/CS);
        const z0 = Math.floor((cz-rz-2)/CS), z1 = Math.floor((cz+rz+2)/CS);
        for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
          const ox = ix*CS, oz = iz*CS;
          const geometry = chunks[wrapi(oz)/CS*NC + wrapi(ox)/CS]?.meshes.terrain?.geometry;
          if (geometry) nearby.push(G.scatter.surfaceChunk(geometry, ox, oz));
        }
      }
      let previous = null, connected = false;
      for (let j = 0; j <= SEGMENTS; j++) {
        const u = j / SEGMENTS, d = width * (u - .5);
        const px = surfaceCoord(cx + d), pz = surfaceCoord(cz + d * CROSSWIND + SWAY * Math.sin(6*u + seed));
        const ix = Math.floor(px), iz = Math.floor(pz), y = world.groundY(ix, iz);
        const soil = y + 1 > water && SOIL.has(world.get(ix,y,iz));
        const surface = soil && nearby.length ? surfaceY(nearby, px, pz, y + 1) : y + 1;
        const floor = Number.isFinite(surface) ? surface : y + 1;
        if (!soil || floor <= water) {
          previous = null;
          connected = false;
          continue;
        }
        this.points.setXYZ(i, px, floor - .17*height, pz);
        this.points.setXYZ(i+1, px, floor + height, pz);
        this.drift.setXYZW(i, u, -.17, seed, 0);
        this.drift.setXYZW(i+1, u, 1, seed, 0);
        const joins = previous !== null && Math.abs(y - previous) <= 1;
        if (joins) {
          if (connected) {
            this.drift.setW(i-2, density);
            this.drift.setW(i-1, density);
          }
          const idx = this.indices.array;
          idx[k++] = i-2; idx[k++] = i-1; idx[k++] = i;
          idx[k++] = i; idx[k++] = i-1; idx[k++] = i+1;
        }
        connected = joins;
        previous = y;
        i += 2;
      }
    }
    this.mesh.geometry.setDrawRange(0, k);
    for (const attr of [this.indices, this.points, this.drift]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, attr === this.indices ? k : i * attr.itemSize);
      attr.needsUpdate = true;
    }
  }

  update(dt, pool) {
    this.climate.update(dt, G);
    this.rain.update(dt, G);
    const { player, world, camera, env, water, sky } = G;
    const dry = (1 - clamp(env.terra / .6, 0, 1)) * (1 - env.rain);
    const open = dry > .01 && camera.position.y > water.level && sky.u.uEntry.value < .01;
    this.mesh.visible = open && G.renderTier !== 'low';
    if (this.mesh.visible) {
      this.u.opacity.value = dry * (.21 + .16 * env.storm);
      this.refresh -= dt;
      const p = camera.position;
      if (this.refresh <= 0 || this.tx !== Math.floor(p.x / CELL) || this.tz !== Math.floor(p.z / CELL)) {
        this.rebuild(world, p, water.level);
        this.refresh = .4;
      }
    } else this.refresh = 0;

    // Follow the existing footstep cadence without changing the suit controller.
    const step = player.stepT < this.lastStep;
    this.lastStep = player.stepT;
    if (!step || !open || G.mode !== 'play' || player.hidden || !player.body.grounded || player.speed <= 1) return;
    const { p, v } = player;
    const x = Math.floor(p.x), z = Math.floor(p.z), y = world.groundY(x,z);
    if (Math.abs(p.y - y - 1) > .55 || p.y <= water.level || !SOIL.has(world.get(x,y,z))) return;
    for (let i = 0; i < 3; i++) {
      pool.emit({
        x: p.x - v.x * .027, y: p.y + .05, z: p.z - v.z * .027,
        vx: .54 + i * .36 - .12 * v.x, vy: .37 + .14*i, vz: .16 - .12*v.z + (i-1)*.33,
        gravity: 1.68, drag: 1.3, life: .44 + .074*i, size: .12, size1: .48 + i*.15,
        color: [.37,.145,.071], color1: [.46,.233,.143], alpha: .22 * dry * (.22 + .78 * sky.dayAmt),
      });
    }
  }
}
