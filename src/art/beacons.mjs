import {
  BufferGeometry,Color,DoubleSide,Float32BufferAttribute,Group,MathUtils,Mesh,MeshBasicMaterial,Vector2,Vector3
} from 'three'
import {delta,wrap} from '../planet/terrain.mjs'

const {sin,cos,PI}=Math, {smoothstep}=MathUtils
const tint={canyon:0xdbabff,ice:0x91dcff,meteor:0xff9ecb}
const ink=0x161529,white=0xf5ffff
const radius=5, tolerance=PI/9, reach=18.4, laserHeight=1.18

// Bake the facets, lit edges and fades into one RGBA mesh per layer.
function layer(){
  const positions=[],colors=[],indices=[],color=new Color()
  function vertex([x,y,z=0],hex,alpha){
    positions.push(x,y,z)
    color.setHex(hex)
    colors.push(color.r,color.g,color.b,alpha)
  }
  function tri(a,b,c,hex,alpha=1){
    const i=positions.length/3
    vertex(a,hex,alpha)
    vertex(b,hex,alpha)
    vertex(c,hex,alpha)
    indices.push(i,i+1,i+2)
  }
  // A,B and C,D are the two ends of the strip.
  function strip(a,b,c,d,hex,alpha=1,end=alpha){
    const i=positions.length/3
    vertex(a,hex,alpha)
    vertex(b,hex,alpha)
    vertex(c,hex,end)
    vertex(d,hex,end)
    indices.push(i,i+1,i+2,i+2,i+1,i+3)
  }
  function stroke([x,y,z=0],[u,v],w,hex,alpha=1){
    const k=w/(2*Math.hypot(u-x,v-y)),dx=(v-y)*k,dy=(x-u)*k
    strip([x-dx,y-dy,z],[x+dx,y+dy,z],[u-dx,v-dy,z],[u+dx,v+dy,z],hex,alpha)
  }
  function mesh(name,distant=false){
    const geometry=new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
    geometry.setAttribute('color',new Float32BufferAttribute(colors,4))
    geometry.setIndex(indices)
    const material=new MeshBasicMaterial({
      vertexColors:true,transparent:true,depthWrite:false,depthTest:!distant,
      side:DoubleSide,forceSinglePass:true,fog:false,toneMapped:false
    })
    const obj=new Mesh(geometry,material)
    obj.name=name
    obj.raycast=()=>{}
    return obj
  }
  return {tri,strip,stroke,mesh}
}

// Same diamond and colours as the survey chart. No screen-space labels.
function pennant({kind,id,step,total}){
  const {tri,strip,stroke,mesh}=layer(),color=tint[id]
  for(const w of [.24,.045]){
    strip([-w,-1],[w,-1],[-w*.45,-3.5],[w*.45,-3.5],color,w>.1?.19:.95,0)
  }
  for(const [r,c,a] of [[1.14,ink,.8],[1,color,1],[.81,ink,.98]]){
    strip([0,r],[-r,0],[r,0],[0,-r],c,a)
  }
  for(const s of [-1,1]){
    if(kind==='align'){
      tri([0,.58],[s*.39,-.29],[0,-.07],s>0?color:white)
    }else if(kind==='drill'){
      tri([0,.56],[s*.31,.05],[0,-.5],s>0?color:white)
      stroke([s*.47,.02],[s*.27,-.29],.105,color)
    }else if(kind==='pass'){
      stroke([s*.35,-.25],[s*.35,.09],.15,white)
      stroke([s*.36,.05],[0,.39],.15,color)
    }else{
      tri([0,.37],[s*.32,.03],[0,-.23],s>0?color:white)
      stroke([s*.39,-.1],[0,-.47],.13,white)
    }
  }
  for(let i=0;i<total;i++){
    const x=(i-(total-1)*.5)*.3
    stroke([x-.1,1.24],[x+.1,1.24],.11,i===step-1?white:color,i<step?1:.32)
  }
  const flag=mesh('Survey pennant',true)
  // A ridge behind the rover can pitch the camera past the horizon. Keep
  // the icon between the HUD margins without changing its horizontal bearing.
  const view=new Vector3(),viewport=new Vector2()
  let above=false
  flag.frustumCulled=false
  flag.onBeforeRender=(renderer,_scene,camera)=>{
    const height=renderer?.getSize(viewport).y||720
    view.setFromMatrixPosition(flag.parent.matrixWorld)
    view.y+=1
    const pin=(1-view.project(camera).y)*height*.5
    view.setFromMatrixPosition(flag.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
    if(view.z>=0)return
    const pixel=-2*view.z/(height*camera.projectionMatrix.elements[5])
    const r=MathUtils.clamp(flag.scale.x/pixel,10,18),size=r*pixel
    // Allow for the navigation pin and its distance caption. Hysteresis
    // prevents alternating sides as the suspension moves over a crest.
    if(pin>height*.49)above=true
    if(pin<height*.44)above=false
    const y=above ? Math.min(height*.58,pin)-46-1.22*r
                  : Math.max(Math.min(140,height*.33),pin)+15+1.32*r
    view.y=(height*.5-y)*pixel
    flag.matrixWorld.makeScale(size,size,size).setPosition(view).premultiply(camera.matrixWorld)
  }
  flag.onAfterRender=()=>flag.matrixWorld.multiplyMatrices(flag.parent.matrixWorld,flag.matrix)
  return flag
}

function polar(point,a,r){
  return point(r*sin(a),-r*cos(a))
}

// Sample both edges of each short ribbon on the terrain triangulation.
function arc(art,point,r,w,start,end,color,alpha=1){
  const n=Math.ceil((end-start)*r/.48)
  let a=polar(point,start,r-w/2),b=polar(point,start,r+w/2)
  for(let i=1;i<=n;i++){
    const angle=start+(end-start)*i/n
    const c=polar(point,angle,r-w/2),d=polar(point,angle,r+w/2)
    art.strip(a,b,c,d,color,alpha)
    a=c
    b=d
  }
}

function compass(art,pulse,point){
  const color=tint.canyon
  // 10 degree divisions, with the accepted +/-20 degree sector picked out.
  for(let i=0;i<36;i++){
    const a=i*PI/18,major=i%9===0,edge=i===2||i===34
    const r=edge?3.88:major?4.12:4.49,w=(major||edge) ? .019 : .009
    art.strip(polar(point,a-w,r),polar(point,a+w,r),
      polar(point,a-w,4.78),polar(point,a+w,4.78),major||edge?white:color,.95)
  }
  arc(art,point,radius,.35,-tolerance,tolerance,color,.82)
  arc(art,point,radius,.09,-tolerance,tolerance,white)
  for(const z of [-2.8,-4.35]){
    for(const s of [-1,1]){
      art.strip(point(0,z),point(0,z+.42),point(s*.83,z+.8),point(s*.83,z+1.07),white,.91)
    }
  }

  // One straight ray above the ridge. Falling terrain mustn't bend the beam.
  const start=laserHeight
  let rise=0
  for(let i=1;i<=46;i++){
    const d=reach*i/46
    rise=Math.max(rise,(point(0,-d)[1]+.2-start)/d)
  }
  const end=start+rise*reach
  for(const [w,c,a] of [[.115,color,.3],[.03,white,.94]]){
    art.strip([-w,start,0],[w,start,0],[-w,end,-reach],[w,end,-reach],c,a)
    art.strip([0,start-w,0],[0,start+w,0],[0,end-w,-reach],[0,end+w,-reach],c,a)
  }
  for(const s of [-1,1]){
    art.stroke([s*.67,end,-reach],[0,end+.67],.085,color)
    art.stroke([s*.67,end,-reach],[0,end-.67],.085,color)
    pulse.stroke([s*.34,0],[0,.34],.065,white)
    pulse.stroke([s*.34,0],[0,-.34],.065,white)
  }
  return rise
}

function arch(art,pulse,point){
  const color=tint.meteor
  let top=4.5
  for(let x=-radius;x<=radius;x+=.5)top=Math.max(top,point(x,0)[1]+4.15)
  for(const s of [-1,1]){
    const foot=point(s*radius,0,-.1)
    const rail=[foot,[s*radius,top-1.65],[s*4.4,top-.68],[s*3.2,top],[0,top]]
    // Give the open frame a luminous edge even when seen side-on.
    for(let i=1;i<rail.length;i++){
      const [x,y]=rail[i-1],[u,v]=rail[i]
      art.strip([x,y,-.21],[x,y,.21],[u,v,-.21],[u,v,.21],color,.58)
    }
    for(const [w,c,a] of [[.36,ink,.66],[.23,color,.87],[.064,white,1]]){
      for(let i=1;i<rail.length;i++)art.stroke(rail[i-1],rail[i],w,c,a)
    }
    for(let i=0;i<3;i++){
      const y=foot[1]+.35+.32*i
      art.stroke([s*4.81,y],[s*5.19,y+.13],.14,white)
    }
    // Inward arrows leave a clear opening, including from the reverse side.
    const y=point(s*3.8,0,1.85)[1]
    for(const v of [-1,1]){
      art.stroke([s*4.3,y+v*.46],[s*3.85,y],.16,color)
      pulse.stroke([s*3.75,y+v*.46],[s*3.3,y],.14,white)
    }
  }
}

function sample(art,pulse,point,drill){
  const color=drill?tint.ice:tint.meteor
  const ice=[0x3084da,0x70dcff,white,0x4d99f4,0x165aa9,0xa9fbff]
  const stone=[0x452541,0x773459,0xa45372,0x502743,0x301f3d,0xd55c83]
  const facets=drill?ice:stone
  function shard(x,z,r,h,lean){
    const y=point(x,z)[1]+(drill?-.19:.24)
    const edge=(i,f)=>{
      const a=i*PI/3
      const width=drill?r:r*(i%2 ? .83 : 1.12)
      return [x+lean*f+width*sin(a),y+h*f,z+width*cos(a)]
    }
    const tip=[x+lean,y+h,z-.1],base=[x,y,z]
    for(let i=0;i<6;i++){
      const a=edge(i,.67),b=edge(i+1,.67)
      if(drill){
        art.strip(edge(i,0),edge(i+1,0),a,b,facets[i],.36,.82)
      }else{
        art.tri(base,b,a,facets[i],.98)
        art.tri(a,b,edge(i,.57),color,.91)
      }
      art.tri(a,b,tip,facets[(i+2)%6],.94)
    }
  }
  if(drill){
    shard(-.6,.08,.32,1.47,-.37)
    shard(.56,-.16,.37,1.74,.45)
    shard(0,0,.5,2.38,-.08)
    arc(art,point,1.5,.15,0,2*PI,color)
  }else{
    shard(0,0,.8,1.46,.25)
    for(let i=0;i<4;i++){
      const a=i*PI/2
      arc(art,point,1.55,.24,a-.51,a+.51,color)
      for(const s of [-1,1]){
        const foot=polar(point,a+s*.51,1.55)
        art.stroke(foot,[foot[0],foot[1]+.54],.09,white)
      }
    }
  }
  // The collars travel down the drill core or lift away from the specimen.
  for(let i=0;i<3;i++){
    const a=i*2*PI/3
    arc(pulse,(x,z)=>[x,0,z],1.12,.11,a,a+1.62,white)
  }
}

function field(marker,ground,bearing){
  const {kind,id,x,y,z}=marker
  // Fix a gate to the incoming track when first approached. Never swivel
  // under the rover. For scans, local -Z maps to (sin(yaw), -cos(yaw)).
  const yaw=marker.yaw??(kind==='pass'?bearing:0),s=sin(yaw),c=cos(yaw)
  function point(u,v,lift=.09){
    const h=ground.height(wrap(x+u*c-v*s),wrap(z+u*s+v*c))
    return [u,h-y+lift,v]
  }
  const art=layer(),pulse=layer()
  for(let i=0;i<8;i++){
    const a=i*PI/4
    arc(art,point,radius,.21,a+.035,a+PI/4-.035,ink,.44)
    arc(art,point,radius,.105,a+.035,a+PI/4-.035,tint[id],.92)
  }
  if(kind==='align')marker.rise=compass(art,pulse,point)
  else if(kind==='pass')arch(art,pulse,point)
  else sample(art,pulse,point,kind==='drill')
  const base=art.mesh(kind),signal=pulse.mesh(kind+' pulse')
  base.rotation.y=-yaw
  signal.renderOrder=1
  base.add(signal)
  marker.group.add(base)
  marker.base=base
  marker.signal=signal
}

function animate({kind,signal,rise},time,opacity){
  const phase=time*.68%1
  signal.material.opacity=sin(PI*phase)*opacity
  if(kind==='align'){
    const d=phase*reach
    signal.position.set(0,laserHeight+rise*d,-d)
  }else if(kind==='pass'){
    signal.scale.x=1-.23*phase
  }else{
    signal.rotation.y=time*1.8
    signal.position.y=.22+2.14*(kind==='drill'?1-phase:phase)
  }
}

function release(group){
  group.removeFromParent()
  group.traverse(obj=>{
    if(!obj.isMesh)return
    obj.geometry.dispose()
    obj.material.dispose()
  })
}

export function createBeacons(scene,ground){
  const root=new Group(),markers=new Map()
  root.name='Rover survey'
  scene.add(root)

  function update(targets,player,time,riding,low){
    if(!root.parent)return
    for(const marker of markers.values())marker.group.visible=false
    // The surface fog follows daylight. Keep the unlit marks softer at night.
    const fog=scene.fog?.color
    const light=fog?.isColor ? .76+.24*smoothstep(fog.r+fog.g,.1,1) : 1
    let eye=player.y
    for(const target of targets){
      const {id,name,kind,x,z,step,total}=target
      const dx=delta(x-player.x),dz=delta(z-player.z),range=Math.hypot(dx,dz)
      let m=markers.get(id)
      if(!riding&&range>=18){
        if(m?.base)m.base.visible=false
        continue
      }
      const yaw=Number.isFinite(target.yaw)?target.yaw:undefined
      if(!m||m.x!==x||m.z!==z||m.yaw!==yaw||m.kind!==kind||m.step!==step||m.total!==total){
        if(m)release(m.group)
        const group=new Group(),flag=pennant(target)
        group.name=id+' · '+name+' '+step+'/'+total
        group.add(flag)
        root.add(group)
        m={id,kind,x,y:ground.height(wrap(x),wrap(z)),z,yaw,step,total,group,flag}
        markers.set(id,m)
      }
      m.group.visible=true
      m.group.position.set(player.x+dx,m.y,player.z+dz)
      const beat=.945+.055*sin(time*3+step)
      const far=riding?smoothstep(range,16,26):0
      m.flag.visible=far>0
      if(m.flag.visible){
        // The map diagonal extends beyond the camera far plane. Keep just
        // the pennant on a shorter ray, with the same bearing and angular size.
        const k=Math.min(1,120/range),scale=.48+.014*range
        eye??=ground.height(wrap(player.x),wrap(player.z))
        const h=MathUtils.clamp(m.y-eye+4+scale,2,4+range*.026)
        m.flag.position.set(dx*(k-1),eye-m.y+h*k,dz*(k-1))
        m.flag.rotation.y=Math.atan2(-dx,-dz)
        m.flag.scale.setScalar(scale*k)
        m.flag.material.opacity=far*beat*light
      }
      const near=riding?1-smoothstep(range,22,low?30:40):.32*(1-smoothstep(range,9,18))
      // Reacquire a different approach only while the old arch is faded out.
      const returning=kind==='pass'&&yaw===undefined&&!m.base?.visible
      if(near>0&&(!m.base||returning)){
        const bearing=range>.01?Math.atan2(dx,-dz):player.heading??0
        if(!m.base||Math.abs(cos(bearing+m.base.rotation.y))<.8){
          if(m.base)release(m.base)
          field(m,ground,bearing)
        }
      }
      if(!m.base)continue
      m.base.visible=near>0
      if(!m.base.visible)continue
      m.base.material.opacity=near*beat*light
      m.signal.visible=!!riding&&!low
      if(m.signal.visible)animate(m,time,near*light)
    }
  }

  function dispose(){
    release(root)
    markers.clear()
    root.clear()
  }
  return {update,dispose}
}
