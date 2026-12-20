import * as T from 'three'
import { createMartian } from './martians.mjs'

// The swarm faces +Z. Each rigid part is one shell and one light mesh.
// Instances share the baked geometry, but not their charge or damage response.
const pool = new Map()
const ink = 0x251732, plum = 0x5c285d, wine = 0xb52d68, iris = 0x684ed4
const periwinkle = 0xb5aaff, brass = 0xe09847, gold = 0xffd884
const ember = 0xff7429, pink = 0xff318c, orchid = 0xff86e0, pearl = 0xfff3c6
const tau = Math.PI * 2
const polar = (r, a, z) => [r * Math.cos(a), r * Math.sin(a), z]
const reflect = (s, points) => points.map(([x, y, z]) => [s*x, y, z])

function batch() {
  const positions = [], colors = []
  const tint = new T.Color()
  return {
    tri(a,b,c,color,gain=1) {
      positions.push(...a,...b,...c)
      tint.setHex(color).multiplyScalar(gain)
      for (let i=0;i<3;i++) colors.push(tint.r,tint.g,tint.b)
    },
    bake() {
      if (!positions.length) return null
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
      geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
      geometry.computeVertexNormals()
      geometry.computeBoundingSphere()
      return geometry
    }
  }
}

// Individually faceted plates with a bevel, a central ridge and a dark underside.
function plate(layer, points, z, rise, color, rim=ink, bevel=.12) {
  const path = points.map(([x,y,d])=>[x,y,z+(d ?? 0)])
  const n = path.length
  let x=0, y=0, depth=0, area=0
  path.forEach(([a,b,d],i)=>{
    x+=a/n; y+=b/n; depth+=d/n
    const next = path[(i+1)%n]
    area += a*next[1]-b*next[0]
  })
  if (area < 0) path.reverse()
  const top = [x,y,depth+rise], back = [x,y,depth-rise*.55]
  const inset = path.map(([a,b,d])=>[a+(x-a)*bevel,b+(y-b)*bevel,d+rise*.32])
  for (let i=0;i<n;i++) {
    const j=(i+1)%n
    layer.tri(path[i],path[j],inset[j],rim)
    layer.tri(path[i],inset[j],inset[i],rim)
    layer.tri(inset[i],inset[j],top,color,i%2 ? .78 : 1)
    layer.tri(path[j],path[i],back,plum,.45)
  }
}

// Tapered inlays, antennae, and the branching luminous veins of the wings.
function stroke(layer, points, width, color, end=width) {
  for(let i=1;i<points.length;i++){
    const a=points[i-1], b=points[i], dx=b[0]-a[0], dy=b[1]-a[1]
    const len = Math.hypot(dx,dy) || 1
    const edge = (p,t,side) => {
      const w = side*(width+(end-width)*t/(points.length-1))*.5/len
      return [p[0]-dy*w,p[1]+dx*w,p[2]]
    }
    const l=edge(a,i-1,1), r=edge(a,i-1,-1)
    const m=edge(b,i,1), n=edge(b,i,-1)
    layer.tri(l,r,n,color)
    layer.tri(l,n,m,color)
  }
}

function arc(layer, x,y,z,r,width,color,count=24,from=0,to=tau) {
  const p = (i,radius) => {
    const a = from + (to-from)*i/count
    return [x+radius*Math.cos(a),y+radius*Math.sin(a),z]
  }
  for(let i=0;i<count;i++){
    const a=p(i,r),b=p(i+1,r),c=p(i+1,r-width),d=p(i,r-width)
    layer.tri(a,b,c,color)
    layer.tri(a,c,d,color)
  }
}

function jewel({shell,light},x,y,z,r,hot=pink){
  const p = (i,scale,d) => {
    const a=tau*i/10
    return [x+Math.cos(a)*r*scale,y+Math.sin(a)*r*scale,z+d*r]
  }
  plate(shell,Array.from({length:10},(_,i)=>p(i,1,0)),0,r*.16,ink,brass,.17)
  for(let i=0;i<10;i++){
    const a=p(i,.76,.18), b=p(i+1,.76,.18), c=p(i+.5,.44,.42), d=p(i+1.5,.44,.42)
    light.tri(a,b,c,hot,i%2 ? .65:1)
    light.tri(c,b,d,hot,1.6)
    light.tri(c,d,[x,y,z+.55*r],pearl,i%2?1:.84)
  }
}

function wings(part, lower) {
  const {shell,light}=part
  // Coordinates are in the queen's frame. Keep a clear socket at (6.7, ±3.6).
  const s=lower?-1:1
  const xy = points=>points.map(([x,y,z])=>[x,s*y,z])
  const panel=(points,z,rise,c,rim)=>plate(shell,xy(points),z,rise,c,rim)
  const line=(points,w,c,tip)=>stroke(light,xy(points),w,c,tip)
  if(!lower){
    panel([[1.15,.1],[2.3,2.6],[7.4,5.9],[13.4,6.9],[12.3,3.6],[9.1,1.15],[5.5,.4]],-1.2,1.2,plum,ink)
    panel([[1.3,1],[3.6,4.55],[8.6,6.4],[13.6,7.1],[10.6,5.3],[5.5,3.25]],-.43,.63,iris,brass)
    panel([[2.2,.7],[4.2,3.4],[8.6,5.45],[12.65,6.25],[10,3.4],[5.9,1.6]],-.38,.57,wine,ink)
    panel([[3.6,.55],[8.4,2.85],[12.7,5.5],[11.55,2.38],[9,.48],[6.4,.22]],-.41,.46,iris,ink)
    panel([[2.4,.8],[5.9,1.85],[10.5,.15],[7.6,-.18],[4.3,.04]],-.15,.48,plum,brass)
    panel([[1.5,1.1],[2.35,3.65],[5.2,5.8],[4.5,3.6],[3.15,2]],.04,.56,plum,periwinkle)
    line([[2.2,2.2,.76],[5.4,4.6,.56],[9.1,6.02,.43],[13.25,6.92,-.06]],.19,gold,.03)
    line([[2.3,.85,.65],[6.5,2.68,.47],[10.3,4.25,.3],[12.6,6.25,.08]],.2,pink,.04)
    line([[7.1,2.55,.43],[10.25,2,.32],[12.1,4.1,.1]],.14,orchid,.03)
    line([[4.3,.62,.46],[6.25,1.19,.52],[9.48,.42,.14]],.14,ember,.035)
    for (let i=0;i<4;i++){
      const x=8.35+i*.64,y=1.12+i*.23
      line([[x,y,.34],[x+.37,y+.42,.33]],.24,i===0?pearl:pink,.07)
    }
  } else {
    panel([[1.35,.1],[5.2,.35],[10.6,1.35],[9.7,4.4],[7.95,5.6],[4.6,5.15],[2.4,3.05]],-1.3,.96,iris,ink)
    panel([[1.6,.5],[5.15,.73],[10.75,1.32],[8.4,2.65],[5.3,3.45],[2.9,2.15]],-.62,.67,wine,brass)
    panel([[3.35,1.8],[6.68,2.6],[9,4.13],[8.2,5.4],[5.55,4.95]],-.58,.65,plum,ink)
    panel([[3.1,1.65],[5.53,3.9],[6,5.3],[4.7,7.24],[4.88,5.4],[3.1,3.6]],-.4,.43,iris,brass)
    panel([[7.5,4.25],[10.54,1.9],[9.8,4.7],[10.72,6.92],[8.19,5.21]],-.75,.4,plum,periwinkle)
    line([[2.6,1,.55],[6.75,1.35,.49],[10.26,1.51,.18]],.15,pink,.04)
    line([[2.75,1.45,.55],[5.3,4.48,.3],[5.43,5.56,.13],[4.77,7.1,-.18]],.19,gold,.03)
    line([[6.4,3.37,.32],[8.2,4.91,.19],[9.66,3.45,-.12]],.16,orchid,.05)
    line([[8.3,4.91,.18],[10.61,6.8,-.18]],.13,ember,.03)
  }
  arc(shell,6.7,s*3.6,.45,1.95,.44,ink)
  arc(light,6.7,s*3.6,.49,1.86,.085,pink)
  for(let i=0;i<8;i++){
    const a=tau*i/8
    arc(light,6.7,s*3.6,.51,2.07,.085,gold,3,a,a+.29)
  }
}

function queen(body, shutter, corona, fracture) {
  const {shell,light}=body
  plate(shell,[[0,5.55],[2.2,2.8],[2.62,.4],[2,-2.34],[0,-6.6],[-2,-2.34],[-2.62,.4],[-2.2,2.8]],-.74,1.3,plum,ink)
  // A segmented abdomen below a raised, horned breastplate.
  for(let i=0;i<4;i++){
    const y=-2.3-i*.87, w=1.8-i*.37
    plate(shell,[[-w,y],[0,y+.65],[w,y],[0,y-1.6]],.17-i*.11,.8,iris,brass)
    stroke(light,[[-w*.72,y,.97-i*.11],[0,y-.64,1.01-i*.11],[w*.72,y,.97-i*.11]],.15,pink)
  }
  for(const s of [-1,1]) {
    const relief=(points,z,r,c,rim)=>plate(shell,reflect(s,points),z,r,c,rim)
    relief([[.38,2.3],[.6,4.26],[1.85,5.68],[1.68,4.07],[2.75,2.04],[1.75,1.41]],.48,.78,iris,brass)
    relief([[1.8,1.6],[3.92,3.29],[3.48,1.32],[2.45,-.25]],.28,.94,wine,ink)
    relief([[1.8,-1.12],[3.55,-.31],[3.08,-2.51],[1.44,-4.68],[1.71,-2.23]],.45,.77,plum,brass)
    stroke(light,reflect(s,[[2.35,-1.64,1.37],[2.6,-2.4,1.4],[1.63,-4.31,.77]]),.14,orchid,.025)
    const feeler=reflect(s,[[.7,3.52,1.25],[2.47,5.98,.34],[4.62,6.99,-.48]])
    stroke(shell,feeler,.37,brass,.09)
    stroke(light,feeler.map(([x,y,z])=>[x,y,z+.045]),.102,gold,.035)
    for(let i=1;i<5;i++) {
      const x=2.38+i*.44, y=5.93+i*.21
      stroke(light,reflect(s,[[x,y,.5-i*.16],[x+.04,y+.62-i*.06,.33-i*.16]]),.09,orchid,.018)
    }
  }
  plate(shell,[[-1.24,3.55],[0,5.98],[1.24,3.55],[0,2.08]],1.16,.72,plum,gold)
  jewel(body,0,3.54,1.82,.52,ember)
  jewel(body,0,0,1.03,2.26,pink)
  arc(shell,0,0,1.5,2.51,.31,brass,36)
  arc(light,0,0,1.56,2.27,.105,gold,36)
  for(let i=0;i<12;i++){
    const a=i*tau/12
    arc(corona.light,0,0,1.61,2.61,.13,i%3?pink:pearl,5,a,a+.37)
    stroke(corona.light,[polar(2.62,a,1.64),polar(i%3?2.84:3.16,a,1.6)],.15,ember,.026)
    const reach = i%3 ? 3.72 : 4.57
    stroke(fracture.light,[polar(2.04,a,2.5),polar(2.84,a+.12,2.4),polar(reach,a-.02,2.29)],.125,i%2?pink:gold,.027)
    fracture.light.tri(polar(reach+.12,a,2.26),polar(reach+.7,a-.04,2.2),polar(reach+.17,a-.04,2.24),ember)
  }
  // Six interlocking iris vanes, opening away from the shootable core.
  plate(shutter.shell,[[.21,-.11],[1.79,-1.11],[2.13,-.63],[2.23,.34],[1.93,1.05],[1.49,1.05]],2.39,.58,plum,brass)
  stroke(shutter.light,[[.4,.014,2.69],[1.57,.55,3.04],[1.99,.18,2.77]],.066,ember,.14)
}

function small(kind,body,fin) {
  const {shell,light}=body
  if (kind==='pod') {
    jewel(body,0,0,.36,1.36,ember)
    arc(light,0,0,.61,1.22,.086,gold)
    for(let i=0;i<4;i++){
      const a=i*tau/4
      plate(fin.shell,[polar(1.12,a-.58,.13),polar(1.49,a-.31,.03),polar(1.72,a,.46),
        polar(1.38,a+.43,.14),polar(1.17,a+.47,.12)],0,.37,plum,brass)
      arc(fin.light,0,0,.82,1.47,.1,pearl,5,a-.36,a+.24)
    }
    return
  }
  if (kind==='sentry') {
    jewel(body,0,0,.48,1.04,ember)
    arc(shell,0,0,.22,1.18,.34,brass,16)
    for(let i=0;i<3;i++){
      const a=Math.PI/2+i*tau/3
      const p=(r,da,z)=>polar(r,a+da,z)
      plate(fin.shell,[p(.86,-.65,0),p(1.84,-.47,-.26),p(2.16,0,-.53),p(1.84,.47,-.26),p(.86,.65,0)],0,.67,iris,brass)
      const [x,y]=p(1.53,0,0)
      plate(fin.shell,Array.from({length:6},(_,j)=>p(.48,j*tau/6,.49).map((v,k)=>v+[x,y,0][k])),0,.28,ink,plum)
      arc(fin.light,x,y,.8,.33,.114,ember,8)
      stroke(fin.light,[p(.96,-.6,.65),p(1.05,0,.75),p(.96,.6,.65)],.103,gold)
    }
    return
  }
  const ace=kind==='ace'
  const wing = ace ? [[.37,.35],[1.21,.67],[2.01,1.25,-.65],[1.74,-.08],[.55,-.5]] :
    [[.17,.22],[.67,.7],[1.5,.68,-.3],[1.24,-.11],[.53,-.41]]
  plate(fin.shell,wing,-.15,.49,ace?wine:iris,brass)
  plate(fin.shell,ace?[[.39,-.18],[1.61,-.42],[1.16,-1.36],[.7,-.64]]:
    [[.31,-.23],[.95,-.41],[.74,-.96],[.45,-.63]],-.19,.28,plum,iris)
  stroke(fin.light,ace?[[.48,.14,.36],[1.46,.28,.29],[1.98,1.18,-.63]]:
    [[.28,.11,.46],[1,.28,.39],[1.44,.63,-.22]],.16,ace?gold:pink,.046)
  if(ace){
    stroke(fin.light,[[.66,-.36,.24],[1.16,-.7,.19],[1.16,-1.3,-.01]],.14,pink,.02)
    plate(shell,[[0,1.43],[.62,.04],[0,-1.64],[-.62,.04]],-.17,.71,iris,brass)
  } else {
    plate(shell,[[0,.81],[.63,.09],[0,-.93],[-.63,.09]],-.21,.62,plum,ink)
  }
  jewel(body,0,0,.38,ace ? .68:.54,ace?ember:pink)
}

// Additive soft falloff baked into a few concentric vertex rings, no texture asset.
function glow() {
  const g=batch()
  const k=(u,v)=>polar(v/4,u*tau/14,0)
  for(let i=0;i<14;i++){
    for(let j=0;j<4;j++){
      g.tri(k(i,j),k(i,j+1),k(i+1,j+1),0xffffff)
      if(j) g.tri(k(i,j),k(i+1,j+1),k(i+1,j),0xffffff)
    }
  }
  const geometry=g.bake()
  const {position,color}=geometry.attributes
  for(let i=0;i<position.count;i++){
    const weight=(1-Math.min(1,Math.hypot(position.getX(i),position.getY(i))))**3
    color.setXYZ(i,weight,weight,weight)
  }
  return geometry
}

function bake(kind) {
  const pieces={}
  function part(name) { return pieces[name]={shell:batch(), light:batch()} }
  if(kind==='queen') {
    queen(part('body'),part('shutter'),part('corona'),part('fracture'))
    wings(part('upper'),false)
    wings(part('lower'),true)
  } else small(kind,part('body'),part('fin'))
  for(const piece of Object.values(pieces)){
    piece.shell=piece.shell.bake()
    piece.light=piece.light.bake()
  }
  // Match the projected wing and turret tips to the gameplay radii.
  if (pieces.fin) {
    const scale = {drone:.849,ace:.829,sentry:.995,pod:.959}[kind]
    for (const g of Object.values(pieces.fin)) g.scale(scale,scale,scale)
  }
  pieces.glow={glow:glow()}
  return {pieces,users:0}
}

export function createCreature(kind, chapter, armored = false) {
  if (chapter === 0 || chapter === 1) {
    const animal = createMartian(kind, armored)
    if (animal) return animal
  }
  if(!['queen','sentry','drone','ace','pod'].includes(kind)) throw new RangeError('Unknown creature: '+kind)
  if(!pool.has(kind)) pool.set(kind,bake(kind))
  const shared=pool.get(kind)
  shared.users++
  const root = new T.Group()
  root.name=kind
  const materials={
    shell:new T.MeshStandardMaterial({vertexColors:true,metalness:.39,roughness:.42,flatShading:true,side:T.DoubleSide}),
    light:new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false}),
    glow:new T.MeshBasicMaterial({vertexColors:true,blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false})
  }
  function add(name,side=1) {
    const part = new T.Group()
    part.name=name
    part.scale.x=side
    for(const [type,geometry] of Object.entries(shared.pieces[name])){
      if(geometry) part.add(new T.Mesh(geometry,materials[type]))
    }
    root.add(part)
    return part
  }
  const boss=kind==='queen'
  add('body')
  const upper=[],lower=[],vanes=[]
  let spinner, fracture
  if(boss) {
    for(const s of [-1,1]){
      upper.push(add('upper',s))
      lower.push(add('lower',s))
    }
    for(let i=0;i<6;i++) vanes.push(add('shutter'))
    spinner=add('corona')
    fracture=add('fracture')
  } else if (kind==='drone' || kind==='ace') {
    for(const s of [-1,1]) upper.push(add('fin',s))
  } else spinner=add('fin')
  const bloom=add('glow')
  bloom.position.z=boss?3.22:1.23
  let disposed=false, opened, last
  function update(t,charge=0,phase=1,flash=0){
    const overload=boss && phase>=3
    const beat=.5+.5*Math.sin(t*(overload?18:5))
    const heat=charge*.72+beat*(overload ? .54:.16)
    materials.shell.emissive.setRGB(.037+flash*.93+heat*.13,.012+flash*.62,.058+flash*.72+heat*.068)
    materials.light.color.setRGB(1+heat+flash,.9+heat*1.7+flash,.94+flash)
    materials.glow.color.setHex(kind==='pod'||kind==='sentry'||overload ? ember : pink)
    materials.glow.opacity=.43+.44*heat+.25*flash
    const size=boss?(phase===1?1.6:4.1):kind==='drone'?1.26:2.01
    bloom.scale.setScalar(size*(1+heat*.49))
    const flutter = boss ? .17*Math.sin(3.1*t)+.08*Math.sin(6.2*t) :
      kind==='drone' ? .58*Math.sin(t*16) : .21*Math.sin(t*7)
    for(let i=0;i<upper.length;i++){
      const side=i===0?-1:1
      upper[i].rotation.y=side*(flutter+.095+charge*.12)
      upper[i].rotation.z=side*(boss ? .041*Math.cos(t*3.1):flutter*.24)
      if(boss){
        lower[i].rotation.y=side*(.18+.21*Math.sin(3.1*t-.8))
        lower[i].rotation.z=side*(-.04*Math.sin(t*3.1)+charge*.08)
      }
    }
    if(boss) {
      const goal=phase===1 ? 0 : 1
      if (last===undefined || last>t) opened=goal
      else opened+=(goal-opened)*(1-Math.exp(-6*(t-last)))
      last=t
      spinner.rotation.z=t*(overload?-2.4:.54)
      spinner.scale.setScalar(1+.026*beat+charge*.086)
      fracture.visible=overload
      if(overload) {
        const surge=.9+.11*beat+.085*charge
        fracture.rotation.z=.66*t
        fracture.scale.set(surge,surge,1)
      }
      for(let i=0;i<vanes.length;i++){
        const a=tau*i/6+opened*.55
        const reach=opened*(1.69+(overload ? .29*Math.sin(8*t+i):0))
        vanes[i].position.set(Math.cos(a)*reach,Math.sin(a)*reach,-opened*1.56)
        vanes[i].rotation.z=a+opened*.61
      }
    } else if(spinner) {
      spinner.rotation.z=t*(kind==='pod'?1.45:-.79)
      spinner.position.z=charge*.2
    }
  }
  function dispose(){
    if(disposed) return
    disposed=true
    root.removeFromParent()
    root.clear()
    for(const material of Object.values(materials)) material.dispose()
    if(--shared.users===0) {
      for(const part of Object.values(shared.pieces)){
        for(const geometry of Object.values(part)) geometry?.dispose()
      }
      pool.delete(kind)
    }
  }
  update(0)
  last=undefined
  return {root,update,dispose}
}
