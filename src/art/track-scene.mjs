import * as T from 'three'

// Keep the scenery independent of course generation and collision geometry.
const ids=['base','rift','twin','rim','chute','needles','terrace','saddle','riftline','switchback']
const tau=Math.PI*2
const fogColors=[0x161a32,0x14131e,0xffc78d,0x4d1309,0x284b88,0x9de8ff,0x251725,0xc34018,0xdfad91,0x2f1854]

function noiseMap(random) {
  const bytes=Uint8Array.from({length:128*128*4},()=>Math.floor(random()*256))
  const map=new T.DataTexture(bytes,128,128,T.RGBAFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

const vertex=`
  varying vec3 local,world;
  varying vec2 tex;
  void main(){
    tex=uv;
    local=position;
    vec4 p=vec4(position,1.);
    #ifdef USE_INSTANCING
      p=instanceMatrix*p;
    #endif
    world=(modelMatrix*p).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }
`
const header=`
  varying vec3 local,world;
  varying vec2 tex;
  uniform sampler2D grain;
  uniform vec3 haze;
  uniform float clock;
  vec4 noiseAt(vec2 p){return texture2D(grain,p/128.);}
  vec4 field(vec2 p){
    return .51*noiseAt(p)+.27*noiseAt(p*2.13)+.15*noiseAt(p*4.7)+.07*noiseAt(p*9.3);
  }
  void main(){
    vec3 d=normalize(world-cameraPosition);
    float depth=length(world-cameraPosition);
    vec3 col=vec3(0.);
    float alpha=1.;
`
const footer=`
    gl_FragColor=vec4(col,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
const sky=`
    vec2 q=vec2(atan(d.x,-d.z),asin(d.y));
    #if TRACK == 8
      float angle=atan(d.y+.04,d.x), r=length(d.xy+vec2(0.,.04));
      vec2 p=vec2(cos(angle+r*2.),sin(angle+r*2.))*(r*7.+.4);
      vec4 cell=field(p+clock*.044);
      float whorl=field(p*2.1+cell.rg*2.6).b;
      col=mix(vec3(.074,.047,.104),vec3(1.3,.82,.58),smoothstep(.21,.83,whorl));
      col+=vec3(.83,.5,.25)*max(0.,.63-r)*cell.a;
      col+=vec3(.43,.5,1.)*pow(max(0.,sin(clock*2.6+.55)),42.)*cell.r;
    #elif TRACK == 2 || TRACK == 7 || TRACK == 4 || TRACK == 5
      float sun=length(d-normalize(vec3(.31,.09,-1.)));
      float layers=field(q*vec2(3.,18.)+clock*.013).r;
      col=haze*(.32+.64*exp(-abs(d.y)*3.)+.26*layers);
      col+=vec3(1.,.63,.31)*.018/(sun*sun+.005);
    #else
      vec4 dust=field(q*5.);
      float band=abs(d.y-.34*d.x-.02+(dust.r-.5)*.41);
      col=vec3(.001,.002,.008)+haze*exp(-band*4.)*dust.g*dust.g;
      #if TRACK == 3
        float flare=length(d-normalize(vec3(.59,.035,-1.)));
        col+=vec3(1.,.195,.027)*.62*exp(-max(0.,flare-.43)*11.);
      #endif
    #endif
`

const planet=`
    vec3 n=normalize(local);
    float edge=1.-max(0.,dot(n,-d));
    vec2 p=tex*vec2(56.,32.)+vec2(clock*.015,0.);
    vec4 clouds=field(p);
    #if TRACK == 0
      float bands=noiseAt(vec2(0.,tex.y*152.+clouds.g*.27)).r;
      float lat=tex.y+.069*(tex.x-.75);
      col=mix(vec3(.31,.19,.105),vec3(.91,.77,.5),.53+.2*cos(lat*39.)+.22*bands);
      col*=.074+1.15*smoothstep(-.18,.82,dot(n,normalize(vec3(.81,.33,.18))));
    #elif TRACK == 3
      vec4 gas=field(p*2.6+clouds.gb*3.+clock*.12);
      float flare=smoothstep(.21,.85,gas.b+.35*(clouds.r-.45));
      col=mix(vec3(1.45,.053,.003),vec3(5.7,2.84,.64),flare*flare);
      col+=vec3(2.,.48,.025)*pow(edge,2.);
    #elif TRACK == 9
      col=vec3(.0001,.0001,.0002)+vec3(1.9,.76,.35)*pow(edge,4.);
    #else
      float daylight=smoothstep(-.16,.74,dot(n,normalize(vec3(.54,.77,-.6))));
      col=mix(vec3(.19,.06,.028),vec3(.72,.24,.092),clouds.r)*(.04+daylight);
      col+=vec3(.32,.56,1.)*pow(edge,4.)*(.27+daylight);
    #endif
`
const rings=`
    float r=length(local.xy);
    float dust=noiseAt(vec2(r*.65,2.)).r;
    #if TRACK == 9
      float phi=atan(local.y,local.x);
      float thread=noiseAt(vec2(r*.34,phi*1.4-clock*.51)).r;
      float hot=132./r;
      col=mix(vec3(.19,.043,.27),vec3(3.4,1.32,.42),pow(hot,1.46))*(.5+dust+thread);
      col+=vec3(2.4,2.16,1.89)*pow(hot,6.);
      alpha=(1.-smoothstep(335.,725.,r))*(.54+.44*dust);
    #else
      col=mix(vec3(.18,.105,.09),vec3(.94,.81,.58),.5+.32*sin(r*.042)+dust*.24);
      alpha=(.52+.45*dust)*(1.-smoothstep(563.,630.,r));
      if((r>456.&&r<471.)||(r>506.&&r<511.))alpha*=.04;
    #endif
`

const walls=`
    vec2 p=tex;
    vec4 grit=field(p*2.);
    vec3 n=normalize(cross(dFdx(world),dFdy(world)));
    float light=.25+.73*max(0.,dot(n,normalize(vec3(.58,.77,.16))));
    float strata=noiseAt(vec2(p.x*.57,world.y*.51+grit.g*.8)).r;
    #if TRACK == 5 || TRACK == 7
      vec2 cell=p*2.+grit.rg*.47;
      vec2 a=floor(cell), b=fract(cell);
      float best=3., second=4.;
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
        vec2 k=vec2(float(i),float(j));
        vec2 v=k+.2+.6*noiseAt(a+k).rg-b;
        float dist=dot(v,v);
        second=min(second,max(best,dist));
        best=min(best,dist);
      }
      float vein=1.-smoothstep(.002,.052,second-best);
      #if TRACK == 5
        col=mix(vec3(.024,.17,.32),vec3(.35,.84,1.),grit.b)*(.4+light);
        col+=vec3(.31,.65,.93)*(.51*vein+.23*strata);
      #else
        float bed=1.-smoothstep(.75,1.25,abs(tex.y));
        float lava=(.72+.28*sin(clock*2.+p.x+grit.b*9.));
        col=vec3(.13,.026,.021)*(.47+grit.g)*light;
        col+=vec3(2.6,.39,.028)*lava*(vein*(.08+.92*bed)+.05*bed);
        col+=vec3(1.,.28,.029)*bed*pow(vein,4.);
      #endif
    #else
      col=mix(vec3(.27,.057,.025),vec3(.88,.35,.119),grit.g*.54+strata*.46)*light;
      col+=vec3(.24,.085,.031)*(1.-smoothstep(.3,1.3,abs(tex.y)));
    #endif
    col=mix(col,haze,smoothstep(36.,650.,depth)*.94);
`
const towers=`
    vec3 n=normalize(cross(dFdx(world),dFdy(world)));
    vec2 pane=vec2(abs(n.x)>.55?world.z:world.x,world.y)*vec2(.37,.47);
    vec2 grid=fract(pane);
    vec4 lit=noiseAt(floor(pane)+.5);
    float glass=step(.2,grid.x)*step(.35,grid.y);
    float spine=step(.463,abs(local.x))*step(.463,abs(local.z));
    col=vec3(.006,.016,.056)+vec3(.015,.04,.092)*glass;
    col+=mix(vec3(.22,.59,1.),vec3(1.,.53,.23),step(.83,lit.b))*glass*smoothstep(.69,.97,lit.r);
    col+=vec3(.08,.39,1.)*spine*(.47+.53*step(.32,local.y));
    col+=vec3(.7,.26,.12)*step(.486,local.y);
    col=mix(col,haze,smoothstep(48.,920.,depth)*.84);
`
const storm=`
    vec2 p=tex*5.+vec2(.083*clock,world.z*.013);
    vec4 wind=field(p);
    float edge=length(tex-.5)+(wind.r-.5)*.28;
    float light=.62*wind.b+.38*tex.y;
    float pulse=pow(max(0.,cos(2.6*clock+world.z*.004)),38.);
    col=mix(vec3(.094,.043,.092),vec3(1.47,.84,.47),light);
    col+=vec3(.83,.78,1.26)*pulse*wind.a;
    alpha=(1.-smoothstep(.22,.48,edge))*smoothstep(11.,52.,depth)*(1.-smoothstep(340.,790.,depth))*.91;
`

function corridor(profile,at,random,material) {
  const pos=[],uv=[],indices=[]
  const ice=profile===5
  const section=[[-210,178],[-95,119],[-78,74],[-84,53],[-64,43],[-61,9],[-55,-22],
    [-37,-33],[0,-37],[37,-33],[55,-22],[61,9],[64,43],[84,53],[78,74],[95,119],[210,178]]
  const width=ice?21:section.length
  for(let row=0;row<=250;row++) {
    const s=row*24-168, center=at(s)
    for(let j=0;j<width;j++) {
      const theta=tau*j/(width-1)
      const amp=1+.09*Math.sin(s*.012)+random()*.125
      const [x,y]=ice?[Math.cos(theta)*54,Math.sin(theta)*40]:section[j]
      const k=pos.length/3
      pos.push(center.x+x*amp,center.y+y*amp,-s)
      uv.push(s/35,ice?j*.46:(j-8)*.6)
      if(row && j)indices.push(k-width-1,k-1,k,k-width-1,k,k-width)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  return new T.Mesh(geo,material)
}

export function createTrackScene(scene,trackId,race) {
  const id=Math.max(0,ids.indexOf(trackId))
  let seed=2457+id*682
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const root=new T.Group(), distant=new T.Group()
  root.name='track-environment-'+trackId
  root.add(distant)
  scene.add(root)
  const map=noiseMap(random)
  const uniforms={grain:{value:map},haze:{value:new T.Color(fogColors[id])},clock:{value:0}}
  function shader(code,options={}) {
    return new T.ShaderMaterial({uniforms,defines:{TRACK:id},vertexShader:vertex,
      fragmentShader:header+code+footer,...options})
  }
  const route=[{x:0,y:0,z:0},...race.gates]
  function at(s) {
    const i=Math.min(route.length-1,Math.max(1,route.findIndex(g=>-g.z>=s)))
    const a=route[i-1],b=route[i]
    if(s>-route.at(-1).z)return route.at(-1)
    const t=Math.max(0,(s+a.z)/(a.z-b.z))
    return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}
  }
  const tmp=new T.Object3D(), tint=new T.Color()
  function batch(geometry,material,count) {
    const mesh=new T.InstancedMesh(geometry,material,count)
    mesh.count=0
    root.add(mesh)
    return (x,y,z,w,h,d,color,rotation=0)=>{
      tmp.position.set(x,y,z)
      tmp.scale.set(w,h,d)
      tmp.rotation.set(0,rotation,0)
      tmp.updateMatrix()
      if(color!==undefined)mesh.setColorAt(mesh.count,tint.setHex(color))
      mesh.setMatrixAt(mesh.count++,tmp.matrix)
    }
  }
  distant.add(new T.Mesh(new T.SphereGeometry(1440,48,28),shader(sky,{side:T.BackSide})))
  if([0,1,3,6,9].includes(id)) {
    const points=[]
    for(let i=0;i<7100;i++) {
      const a=random()*tau,y=random()*2-1,r=1380*Math.sqrt(1-y*y)
      points.push(Math.cos(a)*r,1380*y,Math.sin(a)*r)
    }
    const stars=new T.BufferGeometry()
    stars.setAttribute('position',new T.Float32BufferAttribute(points,3))
    distant.add(new T.Points(stars,new T.PointsMaterial({size:1.29,sizeAttenuation:false,color:0x96a9cd})))
    const pose=({0:[-396,55,-818,265],1:[367,-506,-918,379],3:[476,23,-812,366],
      6:[-383,-220,-844,300],9:[104,54,-845,111]})[id]
    const body=new T.Mesh(new T.SphereGeometry(pose[3],84,48),shader(planet))
    body.position.set(...pose.slice(0,3))
    distant.add(body)
    if(id===0 || id===9) {
      const disk=new T.Mesh(new T.RingGeometry(id===0?302:118,id===0?630:725,160),
        shader(rings,{side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true}))
      disk.position.copy(body.position)
      disk.rotation.set(id===0?1.22:1.38,0,id===0?.38:-.21,'ZXY')
      distant.add(disk)
    }
    const rock=batch(new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({roughness:.94,flatShading:true}),480)
    for(let i=0;i<480;i++) {
      const s=random()*5690-120, c=at(s), r=1+random()**2*16
      const dx=(i%2?1:-1)*(68+random()*245)
      rock(c.x+dx,c.y+(random()-.5)*243,-s,r,r*(.52+random()*.73),r*(.66+random()*.58),
        id===0?[0x567da5,0x799dbc,0x334963][i%3]:[0x60463e,0x715752,0x352f35][i%3],random()*tau)
    }
  }
  if([2,5,7].includes(id))root.add(corridor(id,at,random,shader(walls,{side:T.DoubleSide})))
  if(id===4) {
    const tower=batch(new T.BoxGeometry(),shader(towers),700)
    const strip=batch(new T.BoxGeometry(),new T.MeshBasicMaterial({toneMapped:false}),700)
    for(let s=-80;s<5650;s+=39)for(const side of [-1,1]) {
      const c=at(s), width=21+random()*18
      for(let row=0;row<2;row++) {
        const x=c.x+side*(76+random()*21+row*62)
        const height=130+random()*73+row*67
        tower(x,c.y-99+height/2,-s,width,height,35)
        strip(x-side*(width/2+.12),c.y-16,-s,.7,152,1.4,random()>.47?0x7adfff:0xff8d48)
      }
    }
    for(let s=190;s<5470;s+=430) {
      const c=at(s)
      tower(c.x,c.y+39,-s,186,7,12)
      strip(c.x,c.y+35,-s+6,172,.68,.6,0x7bdbff)
    }
  }
  let station
  if(id===6) {
    station=new T.Group()
    distant.add(station)
    station.position.set(112,-38,-745)
    const alloy=new T.MeshStandardMaterial({color:0x8298ae,metalness:.58,roughness:.39})
    const light=new T.MeshBasicMaterial({color:0x86ecff})
    for(const r of [64,182,214]) {
      station.add(new T.Mesh(new T.TorusGeometry(r,8,8,72),alloy))
      station.add(new T.Mesh(new T.TorusGeometry(r+10,1.7,4,72),light))
    }
    const spoke=new T.BoxGeometry(420,8,9)
    for(let i=0;i<4;i++) {
      const beam=new T.Mesh(spoke,alloy)
      beam.rotation.z=i*Math.PI/4
      station.add(beam)
    }
    const panel=batch(new T.BoxGeometry(),new T.MeshStandardMaterial({metalness:.37}),180)
    for(let s=110;s<5540;s+=143) {
      const c=at(s), x=c.x+(random()>.5?1:-1)*(90+random()*97),y=c.y+random()*90-56
      panel(x,y,-s,11,9,13,0xb0b8be)
      panel(x,y,-s,59,1.6,1.4,0xcd9d67)
      for(const sign of [-1,1])panel(x+sign*19,y,-s,22,12,1,0x2754a2)
    }
  }
  if(id===8) {
    const stormCloud=batch(new T.PlaneGeometry(),shader(storm,{transparent:true,depthWrite:false}),280)
    for(let s=5560;s>0;s-=25) {
      const c=at(s),a=s*.027, r=85+random()*43
      stormCloud(c.x+Math.cos(a)*r,c.y+Math.sin(a)*r*.75,-s,
        104+random()*48,76+random()*37,1,undefined,(random()-.5)*.59)
    }
  }
  let disposed=false
  function update(time,ship) {
    if(disposed)return
    distant.position.copy(ship)
    uniforms.clock.value=time
    if(station)station.rotation.z=time*.05
  }
  function dispose() {
    if(disposed)return
    disposed=true
    root.removeFromParent()
    const materials=new Set(),geometries=new Set()
    root.traverse(object=>{
      if(object.geometry)geometries.add(object.geometry)
      if(object.material)materials.add(object.material)
      if(object.isInstancedMesh)object.dispose()
    })
    for(const geometry of geometries)geometry.dispose()
    for(const material of materials)material.dispose()
    map.dispose()
  }
  update(0,race.ship??route[0])
  return {update,dispose}
}
