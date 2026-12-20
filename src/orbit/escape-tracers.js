import {BufferAttribute, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, ShaderMaterial, Vector3} from 'three'

// A round seen along its own axis still has a luminous head. Extrude the
// segment in view space, so a fast camera turn can't turn it edge-on.
const vertexShader = `
  attribute vec4 head;
  attribute vec4 tail;
  attribute vec3 style;
  attribute vec3 pigment;
  varying vec3 tint;
  varying vec2 point;
  varying vec4 pulse;
  varying float power;
  void main() {
    vec3 a = (modelViewMatrix * vec4(head.xyz,1.)).xyz;
    vec3 b = (modelViewMatrix * vec4(tail.xyz,1.)).xyz;
    // Drop the whole streak behind the eye. Clip a tail crossing the near
    // plane before projection to avoid drawing a line through the canopy.
    if (a.z >= -.35) {
      gl_Position = vec4(2.,2.,2.,1.);
      return;
    }
    if (b.z > -.35) b = mix(a,b,(-.35-a.z)/(b.z-a.z));
    vec2 delta = b.xy / -b.z - a.xy / -a.z;
    float span = length(delta);
    vec2 axis = span > .000001 ? delta/span : vec2(1.,0.);
    float radius = min(head.w / -a.z, style.z);
    float u = position.x;
    vec3 p = mix(a,b,u);
    float signX = 2.*u-1.;
    p.xy += (axis*signX + vec2(-axis.y,axis.x)*position.y) * radius * -p.z;
    gl_Position = projectionMatrix * vec4(p,1.);
    float len = span/max(radius,.000001);
    // Compensate perspective interpolation along the ray.
    point = vec2(signX+len*u,position.y) * gl_Position.w;
    tint = pigment;
    pulse = vec4(len,style.x,style.y,tail.w);
    power = smoothstep(.35,1.1,-a.z);
  }
`

const fragmentShader = `
  varying vec3 tint;
  varying vec2 point;
  varying vec4 pulse;
  varying float power;
  void main() {
    vec2 p = point * gl_FragCoord.w;
    float len = pulse.x, kind = pulse.y, crit = pulse.z;
    float fade = pulse.w * power;
    vec3 color = tint;
    vec3 white = (vec3(2.1)+.62*tint)*(1.+.43*crit);
    float d = length(vec2(p.x-clamp(p.x,0.,len),p.y));
    float edge, core;
    if (kind < 1.5) {
      // Tracer and impact splinters: bright head with a tapering tail.
      float u = clamp(p.x / max(1.,len),0.,1.);
      d /= 1.-.67*u;
      edge = (1.-smoothstep(.12,.91,d))*(1.-.86*u);
      core = (1.-smoothstep(.06,.30,d))*(1.-.66*u);
      if (kind<.5) edge = max(edge, .68*(1.-smoothstep(.12,1.,length(p))));
    } else if (kind < 3.5) {
      // Muzzle and contact flares have a thin diffraction cross.
      vec2 q=abs(p);
      float rays = max(exp(-33.*q.y-3.*q.x),exp(-42.*q.x-5.*q.y));
      edge = max(1.-smoothstep(.0,.83,d),rays*1.62);
      core = max(1.-smoothstep(.08,.34,d),rays);
    } else if(kind < 4.5) {
      // A single expanding, broken rim marks a cancelled boss attack.
      float rim = abs(d-.86);
      edge = (1.-smoothstep(.01,.116,rim))*smoothstep(.04,.18,min(abs(p.x),abs(p.y)));
      core = .72*(1.-smoothstep(.004,.042,rim));
    } else if(kind < 5.5) {
      // A straight lance surrounded by two short-lived ion filaments.
      // Both ends meet the actual firing and contact points.
      float u = clamp(p.x/max(1.,len),0.,1.);
      float phase = pulse.w*6.;
      float arc = .41*sin(3.141593*u)*sin(17.*u+phase);
      arc += .19*sin(3.141593*u)*sin(44.*u-phase*1.6);
      float fork = min(abs(p.y-arc),abs(p.y+.78*arc));
      float thread = (1.-smoothstep(.028,.14,fork))*step(0.,p.x)*step(p.x,len);
      edge = max(.96*thread,1.-smoothstep(.065,.91,d));
      core = max(.45*thread,1.-smoothstep(.032,.18,d));
      fade = sqrt(fade);
    } else {
      // Countershot: a steady gold spine and a pair of curved ribbons.
      // The bright knot travels from the wing (u=1) to the hit (u=0).
      float u = clamp(p.x/max(1.,len),0.,1.);
      float sweep = 1.-smoothstep(.0,.31,abs(u-pulse.w));
      float bow = 4.*u*(1.-u);
      float ribbon = abs(d-(.58+.16*sweep)*bow);
      float rim = (1.-smoothstep(.015,.125,ribbon))*bow;
      float halo = .34*(1.-smoothstep(.16,1.,d));
      edge = max(1.-smoothstep(.14,.48,d),halo+(.48+.17*sweep)*rim);
      core = (1.-smoothstep(.045,.17+.045*sweep,d))*(.72+.26*sweep);
      color *= vec3(1.48,.89,.39);
      white = vec3(2.65,2.08,.75);
      fade = smoothstep(0.,.67,fade);
    }
    float alpha = min(1.,edge*fade);
    if(alpha<.012)discard;
    // The saturated skirt uses ordinary alpha to stay legible over white ice.
    gl_FragColor = vec4(mix(color,white,core),alpha);
    #include <colorspace_fragment>
  }
`

const maxBolts = 64, splinters = 12
const capacity = maxBolts + splinters + 4 // muzzle, impact, interrupt ring and laser
const cyan=0x10dfff, violet=0xcb84ff, counterGold=0xffd557
const {min,max,sqrt,sin,cos} = Math

export function createTracers(scene,g) {
  const geometry = new InstancedBufferGeometry()
  geometry.setIndex([0,1,2,2,1,3])
  geometry.setAttribute('position',new BufferAttribute(new Float32Array([
    0,-1,0, 1,-1,0, 0,1,0, 1,1,0
  ]),3))
  function pool(name,stride) {
    const attr = new InstancedBufferAttribute(new Float32Array(capacity*stride),stride)
    attr.setUsage(DynamicDrawUsage)
    geometry.setAttribute(name,attr)
    return attr
  }
  const heads=pool('head',4), tails=pool('tail',4), styles=pool('style',3)
  const pigments=pool('pigment',3), tint=new Color()
  const mesh = new Mesh(geometry,new ShaderMaterial({
    vertexShader,fragmentShader,transparent:true,depthWrite:false,
    depthTest:true,toneMapped:false
  }))
  mesh.name='J · pulse cannon'
  mesh.renderOrder=3
  mesh.frustumCulled=false
  scene.add(mesh)
  const delta=new Vector3(), a=new Vector3(), b=new Vector3()
  const axis=new Vector3(), right=new Vector3(), up=new Vector3()
  const blast=new Vector3(), muzzle=new Vector3(), lastMuzzle=new Vector3()
  const spread=Array.from({length:splinters},(_,i)=>{
    const angle=i*2.39996323
    return [cos(angle),sin(angle),.55+.43*((i*7)%13)/12]
  })
  let count,previousFlash,previousInterrupt

  function emit(p,q,radius,opacity,kind,crit,cap,color=cyan) {
    tint.setHex(color)
    pigments.setXYZ(count,tint.r,tint.g,tint.b)
    heads.setXYZW(count,p.x,p.y,p.z,radius)
    tails.setXYZW(count,q.x,q.y,q.z,opacity)
    styles.setXYZ(count,kind,crit,cap)
    ++count
  }

  function clear() {
    geometry.instanceCount=count=previousFlash=previousInterrupt=0
    mesh.visible=false
  }
  clear()

  function render(gun) {
    if(!gun){clear();return}
    count=0
    const cockpit=g.cockpit
    const flash=gun.flash||0, hit=gun.confirm||0, stop=gun.interrupt||0
    if(stop>previousInterrupt)blast.copy(gun.impact)
    previousInterrupt=stop

    // Store the latest muzzle relative to the moving ship. The afterglow
    // stays on the wing even when the craft covers metres between frames.
    if(flash>0){
      if(flash>previousFlash||!lastMuzzle.equals(gun.muzzle)){
        lastMuzzle.copy(gun.muzzle)
        muzzle.subVectors(gun.muzzle,g.p)
      }
      a.copy(g.p).add(muzzle)
      emit(a,a,(cockpit?.27:.59)*(.6+.4*flash),flash,2,0,cockpit?.023:.043,gun.color)
    }
    previousFlash=flash

    for(let i=0;i<min(gun.bolts.length,maxBolts);i++){
      const {p,v,life,color}=gun.bolts[i]
      if(!(life>0))continue
      const distance=p.distanceTo(g.p)
      const speed=v.length()
      const length=min(34,speed*max(0,.62-life),distance*.8)
      b.copy(p).addScaledVector(v,-length/max(1,speed))
      const width=.085+.0095*distance
      emit(p,b,width,min(1,life*22),0,0,cockpit?.013:.020,color)
    }
    if(gun.ray>0){
      const counter=gun.rayColor===counterGold
      const width=counter?1.55:1
      const r=(.62+.38*gun.ray)*(.12+.013*gun.rayTo.distanceTo(g.p))
      emit(gun.rayTo,gun.rayFrom,r*width,gun.ray,counter?6:5,0,
        (cockpit?.011:.018)*width,gun.rayColor??violet)
    }

    if(hit>0) {
      const p=gun.impact, crit=gun.critical?1:0
      const distance=max(.01,p.distanceTo(g.p))
      axis.subVectors(g.p,p).normalize()
      up.set(0,1,0)
      if(Math.abs(axis.y)>.97)up.set(1,0,0)
      right.crossVectors(up,axis).normalize()
      up.crossVectors(axis,right)
      const radius=min(14,.52+distance*.039)*(1+.35*crit)
      const age=sqrt(1-min(1,hit))
      emit(p,p,radius*(.48+.52*hit),hit,3,crit,cockpit?.042:.062,gun.hitColor)
      for(let i=0;i<(crit?splinters:7);i++){
        const [x,y,reach]=spread[i]
        delta.copy(right).multiplyScalar(x).addScaledVector(up,y)
          .addScaledVector(axis,.14+.1*(i%3))
        const far=radius*(.16+1.56*age)*reach
        a.copy(p).addScaledVector(delta,far)
        b.copy(p).addScaledVector(delta,far*(.42+.4*age))
        emit(a,b,radius*.108,hit,1,crit,.006,gun.hitColor)
      }
    }
    if(stop>0){
      const r=(.6+g.p.distanceTo(blast)*.068)*(1-.79*stop*stop)
      emit(blast,blast,r,min(.88,1.5*stop),4,0,.079)
    }
    geometry.instanceCount=count
    mesh.visible=count>0
    if(count)heads.needsUpdate=tails.needsUpdate=styles.needsUpdate=pigments.needsUpdate=true
  }
  return {render,clear}
}
