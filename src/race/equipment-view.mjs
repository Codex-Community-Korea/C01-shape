import * as T from 'three'

const glow={transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending}
const barriers={ice:0x75dfff,reflect:0xffad42,pulse:0x98ffcf}
const weapons={laser:0x9b80ff,scatter:0xff7b32}
const point=p=>Number.isFinite(p?.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z)

// The long axis of each ribbon joins the actual shot endpoints. Expand it
// perpendicular to the sight line so the beam cannot turn edge-on in a bank.
function beamMaterial() {
  return new T.ShaderMaterial({
    ...glow,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{tint:{value:new T.Color()},age:{value:0},scatter:{value:0}},
    vertexShader:`
      varying vec2 ray;
      void main() {
        mat4 frame=modelViewMatrix*instanceMatrix;
        vec3 axis=frame[1].xyz;
        vec3 p=frame[3].xyz+axis*position.y;
        vec3 edge=cross(axis,frame[3].xyz);
        edge=dot(edge,edge)<1e-7?vec3(1.,0.,0.):normalize(edge);
        float width=length(frame[0].xyz)+min(2.,abs(p.z)*.004);
        p+=edge*position.x*width;
        ray=vec2(position.x,position.y+.5);
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 ray;
      uniform vec3 tint;
      uniform float age,scatter;
      void main(){
        float d=abs(ray.x);
        float pulse=exp(-abs(ray.y-age*3.)*12.);
        float core=1.-smoothstep(.035,.19+.09*pulse,d);
        float haze=exp(-d*4.2)*(1.-smoothstep(.72,1.,d));
        float tracer=mix(.72+.28*pulse,.12+.88*smoothstep(.16,.96,ray.y),scatter);
        float energy=(1.-smoothstep(.14,1.,age))*tracer;
        gl_FragColor=vec4(mix(tint,vec3(1.,.99,.92),core),energy*(core+.62*haze));
        #include <colorspace_fragment>
      }`
  })
}

// Per-face coordinates let the ice split along crystal boundaries. The
// reflector redirects its plates towards the nose; a pulse sweeps aft.
function barrierMesh() {
  const geo=new T.IcosahedronGeometry(1,2)
  const p=geo.attributes.position
  const local=new Float32Array(p.count*3), faces=new Float32Array(p.count*3)
  for(let i=0;i<p.count;i+=3) {
    const face=new T.Vector3()
    for(let k=i;k<i+3;k++)face.add(new T.Vector3().fromBufferAttribute(p,k))
    face.normalize()
    for(let k=i;k<i+3;k++) {
      local[3*k+k%3]=1
      face.toArray(faces,k*3)
    }
  }
  geo.setAttribute('corner',new T.BufferAttribute(local,3))
  geo.setAttribute('faceAxis',new T.BufferAttribute(faces,3))
  const material=new T.ShaderMaterial({
    ...glow,uniforms:{tint:{value:new T.Color()},age:{value:0},mode:{value:0}},
    vertexShader:`
      attribute vec3 corner,faceAxis;
      varying vec3 edge,surface;
      varying float rim;
      uniform float age,mode;
      void main(){
        edge=corner;
        surface=position;
        float phase=sin(dot(faceAxis,vec3(31.,49.,17.)));
        vec3 p=position;
        if(mode<.5) {
          p+=faceAxis*(.13+.10*phase)*age*age;
        } else if(mode<1.5) {
          p.z-=(.15+.07*phase)*smoothstep(.05,.50,age)*(1.-age);
        } else {
          p*=1.+.65*age*(1.-smoothstep(.50,.76,age));
        }
        vec4 eye=modelViewMatrix*vec4(p,1.);
        vec3 n=normalize(normalMatrix*position+vec3(1e-5));
        rim=1.-min(1.,abs(dot(n,normalize(eye.xyz+vec3(1e-5)))));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec3 edge,surface;
      varying float rim;
      uniform vec3 tint;
      uniform float age,mode;
      void main() {
        float dist=min(edge.x,min(edge.y,edge.z));
        float joint=1.-smoothstep(.008,.008+max(.013,fwidth(dist)),dist);
        float wave=abs(surface.z+1.-age*2.8);
        float sweep=1.-smoothstep(.025,.19,wave);
        float shine=rim*rim;
        float light=.38*joint+.46*shine+.48*sweep;
        if(mode>.5 && mode<1.5)
          light*=.30+.94*smoothstep(.0,.9,abs(surface.x)+.4*surface.y);
        if(mode>1.5)
          light=.32*shine+.64*sweep+.2*exp(-abs(wave-.24)*62.);
        float fade=(1.-smoothstep(.25,1.,age))*(.28+.72*rim);
        gl_FragColor=vec4(mix(tint,vec3(1.),.43*joint+.22*sweep),light*fade);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(geo,material)
  mesh.name='equipment-barrier'
  mesh.frustumCulled=false
  return mesh
}

export function createEquipmentView(scene) {
  const root=new T.Group()
  root.name='equipment-effects'
  root.visible=false
  scene.add(root)
  const shell=barrierMesh()
  root.add(shell)
  function batch(name,geo,mat,count) {
    const mesh=new T.InstancedMesh(geo,mat,count)
    mesh.name=name
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    root.add(mesh)
    return mesh
  }
  const beams=batch('equipment-rays',new T.PlaneGeometry(2,1),beamMaterial(),3)
  const shards=batch('equipment-shards',new T.OctahedronGeometry(1),new T.MeshBasicMaterial(glow),96)
  const dummy=new T.Object3D(), direction=new T.Vector3(), muzzle=new T.Vector3(), start=new T.Vector3()
  const up=new T.Vector3(0,1,0), tint=new T.Color()
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  let disposed=false

  function add(mesh) {
    dummy.updateMatrix()
    mesh.setMatrixAt(mesh.count++,dummy.matrix)
  }
  function ray(a,b,width) {
    direction.subVectors(b,a)
    const length=direction.length()
    if(length<.01)return
    dummy.position.lerpVectors(a,b,.5)
    dummy.quaternion.setFromUnitVectors(up,direction.divideScalar(length))
    dummy.scale.set(width,length,1)
    add(beams)
  }
  function sparks(center,color,t,size,count,kind) {
    if(reduced?.matches)return
    for(let i=0;i<count && shards.count<96;i++) {
      const angle=i*2.39996323
      const speed=.42+(i*13%17)/20
      const h=kind==='reflect' ? -1.45 : kind==='pulse' ? .13*Math.sin(i*9) : Math.sin(i*7.4)*.65
      direction.set(Math.cos(angle),Math.sin(angle),h).normalize()
      const r=size*(.08+speed*t*(2-t))
      dummy.position.copy(center).addScaledVector(direction,r)
      dummy.quaternion.setFromUnitVectors(up,direction)
      const width=size*.016*(1-t)
      dummy.scale.set(width,width*(kind==='ice'?3:8)*speed,width)
      tint.setHex(i%4?color:0xfff4df).multiplyScalar(1-t)
      shards.setColorAt(shards.count,tint)
      add(shards)
    }
  }
  function fire(ship,shot,age,bank) {
    const scatter=shot.kind==='scatter', color=weapons[shot.kind]
    const t=age/(scatter ? .21 : .28)
    if(!(t>=0 && t<1) || !color || !point(shot.from) || !Array.isArray(shot.to))return
    const uniforms=beams.material.uniforms
    uniforms.tint.value.setHex(color)
    uniforms.age.value=t
    uniforms.scatter.value=Number(scatter)
    // Follow the nose only during the discharge. At 300 m/s a muzzle left
    // at the original world position would travel behind the camera in 40 ms.
    const bearing=ship.bearing||0
    const dx=Math.sin(bearing),dz=-Math.cos(bearing)
    muzzle.set(ship.x+dx*3.1,ship.y-.24,ship.z+dz*3.1)
    for(let i=0;i<Math.min(scatter?3:1,shot.to.length);i++) {
      const end=shot.to[i]
      if(!point(end))continue
      if((end.x-muzzle.x)*dx+(end.z-muzzle.z)*dz<=0)continue
      // Outer pellets discharge at KITE's paired under-wing hardpoints.
      const side=i===1?-2.31:2.31
      const travel=scatter?t*t*.93:0
      if(i===0)start.copy(muzzle)
      else {
        const x=side*Math.cos(bank)+.59*Math.sin(bank), y=side*Math.sin(bank)-.59*Math.cos(bank)
        start.set(ship.x+dx*1.51-dz*x,ship.y+y,ship.z+dz*1.51+dx*x)
      }
      start.lerp(end,travel)
      ray(start,end,scatter ? .32 : .49)
    }
    if(t<.45 && beams.count)sparks(muzzle,color,t/.45,1.45,9,'muzzle')
    if(shot.impacts) for(const hit of shot.impacts) {
      if(point(hit))sparks(hit,color,t,scatter?8:12,14,'impact')
    }
  }
  function block(ship,event,age,protectedUntil,bank) {
    const color=barriers[event.kind]
    const pulse=event.kind==='pulse', reflect=event.kind==='reflect'
    const impact=pulse ? .58 : reflect ? .39 : .49
    const duration=Math.max(impact,(protectedUntil??0)-event.at)
    if(!(age>=0 && age<duration) || !color || !point(event.position))return
    // Keep a faint contour while the simulation is still rejecting hits.
    const t=duration===impact ? age/impact :
      age<impact ? .66*age/impact : .66+.34*(age-impact)/(duration-impact)
    const u=shell.material.uniforms
    u.age.value=t
    u.mode.value=pulse?2:reflect?1:0
    u.tint.value.setHex(color)
    shell.visible=true
    shell.position.copy(ship)
    shell.rotation.set(0,-(ship.bearing||0),bank,'YXZ')
    shell.scale.set(4.08,2.16,4.58)
    if(age<impact && !reduced?.matches) {
      const bearing=ship.bearing||0
      muzzle.set(ship.x+Math.sin(bearing)*3.1,ship.y,ship.z-Math.cos(bearing)*3.1)
      sparks(muzzle,color,age/impact,reflect?6.2:5.1,26,event.kind)
    }
  }
  function update(race,timeSeconds) {
    if(disposed)return
    root.visible=shell.visible=false
    beams.count=shards.count=0
    const equipment=race?.equipment
    if(!race?.result && equipment && point(race.ship)) {
      const now=race.elapsed??timeSeconds,bank=(race.ship.bank||0)+(race.roll||0)
      if(equipment.block)block(race.ship,equipment.block,now-equipment.block.at,equipment.protectedUntil,bank)
      if(equipment.shot)fire(race.ship,equipment.shot,now-equipment.shot.at,bank)
    }
    beams.visible=beams.count>0
    shards.visible=shards.count>0
    if(beams.visible)beams.instanceMatrix.needsUpdate=true
    if(shards.visible) {
      shards.instanceMatrix.needsUpdate=true
      shards.instanceColor.needsUpdate=true
    }
    root.visible=beams.visible||shards.visible||shell.visible
  }
  function dispose() {
    if(disposed)return
    disposed=true
    root.removeFromParent()
    for(const mesh of root.children) {
      mesh.geometry.dispose()
      mesh.material.dispose()
      if(mesh.isInstancedMesh)mesh.dispose()
    }
  }
  return {update,dispose}
}
