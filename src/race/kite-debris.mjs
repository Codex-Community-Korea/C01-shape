import * as T from 'three'

const tau = Math.PI * 2
const shell = 0xbecbd0, frame = 0x334756, shadow = 0x172334, copper = 0xe48436

// Bake a whole moving object into a single flat-shaded, vertex-coloured mesh.
// Coordinates are local to its collision sphere, with the approach along -Z.
function sculpt(draw) {
  const xyz = [], rgb = [], v = new T.Vector3(), tint = new T.Color(), pose = new T.Object3D()
  function part(g, color, x=0, y=0, z=0, rx=0, ry=0, rz=0) {
    pose.position.set(x,y,z)
    pose.rotation.set(rx,ry,rz)
    pose.updateMatrix()
    const p = g.attributes.position
    for (let i=0; i<(g.index?.count ?? p.count); i++) {
      v.fromBufferAttribute(p,g.index ? g.index.getX(i) : i).applyMatrix4(pose.matrix)
      if (i%3===0) tint.setHex(typeof color==='function' ? color(v,i/3) : color)
      xyz.push(v.x,v.y,v.z)
      rgb.push(tint.r,tint.g,tint.b)
    }
    g.dispose()
  }
  function box(c,w,h,d,...at) { part(new T.BoxGeometry(w,h,d),c,...at) }
  function drum(c,r,h,z,x=0,y=0) { part(new T.CylinderGeometry(r,r,h,12),c,x,y,z,Math.PI/2) }
  draw({part,box,drum})
  const g = new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.computeVertexNormals()
  return g
}

function sandstone({part}) {
  const g = new T.DodecahedronGeometry(1,2), p = g.attributes.position
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i)
    const h=.91+.086*Math.sin(6*x-3*z+2*y)+.052*Math.cos(9*y+4*z)
    p.setXYZ(i,x*h,Math.round(y*h*15)/15,z*h*.93)
  }
  // Sedimentary bands follow the fracture, so they tumble with the rock.
  part(g,({x,y,z})=>{
    const seam=Math.sin(15*y+3*x+1.5*z)
    return seam<-.87 ? 0x743027 : seam>.89 ? 0xffaa58 : seam>0 ? 0xc0562c : 0x9f4025
  })
  for (let j=0;j<5;j++) {
    const a=j*2.4
    part(new T.IcosahedronGeometry(.085+.02*j),0xe17e42,.86*Math.cos(a),.84*Math.sin(a),.26,j,a)
  }
}

function glacier({part}, chip=false) {
  // Clipped, unequal prisms create a broken face rather than a round ice ball.
  function shard(x,y,z,w,h,lean,twist) {
    const g=new T.CylinderGeometry(.57*w,w,h,5), p=g.attributes.position
    for (let i=0;i<p.count;i++) {
      const u=p.getX(i), v=p.getY(i), d=p.getZ(i)
      p.setY(i,v+(v>0 ? u*.65-d*.3 : -.25*u))
    }
    part(g,({y},i)=>y>.48 ? 0xe3feff : y<-.45 ? 0x4483ca :
      [0x94ecff,0x72b8ed,0xc2f8ff,0x559eda][Math.floor(i/2)%4],x,y,z,.09,twist,lean)
  }
  if (chip) {
    shard(0,0,0,.73,1.52,.39,.3)
    shard(.38,-.22,.26,.3,.97,-.58,1.4)
  } else {
    shard(-.34,-.02,-.14,.52,1.49,.18,.6)
    shard(.22,.04,-.12,.55,1.64,-.14,1.5)
    shard(.59,-.11,.19,.34,1.06,-.26,.9)
    shard(-.12,-.17,.43,.38,1.17,.32,.2)
    shard(-.68,-.1,.17,.19,.82,.29,1.7)
  }
}

function panel({box,drum}) {
  box(frame,1.9,.084,.094,0,0,0)
  drum(copper,.161,.3,0)
  drum(shadow,.113,.034,.163)
  drum(shell,.049,.05,.185)
  for (const side of [-1,1]) {
    box(shell,.75,.71,.054,side*.575,0,0)
    for (let i=0;i<4;i++) for (let j=0;j<3;j++) {
      const c=[0x3155be,0x486fd3,0x263c92,0x37458d][(i+j)%4]
      box(c,.166,.207,.062,side*(.306+.179*i),.224*(j-1),0)
    }
    for (const y of [-.35,.35]) box(copper,.78,.034,.082,side*.575,y,0)
    box(frame,.052,.72,.089,.951*side,0,0)
  }
}

function engine({part,box,drum}) {
  drum(frame,.54,1.06,0)
  for (const z of [-.42,.19,.48]) drum(z===.19 ? copper : shell,.58,.081,z)
  for (let j=0;j<8;j++) {
    const a=j*tau/8
    box(j%2 ? shell : frame,.18,.09,.47,.55*Math.sin(a),.55*Math.cos(a),-.118,0,0,-a)
  }
  part(new T.CylinderGeometry(.47,.33,.32,10),shadow,0,0,.66,Math.PI/2)
  drum(copper,.39,.028,.826)
  drum(shadow,.324,.03,.835)
  drum(0x934733,.153,.031,.84)
  box(shell,.46,.13,.83,.69,.08,-.11,0,-.26,.13)
  box(copper,.44,.15,.13,.65,.07,.075,0,-.26,.13)
  box(frame,.41,.085,.99,-.62,.11,-.14,-.13,.24,.31)
}

function wreckage({box,drum}) {
  box(frame,1.55,.84,.22,0,0,0,0,0,-.18)
  for (let j=-2;j<=2;j++) {
    const h=1.14+.28*Math.sin(j*4)
    box(j===1 ? copper : shell,.26,h,.16,.29*j,-.065*j,.13,j*.11,0,-.19)
    box(frame,.05,h+.23,.14,.29*j,-.065*j,-.15,j*.14,0,-.19)
  }
  drum(shadow,.27,.28,.17,-.18,-.12)
  drum(copper,.18,.08,.335,-.18,-.12)
  box(shell,.16,.14,.79,.5,-.21,-.37,0,-.48)
}

// A breached reactor housing. Exposed ribs and feed lines continue past
// missing armour plates, framing the recessed turbine and its hot bearings.
function reactor({part,box,drum}) {
  drum(shadow,.78,.84,-.07)
  drum(frame,.68,.16,.39)
  drum(shadow,.54,.065,.47)
  for (const z of [-.48,-.13,.26]) {
    part(new T.TorusGeometry(.798,.048,6,24),z===-.13 ? copper : shell,0,0,z)
  }
  for (let i=0;i<24;i++) {
    const a=i*tau/24, x=Math.sin(a), y=Math.cos(a)
    const broken=(i>=2 && i<=5) || i===16 || i===19
    const length=broken ? .51+.2*Math.cos(i) : .81
    box(frame,.055,.13,length+.24,.824*x,.824*y,-.03,0,0,-a)
    if (!broken) {
      box(i%4===0 ? copper : i%3 ? shell : 0x657f92,.196,.102,length,.864*x,.864*y,-.045,0,0,-a)
      box(shadow,.129,.036,.25,.92*x,.92*y,-.03,0,0,-a)
    } else {
      box(copper,.042,.052,length,.8*x,.8*y,.31,.21*x,.18*y,-a)
    }
    box(i%3 ? 0x8196a3 : copper,.081,.28,.087,.422*x,.422*y,.527,0,.28,-a-.33)
    if (i%2===0) box(shell,.164,.135,.19,.67*x,.67*y,.466,0,0,-a)
  }
  drum(frame,.295,.134,.533)
  drum(shadow,.226,.084,.591)
  drum(0x883831,.162,.032,.638)
  part(new T.TorusGeometry(.532,.024,6,32),copper,0,0,.566)
}

export function createKiteDebris(scene,race) {
  const root=new T.Group(), shapes=new Map(), objects=[]
  root.name='KITE zone obstacles'
  scene.add(root)
  const rock=new T.MeshStandardMaterial({vertexColors:true,roughness:.94})
  const ice=new T.MeshStandardMaterial({vertexColors:true,roughness:.19,metalness:.14,emissive:0x124070})
  const alloy=new T.MeshStandardMaterial({vertexColors:true,roughness:.47,metalness:.39,emissive:0x080d17})
  const lamp=new T.MeshBasicMaterial({color:0xff7336,toneMapped:false})
  const builders={fall:sandstone,wall:glacier,chip:k=>glacier(k,true),panel,debris:engine,trail:wreckage,core:reactor}
  let targets, disposed=false
  function bind() {
    root.clear()
    objects.length=0
    targets=race.zoneTargets
    for (const b of targets??[]) {
      const name=b.trail ? 'trail' : b.type
      if (!builders[name]) continue
      if (!shapes.has(name)) shapes.set(name,sculpt(builders[name]))
      const mesh=new T.Mesh(shapes.get(name),name==='fall' ? rock : b.kind==='ice' ? ice : alloy)
      mesh.name='KITE '+name
      mesh.scale.setScalar(b.radius)
      if (name==='core') {
        if (!shapes.has('bearing')) shapes.set('bearing',new T.TorusGeometry(.19,.028,6,24))
        const glow=new T.Mesh(shapes.get('bearing'),lamp)
        glow.position.z=.674
        mesh.add(glow)
      }
      root.add(mesh)
      objects.push({b,mesh})
    }
  }
  function update(time,low=false) {
    if (disposed) return
    if (targets!==race.zoneTargets) bind()
    const t=race.elapsed??time
    for (const {b,mesh} of objects) {
      const d=race.ship.z-b.z
      const tracked=race.zoneWarning?.rock===b || race.threat?.rock===b || race.missiles?.some(m=>m.target===b)
      mesh.visible=!b.destroyed && !b.hit && (tracked || (d> -30-b.radius && d<(b.type==='core'?1380:low?650:880)))
      if (!mesh.visible) continue
      mesh.position.copy(b)
      const a=t*(b.rate??0)+(b.phase??0)
      switch (b.type) {
        case 'fall': {
          const u=b.release===null ? 0 : T.MathUtils.clamp((t-b.release)/b.duration,0,1)
          mesh.rotation.set(b.z*.013+u*2.6,b.side*(.4+u*1.7),b.side*(.2+u*3.1))
          break
        }
        case 'wall':
          mesh.rotation.set(.11*Math.sin(a),b.side*(.4+.28*Math.cos(a)),b.side*(.19+.22*Math.sin(a)))
          break
        case 'chip':
          mesh.rotation.set(.7*a,.8*a,-1.49*a)
          break
        case 'panel':
          mesh.rotation.set(.53*Math.cos(2*a),.39*Math.sin(a),-b.side*a)
          break
        case 'debris':
          mesh.rotation.set((b.trail ? -1.57 : .81)*a,b.side*a*.83,a*1.35)
          break
        case 'core':
          mesh.rotation.set(.17,.33,.068*t)
          lamp.color.setRGB(1,.24+.18*Math.sin(t*5),.045)
          break
      }
    }
  }
  function dispose() {
    if (disposed) return
    disposed=true
    root.removeFromParent()
    for (const g of shapes.values()) g.dispose()
    for (const m of [rock,ice,alloy,lamp]) m.dispose()
  }
  update(0)
  return {update,dispose}
}
