import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const graphite=0x192331,steel=0x92acc2,ivory=0xf6eada,brass=0xdf8649,vermilion=0xdb4224
const ice=0x68efff,amber=0xffa446,violet=0xde80ff,ruby=0xff3455,lemon=0xffed74
const luminous=new Set([ice,amber,violet,ruby,lemon])
const names=['engine','gyro','shield','missile']
const tau=Math.PI*2
const iron=0xbc5c32,titanium=0xc3daeb,silica=0xffe7bc,aurorite=0xa88beb,iridium=0x794e73
const frost=0x79d4ec,mirror=0xffdf97,amethyst=0x9047c6
// Each finish is a separate surface inside the same draw. Stock metal,
// oxide, spun titanium, quartz, aurorite, iridium and three lens coatings.
const ores=[iron,titanium,silica,aurorite,iridium,frost,mirror,amethyst]

function hardwareMaterial(){
  const material=new T.MeshStandardMaterial({vertexColors:true,metalness:.41,roughness:.32})
  // Evaluate in part space so rotating the cradle rotates the grain with it.
  // Limit the high-frequency layer by the actual projected pixel footprint.
  material.onBeforeCompile=shader=>{
    const varyings='varying vec3 vFitPoint; varying float vFitKind;\n'
    shader.vertexShader=varyings+'attribute float finishId;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vFitPoint = position;
        vFitKind = finishId;`)
    shader.fragmentShader=varyings+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 fp=vFitPoint;
      vec3 ft=fract(floor(fp*177.)*vec3(.1031,.1177,.0973));
      ft+=dot(ft,ft.yzx+33.17);
      float grain=fract((ft.x+ft.y)*ft.z)-.5;
      float footprint=length(fwidth(fp));
      grain*=1.-smoothstep(.005,.022,footprint);
      float lathe=sin(fp.z*390.+sin(21.*fp.x)+fp.y*5.)*(1.-smoothstep(.003,.016,footprint));
      float seam=sin(dot(fp,vec3(25.,-42.,30.))+2.4*sin(fp.x*17.+fp.y*23.)+sin(fp.z*64.));
      float vein=smoothstep(.87,.997,seam)*(1.-smoothstep(.013,.042,footprint));
      vec3 eye=normalize(vViewPosition);
      float edge=pow(1.-clamp(dot(eye,normal),0.,1.),3.);
      vec3 ray=reflect(-eye,normal);
      float flash=pow(max(0.,1.-abs(dot(ray,vec3(.43,.31,.84))-.4)),19.);
      float kind=floor(vFitKind+.5);
      if(kind==1.){
        diffuseColor.rgb*=.91+grain*.49+seam*.13;
        roughnessFactor=.65+.17*grain;
        metalnessFactor=.34;
      }else if(kind==2.){
        diffuseColor.rgb*=.96+.095*lathe+.06*grain;
        metalnessFactor=.72;
        roughnessFactor=.27+.08*lathe;
        totalEmissiveRadiance+=vec3(.37,.6,.82)*(.52*flash+.16*edge);
      }else if(kind==5.){
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.73,.44,.28),vein*.49);
        metalnessFactor=.65;
        roughnessFactor=.32+.12*grain;
        totalEmissiveRadiance+=vec3(.8,.26,.54)*(.19*vein+.43*flash+.11*edge);
      }else if(kind>2.){
        bool mirrorPlate=kind==7.;
        metalnessFactor=mirrorPlate ? .63 : .12;
        roughnessFactor=mirrorPlate ? .16 : .23+grain*.10;
        vec3 fire=kind==4. ? mix(vec3(.38,.19,.91),vec3(.1,.96,.83),.5+.5*seam) : diffuseColor.rgb;
        diffuseColor.rgb*=.92+.18*grain+.18*vein;
        totalEmissiveRadiance+=fire*(.13+.43*vein+.58*edge)+vec3(.65,.78,.93)*flash*.57;
      }else{
        diffuseColor.rgb*=1.+grain*.13+.034*lathe;
      }
    `)
  }
  return material
}

// All measurements are local to the roll pivot. Bake changes only when the
// loadout changes, keeping solid finishes and running lights to two draws.
function fittings(jets,index,center,[engine,gyro,shield,missile],weapon,barrier) {
  const batches=[[],[]]
  function put(source,color,x,y,z) {
    const g=source.index ? source.toNonIndexed() : source
    if(g!==source) source.dispose()
    g.deleteAttribute('uv')
    g.translate(x,y,z)
    const rgb=new Float32Array(g.attributes.position.count*3)
    const tint=new T.Color(color)
    for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    const lit=luminous.has(color)
    if(!lit)g.setAttribute('finishId',new T.BufferAttribute(
      new Uint8Array(g.attributes.position.count).fill(ores.indexOf(color)+1),1))
    batches[Number(lit)].push(g)
  }
  function block(c,x,y,z,w,h,d,a=0) {
    put(new T.BoxGeometry(w,h,d).rotateZ(a),c,x,y,z)
  }
  function band(c,x,y,z,r,w,notch=0) {
    // Leave space between the two adjacent inboard bells.
    const gap=notch ? 1.06 : 0
    const start=(notch===1 ? Math.PI : 0)+gap/2
    put(new T.TorusGeometry(r,w,4,16,tau-gap).rotateZ(start),c,x,y,z)
  }
  function tube(c,x,y,z,r1,r2,d) {
    put(new T.CylinderGeometry(r2,r1,d,8).rotateX(Math.PI/2),c,x,y,z)
  }
  function projector(x,y,size) {
    const front=index===3?-1.7:index===4?-1.46:-.92
    const lamp={ice,reflect:lemon,pulse:violet}[barrier]
    for(let i=0;i<shield;i++) {
      const p=front+.14+i*.195, radius=size*(.88+i*.073)
      band(graphite,x,y,p,radius,.073)
      band(lamp,x,y,p-.034,radius+.052,.024)
      band(i?iridium:steel,x,y,p+.059,radius+.035,.022)
      for(let n=0;n<4;n++) {
        const a=n*Math.PI/2
        block(i?iridium:steel,x+radius*Math.cos(a),y+radius*Math.sin(a),p,.19,i ? .16 : .095,.17,a)
        if(i)block(titanium,x+(radius+.096)*Math.cos(a),y+(radius+.096)*Math.sin(a),p,.017,.055,.095,a)
      }
      // A faceted diffuser, a fan of angled mirrors or a raised pulse coil.
      // The second stage sits farther aft and is visible over the first.
      const top=y+radius+.09
      if(barrier==='reflect') {
        for(const s of [-1,1]) {
          const cx=x+s*.166
          block(brass,cx,top+.038,p,.363,.09,.174,s*.49)
          block(mirror,cx-s*.028,top+.083,p,.326,.041,.159,s*.49)
          block(lamp,cx,top+.036,p-.094,.32,.037,.021,s*.49)
        }
      } else if(barrier==='pulse') {
        block(iridium,x,top+.028,p,.31,.14,.161)
        const r=.156+i*.053
        band(amethyst,x,top+r,p,r,.043)
        band(lamp,x,top+r,p-.034,r,.017)
        put(new T.OctahedronGeometry(.081),lamp,x,top+r,p)
      } else {
        for(const s of [-1,0,1]) {
          const h=(s ? .107 : .18)+i*.042
          block(0x38778d,x+s*.117,top-.046,p,.104,.131,.123)
          put(new T.OctahedronGeometry(1).scale(.078,h,.09).rotateZ(-s*.21),
            s?frost:0xc0f4ff,x+s*.126,top-.009,p)
          block(lamp,x+s*.117,top-.005,p-.087,.083,.047,.023)
        }
      }
    }
  }
  function cannon(x) {
    // Bolt a single turret to the same two rails as the guided rack. The
    // emitter is longer than the stubby spread gun, with a ruby aperture.
    const y=-.675
    block(graphite,x,y,.56,.408,.388,1.62)
    block(missile===2?iridium:iron,x,y,.57,.44,.302,1.43)
    for(const s of [-1,1]){
      block(weapon==='laser'?ruby:amber,x+s*.222,y,.58,.019,.042,.94)
      for(let n=0;n<4;n++)block(weapon==='laser'?aurorite:brass,x+s*.22,y+.08,.46+n*.142,.04,.064,.064)
    }
    if(weapon==='laser'){
      for(let barrel=0;barrel<missile;barrel++){
        const cx=missile===1?x:x+(barrel-.5)*.215, r=missile===1 ? .127 : .083
        tube(iridium,cx,y,-1.03,r,r,1.73)
        for(const z of [-.45,-.59,-.73,-1.68])tube(steel,cx,y,z,r+.021,r+.021,.064)
        for(const s of [-1,1])block(ruby,cx+s*r,y,-1.19,.012,.036,.79)
        tube(graphite,cx,y,-1.915,r+.018,r+.018,.204)
        tube(ruby,cx,y,-2.021,r*.82,r*.82,.022)
        tube(aurorite,cx,y,-2.04,r*.45,r*.45,.018)
      }
    } else {
      tube(iron,x,y,-.46,.202,.19,.48)
      tube(graphite,x,y,-.73,.199,.199,.103)
      for(let n=0;n<missile*3;n++) {
        const a=tau*n/(missile*3)
        const cx=x+.124*Math.cos(a),cy=y+.124*Math.sin(a)
        tube(brass,cx,cy,-.976,.057,.057,.41)
        tube(graphite,cx,cy,-1.185,.049,.049,.047)
        tube(amber,cx,cy,-1.211,.029,.029,.011)
      }
      band(titanium,x,y,-1.055,.177,.028)
    }
  }
  for(const jet of jets) {
    const {x,y,z}=jet.position
    const side=Math.sign(x-center),outer=Math.abs(x-center)>1
    const size=index===0 ? .52 : index===5 && side>0 ? .54 : .416
    if(engine) {
      const r=outer?size*1.025:.487
      const notch=outer?0:side
      band(iron,x,y,z-.19,r,.062,notch)
      band(amber,x,y,z-.12,r,.019,notch)
      if(engine===2) {
        band(titanium,x,y,z-.045,r,.042,notch)
        for(let i=0;i<10;i++){
          const a=i*Math.PI/5, dx=Math.cos(a)*r,dy=Math.sin(a)*r
          if(!outer && side*dx<-.44)continue
          block(i%2?titanium:steel,x+dx*1.04,y+dy*1.04,z-.32,.086,r*.47,.31,a)
        }
      }
    }
    if(!outer)continue
    if(shield)projector(x,y,size)
    if(!missile)continue
    if(weapon!=='guided'){
      cannon(x+side*.33)
      continue
    }
    // Two pylons per wing on the existing rail centres. Stagger the second
    // pair aft, keeping their fins above the rotating platform.
    for(let tier=0;tier<missile;tier++) for(const offset of [-.113,.113]) {
      const rail=x+side*.33+offset,h=-.59-.211*tier,p=.21*tier
      block(tier?iridium:iron,rail,h+.1,.4,.11,.085,1.27)
      tube(tier?titanium:ivory,rail,h,p-.1,.08,.08,2.18)
      tube(graphite,rail,h,p-1.35,.012,.08,.32)
      tube(vermilion,rail,h,p-1.11,.083,.083,.16)
      tube(ice,rail,h,p-1.228,.078,.078,.034)
      tube(tier?iridium:brass,rail,h,p+.62,.085,.085,.124)
      tube(graphite,rail,h,p+1.05,.059,.078,.12)
      for(const a of [-.78,.78])block(steel,rail,h,p+.86,.245,.014,.28,a)
    }
  }
  if(gyro) {
    put(new T.CylinderGeometry(.282,.355,.105,16),graphite,center,.71,1.22)
    put(new T.CylinderGeometry(.24,.275,.09,16),silica,center,.796,1.22)
    put(new T.IcosahedronGeometry(.194,1),gyro===2?aurorite:silica,center,.846,1.22)
    for(const s of [-1,1]){
      const k=gyro===2 ? .22 : .17
      block(gyro===2?violet:lemon,center+s*k,.866,1.22,.038,.038,.304)
    }
    for(let i=0;i<gyro;i++) {
      put(new T.TorusGeometry(.235+.045*i,.029,6,20).rotateX(.25).rotateY(i*Math.PI/2),i?aurorite:silica,center,.84,1.22)
      for(const s of [-1,1])block(i?iridium:steel,center+s*(i ? .31 : .235),.805,1.22,.047,.2,.052)
    }
  }
  return batches.map(parts=>{
    if(!parts.length) return null
    const geometry=mergeGeometries(parts)
    for(const g of parts) g.dispose()
    return geometry
  })
}

export function createFittings(craft,index) {
  const bank=craft.root.getObjectByName('bank')
  const lid=craft.root.getObjectByName('canopy')
  const jets=bank?.children.filter(o=>o.name==='exhaust')
  if(!Number.isInteger(index)||index<0||index>5) throw new RangeError('Unknown craft index')
  if(!lid || jets?.length!==4 || bank.getObjectByName('fittings')) throw new Error('Expected a free equipment mount')
  const mount=new T.Group()
  mount.name='fittings'
  bank.add(mount)
  const materials=[hardwareMaterial(),
    new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})]
  let previous='0000', disposed=false
  function clear() {
    for(const mesh of mount.children) mesh.geometry.dispose()
    mount.clear()
  }
  function setModules(modules={}) {
    if(disposed)return
    const levels=names.map(key=>modules[key]??0)
    if(!levels.every(n=>Number.isInteger(n)&&n>=0&&n<=2))throw new RangeError('Expected equipment levels 0–2')
    const {weapon='guided',barrier='ice'}=modules
    if(!['guided','laser','scatter'].includes(weapon)||!['ice','reflect','pulse'].includes(barrier))
      throw new RangeError('Unknown equipment type')
    const key=levels.join('')+(levels[3]?weapon:'')+(levels[2]?barrier:'')
    if(previous===key)return
    const next=fittings(jets,index,lid.position.x,levels,weapon,barrier)
    clear()
    next.forEach((geometry,i)=>{
      if(!geometry)return
      const mesh=new T.Mesh(geometry,materials[i])
      mesh.name=i?'fitting-lights':'fitting-hardware'
      mesh.castShadow=mesh.receiveShadow=!i
      mount.add(mesh)
    })
    previous=key
  }
  function dispose() {
    if(disposed)return
    disposed=true
    mount.removeFromParent()
    clear()
    for(const material of materials) material.dispose()
  }
  return {setModules,dispose}
}
