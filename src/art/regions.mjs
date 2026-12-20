import * as T from 'three'
import {delta, random} from '../planet/terrain.mjs'
import {regions} from '../surface/regions.mjs'

const {sin,cos,hypot,PI} = Math
const {smoothstep} = T.MathUtils

// Mineral stains share the metre grid and diagonals of the underlying rock.
// Leave some of the lit regolith, shadows and grain visible even in the core.
function strata({id,radius:r},height,rng) {
  const geo = new T.PlaneGeometry(2*r,2*r,2*r,2*r).rotateX(-PI/2)
  const pos = geo.attributes.position
  const colors = new T.BufferAttribute(new Float32Array(pos.count*4),4)
  const tint = new T.Color()
  for (let i=0;i<pos.count;i++) {
    const x = Math.round(pos.getX(i)), z = Math.round(pos.getZ(i))
    const y = height(x,z), d = hypot(x,z)
    pos.setXYZ(i,x,y,z)
    const ripple = sin(x*.61+z*.26)+.5*sin(z*.97-x*.42)
    const edge = 1-smoothstep(d+.6*ripple,r-5,r)
    let opacity
    if (id==='iron') {
      const band = sin((d+.42*ripple)*1.74+y*.51)
      const ray = sin(13*Math.atan2(z,x)+ripple)
      tint.set(band>.6?0xff7134:ray>.54?0x9e3925:0x422630)
      opacity = .44+.21*band*band+.13*ray
    } else if (id==='float') {
      const seam = sin(y*2.9+.5*ripple+x*.38-z*.23)
      tint.set(seam>.8?0xc5abf7:0x534069)
      opacity = .29+.24*seam*seam
    } else if (id==='wind') {
      const crest = sin(z*1.53+x*.24+1.7*sin(.38*x+.12*z)+ripple*.4)
      tint.set(crest>.52?0xffdf96:0xde782e)
      opacity = .34+.19*crest
    } else {
      const frost = sin(y*2+x*.32-z*.47+ripple)+rng()*.8
      tint.set(frost>.26?0xd9faff:0x6a96c3)
      opacity = .49+.13*frost
    }
    colors.setXYZW(i,tint.r,tint.g,tint.b,edge*opacity*(.78+.22*rng()))
  }
  geo.setAttribute('color',colors)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo,new T.MeshLambertMaterial({
    vertexColors:true, transparent:true, depthWrite:false, flatShading:true,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1
  }))
  mesh.renderOrder = -3
  mesh.receiveShadow = true
  return mesh
}

// A broken cap, a narrow seam and a darker tapered foot, cut from one prism.
function outcrops({id,radius:r},height,rng) {
  const floating = id==='float', frost = id==='aurora'
  const geo = new T.CylinderGeometry(1,1,1,6,3)
  const pos = geo.attributes.position, shades = []
  const radii = [.83,1,.91,frost ? .09 : .43]
  const levels = [.5,.31,.16,-.5], light = [1,.75,.39,.22]
  for (let i=0;i<pos.count;i++) {
    const k = Math.round(1.5-3*pos.getY(i))
    const x = pos.getX(i), z = pos.getZ(i)
    const s = radii[k]*(1+.11*sin(5*x+2*z))
    pos.setXYZ(i,x*s,levels[k]+x*.1-z*.055,z*s)
    const l = frost ? .5+.16*k : light[k]
    shades.push(l,l,l)
  }
  if (frost) geo.rotateX(PI)
  geo.setAttribute('color',new T.Float32BufferAttribute(shades,3))
  geo.computeVertexNormals()
  const count = floating ? 72 : 168
  const mesh = new T.InstancedMesh(geo,new T.MeshLambertMaterial({
    vertexColors:true,flatShading:true,transparent:true
  }),count)
  mesh.renderOrder = -2
  mesh.receiveShadow = true
  const pose = new T.Object3D(), tint = new T.Color()
  const baseY = []
  for (let i=0;i<count;i++) {
    // Interleave the large islands around the shelf. The low preset retains
    // one complete set of six silhouettes, including the northern approach.
    const island = floating && i%6===0
    const a = island ? i*PI/18+(i>=count/2 ? PI/6 : 0)+rng()*.21 : i*2.4+rng()*.43
    let d = Math.sqrt(rng())*(r-2)
    if (island) d = r*(.66+rng()*.19)
    if (id==='iron') d = (i%3 ? .78 : .43)*r+rng()*2.8-1.4
    const x = cos(a)*d, z = sin(a)*d
    const size = .08+rng()**3*.49
    let w = size, h = size, depth = size, yaw = a, lift = 0
    if (floating) {
      w = island ? 1.1+rng()*1.55 : .09+rng()**2*.54
      h = w*(.6+rng()*.83)
      depth = w*(.53+rng()*.53)
      // Leave headroom for the rover camera on the eastern approach.
      const floor = 2.4+2.1*smoothstep(x,r*.48,r*.67)
      lift = island ? 4.1+1.6*rng()+.74*w : floor+(7.4-floor)*rng()+w
      tint.set(i%3 ? 0xb295ba : 0x77618a)
    } else if (id==='wind') {
      w *= 2.3
      h *= .42
      yaw = .12
      tint.set(i%3 ? 0xe49b5a : 0xc46d3c)
    } else if (frost) {
      h *= d>r*.61 ? 3.8 : 1.25
      w *= .65
      tint.set(i%3 ? 0x98d6ea : 0xd3f7ff)
    } else {
      depth *= 1.75
      h *= 1.35
      tint.set(i%4 ? 0x6e4240 : 0xff7939)
    }
    pose.position.set(x,height(x,z)+lift+h*.11,z)
    pose.scale.set(w,h,depth)
    pose.rotation.set(.23*sin(a),yaw,.25*cos(a))
    pose.updateMatrix()
    mesh.setMatrixAt(i,pose.matrix)
    mesh.setColorAt(i,tint.multiplyScalar(.7+.38*rng()))
    if (floating) baseY.push(pose.position.y)
  }
  // Compute the full bounds before low quality changes the visible count.
  mesh.computeBoundingSphere()
  if (floating) {
    mesh.castShadow = true
    mesh.boundingSphere.radius += .32
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  }
  function update(time,low) {
    mesh.count = low ? count/2 : count
    if (!floating) return
    for (let i=0;i<mesh.count;i++) {
      mesh.instanceMatrix.array[i*16+13] = baseY[i]+.32*sin(time*.61+2.4*i)
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  return {mesh,update}
}

// The same quad shader carries falling cinders, rising dust and blowing sand.
// Origins and sizes stay fixed in the instance buffer throughout the journey.
function currents({id,radius:r,color},height,rng,clock) {
  const wind = id==='wind'
  const flow = {iron:[.8,-4,.3],float:[.6,6,-.7],wind:[17,.24,-2],aurora:[2,4,1]}
  const material = new T.ShaderMaterial({
    uniforms:{clock, tint:{value:new T.Color(color)}, opacity:{value:0},
      travel:{value:new T.Vector3(...flow[id])}},
    transparent:true, depthWrite:false, blending:T.AdditiveBlending, side:T.DoubleSide,
    vertexShader:`
      uniform vec3 travel;
      uniform float clock, opacity;
      varying vec2 offset;
      varying float alpha;
      void main() {
        float seed = float(gl_InstanceID);
        float phase = fract(seed*.618+clock*(.21+.25*fract(seed*.373)));
        vec3 p = instanceMatrix[3].xyz+travel*(phase-.5);
        p.y += .29*sin(phase*6.28+seed);
        vec4 view = modelViewMatrix*vec4(p,1.);
        view.xyz += mat3(modelViewMatrix)*normalize(travel)*position.x*instanceMatrix[0].x;
        view.xy += vec2(position.x*.04,position.y*instanceMatrix[1].y);
        offset = position.xy;
        alpha = opacity*phase*(1.-phase)*4.*instanceMatrix[2].z
          *smoothstep(0.,2.,-view.z)*(1.-smoothstep(19.,45.,-view.z));
        gl_Position = projectionMatrix*view;
      }`,
    fragmentShader:`
      uniform vec3 tint;
      varying vec2 offset;
      varying float alpha;
      void main() {
        float f = max(0.,1.-dot(offset,offset));
        gl_FragColor = vec4(tint,alpha*f*f);
        #include <colorspace_fragment>
      }`
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(2,2),material,240)
  const matrix = new T.Matrix4()
  for (let i=0;i<mesh.count;i++) {
    const a = rng()*PI*2, d = Math.sqrt(rng())*(r-(wind?6:2))
    const x = d*cos(a), z = d*sin(a)
    const y = height(x,z)+(wind ? .28+rng()**2*5 : 2.6+rng()*5)
    if (wind) matrix.makeScale(.28+2*rng(),.025+rng()**4*.35,.18+rng()*.18)
    else matrix.makeScale(.001,.03+.11*rng(),.38+.62*rng())
    mesh.setMatrixAt(i,matrix.setPosition(x,y,z))
  }
  mesh.frustumCulled = false
  return mesh
}

// A folded spiral gives the polar light a near and a far curtain. The mesh
// bends in world space so the two layers separate as the rover moves.
function aurora(clock) {
  const material = new T.ShaderMaterial({
    uniforms:{clock,opacity:{value:0}},
    transparent:true, depthWrite:false, side:T.DoubleSide, forceSinglePass:true,
    vertexShader:`
      uniform float clock;
      varying vec2 sheet;
      void main() {
        float a = uv.x*11.8;
        float bend = sin(3.*a+.19*clock)+.37*sin(9.*a-.28*clock);
        float r = 21.+15.*uv.x+3.4*bend+uv.y*2.;
        float y = 8.5+1.35*bend+uv.x*4.+uv.y*(13.+3.*sin(4.*a));
        vec3 p = vec3(r*cos(a), y, r*sin(a)+uv.y*3.);
        sheet = uv;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float clock,opacity;
      varying vec2 sheet;
      void main() {
        float x = sheet.x*11.8, h = sheet.y;
        float wave = x*28.+sin(x*7.+clock*.35)*2.3-clock*.4;
        float rays = .72+.18*sin(wave)+.1*sin(5.1*wave+.5*sin(wave));
        float body = smoothstep(0.,.16,h)*(1.-h)*(1.-h);
        float hem = smoothstep(.09,.15,h)*(1.-smoothstep(.15,.24,h));
        float ends = smoothstep(0.,.08,sheet.x)*(1.-smoothstep(.92,1.,sheet.x));
        vec3 col = mix(vec3(.05,1.,.59),vec3(.39,.22,1.),smoothstep(.12,.74,h));
        gl_FragColor = vec4(col,opacity*ends*rays*(body+.23*hem));
        #include <colorspace_fragment>
      }`
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(1,1,152,1),material)
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  return mesh
}

export function createRegions(scene,ground) {
  const clock = {value:0}
  const root = new T.Group()
  const areas = regions.map(area=>{
    const rng = random(ground.seed+area.x*101+area.z)
    const height = (x,z)=>ground.height(area.x+x,area.z+z)
    const group = new T.Group()
    group.name = area.name
    group.visible = false
    const stain = strata(area,height,rng)
    const rocks = outcrops(area,height,rng)
    const dust = currents(area,height,rng,clock)
    const lights = area.id==='aurora' ? aurora(clock) : null
    group.add(stain,rocks.mesh,dust)
    if (lights) group.add(lights)
    root.add(group)
    return {area,group,stain,rocks,dust,lights}
  })
  scene.add(root)

  function update(p,time,hour,low) {
    clock.value = time
    const day = smoothstep(sin((hour-6)*PI/12),-.2,.22)
    for (const {area,group,stain,rocks,dust,lights} of areas) {
      const dx = delta(area.x-p.x), dz = delta(area.z-p.z)
      const beyond = hypot(dx,dz)-area.radius
      const fade = 1-smoothstep(beyond,5,15)
      group.visible = fade>0
      if (!group.visible) continue
      group.position.set(p.x+dx,0,p.z+dz)
      stain.material.opacity = rocks.mesh.material.opacity = fade
      rocks.update(time,low)
      dust.count = low ? 80 : 240
      dust.material.uniforms.opacity.value = fade*(1-.36*day)
      if (lights) lights.material.uniforms.opacity.value = fade*(.96-.37*day)
    }
  }
  function dispose() {
    root.removeFromParent()
    root.traverse(o=>{
      if (!o.isMesh) return
      if (o.isInstancedMesh) o.dispose()
      o.geometry.dispose()
      o.material.dispose()
    })
  }
  return {update,dispose}
}
