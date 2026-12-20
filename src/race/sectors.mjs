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
  let gates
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

  const pods=[{depth:3500,x:108,y:35},{depth:3890,x:-106,y:-27},{depth:4340,x:116,y:-12},
    {depth:4650,x:-105,y:40}]
  function tumble(e,i,t) {
    pose.position.set(e.x,e.y+2*Math.sin(i+t*.62),-e.depth)
    pose.scale.setScalar(e.size??1)
    pose.rotation.set(.41*Math.sin(i+t*.47),.53*Math.sin(t*.52+i*1.7),i*2.1+t*(.28+(i%3)*.13))
  }
  layer('broken-satellites',3320,4660,satellite(),metal(),pods,tumble)
  const tiles=assembly()
  solar(tiles,0)
  const loose=Array.from({length:25},(_,i)=>({depth:3340+random()*1510,x:(i%2?1:-1)*(61+random()*95),
    y:random()*124-62,size:.45+random()*1.24}))
  layer('torn-solar-panels',3320,4660,tiles.build(),metal(),loose,tumble)
  const shells=[{depth:4800,x:-111,y:21},{depth:4950,x:128,y:-24},{depth:5130,x:-121,y:-28},
    {depth:5290,x:117,y:25},{depth:5370,x:-154,y:16}]
  layer('split-hulls',4660,5160,hull(),metal(),shells,(e,i,t)=>{
    pose.position.set(e.x,e.y,-e.depth)
    pose.scale.setScalar(1)
    pose.rotation.set(.27*Math.cos(i),.41*Math.sin(i+1),Math.sign(e.x)<0?Math.PI+.015*t:.27-.016*t)
  })

  root.visible=false
  scene.add(root)
  function update(r,time,low=false) {
    if(disposed)return
    const d=-r.ship.z,t=Number.isFinite(time)?time:r.elapsed
    root.visible=r.distance===5160 && d>=1200 && d<=5160 && !r.result
    if(!root.visible)return
    const travel=d/5160, yaw=r.ship.course??r.ship.bearing??0
    earth.set(-.44+.37*travel-.72*yaw,.115-.06*travel+.108,.069+.31*travel*travel)
    const g=r.gates[r.next], b=r.threat?.rock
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
        animate(e,i,t)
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
