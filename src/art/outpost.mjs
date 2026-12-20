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
    const {position,normal,color:paint} = geometry.attributes, ix = geometry.index
    color.set(tint)
    for(let i=0, n=ix?.count ?? position.count; i<n; ++i) {
      const j = ix ? ix.getX(i) : i
      positions.push(position.getX(j),position.getY(j),position.getZ(j))
      normals.push(normal.getX(j),normal.getY(j),normal.getZ(j))
      if(paint) colours.push(paint.getX(j)*color.r,paint.getY(j)*color.g,paint.getZ(j)*color.b)
      else colours.push(color.r,color.g,color.b)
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

// A seam shares its outline with both neighbouring layers. The colour pair
// on each ring grades the band leading up to it, leaving crisp fracture lines.
function strata(sides,profile,wear,fold,phase) {
  const points=[], colours=[]
  const outline=Array.from({length:sides},(_,i)=>{
    const a=(i+.5)*tau/sides
    const r=1+wear*(.67*Math.sin(i*13.7+phase)+.33*Math.cos(i*5.4-phase))
    const slip=fold*(.64*Math.cos(a+phase)+.36*Math.sin(3*a-phase))
    return [r*Math.sin(a),slip,r*Math.cos(a)]
  })
  function vertex(p,c,light=1){
    points.push(...p)
    colours.push(c.r*light,c.g*light,c.b*light)
  }
  let prev
  for(const [y,r,low,high=low] of profile){
    const ring=outline.map(([x,slip,z])=>[x*r,y+slip*Math.sin(Math.PI*y),z*r])
    const base=new T.Color(low), top=new T.Color(high)
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides
      if(prev){
        const light=.93+.15*Math.sin(2.4*i+phase)
        vertex(prev[i],base,light); vertex(prev[j],base,light); vertex(ring[j],top,light)
        vertex(prev[i],base,light); vertex(ring[j],top,light); vertex(ring[i],top,light)
      }
      if(!prev || y===1){
        vertex([0,y,0],top)
        vertex(ring[prev?i:j],top)
        vertex(ring[prev?j:i],top)
      }
    }
    prev=ring
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colours,3))
  g.computeVertexNormals()
  return g
}

// One repeating, mipmapped grain tile for the whole field. Its shallow pits
// also break up the specular reflection without any per-frame work.
function mineralGrain(){
  const size=128, pixels=new Uint8Array(size*size*4)
  let seed=73
  for(let i=0;i<size*size;i++){
    const x=tau*(i%size)/size, y=tau*Math.floor(i/size)/size
    const bed=6*y+.94*Math.sin(2*x)+.43*Math.sin(5*x+y)
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const grit=seed/4294967296
    const tone=222+14*Math.cos(bed)+8*Math.sin(3*bed+x)+32*(grit-.5)
      -(Math.cos(bed) < -.973 ? 43 : 0)-(grit<.04 ? 74 : 0)
    pixels[4*i]=pixels[4*i+1]=pixels[4*i+2]=Math.min(255,tone)
    pixels[4*i+3]=255
  }
  const tile=new T.DataTexture(pixels,size,size)
  tile.wrapS=tile.wrapT=T.RepeatWrapping
  tile.generateMipmaps=true
  tile.magFilter=T.LinearFilter
  tile.minFilter=T.LinearMipmapLinearFilter
  tile.needsUpdate=true
  return tile
}

function salvage({add,box,disc}){
  // A single tilted housing keeps the vent recesses, paint scars and
  // fasteners on the same plane. The exposed coil bridges both sockets.
  const lid=assembly(({box,disc})=>{
    box(graphite,0,0,0,.89,.19,.63)
    box(steel,0,.1,0,.92,.036,.66)
    box(ivory,0,.134,0,.9,.045,.64)
    box(fire,-.214,.16,0,.25,.012,.64)
    box(graphite,.124,.162,0,.294,.024,.398)
    for(let i=0;i<5;i++) box(steel,.124,.18,.145-i*.073,.264,.027,.032,-.32)
    for(const x of [-.39,.39])for(const z of [-.26,.26]){
      disc(graphite,x,.161,z,.034,.04,.018,6)
      disc(steel,x,.174,z,.019,.022,.012,6)
    }
    for(let i=0;i<3;i++){
      box(0x432934,-.215,.17,.111*i-.155,.25,.011,.044,0,-.35)
      box(steel,.33-.021*i,.16,.06*i,.12-.023*i,.011,.017,0,.55)
    }
    box(steel,-.28,.16,.27,.146,.018,.024,0,-.31)
  })
  add(lid,0xffffff,-.031,.237,0,-.32,.13,-.12)
  for(let i=0;i<3;i++){
    box(steel,-.32+.125*i,.281,-.23,.055,.69-i*.118,.182,-.37,.12,.28)
    box(0xffb750,-.404+.14*i,.579-.056*i,-.345+.019*i,.058,.036,.186,-.37,.12,.28)
  }
  box(fire,.39,.19,-.163,.195,.513,.25,.24,-.54,-.37)
  box(ivory,.37,.071,.312,.343,.143,.25,.1,.43,-.19)
  const cable=[[-.37,.09,.32],[-.29,.265,.426],[-.06,.22,.47],[.14,.093,.371]]
  const path=new T.CatmullRomCurve3(cable.map(p=>new T.Vector3(...p)))
  add(new T.TubeGeometry(path,12,.036,6,false),0xd67537,0,0,0)
  for(const [x,y,z] of [cable[0],cable[3]]) disc(graphite,x,y,z,.062,.079,.112,8)
}

function regolith({cut}){
  // Undercut sandstone shelves with pale, fine-grained bedding planes.
  const beds=[
    [0,1,0x692536],[.25,.91,0x962e24,0xcb4121],[.31,.82,0x812027],
    [.38,.95,0xe95629],[.49,.89,0xcb3824,0xf07030],[.54,.9,0xffbc69],
    [.61,.76,0xb5361e],[.73,.8,0x85232a,0xec5726],[.86,.74,0xf97132],
    [.91,.78,0xffb658],[1,.63,0xe64920,0xff8341]
  ]
  cut(9,beds,.16,.106,-.078,.026,-.058,.469,.49,.4,-.04,.29,.15,({shard})=>{
    for(let i=0;i<12;i++){
      const a=i*2.4,r=.048+.024*Math.cos(7*i)
      shard(i%3?0xe24921:0xffb35a,.185*Math.sin(a),.006,.137*Math.cos(a),r,r*.68,r*.85,0,a)
    }
  })
  cut(7,beds,.18,.14,.287,.014,.113,.273,.333,.244,.07,1.1,-.16)
  cut(6,beds,.22,.16,-.204,.012,.327,.237,.204,.19,.03,2.6,.1)
}

function hematite({cut}){
  const lens=[
    [0,.83,0x302739],[.32,1,0x403447,0x724150],[.54,.94,0x682f2b,0xc45a32],
    [.575,.965,0xffcc82],[.63,.949,0xd67945],[.7,.89,0x582d37],
    [.895,.73,0x38374a,0x8e5c57],[.93,.72,0xef8a48],[1,.48,0xae5433,0x484351]
  ]
  cut(6,lens,.25,.257,-.06,.044,-.015,.383,.662,.329,-.24,.14,.235,({shard})=>{
    shard(0xb95e3d,.014,0,0,.139,.036,.062,0,-.58)
    shard(0xffbd78,.048,.015,.025,.082,.023,.022,0,-.68)
    shard(0xcb7148,.067,0,-.047,.041,.035,.045)
  })
  for(let i=0;i<6;i++){
    const a=i*2.4, s=.88+.21*Math.sin(3.37*i+.2)
    cut(5,lens,.26,.245,.304*Math.cos(a),.018,-.304*Math.sin(a),
      .234*s,(.45+.12*Math.sin(a))*s,.218,.26*Math.sin(a),a,-.29)
  }
}

function quartz({cut}){
  const growth=[
    [0,1.08,0x331e60],[.34,1,0x56258c,0x8f53ee],[.37,1.01,0xddaeff],
    [.54,.98,0x6936ad,0xad68ff],[.555,.993,0xf1c6ff],[.775,.96,0x8a53df,0xe4aaff],
    [.8,.935,0xffdaff],[.971,.175,0xbc85ff,0xffe5ff],[1,.062,0xfff5ff]
  ]
  cut(6,growth,.045,.095,0,.038,0,.184,1.02,.168,-.08,.4,.068)
  for(let i=0;i<7;i++){
    const a=i*2.4,h=.597+.19*Math.cos(i*4.09),r=.105+.024*Math.sin(4.8*i)
    cut(6,growth,.072,.14,.227*Math.cos(a),.036,-.227*Math.sin(a),r,h,r,0,a,-.39-.12*Math.sin(a))
  }
}

function glacier({cut}){
  // Blue crevasses and chipped, obliquely sheared white caps.
  const floe=[
    [0,.88,0x104774],[.34,1,0x146394,0x31bcd7],[.39,.985,0x9cfaff],
    [.52,.96,0x167db3,0x5fe2fc],[.535,.97,0xe3ffff],[.8,.9,0x35bded,0x91ffff],
    [.91,.82,0x75e4f9,0xd1ffff],[1,.69,0xf4ffff]
  ]
  for(const [x,z,w,h,d,a,lean] of [
    [-.135,-.05,.146,.884,.326,.26,.32],[.094,-.087,.156,.719,.346,-.19,-.43],
    [0,-.06,.167,.564,.192,.41,-.04],
    [.26,.044,.116,.498,.289,.33,-.68],[-.226,.169,.116,.413,.215,-.53,.74],
    [-.036,.22,.234,.502,.125,-.34,.16],[.202,.245,.188,.281,.119,.4,-.29],
    [.013,-.32,.234,.369,.16,.32,.31]
  ]) cut(4,floe,.133,.188,x,.019,z,w,h,d,.17,a,lean)
}

function titanium({cut}){
  // Broad plates split along one dipping plane. The exposed lips are
  // silver, with a much darker blue oxide film between successive sheets.
  const leaf=[
    [0,.78,0x1f3454],[.19,.97,0x365075],[.44,.999,0xa3c7f4],
    [.59,.958,0x405c87],[.77,1,0x82a8db],[.924,.99,0xf6ffff],[1,.87,0xc1dcf7,0xa8c7e9]
  ]
  function cleaves({shard}){
    shard(0x5a759b,-.048,0,.077,.29,.012,.027,0,.21)
    shard(0xe1f6ff,-.065,.004,.092,.252,.013,.018,0,.21)
    shard(0xe0f4ff,.051,0,-.038,.21,.013,.017,0,.21)
    shard(0x7898bd,.103,0,-.093,.131,.009,.012,0,.21)
    shard(0xd2eaff,-.156,0,-.096,.087,.026,.055,0,-.17)
  }
  for(let i=0;i<6;i++){
    const s=1-i*.044+.038*Math.sin(i*4.2)
    cut(7,leaf,.132,.104,.047-i*.026,.065+i*.097,-.024-i*.019,
      .558*s,.135,.39*s,-.11,.17*Math.sin(i*2),.29+i*.046,i===5?cleaves:null)
  }
  for(let i=0;i<3;i++)cut(6,leaf,.154,.11,
    .07-.026*i,.037+i*.081,.282,.397-i*.039,.122,.21,.32,.24,.2+i*.105)
  cut(5,leaf,.22,.124,-.384,.067,-.164,.235,.126,.26,-.28,.33,-.42)
}

function aurorite({add}){
  // Botryoidal growth. Follow each curved face with a continuous, rippling
  // ribbon of colour, so even the unlit side reads as violet / turquoise.
  const violet=new T.Color(0x6412de), teal=new T.Color(0x00f5c5)
  const mint=new T.Color(0xa8fff0), lilac=new T.Color(0xe37bff), indigo=new T.Color(0x172497)
  const c=new T.Color()
  function pearl(x,y,z,r,n,phase){
    const g=new T.SphereGeometry(r,n,n*.75)
    const pos=g.attributes.position, colour=new T.BufferAttribute(new Float32Array(pos.count*3),3)
    for(let i=0;i<pos.count;i++){
      const u=pos.getX(i)/r,v=pos.getY(i)/r,w=pos.getZ(i)/r
      const wave=5.2*v+1.25*Math.sin(2.8*u+phase)+1.2*w
      const t=.5+.5*Math.sin(wave)
      c.copy(violet).lerp(teal,t).lerp(indigo,.65*(1-Math.abs(2*t-1)))
      c.lerp(mint,t**8*.82).lerp(lilac,(1-t)**10*.61).multiplyScalar(.85+.33*v)
      colour.setXYZ(i,c.r,c.g,c.b)
    }
    g.setAttribute('color',colour)
    add(g,0xffffff,x,y,z)
  }
  pearl(-.056,.506,-.075,.398,28,0)
  pearl(.257,.311,.144,.264,16,1.75)
  pearl(-.278,.237,.239,.213,16,3.3)
  pearl(-.38,.206,-.16,.186,12,1.25)
  pearl(.304,.184,-.253,.163,12,2.3)
  pearl(.019,.189,.381,.143,12,.53)
}

function iridium({cut}){
  const crystal=[
    [0,.735,0x191529],[.18,1,0x514957],[.47,.98,0x151723,0x383542],
    [.514,1,0x9b5a19,0xffd455],[.569,1,0xffe588],[.61,.967,0xc28121],
    [.83,.967,0x13131d,0x302d38],[.875,.927,0xffcf54],[.965,.752,0x493443,0x706676],
    [1,.676,0x191928,0x383647]
  ]
  function gold({shard}){
    shard(0xfaaa18,-.069,0,.046,.123,.024,.024,0,.53)
    shard(0xffdc66,.067,0,-.02,.107,.027,.035,0,.32)
    shard(0xffc443,.005,0,-.06,.063,.014,.017,0,1.17)
    shard(0xfff0a1,.069,.006,-.017,.031,.022,.019)
  }
  cut(4,crystal,.07,.245,-.05,.028,-.052,.395,.84,.343,-.16,.56,.234,gold)
  cut(4,crystal,.06,.16,.196,.063,-.058,.26,.588,.277,.24,-.11,-.44)
  cut(4,crystal,.066,.24,-.163,.025,.188,.289,.455,.243,.59,-.68,.13)
  for(let i=0;i<6;i++){
    const a=i*tau/6
    cut(4,crystal,.085,.174,.392*Math.cos(a),.01,-.392*Math.sin(a),
      .154,.256+.097*Math.sin(a*2+.4),.165,.14,a,-.38)
  }
}

const minerals={
  scrap:    {draw:salvage,  rock:[0x352836,0x725042,steel],    roughness:.48,metalness:.34},
  dust:     {draw:regolith, rock:[0x702126,0xc73923,0xff9541],roughness:.93,metalness:.02},
  iron:     {draw:hematite, rock:[0x302739,0x833b34,0xea864e],roughness:.49,metalness:.38},
  quartz:   {draw:quartz,   rock:[0x3a2053,0x7548a3,0xe6abff],roughness:.23,metalness:.09,emissive:0x190a33},
  ice:      {draw:glacier,  rock:[0x163d69,0x2188ac,0xb8ffff],roughness:.19,metalness:.08,emissive:0x042533},
  titanium: {draw:titanium, rock:[0x25354e,0x587697,0xd2eaff],roughness:.29,metalness:.4},
  aurorite: {draw:aurorite, rock:[0x221740,0x472894,0x3cfbdf],roughness:.2, metalness:.13,emissive:0x082947},
  iridium:  {draw:iridium,  rock:[0x1c1426,0x39303c,0xffcd48],roughness:.32,metalness:.41}
}

function deposit(kind) {
  const {rock:[shadow,stone,glint],draw,roughness}=minerals[kind]
  const g=assembly(tools=>{
    function cut(n,profile,wear,fold,x,y,z,w,h,d,rx=0,ry=0,rz=0,cap){
      const block=strata(n,profile,wear,fold,ry+3*x).scale(w,h,d)
      tools.add(block,0xffffff,x,y,z,rx,ry,rz)
      if(cap) tools.add(assembly(cap).translate(0,h,0),0xffffff,x,y,z,rx,ry,rz)
    }
    // Keep the broad root below local Y=0 and sink the toe of every
    // outlying chip through the contact plane, even on broken ground.
    cut(11,[[0,.83,shadow],[.51,1,shadow],[.79,.86,shadow,stone],[1,.52,stone]],
      .123,.076,0,-.158,0,.575,.318,.515)
    for(let i=0;i<11;i++){
      const a=i*2.4+roughness*9, x=Math.cos(a), z=-Math.sin(a)
      const s=.88+.245*Math.sin(i*5.1), r=.439+.054*Math.sin(i*3.7)
      tools.shard(i%3?stone:shadow,x*r,.04,z*r,.143*s,.176*s,.177*s,.42,a,-.34)
      tools.shard(i%4?stone:glint,x*(r+.118),.017,z*(r+.118),.094*s,.097,.066*s,.18,a,.35)
      const chip=new T.OctahedronGeometry(1).scale(.051*s,.072,.036)
      tools.add(chip,i%2?glint:shadow,x*.59-.07*z,.009,z*.59+.07*x,.28,a,-.57)
    }
    draw({...tools,cut})
  })
  const pos=g.attributes.position
  const uv=new T.BufferAttribute(new Float32Array(pos.count*2),2)
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
    uv.setXY(i,x*1.22-z*.86,y*1.68+x*.24+z*.41)
  }
  g.setAttribute('uv',uv)
  return g
}

function mineralMaterial(kind,grain){
  const {roughness,metalness,emissive=0}=minerals[kind]
  const options={vertexColors:true,roughness,metalness,emissive}
  if(kind==='aurorite') return new T.MeshPhysicalMaterial({...options,
    iridescence:.72,iridescenceIOR:1.36,clearcoat:.55,clearcoatRoughness:.14})
  return new T.MeshStandardMaterial({...options,map:grain,bumpMap:grain,bumpScale:roughness*.52})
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
  const up=new T.Vector3(0,1,0), forward=new T.Vector3(0,0,1)
  const tilt=new T.Quaternion(), yaw=new T.Quaternion()
  // Unlocks affect extraction only. Every supplied vein gets a visible slot.
  for(const r of resources){
    if(!Object.hasOwn(minerals,r.kind)) continue
    const {x,z}=r
    const normal=new T.Vector3(ground.height(x-.5,z)-ground.height(x+.5,z),
      1,ground.height(x,z-.5)-ground.height(x,z+.5)).normalize()
    const y=ground.height(x,z)
    // Rotate about local up before tipping the contact plane onto the slope.
    yaw.setFromAxisAngle(up,(x*3.75+z*1.31)%tau)
    tilt.setFromUnitVectors(up,normal).multiply(yaw)
    const item={id:r.id,x,y,z,
      matrix:new T.Matrix4().makeRotationFromQuaternion(tilt).setPosition(x,y,z),
      alignment:new T.Quaternion().setFromUnitVectors(forward,normal)}
    byId.set(r.id,item)
    if(!deposits.has(r.kind))deposits.set(r.kind,[])
    deposits.get(r.kind).push(item)
  }
  const piles = [...deposits].map(([kind,items])=>{
    const material=use(kind+'-surface',()=>mineralMaterial(kind,use('grain',mineralGrain)))
    const mesh=attach(root,use(kind,()=>deposit(kind)),material,items.length)
    mesh.name=kind
    return {items,mesh}
  })
  const marker = attach(root,use('ring',()=>new T.TorusGeometry(.765,.013,5,48,tau*.89)),
    use('light',()=>new T.MeshBasicMaterial({color:0x9cfff3})))
  marker.visible=marker.castShadow=marker.receiveShadow=false
  let spent=null, depleted=null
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
    // A restore can exchange IDs without changing the length. Repack only
    // the affected kinds, always from the original ground-aligned matrices.
    if(!depleted || depleted.length!==state.depleted.length || depleted.some((id,i)=>id!==state.depleted[i])){
      depleted=state.depleted.slice()
      const previous=spent
      spent=new Set(depleted)
      for(const {items,mesh} of piles){
        if(previous && items.every(p=>previous.has(p.id)===spent.has(p.id))) continue
        let count=0
        for(const p of items)if(!spent.has(p.id))mesh.setMatrixAt(count++,p.matrix)
        mesh.count=count
        mesh.visible=count>0
        mesh.instanceMatrix.needsUpdate=true
        mesh.computeBoundingSphere()
        if(mesh.boundingBox) mesh.computeBoundingBox()
      }
    }
    const p=byId.get(focusId)
    marker.visible=!!p&&!spent.has(p.id)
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
