import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {delta} from '../planet/terrain.mjs'

const {smoothstep,lerp,clamp}=T.MathUtils
const duration=6.5
const down=new T.Vector3(0,-1,0)

// Cross-sections of the cheek, jaw, bridge and chin. The animated features
// sample the same surface as the head, including during a three-quarter view.
const jaw=y=>1-.20*smoothstep(-y,.055,.172)
const chin=y=>-.047*smoothstep(-y,.041,.178)
function skinZ(x,y){
  const d=1-(x/(.146*jaw(y)))**2-(y/.179)**2
  return chin(y)-.163*Math.sqrt(Math.max(0,d))
    -.015*Math.exp(-((x/.015)**2+((y+.024)/.041)**2))
    -.018*Math.exp(-((x/.019)**2+((y+.049)/.014)**2))
}

// The eyelids slide over a full-sized iris. Each vertical slice clips the
// sclera, iris and catchlight against the same lids. One draw for both eyes,
// brows and the changing curve of the lips, with no texture or canvas.
function expression(head,material,low){
  const n=low?16:24,stride=2*(n+1)
  const geometry=new T.BufferGeometry(),faces=[]
  const colours=[0xfff4e6,0x442133,0x995030,0x241827,0xffffec,0x321d27,0x38202a]
  const strips=[...colours,...colours,0x9e4443,0x5e2230,0xee906e]
  const position=new T.Float32BufferAttribute(new Float32Array(strips.length*stride*3),3)
  const rgb=new Float32Array(position.array.length)
  for(let i=0;i<strips.length;i++){
    const c=new T.Color(strips[i])
    for(let j=0;j<stride;j++)c.toArray(rgb,(i*stride+j)*3)
    for(let j=0;j<n;j++){
      const k=i*stride+2*j
      faces.push(k,k+1,k+2,k+2,k+1,k+3)
    }
  }
  geometry.setAttribute('position',position.setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('color',new T.BufferAttribute(rgb,3))
  geometry.setIndex(faces)
  geometry.boundingSphere=new T.Sphere(new T.Vector3(0,-.025,-.14),.145)
  const features=new T.Mesh(geometry,material)
  head.add(features)
  let offset,x,depth,bottom,top
  function edge(i,lo,hi){
    const k=offset+i*stride
    const lift=depth+i*.00063
    position.setXYZ(k,x,lo,skinZ(x,lo)-lift)
    position.setXYZ(k+1,x,hi,skinZ(x,hi)-lift)
  }
  function disc(i,dx,y,r){
    const h=Math.sqrt(Math.max(0,r*r-dx*dx))
    edge(i,clamp(y-h,bottom,top),clamp(y+h,bottom,top))
  }
  return (open,breath,exhale,smile,gaze)=>{
    for(let eye=0;eye<2;eye++)for(let j=0;j<=n;j++){
      const u=j*2/n-1,s=eye?1:-1,w=1-u*u
      offset=eye*stride*colours.length+2*j
      x=s*.055+.035*u
      depth=.002+.006*w
      const mid=.003+.001*s*u-.007*w*(1-open)
      bottom=mid-.012*w*open
      top=mid+.019*w*open
      edge(0,bottom,top)
      const dx=.035*u+.002*s+gaze*.007,dy=.006+.004*breath
      disc(1,dx,dy,.0155)
      disc(2,dx,dy-.002,.0126)
      disc(3,dx,dy+.001,.0096)
      disc(4,dx-.0045,dy+.006,.0036)
      edge(5,top-.002*w,top+.0007+.0026*w)
      const brow=.038+.011*w+.006*breath-.003*s*u-.004*smile
      edge(6,brow-.003*w,brow+.004*w)
    }
    for(let j=0;j<=n;j++){
      const u=j*2/n-1,w=1-u*u
      offset=2*stride*colours.length+2*j
      x=u*(.03+.009*smile-.012*exhale)
      depth=.002
      const lip=-.087+(.004+.005*smile)*u*u
      const gap=.0018+.008*exhale
      edge(0,lip-w*(gap+.004),lip+w*(gap+.003))
      edge(1,lip-w*gap,lip+w*gap)
      edge(2,lip-w*(gap+.003),lip-w*(gap+.001))
    }
    position.needsUpdate=true
  }
}

// Bake a warm key and a cool rim into one portrait batch. This keeps the
// night shot readable without relighting the whole landscape.
function portrait(low){
  const head=new T.Group()
  head.name='First breath'
  const parts=[],color=new T.Color(),light=new T.Vector3(-.47,.71,-.52).normalize()
  const material=new T.MeshBasicMaterial({vertexColors:true})
  function add(g,hex){
    const {normal}=g.attributes,colors=new Float32Array(normal.count*3)
    for(let i=0;i<normal.count;i++){
      const nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i)
      const d=light.x*nx+light.y*ny+light.z*nz
      const rim=Math.max(0,.78*nx+.45*ny+.44*nz)**5
      color.setHex(hex).multiplyScalar(.57+.43*d)
      color.r+=.083*rim
      color.g+=.145*rim
      color.b+=.23*rim
      color.toArray(colors,3*i)
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    g.deleteAttribute('normal')
    g.deleteAttribute('uv')
    parts.push(g)
  }
  function oval(hex,x,y,z,w,h,d,tilt=0){
    add(new T.SphereGeometry(1,12,9).scale(w,h,d).rotateZ(tilt).translate(x,y,z),hex)
  }
  function lock(hex,r,...points){
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    const g=new T.TubeGeometry(path,14,r,10,false),p=g.attributes.position
    const centre=new T.Vector3(),v=new T.Vector3()
    for(let i=0;i<=14;i++){
      path.getPointAt(i/14,centre)
      const size=.09+.93*Math.sin(i*Math.PI/14)**.58
      for(let j=0;j<=10;j++){
        const k=i*11+j
        v.fromBufferAttribute(p,k).sub(centre).multiplyScalar(size).add(centre)
        p.setXYZ(k,v.x,v.y,v.z)
      }
    }
    add(g,hex)
  }
  const skin=0xffbd87,hair=0x2c1b25
  const face=new T.SphereGeometry(1,low?44:60,low?32:42)
  const p=face.attributes.position
  for(let i=0;i<p.count;i++){
    const y=.179*p.getY(i),x=.146*jaw(y)*p.getX(i)
    p.setXYZ(i,x,y,p.getZ(i)<0?skinZ(x,y):.163*p.getZ(i)+chin(y))
  }
  face.computeVertexNormals()
  add(face,skin)
  const cheeks=face.attributes.color
  for(let i=0;i<p.count;i++){
    if(p.getZ(i)>0)continue
    const blush=Math.hypot((Math.abs(p.getX(i))-.079)/.047,(p.getY(i)+.041)/.034)
    const shadow=.18*smoothstep(p.getY(i),.042,.087)+.19*smoothstep(-p.getY(i),.12,.17)
    cheeks.setXYZ(i,cheeks.getX(i)*(1-shadow),cheeks.getY(i)*(1-shadow-.32*(1-smoothstep(blush,0,1))),cheeks.getZ(i)*(1-shadow))
  }
  add(new T.CylinderGeometry(.064,.073,.164,20).translate(0,-.167,.016),0xd48b61)
  for(const s of [-1,1]){
    oval(skin,.141*s,-.021,.003,.024,.039,.022)
    oval(0xdb805f,.156*s,-.022,-.008,.011,.024,.014)
    oval(0x974e43,.009*s,-.054,skinZ(.009,-.054),.004,.002,.003,.27*s)
    for(const [x,y] of [[.077,-.044],[.085,-.051],[.093,-.039]]){
      oval(0xb66849,s*x,y,skinZ(x,y),.0019,.0019,.002)
    }
  }
  // A continuous cap follows the hairline down behind both ears. Overlapping
  // tapered locks carry a soft highlight from the parting to the temple.
  const cap=new T.SphereGeometry(1,32,16,0,Math.PI*2,0,2.3),cp=cap.attributes.position
  for(let i=0;i<cp.count;i++){
    const a=Math.atan2(cp.getX(i),cp.getZ(i))
    const arc=(1-cap.attributes.uv.getY(i))*(1.14+1.12*smoothstep(Math.cos(a),-.83,.7))
    const nape=smoothstep(arc,1.82,2.26)
    cp.setXYZ(i,(.154-.025*nape)*Math.sin(a)*Math.sin(arc),
      .196*Math.cos(arc)+.004,.174*Math.cos(a)*Math.sin(arc)-.042*nape)
  }
  cap.computeVertexNormals()
  add(cap,hair)
  lock(0x402431,.037,[-.126,.076,-.064],[-.032,.158,-.109],[.081,.132,-.102],[.141,.033,-.039])
  lock(0x34202e,.034,[-.121,.074,-.081],[-.066,.118,-.131],[.026,.11,-.144],[.123,.065,-.076])
  lock(0x573040,.018,[-.074,.087,-.12],[.017,.084,-.152],[.096,.103,-.112],[.133,.051,-.063])
  lock(0x613039,.006,[-.069,.155,-.117],[-.007,.175,-.132],[.052,.157,-.131])
  for(const s of [-1,1])lock(hair,.022,[s*.112,.103,-.069],[s*.134,.065,-.065],[s*.142,-.012,-.042])
  lock(0xffba3b,.004,[-.143,.046,-.069],[-.132,.063,-.092],[-.115,.077,-.114])
  const mesh=new T.Mesh(mergeGeometries(parts),material)
  for(const part of parts)part.dispose()
  head.add(mesh)
  const express=expression(head,material,low)
  return {head,pose(age,breath,hour,gaze){
    const closed=smoothstep(age,2.29,2.52)*(1-smoothstep(age,3.18,3.56))
    const blink=smoothstep(age,4.14,4.21)*(1-smoothstep(age,4.23,4.36))
    const exhale=smoothstep(age,2.93,3.23)*(1-smoothstep(age,3.43,3.79))
    const smile=smoothstep(age,3.43,3.91)*(1-smoothstep(age,4.39,4.76))
    express(1-Math.max(closed,blink),breath,exhale,smile,gaze)
    head.rotation.set(.028+.229*breath-.025*exhale,-.086+.13*breath+.27*gaze,.037*breath-.03*gaze)
    const day=smoothstep(Math.sin(((hour??12)-6)*Math.PI/12),-.22,.24)
    material.color.setRGB(.55+.51*day,.63+.4*day,.83+.19*day)
  }}
}

// The pale beads cling to the curved visor as it tilts. Small leaves drift
// behind the pilot on the same breeze, sharing the droplets' draw call.
function breeze(torso){
  const dust=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({transparent:true,opacity:.8,depthWrite:false}),28)
  dust.name='Visor dew and leaves'
  dust.frustumCulled=false
  dust.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const pose=new T.Object3D(),colour=new T.Color()
  for(let i=0;i<28;i++){
    dust.setColorAt(i,colour.setHex(i%2?0xcaf8ff:i%6?0x9dd863:0xffc16a))
  }
  torso.add(dust)
  return {dust,update(age,hold,helmet,low){
    dust.visible=hold>0
    if(!dust.visible)return
    dust.count=low?8:28
    for(let i=0;i<dust.count;i++){
      const phi=2.4*i
      if(i%2){
        const u=.55*Math.sin(phi),v=.61+.19*Math.cos(i*5.6)-.018*age
        pose.position.set(.274*u,-.011+.208*v,-.133-.207*Math.sqrt(1-u*u-v*v))
          .applyQuaternion(helmet.quaternion).add(helmet.position)
        pose.quaternion.copy(helmet.quaternion)
        const d=hold*(.0024+.0011*Math.sin(7*age+phi))
        pose.scale.set(d,d*1.32,d)
      }else{
        const f=(age*.31+i*.618)%1
        const d=hold*(.023+.011*Math.sin(i))*Math.sin(Math.PI*f)**2
        pose.position.set(4*f-2,1.1+.69*Math.cos(phi+age*.66)+.19*Math.sin(age*3+phi),1+.53*Math.sin(phi))
        pose.rotation.set(2.6*age+phi,age*3+.42*i,phi+age)
        pose.scale.set(d*.47,d,d*.16)
      }
      pose.updateMatrix()
      dust.setMatrixAt(i,pose.matrix)
    }
    dust.instanceMatrix.needsUpdate=true
  }}
}

// The glove contacts the lower rim. Solve the actual two-link arm toward
// this point with a lateral elbow pole, including the curl of each wrist.
function grip(upper,side){
  const fore=upper.getObjectByName('Elbow'),wrist=fore.getObjectByName('Wrist')
  const a=fore.position.length(),length=wrist.position.length()
  const axis=new T.Vector3(),elbow=new T.Vector3(),toward=new T.Vector3()
  const shoulder=new T.Quaternion(),bend=new T.Quaternion(),inverse=new T.Quaternion(),hand=new T.Quaternion()
  const hinge=new T.Vector3(1,0,0)
  return (helmet,reach,raise,hold,breath)=>{
    upper.position.y+=.096*raise+.012*breath
    upper.position.z-=.048*raise
    hand.setFromAxisAngle(hinge,.098-.34*hold)
    const b=toward.copy(down).applyQuaternion(hand).multiplyScalar(.053).addScaledVector(down,length).length()
    bend.setFromUnitVectors(toward.normalize(),down)
    axis.set(side*(.296+.052*hold),-.155+.168*hold,.042+.044*hold).applyQuaternion(helmet.quaternion)
      .add(helmet.position).sub(upper.position)
    const d=clamp(axis.length(),Math.abs(a-b)+.0001,a+b-.0001)
    axis.normalize()
    const h=(a*a-b*b+d*d)/(2*d)
    elbow.set(side,-.2,-.51)
    elbow.addScaledVector(axis,-elbow.dot(axis)).normalize()
      .multiplyScalar(Math.sqrt(Math.max(0,a*a-h*h))).addScaledVector(axis,h)
    toward.copy(axis).multiplyScalar(d).sub(elbow).normalize()
    shoulder.setFromUnitVectors(down,elbow.normalize())
    bend.premultiply(inverse.setFromUnitVectors(down,toward)).premultiply(inverse.copy(shoulder).invert())
    upper.quaternion.slerp(shoulder,reach)
    fore.quaternion.slerp(bend,reach)
    wrist.quaternion.slerp(hand,reach)
  }
}

export function createFirstBreath(scene,ground,{pilot,camera}={}){
  const torso=pilot?.getObjectByName('Pressure suit')
  const helmet=torso?.getObjectByName('Helmet'),drill=torso?.getObjectByName('Core drill')
  if(!helmet||!camera?.isPerspectiveCamera)return {reset(){},render(){}}
  const arms=[-1,1].map(s=>grip(torso.getObjectByName('Shoulder '+s),s))
  const anchor=new T.Vector3(),point=new T.Vector3(),goal=new T.Quaternion(),orientation=new T.Quaternion()
  const rest=helmet.position.clone(),reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  let face,wind,friend,saved,after,zoom,drilling,bearing,flank,turn,side

  // Keep world input, the chase camera and the next crew update independent of
  // the shot, even when a frame leads straight into boarding or another camera.
  function restore(){
    if(!after)return
    if(scene.onAfterRender===finish)scene.onAfterRender=after
    after=null
    for(const {node,p,r,s} of saved){
      node.position.copy(p)
      // The world sets just Euler Y next tick. A quaternion round-trip at
      // yaw π would leave X and Z at π and reverse the next heading.
      if(node===camera)camera.quaternion.copy(orientation)
      else node.rotation.copy(r)
      node.scale.copy(s)
    }
    if(drill)drill.visible=drilling
    face.head.visible=false
    wind.dust.visible=false
    camera.zoom=zoom
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  function finish(renderer,root,view){
    const previous=after
    if(view===camera)restore()
    previous?.call(scene,renderer,root,view)
  }
  function reset(){
    restore()
    bearing=undefined
    flank=undefined
  }
  function begin(low){
    face=portrait(low)
    torso.add(face.head)
    wind=breeze(torso)
    friend=scene.getObjectByName('LUMI')
    const joints=[camera,pilot,torso,helmet,drill,friend]
    for(const side of [-1,1]){
      const upper=torso.getObjectByName('Shoulder '+side)
      joints.push(upper,upper.getObjectByName('Elbow'),upper.getObjectByName('Wrist'))
    }
    saved=joints.filter(Boolean).map(node=>({node,p:new T.Vector3(),s:new T.Vector3(),r:new T.Euler()}))
  }
  function nearby(out,location){
    const p=pilot.position
    return out.set(p.x+delta(location.x-p.x),location.y??p.y,p.z+delta(location.z-p.z))
  }
  // A pilot tending the greenhouse often faces its wall. Pick the shortest
  // unobstructed arc once, before starting the lift. Ignore distant lots.
  function frameDirection(e,obstacles){
    const start=Math.atan2(anchor.x,-anchor.z),preferred=start<0?-1:1
    const ship=scene.getObjectByName('KITE 01')?.position
    const sites=[]
    for(const b of [...(e?.buildings??[]),...(obstacles??[])]){
      const r=(b.radius??1.44)+.27
      nearby(point,b)
      const start=Math.hypot(point.x-pilot.position.x,point.z-pilot.position.z)
      if(start<r+6)sites.push({x:point.x,z:point.z,r,start})
    }
    function blocked(d){
      const {x,y,z}=point
      if(ground.height(x,z)>y-.3)return true
      if(ship){
        const dx=Math.abs(x-ship.x),dz=Math.abs(z-ship.z)
        if((dx<3.18&&dz<2.5)||(dx<1.52&&dz<3.82))return true
        if(dx<4.1&&Math.abs(z-ship.z+.85)<.8&&y<ship.y+2.3)return true
      }
      for(const b of sites){
        const clearance=Math.min(b.r,b.start+.29*d)
        if((x-b.x)**2+(z-b.z)**2<clearance*clearance)return true
      }
      return false
    }
    let best=Infinity
    for(const offset of [0,.4,.8,1.2,1.6,2,2.5,2.9])for(const s of [preferred,-preferred]){
      const end=s*(.43+offset),a=start-end
      const from=end+Math.atan2(Math.sin(a),Math.cos(a))
      let score=offset+.04*Math.abs(from-end)
      if(score>=best)continue
      for(const f of [2.9,2.2,1.8,1.45,1.15,.85]){
        const close=smoothstep(f,.92,2.67)
        const angle=lerp(from,end+s*.31*(1-close),smoothstep(f,0,1.67))
        const radius=lerp(Math.hypot(anchor.x,anchor.z),2.22,smoothstep(f,0,1.34))-.83*close
        for(let d=radius;d>.1;d-=.23){
          point.set(Math.sin(angle)*d,1.4,-Math.cos(angle)*d).applyQuaternion(pilot.quaternion).add(pilot.position)
          if(blocked(d)){
            score+=f>1.7?20:.68
            break
          }
        }
        if(score>=best)break
      }
      if(score<best){best=score;bearing=from;turn=s*offset;side=s}
    }
  }
  function frame(e,obstacles,age,phase,breath){
    if(reduced?.matches)return
    pilot.worldToLocal(nearby(anchor,camera.position))
    if(bearing===undefined)frameDirection(e,obstacles)
    const orbit=smoothstep(phase,0,1.67),close=smoothstep(phase,.92,2.67)
    const angle=lerp(bearing,side*(.74-.31*close),orbit)
    pilot.rotateY(-turn*orbit)
    const radius=lerp(Math.hypot(anchor.x,anchor.z),2.22,smoothstep(phase,0,1.34))-.83*close
    const height=lerp(anchor.y,1.43-.135*breath,orbit)
    point.set(Math.sin(angle)*radius,height,-Math.cos(angle)*radius)
    pilot.localToWorld(point)
    point.y=Math.max(point.y,ground.height(point.x,point.z)+.38)
    camera.position.copy(point)
    point.set(0,lerp(1.25,1.43+.06*breath,orbit),0)
    camera.lookAt(pilot.localToWorld(point))
    const portrait=Math.min(1,camera.aspect/1.08)
    camera.zoom=lerp(zoom,1.38,close)*lerp(1,portrait,smoothstep(phase,.25,1.38))
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if(friend?.visible){
      // Keep Lumi on its original side of the screen as the lens crosses
      // the shoulder. On a narrow display, let it peek above the pilot.
      const greet=smoothstep(phase,0,.88),narrow=1-smoothstep(camera.aspect,.88,1.65)
      nearby(friend.position,friend.position)
      if(!flank){
        pilot.worldToLocal(point.copy(friend.position))
        flank=point.x*Math.cos(bearing)+point.z*Math.sin(bearing)>0?-1:1
      }
      const offset=flank*lerp(1,.76-.18*narrow,close),depth=.66+.72*narrow
      point.set(-offset*Math.cos(angle)-depth*Math.sin(angle),
        1.49+.53*narrow+.14*breath+.04*Math.sin(age*5),
        -offset*Math.sin(angle)+depth*Math.cos(angle))
      friend.position.lerp(pilot.localToWorld(point),greet)
      const dx=friend.position.x-camera.position.x,dz=friend.position.z-camera.position.z
      goal.setFromAxisAngle(down,-Math.atan2(dx,dz))
      friend.quaternion.slerp(goal,greet)
      friend.rotateZ(-flank*breath*.21)
      const glance=1-smoothstep(Math.abs(age-4),.07,.47)
      friend.rotateX(.19*glance)
      return flank*glance
    }
  }
  function render(e,t,time,hour,low,context={}){
    restore()
    const left=t?.firstBreath,p=context.pilot
    if(!t?.breathable||!(left>0&&left<=duration)||!pilot.visible||context.director||context.riding||context.busy||
      context.phase&&context.phase!=='walking'||p?.grounded===false||p?.speed>.1)return reset()
    if(!face)begin(low)
    for(const {node,p,r,s} of saved){
      p.copy(node.position)
      r.copy(node.rotation)
      s.copy(node.scale)
    }
    orientation.copy(camera.quaternion)
    zoom=camera.zoom
    after=scene.onAfterRender
    scene.onAfterRender=finish
    const age=duration-left,phase=Math.min(left,age)
    const reach=smoothstep(phase,.08,.72),lift=smoothstep(phase,.74,1.24)
    const arc=.23+1.62*smoothstep(phase,1.24,1.98)
    const hold=smoothstep(phase,1.79,2.21)
    const breath=smoothstep(age,2.04,2.97)*(1-smoothstep(age,3.12,4.17))
    const bow=lift*(1-smoothstep(phase,1.44,1.96))
    torso.position.y+=.009*breath
    torso.rotateX(.063*breath-.064*bow)
    helmet.position.y=lerp(rest.y,.716+.466*Math.cos(arc),lift)-(.387-.012*breath)*hold
    helmet.position.z=lerp(rest.z,-.038-.5*Math.sin(arc),lift)+.024*hold
    helmet.rotation.x=lerp(helmet.rotation.x,(.46-.039*breath)*hold,reach)
    helmet.rotation.y*=1-reach
    if(drill){
      drilling=drill.visible
      drill.visible=drilling&&phase<.32
      if(drill.visible)drill.scale.multiplyScalar(1-smoothstep(phase,0,.32))
    }
    for(const pose of arms)pose(helmet,reach,lift*(1-smoothstep(phase,1.52,1.98)),hold,breath)
    face.head.visible=lift>0
    face.head.position.set(0,.752-.036*bow+.007*breath,-.018)
    const gaze=frame(e,context.obstacles,age,phase,breath)
    if(face.head.visible)face.pose(age,breath,hour,gaze??0)
    wind.update(age,reduced?.matches?0:hold,helmet,low)
  }
  return {reset,render}
}
