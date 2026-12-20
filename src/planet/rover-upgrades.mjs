import * as T from 'three'

const titanium=0xb3c7cf, graphite=0x22313e, ceramic=0xffefd1, copper=0xf47832, cell=0x254969

// The roof and the rack move with the sprung body. Keep the wheels, cargo
// transforms and the original battery display entirely under the car's control.
function mount(body){
  const group=new T.Group()
  group.name='Survey · solar conversion kit'
  const frame=[],lights=[]
  const piece=(color,x,y,z,w,h,d,roll=0,pitch=0)=>frame.push({color,x,y,z,w,h,d,roll,pitch})
  const strip=(x,y,z,w,h,d,roll=0)=>lights.push({x,y,z,w,h,d,roll,pitch:0})

  for(const side of [-1,1]){
    // Two outboard collector panels leave the original roof cells exposed.
    // Their inner hinges sit above the side pillars, forward of the aerial.
    const slope=side*.24
    for(const z of [-.79,.18]){
      piece(graphite,side*.713,1.852,z,.092,.084,.128)
      piece(titanium,side*.851,1.897,z,.355,.05,.079,slope)
      piece(copper,side*.742,1.89,z,.105,.086,.072,slope)
    }
    piece(graphite,side*1.029,1.949,-.304,.505,.056,1.174,slope)
    for(let row=0;row<6;row++){
      const z=-.774+row*.188
      piece(cell,side*1.021,1.981,z,.42,.015,.173,slope)
    }
    piece(ceramic,side*1.266,2.013,-.304,.047,.076,1.178,slope)
    piece(copper,side*1.029,1.954,.282,.5,.069,.049,slope)
    strip(side*1.029,1.957,.31,.31,.026,.014,slope)

    // Shielded power packs fit between the turning envelopes of the tyres.
    piece(graphite,side*.998,.953,-.018,.235,.41,.633)
    piece(ceramic,side*1.103,.98,-.018,.084,.323,.581)
    piece(copper,side*1.153,1.077,-.018,.023,.078,.575)
    for(let fin=0;fin<5;fin++){
      piece(titanium,side*1.161,.931,-.212+fin*.097,.048,.137,.036,0,-.22)
    }
    strip(side*1.074,.948,.305,.096,.152,.014)
  }

  // Low rear-facing scanner on the trailing roof lip. The rear bay stays
  // open even with all three sample cylinders fitted.
  piece(graphite,0,1.894,.417,1.218,.094,.19)
  piece(titanium,0,1.958,.417,1.126,.103,.155)
  piece(graphite,0,1.963,.503,1.036,.069,.026)
  for(const side of [-1,1]){
    piece(copper,side*.558,1.958,.422,.069,.113,.167)
    strip(side*.459,1.962,.522,.083,.041,.013)
  }
  const cursor=lights.length
  strip(0,1.962,.524,.133,.04,.016)

  // One box buffer and two instanced draws. No shadow passes or scene lights.
  const shape=new T.BoxGeometry()
  const shell=new T.MeshStandardMaterial({metalness:.48,roughness:.39})
  const glass=new T.MeshStandardMaterial({color:0x172d36,metalness:.16,roughness:.21,emissive:0x58ffed})
  const pose=new T.Object3D(),tint=new T.Color()
  function transform(mesh,i,part){
    pose.position.set(part.x,part.y,part.z)
    pose.scale.set(part.w,part.h,part.d)
    pose.rotation.set(part.pitch,0,part.roll)
    pose.updateMatrix()
    mesh.setMatrixAt(i,pose.matrix)
  }
  function batch(name,parts,material){
    const mesh=new T.InstancedMesh(shape,material,parts.length)
    mesh.name=name
    parts.forEach((part,i)=>{
      transform(mesh,i,part)
      if(part.color!==undefined)mesh.setColorAt(i,tint.setHex(part.color))
    })
    mesh.computeBoundingSphere()
    group.add(mesh)
    return mesh
  }
  const panels=batch('Collector wings and heat sinks',frame,shell)
  const signals=batch('Charge lights and scanning head',lights,glass)
  signals.instanceMatrix.setUsage(T.DynamicDrawUsage)
  body.add(group)

  function update(time,speed,power,steer,cargo){
    glass.emissive.setHex(power<15?0xff7028:0x58ffed)
    glass.emissiveIntensity=power<=0?0:power<15?.57+.29*Math.sin(time*5):.82+Math.min(1,Math.abs(speed)/18)*.48
    const head=lights[cursor]
    const lock=T.MathUtils.clamp(steer,-1,1)
    const scan=Math.sin(time*2.7)*.31*(1-Math.abs(lock))
    const x=power<=0?0:lock*.34+(cargo>0?scan*.5:scan)
    if(Math.abs(head.x-x)<.002)return
    head.x=x
    transform(signals,cursor,head)
    signals.instanceMatrix.needsUpdate=true
  }
  function dispose(){
    group.removeFromParent()
    panels.dispose()
    signals.dispose()
    shape.dispose()
    shell.dispose()
    glass.dispose()
  }
  return {group,update,dispose}
}

export function createRoverUpgrades(car){
  let kit,disposed=false
  function update({samples,time=0,speed=0,power=100,steer=0,cargo=0}={}){
    if(disposed)return
    if(samples!==3){
      if(kit)kit.group.visible=false
      return
    }
    kit??=mount(car.getObjectByName('Sealed sample rack')?.parent??car)
    kit.group.visible=true
    kit.update(time,speed,power,steer,cargo)
  }
  function dispose(){
    disposed=true
    kit?.dispose()
    kit=null
  }
  return {update,dispose}
}
