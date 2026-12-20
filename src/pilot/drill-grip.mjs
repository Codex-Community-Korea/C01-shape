import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Keep the campaign's Core drill and Bit. The extractor measures its beam
// origin in Bit space, so the tip, cutting teeth and light stay together.
export function addDrillGrip(crew) {
  const drill = crew.pilot.getObjectByName('Core drill')
  const bit = drill?.getObjectByName('Bit')
  const arms = [-1, 1].map(side => {
    const upper = crew.pilot.getObjectByName('Shoulder ' + side)
    const fore = upper?.getObjectByName('Elbow')
    const hand = fore?.getObjectByName('Wrist')
    return { side, upper, fore, hand }
  })
  if (!bit || arms.some(a => !a.hand) || drill.parent !== arms[1].hand) {
    return { update() {}, dispose() {} }
  }

  const shell = new T.MeshStandardMaterial({ vertexColors:true, metalness:.38, roughness:.48 })
  const beacon = new T.MeshBasicMaterial({ toneMapped:false })
  const standby = new T.Color(0xffb12c)
  const parts = []
  const dark = 0x20303e, iron = 0x597180, edge = 0xc4d5d4, amber = 0xffab35
  const batch = []
  function paint(geometry, tint) {
    const colors = new Float32Array(geometry.attributes.position.count * 3)
    const c = new T.Color(tint)
    for (let i=0; i<colors.length; i+=3) c.toArray(colors,i)
    geometry.setAttribute('color', new T.BufferAttribute(colors,3))
    batch.push(geometry)
  }
  function fit(parent, name, material=shell) {
    const mesh = new T.Mesh(mergeGeometries(batch),material)
    for (const g of batch) g.dispose()
    batch.length = 0
    mesh.name = name
    mesh.matrixAutoUpdate = false
    parent.add(mesh)
    parts.push(mesh)
    return mesh
  }
  function block(color,x,y,z,w,h,d) {
    paint(new T.BoxGeometry(w,h,d).translate(x,y,z),color)
  }
  function collar(color,x,y,z,r,h,horizontal=false) {
    const g = new T.CylinderGeometry(r,r,h,12)
    if (horizontal) g.rotateZ(Math.PI/2)
    paint(g.translate(x,y,z),color)
  }

  // Protective skids, vents, exposed ram, and a shadow under the cap.
  collar(dark,0,.114,0,.065,.013)
  collar(iron,0,.127,0,.053,.014)
  collar(edge,0,-.19,0,.048,.035)
  for (const s of [-1,1]) {
    block(dark,s*.069,-.038,0,.017,.139,.105)
    block(amber,s*.08,-.04,.008,.012,.116,.024)
    for (let i=0;i<4;i++) block(edge,s*.079,.006-i*.025,-.029,.009,.011,.027)
    collar(iron,s*.051,-.025,-.075,.015,.167)
    collar(edge,s*.051,-.116,-.075,.009,.032)
    collar(dark,s*.051,.065,-.075,.019,.02)
  }
  fit(drill,'Drill motor cage')
  collar(0xffffff,0,.139,0,.039,.012)
  for (const s of [-1,1]) block(0xffffff,s*.072,.077,0,.008,.014,.08)
  const lamp = fit(drill,'Drill load light',beacon)

  const span = .163
  collar(iron,0,0,0,.018,.44,true)
  for (const s of [-1,1]) {
    collar(dark,s*span,0,0,.027,.119,true)
    collar(amber,s*.224,0,0,.031,.013,true)
    collar(edge,s*.096,0,0,.032,.014,true)
    for (let i=-2;i<=2;i++) collar(iron,s*span+i*.02,0,0,.029,.006,true)
  }
  const bar = fit(drill,'Telescoping support bar')
  bar.matrixAutoUpdate = true // Only the sliding bar changes scale.

  // Opposing hard-metal flutes share the native spindle's spin and stroke.
  for (let j=0;j<2;j++) {
    const path = []
    for (let i=0;i<=16;i++) {
      const t = i/16, r = .065-.052*t, a = Math.PI*(j+1.65*t)
      path.push(new T.Vector3(Math.cos(a)*r,-.017-.136*t,Math.sin(a)*r))
    }
    paint(new T.TubeGeometry(new T.CatmullRomCurve3(path),20,.008,5),j ? edge : amber)
  }
  collar(dark,0,-.007,0,.071,.017)
  for (let i=0;i<8;i++) {
    paint(new T.BoxGeometry(.013,.026,.018).translate(.068,-.009,0)
      .rotateY(i*Math.PI/4), i%2 ? amber : iron)
  }
  fit(bit,'Carbide flutes')

  const rest = drill.position.clone(), home = bit.position.y
  const joints = arms.flatMap(a => [a.upper,a.fore,a.hand])
  const pose = joints.map(j => j.quaternion.clone())
  const from = new T.Vector3(), bend = new T.Vector3(), to = new T.Vector3()
  const axis = new T.Vector3(0,-1,0), direction = new T.Vector3()
  const upperQ = new T.Quaternion(), foreQ = new T.Quaternion(), handQ = new T.Quaternion()
  const inverse = new T.Quaternion(), pitch = new T.Quaternion(), xAxis = new T.Vector3(1,0,0)
  const socket = new T.Vector3(-span,-.053,-.019)
  let repairLift = 0, lastTime
  let posed = false, disposed = false, repairing = false, grounded = true

  // Solve in torso space. Keep the elbows outside the chest and the cutter
  // ahead of the raised knee, without editing the pelvis or locomotion.
  function support({side,upper,fore,hand}, weight, lift) {
    const a = fore.position.length(), b = hand.position.length()
    to.set(side*span,.236+lift,-.37)
    from.subVectors(to,upper.position)
    const distance = from.length()
    from.divideScalar(distance)
    const reach = (distance*distance+a*a-b*b)/(2*distance)
    bend.set(side,-.73,.12)
    bend.addScaledVector(from,-bend.dot(from)).setLength(Math.sqrt(Math.max(0,a*a-reach*reach)))
    bend.addScaledVector(from,reach)
    upperQ.setFromUnitVectors(axis,direction.copy(bend).normalize())
    direction.subVectors(to,upper.position).sub(bend).normalize()
    foreQ.setFromUnitVectors(axis,direction)
    handQ.copy(foreQ).invert().multiply(pitch)
    foreQ.premultiply(inverse.copy(upperQ).invert())
    upper.quaternion.slerp(upperQ,weight)
    fore.quaternion.slerp(foreQ,weight)
    hand.quaternion.slerp(handQ,weight)
  }

  // The base animator writes only some Euler channels on each joint.
  // Remove the previous IK contribution before it computes the next pose.
  function release() {
    if (!posed) return
    for (let i=0;i<joints.length;i++) joints[i].quaternion.copy(pose[i])
    drill.position.copy(rest)
    bit.position.y = home
    posed = false
  }
  const animate = crew.update
  function capture(state) {
    release()
    grounded = state?.grounded !== false
    repairing = !!state?.repairing
    return animate.apply(this,arguments)
  }
  crew.update = capture

  function update(time=0,low=false) {
    if (disposed) return
    release()
    // The left elbow is driven from 0 to 1.05 radians by createCrew's
    // eased work value. Follow its actual timing, including replay seeks.
    const work = grounded ? T.MathUtils.clamp(arms[0].fore.rotation.z/1.05,0,1) : 0
    const w = T.MathUtils.smoothstep(work,.035,.94)
    const target = repairing ? 1 : 0
    repairLift = !w || lastTime === undefined || time < lastTime ? target :
      T.MathUtils.damp(repairLift,target,20,time-lastTime)
    lastTime = time
    bar.visible = w > .01
    bar.scale.x = .33+.67*w
    lamp.visible = !low || w > 0
    beacon.color.set(repairing ? 0x7ac8ff : 0x62ffcb)
      .lerp(standby,1-w)
      .multiplyScalar(.82+w*(.65+.35*Math.sin(time*21)))
    if (!w) return
    for (let i=0;i<joints.length;i++) pose[i].copy(joints[i].quaternion)
    posed = true
    const stroke = low ? 0 : Math.sin(time*43)
    pitch.setFromAxisAngle(xAxis,1.015+.755*repairLift)
    for (const arm of arms) support(arm,w,.068*repairLift+stroke*.003)
    drill.position.lerp(socket,w)
    bit.position.y = home-w*(.005+stroke*.005)
  }
  function dispose() {
    if (disposed) return
    disposed = true
    release()
    if (crew.update === capture) crew.update = animate
    for (const mesh of parts) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
    }
    shell.dispose()
    beacon.dispose()
  }
  return { update,dispose }
}
