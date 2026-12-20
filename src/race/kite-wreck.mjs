import * as T from 'three'

const duration = 3.6
const { smoothstep, clamp } = T.MathUtils

// Hull paint is batched by material. Split just the struck station out of
// each batch, retaining the original vertices, normals and paint. The shared
// model and its materials belong to the flight view, including after retry.
function separate(craft, free, side, aft) {
  const bank = craft.root.getObjectByName('bank')
  const hull = bank?.children.find(o => o.isGroup && !o.name)
  const pairs = []
  if (hull) for (const part of [...hull.children]) {
    if (!part.isMesh || !part.visible) continue
    const source = part.geometry, p = source.attributes.position
    const count = source.index?.count ?? p.count
    const keep = [], eject = []
    for (let i=0;i<count;i+=3) {
      const a=source.index?.getX(i)??i, b=source.index?.getX(i+1)??(i+1), c=source.index?.getX(i+2)??(i+2)
      const x = (p.getX(a)+p.getX(b)+p.getX(c))/3
      const z = (p.getZ(a)+p.getZ(b)+p.getZ(c))/3
      const cut = aft ? z>1.85 && Math.abs(x)<1.36 : side*x>1.38
      const list = cut ? eject : keep
      list.push(a,b,c)
    }
    if (!eject.length) continue
    function slice(indices,parent) {
      const g = source.clone()
      g.setIndex(indices)
      const piece = new T.Mesh(g,part.material)
      piece.position.copy(part.position)
      piece.quaternion.copy(part.quaternion)
      piece.scale.copy(part.scale)
      parent.add(piece)
      return piece
    }
    pairs.push({part,stump:keep.length ? slice(keep,hull) : null,chunk:slice(eject,free)})
  }
  return {
    show(broken) {
      free.visible=broken
      for (const {part,stump} of pairs) {
        part.visible=!broken
        if (stump) stump.visible=broken
      }
    },
    dispose() {
      for (const {part,stump,chunk} of pairs) {
        part.visible=true
        for (const piece of [stump,chunk]) if (piece) {
          piece.removeFromParent()
          piece.geometry.dispose()
        }
      }
    }
  }
}

export function createKiteWreck(scene,race) {
  const hit = race.wreck, ship = race.ship
  const side = hit.part==='left' ? -1 : hit.part==='right' ? 1 : hit.direction[0]<0 ? -1 : 1
  const aft = hit.part==='engine'
  const energy = clamp(hit.speed/195,.24,1.35)
  const forward = new T.Vector3().fromArray(hit.velocity)
  const normal = new T.Vector3().fromArray(hit.normal).normalize()
  const yaw = -ship.bearing, bank = (ship.bank??0)+(race.roll??0)
  const axis = new T.Vector3(0,1,0)
  const lateral = new T.Vector3(side,0,0).applyAxisAngle(axis,yaw)
  const turn = new T.Euler(0,yaw,bank,'YXZ')
  const joint = new T.Vector3(aft ? 0 : side*1.94,.16,aft ? 2.46 : .83)
  const contact = hit.part==='hull'
    ? new T.Vector3(hit.direction[0],hit.direction[1]*.5,-2.7)
    : joint.clone()
  contact.applyEuler(turn)
  const drift = forward.clone().addScaledVector(normal,Math.max(0,-forward.dot(normal))*.82)
    .multiplyScalar(.051).clampLength(0,13)
  drift.addScaledVector(normal,1.2*energy)
  const origin = new T.Group(), free = new T.Group(), pivot = new T.Group()
  origin.name='KITE impact'
  origin.position.copy(ship)
  origin.visible=false
  scene.add(origin)
  origin.add(pivot)
  pivot.add(free)
  free.position.copy(joint).negate()
  const materials = [], objects = []
  function instances(name,g,m,n) {
    const mesh = new T.InstancedMesh(g,m,n)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    origin.add(mesh)
    materials.push(m)
    objects.push(mesh)
    return mesh
  }
  const panels = instances('Armor splinters',new T.BoxGeometry(),new T.MeshStandardMaterial({
    metalness:.42,roughness:.52
  }),34)
  const sparks = instances('Hot fragments',new T.OctahedronGeometry(1),new T.MeshBasicMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false
  }),90)
  const plume = instances('Venting propellant',new T.PlaneGeometry(),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 v;
      varying vec3 ink;
      void main(){
        v=2.*uv-1.;
        ink=instanceColor;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 v;
      varying vec3 ink;
      void main(){
        float r=dot(v,v)+.06*sin(9.*v.y+3.*v.x)*sin(12.*v.x);
        gl_FragColor=vec4(ink,.62*(1.-smoothstep(.04,1.,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }),44)
  const fire = new T.PointLight(0xff872f,0,16,1.65)
  origin.add(fire)
  let seed = 194 + Math.round(hit.speed*91)
  const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const tint = new T.Color()
  const cold = hit.hazard==='얼음'
  const palette = cold ? [0x91bcd2,0xcfeefa,0x7898ad] : [0xf69234,0xe9dfbe,0x344254,0x818899]
  const fragments = [panels,sparks].map(mesh => Array.from({length:mesh.count},(_,i)=>{
    const hot=mesh===sparks
    const v=new T.Vector3(random()-.5,random()-.5,random()-.5).normalize()
      .addScaledVector(normal,.54).multiplyScalar((hot?16:7)*(.37+random())*energy)
      .addScaledVector(drift,.6+random()*.42)
    mesh.setColorAt(i,tint.setHex(hot ? (cold?0xb1faff:i%3?0xff952e:0xffedbd) : palette[i%palette.length]))
    return {v,delay:random()*.13,spin:3+random()*14,size:.12+random()*.44,life:hot?.44+random()*1.1:duration}
  }))
  const dummy=new T.Object3D(), pos=new T.Vector3(), look=new T.Vector3()
  const spin = new T.Quaternion(), atBreak = new T.Quaternion()
  const start = new T.Vector3(), partV = new T.Vector3(), vent = new T.Vector3()
  const cutAt=.16
  // Analytic motion lets slow frames and replay seeks land on the same pose.
  function path(out,t) {
    out.copy(drift).multiplyScalar(t)
    out.y-=1.84*t*t
    return out
  }
  function attitude(q,t) {
    turn.set(-.48*t-.16*t*t+.16*hit.direction[1]*t,
      yaw+side*(.38+.22*energy)*t,bank-side*(.92+energy)*t,'YXZ')
    return q.setFromEuler(turn)
  }
  attitude(atBreak,cutAt)
  path(start,cutAt).add(vent.copy(joint).applyQuaternion(atBreak))
  partV.copy(drift).addScaledVector(lateral,aft?1.3:3.9).addScaledVector(normal,1.7*energy)
  partV.y+=2.45
  if (aft) partV.addScaledVector(forward,-.035)
  const ember = new T.Color(cold?0x8fdcff:0xff641b), soot=new T.Color(0x343542)
  let split, disposed=false
  function update(time,craft,camera) {
    if (disposed) return
    const t=clamp(time,0,duration), age=Math.max(0,t-cutAt)
    origin.visible=true
    split??=separate(craft,free,side,aft)
    split.show(t>=cutAt)
    path(pos,t)
    const root=craft.root
    root.position.copy(pos).add(origin.position)
    root.rotation.set(-.48*t-.16*t*t+.16*hit.direction[1]*t,yaw+side*(.38+.22*energy)*t,0,'YXZ')
    craft.update({speed:0,boosting:false,bank:bank-side*(.92+energy)*t})
    pivot.position.copy(start).addScaledVector(partV,age)
    pivot.position.y-=1.43*age*age
    pivot.quaternion.copy(atBreak).multiply(spin.setFromEuler(turn.set(age*3.1,age*1.3,side*age*4.3)))
    const flash=Math.exp(-t*9)+.51*Math.exp(-Math.abs(t-.33)*15)
    fire.position.copy(contact).lerp(pos,smoothstep(t,0,.5))
    fire.intensity=energy*(148*flash+10*(1-smoothstep(t,.48,2.35)))
    const pull=smoothstep(t,.09,duration)
    const radius=(11.6+6.3*pull)*Math.max(1,1.03/camera.aspect)
    const around=yaw+side*(.23+1.64*pull)
    const kick=energy*.25*Math.exp(-t*4.8)
    camera.position.set(radius*Math.sin(around)+kick*Math.sin(97*t),
      3.13+4.7*pull+kick*Math.cos(83*t),radius*Math.cos(around))
      .add(root.position).addScaledVector(drift,-.18*pull)
    look.copy(root.position).addScaledVector(contact,.32*(1-pull))
    look.y+=.6*pull
    camera.lookAt(look)
    camera.rotateZ(side*(.09*Math.sin(t*2.8)*Math.exp(-t*.7)+kick*.13))

    for(let group=0;group<2;group++) {
      const mesh=group?sparks:panels
      for(let i=0;i<mesh.count;i++) {
        const f=fragments[group][i], a=t-f.delay
        const k=a<0?0:1-smoothstep(a,.5*f.life,f.life)
        dummy.position.copy(contact).addScaledVector(f.v,a)
        dummy.position.y-=a*a*1.66
        if(group) {
          dummy.quaternion.setFromUnitVectors(axis,vent.copy(f.v).normalize())
          dummy.scale.set(.036,.14+f.size,.036).multiplyScalar(k)
        } else {
          dummy.rotation.set(i+a*f.spin,a*(f.spin+1),i*.3+a*3)
          dummy.scale.set(f.size,.045,f.size*.56).multiplyScalar(k)
        }
        dummy.updateMatrix()
        mesh.setMatrixAt(i,dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate=true
    }
    // Sample the rotating breach at each puff's emission time. Earlier
    // puffs keep their own momentum as the fuselage falls away.
    for(let i=0;i<plume.count;i++) {
      const birth=i*.066, a=t-birth
      path(dummy.position,birth).add(vent.copy(joint).applyQuaternion(attitude(spin,birth)))
        .addScaledVector(drift,a*.31)
      dummy.position.x+=Math.sin(i*7.73)*a*.65
      dummy.position.y+=a*(.45+.23*Math.cos(i*1.3))
      dummy.quaternion.copy(camera.quaternion)
      dummy.rotateZ(i*2.1+a*.8)
      dummy.scale.setScalar(a<0?0:(.79+a*2.1)*(1-smoothstep(a,.4,1.28)))
      dummy.updateMatrix()
      plume.setMatrixAt(i,dummy.matrix)
      plume.setColorAt(i,tint.copy(ember).lerp(soot,smoothstep(a,.02,.37)))
    }
    plume.instanceMatrix.needsUpdate=plume.instanceColor.needsUpdate=true
  }
  function dispose() {
    if (disposed) return
    disposed=true
    split?.dispose()
    origin.removeFromParent()
    for (const mesh of objects) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
    for (const material of materials) material.dispose()
  }
  return {duration,update,dispose}
}
