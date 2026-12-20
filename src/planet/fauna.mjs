import * as T from 'three'
import {delta} from './terrain.mjs'

// A low, six-legged grazer. Plates hinge independently of the soft body.
export function createGrazer(scene,ground) {
  const pivot=new T.Group(), body=new T.Group(), face=new T.Group()
  const stone=new T.DodecahedronGeometry(1,0)
  const gem=new T.OctahedronGeometry(1)
  const paints=new Map()
  const shell=[], feet=[]
  function part(parent,color,xyz,scale,geometry=stone) {
    if(!paints.has(color)) paints.set(color,new T.MeshStandardMaterial({
      color,flatShading:true,roughness:.68,emissive:color===0x81ffe0?0x36b197:0
    }))
    const m=new T.Mesh(geometry,paints.get(color))
    m.castShadow=true
    m.position.set(...xyz)
    m.scale.set(...scale)
    parent.add(m)
    return m
  }
  scene.add(pivot)
  pivot.add(body)
  pivot.scale.setScalar(.77)
  body.add(face)
  part(body,0x6c3030,[0,.48,0],[.99,.39,1.19])
  part(body,0xffb566,[0,.61,0],[1.05,.3,1.26])
  for(let k=-1;k<=1;k++) {
    const w=k===0?1.1:.93
    const m=part(body,k===0?0xd8492d:0xac3427,[0,.84-Math.abs(k)*.12,k*.58],[w,.56,.75])
    shell.push(m)
    part(m,0xff9551,[0,.58,0],[.68,.56,.68])
    for(const sign of [-1,1]){
      part(m,0xffc36f,[.78*sign,.38,0],[.23,.26,.5],gem)
      const leg=new T.Group()
      leg.position.set(.6*sign,.48,k*.64)
      pivot.add(leg)
      part(leg,0xa53f27,[.26*sign,-.14,0],[.21,.34,.22]).rotation.z=sign*.78
      part(leg,0x482435,[.45*sign,-.34,0],[.19,.18,.23])
      feet.push(leg)
    }
  }
  part(face,0xf39c50,[0,.48,1.07],[.54,.4,.54])
  part(face,0x522832,[0,.4,1.48],[.38,.13,.13])
  for(const sign of [-1,1]){
    part(face,0x2a1b32,[.29*sign,.57,1.41],[.13,.12,.11])
    part(face,0x81ffe0,[.29*sign,.6,1.5],[.051,.055,.044])
    part(face,0xffc269,[.42*sign,.74,1.12],[.14,.27,.12],gem).rotation.z=-sign*.55
  }
  const trace=new T.Group()
  pivot.add(trace)
  for(const x of [-.19,.19]) for(let i=0;i<3;i++) {
    const shard=part(trace,0x81ffe0,[x-.89,.075,1.33+i*.21],[.145,.095,.22],gem)
    shard.rotation.y=x*2
  }
  const shade=new T.Mesh(new T.CircleGeometry(1,20),new T.MeshBasicMaterial({color:0x381531,transparent:true,opacity:.26,depthWrite:false}))
  shade.rotation.x=-Math.PI/2
  shade.scale.set(1.18,1.42,1)
  shade.position.y=.035
  pivot.add(shade)
  let hide=0, reveal=0
  function update(state,player,time,dt) {
    pivot.visible=!!state.anchor
    if(!pivot.visible)return
    const {x,z}=state.anchor
    pivot.position.set(player.x+delta(x-player.x),ground.height(x,z),player.z+delta(z-player.z))
    hide=T.MathUtils.damp(hide,Number(state.pose==='shelter'),10,dt)
    reveal=T.MathUtils.damp(reveal,Number(state.pose==='reveal'),5,dt)
    body.position.y=Math.sin(time*3)*.025-hide*.2
    face.position.z=-hide*.75
    face.rotation.y=-reveal*.25
    face.rotation.x=state.pose==='forage'?.15+.13*Math.sin(time*2):-.065
    pivot.rotation.y=-.36+reveal*1.22
    shell.forEach((m,i)=>{m.rotation.x=(i-1)*(.16+reveal*.38);m.position.y=.84-Math.abs(i-1)*.12+reveal*.17})
    feet.forEach((leg,i)=>leg.rotation.z=(i%2?1:-1)*(-hide*.55+.055*Math.sin(time*3+i)))
    trace.visible=reveal>.35
  }
  return {update,dispose(){
    scene.remove(pivot)
    for(const item of [stone,gem,...paints.values(),shade.geometry,shade.material])item.dispose()
  }}
}
