import {createKeplerView} from './kepler.mjs'
import {academyHoops} from './academy.mjs'
import * as T from 'three'
import {createPursuitView as createFormation} from '../race/pursuit-view.mjs'
import {createCraft} from '../pilot/craft.mjs'
import {random} from '../planet/terrain.mjs'

const tau=Math.PI*2,clamp=T.MathUtils.clamp,smooth=T.MathUtils.smoothstep
const finite=(x,fallback=0)=>Number.isFinite(x)?x:fallback
const validIndex=i=>Number.isInteger(i)&&i>=0&&i<6
const vector=()=>new T.Vector3()
const cycle=(x,span)=>x-span*Math.floor(x/span+.5)

// A spherical sky eliminates seams and stretching when changing course.
function sky(scene,rand){
  const size=256,data=new Uint8Array(size*size*4)
  for(let channel=0;channel<3;channel++){
    const field=new Float32Array(size*size)
    for(let n=8;n<=size;n*=2){
      const values=Float32Array.from({length:n*n},rand)
      for(let j=0;j<size;j++)for(let i=0;i<size;i++){
        const x=i*n/size,y=j*n/size,l=Math.floor(x),k=Math.floor(y)
        const u=smooth(x-l,0,1),v=smooth(y-k,0,1),r=(l+1)%n
        const a=k*n,b=(k+1)%n*n
        field[i+j*size]+=(T.MathUtils.lerp(T.MathUtils.lerp(values[a+l],values[a+r],u),
          T.MathUtils.lerp(values[b+l],values[b+r],u),v)-.5)*Math.pow(8/n,.65)
      }
    }
    for(let i=0;i<field.length;i++)data[i*4+channel]=clamp(128+field[i]*181,0,255)
  }
  const map=new T.DataTexture(data,size,size)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=map.needsUpdate=true
  const material=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{clouds:{value:map},time:{value:0},power:{value:0}},
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 direction;
      uniform sampler2D clouds;
      uniform float time,power;
      void main(){
        vec3 d=normalize(direction);
        vec2 uv=d.xy+vec2(.27,.36)*d.z;
        vec3 swirl=texture2D(clouds,uv*.54).rgb;
        vec3 veil=texture2D(clouds,uv*1.4+swirl.rg*.21).rgb;
        float path=d.y-.34*d.x+.13*d.z-.09+swirl.r*.39;
        float dust=exp(-abs(path)*6.)*(.2+veil.g)*swirl.b;
        vec3 light=normalize(vec3(.64,.12,-1.));
        float sun=distance(light,d);
        vec3 color=vec3(.008,.018,.055)+vec3(.04,.11,.23)*swirl.r*swirl.g;
        color+=mix(vec3(.1,.43,.88),vec3(.83,.21,.42),swirl.g)*dust;
        color+=vec3(1.,.62,.3)*(.014/(sun+.003)+1.-smoothstep(.01,.016,sun));
        // The shadowed hemisphere occludes the far side of the ring plane.
        vec3 center=vec3(-.36,.064,-1.01);
        vec3 normal=normalize(vec3(-.32,.92,-.125));
        float span=.187,depth=dot(d,center);
        float gap=length(center-depth*d);
        float front=10.;
        if(depth>0.){
          color+=vec3(.19,.65,.96)*exp(-146.*abs(gap-span));
          if(gap<span){
            front=depth-sqrt(span*span-gap*gap);
            vec3 n=(d*front-center)/span;
            float slope=dot(n,normal);
            float belt=texture2D(clouds,vec2(n.x*.13+time*.004,slope*.64)).g;
            float stripe=.48+.24*sin(slope*64.+belt*4.)+.08*sin(slope*166.)+.2*belt;
            float lit=max(.0,dot(n,light));
            vec3 air=mix(vec3(.038,.205,.46),vec3(.56,.91,1.),stripe);
            color=air*(.27+.73*lit)+vec3(.08,.31,.54)*pow(1.+dot(n,d),2.);
          }
          float plane=dot(normal,d);
          if(abs(plane)>.0001){
            float eye=dot(normal,center)/plane;
            float r=length(eye*d-center)/span;
            if(eye>.0&&eye<front&&r>1.17&&r<1.92){
              float footprint=fwidth(r);
              float bands=.34+.22*cos(79.*r)*(1.-smoothstep(.01,.045,footprint))
                +.13*cos(290.*r)*(1.-smoothstep(.003,.012,footprint))+.18*step(1.37,r);
              float opening=smoothstep(.013,.019,abs(r-1.62));
              color=mix(color,vec3(.86,.76,.57),bands*opening);
            }
          }
        }
        gl_FragColor=vec4(color+vec3(.014,.06,.09)*power,1.);
      }`
  })
  const dome=new T.Mesh(new T.SphereGeometry(1900,36,22),material)
  dome.renderOrder=-1000
  const xyz=[],center=new T.Vector3(-.36,.064,-1.01).normalize()
  for(let i=0;i<4100;i++){
    const angle=rand()*tau,v=rand()*2-1,r=Math.sqrt(1-v*v)
    const x=Math.cos(angle)*r,z=Math.sin(angle)*r
    if(x*center.x+v*center.y+z*center.z>.984)continue
    xyz.push(x*1490,1490*v,z*1490)
  }
  const stars=new T.Points(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(xyz,3)),
    new T.PointsMaterial({size:1.45,sizeAttenuation:false,color:0xbce9ff,transparent:true,opacity:.75,depthWrite:false}))
  scene.add(dome,stars)
  return {update(camera,time,speed,low){
    dome.position.copy(camera.position)
    stars.position.copy(camera.position)
    stars.geometry.setDrawRange(0,low?2300:xyz.length/3)
    material.uniforms.time.value=time
    material.uniforms.power.value=speed
  },dispose:()=>map.dispose()}
}

// Periodic fields fade before wrapping. None of the scenery participates in
// scoring or contacts, so keep it away from the chase line and the cockpit.
function debris(scene,rand){
  const shape=new T.IcosahedronGeometry(1,0)
  const p=shape.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),scale=.84+.21*Math.sin(12*x+7*y+4*z)
    p.setXYZ(i,x*scale,y*scale,z*scale)
  }
  shape.computeVertexNormals()
  const chunks=Array.from({length:1080},(_,i)=>{
    const far=i%2===0
    return {x:rand()-.5,y:rand()-.5,z:rand()-.5,range:far?1290:275,
      size:(far?21:3.2)*(.22+rand()**2),color:[0x84645f,0x475a81,0xa37c59,0x73606e][i%4]}
  })
  const rocks=new T.InstancedMesh(shape,new T.MeshLambertMaterial({flatShading:true}),chunks.length)
  const traces=new T.BufferGeometry(),lines=new T.Float32BufferAttribute(new Float32Array(340*6),3)
  traces.setAttribute('position',lines)
  const wind=new T.LineSegments(traces,new T.LineBasicMaterial({color:0x9cddff,transparent:true,depthWrite:false}))
  rocks.frustumCulled=wind.frustumCulled=false
  scene.add(rocks,wind)
  const axis=new T.Object3D(),color=new T.Color(),offset=vector(),aim=vector(),ray=vector()
  return (position,direction,speed,time,low,target,camera)=>{
    const total=low?560:chunks.length
    const point=target?.position??target
    const chasing=point&&[point.x,point.y,point.z].every(Number.isFinite)
    if(chasing)aim.copy(point).sub(position).sub(camera.position).normalize()
    let count=0,points=0
    for(let i=0;i<total;i++){
      const r=chunks[i],side=2*r.range
      if(i<(low?170:340)&&speed>.01){
        offset.set(cycle(r.x*94-position.x,94),cycle(r.y*94-position.y,94),cycle(r.z*94-position.z,94))
        if(offset.lengthSq()>85){
          lines.setXYZ(points++,offset.x,offset.y,offset.z)
          offset.addScaledVector(direction,-speed*(2.8+2*r.x))
          lines.setXYZ(points++,offset.x,offset.y,offset.z)
        }
      }
      offset.set(cycle(r.x*side-position.x,side),cycle(r.y*side-position.y,side),cycle(r.z*side-position.z,side))
      const d=offset.length()
      if(d>r.range||d<r.size*7+23||offset.dot(direction)<-22)continue
      let scale=r.size*smooth(d,r.size*7+23,r.size*9+46)*(1-smooth(d,r.range*.78,r.range))
      if(chasing){
        ray.copy(offset).sub(camera.position)
        const depth=ray.dot(aim)
        if(depth>0){
          const gap=ray.addScaledVector(aim,-depth).length()-scale*1.35
          scale*=smooth(gap/depth,.05,.09)
          if(!scale)continue
        }
      }
      axis.position.copy(offset)
      axis.rotation.set(i*.19+time*.031,i*1.47,i*.53-time*.042)
      axis.scale.set(scale,scale*.65,scale*1.3)
      axis.updateMatrix()
      rocks.setColorAt(count,color.setHex(r.color).multiplyScalar(.92-.54*d/r.range))
      rocks.setMatrixAt(count++,axis.matrix)
    }
    rocks.count=count
    rocks.instanceMatrix.needsUpdate=true
    if(count)rocks.instanceColor.needsUpdate=true
    wind.visible=points>0
    wind.material.opacity=.12+.4*speed
    lines.needsUpdate=true
    traces.setDrawRange(0,points)
  }
}

function pursuitGates(scene){
  const geometry=new T.RingGeometry(.977,1,64)
  geometry.setIndex(Array.from(geometry.index.array).filter((_,i)=>i%48<30))
  // Fade the tunnel only where its projection would obscure the drone and meter.
  const focus=new T.Vector4()
  const rings=new T.InstancedMesh(geometry,new T.ShaderMaterial({
    depthWrite:false,transparent:true,uniforms:{focus:{value:focus}},
    vertexShader:`
      uniform vec4 focus;
      varying vec2 offset;
      varying vec3 tint;
      void main(){
        vec4 v=modelViewMatrix*instanceMatrix*vec4(position,1.);
        vec4 target=modelViewMatrix*vec4(focus.xyz,1.);
        offset=(v.xy*target.z/min(-.001,v.z)-target.xy)/focus.w;
        tint=instanceColor;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      varying vec2 offset;
      varying vec3 tint;
      void main(){
        gl_FragColor=vec4(tint,.63*smoothstep(1.3,2.,length(offset)));
        #include <colorspace_fragment>
      }`
  }),4)
  rings.setColorAt(0,new T.Color())
  rings.frustumCulled=false
  scene.add(rings)
  const axis=new T.Object3D(),reverse=vector(),current=vector()
  const amber=new T.Color(0xffa741),mint=new T.Color(0x60fed6)
  const trail=[]
  let previous
  function reset(){rings.count=0;trail.length=0;previous=undefined}
  function render(p,origin,heading,camera,time,radius){
    const point=p.target
    if(!point){reset();return}
    focus.set(point.x-origin.x,point.y-origin.y,point.z-origin.z,radius)
    const now=finite(p.elapsed,time)
    if(now<previous||!trail.length||trail[0].distanceTo(point)>80)trail.length=0
    if(!trail.length||trail[0].distanceTo(point)>2.5){
      const sample=trail.length<76?vector():trail.pop()
      trail.unshift(sample.copy(point))
    }
    previous=now
    const bearing=finite(point.bearing,heading)
    reverse.set(-Math.sin(bearing),0,Math.cos(bearing))
    // The leader's recent path defines the centreline. The first and last
    // markers span the 40 m and 130 m station-keeping limits.
    let k=0,j=0,covered=0
    for(let length=40;length<=130;length+=30){
      while(j+1<trail.length){
        const segment=trail[j].distanceTo(trail[j+1])
        if(covered+segment>length)break
        covered+=segment
        j++
      }
      if(j+1<trail.length)reverse.subVectors(trail[j+1],trail[j]).normalize()
      current.copy(trail[j]).addScaledVector(reverse,length-covered)
      const ahead=axis.position.copy(current).sub(origin).dot(reverse)
      if(ahead>-12)break
      if(axis.position.length()<23)continue
      axis.quaternion.copy(camera.quaternion)
      axis.rotateZ(.25*time)
      axis.scale.setScalar(8+length*.046)
      axis.updateMatrix()
      rings.setColorAt(k,length===40?amber:mint)
      rings.setMatrixAt(k++,axis.matrix)
    }
    rings.count=k
    rings.instanceMatrix.needsUpdate=true
    if(k)rings.instanceColor.needsUpdate=true
  }
  return {render,reset}
}

export function createPursuitView(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1,.1,2100)
  const rand=random(8642),background=sky(scene,rand),field=debris(scene,rand),gates=pursuitGates(scene)
  const key=new T.DirectionalLight(0xffd9ac,3.8),rim=new T.DirectionalLight(0x70d9ff,3.2)
  key.position.set(6,4,-9)
  rim.position.set(-6,2,8)
  scene.add(key,rim,new T.HemisphereLight(0xd3edff,0xab7094,1.2))
  const origin=vector(),forward=vector()
  const formation=createFormation(scene,{camera,origin})
  let pilot,index,lastShip,lastTime,lastHeight,nose=0
  let school,carrier
  function render(p,time,low=false,lesson){
    const s=p.ship
    if(!s)return
    const id=validIndex(s.index)?s.index:0
    if(id!==index){
      pilot?.dispose()
      index=id
      pilot=createCraft(index)
      scene.add(pilot.root)
    }
    const pos=s.position??s
    origin.set(finite(pos.x),finite(pos.y),finite(pos.z))
    const speed=clamp(finite(s.speed)/400,0,1)
    const bearing=finite(s.bearing),course=finite(s.course,bearing)
    const now=finite(p.elapsed,time),dt=now-lastTime
    if(s!==lastShip||dt<0||dt>.3)nose=0
    else if(dt>0){
      const climb=clamp((origin.y-lastHeight)/dt,-80,80)
      const wanted=climb*(p.target?.001:.0032)
      nose+=(wanted-nose)*(1-Math.exp(-dt*8))
    }
    lastShip=s
    lastTime=now
    lastHeight=origin.y
    const pitch=clamp(finite(s.pitch,nose),-.68,.68),bank=finite(s.bank)
    const wide=low&&camera.aspect>1.65
    const arm=(12.2+speed*.9)*Math.max(wide?1.13:1,.91/camera.aspect)
    forward.set(Math.sin(course),0,-Math.cos(course))
    camera.position.copy(forward).multiplyScalar(-arm)
    camera.position.y=arm*((wide?.247:.27)-Math.sin(pitch))
    camera.rotation.set(pitch-.106,-course,.09*bank,'YXZ')
    camera.fov=52+7*speed+(s.boosting?4:0)
    camera.updateProjectionMatrix()
    pilot.root.rotation.set(pitch+.03,-bearing,0,'YXZ')
    pilot.update({speed:s.speed,boosting:s.boosting,bank:bank+finite(p.roll)})
    if(p.event)carrier??=createKeplerView(scene)
    carrier?.(!!p.event,origin)
    if(lesson)school??=academyHoops(scene)
    school?.(lesson,origin)
    field(origin,forward,speed,time,low,p.target??lesson?.target,camera)
    background.update(camera,time,speed,low)
    formation.update(p,now,low)
    if(p.event)gates.reset()
    else gates.render(p,origin,bearing,camera,time,formation.radius)
  }
  function reset(){lastShip=null;gates.reset();formation.reset()}
  function dispose(){
    pilot?.dispose()
    formation.dispose()
    background.dispose()
    scene.traverse(o=>{
      if(o.isInstancedMesh)o.dispose()
      o.geometry?.dispose()
      o.material?.dispose()
    })
    scene.clear()
  }
  return {scene,camera,render,reset,dispose}
}
