import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const carbon=0x142031, webbing=0x344357, alloy=0x96b2c5, ceramic=0xeaf1ef
const amber=0xffae37, rescue=0xff611a, bronze=0xb9672b, ice=0x8fe5fa
const halfPi=Math.PI/2

// Bake all the fittings for one rigid joint. The suit owns its skeleton and
// gait, so none of the accessories needs a pose solver or a per-frame matrix.
function fittings(parent,material,name,build) {
  const parts=[]
  const paint=new T.Color()
  function part(g,color,x=0,y=0,z=0) {
    g.translate(x,y,z)
    const rgb=new Float32Array(g.attributes.position.count*3)
    paint.setHex(color)
    for(let i=0;i<rgb.length;i+=3)paint.toArray(rgb,i)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    parts.push(g)
  }
  function box(color,x,y,z,w,h,d,roll=0,pitch=0) {
    part(new T.BoxGeometry(w,h,d).rotateZ(roll).rotateX(pitch),color,x,y,z)
  }
  function disc(color,x,y,z,r,h,axis='y') {
    const g=new T.CylinderGeometry(r,r,h,12)
    if(axis==='x')g.rotateZ(halfPi)
    if(axis==='z')g.rotateX(halfPi)
    part(g,color,x,y,z)
  }
  function hose(color,r,points,steps=10,loop=false) {
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),loop)
    part(new T.TubeGeometry(path,steps,r,6,loop),color)
  }
  build({box,disc,hose})
  const geometry=mergeGeometries(parts)
  for(const part of parts)part.dispose()
  const mesh=new T.Mesh(geometry,material)
  mesh.matrixAutoUpdate=false
  mesh.name='Pilot 01 · '+name
  parent.add(mesh)
  return mesh
}

function helmet({box,disc,hose}) {
  // Dual seal follows the boundary of the curved lens, clear of the sky glints.
  const rim=(w,h,z)=>Array.from({length:24},(_,i)=>{
    const a=i*Math.PI/12
    return [w*Math.cos(a),h*Math.sin(a)-.011,z]
  })
  hose(carbon,.012,rim(.265,.202,-.185),40,true)
  hose(amber,.006,rim(.259,.197,-.198),40,true)
  for(const side of [-1,1]){
    // Longitudinal seams follow the dome from the brow to the rear service hatch.
    const arc=Array.from({length:12},(_,i)=>{
      const a=-.63+i*.172
      return [side*.115,.251*Math.cos(a),.251*Math.sin(a)]
    })
    hose(alloy,.005,arc,16)
    disc(carbon,side*.341,-.012,.001,.018,.006,'x')
    disc(amber,side*.345,-.012,.001,.009,.005,'x')
    for(const sign of [-1,1]){
      box(webbing,side*.32,-.012+sign*.068,.001,.01,.015,.034)
      box(ceramic,side*.326,-.012+sign*.068,.001,.006,.008,.016)
    }
    box(webbing,side*.102,.022,.25,.024,.062,.019)
    box(ice,side*.102,.022,.261,.012,.039,.005)
  }
  // The rear grille and centre clasp sit below the orange recognition strip.
  for(let i=-1;i<=1;i++)box(carbon,0,-.072+i*.012,.263,.072,.006,.006)
  box(ceramic,0,.022,.275,.043,.037,.007)
  box(rescue,0,.022,.28,.013,.023,.004)
}

function lifeSupport({box,disc,hose}) {
  for(const side of [-1,1]){
    // Webbing clears the chest display, then tapers towards the belt.
    const x=side*.155
    // Fixed shoulder yoke spans the rounded shell without touching the arm pivots.
    box(webbing,x,.489,-.128,.04,.027,.117,0,-.35)
    box(alloy,x,.508,-.075,.05,.019,.061,0,-.18)
    box(rescue,x,.519,-.077,.024,.007,.042,0,-.18)
    box(webbing,x,.399,-.18,.038,.167,.019,-side*.072)
    box(amber,x,.399,-.191,.008,.16,.004,-side*.072)
    box(webbing,side*.128,.233,-.164,.036,.189,.018,-side*.24,-.15)
    box(alloy,x,.413,-.193,.049,.052,.012)
    box(carbon,x,.413,-.201,.032,.033,.006)
    box(ceramic,x,.413,-.206,.041,.009,.006)
    box(bronze,side*.115,.174,-.163,.044,.027,.018,-side*.24)
    // The regulators sit forward of the twin thrusters and feed the upper manifold.
    const tank=side*.178
    disc(carbon,tank,.489,.224,.033,.023)
    disc(amber,tank,.502,.224,.028,.011)
    hose(webbing,.014,[[tank,.5,.224],[side*.182,.535,.249],
      [side*.15,.55,.275],[side*.098,.543,.291],[side*.084,.506,.293]])
    disc(alloy,side*.084,.52,.293,.023,.022)
    for(const y of [.223,.4]){
      disc(alloy,tank,y,.224,.057,.011)
      box(carbon,side*.233,y,.224,.012,.039,.041)
      box(amber,side*.241,y,.224,.006,.017,.026)
    }
    box(webbing,side*.231,.286,.224,.012,.07,.047)
    for(let i=0;i<3;i++)box(i===2?rescue:ceramic,side*.239,.268+i*.018,.224,.006,.008,.029)
    // Fasteners frame the raised 01 without obscuring the unit or exhaust bells.
    for(const y of [.309,.47])disc(carbon,side*.103,y,.349,.009,.009,'z')
    box(alloy,side*.099,.17,.329,.021,.041,.023)
  }
  // Pressure valve and braided return line alongside the existing front console.
  disc(carbon,-.098,.311,-.189,.037,.034,'z')
  disc(alloy,-.098,.311,-.21,.028,.012,'z')
  disc(bronze,-.098,.311,-.219,.019,.011,'z')
  hose(carbon,.012,[[-.098,.311,-.219],[-.096,.275,-.241],[-.068,.218,-.21],
    [-.015,.201,-.181],[.043,.214,-.177],[.047,.258,-.186]])
  box(webbing,0,.172,.335,.156,.034,.018)
  for(let i=-2;i<=2;i++)box(carbon,i*.026,.172,.346,.012,.024,.006,-.25)
}

function utilityBelt({box}) {
  for(const side of [-1,1]){
    box(alloy,side*.096,.095,-.162,.025,.079,.018)
    box(webbing,side*.096,.095,-.173,.013,.043,.006)
    box(carbon,side*.2,.045,-.069,.062,.085,.017)
    box(alloy,side*.2,.068,-.08,.065,.026,.011)
    box(amber,side*.2,.042,-.081,.022,.029,.009)
    box(carbon,side*.244,.054,.016,.014,.069,.029)
    box(alloy,side*.253,.059,.016,.007,.019,.039)
  }
  box(carbon,0,.094,-.19,.026,.028,.009)
  box(amber,0,.094,-.196,.012,.016,.005)
}

function shin({disc,box},side) {
  disc(webbing,side*.087,0,0,.062,.034,'x')
  disc(alloy,side*.106,0,0,.044,.012,'x')
  disc(carbon,side*.114,0,0,.026,.007,'x')
  box(amber,side*.119,0,0,.005,.011,.031)
  box(webbing,0,-.017,-.138,.078,.018,.009)
  box(rescue,0,-.017,-.144,.044,.009,.004)
  box(webbing,side*.093,-.139,0,.014,.136,.038)
  box(alloy,side*.102,-.141,0,.006,.098,.019)
  box(carbon,0,-.141,.093,.045,.127,.014)
  for(let i=0;i<3;i++)box(alloy,0,-.106-i*.029,.102,.035,.012,.007)
}

function boot({box,disc},side) {
  disc(webbing,side*.089,0,0,.041,.029,'x')
  disc(alloy,side*.106,0,0,.028,.009,'x')
  box(carbon,side*.112,0,0,.006,.011,.028)
  box(webbing,0,.027,-.118,.167,.017,.04)
  box(amber,side*.071,.036,-.118,.034,.011,.031)
  box(carbon,0,-.042,-.198,.124,.027,.012)
  box(ice,0,-.04,.114,.06,.014,.005)
  // Lugs wrap the sides of the sole, leaving its existing ground plane intact.
  for(let i=0;i<5;i++)box(webbing,0,-.09,.064-i*.054,.208,.035,.029)
}

export function addSuitDetail(crew) {
  const hips=crew.pilot.getObjectByName('Pelvis')
  const torso=hips.getObjectByName('Pressure suit')
  const shell=new T.MeshStandardMaterial({vertexColors:true,roughness:.54,metalness:.23})
  const indicators=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  const body=[
    fittings(torso.getObjectByName('Helmet'),shell,'visor & headset',helmet),
    fittings(torso,shell,'harness & oxygen',lifeSupport),
    fittings(hips,shell,'utility belt',utilityBelt),
  ]
  const optional=[fittings(torso,indicators,'telemetry',({box})=>{
    for(let i=0;i<3;i++){
      box(0x73fff1,.056+i*.016,.228,.353,.009,.019,.006)
      box(ice,-.002+i*.033,.381,-.222,.02,.006,.005)
    }
  })]
  for(const side of [-1,1]){
    const knee=hips.getObjectByName('Hip '+side).getObjectByName('Knee')
    optional.push(fittings(knee,shell,'knee '+side,tools=>shin(tools,side)),
      fittings(knee.getObjectByName('Ankle'),shell,'boot '+side,tools=>boot(tools,side)))
  }
  return {
    update(time=0,low=false) {
      for(const mesh of optional)mesh.visible=!low
      if(!low)indicators.color.setScalar(.8+.2*Math.sin(time*3.2))
    },
    dispose() {
      for(const mesh of [...body,...optional]){
        mesh.removeFromParent()
        mesh.geometry.dispose()
      }
      body.length=optional.length=0
      shell.dispose()
      indicators.dispose()
    }
  }
}
