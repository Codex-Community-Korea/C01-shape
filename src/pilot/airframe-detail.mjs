import * as T from 'three'
import {applySkin} from './kite-skin.mjs'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Local metres, aft +Z. Each tail kit has its own paint, chord, rake and cant.
const kits = [
  [0xf7f8f6,0xff651a, 1.00, .51, .82],
  [0xffefcc,0xdc233c, 1.23, .75, .64],
  [0x9cf4ff,0x7841c5, 1.34, .86,-.41],
  [0xff8828,0x314259, 1.12,-.63, .36],
  [0xfff6da,0xcf8b28,  .65, .40, .99],
  [0xd5ef42,0x25344c, 1.16, .22, .51],
]
const seam=0x111a28, gasket=0x334354, steel=0xa3b8ca, nickel=0xe3edf7, copper=0xda773b
const tau=Math.PI*2

// Bake small machined parts into one coloured buffer per moving assembly.
function tooling() {
  const pieces=[]
  function part(geo,tint) {
    const g=geo.index ? geo.toNonIndexed() : geo
    if (g!==geo) geo.dispose()
    g.deleteAttribute('uv')
    const color=new T.Color(tint)
    const rgb=new Float32Array(g.attributes.position.count*3)
    for(let i=0;i<rgb.length;i+=3) color.toArray(rgb,i)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    pieces.push(g)
  }
  function block(color,x,y,z,w,h,d,azimuth=0) {
    part(new T.BoxGeometry(w,h,d).rotateZ(azimuth).translate(x,y,z),color)
  }
  function rail(color,a,b,w,h=w) {
    const start=new T.Vector3(...a), end=new T.Vector3(...b)
    const geo=new T.BoxGeometry(w,h,start.distanceTo(end))
    geo.lookAt(end.clone().sub(start))
    part(geo.translate(...start.lerp(end,.5).toArray()),color)
  }
  function panel(color,points,y,thickness=.04) {
    const path=new T.Shape(points.map(([x,z])=>new T.Vector2(x,-z)))
    part(new T.ExtrudeGeometry(path,{depth:thickness,bevelEnabled:true,bevelSegments:1,
      bevelSize:.014,bevelThickness:.012}).rotateX(-Math.PI/2).translate(0,y,0),color)
  }
  function ring(color,x,y,z,r,w,d) {
    const profile=[[r-w,-d/2],[r,-d/2],[r,d/2],[r-w,d/2],[r-w,-d/2]]
    part(new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),20)
      .rotateX(Math.PI/2).translate(x,y,z),color)
  }
  function build(name) {
    const geo=mergeGeometries(pieces)
    for(const item of pieces) item.dispose()
    pieces.length=0
    const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({
      vertexColors:true,roughness:.34,metalness:.42,
    }))
    mesh.name=name
    mesh.receiveShadow=true
    return mesh
  }
  return {part,block,rail,panel,ring,build}
}

// Reflected horizon and narrow sky bands move across the visor without an
// environment map or a second render of the scene.
function visor(kite) {
  const shape=new T.SphereGeometry(1,40,16,0,tau,0,Math.PI/2)
    .scale(.596,.587,1.252).translate(0,.004,-1.06)
  const glass=new T.Mesh(shape,new T.ShaderMaterial({
    uniforms:{tint:{value:kite ? .105 : 1}},
    vertexShader:`
      varying vec3 eye, surface;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        eye=-p.xyz;
        surface=normalMatrix*normal;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform float tint;
      varying vec3 eye, surface;
      void main(){
        vec3 v=normalize(eye),n=normalize(surface);
        vec3 ray=reflect(-v,n)*mat3(viewMatrix);
        float edge=pow(1.-clamp(dot(n,v),0.,1.),3.);
        float altitude=ray.y+.08*ray.x;
        float sky=smoothstep(-.015,.07,altitude);
        float strip=1.-smoothstep(.002,.026,abs(altitude-.22));
        float key=pow(max(0.,dot(ray,normalize(vec3(.85,.52,.19)))),96.);
        vec3 ink=mix(vec3(.013,.009,.022),vec3(.018,.070,.155),sky);
        ink+=vec3(.09,.20,.30)*(1.-smoothstep(.07,.56,abs(altitude)));
        ink*=tint;
        ink+=vec3(.58,.78,1.)*(.52*strip+edge)+vec3(1.,.76,.5)*key*3.;
        gl_FragColor=vec4(ink,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  glass.name='polarised-visor'
  return glass
}

// createCraft owns these batched finishes. Keep their identities and undo the
// paint job when the hangar detaches this kit, including the shared canopy trim.
function kiteCoating(bank) {
  const restore=new Map()
  bank.traverse(({material:m})=>{
    if(!m?.isMeshStandardMaterial || restore.has(m)) return
    const color=m.color.getHex()
    if(color!==0xe98529 && color!==0xf3e7cd) return
    restore.set(m,{color:m.color.clone(),metalness:m.metalness,roughness:m.roughness})
    m.color.setHex(color===0xe98529 ? 0xf3f5f7 : 0xff661c)
    m.metalness=color===0xe98529 ? .13 : .25
    m.roughness=.37
  })
  return ()=>{ for(const [m,finish] of restore) m.setValues(finish) }
}

function kiteMarkings({part,block,rail},s,orange) {
  // Stencil on the outward face of each service plate. Text runs nose to tail
  // on one flank and tail to nose on the other, so neither side reads backwards.
  const label=(x,y,w,h,color,depth,angle=0)=>{
    part(new T.PlaneGeometry(w,h).rotateZ(angle).rotateY(s*Math.PI/2)
      .translate(s*depth,.19+y,.57-s*x),color)
  }
  label(0,0,1.54,.244,orange,2.555)
  const letters=[
    [[0,0,0,1],[0,.41,1,1],[.35,.61,1,0]],
    [[.5,0,.5,1],[0,1,1,1],[0,0,1,0]],
    [[0,1,1,1],[.5,0,.5,1]],
    [[0,0,0,1],[0,1,1,1],[0,.5,.8,.5],[0,0,1,0]],
    [[0,0,0,1],[0,1,1,1],[1,1,1,0],[0,0,1,0]],
    [[.16,.77,.67,1],[.67,1,.67,0],[.14,0,1,0]],
  ]
  for(const [i,strokes] of letters.entries()) for(const [a,b,c,d] of strokes) {
    const dx=(c-a)*.105,dy=(d-b)*.16
    label(-.5+i*.166+(i>=4 ? .067 : 0)+(a+c)*.0525,(b+d-1)*.08,
      Math.hypot(dx,dy)+.021,.031,0x090f18,2.567,Math.atan2(dy,dx))
  }
  for(const sign of [-1,1]) {
    label(sign*.641,0,.025,.238,nickel,2.568)
    label(sign*.702,0,.028,.028,seam,2.568)
  }

  // Bonded edges follow the tapered ceramic nose. The contour samples the
  // original twelve-sided cross section, leaving the central orange spine clear.
  function nose(t,i) {
    const angle=i*Math.PI/6
    return [s*(.38+.37*t)*Math.cos(angle),-.10+.06*t+(.19+.22*t)*Math.sin(angle),-3.12+1.67*t]
  }
  for(const t of [.08,.38,.71,.96]) for(let j=0;j<3;j++) {
    rail(0x778492,nose(t,j),nose(t,j+1),.014)
  }
  for(const j of [0,1]) rail(0x8393a4,nose(0,j),nose(1,j),.016)
  block(orange,s*2.762,.059,.544,.154,.022,1.648)
  block(gasket,s*2.634,.056,.544,.025,.017,1.648)
  for(const z of [.09,.75,1.21]) {
    block(0x8393a4,s*2.562,.056,z,.176,.017,.016)
    block(seam,s*2.57,.069,z+.054,.043,.018,.038)
  }
}

// A single additive pass over all four collars. Depth testing keeps the flare
// behind the body on side views. No per-nozzle lights affect the rest of the map.
function engineGlow(jets) {
  const pads=jets.map(jet=>new T.PlaneGeometry(2.25,2.25).translate(
    jet.position.x,jet.position.y,jet.position.z+.085))
  const mesh=new T.Mesh(mergeGeometries(pads),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,
    uniforms:{power:{value:0},boost:{value:0}},
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      uniform float power,boost;
      void main(){
        float d=length(coord);
        float halo=pow(max(0.,1.-d),3.)+.38*exp(-38.*d*d);
        float flare=exp(-62.*abs(coord.y))*max(0.,1.-abs(coord.x));
        vec3 color=mix(vec3(.15,.65,1.),vec3(.53,.67,1.),boost);
        gl_FragColor=vec4(color,power*(halo+.45*flare));
        #include <colorspace_fragment>
      }`
  }))
  for(const p of pads) p.dispose()
  mesh.name='engine-glow'
  return mesh
}

export function addAirframeDetail(craft,index) {
  const bank=craft.root.getObjectByName('bank')
  const lid=craft.root.getObjectByName('canopy')
  const jets=bank?.children.filter(o=>o.name==='exhaust')
  if(!Number.isInteger(index) || !kits[index]) throw new RangeError('Unknown airframe kit')
  if(!lid || jets?.length!==4 || bank.getObjectByName('airframe-skin'))
    throw new Error('Expected an unmodified four-engine craft')
  const [enamel,accent,height,rake,cant]=kits[index]
  const center=lid.position.x
  const tools=tooling()
  const {part,block,rail,panel,ring,build}=tools
  for(const jet of jets) {
    const {x,y,z}=jet.position
    const outer=Math.abs(x-center)>1
    const r=outer ? (index===0 ? .437 : index===5 && x>0 ? .454 : .35) : .407
    // Serrated expansion bell, split heat shield and copper retaining band.
    ring(gasket,x,y,z-.34,r*1.17,.073,.44)
    ring(copper,x,y,z-.54,r*1.23,.063,.095)
    ring(nickel,x,y,z-.075,r*1.16,.043,.054)
    for(let j=0;j<12;j++) {
      const a=tau*(j+.5)/12
      const dx=Math.cos(a)*r*1.17, dy=Math.sin(a)*r*1.17
      block(j%3===0 ? nickel : steel,x+dx,y+dy,z-.30,.036,r*.45,.32,a)
      block(seam,x+dx,y+dy,z-.39,.041,r*.46,.025,a)
    }
  }

  for(const s of [-1,1]) {
    const x=jets.find(jet=>(jet.position.x-center)*s>1).position.x
    const r=index===0 ? .52 : index===5 && s>0 ? .54 : .416
    const tipY=.19+r
    // Raised maintenance hatches, inset radiator slots and quick-release dogs.
    block(seam,x,tipY,-.02,.48,.065,.82)
    block(enamel,x,tipY+.048,-.02,.42,.044,.72)
    for(let i=0;i<4;i++) block(gasket,x,tipY+.075,-.245+i*.14,.26,.018,.063)
    for(const sign of [-1,1]) {
      block(steel,x+sign*.184,tipY+.082,-.025,.025,.024,.66)
      for(const z of [-.27,.24]) block(copper,x+sign*.18,tipY+.1,z,.052,.04,.084)
    }
    const side=x+s*r
    block(seam,side,.19,.57,.059,.335,1.66)
    block(enamel,side+s*.033,.19,.57,.036,.235,1.55)
    if(index===0) kiteMarkings(tools,s,accent)
    else for(let i=0;i<3;i++) block(accent,side+s*.057,.19,1.14-i*.13,.025,.24,.062)
    // A low auxiliary chine and double rail under each wing.
    const edge=x+s*.76
    panel(seam,[[x,-1.04],[edge,-.53],[edge,1.17],[x,1.69]],-.31,.105)
    panel(enamel,[[x,-.99],[edge,-.48],[edge,.61],[x,1.05]],-.198,.045)
    block(accent,edge,-.193,.365,.058,.071,1.56)
    for(const sign of [-1,1]) {
      const railX=x+s*.33+sign*.113
      block(gasket,railX,-.392,.59,.195,.193,2.18)
      block(steel,railX,-.385,1.59,.206,.206,.105)
      block(seam,railX,-.39,1.7,.154,.154,.14)
      block(nickel,railX,-.39,1.775,.088,.088,.02)
    }

    // Split tail blades straddle the existing vertical stabilisers. Each kit
    // changes the outline in profile and from behind; OFFSET keeps a short right fin.
    const h=height*(index===5 ? s>0 ? .62 : 1.25 : 1)
    const base=x-s*.31
    const dx=s*Math.sin(cant), dy=Math.cos(cant)
    const blade=(color,from,to,width,depth)=>{
      const leading=t=>-.65+t*(.65+rake)
      const trailing=t=>.74+t*(rake-.31)
      const path=new T.Shape([
        new T.Vector2(from*h,-leading(from)-width),new T.Vector2(to*h,-leading(to)-width),
        new T.Vector2(to*h,-trailing(to)+width),new T.Vector2(from*h,-trailing(from)+width),
      ])
      part(new T.ExtrudeGeometry(path,{depth,bevelEnabled:false}).translate(0,0,-depth/2)
        .rotateX(-Math.PI/2).rotateZ(Math.PI/2-s*cant).translate(base,.39,1.54),color)
    }
    blade(seam,0,1,0,.116)
    blade(enamel,.07,.78,.069,.135)
    blade(accent,.82,.94,.03,.14)
    rail(steel,[base,.39,2.28],[base+dx*h,.39+dy*h,1.97+rake],.06)
    // Shoulder struts run down the fuselage, framing the rear service grille.
    const X=(d)=>center+s*d
    rail(gasket,[X(.66),.36,-1.1],[X(.96),.37,1.35],.137,.117)
    rail(enamel,[X(.66),.407,-1.1],[X(.96),.42,1.35],.116,.071)
    rail(steel,[X(.95),.38,1.35],[X(.71),.31,2.32],.095)
    rail(copper,[X(.47),.59,.65],[X(.47),.512,1.93],.061)
    rail(steel,[X(.48),.51,1.89],[X(.8),.24,2.29],.056)
    for(let i=0;i<3;i++) block(steel,X(.47),.589-i*.029,.84+i*.39,.093,.068,.059)
    // Taper the bright forward armour away from the canopy sill.
    rail(enamel,[X(.55),.335,-1.53],[X(.235),.08,-3.14],.134,.073)
    rail(seam,[X(.59),.28,-1.51],[X(.248),.026,-3.12],.134,.053)
  }
  block(gasket,center,.52,1.26,.9,.12,1.12)
  for(let i=0;i<7;i++) {
    block(seam,center,.622, .79+i*.148,.86,.042,.108)
    block(i%3 ? steel : accent,center,.65,.81+i*.148,.81,.03,.044)
  }
  block(enamel,center,.493,2.023,.69,.083,.24)
  const skin=build('airframe-skin')

  // All of the following coordinates are relative to the canopy hinge.
  for(const s of [-1,1]) {
    block(seam,s*.594,.033,-1.06,.062,.082,1.96)
    block(steel,s*.596,.07,-1.06,.049,.029,1.91)
    block(accent,s*.602,.09,-.267,.06,.045,.21)
  }
  for(const z of [-1.76,-.47]) {
    const r=.596*Math.sqrt(1-((z+1.06)/1.252)**2)
    part(new T.TorusGeometry(r,.042,6,24,Math.PI).translate(0,.007,z),seam)
    part(new T.TorusGeometry(r+.035,.014,5,24,Math.PI).translate(0,.007,z),steel)
  }
  const frame=build('cockpit-frame')
  const glass=visor(index===0), glow=engineGlow(jets)
  const removeCoating=index===0 ? kiteCoating(bank) : null
  bank.add(skin,glow)
  lid.add(frame,glass)
  // Use the same factory paint on every detailed KITE before equipment is installed.
  if(index===0)applySkin(craft)
  let disposed=false
  function update(state={},time=state.elapsed??0) {
    const u=glow.material.uniforms
    const thrust=T.MathUtils.clamp((state.speed??0)/320,0,1)
    u.boost.value=state.boosting ? 1 : 0
    u.power.value=.16+(.61*thrust+.45*u.boost.value)*(1+.045*Math.sin(43*time))
  }
  function dispose() {
    if(disposed) return
    disposed=true
    removeCoating?.()
    for(const mesh of [skin,frame,glass,glow]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
  update()
  return {update,dispose}
}
