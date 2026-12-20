import * as T from 'three';

// On every tier a small, dense umbra sits under each boot or wheel.
// Keep the wider penumbra separate so the whole footprint isn't a dark disk.
const textures = new Map();
function footprint(width,depth) {
  const rover = width>2;
  const key = width + '/' + depth;
  if (textures.has(key)) return textures.get(key);
  const n = 128, data = new Uint8Array(n*n*4);
  const lobe = (x,z) => Math.max(0, 1 - x*x - z*z) ** 2;
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    const u = (x+.5)/n*2-1, v = (y+.5)/n*2-1;
    const dx = Math.abs(u)*width*.5, dz = Math.abs(v)*depth*.5;
    let alpha;
    if (rover) {
      const wheel = lobe((dx-1.023)/.47, Math.min(dz,Math.abs(dz-1.1))/.54);
      const body = Math.max(0, 1-u**2-v**4)**2;
      alpha = .78*body + (1-.78*body)*wheel;
    } else {
      const boot = lobe((dx-.146)/.22,dz/.308);
      alpha = .55*lobe(u,v)+.62*boot;
    }
    const k=(y*n+x)*4;
    data[k]=data[k+1]=data[k+2]=255;
    data[k+3]=Math.round(Math.min(1,alpha)*255);
  }
  const map = new T.DataTexture(data,n,n);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate=true;
  textures.set(key,map);
  return map;
}

export function contactShadow(width,depth,opacity){
  const mesh=new T.Mesh(new T.PlaneGeometry(width,depth).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({map:footprint(width,depth),color:0x100907,transparent:true,opacity,
      depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  mesh.userData.noContact=true;
  mesh.position.y=.024;
  return mesh;
}

// Reuse GTAO's curved, opaque geometry buffer before tone mapping. Its
// metre-scale denoiser loses narrow contacts. Test a second, much shorter
// horizon in view space. Coplanar neighbours and distant edges cannot occlude.
const shader = /* glsl */`
uniform highp sampler2D tContactZ, tContactN;
uniform vec4 uContactCamera;
uniform vec2 uContactStep;
uniform float uContactWeight;
vec3 contactPoint(vec2 uv) {
  float z = texture2D(tContactZ, uv).r;
  float d = uContactCamera.x / (uContactCamera.y - z);
  return vec3((2. * uv - 1.) * uContactCamera.zw, -1.) * d;
}
float contactAt(vec2 uv) {
  vec3 p = contactPoint(uv);
  float depth = -p.z;
  if (depth > 30. || depth < .12) return 0.;
  vec3 normal = texture2D(tContactN, uv).xyz * 2. - 1.;
  vec2 px = uContactStep;
  float metres = 2. * depth * uContactCamera.w * px.y;
  float span = clamp(.16 / metres, 2., 23.);
  float sum = 0.;
  // A stable spiral, in pixel centres. No time-dependent dithering.
  vec2 ray = vec2(.904,.427);
  for (int i=0; i<14; i++) {
    float f = (float(i)+.5)/14.;
    vec2 q = uv + floor(.5 + ray * (1. + span * f*f)) * px;
    ray = mat2(-.73737,.67549,-.67549,-.73737) * ray;
    vec3 v = contactPoint(q) - p;
    float len = max(.0001, length(v));
    float horizon = (dot(normal,v) - max(.0025,.43*metres)) / len;
    sum += max(0.,horizon-.11) * (1. - smoothstep(.096,.32,len));
  }
  return min(.58, sum * .148) * (1. - smoothstep(12.,30.,depth));
}
`;

export function attachContact(output, gtao) {
  const view = new T.Vector4(), step = new T.Vector2(), weight = {value:0};
  Object.assign(output.uniforms, {
    tContactZ:{value:gtao.depthTexture}, tContactN:{value:gtao.normalTexture},
    uContactStep:{value:step}, uContactCamera:{value:view}, uContactWeight:weight,
  });
  output.material.fragmentShader = output.material.fragmentShader
    .replace('void main()', shader+'\nvoid main()')
    .replace('gl_FragColor = texture2D( tDiffuse, vUv );', `
      gl_FragColor = texture2D( tDiffuse, vUv );
      if (uContactWeight > 0.) {
        float occ = contactAt(vUv);
        float hot = max(gl_FragColor.r, max(gl_FragColor.g,gl_FragColor.b));
        gl_FragColor.rgb *= 1. - uContactWeight * occ * (1. - smoothstep(.8,3.,hot));
      }`);
  return (camera, fade) => {
    const {near,far,projectionMatrix:{elements:m}} = camera;
    step.set(1/gtao.width,1/gtao.height);
    view.set(near*far/(far-near),far/(far-near),1/m[0],1/m[5]);
    weight.value = gtao.enabled ? fade : 0;
  };
}

// Store shallow debris shadows in the landing site's local XZ plane, so
// even the slumped shoulder of the impact bed receives an unbroken print.
// Redraw only on remesh, touchdown, or excavation. One texel is 3.125 cm.
const RES = 512;
const bed = new Uint8Array(RES*RES);
export const impactShadow = new T.DataTexture(bed,RES,RES,T.RedFormat);
impactShadow.magFilter = impactShadow.minFilter = T.LinearFilter;
impactShadow.needsUpdate = true;

export function resetPrints() {
  bed.fill(0);
  impactShadow.needsUpdate = true;
}

export function printDebris(x,z,angle,rx,rz,density) {
  const scale=RES/16;
  const u=x*scale-.5, v=(z+8)*scale-.5;
  const r=Math.ceil(Math.max(rx,rz)*scale);
  const c=Math.cos(angle)/scale, s=Math.sin(angle)/scale;
  for(let j=Math.max(0,Math.ceil(v-r));j<=Math.min(RES-1,v+r);j++){
    for(let i=Math.max(0,Math.ceil(u-r));i<=Math.min(RES-1,u+r);i++){
      const a=((i-u)*c-(j-v)*s)/rx, b=((i-u)*s+(j-v)*c)/rz;
      const f=Math.max(0,1-a*a-b*b);
      const k=j*RES+i;
      bed[k]=Math.max(bed[k],Math.round(255*density*f*f));
    }
  }
}
