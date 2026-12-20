import * as T from 'three'

const {smoothstep,lerp}=T.MathUtils
const tau=Math.PI*2

// A single coloured mesh per rotating assembly. Coordinates stay local to
// the hub, so a torn-off panel can tumble independently from the bus.
function assembly() {
  const positions=[], colors=[], pose=new T.Object3D(), point=new T.Vector3(), color=new T.Color()
  function part(geometry,tint,x,y,z,rx=0,ry=0,rz=0) {
    pose.position.set(x,y,z)
    pose.rotation.set(rx,ry,rz)
    pose.updateMatrix()
    color.setHex(tint)
    const p=geometry.attributes.position, index=geometry.index
    for(let i=0;i<(index?.count??p.count);i++) {
      point.fromBufferAttribute(p,index?index.getX(i):i).applyMatrix4(pose.matrix)
      positions.push(point.x,point.y,point.z)
      colors.push(color.r,color.g,color.b)
    }
    geometry.dispose()
  }
  function box(color,w,h,d,...pose) { part(new T.BoxGeometry(w,h,d),color,...pose) }
  function build() {
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geometry.computeVertexNormals()
    return geometry
  }
  return {part,box,build}
}

const nickel=0xa5bac4, brass=0xfc9f39, steel=0x233241
function solar({box},x) {
  box(nickel,15.8,9.6,.36,x,0,0)
  for(let i=0;i<5;i++) for(let j=0;j<3;j++)
    box([0x1e468f,0x305eb3,0x393880][(i+j)%3],2.87,2.93,.5,x+(i-2)*3.06,(j-1)*3.11,0)
  box(brass,.26,9.6,.64,x-7.84,0,0)
}

function satellite() {
  const kit=assembly(), {part,box}=kit
  part(new T.CylinderGeometry(5.3,5.3,13,8),nickel,0,0,0)
  for(const y of [-6,-3.8,3.9,6]) part(new T.CylinderGeometry(5.65,5.65,.8,8),steel,0,y,0)
  for(let i=0;i<8;i++) {
    const a=(i+.5)*tau/8
    box(i===5?steel:brass,3.74,6.5,.5,5*Math.sin(a),0,5*Math.cos(a),0,a)
  }
  // One complete wing. The other ends in bent, exposed struts.
  box(steel,23,1.4,1.4,-11,0,0)
  solar(kit,-17)
  solar(kit,-33)
  for(const s of [-1,1]) {
    box(nickel,9,.34,.42,8,s*1.7,0,0,.2*s,-.14*s)
    box(brass,5,.29,.37,14,s*1.95,-s,0,-.3,s*.42)
  }
  const dish=new T.LatheGeometry([new T.Vector2(.2,0),new T.Vector2(3,.55),new T.Vector2(6,2.9)],16)
  part(dish,0xe5e4da,0,7,.3,.75)
  box(steel,.47,7,.47,0,9.3,2.5,.75)
  box(brass,1.4,1.4,1.4,0,11.7,4.8)
  for(const x of [-2.4,2.4])part(new T.CylinderGeometry(1,2,3,8),steel,x,-8,0)
  // Exposed radiator fins and a bent antenna on the side facing the break.
  for(let i=0;i<8;i++)box(i%3?nickel:brass,3.8,.16,3,6.1,i*.55-2.3,1.1,0,-.28,.09)
  box(steel,.33,11,.33,-4.3,10,-1,0,0,.22)
  for(let i=0;i<4;i++)box(nickel,4.6-i*.66,.14,.16,-4.6-i*.27,11+i*1.15,-1,0,0,.22)
  for(let i=0;i<3;i++) {
    const arc=new T.TorusGeometry(3+i*.48,.11,4,10,Math.PI*1.23)
    part(arc,i===1?steel:0xdc8242,10,-1+i*.34,-1+i*.45,.56,.13,.7)
  }
  return kit.build()
}

// Torn pressure hull, with overlapping heat tiles, cut ribs and a brass
// conduit running down the inside. The two ends have different shear lines.
function hull() {
  const {box,build}=assembly()
  for(let i=-5;i<=5;i++) {
    const a=i*.151, x=94*(1-Math.cos(a)),y=94*Math.sin(a)
    const length=68+15*Math.cos(2.1*i)
    box(0x162634,7,14.5,length,x,y,0,0,0,-a)
    box(i%3 ? 0x45596c : 0x768596,3,13.6,length-6,x+4,y,-2,0,0,-a)
    box(i%4 ? 0xc17b43 : 0xf5bc63,1.6,13.6,3.6,x-4,y,15,0,0,-a)
    box(0x8693a1,9,2.1,length+5,x-2,y+6.1,0,0,0,-a)
    if(i%2) box(0x344353,3.7,4.1,18,x-4,y,length*.5+4,-.15,.14,-a)
    for(let j=0;j<4;j++)box(0x677787,.9,1.3,9,x-4,y-3+j*1.9,-6,0,0,-a)
    // The cutaway reveals the honeycomb and hot ceramic on the inner rim.
    const lip=length*.5
    box(0x121929,8.1,13,1.3,x,y,lip,0,0,-a)
    for(let j=-1;j<=1;j++) {
      const inset=3.8*j
      box(j===0?0xff9b42:0x98452d,5.7,.63,1.5,x+inset*Math.sin(a),y+inset*Math.cos(a),lip+.56,0,0,-a)
    }
    if(i%3===1)box(0x9eaab2,1.6,3,25,x+8,y,lip+3,.27,.34,-a)
  }
  return build()
}

// Slabs behind the traversable part of each ice bank. Their broken edge is
// well outside the moving ice rendered by the obstacle view.
function shelf() {
  const {part,build}=assembly()
  for(let i=0;i<8;i++) {
    const length=1.04+.39*Math.cos(i*2.1)
    const column=new T.CylinderGeometry(.12,.23,length,5)
    const p=column.attributes.position
    for(let j=0;j<p.count;j++) {
      const x=p.getX(j), y=p.getY(j), z=p.getZ(j)
      p.setXYZ(j,x*(1+y*.36),y+x*.82+z*.35,z)
    }
    part(column,[0x4075b8,0x8bd3f3,0x5f9ddb,0xcaf9ff][i%4],
      .085*Math.cos(i*2.95),-.14+.09*Math.sin(i),i*.19-.66,i*.048-.17,.31*i,.17+.06*Math.cos(i))
  }
  return build()
}

function flare() {
  const {part,build}=assembly()
  for(const a of [0,Math.PI*.5]) {
    const beam=new T.OctahedronGeometry(1)
    beam.scale(.067,1,.067)
    part(beam,0xffffff,0,0,0,0,0,a)
  }
  return build()
}

function crystal() {
  const {part,build}=assembly()
  for(const side of [1,-1]) {
    const section=new T.CylinderGeometry(.035,.72,side>0?1.7:.7,6)
    part(section,side>0?0xb3fbff:0x4679d5,0,side>0?.59:-.61,0,side>0?0:Math.PI)
  }
  part(new T.CylinderGeometry(.012,.27,1.23,5),0xe4ffff,.43,.24,.25,0,0,-.61)
  return build()
}

// Soft-edged turbulent density, baked once in CPU memory. The sunward edge
// is warmer than the underside. No canvas, external images or renderer state.
function vapour(random) {
  const size=96, pixels=new Uint8Array(size*size*4)
  const noise=Float32Array.from({length:64*64},random)
  function value(x,y) {
    const u=Math.floor(x),v=Math.floor(y),i=x-u,j=y-v
    const sample=(a,b)=>noise[(a&63)+64*(b&63)]
    return lerp(lerp(sample(u,v),sample(u+1,v),i),lerp(sample(u,v+1),sample(u+1,v+1),i),j)
  }
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const u=x/size,v=y/size
    const f=value(u*6,v*5)*.57+value(u*15,v*17)*.27+value(u*34,v*32)*.16
    const r=Math.hypot(u-.5,v-.5)
    const opacity=(1-smoothstep(r,.19,.49))*smoothstep(f,.15,.78)
    const shade=Math.min(255,26+166*v+77*f+46*smoothstep(r,.18,.35))
    pixels.set([shade,shade,shade,255*opacity],4*(x+y*size))
  }
  const map=new T.DataTexture(pixels,size,size)
  map.generateMipmaps=true
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.needsUpdate=true
  return map
}

// The standalone hangar flies against Mars. Fade its lower limb into the ice
// layer and reveal the destination at the same bearing as the campaign sky.
function approachSky(earth) {
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{destination:{value:earth},travel:{value:0},clock:{value:0}},
    vertexShader:`
      varying vec2 ray;
      void main(){
        ray=position.xy/vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
        gl_Position=projectionMatrix*vec4(ray*980.,-980.,1.);
      }`,
    fragmentShader:`
      varying vec2 ray;
      uniform vec3 destination;
      uniform float travel,clock;
      float cell(vec2 p) {
        vec3 u=fract(p.xyx*vec3(.0831,.1527,.1249));
        u+=dot(u,u.zxy+27.98);
        return fract(u.z*(u.x+u.y));
      }
      float field(vec2 p) {
        vec2 a=floor(p),b=fract(p);
        b=b*b*(3.-2.*b);
        return mix(mix(cell(a),cell(a+vec2(1.,0.)),b.x),
                   mix(cell(a+vec2(0.,1.)),cell(a+1.),b.x),b.y);
      }
      float bands(vec2 p){
        mat2 spin=mat2(1.7,1.29,-1.29,1.7);
        float f=.54*field(p);
        p=spin*p;
        f+=.27*field(p);
        p=spin*p;
        return f+.13*field(p)+.06*field(spin*p);
      }
      void main(){
        float cold=smoothstep(1320.,1820.,travel);
        float dark=smoothstep(2900.,3560.,travel);
        float start=smoothstep(1200.,1480.,travel);
        float edge=ray.y+.105+.104*ray.x*ray.x+.42*dark;
        vec3 haze=mix(vec3(.75,.208,.058),vec3(.19,.43,.71),cold);
        float rim=exp(-abs(edge)*14.);
        vec3 rgb=mix(haze*.22,haze,1.-smoothstep(-.06,.42,edge));
        rgb+=rim*(haze+vec3(.19,.28,.39));
        float alpha=start*(1.-dark)*(.46+.33*rim);
        vec2 v=(ray-destination.xy)/destination.z;
        float r=length(v);
        float reveal=smoothstep(2640.,3490.,travel);
        if(reveal>0. && r<1.20){
          float sunEdge=.53+.23*v.x+.21*v.y;
          vec3 air=vec3(.09,.54,1.16)*sunEdge;
          float cover=exp(-max(0.,r-1.)*31.);
          vec3 surface=air;
          if(r<1.){
            vec3 n=vec3(v,sqrt(max(0.,1.-r*r)));
            vec3 sun=normalize(vec3(.84,.43,.24));
            float day=smoothstep(-.18,.69,dot(n,sun));
            vec2 coord=vec2(atan(n.x,n.z)+clock*.008,asin(n.y))*3.9;
            float terrain=bands(coord+vec2(3.8,.63));
            float land=smoothstep(.51,.56,terrain+.07*sin(coord.y*1.8));
            vec3 ocean=mix(vec3(.003,.034,.21),vec3(.013,.35,.60),smoothstep(.37,.55,terrain));
            vec3 ground=mix(vec3(.03,.19,.13),vec3(.68,.49,.24),smoothstep(.55,.82,terrain));
            surface=mix(ocean,ground,land);
            float ice=smoothstep(.82,.96,abs(n.y)+.12*(terrain-.4));
            surface=mix(surface,vec3(.77,.94,1.),ice);
            vec2 wind=coord*vec2(1.78,4.14)+vec2(clock*.039,terrain*3.1);
            float cloud=smoothstep(.49,.76,bands(wind+sin(wind.yx*.66)*.56));
            surface=mix(surface,vec3(.98,1.,1.06),cloud);
            surface*=.042+day*1.31;
            float glimmer=pow(max(0.,dot(n,normalize(sun+vec3(0.,0.,1.)))),59.);
            surface+=vec3(.72,.84,1.)*glimmer*(1.-land)*(1.-cloud);
            surface+=air*pow(1.-n.z,2.2)*1.85;
          }
          rgb=mix(rgb,surface,reveal*cover);
          alpha=max(alpha,reveal*cover);
        }
        gl_FragColor=vec4(rgb,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),material)
  sky.frustumCulled=false
  sky.name='kite-approach-sky'
  sky.renderOrder=-8
  return sky
}

// Match the projected Earth in the host panorama without drawing a second
// sky. Use the host camera's view-space ray, so camera roll and aspect changes
// also move the cutouts for the real gate and the live rock warning.
function reserveView(material,earth,gate,warning) {
  material.onBeforeCompile=shader=>{
    shader.uniforms.sectorEarth={value:earth}
    shader.uniforms.sectorGate={value:gate}
    shader.uniforms.sectorWarning={value:warning}
    const varyings='varying vec3 sectorRay, gateDisc, warningDisc;\n'
    shader.vertexShader=varyings+`
      uniform vec4 sectorGate, sectorWarning;
      vec3 projectMark(vec4 mark) {
        vec3 eye=(viewMatrix*vec4(mark.xyz,1.)).xyz;
        if(eye.z>=-.01 || mark.w<=0.)return vec3(2.,2.,0.);
        return vec3(eye.xy/(-eye.z),min(.16,mark.w/(-eye.z)));
      }
    `+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      sectorRay=mvPosition.xyz;
      gateDisc=projectMark(sectorGate);
      warningDisc=projectMark(sectorWarning);
    `)
    shader.fragmentShader=varyings+`
      uniform vec3 sectorEarth;
      float clearView(vec2 ray,vec3 disc) {
        return smoothstep(disc.z,disc.z+.048,distance(ray,disc.xy));
      }
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 ray=sectorRay.xy/max(.001,-sectorRay.z);
      diffuseColor.a*=clearView(ray,sectorEarth)*clearView(ray,gateDisc)*clearView(ray,warningDisc);
      if(diffuseColor.a<.002)discard;
      #include <opaque_fragment>
    `)
  }
}

export function createSectors(scene) {
  const root=new T.Group(), pose=new T.Object3D(), tint=new T.Color()
  root.name='sectors'
  const earth=new T.Vector3(), gate=new T.Vector4(), warning=new T.Vector4()
  let gates,sky,hasCore
  const panorama=scene.children.find(object=>{
    const u=object.material?.uniforms
    return u?.view && u?.frame && u?.water
  })
  const host=panorama?.material.uniforms
  let seed=5160,disposed=false
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const map=vapour(random), layers=[]
  function lane(depth) {
    const i=gates.findIndex(g=>-g.z>=depth)
    if(i<0) return gates.at(-1).x
    const a=gates[i-1] || {x:0,z:0},b=gates[i]
    return lerp(a.x,b.x,(depth+a.z)/(a.z-b.z))
  }
  function layer(name,start,end,geometry,material,entries,animate) {
    reserveView(material,earth,gate,warning)
    const batch=new T.InstancedMesh(geometry,material,entries.length)
    batch.name=name
    batch.frustumCulled=false
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    for(const [i,e] of entries.entries()) {
      e.side=e.x
      batch.setColorAt(i,tint.setHex(e.color??0xffffff))
    }
    root.add(batch)
    layers.push({batch,start,end,entries,animate,opacity:material.opacity})
  }
  const metal=()=>new T.MeshStandardMaterial({vertexColors:true,flatShading:true,
    roughness:.56,metalness:.36,side:T.DoubleSide,transparent:true,forceSinglePass:true})
  for(const ice of [false,true]) {
    const start=ice?1620:1200, end=ice?3320:1620
    const banks=Array.from({length:ice?128:44},(_,i)=>{
      const w=100+random()*138
      return {depth:start+random()*(end-start+185),x:(i%2?1:-1)*(w*.5+53+random()*47),
        y:(i%4<2?-1:1)*(14+random()*62),w,h:34+random()*69,
        color:(ice?[0x6f98d0,0x91ecff,0xb2caff]:[0xfa8736,0xe25327,0xffbc66])[i%3]}
    })
    const cloud=new T.MeshBasicMaterial({map,transparent:true,opacity:ice?.7:.87,depthWrite:false})
    layer(ice?'frozen-banks':'canyon-dust',start,end,new T.PlaneGeometry(1,1),cloud,banks,(e,i,t)=>{
      pose.position.set(e.x+13*Math.sin(t*.62+i),e.y+4*Math.cos(t*.39+i),-e.depth)
      pose.scale.set(e.w,e.h,1)
      pose.rotation.set(0,0,.16*Math.sin(i*4.1))
    })
  }

  const gusts=Array.from({length:88},(_,i)=>({depth:1200+random()*585,
    x:(i%2?1:-1)*(73+random()*44),y:random()*78-39,color:i%2?0xffcc79:0xf79751}))
  layer('crosswind',1200,1620,new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({transparent:true,opacity:.67,depthWrite:false,blending:T.AdditiveBlending}),
    gusts,(e,i,t)=>{
      const phase=(t*.52+i*.61803)%1
      pose.position.set(e.x+(phase-.5)*47,e.y+2.7*Math.sin(phase*4+i),-e.depth)
      pose.scale.set(17*Math.sin(phase*Math.PI),.23,.29)
      pose.rotation.set(0,.13,.14*Math.cos(phase*4+i))
    })

  const ice=Array.from({length:154},(_,i)=>({depth:1620+random()*1840,x:(i%2?1:-1)*(48+random()*94),
    y:random()*108-54,size:1.4+random()**3*10,color:[0xaed2ff,0xc6ffff,0x91a6fd][i%3]}))
  layer('ice-needles',1620,3320,crystal(),new T.MeshStandardMaterial({vertexColors:true,
    flatShading:true,metalness:.22,roughness:.18,emissive:0x123e62,transparent:true}),ice,(e,i,t)=>{
    pose.position.set(e.x,e.y+2*Math.sin(i+t*.6),-e.depth)
    pose.rotation.set(i+.07*t,.42*t+i,i*3.71+.14*t)
    pose.scale.set(.5*e.size,e.size,.52*e.size)
  })

  const faces=[],curtains=[],frost=[]
  for(const [k,depth] of [1910,2280,2670,3090].entries()) {
    for(const side of [-1,1]) {
      const x=side*(111+7*Math.sin(k*2.4)),y=-18+side*13
      faces.push({x,y,depth,sideSign:side})
      for(let j=0;j<7;j++)frost.push({x:x-side*(11+3*Math.sin(j)),y:y+27+16*Math.cos(j*1.63),
        depth:depth-56+j*18,color:j%2?0xb3faff:0x98cbff})
      for(let j=0;j<3;j++)curtains.push({x:side*(71+13*Math.cos(j+k)),y:20*Math.sin(k+j*2.5),
        depth:depth-189+j*91+side*12,w:193+16*j,h:101+34*Math.cos(j*3.1+k),
        color:j===2?0xacddff:0x8fbae7})
    }
  }
  curtains.sort((a,b)=>b.depth-a.depth)
  layer('glacier-shelves',1620,3320,shelf(),new T.MeshStandardMaterial({vertexColors:true,
    metalness:.19,roughness:.31,emissive:0x122b50,transparent:true}),faces,(e,i,t)=>{
    pose.position.set(e.x,e.y+1.4*Math.sin(t*.19+i),-e.depth)
    pose.rotation.set(.04*Math.sin(i),e.sideSign*.17,e.sideSign*.12)
    pose.scale.set(69,86,94)
  })
  layer('ice-curtains',1620,3320,new T.PlaneGeometry(1,1),
    new T.MeshBasicMaterial({transparent:true,depthWrite:false,map,opacity:.63}),curtains,(e,i,t,ahead)=>{
      const weight=smoothstep(ahead,21,88)*(1-smoothstep(ahead,314,542))
      pose.position.set(e.x+12*Math.sin(.4*t+i),e.y+6*Math.cos(.24*t+i),-e.depth)
      pose.scale.set(e.w*weight,e.h*weight,1)
      pose.rotation.set(0,0,.32*Math.sin(.22*t+i*1.4))
    })
  const light=()=>new T.MeshBasicMaterial({transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,toneMapped:false})
  layer('ice-glints',1620,3320,flare(),light(),frost,(e,i,t)=>{
    const flash=smoothstep(Math.sin(t*3.43+i*2.011),.74,1)
    pose.position.set(e.x,e.y,-e.depth)
    pose.rotation.set(0,0,.3+i*.45+.11*t)
    pose.scale.set(3.6*flash,5.7*flash,1)
  })

  const pods=[{depth:3500,x:108,y:35},{depth:3890,x:-106,y:-27},{depth:4340,x:116,y:-12},
    {depth:4650,x:-105,y:40}]
  function tumble(e,i,t) {
    pose.position.set(e.x,e.y+2*Math.sin(i+t*.62),-e.depth)
    pose.scale.setScalar(e.size??1)
    pose.rotation.set(.41*Math.sin(i+t*.47),.53*Math.sin(t*.52+i*1.7),i*2.1+t*(.28+(i%3)*.13))
  }
  layer('broken-satellites',3320,4660,satellite(),metal(),pods,tumble)
  const lampOffset=new T.Vector3()
  layer('relay-beacons',3320,4660,flare(),light(),pods.map(({depth,x,y})=>({depth,x,y,color:0xff8227})),(e,i,t)=>{
    tumble(e,i,t)
    lampOffset.set(-5.5,15.2,-1).applyQuaternion(pose.quaternion)
    pose.position.add(lampOffset)
    const phase=(t*.64+i*.37)%1
    const flash=.65+3.9*Math.exp(-1400*Math.min((phase-.14)**2,(phase-.28)**2))
    pose.scale.set(flash,flash*1.33,1)
    pose.rotation.set(0,0,.4)
  })
  const tiles=assembly()
  solar(tiles,0)
  const loose=Array.from({length:25},(_,i)=>({depth:3340+random()*1510,x:(i%2?1:-1)*(61+random()*95),
    y:random()*124-62,size:.45+random()*1.24}))
  layer('torn-solar-panels',3320,4660,tiles.build(),metal(),loose,tumble)
  const flakes=Array.from({length:120},(_,i)=>{
    const pod=pods[i%pods.length]
    return {x:pod.x+Math.sign(pod.x)*(15+62*random()),y:pod.y+112*random()-56,
      depth:pod.depth+155*random()-64,size:.44+random()*2.44,
      color:[0x657b8b,0xbedee4,0xf1ad61,0x36518e,0xb98f71][i%5]}
  })
  layer('relay-insulation',3320,4660,new T.BoxGeometry(1,.088,.46),
    new T.MeshStandardMaterial({metalness:.62,roughness:.24,transparent:true}),flakes,(e,i,t)=>{
      tumble(e,i,t)
      pose.rotation.x+=i*2.7+t*.31
      pose.position.y+=5*Math.sin(i*1.85+t*.23)
    })
  const shells=[{depth:4800,x:-111,y:21},{depth:4950,x:128,y:-24},{depth:5130,x:-121,y:-28},
    {depth:5290,x:117,y:25},{depth:5370,x:-154,y:16}]
  function shellPose(e,i,t) {
    // The first wreck frames the reactor, leaving its entire collision volume
    // clear. Other routes retain the closer silhouette of the original shell.
    pose.position.set(e.x-(hasCore && i===0?76:0),e.y,-e.depth)
    pose.scale.setScalar(1)
    pose.rotation.set(.27*Math.cos(i),.41*Math.sin(i+1),Math.sign(e.x)<0?Math.PI+.015*t:.27-.016*t)
  }
  layer('split-hulls',4660,5160,hull(),metal(),shells,shellPose)
  const embers=shells.flatMap(({depth,x,y},shell)=>Array.from({length:9},(_,i)=>({
    shell,depth,x,y,angle:(i-4)*.151,lip:34+7.5*Math.cos(2.1*(i-4)),
    color:i%2?0xff8432:0xff4817
  })))
  layer('sheared-conduits',4660,5160,new T.OctahedronGeometry(1),light(),embers,(e,i,t)=>{
    shellPose(e,e.shell,t)
    const a=e.angle
    lampOffset.set(94*(1-Math.cos(a)),94*Math.sin(a),e.lip+1.5).applyQuaternion(pose.quaternion)
    pose.position.add(lampOffset)
    pose.rotateZ(-a)
    const heat=.7+.26*Math.cos(i*7.5+t*2.3)
    pose.scale.set(5*heat,.82*heat,.83)
  })

  root.visible=false
  scene.add(root)
  function update(r,time,low=false) {
    if(disposed)return
    const d=-r.ship.z,t=Number.isFinite(time)?time:r.elapsed
    root.visible=r.distance===5160 && d>=1200 && d<=5160 && !r.result
    if(!root.visible)return
    const travel=d/5160, yaw=r.ship.course??r.ship.bearing??0
    hasCore=!!r.zoneTargets
    // The host changes its sightline with vertical thrust, rolls and half turns.
    const view=host?.view.value
    earth.set(-.44+.37*travel-.72*(view?.z??yaw),
      .115-.06*travel+(view?.w??.108)+1.8*(host?.rear?.value??0),.069+.31*travel*travel)
    if(!host && r.zoneTargets) {
      if(!sky) {
        sky=approachSky(earth)
        root.add(sky)
      }
      sky.visible=true
      sky.material.uniforms.travel.value=d
      sky.material.uniforms.clock.value=t
    } else if(sky)sky.visible=false
    const g=r.gates[r.next], b=r.threat?.rock??r.zoneWarning?.rock
    if(g)gate.set(g.x,g.y,g.z,(r.radius??18)*1.4)
    else gate.set(0,0,0,0)
    if(b && !b.hit && !b.destroyed && r.rocks.includes(b))warning.set(b.x,b.y,b.z,b.radius*2.2)
    else warning.set(0,0,0,0)
    if(gates!==r.gates) {
      gates=r.gates
      for(const layer of layers) for(const e of layer.entries)e.x=e.side+lane(e.depth)
    }
    const far=low?535:880
    for(const {batch,start,end,entries,animate,opacity} of layers) {
      const fade=smoothstep(d,Math.max(1200,start-210),Math.max(1250,start))*(1-smoothstep(d,end-10,end+65))
      batch.visible=fade>0
      if(!batch.visible)continue
      batch.material.opacity=opacity*fade
      batch.count=0
      for(let i=0;i<entries.length;i++) {
        const e=entries[i],ahead=e.depth-d
        if(ahead< -85 || ahead>=far || (low && entries.length>5 && i%4>1))continue
        animate(e,i,t,ahead)
        pose.scale.multiplyScalar(1-smoothstep(ahead,far*.65,far))
        pose.updateMatrix()
        batch.setMatrixAt(batch.count++,pose.matrix)
        batch.setColorAt(batch.count-1,tint.setHex(e.color??0xffffff))
      }
      batch.visible=batch.count>0
      batch.instanceMatrix.needsUpdate=true
      batch.instanceColor.needsUpdate=true
    }
  }
  function dispose() {
    if(disposed)return
    disposed=true
    root.removeFromParent()
    for(const obj of root.children) {
      obj.geometry.dispose()
      obj.material.dispose()
      if(obj.isInstancedMesh)obj.dispose()
    }
    map.dispose()
    root.clear()
  }
  return {update,dispose}
}
