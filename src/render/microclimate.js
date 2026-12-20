// A single instance buffer for material lifted from exposed surfaces. Sample
// the live terrain, so mining, ice melt and flooding change the emitters.
import * as T from 'three';
import { surfaceCoord, near, wrapi, wdist } from '../core/constants.js';
import { hash2 } from '../core/noise.js';
import { FRONTIER } from '../world/frontier.js';
import { heightAt, SITES } from '../world/worldgen.js';
import { B } from '../data/blocks.js';
import { CURVE_VERT, curveU } from './curve.js';

const vertexShader = /* glsl */ `
${CURVE_VERT}
attribute vec4 source;
attribute vec2 variation;
uniform float uTime, uStorm, uTerra, rain, level;
varying vec2 coord;
varying float kind, seed, fade;
void main(){
  coord=position.xy;
  kind=source.w;
  vec3 p=source.xyz;
  if(kind>3.5 && kind<4.5) p.y=level;
  seed=variation.x;
  float v=variation.y;
  float t=uTime*.54;
  float phase=fract(seed+t*(.12+.10*v));
  float spin=6.283185*phase+seed;
  float d=distance(p,cameraPosition);
  fade=smoothstep(1.5,5.,d)*(1.-smoothstep(24.,36.,d))*(1.-.86*uStorm);
  vec2 size;
  if(kind<2.5){
    // Wind-blown ice, buoyant spores, or cooling cinders.
    float amplitude=kind<.5?3.:kind<1.5?6.:2.6;
    p.y+=amplitude*phase;
    p.xz+=kind<.5?vec2(phase*2.-1.,.23*sin(spin)):vec2(cos(spin),sin(spin))*.46;
    fade*=smoothstep(.01,.15,phase)*(1.-smoothstep(.68,1.,phase));
    fade*=.62+.38*cos(3.*spin+v*8.);
    size=vec2(.035+.106*v*v);
    if(kind<.5) size*=vec2(.86,1.42)*(1.-rain);
    if(kind>1.5) size*=vec2(.60,1.92)*(1.-rain);
    fade*=smoothstep(.85,2.4,length(p-cameraPosition));
  }else if(kind<5.5){
    // Low, sheared veils of vapour and warm updrafts.
    float breath=.5+.5*sin(t*.59+seed);
    p.xz+=vec2(1.2,.27)*sin(t*.39+seed);
    p.y+=.31+.48*breath;
    size=vec2(2.3+2.6*v,.44+.82*breath);
    fade*=.081+.14*breath;
    if(kind>3.5 && kind<4.5){ size.y*=.74; fade*=.66; }
    if(kind>4.5){ p.y+=.76; size*=vec2(.34,1.22); fade*=1.14*(1.-rain); }
  }else{
    // A slow passage of dust vortices over the dunes.
    p.xz+=vec2(1.,.22)*sin(seed+.22*t);
    size=vec2(3.72,4.2);
    p.y+=3.50;
    fade*=(.32+.68*smoothstep(.1,.72,.5+.5*sin(.32*t+seed)))*(1.-rain)*(1.-uTerra);
    fade*=smoothstep(4.,10.,d);
  }
  vec4 view=viewMatrix*curveWorld(vec4(p,1.));
  view.x+=size.x*coord.x;
  if(kind>5.5) view.xyz+=viewMatrix[1].xyz*size.y*coord.y;
  else view.y+=size.y*coord.y;
  gl_Position=projectionMatrix*view;
}`;

const fragmentShader = /* glsl */ `
varying vec2 coord;
varying float kind, seed, fade;
uniform float uDay,uTime;
float hash(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float field(vec2 p){
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
             mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
void main(){
  if(fade<.002)discard;
  vec2 q=coord;
  float t=uTime*.54;
  float alpha=fade;
  vec3 color;
  if(kind<2.5){
    float r=length(q);
    float glint=exp(-14.*min(abs(q.x),abs(q.y)));
    alpha*=.35*exp(-4.*r*r)+(1.-smoothstep(.11,.27,r))+.45*glint*(1.-smoothstep(.1,.94,r));
    if(kind<.5) color=vec3(1.7,3.6,5.)*(.11+.89*uDay);
    else if(kind<1.5) color=mix(vec3(1.92,.32,1.7),vec3(.19,1.86,2.3),step(.76,fract(seed)));
    else color=vec3(3.,.68,.1);
  }else if(kind<5.5){
    vec2 flow=q*vec2(3.,2.)+vec2(seed-.37*t,seed+.12*t);
    float f=field(flow);
    float stria=field(flow*vec2(3.,4.)+vec2(.29*t,1.3*f));
    alpha*=smoothstep(.19,.82,.76*f+.24*stria)*(1.-smoothstep(.03,1.,dot(q,q)));
    color=(kind<3.5 ? vec3(.46,.84,1.16) : kind<4.5 ? vec3(.38,.69,.83) : vec3(.34,.17,.12))*(.13+.87*uDay);
  }else{
    float h=q.y*.5+.5;
    float width=.088+.58*h*h+.23*exp(-9.*h);
    float axis=.16*h+.14*sin(h*7.+.57*t+seed)+.039*sin(h*16.+t);
    float x=(q.x-axis)/width;
    vec2 flow=vec2(x*1.35-1.9*t,seed+h*9.-.87*t+.85*x);
    float f=field(flow);
    float grit=field(flow*3.+f);
    // Corkscrews rise from a skirt of denser, ground-hugging sand.
    float band=.5+.5*sin(x*4.+h*48.-5.3*t+2.6*f);
    float skirt=(1.-smoothstep(.03,.21,h))*exp(-5.*q.x*q.x);
    float base=alpha*skirt*grit*.64*smoothstep(.01,.10,h);
    alpha*=smoothstep(0.,.13,h)*(1.-smoothstep(.35,1.,h))*(.68+.64*band);
    float spiral=sin(26.*h+2.4*x-t*3.7+grit);
    float sand=1.-smoothstep(.09,.74+.26*grit,abs(x));
    alpha*=sand*(.12+.49*f*f+.19*grit+.092*spiral);
    alpha+=base*.51;
    color=mix(vec3(.49,.25,.14),vec3(.79,.41,.20),f)*(.12+.88*uDay);
  }
  if(alpha<.003)discard;
  gl_FragColor=vec4(color,min(alpha,1.));
}`;

const RING=19, CELL=2;
const ICE=0, SPORE=1, EMBER=2, FROST=3, MIST=4, SMOKE=5, VORTEX=6;

export class Microclimate {
  constructor(scene, sky) {
    const capacity=(2*RING+1)**2*4+2+21+SITES.oldMeteors.length*9*4;
    const geometry=new T.InstancedBufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
    geometry.setIndex([0,1,2,1,3,2]);
    this.source=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
    this.variation=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('source',this.source);
    geometry.setAttribute('variation',this.variation);
    const {uDay,uTime,uStorm,uTerra}=sky.u;
    this.rain={value:0};
    this.level={value:-10};
    const material=new T.ShaderMaterial({uniforms:{uDay,uTime,uStorm,uTerra,rain:this.rain,level:this.level,...curveU},
      vertexShader, fragmentShader, transparent:true, depthWrite:false});
    this.mesh=new T.Mesh(geometry,material);
    this.mesh.name='Surface weather';
    this.mesh.frustumCulled=false;
    this.mesh.renderOrder=4;
    this.mesh.visible=false;
    scene.add(this.mesh);
    this.refresh=0;
    this.cavern=heightAt(SITES.cave.x, SITES.cave.z)-9;
  }
  rebuild(world, p, water) {
    let i=0;
    const emit=(x,y,z,kind,n,width=CELL)=>{
      const seed=hash2(x,z,n);
      this.source.setXYZW(i,near(surfaceCoord(x+width*hash2(x,z,n+1)),p.x),y,near(surfaceCoord(z+width*hash2(x,z,n+2)),p.z),kind);
      this.variation.setXY(i++,seed*103,hash2(x,z,n+3));
    };
    for(let a=-RING;a<=RING;a++)for(let b=-RING;b<=RING;b++){
      const x=wrapi((this.tx+a)*CELL),z=wrapi((this.tz+b)*CELL);
      const h=world.groundY(x,z);
      const top=world.get(x,h,z);
      if(h+1<water){
        if(hash2(x,z,9)<.21)emit(x,water,z,MIST,50);
      }else if(top===B.ICE){
        emit(x,h+1,z,FROST,70);
        for(let n=0;n<3;n++)emit(x,h+1,z,ICE,4*n+10);
      }else if(top===B.HIVE || top===B.CRYSTAL){
        for(let n=0;n<2;n++)emit(x,h+1,z,SPORE,4*n+24);
      }else if(this.cavern-2>water && wdist(x,z,SITES.cave.x,SITES.cave.z)<7 && world.get(x,this.cavern,z)===B.AIR){
        emit(x,this.cavern-2,z,SPORE,60);
      }
    }
    // The tiny, discontinuous meteorite outcrops need full resolution.
    for(const m of SITES.oldMeteors){
      if(wdist(p.x,p.z,m.x,m.z)>40)continue;
      for(let x=m.x-1;x<=m.x+1;x++)for(let z=m.z-1;z<=m.z+1;z++){
        const y=world.groundY(x,z);
        if(y+1<=water||world.get(x,y,z)!==B.METEORITE)continue;
        emit(x,y+1,z,SMOKE,55,1);
        for(let n=0;n<3;n++)emit(x,y+1,z,EMBER,4*n+32,1);
      }
    }
    for(const [dx,dz] of [[-10,-4],[0,-12]]){
      const x=SITES.dunes.x+dx,z=SITES.dunes.z+dz;
      if(wdist(p.x,p.z,x,z)>40)continue;
      const y=world.groundY(x,z);
      if(y+1>water)emit(x,y+1,z,VORTEX,80);
    }
    for (const site of FRONTIER) {
      if (site.id==='storm') {
        for (const [u,v] of [[-15,23],[29,11],[14,-24]]) {
          const x=site.x+u,z=site.z+v;
          if (wdist(p.x,p.z,x,z)<40) emit(x,world.groundY(x,z)+1,z,VORTEX,80);
        }
      }
      if (site.id==='volcano' && wdist(p.x,p.z,site.x+25,site.z-23)<55) {
        for (let k=0;k<9;k++) {
          const x=site.x+22+k%3*2,z=site.z-26+Math.floor(k/3)*2;
          const y=world.groundY(x,z)+1;
          if(y<=water) continue;
          emit(x,y,z,SMOKE,55,1);
          emit(x,y,z,EMBER,32,1);
        }
      }
    }
    this.mesh.geometry.instanceCount=i;
    if(!i)return;
    for(const attr of [this.source,this.variation]){
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,i*attr.itemSize);
      attr.needsUpdate=true;
    }
  }
  update(dt, state) {
    const {camera,water,env,sky,settings,world}=state;
    const p=camera.position;
    this.rain.value=env.rain??0;
    this.level.value=water.level-.12;
    if((state.renderTier??settings.quality)==='low'||sky.u.uEntry.value>.01||p.y<=water.level){
      this.mesh.visible=false;
      this.refresh=0;
      return;
    }
    const x=Math.floor(p.x/CELL),z=Math.floor(p.z/CELL);
    this.refresh-=dt;
    if(this.refresh<=0||x!==this.tx||z!==this.tz||this.lastLevel!==Math.ceil(this.level.value)){
      this.tx=x;this.tz=z;this.lastLevel=Math.ceil(this.level.value);
      this.rebuild(world,p,this.level.value);
      this.refresh=.6;
    }
    this.mesh.visible=this.mesh.geometry.instanceCount>0;
  }
}
