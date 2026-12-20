import * as T from 'three'

const tau = Math.PI * 2
const ivory = 0xfff3d9, fire = 0xff5512, graphite = 0x202436, steel = 0x708392
const cyan = 0x82fff5, indigo = 0x143556

// Bake the paint and transforms into a single buffer for each rigid assembly.
function assembly(draw) {
  const positions = [], normals = [], colours = []
  const color = new T.Color()
  function add(geometry, tint, x, y, z, rx=0, ry=0, rz=0) {
    geometry.rotateZ(rz).rotateX(rx).rotateY(ry).translate(x,y,z)
    const {position,normal} = geometry.attributes, ix = geometry.index
    color.set(tint)
    for(let i=0, n=ix?.count ?? position.count; i<n; ++i) {
      const j = ix ? ix.getX(i) : i
      positions.push(position.getX(j),position.getY(j),position.getZ(j))
      normals.push(normal.getX(j),normal.getY(j),normal.getZ(j))
      colours.push(color.r,color.g,color.b)
    }
    geometry.dispose()
  }
  const box = (c,x,y,z,w,h,d,...r) => add(new T.BoxGeometry(w,h,d),c,x,y,z,...r)
  const disc = (c,x,y,z,top,bottom,h,n=12,...r) =>
    add(new T.CylinderGeometry(top,bottom,h,n),c,x,y,z,...r)
  const shard = (c,x,y,z,w,h,d,...r) =>
    add(new T.IcosahedronGeometry(1).scale(w,h,d),c,x,y,z,...r)
  draw({add,box,disc,shard})
  const g = new T.BufferGeometry()
  for(const [name,values] of [['position',positions],['normal',normals],['color',colours]])
    g.setAttribute(name,new T.Float32BufferAttribute(values,3))
  g.computeBoundingSphere()
  return g
}

function deposit(kind) {
  return assembly(({disc,shard,box})=>{
    if(kind==='scrap'){
      // Torn skin, three broken cooling fins, pressurised hose and hazard bars.
      box(graphite,-.07,.15,0,.91,.31,.73,-.36,.2)
      box(ivory,-.07,.29,.04,.96,.11,.74,-.36,.2)
      box(fire,-.28,.352,.09,.35,.025,.75,-.36,.2)
      for(let i=0;i<3;++i) {
        box(graphite,.06+.09*i,.377,.115-.018*i,.052,.035,.35,-.36,.2)
        box(steel,-.43+.14*i,.19,-.28,.07,.68-.09*i,.19,-.31,.2,.35)
      }
      box(fire,.34,.22,.23,.23,.53,.28,.24,-.62,-.4)
      for(const [x,r,c] of [[.16,.14,graphite],[.24,.146,steel],[.29,.11,fire]])
        disc(c,x,.13,-.33,r,r,.22,10,0,0,Math.PI/2)
      box(ivory,.45,.084,-.19,.29,.11,.41,.03,.47,-.21)
      box(steel,-.38,.06,.34,.38,.09,.23,0,-.27)
      return
    }
    const palette = {
      dust:[0x81252a,0xc03520,0xeb6133,0xffaf54],
      iron:[0x363246,0x594354,0xac6847,0xfca451],
      quartz:[0x422762,0x8151c6,0xce97ff,0xffdbff],
      ice:[0x175278,0x258bb6,0x61e6fb,0xd2fff9]
    }[kind]
    shard(palette[0],0,.08,0,.64,.24,.53)
    for(let i=0;i<8;i++) {
      const a=i*tau/8, x=Math.cos(a), z=Math.sin(a)
      const s=1+.27*Math.sin(i*97.1)
      shard(palette[i%3],x*.45,.12,z*.45,.18*s,.17*s,.17*s,.3,a,.1)
      if(kind==='dust') {
        shard(palette[1+i%3],x*.31,.2,z*.25,.24*s,.21*s,.25*s,0,a,.2)
      } else if(kind==='iron') {
        shard(palette[1+i%2],x*.24,.26,z*.24,.23,.34*s,.26,.4,a,-.3)
        shard(palette[3],x*.32,.4,z*.32,.19,.035,.115,.21,a,-.5)
      }
    }
    if(kind==='dust') {
      for(let i=0;i<4;i++)
        disc(palette[1+i%3],0,.24+i*.082,0,.36-i*.058,.42-i*.063,.11,7,-.12,.1,.18)
    } else if (kind==='iron') {
      shard(palette[0],0,.4,0,.38,.36,.36,.8,0,.4)
      shard(palette[3],0,.59,.12,.33,.038,.2,.8,0,.34)
    } else {
      for(let i=0;i<6;i++) {
        const a=i*2.4, h=i===0?.82:.36+.18*(1+Math.sin(a))
        const spread=i===0?0:.27, tilt=i===0?-.05:.36
        const r=i===0?.16:.112, n=kind==='ice'?4:6
        // Flat-sided crystal with a brighter conical termination.
        for(const [offset,top,base,height,colour] of [
          [h*.5,r,r*1.12,h,palette[1+i%2]],
          [h+.091,.008,r,.19,palette[2+i%2]]]){
          const dx=spread+Math.sin(tilt)*offset
          disc(colour,dx*Math.cos(a),.06+Math.cos(tilt)*offset,-dx*Math.sin(a),
            top,base,height,n,0,a,-tilt)
        }
      }
    }
  })
}

function plant(shard,x,y,z,scale,flower) {
  for(let j=0;j<5;j++) {
    const a=2.4*j, s=scale*(1+.28*Math.sin(a))
    shard([0x20905d,0x92d744,0x43b85b][j%3],
      x+s*.08*Math.cos(a),y+s*.11,z-s*.08*Math.sin(a),s*.04,s*.18,s*.065,0,a,-.63)
  }
  if(flower){
    shard(0xff5681,x,y+.315*scale,z,.089*scale,.072*scale,.089*scale)
    shard(0xffdc47,x,y+.37*scale,z,.05*scale,.04*scale,.05*scale)
  }
}

function structure(kind) {
  return assembly(({box,disc,shard,add})=>{
    const foundation=kind==='solar'?.55:1.28
    disc(graphite,0,-.05,0,foundation,foundation+.06,.54)
    disc(steel,0,.23,0,foundation,foundation,.13)
    disc(fire,0,.32,0,foundation+.025,foundation,.074)
    if(kind==='solar') {
      disc(ivory,0,.61,0,.26,.42,.54,8)
      disc(graphite,0,1.13,0,.151,.21,.93)
      disc(fire,0,.94,0,.215,.215,.12)
      disc(steel,0,1.55,0,.27,.27,.2,8)
      for(const x of [-.35,.35]) box(graphite,x,.52,.29,.085,.41,.14)
    } else if(kind==='hab') {
      disc(ivory,0,.65,0,1.21,1.29,.61)
      disc(indigo,0,1.28,0,1.2,1.2,.72)
      disc(ivory,0,1.75,0,1.29,1.21,.31)
      disc(fire,0,1.92,0,1.31,1.31,.085)
      disc(ivory,0,2.08,0,.86,1.37,.27)
      disc(graphite,0,2.26,0,.63,.63,.12)
      disc(steel,0,2.33,0,.59,.62,.04)
      for(let i=0;i<12;i++) {
        const a=i*tau/12+tau/24
        const x=Math.sin(a),z=Math.cos(a)
        box(ivory,x*1.19,1.02,z*1.19,.135,1.45,.19,0,a)
        box(graphite,x*1.29,.63,z*1.29,.123,.35,.054,0,a)
        box(cyan,x*1.29,1.55,z*1.29,.066,.06,.04,0,a)
      }
      box(graphite,0,.99,1.15,.99,1.62,.37)
      box(fire,0,1.01,1.35,.85,1.53,.092)
      box(ivory,0,.97,1.411,.66,1.34,.07)
      disc(indigo,0,1.27,1.46,.197,.197,.056,8,Math.PI/2)
      box(cyan,0,1.86,1.41,.62,.07,.05)
      box(steel,0,.14,1.4,1,.19,.47)
      disc(graphite,.61,2.72,-.47,.028,.05,1.16,6)
      disc(fire,.61,3.33,-.47,.065,.065,.12,6)
    } else {
      disc(ivory,0,.51,0,1.32,1.27,.34,20)
      disc(0x2a583c,0,.705,0,1.25,1.26,.075,20)
      for(let i=0;i<25;i++) {
        const a=2.4*i,r=Math.sqrt(i/25)*.95
        plant(shard,Math.cos(a)*r,.72,Math.sin(a)*r,2.7-r*1.1,i%3===0)
      }
      for(let i=0;i<5;i++)
        add(new T.TorusGeometry(1.28,.024,5,18,Math.PI),ivory,0,.7,0,0,i*Math.PI/5)
      for(const y of [.02,.65,1.08])
        add(new T.TorusGeometry(Math.sqrt(1.28**2-y*y),.031,5,20),steel,0,.7+y,0,Math.PI/2)
      disc(ivory,0,1.98,0,.18,.24,.09)
      disc(cyan,0,2.04,0,.13,.17,.046)
    }
  })
}

function tracker() {
  return assembly(({box})=>{
    box(graphite,0,0,0,3,.12,1.62)
    for(const sign of [-1,1]) {
      box(ivory,sign*.765,.066,0,1.46,.055,1.61)
      box(0x4980ae,sign*.765,.095,0,1.39,.02,1.53)
      for(let x=0;x<5;x++)for(let z=0;z<4;z++) {
        box([0x0d356e,0x12559e,0x145490,0x173d87][(x+z)%4],
          sign*(.218+x*.274),.111,(z-1.5)*.376,.263,.017,.361)
      }
      box(fire,sign*1.495,0,.43,.045,.15,.63)
      box(steel,sign*.76,-.079,0,1.35,.045,.095)
    }
  })
}

export function createOutpost(scene,ground,resources) {
  const root = new T.Group()
  root.name='Outpost'
  scene.add(root)
  const cache = new Map()
  const use=(key,build)=>{
    if(!cache.has(key)) cache.set(key,build())
    return cache.get(key)
  }
  const metal = use('metal',()=>new T.MeshStandardMaterial({vertexColors:true,roughness:.53,metalness:.19}))
  const stone = use('stone',()=>new T.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.78}))
  const glass = use('glass',()=>new T.MeshStandardMaterial({color:0x85feff,transparent:true,opacity:.29,depthWrite:false,roughness:.14}))
  function attach(parent,geo,mat=metal,count=0){
    const mesh=count?new T.InstancedMesh(geo,mat,count):new T.Mesh(geo,mat)
    mesh.castShadow=mesh.receiveShadow=mat!==glass
    parent.add(mesh)
    return mesh
  }
  const deposits=new Map()
  const byId=new Map()
  const transform=new T.Object3D()
  for(const r of resources){
    if(!['scrap','dust','iron','quartz','ice'].includes(r.kind)) continue
    const {x,z}=r
    const normal=new T.Vector3(ground.height(x-.5,z)-ground.height(x+.5,z),
      1,ground.height(x,z-.5)-ground.height(x,z+.5)).normalize()
    const item={...r,y:ground.height(x,z),
      alignment:new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),normal)}
    byId.set(r.id,item)
    if(!deposits.has(r.kind))deposits.set(r.kind,[])
    deposits.get(r.kind).push(item)
  }
  const piles = [...deposits].map(([kind,items])=>{
    const mesh=attach(root,use(kind,()=>deposit(kind)),kind==='scrap'?metal:stone,items.length)
    mesh.name=kind
    for(const p of items) {
      transform.position.set(p.x,p.y,p.z)
      transform.rotation.y=(p.x*3.75+p.z*1.31)%tau
      transform.updateMatrix()
      p.matrix=transform.matrix.clone()
    }
    return {items,mesh}
  })
  const marker = attach(root,use('ring',()=>new T.TorusGeometry(.765,.013,5,48,tau*.89)),
    use('light',()=>new T.MeshBasicMaterial({color:0x9cfff3})))
  marker.visible=marker.castShadow=marker.receiveShadow=false
  let active=new Set(), depleted=null
  const sites=[]
  const kinds=new Set(['solar','hab','greenhouse'])
  function build({x,z,kind}){
    const base=new T.Group()
    base.name=kind
    base.position.set(x,ground.height(x,z),z)
    root.add(base)
    attach(base,use(kind,()=>structure(kind)))
    if(kind==='solar') {
      const board=attach(base,use('tracker',tracker))
      board.position.y=1.69
      board.rotation.order='YXZ'
      return {base,board}
    }
    if(kind!=='greenhouse')return {base}
    attach(base,use('dome',()=>new T.SphereGeometry(1.266,20,12,0,tau,0,Math.PI/2)),glass).position.y=.7
    const garden=attach(base,use('blossom',()=>assembly(({shard})=>{
      plant(shard,0,0,0,.94,true)
      plant(shard,-.2,0,.1,.58,false)
      plant(shard,.2,0,-.08,.88,false)
    })),stone,65)
    for(let i=0;i<garden.count;i++){
      const angle=i*2.4, r=1.52+(i/garden.count)**.72*(1.51+.38*Math.sin(angle*3))
      const dx=Math.sin(angle)*r,dz=Math.cos(angle)*r
      transform.position.set(dx,ground.height(x+dx,z+dz)-base.position.y,dz)
      transform.scale.setScalar(.6+.39*(1+Math.sin(i*613)))
      transform.rotation.y=angle
      transform.updateMatrix()
      garden.setMatrixAt(i,transform.matrix)
    }
    garden.computeBoundingSphere()
    // A shallow reflecting pool with a raised ceramic edge.
    const pool=attach(base,use('pool',()=>assembly(({disc,box})=>{
      disc(0x317778,0,-.07,0,.63,.73,.26,20)
      disc(0x4cd8ca,0,.072,0,.55,.55,.04,20)
      disc(0x38bccc,0,.099,0,.46,.46,.02,20)
      for(let i=-1;i<=1;i++) box(0x91fae9,.09*i,.113,.19*i,.36-.135*Math.abs(i),.004,.034)
      for(let i=0;i<10;i++){
        const a=i*tau/10
        box(steel,.615*Math.sin(a),.072,.615*Math.cos(a),.35,.065,.1,0,a)
      }
    })))
    pool.position.set(1.95,ground.height(x+1.95,z)-base.position.y,0)
    return {base,garden,pool}
  }
  function trimSites(keep){
    while(sites.length>keep){
      const {base,garden}=sites.pop()
      root.remove(base)
      garden?.dispose()
    }
  }
  function update(state,time,focusId){
    // Keep snapshots of the actual values. A restore may replace the save with one
    // containing the same number of buildings and completely different positions.
    if(!depleted || depleted.length!==state.depleted.length || depleted.some((id,i)=>id!==state.depleted[i])){
      depleted=state.depleted.slice()
      active=new Set(depleted)
      for(const {items,mesh} of piles){
        let count=0
        for(const p of items)if(!active.has(p.id))mesh.setMatrixAt(count++,p.matrix)
        mesh.count=count
        mesh.visible=count>0
        mesh.instanceMatrix.needsUpdate=true
        mesh.computeBoundingSphere()
      }
    }
    const p=byId.get(focusId)
    marker.visible=!!p&&!active.has(p.id)
    if(marker.visible){
      marker.position.set(p.x,p.y+.18+.035*Math.sin(time*3),p.z)
      marker.quaternion.copy(p.alignment)
      marker.rotateZ(time*1.3)
    }
    let keep=0
    for(const b of state.buildings){
      if(!kinds.has(b.kind)) continue
      const base=sites[keep]?.base
      if(!base || base.name!==b.kind || base.position.x!==b.x || base.position.z!==b.z){
        trimSites(keep)
        sites.push(build(b))
      }
      keep++
    }
    trimSites(keep)
    if(!sites.length) return
    const sun=scene.children.find(o=>o.isDirectionalLight)
    for(const {board,garden,pool} of sites) {
      if(board){
        if(sun){
          const d=transform.position.subVectors(sun.position,sun.target.position)
          board.rotation.y=Math.atan2(d.x,d.z)
          board.rotation.x=sun.intensity>0?Math.min(1.06,Math.atan2(Math.hypot(d.x,d.z),d.y)):.08
        } else board.rotation.x=.67+.17*Math.sin(time*.1)
      }
      if(garden){
        const amount=T.MathUtils.clamp(state.green||0,0,1)
        garden.count=Math.round(garden.instanceMatrix.count*amount)
        garden.visible=garden.count>0
        const water=Math.sqrt(T.MathUtils.clamp(state.water ?? amount,0,1))
        pool.visible=water>.06
        pool.scale.set(water,1,water*.76)
      }
    }
  }
  function dispose(){
    scene.remove(root)
    trimSites(0)
    for(const {mesh} of piles) mesh.dispose()
    for(const value of cache.values())value.dispose()
    cache.clear()
  }
  update({depleted:[],buildings:[],green:0},0,null)
  return {update,dispose}
}
