import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createTerrain, random } from '../planet/terrain.mjs'
import { createGeology } from '../planet/geology.mjs'
import { createFieldScenes } from '../planet/field-scenes.mjs'
import { crystalMaterial } from '../planet/minerals.mjs'
import { rover, post } from '../planet/rover.mjs'
import { createDockKit } from '../pilot/dock-kit.mjs'
import {createEscarpment} from './escarpment.mjs'
import {createRockArches} from './rock-arches.mjs'
import {createSurfaceDetail} from './surface-detail.mjs'
import {windScour,shadeFloor} from './mars-relief.mjs'

const { smoothstep } = T.MathUtils
const pad = {x:144,z:144}
let defaultGround
const length = 96
const wrap = (x,size) => x - size * Math.round(x/size)

// Chain the take-off, north fault and ascent without resetting world coordinates.
export function northbound(chapter,t) {
  if (chapter===0) return t*(1.64+.64*t)
  return 111.84+17*(chapter===1?t:14+t)
}

// Keep the shared, metre-accurate landing heights. Only the sampling density
// changes towards the horizon; the pilot climbs over the terrain, never cuts it.
function ribbon(parent,ground,home,scour,shade) {
  const geology=createGeology(ground)
  const material=new T.MeshLambertMaterial({vertexColors:true,flatShading:true,map:scour})
  const soil=new T.Color(0xed9859), rock=new T.Color(0x733838), tint=new T.Color()
  const pigments={polar:0xbbd8df,sea:0xce9267,basalt:0x61404a,volcano:0x61404a,lava:0x61404a,storm:0xe6ad6c}
  const districts=(ground.districts??[]).filter(d=>d.id in pigments).map(d=>({
    dx:wrap(d.x-home.x,ground.size), dz:wrap(d.z-home.z,ground.size),
    color:new T.Color(pigments[d.id]), range:d.id==='polar'?245:158
  }))
  // Sample the flight envelope first; only build the wider mesh as it comes into view.
  const strips=[],pending=[]
  const high=new Float32Array(8*length/2+1)
  for(let row=0;row<high.length;row++) {
    for(let x=-16;x<=16;x+=2)
      high[row]=Math.max(high[row],ground.height(home.x+x,home.z+48-row*2))
  }
  function* strip(i) {
    const start=i*length-48, cols=96, rows=length/2
    const geom=new T.PlaneGeometry(192,length,cols,rows)
    const pos=geom.attributes.position
    const colors=new T.Float32BufferAttribute(new Float32Array(pos.count*3),3)
    for(let row=0,k=0;row<=rows;row++) {
      const s=start+length-2*row, z=home.z-s
      for(let col=0;col<=cols;col++,k++) {
        const lateral=(col-48)*2, x=home.x+lateral
        const height=ground.height(x,z)
        const slope=Math.hypot(ground.height(x+1,z)-ground.height(x-1,z),
          ground.height(x,z+1)-ground.height(x,z-1))*.5
        pos.setXYZ(k,lateral,height,-s)
        geom.attributes.uv.setXY(k,x/34,z/34)
        tint.copy(soil).lerp(rock,Math.min(.9,slope*.52+Math.max(0,height-5)*.016))
        geology.tint(tint,x,z,height,slope)
        for(const d of districts) {
          const dist=Math.hypot(lateral-d.dx,-s-d.dz)
          if(dist<d.range)tint.lerp(d.color,.58*(1-smoothstep(dist,d.range*.48,d.range)))
        }
        const stratum=Math.sin(height*4.5+.5*Math.sin(z*.26))
        const drift=Math.sin(x*.31+z*.11+Math.sin(z*.22)+height*.48)
        tint.multiplyScalar(.84+.17*stratum+.09*drift+.08*Math.sin(x*.21+z*.17))
        colors.setXYZ(k,tint.r,tint.g,tint.b)
        shade(col,(s+48)/2,height,colors,k)
      }
      if(row%2===1)yield
    }
    geom.setAttribute('color',colors)
    geom.computeVertexNormals()
    const tile=new T.Mesh(geom,material)
    tile.name='mars-surface-'+i
    parent.add(tile)
    return tile
  }
  function prepare(i,visible){
    const work=pending[i]??=strip(i)
    let result=work.next()
    while(visible&&!result.done)result=work.next()
    if(result.done){
      strips[i]=result.value
      pending[i]=null
    }
  }
  prepare(0,true)
  const ceiling=Array.from({length:282},(_,i)=>{
    let y=0
    for(let j=i+21;j<=i+82;j++)y=Math.max(y,high[j])
    return y
  })
  // Anticipate the rising rim instead of pitching on every sampled boulder.
  // The limiting envelope never lowers the measured clearance.
  const envelope=ceiling.slice()
  for(let i=1;i<envelope.length;i++)envelope[i]=Math.max(envelope[i],envelope[i-1]-.64)
  for(let i=envelope.length-2;i>=0;i--)envelope[i]=Math.max(envelope[i],envelope[i+1]-.64)
  function update(distance,low){
    const limit=low?168:212
    for(let i=0;i<8;i++){
      const ahead=i*length-48-distance
      const visible=ahead>=-length-48 && ahead<limit
      // Build two rows per frame one strip ahead. Teleports and practice
      // restarts complete the visible section synchronously to avoid holes.
      if(!strips[i]&&ahead>=-length-48&&ahead<limit+length)prepare(i,visible)
      if(strips[i])strips[i].visible=visible
    }
  }
  // Arch clearance queries must not prepare distant meshes on the first frame.
  function flightAt(distance){
    const j=T.MathUtils.clamp(distance/2,0,281), i=Math.min(280,Math.floor(j))
    return T.MathUtils.lerp(envelope[i],envelope[i+1],j-i)+8.1+smoothstep(distance,0,100)*2.6
  }
  return {update,flightAt}
}

// Follow scenery.mjs's seed sequence without building a second walking world,
// shadow map, terrain mesh or habitat set just to read the visible instances.
function scatter(parent,ground,home) {
  const rng=random(ground.seed+83), stones=[],ore=[],batches=[]
  const size=ground.size, inBounds=(x,z)=>Math.abs(wrap(x-home.x,size))<=69 &&
    (size===288 || (wrap(z-home.z,size)<=34 && wrap(z-home.z,size)>=-640))
  for(let i=0;i<289*289;i++)rng()
  const stoneColors=[0xa95636,0x813b33,0xbb6848,0x804137]
  for(let i=0;i<7900;i++){
    const x=rng()*288,z=rng()*288
    const nearPad=(x-pad.x)**2+(z-pad.z)**2<225
    const w=(.05+rng()**5*.78)*(nearPad?.1:Math.abs(x-pad.x)<4?.15:1)
    const h=w*(rng()*.65+.3),angle=rng()*6
    if(w>=.2&&inBounds(x,z))
      stones.push([x,ground.height(x,z)-.1*w,z,w,h,w*.82,angle,stoneColors[i%4]])
  }
  for(let i=0;i<125;i++){
    const x=i?rng()*288:147,z=i?rng()*288:139
    if(Math.abs(x-pad.x)<3 || (x<145&&x>139&&z>129&&z<145))continue
    for(let j=0;j<8;j++){
      const u=x+rng()*1.9,v=z+rng(),h=.16+rng()**2*1.25,angle=rng()*6
      if(inBounds(u,v))ore.push([u,ground.height(u,v)+h*.34,v,h*.23,h,h*.23,angle,
        [0xa590ee,0x7575cf,0xefc7ff][j%3]])
    }
  }
  const matrix=new T.Object3D(), tint=new T.Color()
  function subset(poses,name,geometry,material,lowRatio) {
    poses.sort((a,b)=>b[3]-a[3])
    const batch=new T.InstancedMesh(geometry,material,poses.length)
    batch.name=name
    poses.forEach(([x,y,z,w,h,d,angle,color],i)=>{
      matrix.position.set(wrap(x-home.x,size),y,wrap(z-home.z,size))
      matrix.scale.set(w,h,d)
      matrix.rotation.set(.04*Math.sin(x),angle,.1*Math.sin(z))
      matrix.updateMatrix()
      batch.setMatrixAt(i,matrix.matrix)
      batch.setColorAt(i,tint.setHex(color))
    })
    batches.push([batch,lowRatio])
    parent.add(batch)
    if(size===288)for(const j of [1,2]) {
      const copy=batch.clone()
      copy.position.z=-j*size
      parent.add(copy)
      batches.push([copy,lowRatio])
    }
  }
  subset(ore,'landing-ore',new T.ConeGeometry(1,1,5),crystalMaterial(),.72)
  subset(stones,'landing-rubble',new T.DodecahedronGeometry(1),new T.MeshLambertMaterial({flatShading:true}),.41)
  return (distance,low)=>{
    for(const [mesh,ratio] of batches) {
      mesh.visible=distance+mesh.position.z<196 && distance+mesh.position.z> -352
      mesh.count=low ? Math.ceil(mesh.instanceMatrix.count*ratio) : mesh.instanceMatrix.count
    }
  }
}

// Preserve the rover's instanced wheels and painted vertices. Only the static
// deck and shelters share the box geometry layout used for the merged draw.
function landing(parent,ground,home) {
  const group=new T.Group(), pieces=[]
  group.name='landing-station'
  parent.add(group)
  const deck=ground.height(home.x,home.z)
  function place(geometry,color,x,y,z){
    const geo=geometry.index?geometry.toNonIndexed():geometry
    if(geo!==geometry)geometry.dispose()
    geo.translate(x,y,z)
    const rgb=new Float32Array(geo.attributes.position.count*3)
    for(let i=0;i<rgb.length;i+=3)color.toArray(rgb,i)
    geo.setAttribute('color',new T.BufferAttribute(rgb,3))
    pieces.push(geo)
  }
  function park(model,x,z,angle){
    model.rotation.y=angle
    model.position.set(x,ground.height(home.x+x,home.z+z),z)
    group.add(model)
  }
  const station=post()
  park(rover(),-6.5,-11,.46)
  park(station,7,-9,0)
  park(station.clone(),-9,-8,0)
  const dock=new T.Group()
  dock.position.set(0,deck+.31,-8)
  dock.rotation.y=Math.PI
  group.add(dock)
  const kit=createDockKit(dock)
  function block(x,z,bottom,w,h,d,color,angle=0){
    place(new T.BoxGeometry(w,h,d).rotateY(angle),new T.Color(color),x,bottom+h*.5,z)
  }
  // Low-profile docking deck and two outboard utility shelters. The host
  // does not publish the campaign settlement renderer in this checkout.
  block(0,-5,deck-.36,14,.49,15,0x394451)
  for(const side of [-1,1]) {
    block(side*3.65,-5,deck+.13,.12,.025,14,0xf3ad5c)
    for(let i=0;i<7;i++)block(side*5.7,1-i*2,deck+.13,1,.04,.21,0x88e9df,.42*side)
    const x=side*13, z=side<0?-23:-19
    const floor=ground.height(home.x+x,home.z+z)
    block(x,z,floor-.8,7,3.5,9,0x576f78)
    block(x,z,floor+2.7,7.3,.4,9.3,0xe1d0ad)
    block(x,z,floor+2.26,7.11,.41,9.04,0xde6029)
    block(x,z+4.51,floor,3.6,2.2,.1,0x182632)
    for(const n of [-2.8,2.8])block(x+n,z+4.58,floor+1.55,.86,.45,.08,0x8bd3da)
    for(let i=0;i<3;i++)block(x,z+(i-1)*2.45,floor+3.2,5,.13,2.25,0x234467)
    park(station.clone(),x-side*4,z+3,0)
  }
  const facility=new T.Mesh(mergeGeometries(pieces),new T.MeshLambertMaterial({vertexColors:true}))
  group.add(facility)
  pieces.forEach(geo=>geo.dispose())
  return {group,kit}
}

export function createMars(scene,{landing:anchor=pad,ground=(defaultGround??=createTerrain(1220))}={}) {
  if(!Number.isFinite(anchor.x)||!Number.isFinite(anchor.z))throw new TypeError('Invalid landing coordinates')
  const home={x:anchor.x,z:anchor.z}
  const root=new T.Group()
  root.name='mars-northbound'
  scene.add(root)
  const scour=windScour()
  const cliffs=new T.Group()
  cliffs.name='north-fault'
  root.add(cliffs)
  const walls=createEscarpment(cliffs,ground,home)
  const shade=shadeFloor(root,[cliffs],(x,z)=>ground.height(home.x+x,home.z+z))
  const terrain=ribbon(root,ground,home,scour,shade)
  const arches=createRockArches(root,ground,home,terrain.flightAt)
  const details=createSurfaceDetail(root,ground,home)
  const scatterUpdate=scatter(root,ground,home)
  const {group,kit}=landing(root,ground,home)
  const landmarks=new T.Group()
  landmarks.position.set(-home.x,0,-home.z)
  root.add(landmarks)
  const districts=ground.districts?.filter(site=>{
    const dz=wrap(site.z-home.z,ground.size)
    return Math.abs(wrap(site.x-home.x,ground.size))<=124 && dz<=124 && dz>=-northbound(2,9)-124
  })
  const field=createFieldScenes(landmarks,{...ground,districts})
  const pilot=new T.Vector3()
  let disposed=false
  function update(chapter,t,elapsed,ending=-1,low=false) {
    if(disposed)return
    root.visible=ending<0 && chapter<=2 && (chapter!==2||t<9)
    if(!root.visible)return
    const d=northbound(chapter,t)
    terrain.update(d,low)
    walls(d,low)
    arches(d,low)
    details(d,low)
    const ascent=chapter===2?smoothstep(t,0,9):0
    const flight=terrain.flightAt(d)+ascent*226
    root.position.set(0,-flight,d)
    group.visible=d<69
    if(group.visible)kit.update(elapsed)
    scatterUpdate(d,low)
    pilot.set(home.x,flight,home.z-d)
    field.update(pilot,elapsed)
  }
  function dispose(){
    if(disposed)return
    disposed=true
    scour.dispose()
    kit.dispose()
    field.dispose()
    root.removeFromParent()
    const resources=new Set()
    root.traverse(o=>{
      if(o.isInstancedMesh)o.dispose()
      if(o.isMesh){resources.add(o.geometry);resources.add(o.material)}
    })
    resources.forEach(o=>o.dispose())
  }
  return {update,dispose}
}
