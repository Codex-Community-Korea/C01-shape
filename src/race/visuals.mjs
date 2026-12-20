import * as T from 'three'
import { lockTarget } from './race.mjs'

const tau = Math.PI * 2
const clamp = T.MathUtils.clamp
const blue = 0x72edff
const orange = 0xff9a35
const lit = (color, extra={}) => new T.MeshBasicMaterial({color,toneMapped:false,...extra})

// All dimensions are in units of gate radius. The inner blue lip is exactly
// the scoring circle. Plates and beacons sit outside that circle.
function gateShell() {
  const xyz=[], rgb=[], tint=new T.Color()
  function band(a,b,steps,inner,outer,back,front,color) {
    tint.setHex(color)
    const corner=(r,angle,z)=>[Math.cos(angle)*r,Math.sin(angle)*r,z]
    function quad(a,b,c,d) {
      xyz.push(...a,...b,...c,...a,...c,...d)
      for(let i=0;i<6;i++) rgb.push(tint.r,tint.g,tint.b)
    }
    function slice(t) {
      return [corner(inner,t,front),corner(outer,t,front),corner(outer,t,back),corner(inner,t,back)]
    }
    let p=slice(a)
    quad(...p)
    for(let i=1;i<=steps;i++) {
      const q=slice(a+(b-a)*i/steps)
      for(let j=0;j<4;j++) {
        const k=(j+1)%4
        quad(p[j],p[k],q[k],q[j])
      }
      p=q
    }
    quad(...p.reverse())
  }
  for(let i=0;i<16;i++) {
    const a=i*tau/16, b=(i+1)*tau/16
    band(a+.005,b-.005,6,1.012,1.095,-.053,.041,0x263742)
    band(a+.022,b-.022,6,1.045,1.112,-.04,.055,i%2 ? 0x7191ae : 0xbed2d7)
    band(a-.014,a+.014,1,1.017,1.14,-.07,.072,0x434957)
    if(i%4===0) {
      band(a-.08,a+.08,3,1.065,1.24,-.109,.073,0x21303e)
      band(a-.022,a+.022,2,1.1,1.245,.074,.077,0xff7124)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.computeVertexNormals()
  return g
}

function ore() {
  const g=new T.IcosahedronGeometry(1,3), p=g.getAttribute('position')
  const colors=[], c=new T.Color()
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    // Shared corners use only the original direction, keeping the surface watertight.
    const vein=Math.sin(x*7+y*5+z*11+3*Math.sin(y*4-z*6))
    const r=.98+.073*vein+.07*Math.cos(y*11-x*4+z*4)
    p.setXYZ(i,x*r,y*r,z*r)
    c.setHex(vein<-.82 ? 0xff6434 : vein<-.57 ? 0x933324 : 0x503c36)
    colors.push(c.r,c.g,c.b)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  return g
}

// One plane catches the reflection from the descent corridor. Its radial
// wake shares the splash clock, independent of the frozen race timer.
function ocean() {
  return new T.ShaderMaterial({
    uniforms:{time:{value:0}},
    vertexShader:`
      varying vec2 sea;
      void main(){
        sea=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 sea;
      uniform float time;
      void main(){
        float depth=length(sea);
        float phase=sea.y+.45*sin(sea.x*1.8+time)+.22*sin(2.15*sea.y+.33*sea.x);
        float waves=sin(phase*3.8-time*2.)*.52+sin(phase*1.72+sea.x*.48+time)*.48;
        float horizon=smoothstep(0.,100.,depth);
        vec3 rgb=mix(vec3(.015,.083,.16),vec3(.19,.58,.68),horizon);
        rgb+=vec3(.025,.15,.21)*(waves*.5+.5);
        float sun=exp(-abs(sea.x-8.-waves*3.)/(2.4+.18*depth));
        rgb+=vec3(1.,.66,.23)*sun*smoothstep(.1,.8,waves)*(1.-horizon);
        float wake=depth-12.*time;
        rgb+=vec3(.32,.85,1.)*exp(-abs(wake)*.23)*(.55+.45*sin(wake*3.+waves));
        gl_FragColor=vec4(rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
}

export function createCourseView(scene,race) {
  const root=new T.Group()
  root.name='escape-course'
  scene.add(root)
  const dummy=new T.Object3D(), aim=new T.Vector3()
  const axisZ=new T.Vector3(0,0,1)
  function item(name,geometry,material,parent=root) {
    const mesh=new T.Mesh(geometry,material)
    parent.add(mesh)
    mesh.name=name
    return mesh
  }
  function instances(name,geometry,material,capacity) {
    const mesh=new T.InstancedMesh(geometry,material,capacity)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.name=name
    mesh.frustumCulled=false
    root.add(mesh)
    return mesh
  }
  function add(batch) {
    dummy.updateMatrix()
    batch.setMatrixAt(batch.count++,dummy.matrix)
  }
  function ready(batch) {
    batch.visible=batch.count>0
    batch.instanceMatrix.needsUpdate=true
  }
  const active=new T.Group()
  active.name='active-gate'
  root.add(active)
  item('armor',gateShell(),new T.MeshStandardMaterial({
    vertexColors:true,metalness:.31,roughness:.42,side:T.DoubleSide
  }),active)
  const rim=item('entry',new T.TorusGeometry(1.014,.014,6,96),lit(blue),active)
  rim.position.z=.042
  const halo=item('halo',new T.RingGeometry(.947,1.065,96),lit(blue,{
    transparent:true,opacity:.17,depthWrite:false,blending:T.AdditiveBlending
  }),active)
  halo.position.z=.058
  const marks=instances('bank-guide',new T.BoxGeometry(1,1,1),lit(orange),6)
  const previews=instances('approach',new T.RingGeometry(1,1.062,64),lit(0x6ba3c1),3)
  const hazard=instances('ore',ore(),new T.MeshStandardMaterial({vertexColors:true,roughness:.93}),
    Math.max(1,race.rocks.length))
  const tags=instances('hazard-lights',new T.TorusGeometry(1,.049,4,16,Math.PI*.64),lit(0xffffff),
    Math.max(1,race.rocks.length*2))
  const warning=new T.Color(0xf45a34), locked=new T.Color(0xffed7b)
  // The course can flag a collision risk even if it is outside the firing cone.
  const threat=instances('collision-risk',new T.ConeGeometry(1,1,3),lit(0xff3157),4)
  const lost=new WeakSet()
  let destroyed=null
  const trail=instances('approach-lights',new T.BoxGeometry(1,1,1),lit(0x6de7ff),48)
  const streaks=instances('wind',new T.BoxGeometry(1,1,1),lit(0xc2edff,{
    transparent:true,opacity:.54,depthWrite:false,blending:T.AdditiveBlending
  }),64)
  const shot=item('intercept',new T.BoxGeometry(1,1,1),lit(0xffdb81,{transparent:true,depthWrite:false}))
  // Local +Z is the nose. The ammo cap is eight rounds, including rounds
  // that are in flight. Reuse their transforms instead of spawning meshes.
  const capacity=Math.max(8,race.ship.ammo||0,race.missiles?.length||0)
  const missiles=instances('missiles',new T.OctahedronGeometry(1),lit(0xfffcda),capacity)
  const exhaust=instances('missile-plumes',
    new T.ConeGeometry(1,1,8,1,true).rotateX(-Math.PI/2),
    lit(0xff8b32,{transparent:true,opacity:.88,depthWrite:false,blending:T.AdditiveBlending}),capacity)
  const flash=item('pass',new T.RingGeometry(.94,1,64),lit(blue,{
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending
  }))
  const water=item('sea',new T.PlaneGeometry(700,700),ocean())
  water.rotation.x=-Math.PI/2
  const spray=instances('splash',new T.OctahedronGeometry(1),lit(0xaafaff,{
    transparent:true,depthWrite:false
  }),64)
  let completed=0,travel=0,disposed=false,clock=0
  let prevNext=race.next, prevHits=race.hits, prevKills=race.kills
  let burst=1, burstColor=blue
  const burstPosition=new T.Vector3()

  function gates(r) {
    const s=r.ship, g=r.gates[r.next]
    active.visible=Boolean(g)
    previews.count=marks.count=trail.count=0
    dummy.rotation.set(0,0,0)
    if(g) {
      active.position.copy(g)
      active.scale.setScalar(r.radius)
      const end=r.next===r.gates.length-1
      rim.material.color.setHex(end ? 0xffe7a0 : blue)
      halo.material.color.copy(rim.material.color)
      halo.material.opacity=.17+.075*Math.sin(clock*8)
      const angle=g.bank||0
      dummy.rotation.z=angle
      for(const sign of [-1,1]) {
        for(let i=0;i<3;i++) {
          const x=sign*(i===0 ? .81:1.1)*r.radius
          const y=(i===0?0:i===1?-.065:.065)*r.radius
          dummy.position.set(g.x+x*Math.cos(angle)-y*Math.sin(angle),
            g.y+x*Math.sin(angle)+y*Math.cos(angle),g.z+.08*r.radius)
          dummy.scale.set((i===0 ? .36:.16)*r.radius,.034*r.radius,.12)
          add(marks)
        }
      }
      dummy.rotation.z=0
      for(let j=1;j<=3 && r.next+j<r.gates.length;j++) {
        dummy.position.copy(r.gates[r.next+j])
        dummy.scale.setScalar(r.radius)
        add(previews)
      }
      // Twin rails lie below the nose, ending inside the gate. No geometry
      // crosses the cockpit or runs behind a missed gate.
      if(s.z-g.z>5) {
        aim.subVectors(g,s)
        const length=aim.length()
        dummy.quaternion.setFromUnitVectors(axisZ,aim.normalize())
        const spacing=Math.max(5,length/24)
        for(let dist=6+(spacing-travel%spacing); dist<length; dist+=spacing) {
          const t=dist/length, lane=3.6+t*2.6
          for(const sign of [-1,1]) {
            dummy.position.lerpVectors(s,g,t)
            dummy.position.x+=sign*lane
            dummy.position.y-=2.4
            dummy.scale.set(.095+t*.12,.055+t*.13,spacing*.58)
            add(trail)
          }
        }
      }
    }
    ready(previews)
    ready(marks)
    ready(trail)
  }

  function rocks(r) {
    const target=r.ship.ammo>0 && !r.result ? lockTarget(r) : null
    hazard.count=tags.count=threat.count=0
    destroyed=null
    for(let i=0;i<r.rocks.length;i++) {
      const b=r.rocks[i], distance=r.ship.z-b.z
      if(b.destroyed && !lost.has(b)) {
        lost.add(b)
        destroyed=b
      }
      if(b.destroyed || b.hit) continue
      const tracked=b===target || b===r.threat?.rock || r.missiles?.some(m=>m.target===b)
      if(!tracked && (distance < -28 || distance>580)) continue
      dummy.position.copy(b)
      dummy.rotation.set(i*1.47,clock*.19+i*4.2,i*.77)
      dummy.scale.setScalar(b.radius)
      add(hazard)
      if(!r.result && b===r.threat?.rock) {
        const d=b.radius*(1.58+.1*Math.cos(21*clock))
        dummy.scale.setScalar(.22*b.radius)
        for(let j=0;j<4;j++) {
          const a=(j+.5)*Math.PI/2
          dummy.position.set(b.x+d*Math.cos(a),b.y+d*Math.sin(a),b.z)
          dummy.rotation.set(0,0,a+Math.PI/2)
          add(threat)
        }
        dummy.position.copy(b)
      }
      if(!tracked && distance>270) continue
      dummy.scale.setScalar(b.radius*(b===target ? 1.28+.07*Math.sin(15*clock) : 1.21))
      for(let j=0;j<2;j++) {
        dummy.rotation.set(0,0,j*Math.PI-.32*Math.PI+(b===target ? 2.3*clock : 0))
        tags.setColorAt(tags.count,b===target ? locked : warning)
        add(tags)
      }
    }
    ready(hazard)
    ready(threat)
    if(tags.count)tags.instanceColor.needsUpdate=true
    ready(tags)
  }

  function wind(ship) {
    streaks.count=0
    const v=clamp(ship.speed/420,0,1)
    if(v>.09) {
      const dx=Math.sin(ship.bearing),dz=-Math.cos(ship.bearing)
      dummy.rotation.set(0,-ship.bearing,0)
      dummy.scale.set(.019,.019,(ship.boosting?9:4)*v)
      for(let i=0;i<64;i++) {
        const a=i*2.39996, d=6+i%11, side=d*Math.cos(a)
        const z=70-(travel+37*i)%79
        dummy.position.set(ship.x+dx*z-dz*side,ship.y+d*Math.sin(a),ship.z+dz*z+dx*side)
        add(streaks)
      }
      streaks.material.opacity=v*.67
    }
    ready(streaks)
  }

  function ordnance(r) {
    missiles.count=exhaust.count=0
    if(!r.result && r.missiles) {
      for(const m of r.missiles) {
        aim.set(m.vx,m.vy,m.vz)
        const speed=aim.length()
        if(speed>0)aim.divideScalar(speed)
        else aim.set(0,0,-1)
        dummy.quaternion.setFromUnitVectors(axisZ,aim)
        dummy.position.copy(m)
        dummy.scale.set(.34,.34,1.32)
        add(missiles)
        const length=clamp(speed*.014,1,12)*(.92+.08*Math.sin(60*m.age))
        dummy.position.addScaledVector(aim,-.85-length/2)
        dummy.scale.set(.28,.28,length)
        add(exhaust)
      }
    }
    ready(missiles)
    ready(exhaust)
  }

  function effects(r,dt) {
    const s=r.ship, fired=r.lastShot
    shot.visible=!r.missiles && !!fired && r.elapsed-fired.at<.145 && !r.result
    if(shot.visible) {
      const end=fired.target || aim.set(s.x+Math.sin(s.bearing)*105,s.y,s.z-Math.cos(s.bearing)*105)
      shot.position.lerpVectors(fired,end,.5)
      shot.scale.set(.13,.13,shot.position.distanceTo(end)*2)
      shot.lookAt(end.x,end.y,end.z)
      shot.material.opacity=clamp(1-(r.elapsed-fired.at)/.145,0,1)
    }
    burst+=dt
    if(r.next>prevNext || r.hits>prevHits || r.kills>prevKills) {
      burst=0
      burstColor=r.hits>prevHits ? 0xff5330 : r.kills>prevKills ? orange :
        r.lastGate?.perfect ? 0x83ffbd : blue
      burstPosition.copy(r.kills>prevKills ? r.lastImpact || destroyed || fired?.target || s : s)
    }
    prevNext=r.next
    prevKills=r.kills
    prevHits=r.hits
    const landed=r.result?.outcome==='success'
    water.visible=landed
    if(landed) {
      water.position.set(s.x,s.y-1.05,s.z)
      water.material.uniforms.time.value=completed
    }
    const t=landed ? completed : burst
    flash.visible=t<(landed?1.45:.23)
    spray.count=0
    if(flash.visible) {
      flash.material.color.setHex(landed ? 0xb0fdff : burstColor)
      flash.material.opacity=landed ? .83*(1-t/1.45) : .55*(1-t/.23)
      flash.rotation.x=landed ? -Math.PI/2 : 0
      flash.position.copy(landed ? s : burstPosition)
      flash.position.y-=landed ? 1 : 0
      flash.scale.setScalar(landed ? 2+12*t : 3+32*t)
      if(landed) {
        for(let i=0;i<64;i++) {
          const a=i*2.39996, d=1.7+t*(3+i%8)
          const h=(8+i%7)*t-12*t*t
          if(h<0)continue
          dummy.position.set(s.x+Math.cos(a)*d,s.y-1+h,s.z+Math.sin(a)*d)
          dummy.rotation.set(0,-a,Math.atan2(8+i%7-24*t,3+i%8))
          dummy.scale.set(.34,.072,.072)
          add(spray)
        }
        spray.material.opacity=Math.max(0,1-t*.82)
      }
    }
    ready(spray)
    if(landed) completed+=dt
  }
  function update(r,dt=0) {
    if(disposed)return
    clock+=dt
    if(!r.result) travel+=dt*r.ship.speed
    gates(r)
    rocks(r)
    if(r.result) streaks.visible=false
    else wind(r.ship)
    ordnance(r)
    effects(r,dt)
  }
  function dispose() {
    if(disposed)return
    disposed=true
    root.removeFromParent()
    root.traverse(o=>{
      o.geometry?.dispose()
      o.material?.dispose()
      if(o.isInstancedMesh)o.dispose()
    })
  }
  update(race)
  return {update,dispose}
}
