import * as T from 'three'
import {createCraft} from '../pilot/craft.mjs'
import {lockTarget} from '../race/race.mjs'

const tau=Math.PI*2
const clamp=x=>Math.max(0,Math.min(1,x))
function randomSource(){
  let seed=1220
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}

// Tileable turbulence shared by the high clouds, coastlines, dust and ocean.
function weather(rand){
  const size=256, field=new Float32Array(size*size), pixels=new Uint8Array(size*size*4)
  for(let n=4;n<=size;n*=2){
    const a=Float32Array.from({length:n*n},()=>rand()-.5)
    const weight=.77*Math.pow(4/n,.63)
    for(let y=0;y<size;y++){
      const v=y*n/size,j=Math.floor(v),b=(j+1)%n
      const s=(v-j)**2*(3-2*(v-j))
      for(let x=0;x<size;x++){
        const u=x*n/size,i=Math.floor(u),k=(i+1)%n
        const t=(u-i)**2*(3-2*(u-i))
        const lo=a[j*n+i]*(1-t)+a[j*n+k]*t
        const hi=a[b*n+i]*(1-t)+a[b*n+k]*t
        field[y*size+x]+=weight*(lo+(hi-lo)*s)
      }
    }
  }
  for(let i=0;i<field.length;i++){
    pixels[4*i]=255*clamp(.5+field[i])
    pixels[4*i+1]=255*clamp(.5+field[(i+21707)%field.length])
    pixels[4*i+2]=255*rand()
    pixels[4*i+3]=255
  }
  const map=new T.DataTexture(pixels,size,size)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=map.needsUpdate=true
  return map
}

function panorama(map){
  const uniforms={noiseMap:{value:map},view:{value:new T.Vector4()},frame:{value:new T.Vector4()},
    water:{value:new T.Vector4()}}
  const shader=new T.ShaderMaterial({
    uniforms,depthWrite:false,depthTest:false,
    vertexShader:`
      varying vec2 screen;
      void main(){screen=position.xy;gl_Position=vec4(screen,.999,1.);}`,
    fragmentShader:`
      varying vec2 screen;
      uniform sampler2D noiseMap;
      uniform vec4 view,frame,water;
      vec4 cell(vec2 uv){return texture2D(noiseMap,uv);}
      void main(){
        float t=frame.x, travel=frame.y, arrival=frame.z;
        vec2 p=screen*view.xy;
        p.x+=view.z*.72;
        p.y-=view.w;
        float arc=p.y+.09*p.x*p.x-.055*p.x;
        float level=arc+.045+smoothstep(.0,.72,travel)*.94;
        vec3 color=vec3(.017,.034,.087);
        vec3 noise=cell(p*.39).rgb;
        float veil=abs(p.y-.34*p.x-.29+noise.r*.3);
        color+=vec3(.16,.17,.36)*noise.g*exp(-veil*8.);
        float star=cell(p*1.08).b;
        color+=vec3(.8,.9,1.)*smoothstep(.873,.99,star);
        float dawn=exp(-5.*abs(level));
        color+=vec3(.8,.24,.11)*dawn*noise.g;
        if(level<.0){
          vec2 uv=vec2(p.x*.6+travel*.32,sqrt(-level)*1.6-travel);
          vec3 mars=cell(uv+cell(uv*.46).rg*.24).rgb;
          float ridge=.22+mars.x*.41+mars.y*.16+mars.z*.057;
          color=mix(vec3(.106,.03,.084),vec3(.92,.32,.121),ridge)*(.61+.32*p.x);
          color+=vec3(.45,.27,.12)*dawn;
        }
        color+=vec3(1.,.62,.31)*exp(-74.*abs(level));
        // A tilted globe rises directly ahead as Mars falls below the horizon.
        float size=.069+.31*travel*travel+arrival*arrival*5.;
        vec2 globe=(p-vec2(-.44+.37*travel,.115-.06*travel))/size;
        float r=length(globe);
        color+=vec3(.11,.48,1.)*exp(-15.*abs(r-1.));
        if(r<1.){
          vec3 n=vec3(globe,sqrt(1.-r*r));
          vec2 uv=vec2(.27*n.x+.17*n.y+.075*n.z+t*.002,
                       .32*n.y-.145*n.x+.27*n.z);
          vec3 land=cell(uv+cell(uv*2.).rg*.05).rgb;
          vec3 ocean=mix(vec3(.012,.091,.29),vec3(.02,.5,.71),smoothstep(.33,.61,land.r));
          vec3 earth=mix(ocean,vec3(.21,.46,.32)+land.g*.23,smoothstep(.595,.61,land.r));
          vec2 q=vec2(uv.x,uv.y*2.6)+land.rg*.14;
          float cloud=cell(q).g+cell(q*4.).r*.32;
          earth=mix(earth,vec3(.94,.99,1.),smoothstep(.68,1.01,cloud));
          float light=clamp(dot(n,vec3(.794,.425,.42))+.09,.08,1.);
          color=earth*light+vec3(.025,.043,.087);
          color+=vec3(.22,.56,1.)*pow(1.-n.z,2.)*(.27+light);
        }
        float glare=length(p-vec2(.49,.135));
        color+=vec3(1.,.68,.38)*(.026/(glare+.012)+1.-smoothstep(.018,.024,glare));
        if(arrival>.26){
          // Intersect each viewing ray with the sea. The wake stays below the
          // actual hull, even on tall phone screens with a longer camera arm.
          float h=screen.y*view.y*cos(view.w)-sin(view.w);
          vec3 air=mix(vec3(1.,.815,.675),vec3(.105,.41,.73),smoothstep(.0,.53,h));
          vec2 uv=vec2(p.x*.57,p.y*2.12);
          air+=smoothstep(.6,.95,cell(uv).r+noise.r*.15)*.27;
          air+=vec3(1.,.76,.38)*(.049/(glare+.018)+1.-smoothstep(.029,.032,glare));
          if(h<0.){
            vec2 sea=vec2(p.x,cos(view.w)+screen.y*view.y*sin(view.w))*water.x/max(.0001,-h);
            vec2 local=sea-vec2(0.,water.y);
            uv=sea*.052;
            uv.y+=t*.04+1.6*(arrival-.5*arrival*arrival);
            vec3 foam=cell(uv).rgb;
            float wave=foam.g+.27*cell(uv*3.).r+.09*foam.b;
            air=mix(vec3(.018,.19,.31),vec3(.185,.63,.74),wave);
            air+=vec3(1.,.75,.42)*smoothstep(.49,.83,wave)*exp(-abs(p.x-.49)*5.);
            air+=vec3(.51,.39,.31)*exp(18.*h);
            vec2 delta=local*vec2(.35,.26);
            air*=1.-.79*exp(-dot(delta,delta))*smoothstep(.55,.82,arrival);
            float hit=clamp((arrival-.8)*5.,0.,1.);
            float ring=length(local*vec2(1.,.81))-1.1-hit*3.6+wave*.5;
            air+=vec3(.86,.98,1.)*smoothstep(.0,.17,hit)*exp(-abs(ring)*2.)
              *(.34+foam.b)*(.93-.48*hit);
          }
          color=mix(color,air,smoothstep(.26,.63,arrival));
          color+=vec3(.37,.51,.59)*exp(-85.*(arrival-.43)*(arrival-.43));
        }
        color*=1.-.17*dot(screen,screen);
        color+=(vec3(.17,.64,.65)*frame.w+vec3(.93,.18,.03)*water.z)*pow(length(screen)*.66,4.);
        gl_FragColor=vec4(color,1.);
      }`
  })
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),shader)
  mesh.frustumCulled=false
  mesh.renderOrder=-1000
  return mesh
}

// One draw per gate. The two amber wing marks rotate with the actual scoring bank.
function hoop(){
  const xyz=[],rgba=[],indices=[]
  function band(a,b,start,span,steps,color,alpha=1,outer=alpha){
    const c=new T.Color(color)
    let k=xyz.length/3
    for(let i=0;i<=steps;i++){
      const phi=start+i*span/steps,x=Math.cos(phi),y=Math.sin(phi)
      xyz.push(x*a,y*a,0,x*b,y*b,0)
      rgba.push(c.r,c.g,c.b,alpha,c.r,c.g,c.b,outer)
      if(i)indices.push(k-2,k-1,k,k,k-1,k+1)
      k+=2
    }
  }
  band(.72,1,0,tau,88,0x2dfbff,0,.36)
  band(1.04,1.28,0,tau,88,0x16eaff,.36,0)
  band(1,1.044,0,tau,88,0xdcffff)
  band(1.044,1.089,0,tau,88,0x0e3949)
  for(let i=0;i<12;i++){
    band(1.09,1.127,i*tau/12+.06,.405,8,0x57fff5)
    band(1.128,1.165,i*tau/12+.06,.12,3,0x277c90)
    if(i%6===0){
      const a=i*tau/12
      band(1.047,1.26,a-.156,.312,8,0x162333)
      band(.69,1.49,a-.044,.088,3,0xff813d)
      band(.69,1.34,a-.014,.028,2,0xfffacc)
      band(1.25,1.31,a-.156,.312,8,0xff974f)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgba,4))
  geo.setIndex(indices)
  return geo
}

function asteroid(rand){
  const geo=new T.IcosahedronGeometry(1,1),p=geo.attributes.position
  const color=[]
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const r=.899+.077*Math.cos(31*x+5*y)+.084*Math.sin(13*y-11*z)
    p.setXYZ(i,x*r,y*r,z*r)
    if(i%3===0){
      const c=new T.Color(rand()>.91?0xef773a:0x827279).multiplyScalar(.63+rand()*.69)
      for(let j=0;j<3;j++)color.push(c.r,c.g,c.b)
    }
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3))
  geo.computeVertexNormals()
  return geo
}

// Ballistic water droplets at touchdown; a short-lived fragment cloud on a hit.
function burst(rand){
  const pieces=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({color:0xffffff}),88)
  pieces.frustumCulled=false
  const axis=new T.Object3D()
  const speeds=Array.from({length:pieces.count},()=>{
    const angle=rand()*tau, radius=.48+.52*rand()
    return [Math.cos(angle)*radius,Math.sin(angle)*radius,rand()]
  })
  function update(center,t,water,low){
    pieces.visible=t>0&&t<1
    if(!pieces.visible)return
    pieces.material.color.setHex(water?0xe1fcff:0xffac48)
    let count=0
    for(const [dx,dz,up] of speeds){
      const age=t*(1+.55*up)
      if(age>=1)continue
      const distance=water?1.8+age*5:3+age*22
      const h=water?4*age*(1-age)*(.46+1.3*up):age*31*(up-.5)
      const size=(1-age)*(water?.045+.076*up:.2+.64*up)
      axis.position.set(center.x+dx*distance,center.y+h,center.z+dz*distance)
      axis.scale.set(size,size*1.48,size)
      axis.updateMatrix()
      pieces.setMatrixAt(count++,axis.matrix)
      if(low&&count===44)break
    }
    pieces.count=count
    pieces.instanceMatrix.needsUpdate=true
  }
  return {pieces,update}
}

export function createOrbit(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(53,1,.1,1700),rand=randomSource()
  const map=weather(rand), sky=panorama(map)
  const sun=new T.DirectionalLight(0xffecd0,3.7),fill=new T.DirectionalLight(0x7edcff,3)
  sun.position.set(13,8,7)
  fill.position.set(-5,3,-7)
  const ambient=new T.HemisphereLight(0xd8e7ff,0xf18055,1.32)
  const rings=[],geometry=hoop(),opacity=[1,.56,.33,.18,.11]
  for(let i=0;i<5;i++){
    const gate=new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}))
    gate.renderOrder=6-i
    rings.push(gate)
    scene.add(gate)
  }
  const boulders=new T.InstancedMesh(asteroid(rand),new T.MeshLambertMaterial({vertexColors:true,flatShading:true}),48)
  boulders.frustumCulled=false
  const dummy=new T.Object3D()
  const effect=burst(rand)
  const lockGeo=new T.RingGeometry(1,1.082,48)
  // Four breaks keep the lock visually distinct from a navigable gate.
  lockGeo.setIndex(Array.from(lockGeo.index.array).filter((_,i)=>i%72>=18&&i%72<54))
  const lock=new T.Mesh(lockGeo,new T.MeshBasicMaterial({color:0xff642e}))
  const bolt=new T.Mesh(new T.CylinderGeometry(.26,.1,1,5).rotateX(Math.PI/2),
    new T.MeshBasicMaterial({color:0xffd373}))
  const traces=new T.BufferGeometry(),points=new T.BufferAttribute(new Float32Array(108*6),3)
  traces.setAttribute('position',points)
  const streaks=new T.LineSegments(traces,new T.LineBasicMaterial({color:0xb6eaff,transparent:true,depthWrite:false}))
  streaks.frustumCulled=false
  const distribution=Array.from({length:108},()=>{
    const angle=rand()*tau,r=11+rand()*31
    return [r*Math.cos(angle),r*Math.sin(angle),rand()*122]
  })
  scene.add(sky,ambient,sun,fill,boulders,lock,bolt,streaks,effect.pieces)
  let model,index,previous,hits,lastImpact
  const aim=new T.Vector3(),target=new T.Vector3(),waterline=new T.Vector3()
  function render(flight,time,low,arrival=0){
    const race=flight.race,{ship:s,gates,rocks,next,distance,lastGate,lastShot}=race
    if(previous!==race){
      previous=race
      lastImpact=-Infinity
      hits=race.hits
    }
    if(race.hits>hits){
      lastImpact=race.elapsed
      hits=race.hits
    }
    if(s.index!==index){
      model?.dispose()
      index=s.index
      model=createCraft(index)
      scene.add(model.root)
    }
    const travel=clamp(-s.z/distance),speed=clamp(s.speed/335)*(1-arrival)
    const fade=1-clamp(2*arrival)
    const pulse=lastGate?clamp(1-(race.elapsed-lastGate.at)*5)*fade:0
    const impact=clamp(1-(race.elapsed-lastImpact)*3.2)*fade
    const bank=s.bank+race.roll
    const roll=arrival?Math.atan2(Math.sin(bank),Math.cos(bank))*fade:bank
    const splash=clamp((arrival-.8)*5)
    const bob=.064*Math.sin(time*5)+.32*Math.sin(splash*tau)*Math.exp(-2.5*splash)
    model.root.position.set(s.x,s.y+bob,s.z)
    model.root.rotation.set(.028+.14*arrival*(1-splash),-s.bearing*fade,0,'YXZ')
    model.update({speed:s.speed*(1-arrival),boosting:s.boosting&&!arrival,bank:roll})
    const yaw=s.course*fade,back=(12.6+arrival*3)*Math.max(1,.84/camera.aspect)
    const high=back*(.27+arrival*.04)
    const pitch=.108+arrival*.062
    camera.position.set(s.x-back*Math.sin(yaw),s.y+high,s.z+back*Math.cos(yaw))
    camera.rotation.set(-pitch,-yaw,s.bank*.062*fade+.042*impact*Math.sin(time*49),'YXZ')
    camera.fov=50+speed*8+(s.boosting?4:0)*fade
    camera.updateProjectionMatrix()
    const lens=Math.tan(camera.fov*Math.PI/360)
    sky.material.uniforms.view.value.set(lens*camera.aspect,lens,yaw,pitch)
    sky.material.uniforms.frame.value.set(time,travel,arrival,pulse)
    const altitude=.34+16*clamp((.8-arrival)/.5)**2
    sky.material.uniforms.water.value.set(high+altitude,back,impact,0)
    ambient.intensity=1.41+pulse*1.48+arrival
    for(let i=0;i<rings.length;i++){
      const gate=gates[next+i],ring=rings[i]
      ring.visible=!!gate&&gate.z<s.z+back
      if(!ring.visible)continue
      ring.position.copy(gate)
      ring.rotation.z=gate.bank
      ring.scale.setScalar(race.radius)
      ring.material.opacity=opacity[i]
    }
    let count=0
    for(let i=0;i<rocks.length;i++){
      const rock=rocks[i]
      if(rock.destroyed||rock.hit||rock.z>s.z+back||s.z-rock.z>(low?720:1200))continue
      dummy.position.copy(rock)
      dummy.scale.setScalar(rock.radius)
      dummy.rotation.set(i*3.2+time*.13,i*6.7,time*.08)
      dummy.updateMatrix()
      boulders.setMatrixAt(count++,dummy.matrix)
    }
    boulders.count=count
    boulders.instanceMatrix.needsUpdate=true
    const rock=!race.result&&s.ammo&&lockTarget(race)
    lock.visible=!!rock
    if(rock){
      lock.position.copy(rock)
      lock.scale.setScalar(rock.radius*1.35)
    }
    bolt.visible=!race.result&&!!lastShot&&race.elapsed-lastShot.at<.12
    if(bolt.visible){
      aim.copy(s)
      target.set(s.x+Math.sin(s.bearing)*222,s.y,s.z-Math.cos(s.bearing)*222)
      if(lastShot.target)target.copy(lastShot.target)
      bolt.position.lerpVectors(aim,target,.5)
      bolt.scale.z=aim.distanceTo(target)
      bolt.lookAt(target)
    }
    if(arrival>0){
      waterline.set(s.x,s.y-altitude,s.z)
      effect.update(waterline,splash*.79,true,low)
    }else{
      const age=lastShot?.target?(race.elapsed-lastShot.at)*2.75:0
      effect.update(lastShot?.target,age,false,low)
    }
    streaks.visible=speed>.09
    if(streaks.visible){
      streaks.material.opacity=speed*(s.boosting?.56:.28)
      let j=0
      for(const [dx,dy,dz] of distribution){
        const z=s.z-(dz+s.z%122+122)%122
        points.setXYZ(j++,s.x+dx,s.y+dy,z)
        points.setXYZ(j++,s.x+dx,s.y+dy,z+speed*(s.boosting?11:4))
      }
      points.needsUpdate=true
    }
  }
  function dispose(){
    model?.dispose()
    boulders.dispose()
    effect.pieces.dispose()
    map.dispose()
    const geometries=new Set()
    scene.traverse(o=>{
      if(o.geometry)geometries.add(o.geometry)
      o.material?.dispose()
    })
    for(const geo of geometries)geo.dispose()
    scene.clear()
  }
  return {scene,camera,render,dispose}
}
