import * as T from 'three'

const smooth = T.MathUtils.smoothstep

// A static, cross-sectioned valley. Only the backdrop descends as the pilot
// leaves the atmosphere. Gate, obstacle and pilot world coordinates stay fixed.
function valley(gates) {
  const xyz=[], rgb=[], uv=[]
  let seed=858
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const light=new T.Vector3(.52,.72,-.46).normalize()
  const ab=new T.Vector3(), ac=new T.Vector3(), color=new T.Color()
  function face(a,b,c,tint) {
    const n=ab.subVectors(b,a).cross(ac.subVectors(c,a)).normalize()
    if(n.y<0) n.negate()
    color.setHex(tint).multiplyScalar(.42+.72*Math.max(0,n.dot(light))+.11*random())
    for(const v of [a,b,c]) {
      xyz.push(v.x,v.y,v.z)
      uv.push((v.x+.28*v.y)/19,(v.z+.5*v.y)/19)
      rgb.push(color.r,color.g,color.b)
    }
  }
  const palette=[0xd77a4b,0xe6945e,0xd47a4b,0xf4ad70,0xb36042,0x703339,
    0xa55540,0xe79760,0x884437,0xb45638,0xffae72,0xb25b43,0x9a5049,0xc97751]
  for(const sign of [-1,1]) {
    let last
    for(let depth=-96;depth<=1968;depth+=12) {
      const i=gates.findIndex(g=>-g.z>=depth)
      const a=gates[i-1] || {x:0,z:0}, b=gates[i]
      const center=T.MathUtils.lerp(a.x,b.x,Math.max(0,(depth+a.z)/(a.z-b.z)))
      const base=-2.6-24*smooth(depth,0,350)
      const t=depth*.014+sign*2
      const shoulder=43+5*Math.sin(t)+3*random()
      const peak=40+16*Math.cos(1.64*t)+8*Math.sin(4*t)+7*random()
      const dune=1.8*Math.sin(4*t)+1.1*Math.cos(2.3*t)
      const section=[
        [0,0],[7,.34*Math.sin(t*4)],[15,.65+dune*.28],[24,1+dune*.7],
        [34,3+dune],[shoulder,1.2],[shoulder+6,peak*.26],[shoulder+8,peak*.48],
        [shoulder+13,peak*.49],[shoulder+14,peak*.58],[shoulder+17,peak],
        [shoulder+29,peak*1.04],[108,peak*.43],[202,peak*1.42],[550,-30]
      ].map(([x,y])=>new T.Vector3(center+x*sign,base+y,-depth))
      if(last) for(let j=0;j<palette.length;j++) {
        face(last[j],section[j],section[j+1],palette[j])
        face(last[j],section[j+1],last[j+1],palette[j])
      }
      last=section
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  // Tile wind-cut sand ripples in world space. Mipmaps suppress shimmer at speed.
  const size=128, pixels=new Uint8Array(size*size*4)
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const u=i*2*Math.PI/size, v=j*2*Math.PI/size
    const crest=Math.cos(12*v+3*u+1.4*Math.sin(2*u-v)+.8*Math.cos(3*v+u))
    const value=192+38*random()+22*crest+11*Math.sin(2*v-u)
    pixels.set([value,value,value,255],4*(j*size+i))
  }
  const map=new T.DataTexture(pixels,size,size)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  const material=new T.MeshBasicMaterial({map,vertexColors:true,side:T.DoubleSide,
    transparent:true,forceSinglePass:true,fog:false})
  const floor=new T.Mesh(geometry,material)
  floor.name='ascent-valley'
  floor.renderOrder=-8
  return floor
}

function atmosphere() {
  const sky=new T.Mesh(new T.SphereGeometry(1250,40,20),new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.BackSide,
    uniforms:{density:{value:1}},
    vertexShader:`
      varying vec3 ray;
      void main() {
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform float density;
      void main() {
        vec3 dir=normalize(ray);
        float horizon=exp(-abs(dir.y+.012)*7.);
        float radius=length(dir-normalize(vec3(.19,.102,-1.)));
        float glow=.012/(radius*radius+.004);
        vec3 air=mix(vec3(.20,.064,.10),vec3(1.1,.42,.17),horizon);
        air+=vec3(1.,.69,.35)*(glow+3.*(1.-smoothstep(.022,.024,radius)));
        gl_FragColor=vec4(air,density*min(.97,.24+.66*horizon+glow*.29));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  sky.name='ascent-haze'
  sky.renderOrder=-9
  return sky
}

// Radial dust puffs stay close to the exhaust. Use race time, including during
// pause and replay, to avoid a second clock or any per-frame particle allocations.
function dustCloud() {
  const geometry=new T.BufferGeometry()
  const coords=new T.Float32BufferAttribute(new Float32Array(72*3),3)
  coords.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',coords)
  const dust=new T.Points(geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{strength:{value:0}},
    vertexShader:`
      varying float fade;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        fade=1.-smoothstep(1.5,8.,position.z);
        gl_PointSize=clamp((230.+22.*position.z)/max(1.,-p.z),1.,115.);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform float strength;
      varying float fade;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        gl_FragColor=vec4(1.,.47,.19,.26*strength*fade*(1.-smoothstep(0.,1.,dot(q,q))));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  dust.name='ascent-exhaust'
  dust.frustumCulled=false
  return dust
}

export function createAscent(scene,race) {
  if(race.distance!==5160) return {update(){},dispose(){}}
  const root=new T.Group()
  root.name='ascent'
  const ground=valley(race.gates), sky=atmosphere(), dust=dustCloud()
  root.add(ground,sky,dust)
  scene.add(root)
  function update(r) {
    const s=r.ship, d=Math.max(0,-s.z)
    root.visible=r.distance===5160 && d<1200
    if(!root.visible) return
    const lift=7*smooth(d,0,160)+185*smooth(d,280,1200)
    ground.position.y=-lift
    ground.material.opacity=1-smooth(d,770,1200)
    sky.position.copy(s)
    sky.material.uniforms.density.value=1-smooth(d,140,1090)
    dust.visible=d<94 && s.speed>0
    if(!dust.visible) return
    dust.position.set(s.x,-1.55-lift,s.z)
    dust.rotation.y=-s.bearing
    dust.material.uniforms.strength.value=smooth(s.speed,0,20)*(1-smooth(d,15,94))
    const points=dust.geometry.attributes.position
    for(let i=0;i<points.count;i++) {
      const age=(i*.618034+r.elapsed*(1.5+.14*(i%5)))%1
      const side=(i%2?1:-1)*(.55+age*(2.1+i%6*.59))
      points.setXYZ(i,side,age*(.45+1.08*Math.sin(i*5.4)),1.5+age*6.5)
    }
    points.needsUpdate=true
  }
  update(race)
  return {update,dispose(){
    root.removeFromParent()
    for(const item of root.children) {
      item.geometry.dispose()
      item.material.map?.dispose()
      item.material.dispose()
    }
    root.clear()
  }}
}
