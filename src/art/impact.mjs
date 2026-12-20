import * as T from 'three'
import {random} from '../planet/terrain.mjs'
import {deposits} from '../surface/economy.mjs'

// Local XZ about KITE's pad. The rear shoes are at (±1.47, 1.56),
// the exhausts at (±1.17, 3.93). The ruptured nacelle in lander.mjs is +X.
const pad=144, shoe=1.47, jet=1.17, hotSpot=4.72
const smooth=T.MathUtils.smoothstep
const angle=z=>(z-1.56)*.128
const axis=z=>5.25*(1-Math.cos(angle(z)))
// Widen each X scanline by the local tangent length to keep the ruts parallel.
const span=z=>Math.hypot(1,5.25*.128*Math.sin(angle(z)))
const contact=z=>smooth(z,1.1,1.6)*(1-smooth(z,19,27.8))
const veins=deposits.map(r=>({x:r.x-pad,z:r.z-pad}))
  .filter(p=>p.z>0&&p.z<29&&Math.abs(p.x-axis(p.z))<5)

function clear(x,z,margin=0) {
  return veins.every(p=>(p.x-x)**2+(p.z-z)**2>(1+margin)**2)
}

// Bake at 32 texels/m. Use the same metre grid and triangle diagonal as
// scenery, so even the narrow scored edges stay flush on the far slope.
function imprint(floor,rng) {
  const w=18*32,h=28*32, pixels=new Uint8Array(w*h*4)
  for(let j=0;j<h;j++){
    const z=(j+.5)/32, cx=axis(z), width=span(z), pressure=contact(z)
    const nearby=veins.filter(p=>Math.abs(p.z-z)<1.52)
    const rattle=.014*Math.sin(22*z)+.024*Math.sin(3*z)+.012*(rng()-.5)
    const bite=.84+.1*Math.cos(z*2.5)+.06*Math.sin(z*9)
    const start=Math.floor((cx+4-3*width)*32), end=Math.ceil((cx+4+3*width)*32)
    for(let i=start;i<end;i++){
      const x=(i+.5)/32-4, u=(x-cx)/width
      const grit=rng()-.5
      const waviness=.08*Math.sin(11*x+2*z)+.052*Math.sin(16*z-5*x)
      let mask=pressure
      for(const p of nearby)mask*=smooth((x-p.x)**2+(z-p.z)**2,.8,1.57+.51*grit+3.1*waviness)
      if(!mask)continue
      const d=Math.abs(u+rattle)-shoe
      const edge=Math.abs(d)+.095*grit+.36*waviness
      const rut=1-smooth(edge,.17,.34)
      const scratches=.15*Math.cos(d*52)+.08*Math.sin(d*113+z)
      const shoulder=1-smooth(edge,.27,.62+waviness)
      const wash=1-smooth(Math.abs(u)+grit*.27,.17,2.39+waviness)
      // Twin fans of soot, with a wider, hotter plume under the damaged jet.
      const hot=x>0
      const dx=(Math.abs(x)-jet)/(hot?1.02:.7)
      const dz=(z-(hot?hotSpot:4.25))/(hot?2.48:1.72)
      const burn=1-smooth(dx*dx+dz*dz+waviness+grit*.24,.13,1.18)
      const depth=mask*Math.min(.96,.24*wash+.33*shoulder+rut*(.47+scratches)+burn*.84)
      const dark=Math.min(1,burn+.62*rut)
      const fleck=1+.31*grit+.06*Math.cos(u*89)
      const k=((h-1-j)*w+i)*4
      pixels[k]=(143-107*dark)*fleck
      pixels[k+1]=(65-37*dark)*fleck
      pixels[k+2]=(45-14*dark)*fleck
      pixels[k+3]=255*Math.min(1,depth*(1+grit*.22)*(burn+(1-burn)*bite))
    }
  }
  const map=new T.DataTexture(pixels,w,h)
  map.colorSpace=T.SRGBColorSpace
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  const grid=new T.PlaneGeometry(18,28,18,28).rotateX(-Math.PI/2).translate(5,0,14)
  const p=grid.attributes.position
  for(let i=0;i<p.count;i++)p.setY(i,floor(p.getX(i),p.getZ(i))+.003)
  grid.computeVertexNormals()
  const mesh=new T.Mesh(grid,new T.MeshStandardMaterial({
    map,flatShading:true,roughness:1,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetUnits:-1,alphaTest:.004
  }))
  mesh.name='KITE · skid and exhaust stains'
  mesh.receiveShadow=true
  mesh.renderOrder=-2
  return mesh
}

// One buffer per finish, including all the scattered chips.
function batch(name,material) {
  const xyz=[],rgba=[],color=new T.Color()
  function tri(a,b,c,tint) {
    // Keep both banks facing up without a second render pass.
    if((b[2]-a[2])*(c[0]-a[0])<(b[0]-a[0])*(c[2]-a[2]))[b,c]=[c,b]
    color.setHex(tint)
    for(const [x,y,z,alpha=1] of [a,b,c]){
      xyz.push(x,y,z)
      rgba.push(color.r,color.g,color.b,alpha)
    }
  }
  function finish() {
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    g.setAttribute('color',new T.Float32BufferAttribute(rgba,4))
    g.computeVertexNormals()
    const mesh=new T.Mesh(g,material)
    mesh.name=name
    return mesh
  }
  return {tri,finish}
}

function ejecta(root,point,rng) {
  const sand=batch('KITE · displaced regolith',new T.MeshStandardMaterial({
    vertexColors:true,flatShading:true,roughness:1
  }))
  const enamel=batch('KITE · torn fairing',new T.MeshStandardMaterial({
    vertexColors:true,flatShading:true,roughness:.49,metalness:.28
  }))
  for(const side of [-1,1]){
    // A steep cut facing the runner and a long, broken apron on its outside.
    let previous
    // Leave the back edge of the fully deployed shoe (Z=2.04) clear.
    for(let z=2.11;z<27;z+=.11+.17*rng()){
      const x=axis(z)+side*(shoe+.37+.09*rng())*span(z)
      if(!clear(x,z,.64)){previous=null;continue}
      const load=contact(z)*(.54+.46*Math.cos(z*1.74+side)**2)
      const h=(.023+.136*rng())*load
      const a=point(x-side*.19,z,-.008), b=point(x,z,h)
      const c=point(x+side*(.17+.33*rng()),z,-.009)
      if(previous){
        const [u,v,w]=previous
        sand.tri(u,v,a,0x7e392c)
        sand.tri(a,v,b,0x9d4731)
        sand.tri(v,w,b,rng()<.32?0xffad67:0xef9658)
        sand.tri(b,w,c,rng()<.5?0xde8046:0xed9250)
      }
      previous=[a,b,c]
    }
    for(let i=0;i<440;i++){
      const z=2.26+24*rng()**1.5
      const x=axis(z)+side*(shoe+.25+1.38*rng()**2)*span(z)
      const size=(.017+.113*rng()**3)*contact(z)
      if(!clear(x,z,.26))continue
      const yaw=rng()*Math.PI*2, dx=size*Math.cos(yaw), dz=size*Math.sin(yaw)
      const a=point(x-dx,z-dz,-.004), b=point(x+dx*.7+dz,z+dz*.7-dx,-.004)
      const c=point(x+dx*.3-dz*1.4,z+dz*.3+dx*1.4,-.004), d=point(x,z,size*(.5+rng()*.58))
      sand.tri(a,b,d,0xd57240)
      sand.tri(b,c,d,0x9c4933)
      sand.tri(c,a,d,rng()<.4?0xffb06d:0xe89254)
    }
  }

  // Bent sheet, with a sliver of exposed alloy along the torn edge.
  function flake(x,z,yaw,s,paint) {
    if(!clear(x,z,s))return
    const dx=s*Math.cos(yaw), dz=s*Math.sin(yaw)
    const tip=point(x+dx,z+dz,.33*s), tail=point(x-dx,z-dz,-.005)
    const fold=point(x-.57*dz,z+.57*dx,.085*s)
    const rim=point(x-.65*dz,z+.65*dx,.19*s)
    const back=point(x+.46*dz,z-.46*dx,.07*s)
    enamel.tri(tip,fold,tail,paint)
    enamel.tri(tip,tail,back,0x384459)
    enamel.tri(tip,rim,fold,0xadb8bc)
    enamel.tri(tail,rim,fold,0x819399)
  }
  flake(-1.92,5.54,-.27,.28,0xf9ecdd)
  flake(-1.72,5.74,-.86,.13,0xf05319)
  flake(.18,4.23,.82,.25,0xf05319)
  flake(.34,4.15,.55,.14,0xfff5de)
  for(let i=0;i<52;i++){
    const z=3.5+19*rng()**2, side=rng()<.72?1:-1
    const x=axis(z)+side*(.59+2.7*rng())*span(z)
    flake(x,z,rng()*Math.PI,.05+.19*rng()**2,[0xe6ded1,0xf05319,0x687a91,0x293245][i%4])
  }
  const banks=sand.finish(), chips=enamel.finish()
  banks.receiveShadow=chips.receiveShadow=true
  banks.castShadow=true
  root.add(banks,chips)
}

function afterglow(point,rng) {
  const heat=batch('KITE · cooling slag',new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false
  }))
  for(let i=0;i<32;i++){
    const x=jet+(rng()-.5)*.86,z=hotSpot+(rng()-.5)*2.17
    const r=.05+.17*rng()
    const core=point(x,z,.011,.67)
    let last=point(x+r,z,.008,0)
    for(let j=1;j<=8;j++){
      const a=j*Math.PI/4
      const next=point(x+r*Math.cos(a),z+r*1.54*Math.sin(a),.008,0)
      heat.tri(core,last,next,0xef2903)
      last=next
    }
    const tip=point(x+.034,z+r*.81,.012,.1)
    heat.tri(core,tip,point(x-.021,z-.03,.013),i%3?0xff7518:0xffce69)
  }
  const mesh=heat.finish()
  mesh.renderOrder=-1
  return mesh
}

// A low wisp behind the nozzle, separate from the tall smoke on the hull.
function smoke() {
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,fog:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),clock:{value:0}},
    vertexShader:`
      #include <fog_pars_vertex>
      uniform float clock;
      varying vec2 uvSmoke;
      varying float fade;
      void main(){
        float seed=float(gl_InstanceID);
        float age=fract(.49*clock+seed/9.);
        float curl=seed*17.3+age*4.;
        vec3 rise=vec3(.47*age+.115*sin(curl),.082+.77*age,.39*age+.27*cos(curl));
        vec4 mvPosition=modelViewMatrix*vec4(rise,1.);
        mvPosition.xy+=position.xy*vec2(.25+.65*age,.32+.52*age);
        uvSmoke=position.xy*2.;
        fade=.16*smoothstep(0.,.15,age)*(1.-age)*smoothstep(.3,1.8,-mvPosition.z);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      varying vec2 uvSmoke;
      varying float fade;
      void main(){
        float density=max(0.,1.-dot(uvSmoke,uvSmoke));
        gl_FragColor=vec4(.048,.037,.042,fade*density*density);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  })
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(),material,9)
  mesh.name='KITE · ground smoke'
  mesh.boundingSphere=new T.Sphere(new T.Vector3(.25,.48,.25),1.4)
  return mesh
}

export function createImpact(scene,ground) {
  const rng=random(ground.seed+1031)
  const floor=(x,z)=>ground.height(pad+x,pad+z)
  const point=(x,z,lift,alpha=1)=>[x,floor(x,z)+lift,z,alpha]
  const root=new T.Group()
  root.name='KITE · impact'
  root.position.set(pad,0,pad)
  root.visible=false
  root.add(imprint(floor,rng))
  ejecta(root,point,rng)
  const glow=afterglow(point,rng), ash=smoke()
  ash.position.set(jet,floor(jet,hotSpot),hotSpot)
  root.add(glow,ash)
  scene.add(root)

  function update(height,time,repaired) {
    root.visible=height<=0
    glow.visible=ash.visible=root.visible&&!repaired
    if(!glow.visible)return
    glow.material.opacity=.72+.13*Math.sin(6*time)+.08*Math.sin(13.3*time)
    ash.material.uniforms.clock.value=time
  }
  function dispose() {
    root.removeFromParent()
    for(const mesh of root.children){
      mesh.material.map?.dispose()
      mesh.material.dispose()
      mesh.geometry.dispose()
      if(mesh.isInstancedMesh)mesh.dispose()
    }
    root.clear()
  }
  return {update,dispose}
}
