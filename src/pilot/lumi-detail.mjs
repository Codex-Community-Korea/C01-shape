import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const mounted = new WeakMap()
const porcelain = 0xf6f4e9, tangerine = 0xff6718, seal = 0x172333, alloy = 0x394c5e
const plate = (w,h,d,r) => new RoundedBoxGeometry(w,h,d,2,r)
const barrel = (top,bottom,h) => new T.CylinderGeometry(top,bottom,h,20)
const port = (r,h) => barrel(r,r,h).rotateX(Math.PI/2)

// Tooling for one moving joint. Keep the painted parts in a single draw.
function assembly(parts) {
  const pieces = parts.map(([shape,paint,x,y,z]) => {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (shape !== g) shape.dispose()
    g.translate(x,y,z)
    const rgb = new Float32Array(g.attributes.position.count * 3)
    const ink = new T.Color(paint)
    for (let i=0;i<rgb.length;i+=3) ink.toArray(rgb,i)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    return g
  })
  const result = mergeGeometries(pieces)
  for (const g of pieces) g.dispose()
  return result
}

// The field camera sees the -Z side. Bow the glass outward and draw in the
// lower cheeks, keeping the bezel and the glass on the same curved surface.
function face(w,h,d,r) {
  const g = plate(w,h,d,r)
  const {position:p,normal:n} = g.attributes
  const flat = .78*(w/2-r)**2+.45*(h/2-r)**2
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i)
    p.setXYZ(i,x*(1+.25*y),y,p.getZ(i)+.78*x*x+.45*y*y-flat)
    const nz=n.getZ(i), nx=(n.getX(i)-1.56*x*nz)/(1+.25*y)
    n.setXYZ(i,nx,n.getY(i)-.25*x*nx-.9*y*nz,nz)
  }
  g.normalizeNormals()
  return g
}

function housing() {
  const shell = plate(.482,.398,.376,.145)
  const {position:p,normal:n} = shell.attributes
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), back=Math.max(0,p.getZ(i))
    const sx=1+.23*y-6*back*back, sy=1-5*back*back
    p.setXY(i,x*sx,y*sy)
    const nx=n.getX(i)/sx, ny=(n.getY(i)-.23*x*nx)/sy
    n.setXYZ(i,nx,ny,n.getZ(i)+back*(12*x*nx+10*y*ny))
  }
  shell.normalizeNormals()
  const parts = [
    [shell,porcelain,0,0,.014],
    [face(.443,.329,.134,.067),seal,0,.007,-.143],
    [plate(.098,.032,.042,.012),tangerine,0,-.155,-.139],
    [port(.094,.026),alloy,0,.003,.202],
    [port(.073,.012),seal,0,.003,.219],
    [port(.052,.009),tangerine,0,.003,.228],
    [barrel(.036,.05,.035),alloy,.079,.195,.028],
    [barrel(.028,.033,.017),tangerine,.079,.218,.028]
  ]
  for (const s of [-1,1]) {
    parts.push([plate(.104,.085,.111,.023),alloy,.237*s,-.014,.041])
    for (let i=-1;i<=1;i++) parts.push([new T.BoxGeometry(.036,.009,.016).rotateY(s*.43),seal,.123*s,.018*i,.184])
  }
  return assembly(parts)
}

function stabilizer() {
  return assembly([
    [barrel(.077,.081,.137),porcelain,0,-.004,0],
    [barrel(.057,.077,.035),tangerine,0,.082,0],
    [new T.SphereGeometry(.058,16,8).scale(1,.31,1),tangerine,0,.099,0],
    [barrel(.081,.07,.025),alloy,0,-.085,0],
    [barrel(.073,.067,.022),tangerine,0,-.108,0],
    [barrel(.066,.048,.039),seal,0,-.138,0],
    [port(.023,.012),alloy,0,.004,-.079],
    [new T.BoxGeometry(.041,.012,.009),tangerine,0,-.04,-.079]
  ])
}

export function addLumiDetail(crew) {
  const {lumi,pilot} = crew
  if (mounted.has(lumi)) return mounted.get(lumi)
  const shell = lumi.getObjectByName('Shell')
  const display = shell?.getObjectByName('Display')
  if (!display) return {update(){},dispose(){}}

  // Keep the campaign's shell, pose, blink and follow path alive. Only the
  // original baked surfaces are masked, never another attachment or its rig.
  const original = []
  for (const name of ['Shell','Display','Stabilizer -1','Stabilizer 1']) {
    const joint = shell.getObjectByName(name)
    for (const mesh of joint?.children ?? []) {
      if (mesh.isMesh && !mesh.name && mesh.visible && mesh.material.vertexColors) original.push(mesh)
    }
  }
  const paint = new T.MeshStandardMaterial({vertexColors:true,roughness:.38,metalness:.14})
  const glass = new T.MeshPhysicalMaterial({color:0x07182b,roughness:.22,clearcoat:1,clearcoatRoughness:.15})
  const signal = new T.MeshBasicMaterial({color:0x62ffeb,toneMapped:false})
  const exhaust = new T.MeshBasicMaterial({color:0x88f5ff,toneMapped:false})
  const head = new T.Group()
  head.name = 'LUMI · field shell'
  const shapes = new Set()
  function fit(parent,name,geo,mat,x,y,z) {
    const m = new T.Mesh(geo,mat)
    shapes.add(geo)
    m.name = name
    m.position.set(x,y,z)
    m.castShadow = m.receiveShadow = mat===paint
    parent.add(m)
    return m
  }
  function fixed(...args) {
    const mesh=fit(...args)
    mesh.updateMatrix()
    mesh.matrixAutoUpdate=false
  }
  fixed(head,'Ceramic housing',housing(),paint,0,0,0)
  fixed(head,'Visor',face(.405,.29,.131,.064),glass,0,.008,-.183)
  const mast = fit(head,'Receiver',assembly([
    [barrel(.009,.014,.103),alloy,0,.051,0],
    [barrel(.018,.016,.027),porcelain,0,.104,0],
    [new T.CapsuleGeometry(.018,.035,3,10).rotateZ(.64),tangerine,-.009,.132,0]
  ]),paint,.079,.224,.028)
  fixed(mast,'Beacon',new T.SphereGeometry(.017,12,8),signal,-.029,.157,0)
  const voice = fit(head,'Voice',new T.CapsuleGeometry(.006,.034,3,8).rotateZ(Math.PI/2),signal,0,-.058,-.251)
  const pod = stabilizer()
  const jet = new T.ConeGeometry(.042,.073,16).rotateX(Math.PI).translate(0,-.0365,0)
  const pixel = new T.CapsuleGeometry(.021,.054,4,12).scale(1,1,.49)
  const sides = [-1,1].map(s => {
    const engine = fit(head,'Thruster '+s,pod,paint,.298*s,-.012,.041)
    const flame = fit(engine,'Ion core',jet,exhaust,0,-.157,0)
    const eye = fit(head,'Optic '+s,pixel,signal,.081*s,.023,-.252)
    eye.rotation.y = -s*.13
    return {s,engine,flame,eye}
  })
  for (const mesh of original) mesh.visible=false
  shell.add(head)

  const calm = new T.Color(0x58ffeb), speaking = new T.Color(0xdafff4), danger = new T.Color(0xff4055)
  let last,focus=0,speech=0,gaze=0,closed=false
  function update(time=0,low=false,state={}) {
    if (closed) return
    const blend = last===undefined || time<last ? 1 : -Math.expm1(-14*(time-last))
    last=time
    const helping = state.mining || state.repairing || shell.rotation.x<-.1
    const talking = state.talking ?? state.lumiTalking ?? helping
    const alert = state.alert ?? state.lumiAlert ?? false
    focus += (Number(!!alert)-focus)*blend
    speech += (Number(!!talking)-speech)*blend
    const beat = speech*(.5+.5*Math.sin(21*time))
    const blink = state.blink == null ? display.scale.y : state.blink ? .1 : 1
    const dx = pilot.position.x-lumi.position.x, dz = pilot.position.z-lumi.position.z
    const lateral = dx*Math.cos(lumi.rotation.y)-dz*Math.sin(lumi.rotation.y)
    const aim = T.MathUtils.clamp(lateral,-1,1)*(.04+.24*speech)*(1-focus)
    gaze += (aim-gaze)*blend
    head.rotation.y = -gaze
    head.rotation.x = .088*focus-.062*beat
    mast.rotation.set(.38-.34*focus+.068*Math.sin(time*2.7),0,-.43+.35*focus+.17*speech+.05*Math.cos(time*4))
    signal.color.copy(calm).lerp(speaking,beat).lerp(danger,focus)
    voice.scale.set(.68+.94*beat,.66+2.4*beat,1)
    for (const {s,engine,flame,eye} of sides) {
      eye.scale.y=blink*(1+.16*focus-.13*beat)
      eye.rotation.z=s*(.05-.29*focus)
      engine.rotation.z=s*(.089+.105*focus+.029*Math.sin(3.4*time+s))
      flame.scale.y=.73+.27*focus+(low ? 0 : .17*Math.cos(18*time+s))
    }
  }
  function dispose() {
    if (closed) return
    closed=true
    head.removeFromParent()
    for (const mesh of original) mesh.visible=true
    for (const g of shapes) g.dispose()
    for (const mat of [paint,glass,signal,exhaust]) mat.dispose()
    mounted.delete(lumi)
  }
  const detail={update,dispose}
  mounted.set(lumi,detail)
  update()
  return detail
}
