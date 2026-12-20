// The terrain reflection scene contains air, ground and solar haze, without
// the tiny sun core or stars. A smaller probe is enough on the low profile.
import * as T from 'three';
import { G } from '../core/state.js';

const SIZE = 128, LAST = 5, TAPS = 48;
const options = {
  colorSpace:T.LinearSRGBColorSpace,
  minFilter:T.LinearMipmapLinearFilter, depthBuffer:false,
};

// V = N. Importance-sample the visible half of the GGX reflection lobe,
// precomputing the tangent space directions, projected area and source LOD.
// Sampling the matching solid angle keeps bright, narrow highlights stable.
function weights(level, samples) {
  const r = T.PMREMGenerator.lodToRoughness(level,LAST), a2 = r**4;
  const table = [];
  for (let i = 0; i < samples; i++) {
    const u = (i+.5)/(samples*(1+a2)), phi = i*2.399963229728653;
    const d = 1 - u + a2*u;
    const z = 2*(1-u)/d - 1, h = Math.sqrt(Math.max(0,1-z*z));
    const lod = Math.max(0,.5*Math.log2(6*SIZE*SIZE*a2/(samples*(1+a2)*d*d)));
    table.push(new T.Vector4(h*Math.cos(phi),h*Math.sin(phi),z,lod));
  }
  // Three uploads the complete uniform array. Unused slots share one
  // vector and the shader stops at the active sample count.
  while (table.length < TAPS) table.push(table[0]);
  return table;
}

const vertexShader = /* glsl */`
varying vec3 dir;
void main() {
  dir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`;
const fragmentShader = /* glsl */`
varying vec3 dir;
uniform samplerCube source;
uniform vec4 tap[TAPS];
uniform int sampleCount;
uniform bool sharp;
void main() {
  vec3 n=normalize(dir);
  if (sharp) {
    gl_FragColor=textureLod(source,n,0.);
    return;
  }
  // Orthonormal frame with no singularity near the poles.
  float s = n.z < 0. ? -1. : 1.;
  float a = -1./(s+n.z), b=n.x*n.y*a;
  vec3 x=vec3(1.+s*n.x*n.x*a,s*b,-s*n.x);
  vec3 y=vec3(b,s+n.y*n.y*a,-n.y);
  mat3 basis = mat3(x,y,n);
  vec4 light=vec4(0.);
  for(int i=0;i<sampleCount;i++){
    vec4 v=tap[i];
    light += vec4(textureLod(source,basis*v.xyz,v.w).rgb,1.)*v.z;
  }
  gl_FragColor=vec4(light.rgb/max(.001,light.a),1.);
}`;

export class SurfaceProbe {
  constructor(low=false) {
    // Keep the prewarmed cube layout and choose a coarser source mip
    // for the wider solid angle covered by each low-tier sample.
    this.tables = new Map();
    const type = G.renderBudget?.hdr === false ? T.UnsignedByteType : T.HalfFloatType;
    this.source = new T.WebGLCubeRenderTarget(SIZE,{...options,type,generateMipmaps:true});
    this.out = new T.WebGLCubeRenderTarget(SIZE,{...options,type,generateMipmaps:false});
    const texture = this.out.texture;
    texture.isPMREMTexture = true;
    for (let level=0; level<=LAST; level++) {
      const width=SIZE>>level;
      texture.mipmaps.push({width,height:width});
    }
    this.eye = new T.CubeCamera(.1,200,this.source);
    this.filter = new T.CubeCamera(.1,10,this.out);
    this.scene = new T.Scene();
    this.uniforms = { source:{value:this.source.texture}, sharp:{value:true}, tap:{value:null}, sampleCount:{value:0} };
    this.setLow(low);
    this.box = new T.Mesh(new T.BoxGeometry(2,2,2), new T.ShaderMaterial({
      uniforms:this.uniforms, vertexShader, fragmentShader, defines:{TAPS},
      side:T.BackSide, depthWrite:false, depthTest:false, toneMapped:false,
    }));
    this.scene.add(this.box);
  }
  setLow(low) {
    const n = low ? 12 : TAPS;
    if (this.uniforms.sampleCount.value === n) return;
    if (!this.tables.has(n)) this.tables.set(n,Array.from({length:LAST},(_,i)=>weights(i+1,n)));
    this.taps = this.tables.get(n);
    this.uniforms.tap.value = this.taps[0];
    this.uniforms.sampleCount.value = n;
  }
  update(renderer, sky) {
    // Flight prewarms the same program, sometimes on a different tier.
    // Read the ground tier at capture time, including automatic changes.
    this.setLow(G.renderTier === 'low');
    const oldTarget = renderer.getRenderTarget(), oldFace = renderer.getActiveCubeFace();
    const oldLevel = renderer.getActiveMipmapLevel(), xr = renderer.xr.enabled;
    try {
      this.eye.update(renderer,sky);
      for (let level=0; level<=LAST; level++) {
        this.filter.activeMipmapLevel = level;
        this.uniforms.sharp.value = level===0;
        this.uniforms.tap.value = this.taps[Math.max(0,level-1)];
        this.out.viewport.set(0,0,SIZE>>level,SIZE>>level);
        this.filter.update(renderer,this.scene);
      }
    } finally {
      this.out.viewport.set(0,0,SIZE,SIZE);
      renderer.xr.enabled = xr;
      renderer.setRenderTarget(oldTarget,oldFace,oldLevel);
    }
    return this.out;
  }
  dispose() {
    this.source.dispose(); this.out.dispose();
    this.box.material.dispose(); this.box.geometry.dispose();
  }
}
