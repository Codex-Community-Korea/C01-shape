import * as T from 'three'

const clamp=v=>Math.max(0,Math.min(1,v))
function ease(a,b,t){
  const f=clamp((t-a)/(b-a))
  return f*f*(3-2*f)
}
const tau=Math.PI*2

// The camera crosses the limb, a layer of windblown dust, then the low haze
// above the plain. Keep one source of turbulence for the sky and the bow shock.
function atmosphere(uniforms){
  const material=new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 coord;
      void main(){coord=position.xy;gl_Position=vec4(coord,.999,1.);}`,
    fragmentShader:`
      uniform sampler2D grains;
      uniform vec4 frame;
      varying vec2 coord;
      vec3 field(vec2 p){
        return .49*texture2D(grains,p*.018).rgb+.27*texture2D(grains,p*.052).rgb+
          .15*texture2D(grains,p*.158).rgb+.09*texture2D(grains,p*.46).rgb;
      }
      void main(){
        float t=frame.x;
        vec2 pos=coord*vec2(frame.y,1.);
        float turn=.52*(1.-smoothstep(.0,.7,t));
        vec2 p=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*pos;
        float h=p.y+.118*p.x*p.x-.36-1.59*t;
        float advance=t*(.45+1.73*t);
        vec3 dust=field(vec2(p.x*.63+advance,p.y*1.2-advance*.87));
        vec3 color;
        if(h>.0){
          color=vec3(.031,.056,.112)+vec3(.11,.17,.38)*dust.g*exp(-h);
          float star=texture2D(grains,.57*p).r;
          color+=vec3(.77,.8,.95)*smoothstep(.87,.99,star);
          color+=vec3(.16,.43,.95)*exp(-h*9.);
        }else{
          vec2 ground=vec2(p.x+advance,sqrt(-h)*3.5-advance*2.);
          vec3 high=field(ground+vec2(.25,.4)*dust.bg);
          vec3 fine=field(ground*3.46+high.rg*.23);
          float mesa=smoothstep(.51,.565,high.g*.84+fine.g*.16);
          float channel=abs(.75*high.r+.25*fine.r-.57);
          float dirt=high.b*.52+fine.b*.26+mesa*.24;
          color=mix(vec3(.28,.06,.038),vec3(1.,.49,.24),dirt);
          color*=.71+.29*smoothstep(.007,.044,channel);
          color+=vec3(.62,.26,.13)*exp(h*2.4);
        }
        color+=vec3(.86,.58,.32)*exp(-abs(h)*22.);
        color+=vec3(.96,.59,.23)*exp(-5.*length(p-vec2(.47,.33)));
        // The far mountain silhouettes move more slowly than the near ridge.
        float air=smoothstep(.43,.86,t);
        if(air>0.){
          float y=pos.y+.42-.38*air;
          vec3 sky=mix(vec3(.99,.722,.587),vec3(.29,.416,.618),smoothstep(-.21,1.89,y));
          float cloud=field(vec2(pos.x*.79+t*.56,pos.y*2.9)).g;
          sky+=vec3(.91,.49,.25)*smoothstep(.55,.91,cloud)*.44;
          sky+=vec3(.78,.53,.24)*exp(-3.3*length(pos-vec2(.56,.35)));
          float far=field(vec2(pos.x*.42+t*.17,.85)).g*.36-.25;
          float near=field(vec2(pos.x*.74+t*.73,1.35)).r*.43-.49;
          sky=mix(sky,vec3(.816,.52,.415),1.-smoothstep(far-.022,far,y));
          sky=mix(sky,vec3(.70,.347,.221)+.2*cloud,1.-smoothstep(near-.022,near,y));
          sky=mix(sky,vec3(.97,.56,.31),smoothstep(.0,.72,-y)*.37);
          color=mix(color,sky,air);
        }
        float layer=exp(-26.*(t-.61)*(t-.61))*smoothstep(.18,.72,dust.r+.26*dust.g);
        color=mix(color,vec3(1.,.77,.51),.81*layer);
        color*=1.-.068*dot(coord,coord);
        gl_FragColor=vec4(color,1.);
      }`
  })
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),material)
  sky.frustumCulled=false
  sky.renderOrder=-95
  return sky
}

// Swept envelope in KITE-local metres. Thin, edge-on ionised gas appears much
// brighter than the same gas viewed straight through over the cockpit.
function shield(uniforms){
  const profile=[
    [-4.43,.028,.015],[-4.22,.43,.32],[-3.51,.87,.58],[-2.16,1.53,.93],
    [-.73,2.14,1.27],[1.1,3.16,1.73],[2.8,3.94,2.01],[5.7,4.48,2.31],
    [8.3,4.89,2.61],[12,5.5,3.18],[16.5,6.25,3.96]
  ]
  const positions=[],uv=[],indices=[]
  const n=40
  for(let i=0;i<profile.length;i++){
    const [z,w,h]=profile[i]
    for(let j=0;j<=n;j++){
      const a=j*tau/n,k=positions.length/3
      positions.push(Math.cos(a)*w,Math.sin(a)*h-.08,z)
      uv.push(j/n,(z+4.43)/20.93)
      if(i&&j)indices.push(k-n-2,k-n-1,k,k-n-2,k,k-1)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 coord;
      varying float facing;
      void main(){
        vec4 at=modelViewMatrix*vec4(position,1.);
        facing=abs(dot(normalize(normalMatrix*normal),normalize(-at.xyz)));
        coord=uv;
        gl_Position=projectionMatrix*at;
      }`,
    fragmentShader:`
      uniform sampler2D grains;
      uniform vec4 frame;
      varying vec2 coord;
      varying float facing;
      void main(){
        float u=coord.x,v=coord.y;
        float lane=v-frame.w*1.86;
        float noise=texture2D(grains,vec2(u*.65,lane*.048)).r;
        float edge=pow(1.-clamp(facing,.0,1.),3.4);
        float heat=pow(max(0.,1.-v),2.12);
        float rays=.64+.36*cos(u*163.36+sin(lane*13.)*.34);
        float brightness=(.068+edge*1.06)*heat*(.47+noise*.74)*rays;
        vec3 c=mix(vec3(1.,.157,.014),vec3(1.,.86,.45),edge*heat);
        gl_FragColor=vec4(c,brightness*frame.z);
      }`
  })
  material.forceSinglePass=true
  return new T.Mesh(geo,material)
}

// A pair of hot wing tips, the engine breach and two dimmer trailing filaments.
function streamers(uniforms){
  const pos=[],uv=[],power=[],indices=[]
  const paths=[
    [-3.39,.03,1.99,17,.24,1.1],[3.39,.03,1.99,18,.24,1.12],
    [-1.65,.64,1.69,14,.11,.68],[1.65,.64,1.69,13,.11,.79],
    [1.18,.78,.96,17,.37,1.5],[-.99,-.48,.41,11,.14,.65]
  ]
  for(const [x,y,z,length,width,amount] of paths){
    for(let i=0;i<=24;i++){
      const age=i/24,k=pos.length/3
      const r=width*(.35+Math.sqrt(age)*3.2)
      for(const side of [-1,1]){
        pos.push(x+age*x*.48,y+side*r+age*.85,z+age*length)
        uv.push((side+1)/2,age)
        power.push(amount)
      }
      if(i)indices.push(k-2,k-1,k,k,k-1,k+1)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setAttribute('power',new T.Float32BufferAttribute(power,1))
  geo.setIndex(indices)
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    vertexShader:`
      uniform vec4 frame;
      attribute float power;
      varying vec2 coord;
      varying float brightness;
      void main(){
        coord=uv;
        brightness=power;
        vec3 p=position;
        p.y+=uv.y*.44*sin(uv.y*19.-frame.w*14.+p.x);
        p.x+=uv.y*.17*sin(uv.y*11.-frame.w*9.+p.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D grains;
      uniform vec4 frame;
      varying vec2 coord;
      varying float brightness;
      void main(){
        float fade=1.-coord.y,center=1.-abs(coord.x*2.-1.);
        float filaments=texture2D(grains,vec2(coord.x*.08,coord.y*.025-frame.w*.09)).g;
        vec3 c=mix(vec3(1.,.097,.002),vec3(1.,.83,.34),center*fade*fade);
        gl_FragColor=vec4(c,frame.z*brightness*pow(center,1.75)*fade*(.5+.76*filaments));
      }`
  })
  material.forceSinglePass=true
  return new T.Mesh(geo,material)
}

function fragments(group,rand){
  const count=164
  const particles=Array.from({length:count},(_,i)=>{
    const wing=i%4<2,side=i%2?1:-1
    return {x:wing?side*3.4:1.18,y:wing?0:.79,z:wing?1.91:.95,
      offset:rand(),lifetime:.23+rand()*.62,vx:side*(.85+rand()*3.8),vy:rand()*5.1-1.65,
      vz:19+rand()*24,size:.019+rand()*.091}
  })
  const geo=new T.BufferGeometry()
  const xyz=new T.BufferAttribute(new Float32Array(count*6),3).setUsage(T.DynamicDrawUsage)
  const rgb=new T.BufferAttribute(new Float32Array(count*6),3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',xyz)
  geo.setAttribute('color',rgb)
  const sparks=new T.LineSegments(geo,new T.LineBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  const debris=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
    new T.MeshStandardMaterial({color:0x81392a,emissive:0x701406,metalness:.27}),17)
  sparks.frustumCulled=debris.frustumCulled=false
  group.add(sparks,debris)
  const item=new T.Object3D()
  return (time,heat,low)=>{
    sparks.visible=debris.visible=heat>.035
    if(!sparks.visible)return
    let n=0
    for(let i=0;i<(low?104:count);i++){
      const p=particles[i]
      const age=(time/p.lifetime+p.offset)%1
      const emit=age*p.lifetime
      const glow=(1-age)**2
      for(let j=0;j<2;j++){
        const a=emit+j*.043
        const k=i*2+j
        xyz.setXYZ(k,p.x+p.vx*a,p.y+p.vy*a-1.8*a*a,p.z+p.vz*a)
        rgb.setXYZ(k,glow*(j ? .087 : 1),glow*(j ? .012 : .48),glow*(j ? 0 : .068))
      }
      if(i%9===0&&n<debris.instanceMatrix.count){
        item.position.fromBufferAttribute(xyz,i*2)
        item.rotation.set(time*6+i,time*4-i,time*12+i)
        item.scale.set(p.size*2.72*heat,p.size*.54*heat,p.size*1.86*heat)
        item.updateMatrix()
        debris.setMatrixAt(n++,item.matrix)
      }
    }
    const active=(low?104:count)*2
    geo.setDrawRange(0,active)
    sparks.material.opacity=heat
    xyz.clearUpdateRanges()
    rgb.clearUpdateRanges()
    if(low){
      xyz.addUpdateRange(0,active*3)
      rgb.addUpdateRange(0,active*3)
    }
    xyz.needsUpdate=rgb.needsUpdate=true
    debris.count=n
    debris.instanceMatrix.clearUpdateRanges()
    if(low)debris.instanceMatrix.addUpdateRange(0,16*n)
    debris.instanceMatrix.needsUpdate=true
  }
}

export function createReentry(scene,camera,kite){
  const pivot=kite.root.parent
  const sky=scene.getObjectByName('Mars · sunrise')
  let seed=8421
  const rand=()=>((seed=Math.imul(seed,22695477)+1>>>0)/4294967296)
  const pixels=new Uint8Array(256*256*4)
  for(let i=0;i<pixels.length;i++)pixels[i]=rand()*256
  const grains=new T.DataTexture(pixels,256,256)
  grains.wrapS=grains.wrapT=T.RepeatWrapping
  grains.minFilter=grains.magFilter=T.LinearFilter
  grains.needsUpdate=true
  const uniforms={grains:{value:grains},frame:{value:new T.Vector4()}}
  const air=atmosphere(uniforms)
  const entry=new T.Group(),plasma=new T.PointLight(0xff651e,0,8,1.65)
  plasma.position.set(0,.72,-4.92)
  entry.add(plasma,shield(uniforms),streamers(uniforms))
  const updateFragments=fragments(entry,rand)
  entry.visible=air.visible=false
  scene.add(air)
  pivot.add(entry)
  const original=new T.Vector3(),orientation=new T.Quaternion()
  const damage={time:0,repaired:false,gear:0,thrust:0}
  let prior=true,last=0
  function render(progress,time,low=false){
    if(!entry.visible){
      original.copy(pivot.position)
      orientation.copy(pivot.quaternion)
      if(sky){prior=sky.visible;sky.visible=false}
    }
    last=time
    entry.visible=air.visible=true
    const t=clamp(progress)
    const hot=ease(0,.24,t)*(1-ease(.68,.98,t))
    const heat=.07+hot*(.93+.075*Math.sin(time*41))
    const turn=ease(0,.82,t),recover=ease(.53,1,t)
    const pitch=.53-.26*turn-.39*recover
    const yaw=-.43-1.02*turn+.37*recover
    const roll=-.29-.57*Math.sin(t*Math.PI)+.29*recover
    const shake=hot*.028
    pivot.rotation.set(pitch+shake*Math.cos(time*42),yaw,roll+shake*Math.sin(time*31),'ZXY')
    // The title intentionally frames the craft off-axis. Translate the dolly
    // in that same frustum so a skip never leaves a modified title camera.
    const view=camera.view,ratio=camera.aspect
    const cx=view?.enabled ? .5-view.offsetX/view.width : .5
    const cy=view?.enabled ? .5-view.offsetY/view.height : .5
    const screenH=10.8+4.1*Math.sin(t*Math.PI)+.65*recover
    const height=Math.max(screenH,(10.9+2.1*Math.sin(t*Math.PI))/ratio)
    const x=.5+.078*Math.sin(t*Math.PI)*Math.min(1,ratio)
    const y=.445+.052*t-.053*Math.sin(t*Math.PI)
    const depth=height/(2*Math.tan(camera.fov*Math.PI/360))
    pivot.position.set((x-cx)*height*ratio,(cy-y)*height,camera.position.z-depth)
    uniforms.frame.value.set(t,ratio,heat,time)
    plasma.intensity=heat*32
    damage.time=time
    damage.thrust=.042+.89*recover+.11*hot
    kite.update(damage)
    updateFragments(time,heat,low)
  }
  function reset(){
    if(!entry.visible)return
    air.visible=entry.visible=false
    if(sky)sky.visible=prior
    pivot.position.copy(original)
    pivot.quaternion.copy(orientation)
    kite.update({time:last,repaired:true,gear:0,thrust:.17})
  }
  function dispose(){
    reset()
    grains.dispose()
    for(const part of [air,entry]){
      part.removeFromParent()
      part.traverse(o=>{
        if(o.isInstancedMesh)o.dispose()
        o.geometry?.dispose()
        o.material?.dispose()
      })
    }
  }
  return {render,reset,dispose}
}
