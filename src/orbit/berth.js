import * as T from 'three'

// The hull floats independently of the deck. All motion is in metres/radians.
export function hover(hull, t, gain = 1) {
  hull.position.y += gain * (.135 * Math.sin(1.12*t) + .028 * Math.sin(2.24*t))
  hull.position.x += gain * .059 * Math.sin(.69*t)
  hull.rotateX(gain * .022 * Math.sin(1.12*t + .8))
  hull.rotateZ(gain * .026 * Math.sin(.83*t))
}

// The same launch corridor frames the cover and the first seconds of flight.
// Local -Z points out of the bay. No static scenery participates in flight physics.
export function berth() {
  const bay = new T.Group()
  const steel = [], light = [], chasers = [], overhead = []
  const piece = new T.Object3D()
  const black = 0x080e17, iron = 0x17212f, edge = 0x334354, wall = 0x253445
  const amber = 0xff922f, cold = 0xaddefa
  function bar(x,y,z,w,h,d,color,angle=0,turn=0,lum=0) {
    piece.position.set(x,y,z)
    piece.rotation.set(0,turn,angle)
    piece.scale.set(w,h,d)
    piece.updateMatrix()
    const tint = new T.Color(color).multiplyScalar(lum || 1)
    const list = lum ? light : steel
    list.push([piece.matrix.clone(), tint])
    return list.length-1
  }
  const deck = -2.38
  bar(0,deck-.23,-7,23,.4,54,black)
  bar(0,7.77,-7,23,.4,54,black)
  for (let i=0;i<18;i++) {
    const z = 18.5 - 3*i
    bar(0,deck-.03,z,5.8,.06,2.94,iron)
    bar(0,7.52,z,12,.16,2.9,iron)
    for (const s of [-1,1]) {
      bar(s*6.9,deck-.03,z,7.76,.06,2.94,i%3?iron:wall)
      bar(s*4.5,deck+.012,z,.11,.022,2.96,black)
      bar(s*5.2,deck+.026,z,.072,.03,2.92,amber,0,0,.75)
      bar(s*6.05,deck+.04,z,.74,.09,2.97,black)
      bar(s*6.05,deck+.095,z,.25,.06,1.94,cold,0,0,2)
      bar(s*.85,deck+.023,z,.14,.025,1.04,edge,0,-s*.43)
      bar(s*3.22,deck+.025,z,.3,.04,2.71,black)
      chasers.push(bar(s*3.22,deck+.052,z,.13,.025,1.72,amber,0,0,1))
      bar(s*10.66,2.63,z,.37,10.7,3.01,black)
      bar(s*10.44,2.54,z,.23,5.5,2.84,wall)
      bar(s*10.22,2.37,z,.28,3.5,2.71,iron)
      bar(s*10.04,2.82,z,.17,1.57,2.61,black)
      for(let j=0;j<5;j++)bar(s*9.93,2.28+.254*j,z,.16,.09,2.37,edge)
      bar(s*9.9,.72,z,.32,.17,2.88,edge)
      bar(s*9.81,.52,z,.14,.062,2.27,i%4===1?amber:cold,0,0,2.3)
      bar(s*9.62,-1.6,z,1.41,1.48,2.88,iron)
      bar(s*9.35,-.62,z,.18,.25,2.92,edge)
      bar(s*8.95,-1.24,z,.14,.32,1.81,amber,0,0,.9)
      bar(s*8.6,5.97,z,4.6,.39,2.96,iron,-s*.65)
      overhead.push(bar(s*7.14,6.74,z,.44,.12,2.31,cold,0,0,2.9))
      bar(s*4.07,7.27,z,.75,.27,2.84,wall)
      if(i%3===2)continue
      bar(s*9.43,2.2,z,.86,9,.49,black)
      bar(s*9.12,2.38,z,.55,8.44,.17,edge)
      bar(s*8.79,2.22,z,.1,2.75,.15,cold,0,0,2.55)
      bar(s*7.69,5.58,z,4.83,.62,.7,wall,-s*.66)
      bar(s*7.57,5.34,z,3.56,.085,.1,amber,-s*.66,0,1.85)
    }
  }
  for(const s of [-1,1]){
    // Recessed doors, an illuminated sill and the sloping corners of the space lock.
    bar(s*9.35,2.56,-33,3.61,10.2,1.2,iron)
    bar(s*7.59,2.53,-32.28,.28,9.95,.34,edge)
    bar(s*7.36,2.66,-32.21,.11,9.87,.2,cold,0,0,3.2)
    bar(s*6.59,5.62,-32.4,3.44,1.1,.72,iron,-s*.78)
    bar(s*6.36,5.2,-32,.08,3.24,.12,amber,s*.78,0,2.7)
    for(let k=0;k<11;k++)bar(s*8.32,-1.8+k*.81,-32.3,.84,.18,.5,amber,-s*.52,0,.95)
  }
  bar(0,6.91,-32.77,16,2,1,iron)
  bar(0,5.93,-32.21,11,.15,.13,cold,0,0,2.5)
  bar(0,deck+.05,-33,15,.1,.23,amber,0,0,2.5)
  const box=new T.BoxGeometry()
  const metal=new T.MeshStandardMaterial({metalness:.48,roughness:.62})
  const lit=new T.MeshBasicMaterial()
  function batch(list, material, parent=bay) {
    const mesh = new T.InstancedMesh(box,material,list.length)
    list.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c)})
    parent.add(mesh)
    return mesh
  }
  batch(steel,metal)
  const lamps = batch(light,lit)
  // Each moving assembly is two rigid batches. Build them only for the
  // survey, keeping the original corridor available for the training shot.
  function assembly(name,build) {
    const group=new T.Group(), a=steel.length, b=light.length
    group.name=name
    build()
    batch(steel.splice(a),metal,group)
    batch(light.splice(b),lit,group)
    bay.add(group)
    return group
  }
  function launchHardware(shipIndex){
    const ivory=0xbfc0b4, orange=0xd35a1c
    const sides=[-1,1].map(s=>{
      const leaf=assembly('Pressure door',()=>{
        bar(s*3.97,1.92,-33.75,7.95,8.9,.56,black)
        for(let i=0;i<4;i++){
          const y=-1.32+2.1*i
          bar(s*4.07,y,-33.39,7.56,2.04,.24,i%2?wall:iron)
          bar(s*4.05,y-.78,-33.23,6.93,.11,.12,black)
          bar(s*5.24,y+.03,-33.18,4.98,.24,.18,edge)
          bar(s*1.78,y,-33.16,2.44,.3,.22,edge,-s*.58)
        }
        bar(s*.26,1.8,-33.14,.48,8.5,.4,edge)
        bar(s*.09,1.8,-32.88,.075,8.3,.12,amber,0,0,2.65)
        for(const y of [-.62,3.06]){
          bar(s*.63,y,-32.91,1.18,.81,.32,black)
          bar(s*.63,y,-32.72,1,.58,.12,orange)
          for(let j=0;j<3;j++)bar(s*(.35+j*.28),y,-32.64,.14,.47,.06,black,-s*.48)
        }
        // White split chevrons trace the outgoing edge of the lock.
        for(const j of [-1,1])bar(s*1.46,.97+j*.42,-32.92,1.5,.16,.11,ivory,-s*j*.61)
      })
      const jaw=assembly('Launch clamp',()=>{
        bar(s*1.27,-1.98,0,2.9,.68,1.47,black)
        bar(s*1.26,-1.72,0,2.68,.27,1.32,wall)
        bar(s*1.26,-1.82,.72,2.58,.16,.09,orange)
        bar(s*1.12,-1.15,0,1.91,.51,.82,iron,-s*.68)
        bar(s*1.12,-1.15,.42,1.83,.29,.1,ivory,-s*.68)
        bar(s*.26,-.38,0,.66,1.04,1.05,black)
        bar(s*.41,-.36,0,.47,.95,1.14,orange)
        bar(s*.22,.09,0,.75,.18,1.11,edge)
        bar(s*.4,-.19,.587,.28,.084,.045,amber,0,0,2.6)
        for(let j=0;j<5;j++)bar(s*(.41+j*.41),-1.53,.54,.15,.25,.28,orange,-s*.4)
      })
      return {s,leaf,jaw}
    })
    const seal=assembly('Canopy latch',()=>{
      bar(0,0,0,.8,.088,.094,black)
      bar(0,-.036,.03,.61,.012,.043,edge)
      for(const s of [-1,1]){
        bar(s*.534,-.065,0,.34,.066,.083,iron,-s*.43)
        bar(s*.554,-.082,.043,.22,.01,.008,ivory,-s*.43)
        bar(s*.286,-.005,.051,.082,.055,.017,wall)
        bar(s*.286,-.012,.062,.053,.006,.006,cold,0,0,1.55)
      }
    })
    const {smoothstep}=T.MathUtils
    const reach=[1.29,2.87,2.61,1.34,2.96,3.08][shipIndex]??1.29
    return (t,travel)=>{
      for(const {s,leaf,jaw} of sides){
        const release=t-(s<0?.34:.50)
        jaw.position.set(s*(reach+.34*smoothstep(release,0,.16)+3.68*smoothstep(release,.15,.83)),
          -.29*smoothstep(release,.12,.57),shipIndex===5?3:2.04)
        leaf.position.x=s*8.1*smoothstep(t,2.45,3.75)
      }
      // The latch is fixed to the eye, unlike the receding bay. Settle into
      // the seat until the top beam clears the field of view before handoff.
      seal.visible=t>=1.85&&t<4
      seal.position.set(0,1.64+.28*(1-smoothstep(t,1.85,2.35))+.36*smoothstep(t,2.68,3.85),-1.57-travel)
    }
  }
  let hardware
  const color = new T.Color()
  const shadow = new T.Mesh(new T.PlaneGeometry(11,13),new T.ShaderMaterial({
    transparent:true, depthWrite:false, vertexShader:`
      varying vec2 v; void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec2 v; void main(){gl_FragColor=vec4(.001,.003,.008,.85*(1.-smoothstep(.05,1.,dot(v,v))));}`
  }))
  shadow.position.y=deck+.09
  shadow.rotation.x=-Math.PI/2
  bay.add(shadow)
  function update(t, travel = 0, launch, shipIndex) {
    if(launch!=null){
      hardware??=launchHardware(shipIndex)
      hardware(launch,travel)
      // Run a bank of light along the ceiling, then chase the ship out.
      const sweep=5+4*Math.sin(t*1.18)+travel/3
      for(let j=0;j<overhead.length;j++){
        const i=overhead[j],delta=Math.floor(j/2)-sweep
        lamps.setColorAt(i,color.copy(light[i][1]).multiplyScalar(.31+1.65*Math.exp(-delta*delta*.58)))
      }
    }
    shadow.visible=travel<32
    shadow.position.z=-travel
    for(let j=0;j<chasers.length;j++){
      const i=chasers[j]
      const phase=t*.66+(launch!=null?travel*.045:0)-Math.floor(j/2)/7
      const pulse=Math.max(0,Math.cos(phase*Math.PI*2))
      lamps.setColorAt(i,color.copy(light[i][1]).multiplyScalar(.32+3.4*pulse**8))
    }
    lamps.instanceColor.needsUpdate=true
  }
  return {bay,update}
}
