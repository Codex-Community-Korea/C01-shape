// One quad follows a drop through flight and contact. Keep its world position
// fixed through camera turns, and sample the same roofs and soil as the pilot.
import * as T from 'three';
import { near, surfaceCoord, wdelta, wrapf } from '../core/constants.js';
import { mulberry32 } from '../core/noise.js';
import { B } from '../data/blocks.js';
import { TERRAIN } from '../world/smooth.js';
import { buildingContact } from '../game/contact-grid.js';
import { groundContact } from '../game/ground-contact.js';
import { WATER_OFFSET } from '../game/immersion.js';
import { CURVE_VERT, curveU } from './curve.js';
import { uploadParticleRange } from './particle-upload.js';

const CAP = 2048, FALL = -1, SPLASH = .17, RIPPLE = .36;

const vertexShader = /* glsl */ `
${CURVE_VERT}
attribute vec4 drop;
attribute float seed;
uniform float wind, reach, strength, uDay;
uniform vec3 uSunDir;
varying vec2 q;
varying vec3 tint;
varying float alpha, age, variation;
void main(){
  q=position.xy;
  age=drop.w;
  variation=seed;
  vec3 p=drop.xyz;
  vec3 ray=p-cameraPosition;
  float d=length(ray);
  float glint=smoothstep(.52,1.,dot(ray/max(.01,d),uSunDir));
  tint=mix(vec3(.09,.16,.24),vec3(.69,.83,.94),uDay);
  tint+=vec3(.43,.31,.17)*glint*uDay;
  alpha=strength*smoothstep(.7,2.1,d)*(1.-smoothstep(.72*reach,reach,d));
  vec4 view=viewMatrix*curveWorld(vec4(p,1.));
  if(age<0.){
    // A short exposure along the actual wind vector. Anchor the bright head
    // at the simulated point so the trail always ends above the surface.
    vec3 tail=vec3(-wind,17.+7.*seed,-.22*wind)*(.016+.012*seed);
    vec4 end=viewMatrix*curveWorld(vec4(p+tail,1.));
    vec2 axis=view.xy*end.z-end.xy*view.z;
    vec2 side=vec2(axis.y,-axis.x)/max(.012,length(axis));
    view=mix(view,end,q.y*.5+.5);
    view.xy+=q.x*side*(.009+.005*seed+.0011*d);
    alpha*=.22+.17*seed+.08*glint;
  }else if(age<1.){
    // Three ejected beads share a small billboard at the point of contact.
    view.xy+=vec2(q.x*.174,(q.y+1.)*.085)*(.68+.45*seed);
    alpha*=.62*(1.-smoothstep(.24,1.,age));
  }else{
    // Real horizontal geometry foreshortens at the waterline.
    float t=age-1.;
    p.xz+=vec2(q.x,-q.y)*(.06+(.22+.09*seed)*t*(1.5-.5*t));
    view=viewMatrix*curveWorld(vec4(p,1.));
    alpha*=.47*(1.-smoothstep(.06,1.,t));
  }
  gl_Position=projectionMatrix*view;
}`;

const fragmentShader = /* glsl */ `
varying vec2 q;
varying vec3 tint;
varying float alpha, age, variation;
void main(){
  float a=alpha;
  if(age<0.){
    float u=q.y*.5+.5;
    a*=(1.-smoothstep(.03,1.,abs(q.x)))*smoothstep(0.,.12,u)*(1.-u*u);
  }else if(age<1.){
    float t=age;
    vec2 p=vec2(q.x,(q.y+1.)*.5);
    float h=t*(1.-t);
    vec2 a1=p-vec2(-.79*t,2.25*h);
    vec2 a2=p-vec2(.69*t,3.1*h);
    vec2 a3=p-vec2((variation-.5)*.58*t,3.6*h);
    float d=min(dot(a1,a1),min(dot(a2,a2),dot(a3,a3)));
    a*=1.-smoothstep(.001,.022,d);
  }else{
    // Broken facets catch the sky at different angles. Avoid closed white
    // circles and fade out before the wave becomes a subpixel line.
    float t=age-1.;
    float r=length(q);
    float arc=sin(8.*q.x+5.*q.y+variation*43.)+.45*sin(13.*q.y-3.*q.x);
    float w=.09+.09*(1.-t)+min(.16,.45*fwidth(r));
    a*=(1.-smoothstep(.0,w,abs(r-.75)))*(.23+.77*smoothstep(-.58,.42,arc));
    a+=alpha*.83*(1.-smoothstep(.0,.25,t))*(1.-smoothstep(.0,.45,r));
  }
  if(a<.004)discard;
  gl_FragColor=vec4(tint,a);
}`;

// The greenhouse glass and its supports are sampled by ContactGrid. Only
// the more transparent lab dome needs a separate rain intersection.
const labDomes = new WeakMap();
function roofY(b, x, z) {
  const dx = wdelta(x,b.cx), dz = wdelta(z,b.cz);
  if (Math.abs(dx) > b.w/2+1.6 || Math.abs(dz) > b.d/2+1.6) return -Infinity;
  let y = buildingContact(b,x,z,.014,-Infinity,Infinity,true);
  if (b.type === 'lab') {
    if (!labDomes.has(b)) labDomes.set(b, b.model.group.getObjectByName('glass-dome'));
    const dome = labDomes.get(b);
    if (dome) {
      const u = (b.rot%2 ? dz : dx) / dome.scale.x, v = (b.rot%2 ? dx : dz) / dome.scale.z;
      const cap = 1-u*u-v*v;
      if (cap > 0) y = Math.max(y, b.y+(dome.position.y+dome.scale.y*Math.sqrt(cap))*b.model.group.scale.y);
    }
  }
  return y;
}

export class Rain {
  constructor(scene, sky) {
    this.random = mulberry32(7831);
    this.drops = new Float32Array(CAP*5);
    this.roofs = [];
    this.clip = new T.Matrix4();
    this.frustum = new T.Frustum();
    this.bounds = new T.Sphere();
    this.last = new T.Vector3();
    this.active = false;
    this.count = this.credit = this.time = 0;
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
    geometry.setIndex([0,1,2,1,3,2]);
    this.drop = new T.InstancedBufferAttribute(new Float32Array(CAP*4),4).setUsage(T.DynamicDrawUsage);
    this.seed = new T.InstancedBufferAttribute(new Float32Array(CAP),1).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('drop', this.drop);
    geometry.setAttribute('seed', this.seed);
    const {uDay,uSunDir} = sky.u;
    this.u = {uDay,uSunDir,...curveU,wind:{value:0},reach:{value:0},strength:{value:0}};
    this.mesh = new T.Mesh(geometry, new T.ShaderMaterial({uniforms:this.u, vertexShader, fragmentShader,
      transparent:true, depthWrite:false}));
    this.mesh.name = 'Rain and surface impacts';
    geometry.instanceCount = 0;
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = 4;
    scene.add(this.mesh);
  }

  // Only pay for smoothed triangle contact in the last metre of descent.
  contact(world, x, y, z, water) {
    let h = world.groundY(x,z);
    if (y > h+1.9 && y > this.top) return water;
    let roof = -Infinity;
    if (y <= this.top) for (const b of this.roofs) roof = Math.max(roof,roofY(b,x,z));
    if (y > h+1.9 || water > h+1.9 || roof > h+1.9) return Math.max(roof,water);
    const ix = Math.floor(x), iz = Math.floor(z);
    let id = world.get(ix,h,iz);
    // Building reservations are solid boxes, often much taller or wider
    // than the visible roof. Behind them is the plinth or the original soil.
    while (h > 0 && (id === B.BARRIER || id === B.AIR)) id = world.get(ix,--h,iz);
    const soil = TERRAIN[id] ? groundContact(world,x,h+1.8,z) : h+1;
    return Math.max(roof,water,soil ?? h+1);
  }

  update(dt, state) {
    const {env,sky,camera,world,renderTier} = state;
    const p = camera.position, level = state.water.level;
    const water = level > 2 ? level-WATER_OFFSET : -Infinity;
    if (!(env.rain>0) || p.y<=water || sky.u.uEntry.value>.01) {
      this.active = this.mesh.visible = false;
      this.mesh.geometry.instanceCount = 0;
      this.count = this.time = this.credit = 0;
      this.roofs.length = 0;
      return;
    }
    const low = renderTier === 'low', reach = low ? 12 : 17;
    const rate = low ? 390 : renderTier === 'high' ? 1370 : 970;
    const fresh = !this.active || Math.abs(wdelta(p.x,this.last.x))>reach ||
      Math.abs(wdelta(p.z,this.last.z))>reach || Math.abs(p.y-this.last.y)>reach;
    if (fresh) this.count = this.credit = 0;
    this.last.copy(p);
    this.active = true;
    camera.updateWorldMatrix(true,false);
    this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.clip,camera.coordinateSystem,camera.reversedDepth);
    this.roofs.length = 0;
    this.top = -Infinity;
    if (world.contacts) for (const b of world.contacts) {
      if (b.hidden || !b.contact || Math.abs(wdelta(p.x,b.cx)) > reach+b.w/2+4 ||
          Math.abs(wdelta(p.z,b.cz)) > reach+b.d/2+4) continue;
      this.roofs.push(b);
      this.top = Math.max(this.top,b.y+Math.max(b.contact.top,b.def?.h??0)*b.model.group.scale.y);
    }
    const t = this.time, random = this.random, data = this.drops;
    const wind = this.u.wind.value = 3.15+.8*Math.sin(t*.94)+.39*Math.sin(t*2.21)+2.7*(env.storm||0);
    this.u.reach.value = reach;
    this.u.strength.value = Math.min(1,env.rain*5);
    this.time += dt;
    this.credit += rate*env.rain*(fresh ? .66 : dt);
    const born = Math.floor(this.credit);
    this.credit -= born;
    const n = Math.min(CAP,this.count+born);
    let alive=0, shown=0;
    for (let i=0;i<n;i++) {
      const k=i*5;
      let x=data[k], y=data[k+1], z=data[k+2], age=data[k+3], seed=data[k+4];
      if (i>=this.count) {
        const angle=random()*Math.PI*2, r=reach*Math.sqrt(random());
        x=p.x+r*Math.cos(angle)-wind*.43;
        z=p.z+r*Math.sin(angle)-wind*.09;
        y=p.y+(fresh ? 15*random()-1 : 11+5*random());
        age=FALL;
        seed=random();
      }
      if (age===FALL) {
        x=wrapf(x+wind*dt);
        z=wrapf(z+.22*wind*dt);
        const prev=y;
        y-=(17+7*seed)*dt;
        if (y<p.y-reach) continue;
        const hit=this.contact(world,x,y,z,water);
        if (y<=hit) {
          // A cliff, shelter or camera cut can put a whole step below
          // the ceiling. Never teleport the splash through the roof.
          if (prev<hit-.04) continue;
          age=hit===water ? 1 : 0;
          y=hit;
        }
      } else if (age<1) {
        age+=dt/SPLASH;
        if (age>=1 || y<water) continue;
        if (world.dirty?.size && Math.abs(this.contact(world,x,y,z,water)-y)>.07) continue;
      } else {
        age+=dt/RIPPLE;
        if (age>=2 || !Number.isFinite(water)) continue;
        if ((world.dirty?.size || water<y-.0001) && this.contact(world,x,water,z,water)>water) continue;
        y=water;
      }
      const px=near(x,p.x), pz=near(z,p.z);
      const d2=(px-p.x)**2+(pz-p.z)**2;
      if (d2>(reach+4)**2) continue;
      const j=alive++*5;
      data[j]=x; data[j+1]=y; data[j+2]=z; data[j+3]=age; data[j+4]=seed;
      if (d2+(y-p.y)**2>=reach*reach) continue;
      // The whole curved streak, including a tail crossing a frame edge.
      this.bounds.center.set(px,y-curveU.uCurve.value*d2,pz);
      this.bounds.radius = age===FALL ? .83 : .45;
      if (!this.frustum.intersectsSphere(this.bounds)) continue;
      this.drop.setXYZW(shown,surfaceCoord(px),y+.012,surfaceCoord(pz),age);
      this.seed.setX(shown++,seed);
    }
    this.count=alive;
    this.mesh.geometry.instanceCount=shown;
    this.mesh.visible=shown>0;
    uploadParticleRange(this.drop,shown);
    uploadParticleRange(this.seed,shown);
  }
}
