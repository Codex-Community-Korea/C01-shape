import * as T from 'three'

// Work in the outer nozzle's frame. The ripped edges wrap the upper quadrant
// of the jacket, flaring out at the trailing edge to expose the hot liner.
function jacket(radius) {
  const metal=[],colors=[],heat=[]
  function face(a,b,c,tint) {
    if(!tint){heat.push(...a,...b,...c);return}
    metal.push(...a,...b,...c)
    const rgb=new T.Color(tint).toArray()
    colors.push(...rgb,...rgb,...rgb)
  }
  const point=(angle,depth,r)=>[r*Math.cos(angle),r*Math.sin(angle),depth]
  const jag=[0,.6,.15,.74,.44,.07,.8,.34,.66,.13,.42,0]
  for(let i=0;i<jag.length-1;i++) {
    const a=.01+i*.166,b=a+.166
    const l=point(a,-.82+.13*jag[i],radius*1.04)
    const r=point(b,-.82+.13*jag[i+1],radius*1.04)
    const back=point(a,-.015+.19*jag[i],radius*1.17)
    const tip=point(b,-.015+.19*jag[i+1],radius*1.17)
    face(l,r,back,0x392c2d)
    face(r,tip,back,0x191b23)
    // Curled metal, with a radial slit between the two torn lips.
    const q=point(a+.073,-.26,radius*1.18)
    const m=point(a+.025,-.06+.19*jag[i],radius*1.18)
    const fin=point(b,-.17+.21*jag[i+1],radius*(1.22+.44*jag[i+1]))
    face(l,q,fin,i%2 ? 0x818389:0x393333)
    face(q,m,fin,0x303642)
    face(q,m,point(a+.08,.02+.19*jag[i],radius*1.21))
    face(m,fin,point(a+.028,m[2]-.04,radius*1.2),0xcca784)
    if(i%3===1)face(q,point(a+.068,-.6,radius*1.14),point(a+.14,-.36,radius*1.2))
  }
  const shape=(vertices,tint)=>{
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    if(tint)g.setAttribute('color',new T.Float32BufferAttribute(tint,3))
    g.computeVertexNormals()
    return g
  }
  const shell=new T.Mesh(shape(metal,colors),new T.MeshStandardMaterial({
    vertexColors:true,side:T.DoubleSide,roughness:.72,metalness:.52
  }))
  shell.name='torn-cladding'
  const seams=new T.Mesh(shape(heat),new T.MeshBasicMaterial({
    color:0xff6820,side:T.DoubleSide,toneMapped:false
  }))
  seams.name='hot-fractures'
  return {shell,seams}
}

// One small sheet per spark/puff. Velocity is in the jet frame, while the
// sheet faces the eye so an aft chase view still shows the exhaust fire.
function plume() {
  const sheet=new T.PlaneGeometry(2,2)
  const geometry=new T.InstancedBufferGeometry().copy(sheet)
  sheet.dispose()
  const seeds=[]
  for(let i=0;i<50;i++) {
    seeds.push(i<22?0:i<36?1:2, ((i*37)%53)/53, ((i*17)%59)/59, ((i*13)%43)/43)
  }
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(seeds),4))
  geometry.instanceCount=seeds.length/4
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{age:{value:0},speed:{value:0},burn:{value:0},weld:{value:0}},
    vertexShader:`
      attribute vec4 seed;
      varying vec2 uvp;
      varying vec4 tint;
      uniform float age,speed,burn,weld;
      void main() {
        uvp=position.xy;
        float t=seed.y,a=seed.z*6.2831853,drift=seed.w;
        vec4 p;
        if(seed.x<.5) {
          float s=weld>0. ? fract(age*3.+t)*.18 : max(0.,age-.08*t);
          float fade=(1.-smoothstep(.1,.54,s))*(.55+.45*t);
          vec3 v=vec3(2.+6.*cos(a),2.+5.*sin(a),5.+8.*drift+.027*speed);
          vec3 offset=v*s;
          offset.y-=3.*s*s;
          p=modelViewMatrix*vec4(offset,1.);
          vec3 axis=mat3(modelViewMatrix)*v;
          vec2 dir=normalize(axis.xy+vec2(.00001,.00002));
          p.xy+=dir*uvp.y*(.075+.21*t)+vec2(-dir.y,dir.x)*uvp.x*.024;
          tint=vec4(1.,.34+.49*drift,.045,fade*step(.08*t,age));
          if(weld>0.) tint=vec4(.31+.68*drift,.94,1.,1.-s/.18);
        } else {
          bool smoke=seed.x>1.5;
          float span=smoke ? .57 : .21;
          float s=fract(age/span+t);
          float f=(1.-s)*(1.-smoothstep(smoke ? .72 : .18,smoke ? 1.54 : .85,age));
          float heat=smoke ? burn : smoothstep(.28,1.,burn);
          f=max(f,(1.-s)*heat)*(1.-.84*weld);
          vec3 offset=vec3(cos(a)*s*.36,sin(a)*s*.32+.14*s,s*(.5+drift*.66));
          offset.z*=1.+speed*.008;
          if(smoke)offset+=vec3(.21*s,.64*s,1.6*s);
          offset.z+=s*heat*(smoke ? 2.8 : 1.3)*(1.+.009*speed);
          offset.xy+=s*heat*.28*vec2(sin(11.*age+a),cos(9.*age+a));
          p=modelViewMatrix*vec4(offset,1.);
          p.xy+=uvp*(smoke ? .22+.61*s : .075+.21*(1.-s));
          tint=smoke?vec4(vec3(.12,.14,.17)+.1*drift,f*.47*min(1.,age*12.)):
             vec4(1.,.19+.68*(1.-s),.05+.26*(1.-s),f);
        }
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 uvp;
      varying vec4 tint;
      void main() {
        float r=dot(uvp,uvp);
        float alpha=tint.a*(1.-smoothstep(.03,1.,r));
        gl_FragColor=vec4(tint.rgb,alpha);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.name='flash-and-smoke'
  mesh.frustumCulled=false
  return mesh
}

function wound(jet,side,radius) {
  const root=new T.Group()
  root.name=side<0?'port-damage':'starboard-damage'
  root.position.copy(jet.position)
  root.scale.x=side
  const {shell,seams}=jacket(radius)
  const trail=plume()
  trail.position.set(radius*.78,radius*.91,-.2)
  const chips=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshStandardMaterial({
    color:0xaf9c83,roughness:.48,metalness:.48,flatShading:true
  }),9)
  chips.name='ejected-shards'
  chips.frustumCulled=false
  chips.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const chip=new T.Object3D()
  root.add(shell,seams,trail,chips)
  root.visible=false
  function draw(age,speed,detached=false) {
    shell.visible=seams.visible=!detached
    root.visible=age>=0 && Number.isFinite(age)
    if(!root.visible)return
    const glow=Math.exp(-1.9*age)*(.82+.18*Math.cos(45*age))
    seams.material.color.setRGB(.27+.73*glow,.015+.47*glow,.004+.08*glow)
    trail.visible=age<1.54
    trail.material.uniforms.age.value=age
    trail.material.uniforms.speed.value=speed
    chips.visible=age<.68
    if(!chips.visible)return
    for(let i=0;i<chips.count;i++) {
      const angle=i*2.4
      chip.rotation.set(i*1.4+age*(13+i),age*(19-i),angle+age*6)
      chip.position.copy(trail.position)
      chip.position.x+=age*(1.4+Math.cos(angle)*3)
      chip.position.y+=age*(.83+Math.sin(angle)*3.6-3.8*age)
      chip.position.z+=age*(3+i*.63+speed*.021)
      chip.scale.set(.086+i*.006,.023,.14).multiplyScalar(1-T.MathUtils.smoothstep(age,.36,.68))
      chip.updateMatrix()
      chips.setMatrixAt(i,chip.matrix)
    }
    chips.instanceMatrix.needsUpdate=true
  }
  function dispose() {
    root.removeFromParent()
    chips.dispose()
    for(const part of root.children) {
      part.geometry.dispose()
      part.material.dispose()
    }
  }
  return {root,draw,dispose}
}

// The factory batches both wings into each finish. Split only on a spar
// failure. Keep the original buffers untouched for a rewind or a new sortie.
function splitSpar(source,side,halo) {
  const attrs=Object.entries(source.attributes)
  const p=source.attributes.position
  const index=source.index?.array
  const n=index?.length??p.count
  const inside=[],outside=[]
  const cut=1.16
  const distance=i=>side*p.getX(i)-cut
  function clip(indices,sign,out) {
    const polygon=[]
    let prev=indices[2],a=sign*distance(prev)
    for(const i of indices) {
      const b=sign*distance(i)
      if((a<0)!==(b<0))polygon.push({from:prev,to:i,t:a/(a-b)})
      if(b>=0)polygon.push(i)
      prev=i
      a=b
    }
    for(let j=2;j<polygon.length;j++)out.push(polygon[0],polygon[j-1],polygon[j])
  }
  for(let j=0;j<n;j+=3) {
    const a=index?index[j]:j,b=index?index[j+1]:j+1,c=index?index[j+2]:j+2
    // A glow is a full billboard, including pixels on both sides of the spar.
    if(halo) {
      const start=Math.floor(j/6)*6
      const center=(p.getX(index?index[start]:start)+p.getX(index?index[start+2]:start+2))*.5
      if(side*center<cut)inside.push(a,b,c)
    } else if(Math.max(distance(a),distance(b),distance(c))<=0)inside.push(a,b,c)
    else if(Math.min(distance(a),distance(b),distance(c))>=0)outside.push(a,b,c)
    else {
      clip([a,b,c],-1,inside)
      clip([a,b,c],1,outside)
    }
  }
  function build(vertices) {
    const geo=new T.BufferGeometry()
    for(const [key,attr] of attrs) {
      const k=attr.itemSize,src=attr.array
      const data=new Float32Array(vertices.length*k)
      let dst=0
      for(const v of vertices) {
        if(typeof v==='number') {
          for(let q=0;q<k;q++)data[dst++]=src[v*k+q]
        } else {
          for(let q=0;q<k;q++)data[dst++]=T.MathUtils.lerp(src[v.from*k+q],src[v.to*k+q],v.t)
        }
      }
      geo.setAttribute(key,new T.BufferAttribute(data,k))
    }
    return geo
  }
  if(inside.length===n && !outside.length)return null
  return [build(inside),outside.length?build(outside):null]
}

function separateWing(bank,side,at) {
  const pivot=new T.Group(),parts=new T.Group()
  pivot.name=side<0?'port-breakaway':'starboard-breakaway'
  parts.position.set(-1.98*side,-.19,-.8)
  pivot.add(parts)
  const changed=[]
  for(const source of bank.children) {
    const batch=source.isGroup && (!source.name || source.name==='fittings')
    const halo=source.name==='engine-glow'
    if(!batch && !halo && source.name!=='airframe-skin')continue
    for(const obj of batch?source.children:[source]) {
      if(!obj.isMesh)continue
      const original=obj.geometry
      const halves=splitSpar(original,side,halo)
      if(!halves)continue
      const [kept,lost]=halves
      changed.push({obj,original,kept,lost})
      obj.geometry=kept
      if(lost)parts.add(new T.Mesh(lost,obj.material))
    }
  }
  bank.add(pivot)
  return {
    draw(now,speed) {
      const t=Math.max(0,now-at)
      pivot.visible=t<1.35
      if(!pivot.visible)return
      pivot.position.set(side*(1.98+4.9*t),.19+1.35*t-5*t*t,.8+t*(6+.052*speed))
      pivot.rotation.set(-2.2*t,side*t*1.9,side*t*4.3)
      pivot.scale.setScalar(1-T.MathUtils.smoothstep(t,1,1.35))
    },
    dispose() {
      pivot.removeFromParent()
      for(const {obj,original,kept,lost} of changed) {
        if(obj.geometry===kept)obj.geometry=original
        kept.dispose()
        lost?.dispose()
      }
    }
  }
}

// A torn, glowing seam over the dorsal radiator, or the exposed wing root.
// Each facet carries its own soot/metal colour; no texture or scene light.
function splitPanel() {
  const vertices=[],colors=[]
  function tri(a,b,c,hex) {
    vertices.push(...a,...b,...c)
    const rgb=new T.Color(hex).toArray()
    colors.push(...rgb,...rgb,...rgb)
  }
  for(let i=0;i<9;i++) {
    const z=i/9-.5, next=z+1/9
    const x=Math.sin(8*i)*.064,dx=Math.sin(8*(i+1))*.064
    const a=[x,.021,z],b=[dx,.021,next]
    tri(a,b,[x-.15,.002,z-.06],0x261d1d)
    tri(a,b,[dx+.17,.003,next+.09],0x41404a)
    tri(a,[dx,.028,next],[x+.049,.064,z+.015],i%3?0xff7125:0xffd665)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
}

function kiteDamage(bank,jets) {
  const root=new T.Group()
  root.name='kite-systems-damage'
  const zones=['left','right','engine','hull'].map((key,i)=>{
    const vent=plume(),scar=splitPanel()
    vent.name=key+'-leak'
    scar.name=key+'-fracture'
    root.add(vent,scar)
    return {key,vent,scar}
  })
  bank.add(root)
  const failures=[]
  const exhaust=jets.map(jet=>({jet,visible:jet.visible,length:jet.scale.z}))
  const glow=bank.getObjectByName('engine-glow')
  const glowVisible=glow?.visible
  let lastTime=-1
  function restore() {
    while(failures.length)failures.pop().dispose()
  }
  function draw(ship,now,ended) {
    const d=ship.damage, speed=ship.speed??0
    const repair=ship.repair??0
    if(now<lastTime || failures.some(f=>d[f.key]<.75))restore()
    lastTime=now
    const stalled=d.engine>=.75 && (ship.engineOutput??1)<.15 && !repair && !ship.overheat
    if(glow)glow.visible=glowVisible && !stalled && !ended
    for(let i=0;i<zones.length;i++) {
      const {key,vent,scar}=zones[i]
      const value=d[key]??0, side=i===0?-1:1
      const detached=i<2 && value>=.75
      const welding=repair>0 && !detached && value>0
      if(detached && !failures.some(f=>f.key===key)) {
        const at=Math.min(now,ship.lastStrike??now)
        failures.push({key,...separateWing(bank,side,at)})
      }
      if(i<2) {
        scar.position.set(side*(detached?1.12:1.98),detached?.055:.807,.17)
        vent.position.set(side*(detached?1.16:1.98),detached?.11:.8,.37)
      } else if(i===2) {
        scar.position.set(0,.47,2.24)
        vent.position.set(0,.21,3.14)
      } else {
        scar.position.set(-.26,.67,1.37)
        vent.position.set(-.33,.69,1.53)
      }
      scar.visible=value>0
      scar.scale.set(.3+value,.65+value,.35+.85*value)
      if(welding)scar.material.color.setRGB(.2,1.3,2.5)
      else scar.material.color.setScalar(.5+.5*value)
      vent.visible=value>.08 || welding
      if(!vent.visible)continue
      if(welding)vent.position.z+=(repair-.5)*.94
      const u=vent.material.uniforms
      u.age.value=now+2+i*.77
      u.speed.value=speed
      u.weld.value=welding?1:0
      u.burn.value=i===2 && stalled ? 1 : value*(detached?.58:.84)
    }
    for(const f of failures)f.draw(now,speed)
    // createCraft.update resets the exhaust every frame. Read the actual
    // drive output so stalls, overheating and repair follow the simulation.
    for(const state of exhaust) {
      const {jet}=state
      const x=jet.position.x
      const gone=Math.abs(x)>1 && d[x<0?'left':'right']>=.75
      state.visible=!ended && (speed>.01 || !!ship.boosting)
      state.length=(ship.boosting && !ended?2.6:.12)+1.28*T.MathUtils.clamp(ended?0:speed/320,0,1)
      jet.visible=state.visible && !gone && !stalled
      jet.scale.z=state.length*(ship.engineOutput??1)
    }
  }
  function dispose() {
    restore()
    if(glow)glow.visible=glowVisible
    for(const {jet,visible,length} of exhaust) {
      jet.visible=visible
      jet.scale.z=length
    }
    root.removeFromParent()
    for(const obj of root.children) {
      obj.geometry.dispose()
      obj.material.dispose()
    }
  }
  return {draw,dispose}
}

export function createDamageView(scene,craft,index) {
  const bank=craft.root.getObjectByName('bank')
  const jets=bank?.children.filter(o=>o.name==='exhaust')
  if(!Number.isInteger(index)||index<0||index>5)throw new RangeError('Unknown craft')
  if(jets?.length!==4 || bank.getObjectByName('port-damage'))throw new Error('Expected free outer engines')
  // Attach to the roll joint so fragments follow the bank and cockpit mode
  // can hide the entire airframe. No scene lights or flight data are changed.
  const engines=[-1,1].map(side=>{
    const jet=jets.find(j=>j.position.x*side>1)
    const engine=wound(jet,side,index===0 ? .52 : index===5 && side>0 ? .54 : .416)
    bank.add(engine.root)
    return engine
  })
  let current=null,disposed=false,endedAt=null,systems=null
  let repairedAt=-Infinity,spares=1
  const manual=[-Infinity,-Infinity]
  function strike(side=1,timeSeconds=0) {
    if(!disposed && Number.isFinite(timeSeconds))manual[Number(side>0)]=timeSeconds
  }
  function update(race,timeSeconds=race?.elapsed??0) {
    if(disposed)return
    if(current!==race) {
      if(current)manual.fill(-Infinity)
      systems?.dispose()
      systems=null
      repairedAt=-Infinity
      spares=1
      current=race
      endedAt=null
    }
    endedAt=race?.result?(endedAt??timeSeconds):null
    // The collision solver tags only unshielded contacts. A new penalty or a
    // hit counter alone cannot identify the side of simultaneous impacts.
    const elapsed=race?.elapsed??0
    const ship=race?.ship
    const damage=index===0 && ship?.damage
    const after=endedAt===null?0:timeSeconds-endedAt
    if(damage) {
      if(spares>ship.spares)repairedAt=elapsed
      if(elapsed<repairedAt || ship.spares>0)repairedAt=-Infinity
      spares=ship.spares??1
      systems??=kiteDamage(bank,jets)
      systems.draw(ship,elapsed+after,!!race.result)
    } else if(systems) {
      systems.dispose()
      systems=null
    }
    const ages=manual.map(at=>timeSeconds-at)
    for(const rock of race?.rocks??[]) {
      const hit=rock.impact
      if(!hit || hit.at>elapsed || hit.at<repairedAt)continue
      const i=Number(hit.side>0)
      ages[i]=Math.min(ages[i],elapsed-hit.at+after)
    }
    for(let i=0;i<2;i++) {
      // Leave the first burst at the break without a floating nozzle.
      engines[i].draw(ages[i],ship?.speed??0,damage && damage[i?'right':'left']>=.75)
    }
  }
  function dispose() {
    if(disposed)return
    disposed=true
    systems?.dispose()
    for(const engine of engines)engine.dispose()
  }
  return {update,strike,dispose}
}
