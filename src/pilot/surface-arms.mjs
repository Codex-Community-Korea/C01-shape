import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const ink=0x162433, steel=0x536977, ceramic=0xe6e1cd, safety=0xee6528, brass=0xe2aa55
const types=[
  {name:'Railgun',length:.73,light:0x74f4ff,kick:.036},
  {name:'Pulse rifle',length:.54,light:0x7affad,kick:.016},
  {name:'Scattergun',length:.45,light:0xffbe51,kick:.057},
  {name:'Shock cannon',length:.49,light:0xc89dff,kick:.049}
]

// Each receiver uses two draws, including the luminous parts. The muzzle
// socket is measured from the same origin as the ends of the barrels.
function receiver(index,metal,lit) {
  const {name,length,light}=types[index]
  const gun=new T.Group(), solids=[], lenses=[]
  gun.name=name
  function add(g,color) {
    const rgb=new Float32Array(3*g.attributes.position.count), c=new T.Color(color)
    for(let i=0;i<rgb.length;i+=3)c.toArray(rgb,i)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    ;(color===light?lenses:solids).push(g)
  }
  function box(c,x,y,z,w,h,d,tilt=0) {
    add(new T.BoxGeometry(w,h,d).rotateX(tilt).translate(x,y,z),c)
  }
  function tube(c,x,y,z,r,d) {
    add(new T.CylinderGeometry(r,r,d,12).rotateX(Math.PI/2).translate(x,y,z),c)
  }
  // Trigger guard, heel and offset forward grip for the left palm.
  box(ink,0,-.076,0,.054,.139,.061,-.15)
  box(steel,0,-.14,.011,.07,.019,.077)
  box(ink,0,-.069,-.055,.018,.013,.07)
  box(ink,0,-.055,-.085,.018,.046,.016)
  box(steel,-.046,-.038,-.12,.142,.028,.056)
  box(ink,-.091,-.079,-.12,.044,.095,.049)
  box(brass,-.091,-.127,-.12,.053,.012,.054)
  box(ink,0,0,-.052,.112,.096,.27)
  box(ceramic,0,.009,-.03,.124,.072,.186)
  box(steel,0,.055,-.07,.067,.023,.174)
  for(const s of [-1,1]) {
    box(ink,s*.063,.014,-.033,.007,.036,.115)
    for(let i=0;i<4;i++) box(light,s*.068,.014,-.07+i*.023,.004,.014,.013)
  }
  if(index===0) {
    // Long open accelerator with paired poles and a separate sight tube.
    for(const s of [-1,1]) {
      box(steel,s*.041,.002,-.446,.033,.066,.568)
      box(ceramic,s*.042,.037,-.399,.034,.012,.386)
      box(light,s*.022,.004,-.443,.008,.022,.532)
      for(let i=0;i<5;i++)box(ink,s*.055,0,-.235-i*.064,.019,.079,.018)
      box(safety,s*.042,.002,-.691,.039,.074,.036)
    }
    tube(ink,0,.093,-.073,.035,.187)
    tube(light,0,.093,.023,.025,.009)
    tube(brass,0,.093,-.154,.039,.019)
  } else if(index===1) {
    tube(ink,0,0,-.345,.037,.39)
    tube(steel,0,0,-.271,.061,.195)
    for(let i=0;i<5;i++)tube(i%2?light:ink,0,0,-.224-i*.029,.064,.013)
    tube(ceramic,0,0,-.43,.047,.082)
    tube(light,0,0,-.48,.039,.012)
    box(safety,.009,-.089,-.158,.071,.121,.064,.19)
    box(ink,0,.077,-.095,.053,.035,.03)
    box(light,0,.079,-.077,.023,.012,.006)
  } else if(index===2) {
    for(const s of [-1,1]) {
      tube(steel,s*.046,0,-.30,.044,.3)
      tube(ink,s*.046,0,-.439,.046,.022)
      tube(light,s*.046,0,-.451,.028,.003)
      tube(brass,s*.046,0,-.363,.047,.018)
    }
    box(safety,0,-.036,-.228,.172,.06,.135)
    for(let i=0;i<5;i++)box(ink,0,-.06,-.183-i*.023,.18,.026,.008)
    box(ink,0,.052,-.30,.02,.014,.21)
    box(light,0,.067,-.398,.012,.016,.012)
  } else {
    // Shock projector with an insulated drum and concentric emitter.
    tube(ink,0,0,-.291,.101,.262)
    for(let i=0;i<3;i++) {
      tube(ceramic,0,0,-.213-i*.069,.108,.039)
      tube(light,0,0,-.242-i*.069,.105,.012)
    }
    tube(steel,0,0,-.435,.084,.098)
    tube(light,0,0,-.486,.066,.008)
    tube(ink,0,0,-.488,.046,.005)
    for(const s of [-1,1])box(safety,s*.107,0,-.304,.029,.053,.194)
  }
  for(const [list,mat] of [[solids,metal],[lenses,lit]]) {
    gun.add(new T.Mesh(mergeGeometries(list),mat))
    for(const g of list)g.dispose()
  }
  const socket=new T.Group()
  socket.name='Muzzle'
  socket.position.z=-length
  gun.add(socket)
  return {gun,socket}
}

export function createSurfaceArms(ctx) {
  const {crew}=ctx, pilot=crew.pilot
  const torso=pilot.getObjectByName('Pressure suit')
  const drill=pilot.getObjectByName('Core drill')
  const arms=[-1,1].map(side=>{
    const shoulder=torso.getObjectByName('Shoulder '+side)
    const elbow=shoulder.getObjectByName('Elbow'), wrist=elbow.getObjectByName('Wrist')
    const grip=side<0?new T.Vector3(-.091,-.079,-.12):new T.Vector3(0,-.076,0)
    return {side,shoulder,elbow,wrist,grip}
  })
  const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.47,metalness:.29})
  const lit=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  const rack=new T.Group()
  rack.name='Field weapons'
  rack.visible=false
  torso.add(rack)
  const models=types.map((_,i)=>receiver(i,metal,lit))
  for(const {gun} of models)rack.add(gun)
  const flare=new T.Mesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false
  }))
  flare.name='Discharge'
  rack.add(flare)
  const joints=arms.flatMap(a=>[a.shoulder,a.elbow,a.wrist])
  const saved=joints.map(j=>j.quaternion.clone())
  const axis=new T.Vector3(0,-1,0), wristPos=new T.Vector3(), upper=new T.Vector3()
  const line=new T.Vector3(), fore=new T.Vector3(), orientation=new T.Euler()
  const aQ=new T.Quaternion(), bQ=new T.Quaternion(), inv=new T.Quaternion()
  const rest=new T.Vector3()
  let disposed=false,posed=false,wasVisible=true,shot=-Infinity,shotGun=-1,selected=0

  function aim({side,shoulder,elbow,wrist,grip}) {
    // The wrist pivot is 53 mm above the middle of the closed glove.
    wristPos.copy(grip)
    wristPos.y+=.053
    wristPos.applyQuaternion(rack.quaternion).add(rack.position)
    const a=elbow.position.length(), b=wrist.position.length()
    line.subVectors(wristPos,shoulder.position)
    const d=T.MathUtils.clamp(line.length(),Math.abs(a-b)+.001,a+b-.001)
    line.normalize()
    const reach=(a*a-b*b+d*d)/(2*d)
    upper.set(side*.67,-1,.2)
    upper.addScaledVector(line,-upper.dot(line)).setLength(Math.sqrt(Math.max(0,a*a-reach*reach)))
    upper.addScaledVector(line,reach)
    fore.copy(line).multiplyScalar(d).sub(upper)
    aQ.setFromUnitVectors(axis,upper.normalize())
    bQ.setFromUnitVectors(axis,fore.normalize())
    shoulder.quaternion.copy(aQ)
    elbow.quaternion.copy(aQ).invert().multiply(bQ)
    wrist.quaternion.copy(bQ).invert().multiply(rack.quaternion)
  }

  // The outer wrapper runs before the drill wrapper, so mining can reclaim
  // the original arm channels even on a firing-to-mining transition.
  function release() {
    if(!posed)return
    for(let i=0;i<joints.length;i++)joints[i].quaternion.copy(saved[i])
    drill.visible=wasVisible
    rack.visible=posed=false
  }
  const animate=crew.update
  function move(...args) {
    release()
    return animate.apply(this,args)
  }
  crew.update=move

  function pose(time,low,firstShot) {
    if(disposed)return false
    release()
    const state=ctx.combat
    if(!state || (!firstShot&&!state.aiming) || ctx.work?.job || ctx.trip?.riding ||
       (ctx.boarding && ctx.boarding.phase!=='walking'))return false
    selected=models[state.gun]?state.gun:0
    if(Number.isFinite(state.shotAt) && state.shotAt!==shot) {
      shot=state.shotAt
      shotGun=selected
    }
    const age=firstShot || shotGun!==selected ? Infinity : time-shot
    const spec=types[selected]
    const recoil=age>=0&&age<.21?spec.kick*Math.exp(-age*21):0
    for(let i=0;i<joints.length;i++)saved[i].copy(joints[i].quaternion)
    wasVisible=drill.visible
    drill.visible=false
    posed=rack.visible=true
    for(const item of models)item.gun.visible=item===models[selected].gun
    const yaw=Number.isFinite(state.yaw)?-state.yaw-pilot.rotation.y:0
    const pitch=T.MathUtils.clamp(state.pitch??0,-1.18,1.18)
    inv.copy(torso.quaternion).invert()
    rack.quaternion.setFromEuler(orientation.set(pitch+recoil*1.7,yaw,0,'YXZ')).premultiply(inv)
    rack.position.set(.048,.401,-.274)
    rack.position.add(rest.set(0,0,recoil).applyQuaternion(rack.quaternion))
    for(const arm of arms)aim(arm)
    flare.visible=age>=0&&age<.068
    if(flare.visible) {
      const f=1-age/.068
      flare.position.set(0,0,-spec.length-.067*f)
      flare.scale.set(.072*f,.072*f,(low?.102:.196)*f)
      flare.material.color.setHex(spec.light)
      flare.material.opacity=f
    }
    return true
  }
  function update(time,low=false) {
    pose(time,low,false)
  }
  function muzzle(target=new T.Vector3()) {
    // Input and weapon selection may arrive before the render update. Rebuild
    // from the current trigger state, excluding the previous gun's kick.
    if(!pose(ctx.time??0,ctx.low,true))return pilot.getWorldPosition(target)
    return models[selected].socket.getWorldPosition(target)
  }
  function dispose() {
    if(disposed)return
    disposed=true
    release()
    if(crew.update===move)crew.update=animate
    rack.removeFromParent()
    rack.traverse(o=>o.geometry?.dispose())
    metal.dispose()
    lit.dispose()
    flare.material.dispose()
  }
  return {update,muzzle,dispose}
}
