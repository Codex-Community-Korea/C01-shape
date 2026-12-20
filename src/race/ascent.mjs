import * as T from 'three'

const {smoothstep:smooth,lerp}=T.MathUtils

// Four tileable octaves in one mipmapped sample. The independent fine channels
// retain little flecks of basalt close up and converge to neutral at speed.
function sandstone(random) {
  const size=256, pixels=new Uint8Array(size*size*4)
  for(const [channel,count] of [6,19,57,256].entries()) {
    const lattice=Float32Array.from({length:count*count},random)
    for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
      const px=x*count/size, py=y*count/size
      const i=Math.floor(px), j=Math.floor(py), next=(i+1)%count
      const a=j*count, b=(j+1)%count*count
      const u=smooth(px-i,0,1), v=smooth(py-j,0,1)
      pixels[(y*size+x)*4+channel]=255*lerp(lerp(lattice[a+i],lattice[a+next],u),
        lerp(lattice[b+i],lattice[b+next],u),v)
    }
  }
  const map=new T.DataTexture(pixels,size,size)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// Slow-changing alluvial fans give way to separate weathered ledges. Keep the
// launch footprint flat and the outer wall well beyond the course's rock belt.
function surface(gates,random) {
  const xyz=[], data=[], indices=[], stones=[], seam=[]
  for(const side of [-1,1]) {
    let last
    for(let d=-96;d<1980;d+=d<96?3:d<1100?6:16) {
      const i=gates.findIndex(g=>-g.z>=d)
      const a=gates[i-1] || {x:0,z:0}, b=gates[i]
      const center=lerp(a.x,b.x,Math.max(0,(d+a.z)/(a.z-b.z)))
      const base=-2.6-24*smooth(d,0,350)
      const phase=d*.023+1.9*side
      const fold=Math.sin(phase*.67)+.41*Math.cos(2.3*phase)+.28*Math.sin(phase*4.9)
      const width=53+5.4*fold+2*random()
      const shelf=side>0?Math.min(Math.abs(d-480),Math.abs(d-1376)):Math.abs(d-888)
      const outcrop=1-smooth(shelf,24,97)
      const crest=54+18*Math.cos(phase*.73)+10*Math.sin(phase*1.76)+5*Math.cos(phase*4.3)
      const height=lerp(crest,112+3*fold,outcrop)
      const mesa=side<0 ? 116*(1-smooth(Math.abs(d-312),25,76))+128*(1-smooth(Math.abs(d-1200),64,132)) :
        152*(1-smooth(Math.abs(d-624),28,66))+111*(1-smooth(Math.abs(d-720),21,63))
      const start=xyz.length/3
      if(side<0) seam.push(start)
      const row=[]
      function point(x,y,stone,cavity=1) {
        const p=new T.Vector3(center+x*side,base+y,-d)
        xyz.push(p.x,p.y,p.z)
        // Floor-side relief is shaded by the sunward ridge across the valley.
        const shadow=side*x-y*1.25+13*Math.sin(d*.029)+8*Math.cos(d*.067)
        data.push(stone,cavity,shadow)
        row.push(p)
      }
      for(let j=0;j<=10;j++) {
        const x=j===0?0:width*(j+.18*(random()-.5))/10
        const strength=smooth(x,2,24)+1.6*smooth(x,21,44)
        const ridge=.54*Math.sin(.18*x+phase*1.6)+.7*Math.cos(.11*x-phase*.9)+.31*Math.sin(.31*x-.12*d)
        const channel=Math.sin(side*x*.13+1.4*Math.cos(d*.031))
        const wash=smooth(d,26,122)*(1.08*Math.sin(.09*d)+1.65*channel)
        const slope=strength*(ridge+.42*random())+smooth(x,32,54)*(3+fold)
        point(x,slope+wash,smooth(x,13,51)*.86,1-.31*smooth(x,31,48))
      }
      for(let j=0;j<4;j++) {
        const notch=2.8*Math.sin(phase*2.3+j*2.6)+1.4*Math.cos(phase*6+j)
        const x=width+6+j*5.3+notch
        const y=height*(.19+.25*j)+2.05*Math.cos(phase*1.8+j)
        point(x,y-2,1,.65+.17*random())
        point(x+.6+random(),y,1,.99)
        point(x+3.7+random()*1.7,y+.26+random(),.81,j===3?1:.63)
      }
      point(width+43,height*.86,.9)
      point(128,48+16*fold,.99)
      point(151,55+10*fold+mesa,.92)
      point(184,57+11*fold+mesa,.78)
      point(207,43+9*fold,.92)
      point(243,83+34*Math.sin(.5*phase),1)
      point(560,-47,1)
      if(last) for(let j=0;j<row.length-1;j++) {
        const p=start+j,q=p-row.length
        if(side>0) indices.push(q,q+1,p,p,q+1,p+1)
        else indices.push(q,p,q+1,p,p+1,q+1)
        if(j>=1 && j<10 && d<1150 && random()<(d<90?.22:.085)) {
          const a=last[j], b=last[j+1], c=row[j]
          const center=a.clone().lerp(b,.22+.45*random()).lerp(c,.22+.34*random())
          const r=.09+random()**3*(j<4?.38:j<7?1.1:2)
          stones.push({center,r,slopeX:(b.y-a.y)/(b.x-a.x),
            slopeZ:(c.y-a.y-(c.x-a.x)*(b.y-a.y)/(b.x-a.x))/(c.z-a.z)})
        }
      }
      last=row
    }
  }
  const grid=new T.BufferGeometry()
  grid.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  grid.setAttribute('bed',new T.Float32BufferAttribute(data,3))
  grid.setIndex(indices)
  grid.computeVertexNormals()
  // The two banks share the same floor position at x=lane. Stitch their
  // normals as well, so glancing light cannot expose a straight centre seam.
  const normals=grid.attributes.normal, half=normals.count/2
  const left=new T.Vector3(), right=new T.Vector3()
  for(const i of seam) {
    left.fromBufferAttribute(normals,i).add(right.fromBufferAttribute(normals,i+half)).normalize()
    normals.setXYZ(i,left.x,left.y,left.z)
    normals.setXYZ(i+half,left.x,left.y,left.z)
  }
  // The launch shadow reads the non-indexed triangles around the origin.
  const terrain=grid.toNonIndexed()
  grid.dispose()
  return {terrain,stones}
}

// One batch of irregular boulders and projected contact shadows. Their long
// axis and their shadow direction differ, so they read as objects on the slope.
function scree(stones,random) {
  const xyz=[], data=[], template=new T.IcosahedronGeometry(1,0)
  const pos=template.attributes.position
  function vertex(x,y,z,kind,value) {
    xyz.push(x,y,z)
    data.push(kind,value,0)
  }
  for(const {center:p,r,slopeX,slopeZ} of stones) {
    const angle=random()*6.28, cosine=Math.cos(angle), sine=Math.sin(angle)
    const shade=.43+random()*.39
    for(let i=0;i<pos.count;i++) {
      const x=pos.getX(i)*1.18, y=pos.getY(i), z=pos.getZ(i)*.8
      const n=r*(1+.12*Math.sin(8*x+3*y-4*z+angle))
      vertex(p.x+n*(x*cosine-z*sine),p.y+n*(y*.73+.13*x),p.z+n*(x*sine+z*cosine),1,shade)
    }
    function imprint(theta,k) {
      const x=r*(1.47*Math.cos(theta)*k-.46), z=r*(1.84*Math.sin(theta)*k+.64)
      vertex(p.x+x,p.y+.019+x*slopeX+z*slopeZ,p.z+z,-1,1-k)
    }
    for(let i=0;i<8;i++) {
      imprint(0,0)
      imprint(i*Math.PI/4,1)
      imprint((i+1)*Math.PI/4,1)
    }
  }
  template.dispose()
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('bed',new T.Float32BufferAttribute(data,3))
  geo.computeVertexNormals()
  return geo
}

function rockMaterial(map) {
  return new T.ShaderMaterial({
    transparent:true,forceSinglePass:true,side:T.DoubleSide,
    uniforms:{sandstone:{value:map},visibility:{value:1},time:{value:0}},
    vertexShader:`
      attribute vec3 bed;
      varying vec3 p,n,layer,eye;
      void main(){
        p=position;
        n=normal;
        layer=bed;
        eye=cameraPosition-(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D sandstone;
      uniform float visibility,time;
      varying vec3 p,n,layer,eye;
      void main(){
        float alpha=visibility;
        vec3 rgb;
        if(layer.x<-.5){
          rgb=vec3(.023,.007,.012);
          alpha*=.75*smoothstep(.0,.68,layer.y);
        }else{
          vec3 normalDir=normalize(n);
          vec3 weights=normalDir*normalDir;
          // World-space projection on all three axes avoids streaks on cliffs.
          vec3 uv=p*.031;
          vec4 rock=texture2D(sandstone,uv.zy)*weights.x+
                    texture2D(sandstone,uv.xz)*weights.y+
                    texture2D(sandstone,uv.xy)*weights.z;
          vec4 coarse=texture2D(sandstone,(p.xz+vec2(p.y*.27,p.y*.53))*.0083);
          vec4 grit=texture2D(sandstone,(p.xz+vec2(p.y*.74,-p.y*.52))*.18);
          float grain=dot(rock,vec4(.43,.29,.19,.09))-.5;
          float strata=p.y*.23+p.z*.009+coarse.r*1.65+grain*.65;
          float fault=abs(fract(strata)-.5);
          float seam=1.-smoothstep(.018,.095+fwidth(strata),fault);
          float soil=clamp(layer.x+(coarse.g-.5)*.72+grain*.48,0.,1.);
          vec3 sand=mix(vec3(.33,.092,.041),vec3(.73,.31,.13),coarse.r);
          vec3 oxide=mix(vec3(.112,.024,.018),vec3(.46,.125,.046),coarse.g);
          vec3 albedo=mix(sand,oxide,soil)*(1.-soil*.3*seam);
          albedo*=max(.34,1.+grain*1.14+(grit.g-.5)*.27+(grit.a-.5)*.47);
          // Sun catches broken caps and slopes, with cooler fill beneath ledges.
          vec3 sun=normalize(vec3(.62,.55,-.76));
          vec3 bump=normalize(normalDir+(rock.gba-.5)*(.47+.35*soil));
          float diffuse=max(dot(sun,bump),0.);
          float ridge=mix(1.,.35,smoothstep(8.,41.,layer.z+12.*grain));
          float glint=pow(max(0.,dot(bump,normalize(sun+normalize(eye)))),33.);
          vec3 ambient=vec3(.30,.30,.44)*(.67+.33*max(0.,normalDir.y));
          vec3 radiance=vec3(1.18,.98,.78)*ridge;
          rgb=albedo*layer.y*(ambient+radiance*diffuse);
          rgb+=radiance*glint*(.018+.15*grit.a)*soil;
          // Distant airborne dust is applied to the terrain only. The rings,
          // crossing rocks and target markings retain their original contrast.
          float distanceToEye=length(eye);
          float haze=1.-exp(-max(0.,distanceToEye-28.)*.0036);
          vec2 drift=vec2(p.z*.008+time*.023,p.y*.046+coarse.r*.14);
          float dust=texture2D(sandstone,drift).r;
          vec3 air=mix(vec3(.34,.13,.087),vec3(.83,.411,.204),dust*.62+coarse.b*.38);
          rgb=mix(rgb,air,haze*(.45+.35*dust));
        }
        gl_FragColor=vec4(rgb,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
}

function valley(gates) {
  let seed=858
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const {terrain,stones}=surface(gates,random)
  const map=sandstone(random), material=rockMaterial(map)
  const floor=new T.Mesh(terrain,material), rocks=new T.Mesh(scree(stones,random),material)
  floor.name='ascent-valley'
  floor.renderOrder=-8
  rocks.name='ascent-scree'
  rocks.renderOrder=-7
  return {floor,rocks,map}
}

function atmosphere(map) {
  const sky=new T.Mesh(new T.SphereGeometry(1250,40,20),new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.BackSide,
    uniforms:{density:{value:1},sandstone:{value:map}},
    vertexShader:`
      varying vec3 ray;
      void main() {
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform float density;
      uniform sampler2D sandstone;
      void main() {
        vec3 dir=normalize(ray);
        float horizon=exp(-abs(dir.y+.012)*7.);
        float radius=length(dir-normalize(vec3(.19,.102,-1.)));
        float glow=.012/(radius*radius+.004);
        vec4 vapour=texture2D(sandstone,dir.xy*vec2(.35,1.5)+dir.z*.08);
        float veil=smoothstep(.36,.84,vapour.r*.68+vapour.g*.32);
        vec3 air=mix(vec3(.079,.12,.23),vec3(.92,.39,.19),horizon);
        air+=vec3(.31,.19,.12)*veil*smoothstep(-.12,.12,dir.y);
        air+=vec3(1.,.69,.35)*(glow+3.*(1.-smoothstep(.022,.024,radius)));
        gl_FragColor=vec4(air,density*min(.97,.44+.43*horizon+.13*veil+glow*.29));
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

// Sheet fronts live in course coordinates. Rock wakes take their positions
// from the current encounter so a destroyed boulder leaves no phantom trail.
function blowingSand(gates,map) {
  const geom=new T.InstancedBufferGeometry()
  const quad=new T.PlaneGeometry(2,2)
  geom.setIndex(quad.index)
  geom.setAttribute('position',quad.attributes.position)
  quad.dispose()
  let state=935
  const rnd=()=>((state=Math.imul(state,22695477)+1>>>0)/4294967296)
  const sites=[], shape=[]
  for(const [i,depth] of [362,1110].entries()) {
    for(let j=0;j<372;j++) {
      const d=depth-65+273*rnd()
      const k=gates.findIndex(g=>-g.z>d)
      const a=gates[k-1]??{x:0,y:0,z:0}, b=gates[k]
      const u=(d+a.z)/(a.z-b.z)
      const sheet=j<39
      sites.push(lerp(a.x,b.x,u),lerp(a.y,b.y,u)+rnd()*76-36,-d,i===0?1:-1)
      shape.push(rnd(),.12+.16*rnd(),sheet?13+28*rnd():.8+2.6*rnd(),sheet?2+7*rnd():.045+.083*rnd())
    }
  }
  for(let i=0;i<3;i++) for(let j=0;j<22;j++) {
    sites.push(rnd()-.5,rnd()-.5,rnd()-.5,3+i)
    shape.push(rnd(),1.35+rnd(),3.8+rnd()*5,2+rnd()*4)
  }
  geom.instanceCount=sites.length/4
  geom.setAttribute('site',new T.InstancedBufferAttribute(new Float32Array(sites),4))
  geom.setAttribute('shape',new T.InstancedBufferAttribute(new Float32Array(shape),4))
  const uniforms={
    time:{value:0},opacity:{value:0},direction:{value:1},sand:{value:map},
    stone:{value:Array.from({length:3},()=>new T.Vector4(0,0,0,0))},
    velocity:{value:Array.from({length:3},()=>new T.Vector3())}
  }
  const storm=new T.Mesh(geom,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time,opacity,direction;
      uniform vec4 stone[3];
      uniform vec3 velocity[3];
      attribute vec4 site,shape;
      varying vec2 localUV;
      varying float strength,wisp;
      void main(){
        float age=fract(time*shape.y+shape.x);
        vec3 center=site.xyz;
        float intensity=1.;
        float tilt=.07*cos(shape.x*27.+time);
        if(site.w>2.){
          int slot=int(site.w)-3;
          center=stone[slot].xyz-velocity[slot]*(age*.47)+site.xyz*(9.+age*18.);
          intensity=stone[slot].w;
        }else{
          center.x+=164.*(age-.5)*site.w*direction;
          center.y+=4.*sin(age*6.28+shape.x*12.);
        }
        vec4 p=modelViewMatrix*vec4(center,1.);
        p.xy+=position.xy*shape.zw;
        p.y+=tilt*position.x*shape.z;
        gl_Position=projectionMatrix*p;
        localUV=position.xy;
        wisp=step(.5,shape.w);
        float edge=smoothstep(0.,.18,min(age,1.-age));
        float range=smoothstep(5.,24.,-p.z)*(1.-smoothstep(155.,445.,-p.z));
        strength=opacity*intensity*range*edge*mix(.76,.145,wisp);
      }`,
    fragmentShader:`
      uniform sampler2D sand;
      varying vec2 localUV;
      varying float strength,wisp;
      void main(){
        float radial=max(0.,1.-dot(localUV,localUV));
        vec3 grain=texture2D(sand,.34*localUV+.47).rgb;
        float mass=mix(1.,.41+dot(grain,vec3(.71,.32,.16)),wisp);
        gl_FragColor=vec4(mix(vec3(1.8,1.,.44),vec3(.96,.48,.23),wisp),
          strength*radial*radial*mass);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  storm.name='ascent-crosswinds'
  storm.frustumCulled=false
  storm.renderOrder=-4
  return storm
}

function updateStorm(storm,r,d,end) {
  const u=storm.material.uniforms
  u.time.value=r.elapsed
  u.direction.value=r.attempt%2?-1:1
  u.opacity.value=(1-smooth(d,end-130,end))*smooth(d,20,180)
  storm.visible=u.opacity.value>0
  for(const point of u.stone.value) point.w=0
  let i=0
  for(const b of r.zoneTargets??[]) {
    if(b.type!=='fall' || b.hit || b.destroyed || b.release==null || b.targetable===false) continue
    if(i>=3) break
    u.stone.value[i].set(b.x,b.y,b.z,smooth(r.elapsed-b.release,0,.2))
    u.velocity.value[i++].set(b.vx,b.vy,0)
  }
}

// Apply a small view-only correction after the caller has positioned its chase
// camera. The cockpit owns its own view. No simulated force is applied here.
function climbView(camera,r,d,end) {
  const speed=smooth(r.ship.speed,30,210)
  const bank=(smooth(d,360,426)-smooth(d,489,588)-smooth(d,1110,1176)+smooth(d,1240,1340))
    *(r.attempt%2?-1:1)*speed*(1-smooth(d,end-120,end))
  const pitch=smooth(d,end-540,end-260)*(1-smooth(d,end-235,end))*speed
  camera.translateY(-.84*pitch+.075*bank*Math.sin(31*r.elapsed))
  camera.rotateX(.057*pitch)
  camera.rotateZ(bank*(.018+.006*Math.sin(17*r.elapsed)))
}

export function createAscent(scene,race) {
  if(race.distance!==5160) return {update(){},dispose(){}}
  const root=new T.Group()
  root.name='ascent'
  const {floor:ground,rocks,map}=valley(race.gates)
  const sky=atmosphere(map), dust=dustCloud()
  const storm=blowingSand(race.gates,map)
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  ground.add(rocks)
  root.add(ground,sky,dust,storm)
  scene.add(root)
  function update(r,dt,camera) {
    const s=r.ship, d=Math.max(0,-s.z)
    const end=r.zoneTargets||r.beacons?1620:1200
    root.visible=r.distance===5160 && d<end
    if(!root.visible) return
    updateStorm(storm,r,d,end)
    if(camera?.isPerspectiveCamera && !r.result && !reduced?.matches) climbView(camera,r,d,end)
    const launch=(ground.userData.launchDrop??0)*(1-smooth(d,0,350))
    const lift=launch+7*smooth(d,0,160)+185*smooth(d,end-480,end)
    ground.position.y=-lift
    ground.material.opacity=1-smooth(d,end-320,end)
    ground.material.uniforms.visibility.value=ground.material.opacity
    ground.material.uniforms.time.value=r.elapsed
    sky.position.copy(s)
    sky.material.uniforms.density.value=1-smooth(d,140,end-110)
    dust.visible=d<94 && s.speed>0 && launch<3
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
    if(!root.children.length) return
    root.removeFromParent()
    rocks.geometry.dispose()
    map.dispose()
    for(const item of root.children) {
      item.geometry.dispose()
      item.material.dispose()
    }
    root.clear()
  }}
}
