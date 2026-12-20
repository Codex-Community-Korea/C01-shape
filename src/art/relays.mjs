import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {delta,distance,SIZE} from '../planet/terrain.mjs'

// The survey kit uses a tall cross. A relay has a short pressure bottle,
// a ribbed foot for the hose and a lamp readable from either direction.
const dock={x:134.55,z:142.4,run:0}, limit=8, reach=19, air=10
const blue=0x166fe9, navy=0x17263d, metal=0x8597ab, white=0xe4eff6

function bottle(lamps){
  const parts=[]
  function piece(g,tint,x,y,z){
    g.translate(x,y,z)
    if(!lamps){
      const color=new T.Color(tint), rgb=new T.BufferAttribute(new Float32Array(3*g.attributes.position.count),3)
      for(let i=0;i<rgb.count;i++)rgb.setXYZ(i,color.r,color.g,color.b)
      g.setAttribute('color',rgb)
    }
    parts.push(g)
  }
  function band(tint,y,h,base,top=base){
    piece(new T.CylinderGeometry(top,base,h,14),tint,0,y,0)
  }
  if(lamps){
    band(null,.182,.035,.299)
    band(null,1.12,.063,.226)
    band(null,1.235,.095,.116,.074)
  }else{
    band(navy,-.018,.24,.34,.31)
    band(metal,.115,.073,.343,.315)
    band(navy,.204,.13,.293)
    band(blue,.287,.099,.27,.221)
    band(blue,.651,.655,.221)
    band(white,.928,.108,.226)
    band(white,1.015,.081,.222,.169)
    band(navy,1.067,.06,.237)
    band(navy,1.166,.045,.236,.17)
    for(const y of [.372,.816])band(metal,y,.041,.236)
    for(let i=0;i<4;i++){
      const angle=i*Math.PI/2, dx=Math.sin(angle),dz=Math.cos(angle)
      const bar=(tint,y,d,w,h,depth)=>piece(new T.BoxGeometry(w,h,depth).rotateY(angle),tint,dx*d,y,dz*d)
      bar(navy,.12,.307,.15,.19,.127)
      bar(metal,.122,.37,.119,.104,.044)
      bar(blue,.122,.395,.078,.066,.023)
      bar(navy,.588,.218,.09,.335,.027)
      for(let j=0;j<3;j++)bar(white,.51+.075*j,.234,.053,.042,.012)
    }
  }
  const geometry=mergeGeometries(parts)
  parts.forEach(g=>g.dispose())
  return geometry
}

// Display one short route from the supply dock to each powered relay.
// Connectivity itself belongs to planet/relay, including when a link is removed.
function paths(nodes){
  const live=[dock], links=[]
  while(live.length<=nodes.length){
    let from,to,best=Infinity
    for(const a of live)for(const b of nodes){
      if(!b.connected||live.includes(b))continue
      const length=distance(a,b)
      if(length>1e-6&&length<=reach+1e-8&&length<best){from=a;to=b;best=length}
    }
    if(!to)break
    to.run=from.run+best
    live.push(to)
    const dx=delta(to.x-from.x),dz=delta(to.z-from.z)
    links.push({x:to.x-dx,z:to.z-dz,dx:dx/best,dz:dz/best,length:best,offset:from.run})
  }
  return links
}

// Each metre cell in terrain.mjs is split at x+z = integer. Cutting the
// hose at those three families of edges follows even a narrow ridge.
function breaks(link){
  const {x,z,dx,dz,length}=link
  const cuts=[0,length]
  for(const [start,rate] of [[x,dx],[z,dz],[x+z,dx+dz]]){
    if(Math.abs(rate)<1e-8)continue
    const end=start+length*rate
    for(let n=Math.floor(Math.min(start,end))+1;n<Math.max(start,end);n++)cuts.push((n-start)/rate)
  }
  return cuts.sort((a,b)=>a-b)
}

export function createRelayView(scene,ground){
  const root=new T.Group()
  root.name='O₂ · relay network'
  root.visible=false
  scene.add(root)
  function batch(name,geometry,material,capacity){
    const mesh=new T.InstancedMesh(geometry,material,capacity)
    mesh.name=name
    mesh.count=0
    mesh.frustumCulled=false
    root.add(mesh)
    return mesh
  }
  const vessel=batch('Relay · pressure bottle',bottle(false),
    new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.28}),limit)
  const lamps=batch('Relay · status',bottle(true),new T.MeshBasicMaterial({toneMapped:false}),limit)
  const cable=batch('Relay · hose',new T.CylinderGeometry(.045,.045,1,6,1,true),
    new T.MeshStandardMaterial({color:0x18386a,roughness:.62,emissive:0x081932}),limit*64)
  // Up to four pulses per 19 m link. Each can cross one edge of each family.
  const flow=batch('Relay · oxygen flow',new T.CylinderGeometry(.056,.056,1,7),
    new T.MeshBasicMaterial({color:0x74eaff,toneMapped:false}),limit*16)
  flow.instanceMatrix.setUsage(T.DynamicDrawUsage)
  vessel.receiveShadow=cable.receiveShadow=true
  const up=new T.Vector3(0,1,0),direction=new T.Vector3(),pose=new T.Object3D(),color=new T.Color()
  const cyan=new T.Color(0x6cefff),orange=new T.Color(0xff6216)
  const circle=new T.RingGeometry(air-.027,air+.027,160).rotateX(-Math.PI/2)
  const rim=new T.Mesh(circle,new T.MeshBasicMaterial({
    color:0x72e7ff,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,toneMapped:false
  }))
  rim.name='Relay · oxygen radius'
  rim.visible=false
  root.add(rim)
  let nodes=[],links=[],nearest=null

  function span(mesh,link,a,b){
    const x=link.x+a*link.dx,z=link.z+a*link.dz
    const u=link.x+b*link.dx,v=link.z+b*link.dz
    const y=ground.height(x,z),h=ground.height(u,v)
    direction.set(u-x,h-y,v-z)
    pose.scale.set(1,direction.length()+.022,1)
    pose.quaternion.setFromUnitVectors(up,direction.normalize())
    pose.position.set((x+u)/2,(y+h)/2+.057,(z+v)/2)
    pose.updateMatrix()
    mesh.setMatrixAt(mesh.count++,pose.matrix)
  }
  function layout(relays,p){
    nearest=null
    nodes=relays.slice(0,limit).map(r=>({
      px:r.x,pz:r.z,x:p.x+delta(r.x-p.x),z:p.z+delta(r.z-p.z),
      y:ground.height(r.x,r.z),connected:r.connected
    }))
    links=paths(nodes)
    vessel.count=lamps.count=nodes.length
    nodes.forEach((node,i)=>{
      pose.matrix.makeTranslation(node.x,node.y,node.z)
      vessel.setMatrixAt(i,pose.matrix)
      lamps.setMatrixAt(i,pose.matrix)
    })
    cable.count=0
    for(const line of links){
      line.cuts=breaks(line)
      let last=0
      for(const s of line.cuts){
        if(s-last<1e-5)continue
        span(cable,line,last,s)
        last=s
      }
    }
    for(const mesh of [vessel,lamps,cable])mesh.instanceMatrix.needsUpdate=true
  }
  function update(relays,player,time,low=false){
    root.visible=!!relays?.length
    if(!root.visible){
      nodes.length=links.length=0
      vessel.count=lamps.count=cable.count=flow.count=0
      rim.visible=false
      nearest=null
      return
    }
    // Snap to the nearest map copy without re-uploading a stationary network.
    if(nodes.length!==Math.min(limit,relays.length)||nodes.some((n,i)=>{
      const r=relays[i]
      return n.px!==r.x||n.pz!==r.z||n.connected!==r.connected||
        Math.abs(n.x-player.x)>SIZE/2||Math.abs(n.z-player.z)>SIZE/2
    }))layout(relays,player)
    vessel.castShadow=!low
    let closest=null,best=air+5
    const blink=.5+.5*Math.cos(6*time)
    color.copy(orange).multiplyScalar(.38+.62*blink)
    for(let i=0;i<nodes.length;i++){
      const n=nodes[i]
      lamps.setColorAt(i,n.connected?cyan:color)
      if(!n.connected||Math.abs((player.y??n.y)-n.y)>=air)continue
      const d=distance(player,n)
      if(d<best){closest=n;best=d}
    }
    lamps.instanceColor.needsUpdate=true
    flow.count=0
    const period=low?9:5
    for(const line of links){
      const start=T.MathUtils.euclideanModulo(time*3.8-line.offset,period)
      let i=0
      for(let s=start;s<line.length;s+=period){
        let a=s
        const end=Math.min(s+.39,line.length)
        while(line.cuts[i]<end){
          const b=line.cuts[i++]
          if(b-a<1e-5)continue
          span(flow,line,a,b)
          a=b
        }
        if(end-a>=1e-5)span(flow,line,a,end)
      }
    }
    flow.instanceMatrix.needsUpdate=true
    rim.visible=!!closest
    if(closest&&nearest!==closest){
      rim.position.set(closest.x,0,closest.z)
      const attr=circle.attributes.position
      for(let i=0;i<attr.count;i++){
        attr.setY(i,ground.height(closest.x+attr.getX(i),closest.z+attr.getZ(i))+.055)
      }
      attr.needsUpdate=true
      circle.computeBoundingSphere()
    }
    nearest=closest
    rim.material.opacity=.5*(1-T.MathUtils.smoothstep(best,air+1,air+5))
  }
  function dispose(){
    root.removeFromParent()
    for(const mesh of root.children){
      if(mesh.isInstancedMesh)mesh.dispose()
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    root.clear()
  }
  return {update,dispose}
}
