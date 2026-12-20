import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Half span, leading/trailing tip, outer engine station, fin height (m), cant (rad), sweep (m).
const variants = [
  ['KITE 01',    0xe98529, 0xf3e7cd, 2.91, -.60, 1.42, 1.98,  .75, -.16,  .18],
  ['VECTOR 27',  0xd31e31, 0xffe6ba, 3.05, 1.36, 2.52, 2.05,  .95,  .62,  .47],
  ['PHASE 88',   0x8c3eda, 0x8bf4ff, 2.75, 1.83, 2.75, 1.52, 1.18, -.53,  .74],
  ['TALON 09',   0x273649, 0xff8c1d, 3.17,-1.92, -.76, 1.80, 1.38,  .12, -.39],
  ['AURELIA 05', 0xffefcc, 0xc48128, 3.20,  .45, 1.48, 2.33,  .56,  .91,  .32],
  ['OFFSET 61',  0xb1cd15, 0x192335, 2.84, 1.17, 2.13, 1.66,  .89,  .41,  .22],
]

// Keep a single draw per finish for fixed parts, including the four engine stacks.
function batch(group) {
  const pieces = new Map()
  for (const part of [...group.children]) {
    part.updateMatrix()
    const source = part.geometry
    const geo = source.index ? source.toNonIndexed() : source.clone()
    geo.deleteAttribute('uv')
    geo.applyMatrix4(part.matrix)
    if (!pieces.has(part.material)) pieces.set(part.material, [])
    pieces.get(part.material).push(geo)
    source.dispose()
    group.remove(part)
  }
  for (const [material, geos] of pieces) {
    const mesh = new T.Mesh(mergeGeometries(geos), material)
    mesh.castShadow = mesh.receiveShadow = !material.isMeshBasicMaterial
    group.add(mesh)
    for (const geo of geos) geo.dispose()
  }
}

function fuselage(stations) {
  const vertices = [], indices = []
  const sides = 12
  for (const [z,halfWidth,height,baseline] of stations) {
    const offset = vertices.length / 3
    for (let i=0;i<sides;i++) {
      const theta = i * Math.PI * 2/sides
      vertices.push(halfWidth*Math.cos(theta), baseline + height*Math.sin(theta),z)
      if (offset) {
        const a = offset+i, b = offset+(i+1)%sides
        indices.push(a-sides,b-sides,a, a,b-sides,b)
      }
    }
  }
  const last = vertices.length/3-sides
  for (let i=1;i<sides-1;i++) indices.push(0,i+1,i, last,last+i,last+i+1)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function createCraft(index = 1) {
  if (!Number.isInteger(index) || !variants[index]) throw new RangeError('Unknown craft index')
  const [name,base,trim,span,front,rear,station,fin,cant,sweep] = variants[index]
  const root = new T.Group(), roll = new T.Group(), hull = new T.Group(), lid = new T.Group()
  root.name = name
  roll.name = 'bank'
  lid.name = 'canopy'
  const finish = (color,metalness=.39,roughness=.32) => new T.MeshStandardMaterial({color,metalness,roughness})
  const paint = finish(base), stripe = finish(trim,.3), carbon = finish(0x111b2b,.45,.43)
  const alloy = finish(0x8291a2,.62,.33), brass = finish(0xf5ad52,.55)
  const glass = finish(0x184065,.48,.14)
  glass.emissive.setHex(0x061b30)
  const light = color => new T.MeshBasicMaterial({color,toneMapped:false})
  const lamp = light(0x82edff), beacon = light(0xff4b24), core = light(0xf1ffff)
  function add(geometry,material,x=0,y=0,z=0,group=hull) {
    const part = new T.Mesh(geometry,material)
    part.position.set(x,y,z)
    group.add(part)
    return part
  }
  function slab(material,x,y,z,w,h,d,group) {
    return add(new T.BoxGeometry(w,h,d),material,x,y,z,group)
  }
  function tube(material,x,y,z,r1,r2,len) {
    const part = add(new T.CylinderGeometry(r2,r1,len,16),material,x,y,z)
    part.rotation.x = Math.PI/2
    return part
  }
  function plate(points,material,y,depth) {
    const outline = new T.Shape(points.map(([x,z]) => new T.Vector2(x,-z)))
    const geo = new T.ExtrudeGeometry(outline,{depth,bevelEnabled:true,bevelThickness:.024,bevelSize:.025,bevelSegments:1})
    const wing = add(geo,material,0,y,0)
    wing.rotation.x = -Math.PI/2
    return wing
  }

  const offset = index === 5 ? -.34 : 0
  add(fuselage([[-3.72,.065,.045,-.12],[-3.12,.38,.19,-.10],[-1.45,.75,.41,-.04],
    [.1,.89,.56,0],[1.42,1.07,.55,.02],[2.42,.90,.40,0],[2.72,.76,.27,-.06]]),paint,offset)
  add(fuselage([[-3.49,.10,.05,-.16],[-1.1,.65,.18,-.31],[1.85,.87,.21,-.39],[2.48,.64,.15,-.34]]),carbon,offset)
  slab(stripe,offset,.12,-2.58,.18,.035,1.46).rotation.x = -.208
  slab(carbon,offset,.456,-.32,1.13,.136,1.77)
  slab(alloy,offset,.61,.23,.67,.36,.26).rotation.x = -.22
  slab(carbon,offset,.72,.18,.57,.36,.22).rotation.x = -.22

  // The hinge stays on the rear sill. Its local forward axis rises when opening.
  lid.position.set(offset,.515,.64)
  const dome = add(new T.SphereGeometry(1,24,10,0,Math.PI*2,0,Math.PI/2),glass,0,0,-1.06,lid)
  dome.scale.set(.59,.58,1.24)
  for (const z of [-1.76,-.47]) {
    const r = .59*Math.sqrt(1-((z+1.06)/1.24)**2)
    add(new T.TorusGeometry(r,.035,6,20,Math.PI),alloy,0,.005,z,lid)
  }
  slab(stripe,0,.008,-1.06,1.19,.044,1.97,lid)
  for (let i=0;i<5;i++) slab(carbon,offset,.585-i*.012,.89+i*.166,.78,.06,.084)
  slab(beacon,offset,.445,2.22,.65,.07,.065)
  const flames = []
  const ignition = light(0x286681)
  ignition.name = 'ignition'
  const jet = new T.MeshBasicMaterial({vertexColors:true,transparent:true,
    blending:T.AdditiveBlending,depthWrite:false,toneMapped:false})
  function nozzle(x,y,end,r) {
    tube(carbon,x,y,end-.47,r*1.15,r,.95)
    tube(alloy,x,y,end-.34,r*1.11,r*1.11,.075)
    tube(brass,x,y,end-.18,r,r,.044)
    tube(alloy,x,y,end,r*.97,r*1.05,.108)
    tube(carbon,x,y,end+.065,r*.88,r*.88,.055)
    tube(lamp,x,y,end+.1,r*.70,r*.70,.045)
    tube(core,x,y,end+.13,r*.48,r*.48,.028)
    // Four interrupted arcs sit proud of the dark back plate, outside the bright core.
    for (let i=0;i<4;i++) {
      add(new T.RingGeometry(r*.76,r*.87,6,1,i*Math.PI/2+.12,Math.PI/2-.24),
        ignition,x,y,end+.105)
      const angle = i*Math.PI/2
      slab(alloy,x+Math.cos(angle)*r,y+Math.sin(angle)*r,end-.12,.085,.1,.39).rotation.z=angle
    }
    // The plume narrows and re-expands downstream. Fade into the sky at its tip.
    const profile = [[.68,0,1],[.73,.09,.84],[.32,.34,.32],[.49,.47,.55],[.22,.72,.18],[.02,1,0]]
    const geometry = new T.LatheGeometry(profile.map(([w,z])=>new T.Vector2(w*r,z)),16)
    const colors = []
    for (let i=0;i<geometry.attributes.position.count;i++) {
      const intensity = profile[i%profile.length][2]
      colors.push(intensity**2,intensity,intensity)
    }
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geometry.rotateX(Math.PI/2)
    const flame = new T.Mesh(geometry,jet)
    flame.position.set(x,y,end+.15)
    flame.name = 'exhaust'
    roll.add(flame)
    flames.push(flame)
  }
  for (const s of [-1,1]) {
    const x = (index===5 && s>0 ? station+.4 : station)*s
    const tip = span*s
    const leading = index===5 && s>0 ? front-1.58 : front
    const wing = [[.38*s,-1.96],[tip*.74,leading-.58],[tip,leading],[tip,rear],[.7*s,2.14]]
    plate(wing,carbon,-.21,.12)
    plate(wing,paint,-.07,.09)
    plate([[tip*.74,leading-.54],[tip,leading],[tip,leading+.15],[tip*.74,leading-.33]],stripe,.039,.022)
    slab(s<0?beacon:lamp,tip,.04,leading+.35,.068,.08,.46)
    const z = index===3 ? -1.7 : index===4 ? -1.46 : -.92
    const size = index===0 ? .52 : index===5 && s>0 ? .54 : .416
    add(fuselage([[z-.56,.045,.05,0],[z,.74*size,.79*size,0],[z+.68,size,size,0],
      [1.77,size,size,0],[2.35,size*.81,size*.81,0]]),paint,x,.19)
    tube(stripe,x,.19,1.46,size*1.025,size*1.025,.15)
    tube(carbon,x,.19,1.73,size*1.02,size*1.02,.082)
    tube(brass,x*.72,.14,.98,.177,.177,1.56)
    for (const dz of [.38,1.54]) tube(carbon,x*.72,.14,dz,.192,.192,.105)
    for (let i=0;i<3;i++) slab(stripe,x,.198+size,.36+i*.19,.25,.036,.073)
    const height = index===5 ? fin*(s<0 ? 1.58 : .61) : fin
    const angle = Math.PI/2-s*cant
    const edge = t => [[height*t,-.75+(.75+sweep)*t],[height*t,.67+(sweep-.27)*t]]
    function rudder(from,to,material) {
      const blade = plate([...edge(from),...edge(to).reverse()],material,0,.088)
      blade.rotation.order = 'ZXY'
      blade.rotation.z = angle
      blade.position.set(x+.044*Math.sin(angle),.39-.044*Math.cos(angle),1.54)
    }
    rudder(0,.77,paint)
    rudder(.795,1,stripe)
    if (index===4) {
      // Wide circular shrouds distinguish Aurelia's low tail in pursuit view.
      add(new T.TorusGeometry(.57,.076,6,24),stripe,x,.19,2.57)
      slab(alloy,x,.19,2.57,1.13,.075,.13)
    }
    nozzle(x,.19,2.85,size*.84)
    nozzle(offset+s*.464,-.06,3.02,.407)
    slab(alloy,offset+s*.91,.22,1.83,.085,.06,1.53).rotation.y = s*.18
  }
  if (index===0) {
    const width = station + Math.sin(cant)*fin
    plate([[-width,1.74],[0,2.06],[width,1.74],[width,2.07],[0,2.51],[-width,2.07]],
      stripe,.39+fin*Math.cos(cant)-.06,.075)
  }
  batch(hull)
  batch(lid)
  roll.add(hull,lid)
  root.add(roll)
  function update({speed=0,boosting=false,canopy=0,bank=0}={}) {
    roll.rotation.z = bank
    lid.rotation.x = T.MathUtils.clamp(canopy,0,1)*1.16
    const thrust = T.MathUtils.clamp(speed/320,0,1)
    ignition.color.setHex(boosting ? 0xffa434 : speed>.01 ? 0x58deff : 0x286681)
    jet.opacity = boosting ? .98 : .5+.26*thrust
    jet.color.setHex(boosting ? 0xe3fbff : 0x43baff)
    const width = boosting ? 1.24 : .83+.17*thrust
    for (const flame of flames) {
      flame.visible = boosting || speed>.01
      flame.scale.set(width,width,(boosting ? 2.6 : .12) + thrust*1.28)
    }
  }
  let disposed = false
  function dispose() {
    if (disposed) return
    disposed = true
    root.removeFromParent()
    const materials = new Set()
    root.traverse(o => {
      if (!o.isMesh) return
      o.geometry.dispose()
      materials.add(o.material)
    })
    for (const material of materials) material.dispose()
  }
  update()
  return {root,update,dispose}
}
