// Water plane that rises as the planet is terraformed (lakes fill craters and the canyon).
import * as THREE from 'three';
import { CURVE_VERT, curveU } from './curve.js';
import { W, CS, NC, DETAIL_SPAN, wdelta } from '../core/constants.js';
import { mulberry32 } from '../core/noise.js';
import { G } from '../core/state.js';
import { WaterWake } from './water-wake.js';
import { waterline } from './regions.js';
import { WATER_OFFSET } from '../game/immersion.js';

// A small tile of slopes. Mip filtering calms the short ripples at grazing angles.
function rippleMap() {
  const size = 128, random = mulberry32(3207);
  const h = Float32Array.from({ length: size * size }, () => random());
  const slopes = new Uint8Array(size * size * 2);
  for (let i = 0; i < h.length; i++) {
    const x = i % size, row = i - x;
    // A wrapped Sobel gradient joins neighbouring crests before mip filtering.
    const left = (x + size - 1) % size, right = (x + 1) % size;
    const up = (row + h.length - size) % h.length, down = (row + size) % h.length;
    const a = h[down + right] - h[up + left], b = h[up + right] - h[down + left];
    const dx = (2 * (h[row + right] - h[row + left]) + a + b) * .25;
    const dz = (2 * (h[down + x] - h[up + x]) + a - b) * .25;
    slopes[2*i] = Math.round((dx + 1) * 127.5);
    slopes[2*i+1] = Math.round((dz + 1) * 127.5);
  }
  const map = new THREE.DataTexture(slopes, size, size, THREE.RGFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

const vert = /* glsl */`
${CURVE_VERT}
varying vec3 vW; varying float vFog;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  // Keep horizontal interpolation local, even after a long trip around the planet.
  vW = vec3(position.x,wp.y,position.z);
  wp = curveWorld(wp);
  vec4 mv = viewMatrix * wp;
  vFog = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const frag = /* glsl */`
uniform float uTime, uFogNear, uFogFar, uDay, uStorm;
uniform vec4 uTile, uWake;
uniform vec3 uSunDir, uZen, uHor, uFogColor, uSunCol;
uniform highp sampler2D uBed, uRipples, uWakeMap;
varying vec3 vW; varying float vFog;
const float span = ${W}.0;
float bed(vec2 p){ return texture2D(uBed, p / span).r * 255.; }
// The bed spans the planet. Repeat the waves at the same metre scale when
// the planet expands. Each matrix has integer turns across a full tile.
vec3 wind(vec2 p){
  vec2 uv = p / ${DETAIL_SPAN}.0;
  vec2 a = mat2(4.,-1.,1.,2.) * uv - uTime * vec2(.020,.001);
  vec2 b = mat2(16.,1.,3.,-8.) * uv - uTime * vec2(.045,.004);
  vec2 swell = texture2D(uRipples,a).rg - .5;
  vec2 chop = texture2D(uRipples,b + swell*.008).rg - .5;
  vec2 tide = sin(mat2(36.,57.,13.,-22.) * (uv*6.2831853) + 2.*swell - uTime * vec2(1.4,1.97));
  vec2 slope = swell*vec2(.30,.19) + chop*vec2(.21,.13) + tide*vec2(.024,.014);
  return vec3(slope, dot(tide,vec2(.10,.06))) * (1. + .56*uStorm);
}
void main(){
  vec2 p = vW.xz + uTile.xy;
  vec3 wave = wind(p);
  // Sample both sides of the bank. Flat, flooded shelves should stay foam-free.
  vec2 dx = vec2(.42,0.);
  vec4 floorY = vec4(bed(p-dx), bed(p+dx), bed(p-dx.yx), bed(p+dx.yx));
  vec2 grade = floorY.yw - floorY.xz;
  float bank = smoothstep(.01,.47,dot(grade,grade));
  float depth = vW.y - dot(floorY,vec4(.25));
  // Inside a tunnel the height map samples the roof. Leave shallow banks
  // alone and let the depth buffer hide water occluded by solid rock.
  float roofCover = smoothstep(.35,1.35,-depth);
  vec2 slope = wave.xy * mix(.53,1.,smoothstep(.0,1.1,depth));
  // The same travelling crests reach each stretch of shore at different times.
  float runup = depth - .15 - wave.z - .72*wave.x;
  float foam = bank * (1. - smoothstep(.025,.26,abs(runup))) * smoothstep(-.025,.12,wave.y+wave.x+.36*wave.z);
  // The moving contact only disturbs local normals and breaking crests.
  if (uWake.w > 0.) {
    vec2 local = (vW.xz-uWake.xy)*uWake.z;
    if (max(abs(local.x),abs(local.y)) < .5) {
      vec4 motion = texture2D(uWakeMap,.5+local+wave.xy*.14);
      if (motion.a > .025) {
        vec3 wake = motion.rgb - 128./255.;
        float wet = uWake.w * smoothstep(.0,.15,depth);
        vec2 bubbles = textureLod(uRipples,p*.25+wave.xy*.12,max(0.,.12*vFog-.62)).rg - .5;
        slope += wet * (1.19*wake.xy + .62*motion.a*bubbles);
        float crest = wake.z + 1.6*wave.x + wave.y + 1.45*bubbles.x + bubbles.y;
        foam = max(foam, .85*wet*smoothstep(.11,.74,motion.a)*smoothstep(.03,.28,crest));
      }
    }
  }
  vec3 n = normalize(vec3(slope.x,1.,slope.y));
  vec3 toEye = vec3(uTile.z,cameraPosition.y,uTile.w) - vW;
  vec3 v = toEye / max(.001,length(toEye));
  float facing = min(1.,abs(dot(n,v)));
  float fres = .028 + .95 * pow(max(1. - facing,0.), 5.);
  vec3 r = reflect(-v, n);
  // Estimate how much reflected sky is obscured by nearby crater walls.
  float rise = max(.0,r.y);
  float wall = max(bed(p + r.xz*5.) - 5.*rise, bed(p + r.xz*13.) - 13.*rise);
  float shelter = smoothstep(-1.,3.,wall - vW.y);
  vec3 sky = mix(uHor,uZen,smoothstep(.0,.66,rise));
  vec3 reflection = mix(.84*sky,vec3(.10,.074,.061),.93*shelter);
  // Let the existing wet terrain carry the colour right up to the waterline.
  // A longer path through the pool softens the bottom seen at a grazing angle.
  float path = max(depth,0.) * (1.38 - .38*facing);
  float through = 1. / (1. + path*(.44 + .32*path));
  vec3 water = mix(vec3(.039,.105,.123),vec3(.136,.238,.197),through);
  water *= (1. - .28*shelter) * (1. + .36*wave.z);
  vec3 col = mix(water,reflection,fres) * (1. - .37*uStorm);
  float shine = clamp(dot(r,uSunDir),0.,1.);
  col += uSunCol * (1. - shelter) * (.36*pow(shine,54.) + 4.6*pow(shine,780.));
  col = mix(col,vec3(.71,.77,.70),.44*foam);
  float opacity = mix(.99 - .89*through,.97,max(fres,foam));
  // Fade the reflective edge where the relaxed terrain crosses a steep bank.
  opacity *= 1. - .78*bank*(1. - smoothstep(-.1,.35,depth));
  // Match the lens transition in main. Below water the sky is visible
  // within Snell's window, surrounded by the reflection of the lake bed.
  float lensDepth = vW.y - cameraPosition.y;
  if (lensDepth > -.06) {
    float submerged = smoothstep(-.06,.15,lensDepth);
    float window = smoothstep(.59,.73,facing);
    float haze = clamp(.048*lensDepth,0.,.45);
    vec3 underside = mix(water*(.55+.58*facing),vec3(.108,.228,.209),window);
    col = mix(col,underside*(1. - .65*haze),submerged);
    opacity = mix(opacity,.98 - (.84 - haze)*window,submerged);
  }
  col = mix(vec3(.007,.023,.046) + .05*col,col,uDay);
  vec3 underground = vec3(.026,.116,.152)*(.76 + .24*uDay + .35*wave.z);
  col = mix(col,underground + fres*vec3(.038,.089,.095),.78*roofCover);
  opacity = max(opacity,roofCover*(.57 + .24*fres));
  float f = smoothstep(uFogNear, uFogFar, vFog);
  col = mix(col, uFogColor, f);
  gl_FragColor = vec4(col, opacity);
}`;

function scanBed(world, heights, x0, z0, size) {
  let changed = false;
  for (let z = z0; z < z0 + size; z++) for (let x = x0; x < x0 + size; x++) {
    const index = z * W + x, y = world.floorY(x, z) + 1;
    if (heights[index] === y) continue;
    heights[index] = y;
    changed = true;
  }
  return changed;
}

export class Water {
  constructor(scene) {
    const bed = new THREE.DataTexture(new Uint8Array(W * W), W, W, THREE.RedFormat);
    bed.wrapS = bed.wrapT = THREE.RepeatWrapping;
    bed.minFilter = bed.magFilter = THREE.LinearFilter;
    this.wake = new WaterWake();
    this.u = {
      uWake: { value: this.wake.tile }, uWakeMap: { value: this.wake.map },
      uBed: { value: bed }, uRipples: { value: rippleMap() }, uStorm: { value: 0 }, uTile: { value: new THREE.Vector4() },
      uCurve: curveU.uCurve, uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3() }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() },
      uFogColor: { value: new THREE.Color() }, uFogNear: { value: 40 }, uFogFar: { value: 150 }, uDay: { value: 1 }, uSunCol: { value: new THREE.Color(1, 0.9, 0.7) },
    };
    const g = new THREE.PlaneGeometry(300, 300, 60, 60); g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    this.level = -10; this.target = -10;
    scene.add(this.mesh);
  }

  // Runs before chunks.flush, so both single edits and setRaw batches are visible.
  // Store solid column heights, independent of the continuously rising water level.
  updateBed(world) {
    if (!world || (this.bedWorld === world && (!world.dirty.size ||
        (world.editVersion != null && this.bedVersion === world.editVersion)))) return;
    const texture = this.u.uBed.value, heights = texture.image.data;
    let changed = false;
    if (this.bedWorld !== world) changed = scanBed(world, heights, 0, 0, W);
    else for (const key of world.dirty) {
      const x0 = (key % NC) * CS, z0 = Math.floor(key / NC) * CS;
      if (scanBed(world, heights, x0, z0, CS)) changed = true;
    }
    if (changed) texture.needsUpdate = true;
    this.bedWorld = world;
    this.bedVersion = world.editVersion;
  }

  update(dt, t, cam, sky) {
    this.level += (this.target - this.level) * Math.min(1, dt * 0.25);
    this.mesh.visible = this.level > 2;
    waterline.value = this.level - WATER_OFFSET;
    const x = Math.round(cam.position.x), z = Math.round(cam.position.z);
    this.mesh.position.set(x, waterline.value, z);
    if (this.mesh.visible) {
      // Wrapped tile centre and the camera's sub-metre offset from that centre.
      this.u.uTile.value.set(wdelta(x,0), wdelta(z,0), cam.position.x-x, cam.position.z-z);
      this.updateBed(G.world);
    } else this.bedWorld = null;
    if (this.mesh.visible && G.mode === 'play') this.wake.update(dt, waterline.value, cam.position, G.player, G.expedition);
    else this.wake.clear();
    const u = this.u; u.uTime.value = t; u.uSunDir.value.copy(sky.sunDir); u.uZen.value.copy(sky.u.uZen.value); u.uHor.value.copy(sky.u.uHor.value);
    u.uStorm.value = G.env.storm;
    const light = THREE.MathUtils.smoothstep(sky.sunDir.y, 0, .15) * (1 - G.env.storm) * (1 - sky.u.uRain.value);
    u.uSunCol.value.copy(sky.sun.color).multiplyScalar(light);
    u.uFogColor.value.copy(sky.fogColor); u.uFogNear.value = sky.scene.fog.near; u.uFogFar.value = sky.scene.fog.far; u.uDay.value = sky.dayAmt;
  }
}
