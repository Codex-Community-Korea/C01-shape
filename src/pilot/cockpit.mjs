import * as T from 'three'

// Camera-local, measured in fractions of the window at each panel's depth.
// Keeping trim, bevels and lamps in a single draw avoids a separate HUD pass.
const liveries=[0xffa04f,0xff5045,0xc58aff,0xff8a2b,0xf4d296,0xd9ee4b]
const cyan=0x85faff, off=0x1c3b47, amber=0xffb456
const weapons={guided:amber,laser:0xff6159,scatter:0xffd563}
const barriers={ice:cyan,reflect:0xffce5b,pulse:0xb89cff}
const digits=[63,6,91,79,102,109,125,7,127,111]

function cabin() {
  const vertices=[],colors=[],indices=[],lamps=[]
  const tint=new T.Color()
  // The alpha channel also carries the thin edge reflections in the canopy.
  function quad(a,b,c,d,depth,paint,alpha=1) {
    const index=vertices.length/3
    if(typeof paint==='function') {
      lamps.push({index,read:paint,value:null})
      paint=off
    }
    tint.setHex(paint)
    for(const [x,y,z=depth] of [a,b,c,d]) {
      vertices.push(x*z,y*z,-z)
      colors.push(tint.r,tint.g,tint.b,alpha)
    }
    indices.push(index,index+1,index+2,index,index+2,index+3)
  }
  function bar(x,y,w,h,color,z=.52) {
    quad([x,y],[x+w,y],[x+w,y+h],[x,y+h],z,color)
  }
  function arch(side) {
    const rail=(y,dx)=>side*(.93-.405*((y+.45)/1.5)**2+dx)
    const at=(y,dx)=>[rail(y,dx),y,.72+.16*Math.cos((y+.45)*2.1)]
    function strip(y,top,lo,hi,paint,opacity) {
      quad(at(y,lo),at(y,hi),at(top,hi),at(top,lo),.7,paint,opacity)
    }
    for(let i=0;i<42;i++) {
      const y=-.5+i*.037, top=y+.037
      strip(y,top,-.096,-.049,0x8ce8ff,.045)
      strip(y,top,-.05,.052,0x09131e)
      strip(y,top,-.05,-.046,0x8ab7c5)
      strip(y,top,-.041,-.031,i>24?0x466074:0x1a3041)
      strip(y,top,-.022,.037,i>25?0x2d4359:0x203444)
      strip(y,top,.037,.045,0x4e6981)
      if(i%4===0) {
        strip(y,top-.033,-.021,.037,0x0b1520)
        strip(y+.012,y+.022,.014,.02,0x93acbd)
      }
      if(i>=18 && i<31)strip(y+.003,top-.003,-.017,-.013,i%3===0?cyan:0x49768a)
      if(i>=31 && i<39)strip(y,top,-.063,-.06,0xb8eaff,(39-i)*.04)
      if(i>=5 && i<11) {
        strip(y,top,-.112,-.049,s=>s.warning===side?s.flash:0x10161c,.11)
        strip(y,top,-.023,.038,0x080f17)
        strip(y+.004,top-.004,-.012,.027,s=>s.warning===side?s.flash:0x40231b)
      }
    }
    // Small reflections stop short of the aiming corridor.
    for(let i=0;i<4;i++) {
      const x=.71+i*.029
      quad([side*x,-.21],[side*(x+.019),-.21],[side*(x-.083),.14],[side*(x-.089),.14],.78,0xa3eaff,.034)
    }
  }
  for(const side of [-1,1]) arch(side)
  // On a phone the lower instrument panel must not stretch with screen height.
  const consoleStart=vertices.length
  for(const side of [-1,1]) {
    // The edges of the console angle towards the pilot.
    function wing(a,b,c,d,color) {
      quad(...[a,b,c,d].map(([x,y])=>[x*side,y,.76+y*.24]),.58,color)
    }
    wing([0,-.51],[1.05,-.365],[1.05,-1.12],[0,-1.12],0x09121c)
    wing([.17,-.48],[.94,-.365],[1.06,-1.06],[.17,-1.06],0x455865)
    wing([.17,-.484],[.94,-.365],[.946,-.39],[.17,-.509],0x93a7b3)
    wing([.17,-.508],[.95,-.39],[.969,-.5],[.17,-.6],0x26394a)
    wing([.19,-.552],[.9,-.449],[1.02,-1.1],[.19,-1.1],0x101d28)
    wing([.66,-.484],[.9,-.45],[.905,-.467],[.66,-.501],s=>s.accent)
    wing([.903,-.453],[.929,-.457],[1.032,-.938],[1.013,-.938],0x678699)
    wing([.686,-.488],[.892,-.463],[.893,-.469],[.687,-.495],0xeaf9fe)
    for(let i=0;i<14;i++){
      const x=.36+i*.019,y=-.469+(x-.17)*.15
      wing([x,y-.015],[x+.014,y-.013],[x+.019,y-.069],[x+.005,y-.071],0x0a141e)
    }
    for(let i=0;i<5;i++){
      const x=.597+i*.012,y=-.56-i*.09
      bar(side*x,y,.053*side,.052,0x030c12)
      bar(side*(x+.009),y+.017,.035*side,.018,i===0?s=>s.accent:0x77b8cb)
      bar(side*(x+.009),y+.031,.035*side,.004,0xf6ffec)
    }
    // The inner screens show shield cells on the left and ammunition on the right.
    wing([.225,-.53],[.56,-.487],[.63,-.92],[.225,-.92],0x62778a)
    wing([.23,-.541],[.55,-.501],[.617,-.91],[.23,-.91],0x030a10)
    wing([.24,-.551],[.54,-.516],[.6,-.9],[.24,-.9],0x0a1d29)
    for(let i=0;i<20;i++) {
      const x=.286+i*.0127
      bar(side*x,-.614,.009*side,.03,i%5===0?0x89b2c4:0x33556a)
      bar(side*x,-.681,.009*side,.05,s=>{
        const level=side<0?s.throttle:s.boost
        return level>i ? i>=16?amber:cyan : off
      })
    }
    const count=side<0?4:8
    for(let i=0;i<count;i++) {
      const x=.29+i*.248/count
      bar(side*x,-.758,side*(.248/count-.006),.044,
        s=>side<0?(s.shield>i?s.barrier:off):(s.ammo>i?s.weapon:off))
    }
    // A shield silhouette and a finned charge identify the two banks.
    if(side<0) {
      wing([.397,-.79],[.435,-.79],[.431,-.824],[.401,-.824],s=>s.barrier)
      wing([.401,-.824],[.431,-.824],[.416,-.844],[.416,-.844],s=>s.barrier)
      bar(-.42,-.825,.008,.027,0x112833)
    } else {
      wing([.409,-.803],[.416,-.782],[.423,-.803],[.423,-.823],s=>s.weapon)
      bar(.409,-.823,.014,.021,s=>s.weapon)
      wing([.408,-.813],[.424,-.813],[.432,-.842],[.4,-.842],s=>s.weapon)
    }
    for(const x of [.294,.462])bar(side*x,-.818,side*.078,.004,0x355460)
    for(let i=0;i<3;i++) {
      const x=.676+i*.07
      wing([x,-.529],[x+.032,-.525],[x+.044,-.574],[x+.012,-.578],0x060f18)
      wing([x+.005,-.53],[x+.028,-.528],[x+.038,-.565],[x+.015,-.566],0x294352)
      wing([x+.005,-.53],[x+.028,-.528],[x+.03,-.536],[x+.007,-.539],0x91a8b9)
    }
  }

  // Low glareshield, raised ventilation ribs and recessed digital instrument.
  quad([-.29,-.96],[.29,-.96],[.238,-.465],[-.238,-.465],.54,0x13212f)
  quad([-.238,-.465],[.238,-.465],[.209,-.438],[-.209,-.438],.55,0x90abbc)
  quad([-.254,-.563],[.254,-.563],[.238,-.465],[-.238,-.465],.54,0x415666)
  for(const side of [-1,1]) {
    for(let i=0;i<9;i++)bar(side*(.135+i*.011),-.517,side*.008,.064,0x101a23)
    bar(.22*side,-.555,-.09*side,.012,s=>s.accent)
  }
  bar(-.227,-.908,.454,.351,0x050c14)
  bar(-.216,-.9,.432,.333,0x0a1e29)
  bar(-.216,-.582,.432,.004,0x62a3bb)
  // Seven-segment airspeed display and a bank reference that follows the hull.
  for(let n=0;n<3;n++){
    const x=-.107+n*.075,y=-.759
    const pieces=[[0,.123,.055,.012],[.045,.069,.01,.05],[.045,.015,.01,.05],
      [0,0,.055,.012],[0,.015,.01,.05],[0,.069,.01,.05],[0,.061,.055,.012]]
    const factor=10**(2-n)
    pieces.forEach(([dx,dy,w,h],i)=>bar(x+dx,y+dy,w,h,
      s=>digits[Math.floor(s.speed/factor)%10]&(1<<i)?s.boosting?amber:0xedffff:off))
  }
  for(let i=-9;i<=9;i++)bar(i*.019-.006,-.809,.012,i===0?.03:.018,
    s=>s.bank===i?amber:i===0?cyan:0x365966)
  for(const side of [-1,1]) {
    for(let i=0;i<5;i++)bar(side*.149,-.757+i*.028,side*.036,.017,
      s=>s.warning===side?s.flash:0x23505f)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  const rgb=new T.Float32BufferAttribute(colors,4).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('color',rgb)
  geometry.setIndex(indices)
  let compression=1
  function fit(aspect) {
    const scale=T.MathUtils.clamp(aspect/1.32,.5,1)
    if(compression===scale)return
    compression=scale
    const position=geometry.getAttribute('position')
    for(let i=0;i<vertices.length;i+=3) {
      const depth=-vertices[i+2]
      const y=vertices[i+1]/depth
      // Pin the readouts just above the native keyboard legend, and extend
      // the canopy rails to the new sill height to keep the seal closed.
      const target=i<consoleStart
        ? y<0?y*(1+.69*(1-scale)):y
        : y>-.82?-.82+(y+.82)*scale:y
      position.setY(i/3,target*depth)
    }
    position.needsUpdate=true
  }
  function illuminate(state) {
    let changed=false
    for(const lamp of lamps) {
      const value=lamp.read(state)
      if(lamp.value===value)continue
      lamp.value=value
      tint.setHex(value)
      for(let i=lamp.index;i<lamp.index+4;i++)rgb.setXYZ(i,tint.r,tint.g,tint.b)
      changed=true
    }
    if(changed)rgb.needsUpdate=true
  }
  return {geometry,illuminate,fit}
}

export function createCockpit(camera) {
  const {geometry,illuminate,fit}=cabin()
  const material=new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,toneMapped:false,fog:false,
    depthTest:false,depthWrite:false,side:T.DoubleSide,forceSinglePass:true
  })
  const shell=new T.Mesh(geometry,material)
  shell.name='pilot-cockpit'
  shell.frustumCulled=false
  shell.visible=false
  shell.renderOrder=10000
  camera.add(shell)
  let disposed=false
  function update(race,active,time=race?.elapsed??0) {
    if(disposed)return
    shell.visible=!!(active && race?.ship && !race.result)
    if(!shell.visible)return
    const m=camera.projectionMatrix.elements
    fit(m[5]/m[0])
    shell.scale.set(1/m[0],1/m[5],1)
    const {ship:s,threat,equipment}=race
    const rock=threat?.rock
    const danger=rock && !rock.hit && !rock.destroyed && threat.seconds>0
    const side=danger?Math.cos(s.bearing)*(rock.x-s.x)+Math.sin(s.bearing)*(rock.z-s.z):0
    illuminate({
      accent:liveries[s.index]??liveries[0],weapon:weapons[equipment?.weapon]??amber,
      barrier:barriers[equipment?.barrier]??cyan,
      warning:danger?(side<0?-1:1):0,flash:Math.cos(time*11)>-.15?0xff5728:0x99331a,
      speed:Math.round(s.speed),throttle:Math.ceil(20*s.speed/s.maxSpeed),
      boost:Math.ceil(s.boost/5),boosting:s.boosting,shield:s.shield,ammo:s.ammo,
      bank:Math.round(T.MathUtils.clamp(s.bank+Math.sin(race.roll||0),-1,1)*9)
    })
  }
  return {update,dispose(){
    if(disposed)return
    disposed=true
    shell.removeFromParent()
    geometry.dispose()
    material.dispose()
  }}
}
