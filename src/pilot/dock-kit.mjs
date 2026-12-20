import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const steel=0x617581, iron=0x263946, inset=0x101c24, rubber=0x0a121b
const orange=0xd27731, copper=0xa95932, paint=0xc39956, nickel=0x91a3a6
const amber=0xffac57, running=0x7ae2cd
const white=0xffebca
const registries=['01','27','88','09','05','61']
const glyphs=[63,6,91,79,102,109,125,7,127,111]

// The two utility bays stay fixed to the bulkhead. The lift rotates freely
// inside r=4.64 m and the launch corridor runs along +Z between the posts.
export function createDockKit(scene) {
  const hard=[],lamps=[],sequences=[]
  let lampVertices=0
  function attach(g,tint,lit=false) {
    const c=new T.Color(tint)
    const data=new Float32Array(3*g.attributes.position.count)
    for(let i=0;i<data.length;i+=3)c.toArray(data,i)
    g.setAttribute('color',new T.BufferAttribute(data,3))
    if(lit) lampVertices+=g.attributes.position.count
    const parts=lit?lamps:hard
    parts.push(g)
  }
  function box(tint,x,y,z,w,h,d,lit=false) {
    attach(new T.BoxGeometry(w,h,d).translate(x,y,z),tint,lit)
  }
  function hose(tint,r,points,steps) {
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    attach(new T.TubeGeometry(path,steps,r,6),tint)
  }
  function socket(tint,x,y,z,r,h) {
    attach(new T.CylinderGeometry(r,r,h,8,1,true).translate(x,y,z),tint)
  }

  for(const s of [-1,1]) {
    // Staggered supply/return elbows enter the grating behind the upper brace.
    for(const n of [0,1]) {
      const x=s*(5.53+n*.32),r=n?.06:.091,h=1.76+n*.28
      hose(n?copper:steel,r,[[x,.88,4.2],[x,1.01,3.94],[x,1.22,3.91],
        [x,h-.16,3.91],[x+s*.06,h,3.91],[x+s*.29,h+.06,3.91],[s*6.54,h+.06,4.2]],11)
      for(const y of [1.16,1.44])socket(n?steel:iron,x,y,3.91,r+.023,.084)
    }
    box(iron,s*5.7,1.44,4.045,.72,.107,.23)
    for(const y of [2.23,2.81])box(steel,s*5.67,y,4.078,2.55,.064,.15)
    for(let j=0;j<5;j++) {
      const x=s*(4.67+.5*j)
      const slant=s*(j%2?1:-1)*Math.atan2(.55,.5)
      attach(new T.BoxGeometry(.745,.061,.086).rotateZ(slant).translate(x,2.52,4.06),iron)
    }

    // Live bus cabinet with a recessed meter, two fuses and a cable gland.
    box(inset,s*4.93,1.53,4.01,.79,1.08,.32)
    box(steel,s*4.93,1.53,3.832,.717,1.01,.052)
    box(iron,s*4.93,1.745,3.795,.535,.36,.039)
    box(running,s*4.93,1.81,3.771,.38,.051,.012,true)
    for(let j=0;j<3;j++)box(j===1?amber:running,s*(4.8+j*.13),1.676,3.773,.067,.046,.013,true)
    for(const x of [4.8,5.06]) {
      box(inset,s*x,1.29,3.789,.183,.259,.07)
      box(x===4.8?orange:nickel,s*x,1.32,3.738,.099,.157,.059)
    }
    socket(steel,s*4.9,.954,3.943,.083,.146)

    // Flush service-lane paint follows the deck level (-0.175 m).
    box(paint,s*4.971,-.171,1.84,.044,.005,3.55)
    for(let j=0;j<4;j++) {
      const z=.24+j*.271
      attach(new T.BoxGeometry(.203,.005,.071).rotateY(s*.55).translate(s*4.814,-.171,z),paint)
    }

    // A hinged inspection arm is bolted to each wall brace. The lamp points
    // down at the work stand, leaving the ship in the key light of the host.
    const x=s*5.18
    box(iron,x,2.563,3.96,.21,.283,.241)
    attach(new T.BoxGeometry(.082,.099,1.149).rotateX(.21).translate(x,2.69,3.382),steel)
    box(orange,x,2.801,2.825,.127,.158,.164)
    attach(new T.BoxGeometry(.08,.094,.839).rotateX(-.57).translate(x,2.59,2.49),nickel)
    box(inset,x,2.347,2.131,.568,.143,.252)
    box(white,x,2.278,2.113,.485,.04,.243,true)

    // The same light strip shifts from amber to launch green, in order
    // from the operator's end of the platform towards the lock.
    for(let j=0;j<4;j++) {
      const z=.746+j*.677
      sequences.push({first:lampVertices,order:j})
      box(amber,s*5.187,.941,z,.074,.045,.288,true)
    }
    // Inboard faces of the jambs carry paired hazard chevrons.
    for(let j=0;j<6;j++) {
      attach(new T.PlaneGeometry(.34,.076).rotateZ(s*.41).rotateY(Math.PI)
        .translate(4.186*s,1.119+j*.169,3.588),amber,true)
    }
    box(iron,s*4.21,2.737,3.611,.331,1.121,.118)
    box(white,s*4.21,2.737,3.536,.093,.982,.052,true)
  }

  // Front-facing stroked numerals on the port station. Positive scene X
  // is on screen left. The seven-segment paint lives in the same batch as
  // the work lights, so switching craft never rebuilds geometry or textures.
  box(inset,5.086,1.82,3.665,1.216,1.53,.174)
  box(iron,5.086,1.82,3.556,1.168,1.448,.049)
  box(amber,5.086,1.266,3.526,1.036,.041,.018,true)
  const digits=[]
  for(const x of [5.34,4.832]) {
    digits.push(lampVertices)
    for(const [dx,dy,w,h] of [[0,.38,.412,.091],[.167,.194,.091,.34],[.167,-.194,.091,.34],
      [0,-.38,.412,.091],[-.167,-.194,.091,.34],[-.167,.194,.091,.34],[0,0,.41,.087]]) {
      attach(new T.PlaneGeometry(w,h).rotateY(Math.PI).translate(x-dx,1.797+dy,3.524),white,true)
    }
  }
  const letters=['111101101101110','111101101101111','111100100100111','101101110101101']
  for(const [n,letter] of letters.entries())for(let j=0;j<15;j++)if(letter[j]==='1') {
    attach(new T.PlaneGeometry(.033,.033).rotateY(Math.PI)
      .translate(5.317-(n*4+j%3)*.033,2.458-Math.floor(j/3)*.033,3.524),amber,true)
  }

  // The diagnostic lead hangs from its socket to the clamp on the rail.
  hose(rubber,.039,[[-4.9,.91,3.943],[-4.82,.48,3.74],[-4.77,.36,3.18],
    [-4.88,.89,2.61],[-5.12,1.01,2.45],[-5.34,.96,2.45]],14)
  box(orange,-5.31,.978,2.45,.15,.084,.179)

  // One wheeled tool chest. The two trays and handle face the turntable.
  for(const x of [4.361,4.851])for(const z of [2.105,2.911]) {
    attach(new T.CylinderGeometry(.109,.109,.081,8)
      .rotateZ(Math.PI/2).translate(x,-.066,z),rubber)
  }
  box(inset,4.606,.062,2.51,.623,.111,1.057)
  box(orange,4.606,.456,2.51,.569,.711,.988)
  for(const y of [.285,.557]) {
    box(iron,4.31,y,2.51,.045,.236,.888)
    box(nickel,4.274,y+.055,2.51,.041,.034,.55)
  }
  box(iron,4.606,.823,2.51,.65,.083,1.09)
  for(const x of [4.381,4.831])box(steel,x,.892,2.998,.04,.403,.04)
  box(rubber,4.606,1.099,2.998,.501,.065,.067)
  box(inset,4.626,.902,2.343,.364,.093,.373)
  box(amber,4.636,.954,2.343,.188,.013,.047,true)
  hose(rubber,.032,[[4.9,.91,3.943],[4.77,.446,3.756],[4.57,.526,3.336],
    [4.53,1.185,3.032],[4.59,1.092,2.63],[4.626,.91,2.478]],14)

  // The inspection terminal is fixed to the trolley's push bar.
  box(iron,4.795,1.196,2.998,.078,.311,.071)
  box(inset,4.633,1.349,2.975,.423,.256,.064)
  box(steel,4.633,1.349,2.939,.382,.22,.015)
  for(let j=0;j<3;j++)box(j===1?amber:running,4.727-j*.026,1.402-j*.054,2.925,.124+j*.052,.022,.015,true)

  // The serviced joint sits on the left grating. Animate only a few hot
  // chips in the existing lamp draw instead of making a particle system.
  box(steel,-5.517,1.022,1.85,.615,.123,.364)
  box(iron,-5.719,1.237,1.85,.148,.39,.152)
  attach(new T.BoxGeometry(.47,.075,.087).rotateZ(-.51).translate(-5.542,1.309,1.85),orange)
  attach(new T.BoxGeometry(.157,.046,.04).rotateZ(-.87).translate(-5.311,1.152,1.85),nickel)
  const joint=new T.Vector3(-5.258,1.094,1.85)
  const sparks=[]
  for(let j=0;j<10;j++) {
    const a=j*2.4
    sparks.push({first:lampVertices,vx:1.31+.65*Math.cos(a),vy:1.71+.81*Math.sin(3*a),vz:Math.sin(a)*.61})
    attach(new T.PlaneGeometry(.02,.079).translate(joint.x,joint.y,joint.z),j%3?amber:white,true)
  }

  const root=new T.Group()
  root.name='dock-utilities'
  const metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.36,roughness:.58})
  const status=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  for(const [parts,material] of [[hard,metal],[lamps,status]]) {
    const mesh=new T.Mesh(mergeGeometries(parts),material)
    for(const g of parts)g.dispose()
    mesh.receiveShadow=material===metal
    root.add(mesh)
  }
  const [frame,signals]=root.children
  const {position,color}=signals.geometry.attributes
  position.setUsage(T.DynamicDrawUsage)
  color.setUsage(T.DynamicDrawUsage)
  signals.frustumCulled=false
  status.side=T.DoubleSide
  const standby=new T.Color(amber),ready=new T.Color(running),tint=new T.Color()
  // Fixed light count avoids compiling fresh materials at the start signal.
  const jointLight=new T.PointLight(0x98e5ff,0,1.53)
  jointLight.position.copy(joint).addScalar(.087)
  frame.add(jointLight)
  const windows=[]
  for(const s of [-1,1]) {
    const lamp=new T.PointLight(white,1.4,2.45)
    lamp.position.set(s*5.18,2.186,2.113)
    frame.add(lamp)
    windows.push(lamp)
  }
  scene.add(root)
  const lit=new T.Color(0xdce8e9),unlit=new T.Color(0x253743)
  let disposed=false,registry=''
  return {
    update(time=0,departureSeconds=-1,index=0) {
      if(disposed)return
      const open=T.MathUtils.smoothstep(departureSeconds,.25,1.05)
      status.color.setScalar(.83+.13*Math.sin(time*2.35))
      const code=registries[index]??registries[0]
      if(registry!==code) {
        registry=code
        for(let d=0;d<2;d++)for(let k=0;k<7;k++) {
          const value=(glyphs[code[d]] & (1<<k))?lit:unlit
          for(let j=0;j<4;j++)color.setXYZ(digits[d]+4*k+j,value.r,value.g,value.b)
        }
      }
      for(const {first,order} of sequences) {
        const green=T.MathUtils.smoothstep(departureSeconds,.05+.15*order,.235+.15*order)
        tint.lerpColors(standby,ready,green)
        for(let i=first;i<first+24;i++)color.setXYZ(i,tint.r,tint.g,tint.b)
      }
      color.needsUpdate=true
      for(const [i,lamp] of windows.entries()) {
        // Warm spill sweeps diagonally in as the airlock opens.
        lamp.position.z=2.113+open*(i?1.47:1.14)
        lamp.color.setHex(white).lerp(standby,open)
        lamp.intensity=1.4+open*5.8
        lamp.distance=2.45+open*4
      }
      const cycle=time%4.35
      const welding=departureSeconds<0 && cycle>.64 && cycle<1.65
      jointLight.intensity=welding?1.89+.68*Math.sin(14*time):0
      for(const [i,chip] of sparks.entries()) {
        const age=cycle-.64-i*.071
        const t=welding && age>0 && age<.35?age:0
        const x=joint.x+chip.vx*t,y=joint.y+chip.vy*t-4.905*t*t,z=joint.z+chip.vz*t
        const fade=t?1-t/.35:0
        const dx=chip.vx*fade*.025,dy=(chip.vy-9.81*t)*fade*.025
        const w=.009*fade
        position.setXYZ(chip.first,x-dx,y-dy-w,z)
        position.setXYZ(chip.first+1,x+dx,y+dy-w,z)
        position.setXYZ(chip.first+2,x-dx,y-dy+w,z)
        position.setXYZ(chip.first+3,x+dx,y+dy+w,z)
      }
      position.needsUpdate=true
    },
    dispose() {
      if(disposed)return
      disposed=true
      root.removeFromParent()
      for(const mesh of root.children) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    }
  }
}
