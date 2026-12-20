import * as T from 'three'
import {random,delta} from '../terrain.mjs'
import {species} from '../fieldguide.mjs'
import {coast} from './coast.mjs'
import {basalt} from './basalt.mjs'
import {desert} from './desert.mjs'
import {soil} from './soil.mjs'

const sites={
  red:[desert,0xff9361,0x763548,0xffbe71],
  horn:[basalt,0xd5b49d,0x263559,0xe7bc8b],
  whisker:[basalt,0x7244a9,0x271745,0x9afff0],
  sand:[desert,0xffcf7b,0x925541,0xffe58e],
  coal:[desert,0xff6333,0x361733,0xff7b22],
  frost:[coast,0xa3e4ff,0x20558a,0xdfffff],
  tide:[coast,0x75e3df,0x095981,0x79fbff]
}

// Flatten the sculpted pieces only once. Static faces and luminous inlays use
// two shared programs, with a view cutaway for the existing free-roam camera.
function batch(source,target,eye,subject){
  source.updateMatrixWorld(true)
  const sets=[{p:[],c:[]},{p:[],c:[]}]
  const v=new T.Vector3(),discard=new Set()
  source.traverse(o=>{
    if(!o.isMesh)return
    const {geometry:g,material:m}=o
    const {p,c}=sets[Number(!!m.isMeshBasicMaterial)]
    const attr=g.attributes.position
    for(let i=0;i<(g.index?.count??attr.count);i++){
      v.fromBufferAttribute(attr,g.index?g.index.getX(i):i).applyMatrix4(o.matrixWorld)
      p.push(v.x,v.y,v.z)
      c.push(m.color.r,m.color.g,m.color.b)
    }
    discard.add(g);discard.add(m)
  })
  discard.forEach(item=>item.dispose())
  for(const [i,{p,c}] of sets.entries()){
    if(!p.length)continue
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(c,3))
    const attrs={side:T.DoubleSide,vertexColors:true}
    const mat=i?new T.MeshBasicMaterial(attrs):new T.MeshStandardMaterial({...attrs,flatShading:true})
    mat.onBeforeCompile=shader=>{
      shader.uniforms.focus=eye
      shader.uniforms.subject=subject
      shader.vertexShader='varying vec3 fieldPos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfieldPos=(modelMatrix*vec4(position,1.)).xyz;')
      shader.fragmentShader='uniform vec3 focus; uniform vec4 subject; varying vec3 fieldPos;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        vec3 ray=focus-cameraPosition;
        float f=clamp(dot(fieldPos-cameraPosition,ray)/max(dot(ray,ray),.0001),0.,1.);
        float dist=distance(fieldPos,cameraPosition+ray*f);
        if(subject.w>0.){
          vec3 lane=subject.xyz-cameraPosition;
          float t=clamp(dot(fieldPos-cameraPosition,lane)/max(dot(lane,lane),.0001),0.,1.);
          float sight=distance(fieldPos,cameraPosition+lane*t);
          dist=min(dist,sight+1.6*(1.-subject.w));
        }
        if(dist<1.6){
          float screenNoise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
          if(smoothstep(.85,1.6,dist)<screenNoise)discard;
        }
      `)
    }
    const mesh=new T.Mesh(g,mat)
    mesh.receiveShadow=!i
    target.add(mesh)
  }
}
function motes(key,rng,clock){
  const geo=new T.BufferGeometry(),pts=[]
  for(let j=0;j<110;j++)pts.push((rng()-.5)*12,rng()*4,(rng()-.5)*11)
  geo.setAttribute('position',new T.Float32BufferAttribute(pts,3))
  const material=new T.PointsMaterial({color:sites[key][3],size:key==='sand'?.026:.036,transparent:true,
    opacity:key==='red'||key==='horn'?.34:.75,depthWrite:false})
  material.onBeforeCompile=s=>{
    s.uniforms.driftTime=clock
    s.uniforms.wind={value:new T.Vector2(key==='sand'?2.25:.22,key==='frost'?-.54:key==='coal'?.69:.13)}
    s.vertexShader='uniform float driftTime; uniform vec2 wind;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.x=mod(position.x+6.+driftTime*wind.x+.2*sin(position.z+driftTime),12.)-6.;
      transformed.y=mod(position.y+driftTime*wind.y,4.);
    `)
  }
  const points=new T.Points(geo,material)
  points.frustumCulled=false
  return points
}
export function createHabitats(scene,ground){
  const clock={value:0},eye={value:new T.Vector3()},subject={value:new T.Vector4(0,0,0,0)}
  const root=new T.Group()
  root.name='habitats'
  scene.add(root)
  const zones=species.map(({key,x,z},i)=>{
    const rng=random(ground.seed+277*i)
    const group=new T.Group(),zone=new T.Group(),landmark=new T.Group()
    const y0=ground.height(x,z)
    const y=(dx,dz)=>ground.height(x+dx,z+dz)-y0
    const [build,haze,sky]=sites[key]
    build({key,group,y,rng})
    batch(group,landmark,eye,subject)
    const floor=soil(key,y,clock),dust=motes(key,rng,clock)
    zone.name=key
    zone.add(landmark,floor,dust)
    root.add(zone)
    return {zone,landmark,floor,dust,x,z,y0,haze:new T.Color(haze),sky:new T.Color(sky)}
  })
  const haze=new T.Color(),sky=new T.Color()
  function update(camera,player,time,light,anchor){
    clock.value=time
    const center=eye.value
    if(player)center.set(player.x,ground.height(player.x,player.z)+1,player.z)
    else{
      camera.getWorldDirection(center)
      center.multiplyScalar(5.5).add(camera.position)
      center.y=ground.height(center.x,center.z)+1
    }
    subject.value.w=0
    if(anchor&&player){
      const dx=delta(anchor.x-player.x),dz=delta(anchor.z-player.z)
      const weight=1-T.MathUtils.smoothstep(Math.hypot(dx,dz),5.5,6.6)
      subject.value.set(player.x+dx,ground.height(anchor.x,anchor.z)+.84,player.z+dz,weight)
    }
    let blend=0,total=0
    for(const site of zones){
      const {x,z,y0,zone,landmark,floor,dust}=site
      const dx=delta(x-center.x),dz=delta(z-center.z)
      const range=Math.hypot(dx,dz)
      zone.visible=range<68
      if(!zone.visible)continue
      zone.position.set(center.x+dx,y0,center.z+dz)
      landmark.scale.y=1-T.MathUtils.smoothstep(range,48,69)
      floor.visible=range<48
      dust.visible=range<16
      const weight=1-T.MathUtils.smoothstep(range,4.7,9)
      if(weight>0){
        total+=weight
        blend=Math.max(blend,weight)
        haze.lerp(site.haze,weight/total)
        sky.lerp(site.sky,weight/total)
      }
    }
    if(blend>0){
      light.horizon.lerp(haze,.74*light.day*blend)
      light.zenith.lerp(sky,.68*light.day*blend)
      light.fog.color.lerp(light.horizon,blend*.91)
      light.fog.density*=1+1.43*blend
      light.fill.color.lerp(haze,.37*blend)
      light.fill.groundColor.lerp(sky,.48*blend)
    }
  }
  function dispose(){
    root.removeFromParent()
    root.traverse(m=>{m.geometry?.dispose();m.material?.dispose()})
  }
  return {update,dispose}
}
