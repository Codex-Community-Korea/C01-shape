import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {delta} from '../planet/terrain.mjs'

const {smoothstep,lerp,clamp}=T.MathUtils
const duration=6.5
const down=new T.Vector3(0,-1,0)

// Small, joint-local batches. A soft, baked visor light keeps the face readable
// at night without compiling a point-light variant of every material on Mars.
function portrait(){
  const head=new T.Group()
  head.name='First breath'
  const parts=[],color=new T.Color(),light=new T.Vector3(-.36,.64,-.69).normalize()
  const material=new T.MeshBasicMaterial({vertexColors:true})
  function add(g,hex){
    const {normal}=g.attributes,colors=new Float32Array(normal.count*3)
    for(let i=0;i<normal.count;i++){
      const d=light.x*normal.getX(i)+light.y*normal.getY(i)+light.z*normal.getZ(i)
      color.setHex(hex).multiplyScalar(.69+.34*d).toArray(colors,3*i)
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    // The portrait shader only needs positions and baked colours.
    g.deleteAttribute('normal')
    g.deleteAttribute('uv')
    parts.push(g)
  }
  function oval(hex,x,y,z,w,h,d,tilt=0,n=16){
    add(new T.SphereGeometry(1,n,Math.ceil(n*.7)).scale(w,h,d).rotateZ(tilt).translate(x,y,z),hex)
  }
  function line(hex,r,...points){
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    add(new T.TubeGeometry(path,12,r,6,false),hex)
  }
  function batch(y=0,z=0){
    const mesh=new T.Mesh(mergeGeometries(parts),material)
    for(const part of parts)part.dispose()
    parts.length=0
    mesh.position.set(0,y,z)
    head.add(mesh)
    return mesh
  }
  const skin=0xffbe8f,hair=0x392331,ink=0x221927
  const face=new T.SphereGeometry(1,36,24)
  const p=face.attributes.position
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),chin=1-.16*Math.max(0,-y)**2
    p.setXYZ(i,.161*chin*p.getX(i),.177*y,.166*p.getZ(i))
  }
  face.computeVertexNormals()
  add(face,skin)
  const cheeks=face.attributes.color
  for(let i=0;i<p.count;i++){
    if(p.getZ(i)>0)continue
    const blush=Math.hypot((Math.abs(p.getX(i))-.088)/.044,(p.getY(i)+.052)/.025)
    cheeks.setY(i,cheeks.getY(i)*(1-.31*(1-smoothstep(blush,0,1))))
  }
  add(new T.CylinderGeometry(.066,.076,.164,22).translate(0,-.167,.016),0xd98e63)
  oval(skin,0,-.046,-.161,.016,.013,.014)
  for(const s of [-1,1]){
    oval(skin,.157*s,-.021,.003,.027,.041,.026)
    oval(0xe58167,.172*s,-.022,-.008,.012,.024,.017)
    for(const [x,y] of [[.079,-.053],[.088,-.06],[.097,-.048]]){
      const z=-.166*Math.sqrt(1-(x/(.161*(1-.16*(y/.177)**2)))**2-(y/.177)**2)
      oval(0xc17055,s*x,y,z,.003,.003,.003,0,8)
    }
    line(hair,.005,[.028*s,.036,-.16],[.056*s,.046,-.152],[.083*s,.044,-.137],[.097*s,.037,-.126])
  }
  // Swept fringe, side locks and the small gold clip matching the collar.
  oval(hair,0,.055,.031,.173,.154,.163,0,26)
  for(const s of [-1,1])oval(hair,.148*s,.04,-.031,.023,.062,.061,-s*.12)
  oval(0x4b2d34,.034,.129,-.088,.133,.071,.092,.39,24)
  oval(hair,-.105,.106,-.069,.055,.083,.068,.55,22)
  oval(0x583038,.078,.098,-.113,.092,.031,.042,.5)
  line(0x915143,.003,[-.035,.139,-.168],[.032,.152,-.18],[.089,.176,-.139])
  line(0x814038,.002,[-.032,.123,-.172],[.019,.134,-.181],[.061,.151,-.169])
  line(0xffba3b,.006,[-.152,.054,-.065],[-.144,.068,-.107],[-.125,.079,-.134])
  batch()
  for(const s of [-1,1]){
    oval(0xfff8e6,s*.061,0,0,.028,.034,.013)
    oval(ink,s*.059,.002,-.006,.022,.032,.014)
    oval(0x995034,s*.059,-.014,-.013,.015,.012,.006)
    oval(ink,s*.059,.002,-.013,.014,.023,.009)
    oval(0xfffef8,s*.059+.006,.014,-.021,.006,.007,.003)
  }
  const eyes=batch(-.013,-.154)
  for(const s of [-1,1]){
    line(ink,.004,[s*.032,-.01,-.167],[s*.062,-.019,-.158],[s*.091,-.009,-.139])
  }
  const lids=batch()
  line(0x853942,.004,[-.035,.005,.002],[-.018,-.005,-.005],[0,-.008,-.006],[.018,-.005,-.005],[.035,.005,.002])
  const smile=batch(-.083,-.146)
  oval(0x8b3840,0,0,0,.014,.011,.005)
  const lips=batch(-.083,-.149)
  return {head,pose(age,breath,hour){
    const closed=smoothstep(age,2.33,2.61)*(1-smoothstep(age,3.28,3.68))
    const blink=1-smoothstep(Math.abs(age-4.33),.014,.102)
    eyes.scale.y=Math.max(.04,1-Math.max(closed,blink))
    lids.visible=eyes.scale.y<.23
    eyes.visible=!lids.visible
    const part=smoothstep(age,2.08,2.58)*(1-smoothstep(age,3.09,3.55))
    smile.scale.set(1-part*.77,1-part,1)
    lips.scale.set(part,part,part)
    smile.visible=part<.63
    lips.visible=part>=.63
    head.rotation.set(.015+.27*breath,-.08+.15*breath,.055*breath)
    material.color.setScalar(hour<6||hour>18?.68:1)
  }}
}

// The glove contacts the lower rim. Solve the actual two-link arm toward
// this point with a lateral elbow pole, leaving the wrist along the forearm.
function grip(upper,side){
  const fore=upper.getObjectByName('Elbow'),wrist=fore.getObjectByName('Wrist')
  const a=fore.position.length(),b=wrist.position.length()+.053
  const axis=new T.Vector3(),elbow=new T.Vector3(),toward=new T.Vector3()
  const shoulder=new T.Quaternion(),bend=new T.Quaternion(),inverse=new T.Quaternion()
  return (helmet,reach,raise,hold)=>{
    upper.position.y+=.096*raise
    upper.position.z-=.048*raise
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
    bend.setFromUnitVectors(down,toward).premultiply(inverse.copy(shoulder).invert())
    upper.quaternion.slerp(shoulder,reach)
    fore.quaternion.slerp(bend,reach)
    wrist.quaternion.slerp(inverse.identity(),reach)
  }
}

export function createFirstBreath(scene,ground,{pilot,camera}={}){
  const torso=pilot?.getObjectByName('Pressure suit')
  const helmet=torso?.getObjectByName('Helmet'),drill=torso?.getObjectByName('Core drill')
  if(!helmet||!camera?.isPerspectiveCamera)return {reset(){},render(){}}
  const arms=[-1,1].map(s=>grip(torso.getObjectByName('Shoulder '+s),s))
  const anchor=new T.Vector3(),point=new T.Vector3(),goal=new T.Quaternion(),orientation=new T.Quaternion()
  const rest=helmet.position.clone(),reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  let face,friend,saved,after,zoom,drilling,bearing,flank,turn,side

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
  function begin(){
    face=portrait()
    torso.add(face.head)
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
      const end=s*(.18+offset),a=start-end
      const from=end+Math.atan2(Math.sin(a),Math.cos(a))
      let score=offset+.04*Math.abs(from-end)
      if(score>=best)continue
      for(const f of [2.9,2.2,1.8,1.45,1.15,.85]){
        const close=smoothstep(f,.82,2.85)
        const angle=lerp(from,end+s*.31*(1-close),smoothstep(f,0,1.97))
        const radius=lerp(Math.hypot(anchor.x,anchor.z),2.22,smoothstep(f,0,1.34))-.94*close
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
    const orbit=smoothstep(phase,0,1.97),close=smoothstep(phase,.82,2.85)
    const angle=lerp(bearing,side*(.49-.31*close),orbit)
    pilot.rotateY(-turn*orbit)
    const radius=lerp(Math.hypot(anchor.x,anchor.z),2.22,smoothstep(phase,0,1.34))-.94*close
    const height=lerp(anchor.y,1.57-.20*breath,orbit)
    point.set(Math.sin(angle)*radius,height,-Math.cos(angle)*radius)
    pilot.localToWorld(point)
    point.y=Math.max(point.y,ground.height(point.x,point.z)+.38)
    camera.position.copy(point)
    point.set(0,lerp(1.25,1.43+.06*breath,orbit),0)
    camera.lookAt(pilot.localToWorld(point))
    const portrait=Math.min(1,camera.aspect/1.08)
    camera.zoom=lerp(zoom,1.44,close)*lerp(1,portrait,smoothstep(phase,.25,1.38))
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
      face.head.rotation.y+=flank*.34*glance
    }
  }
  function render(e,t,time,hour,low,context={}){
    restore()
    const left=t?.firstBreath,p=context.pilot
    if(!t?.breathable||!(left>0&&left<=duration)||!pilot.visible||context.director||context.riding||context.busy||
      context.phase&&context.phase!=='walking'||p?.grounded===false||p?.speed>.1)return reset()
    if(!face)begin()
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
    const breath=smoothstep(age,2.16,3.13)*(1-smoothstep(age,3.23,4.28))
    const bow=lift*(1-smoothstep(phase,1.44,1.96))
    torso.rotateX(.043*breath-.064*bow)
    helmet.position.y=lerp(rest.y,.716+.466*Math.cos(arc),lift)-.365*hold
    helmet.position.z=lerp(rest.z,-.038-.5*Math.sin(arc),lift)
    helmet.rotation.x=lerp(helmet.rotation.x,.48*hold,reach)
    helmet.rotation.y*=1-reach
    if(drill){
      drilling=drill.visible
      drill.visible=drilling&&phase<.32
      if(drill.visible)drill.scale.multiplyScalar(1-smoothstep(phase,0,.32))
    }
    for(const pose of arms)pose(helmet,reach,lift*(1-smoothstep(phase,1.52,1.98)),hold)
    face.head.visible=lift>0
    face.head.position.set(0,.752-.036*bow,-.018)
    face.pose(age,breath,hour)
    frame(e,context.obstacles,age,phase,breath)
  }
  return {reset,render}
}
