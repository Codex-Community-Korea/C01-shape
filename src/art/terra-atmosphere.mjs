import * as T from 'three'
import {random} from '../planet/terrain.mjs'
import {campSites} from './camp.mjs'
import {settlementSites} from './settlers.mjs'
import {glasshouseSite} from './terra-garden.mjs'

// A single mesh follows the actual metre grid, including its diagonal. The
// daylight lobe shortens at noon. Contact darkening stays put after sunset.
function groundPass(uniforms){
  return new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    vertexShader:`
      attribute vec4 footprint;
      varying vec4 mark;
      varying vec2 local;
      void main(){
        local=uv;
        mark=footprint;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec4 mark;
      varying vec2 local;
      uniform vec4 sunlight;
      uniform vec4 climate;
      uniform float power;
      void main(){
        vec2 p=local/mark.xy;
        vec2 v=sunlight.xy*mark.z/mark.xy;
        float f=clamp(dot(p,v)/max(.001,dot(v,v)),0.,1.);
        float r=length(p);
        float ao=(1.-smoothstep(.62,1.49,r))*.58;
        float shade=(1.-smoothstep(.68,1.03+.24*f,length(p-v*f)))*sunlight.z;
        float alpha=mark.z<0.?0.:max(ao,shade);
        float spill=1.-smoothstep(.15,1.98,r);
        float lamp=abs(mark.w)*spill*spill*power*sunlight.w;
        alpha*=1.-min(.72,lamp*1.6);
        vec3 c=mix(vec3(.004,.003,.012),vec3(.012,.025,.056),climate.x);
        vec3 lit=mark.w<0.?vec3(.06,.69,.72):vec3(1.,.42,.095);
        float fade=1.-smoothstep(44.,82.,gl_FragCoord.z/gl_FragCoord.w);
        gl_FragColor=vec4(mix(c,lit,lamp/max(.001,alpha+lamp)),min(.79,alpha+lamp)*fade);
        #include <colorspace_fragment>
      }`
  })
}

// Light caught on the outside of the glazing, rather than another point light
// per window. A facade has to face the observer for its halo to appear.
function airPass(uniforms){
  return new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec4 shape;
      attribute vec3 tint;
      varying vec3 light;
      varying vec2 corner;
      varying float strength;
      uniform vec4 sunlight;
      uniform vec4 climate;
      uniform float power;
      uniform float clock;
      void main(){
        vec4 view=modelViewMatrix*vec4(position,1.);
        float d=-view.z;
        corner=uv;
        light=tint;
        float alpha=shape.z*power*sunlight.w;
        if(shape.w<7.){
          vec2 normal=vec2(sin(shape.w),cos(shape.w));
          vec2 ray=cameraPosition.xz-position.xz;
          float facing=dot(ray,normal)/max(length(ray),.001);
          alpha*=smoothstep(.12,.68,facing);
        }
        if(shape.z<0.){
          // Low, broad banks of mist separate the silhouettes of distant lots.
          vec3 haze=mix(vec3(1.,.38,.14),vec3(.66,.83,1.),.71*climate.w);
          light=mix(haze,vec3(.26,.49,.93),climate.x);
          light=mix(light,vec3(.4,.61,.75),climate.y);
          alpha=-shape.z*(.13+.56*climate.z+.59*climate.y+.21*climate.x);
          alpha*=smoothstep(8.,22.,d);
          view.x+=.74*sin(position.x+clock*.093);
        }
        strength=alpha*smoothstep(.28,1.4,d)*(1.-smoothstep(38.,75.,d));
        view.xy+=corner*shape.xy;
        gl_Position=strength>.001?projectionMatrix*view:vec4(2.,2.,2.,1.);
      }`,
    fragmentShader:`
      varying vec2 corner;
      varying vec3 light;
      varying float strength;
      void main(){
        float r=dot(corner,corner);
        float edge=max(0.,1.-r);
        float glow=edge*edge/(1.+6.*r);
        gl_FragColor=vec4(light,strength*glow);
        #include <colorspace_fragment>
      }`
  })
}

function motes(ground,uniforms){
  const rng=random(ground.seed+412),points=[],seeds=[]
  for(let i=0;i<200;i++){
    const x=129+rng()*37,z=126+rng()*45
    points.push(x,ground.height(x,z)+.3+rng()*3.4,z)
    seeds.push(rng(),rng())
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('seed',new T.Float32BufferAttribute(seeds,2))
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float clock;
      uniform vec4 climate;
      attribute vec2 seed;
      varying float glint;
      void main(){
        float a=clock*(.16+seed.x*.23)+seed.y*60.;
        vec3 drift=vec3(1.2*sin(a*.76),.28*sin(a*2.1),.69*cos(a));
        vec4 p=modelViewMatrix*vec4(position+drift,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp((13.+seed.y*12.)/max(-p.z,.01),1.,4.);
        glint=(.52+.41*sin(a*3.))*(.13+.44*climate.z+.15*climate.w);
        glint*=smoothstep(1.,3.,-p.z)*(1.-smoothstep(12.,24.,-p.z));
      }`,
    fragmentShader:`
      varying float glint;
      void main(){
        vec2 pos=2.*gl_PointCoord-1.;
        gl_FragColor=vec4(1.,.64,.24,glint*max(0.,1.-dot(pos,pos)));
        #include <colorspace_fragment>
      }`
  })
  return new T.Points(geo,material)
}

function buildLayout(ground,buildings,camp,lots,trees,garden,seeded){
  const floor=[],offset=[],marks=[],indices=[]
  const lamps=[],coords=[],forms=[],tints=[],quads=[]
  const amber=0xffb85a,mint=0x6ef1f1
  const tint=new T.Color()
  function patch(x,z,w,d,h,spill=0){
    const x0=Math.floor(x-w*2-Math.max(0,h)*.46)
    const x1=Math.ceil(x+w*2+Math.max(0,h)*.46)
    const z0=Math.floor(z-d*2-Math.max(0,h))
    const z1=Math.ceil(z+d*2+Math.max(0,h))
    const stride=x1-x0+1
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
      const n=floor.length/3
      floor.push(i,ground.height(i,j)+.019,j)
      offset.push(i-x,j-z)
      marks.push(w,d,h,spill)
      if(i<x1&&j<z1)indices.push(n,n+stride,n+1,n+1,n+stride,n+stride+1)
    }
  }
  function glow(x,y,z,w,h,color,amount,yaw=8){
    const n=lamps.length/3
    tint.set(color)
    for(let j=0;j<4;j++){
      lamps.push(x,y,z)
      coords.push(j%2?1:-1,j<2?-1:1)
      forms.push(w,h,amount,yaw)
      tints.push(tint.r,tint.g,tint.b)
    }
    quads.push(n,n+1,n+2,n+2,n+1,n+3)
  }
  function windows(x,y,z,r,warm=amber){
    for(let j=0;j<12;j++){
      if(j===9)continue
      const a=Math.PI*j/6
      const dx=Math.sin(a),dz=Math.cos(a)
      const gold=j%4!==0
      glow(x+r*dx,y,z+r*dz,r*.56,r*.37,gold?warm:mint,.39,a)
      if(j%3===0)patch(x+(r+.66)*dx,z+(r+.66)*dz,.98,.99,-1,gold?.58:-.26)
    }
  }
  for(const {kind,x,z,radius} of [...buildings,...camp,...lots]){
    const y=ground.height(x,z)
    if(kind==='hab'||kind==='shelter'){
      patch(x,z,1.48,1.48,2.6)
      windows(x,y+(kind==='hab'?1.29:1.48),z,1.29)
    }else if(kind==='house'||kind==='home1'||kind==='home2'){
      const gallery=kind==='house'
      patch(x,z,radius,radius,3.32)
      windows(x,y+(gallery?1.82:1.58),z,gallery?2.41:1.907)
    }else if(kind==='greenhouse'){
      patch(x,z,1.43,1.43,1.86)
      patch(x+1.95,z,.64,.56,.12)
      for(let i=0;i<4;i++){
        const a=i*Math.PI/2-.65
        glow(x+Math.sin(a)*1.15,y+.83,z+Math.cos(a)*1.15,.72,.47,mint,.31,a)
      }
      glow(x,y+1.51,z,1.39,.96,amber,.28)
      patch(x,z+1.35,1.25,1.12,-1,.49)
      if(seeded)glow(x,y+2.24,z-1.25,.71,.66,mint,.73)
    }else if(kind==='solar'){
      patch(x,z,1.23,.99,1.96)
    }else if(kind==='lamp'){
      patch(x,z,.35,.35,3.24)
      for(const dx of [-.516,.516])glow(x+dx,y+3.25,z+.18,1.04,.78,amber,.87)
      patch(x,z+.83,1.83,1.89,-1,.75)
    }else{
      const r=radius||1
      patch(x,z,r,r,kind==='dock'||kind==='pad'?.52:Math.min(r*1.91,3.6))
    }
  }
  for(const tree of trees)if(tree.kind==='tree')patch(tree.x,tree.z,.93,.9,2.41)
  if(garden){
    const {x,z}=glasshouseSite,y=ground.height(x,z)
    patch(x,z,2.26,1.19,2.11)
    patch(x,z+1.11,1.84,.95,-1,.57)
    for(const side of [-1,1]){
      for(const dx of [-1.26,0,1.26]){
        glow(x+dx,y+2.034,z+side*.394,1.05,.54,amber,.54)
        glow(x+dx,y+.68,z+side*.9,.71,.23,mint,.19)
      }
    }
  }
  // Lead from the boarding ramp to the residential entrance along the southern
  // edge. The separate settlement promenade starts farther east.
  if(buildings.length>=2){
    for(let j=0;j<=10;j++){
      const x=138.35+j*1.28,z=145+3.15*Math.sin(j*Math.PI/10)
      const y=ground.height(x,z)
      const guide=j%5===0
      glow(x,y+.08,z,.26,.15,guide?amber:mint,.96)
      patch(x,z,.5,.38,-1,guide?.47:-.37)
    }
  }
  const rng=random(ground.seed+331)
  for(let j=0;j<12;j++){
    const a=j*Math.PI/6
    const x=149+29*Math.sin(a),z=147+32*Math.cos(a)
    glow(x,ground.height(x,z)+1.4,z,10+6*rng(),2.4+2*rng(),amber,-.21)
  }
  function mesh(points,uv,index){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(points,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(index)
    g.computeBoundingSphere()
    return g
  }
  const soil=mesh(floor,offset,indices),mist=mesh(lamps,coords,quads)
  soil.setAttribute('footprint',new T.Float32BufferAttribute(marks,4))
  mist.setAttribute('shape',new T.Float32BufferAttribute(forms,4))
  mist.setAttribute('tint',new T.Float32BufferAttribute(tints,3))
  mist.boundingSphere.radius+=16
  return {soil,mist}
}

// Both passes share a sun vector with the local dust field. No renderer hooks,
// scene light edits, world fog changes or global post-processing are needed.
export function createTerraAtmosphere(scene,ground){
  const root=new T.Group()
  root.name='Settlement · shadow and air'
  scene.add(root)
  const still=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  const uniforms={
    sunlight:{value:new T.Vector4()},climate:{value:new T.Vector4()},
    power:{value:0},clock:{value:0}
  }
  const soil=new T.Mesh(new T.BufferGeometry(),groundPass(uniforms))
  const glow=new T.Mesh(new T.BufferGeometry(),airPass(uniforms))
  const dust=motes(ground,uniforms)
  soil.renderOrder=-1
  glow.renderOrder=2
  dust.renderOrder=3
  root.add(soil,glow,dust)
  let last,previousCamp,previousLots,previousTrees,previousCut,previousGarden,previousSeed,count
  function reset(){
    root.visible=false
    last=null
  }
  function render(e,t,time,hour,low=false,context={}){
    if(!e.buildings.length)return reset()
    const eye=context.camera?.position??context.pilot
    if(eye&&Math.hypot(eye.x-149,eye.z-147)>96){root.visible=false;return}
    const garden=!!t&&e.buildings[2]?.kind==='greenhouse'
    const camp=campSites(context.test),lots=settlementSites(t)
    const obstacles=context.obstacles??[]
    const cut=t?.cut?.length??0,seeded=!!t?.seeded
    if(e!==last||count!==e.buildings.length||previousCamp!==camp||previousLots!==lots||
       previousTrees!==obstacles.length||previousCut!==cut||previousGarden!==garden||previousSeed!==seeded){
      const layout=buildLayout(ground,e.buildings,camp,lots,obstacles,garden,seeded)
      soil.geometry.dispose()
      glow.geometry.dispose()
      soil.geometry=layout.soil
      glow.geometry=layout.mist
      last=e
      count=e.buildings.length
      previousCamp=camp
      previousLots=lots
      previousTrees=obstacles.length
      previousCut=cut
      previousGarden=garden
      previousSeed=seeded
    }
    const angle=(hour-6)*Math.PI/12,elevation=Math.sin(angle)
    const day=T.MathUtils.smoothstep(elevation,-.2,.22)
    const dusk=1-T.MathUtils.smoothstep(Math.abs(elevation),.02,.44)
    const rain=context.shot==='rain'?1:(t?.rain??0)
    const projection=.99/(1+.65*Math.max(0,elevation))
    const strength=(low ? .46 : .21)*day*(1-rain*.78)
    uniforms.sunlight.value.set(.32*projection,Math.cos(angle)*projection,strength,
      1-.8*day+.27*dusk+.12*rain)
    const maturity=.5*(t?.life??0)+.35*(t?.air??0)+.15*(t?.warmth??0)
    uniforms.climate.value.set(1-day,rain,dusk,maturity)
    uniforms.power.value=(t?.powered??(e.power>0))?1:0
    uniforms.clock.value=still?0:time
    root.visible=true
    dust.visible=!still&&rain<.54&&day>.04
    dust.geometry.setDrawRange(0,low?65:200)
  }
  reset()
  return {reset,render}
}

// Each row is [delay, duration, start Hz, end Hz, level, attack]. Zero
// frequency denotes filtered air, with the fourth column setting its colour.
// A chord and its foley share one short buffer and a single playback voice.
const foley={
  harvest:[[0,.26,720,940,.065,.01],[.082,.42,1175,1171,.04,.013]],
  seed:[[0,.25,0,.58,.087,.01],[.08,.48,311,640,.047,.07],[.19,.28,932,1280,.03,.04]],
  approach:[[0,1.16,0,.125,.24,.72],[0,1.21,129,65,.049,.81]],
  splash:[[0,.93,93,35,.14,.01],[0,1.34,0,.19,.35,.075],[.13,.97,0,.76,.107,.14]],
  drizzle:[[0,1.29,0,.9,.04,.32],[.05,.16,1530,995,.021,.005],[.27,.2,1850,920,.018,.003],[.51,.19,1300,840,.014,.004]],
  unseal:[[0,.071,850,270,.084,.002],[.073,.052,640,398,.051,.003],[.087,.55,0,.64,.096,.04]],
  inhale:[[0,1,0,.46,.093,.58],[.04,.96,191,282,.012,.65]],
  exhale:[[0,1.12,0,.25,.106,.24],[.02,1.06,186,124,.016,.14]],
  seal:[[0,.12,225,93,.073,.003],[.048,.19,0,.44,.07,.014]],
  brake:[[0,1.41,0,.11,.39,.57],[0,1.42,103,47,.077,.62]],
  hatch:[[0,.29,107,51,.106,.004],[.13,.62,0,.5,.092,.079],[.13,.73,386,188,.025,.04]],
  greet:[[0,.21,541,689,.048,.022],[.15,.27,676,919,.038,.027],[.32,.3,912,733,.031,.031]],
  depart:[[0,1.21,0,.15,.29,.45],[0,1.23,46,118,.061,.47]],
  meteor:[[0,.76,122,29,.14,.007],[0,.91,0,.28,.29,.011],[.11,.61,0,.085,.32,.02]],
  shield:[[0,.24,935,271,.056,.01],[.04,.38,0,.6,.078,.041]],
  supply:[[0,.2,175,75,.088,.007],[.02,.42,0,.24,.17,.04]],
  geyser:[[0,1.18,0,.31,.234,.48],[.23,.96,0,.8,.067,.28],[0,.78,61,133,.046,.17]],
  vortex:[[0,.81,0,.14,.15,.18],[.1,.66,0,.53,.055,.28],[.02,.8,97,344,.036,.11]],
  pet1:[[0,.1,0,.66,.034,.012],[.018,.21,439,733,.052,.016],[.072,.18,937,849,.02,.015]],
  pet2:[[0,.11,0,.69,.028,.013],[.023,.22,554,881,.048,.02],[.107,.19,986,737,.029,.013]],
  pet3:[[0,.32,653,659,.041,.015],[.04,.37,775,784,.034,.02],[.081,.41,984,988,.031,.022]],
  city:[[0,.68,391,392,.041,.021],[.103,.78,493,494,.04,.021],[.215,.91,586,587,.036,.023],[.347,1.11,880,876,.029,.059]],
  wetland:[[0,.87,0,.26,.093,.128],[.046,.19,435,819,.044,.006],[.149,.23,593,1158,.031,.009],[.356,.31,783,1468,.021,.01]],
  bloom:[[0,.28,612,1266,.038,.018],[.11,.53,989,988,.035,.039],[.17,.46,1319,1316,.019,.041]],
  storm:[[0,1.35,0,.09,.38,.51],[.11,1.27,0,.42,.076,.69]],
  fault:[[0,.17,415,392,.04,.007],[.16,.22,311,292,.035,.006]]
}

function makeCue(ctx,id){
  const rate=16000,rows=foley[id],rng=random(1237)
  const length=Math.max(...rows.map(([at,duration])=>at+duration))
  const clip=ctx.createBuffer(1,Math.ceil(rate*length),rate)
  const data=clip.getChannelData(0)
  for(const [at,duration,from,to,volume,attack] of rows){
    const start=Math.round(at*rate),count=Math.round(duration*rate)
    let air=0
    for(let i=0;i<count;i++){
      const t=i/rate,p=t/duration
      const envelope=t<attack?t/attack:((duration-t)/(duration-attack))**3
      const signal=from?Math.sin(2*Math.PI*t*(from+(to-from)*p*.5)):
        (air+=to*(2*rng()-1-air))
      data[start+i]+=volume*envelope*signal
    }
  }
  return clip
}

// Trigger from actual progress, never from a wall-clock timer or a frame count.
// Interrupted scenes therefore cannot leave a sequence of queued sounds behind.
function cueAt(a,b){
  const crosses=(prev,next,at)=>prev<at&&next>=at
  if(a.kind===b.kind&&b.age>=a.age){
    if(b.kind==='vortex'&&b.launched&&!a.launched)return 'vortex'
    if(b.kind==='herd'&&Number.isInteger(b.pets)&&b.pets>a.pets&&b.pets<=3)return 'pet'+b.pets
  }
  if(a.celebration===null&&b.celebration!==null)return 'city'
  if(a.wetland===0&&b.wetland>0)return 'wetland'
  if(crosses(a.wetland,b.wetland,1))return 'bloom'
  if(crosses(a.breath,b.breath,.74))return 'unseal'
  if(crosses(a.breath,b.breath,2.16))return 'inhale'
  if(crosses(a.breath,b.breath,3.24))return 'exhale'
  if(crosses(a.breath,b.breath,5.73))return 'seal'
  if(crosses(a.comet,b.comet,1))return 'splash'
  if(crosses(a.comet,b.comet,.934))return 'approach'
  if(b.impact>0&&crosses(a.rain,b.rain,.39))return 'drizzle'
  if(crosses(a.flight,b.flight,2.26))return 'brake'
  if(crosses(a.flight,b.flight,3.68))return 'hatch'
  if(crosses(a.flight,b.flight,5.08))return 'greet'
  if(crosses(a.flight,b.flight,10.39))return 'depart'
  if(b.kind&&a.kind===b.kind){
    if(b.kind==='meteor'&&crosses(a.age,b.age,18))return b.countered?'shield':'meteor'
    if(b.kind==='geyser'&&crosses(a.age,b.age,3.25))return 'geyser'
    if(!b.countered&&(b.kind==='supply'||b.kind==='storm')&&crosses(a.age,b.age,6))return b.kind
  }
  if(!a.damaged&&b.damaged)return 'fault'
  if(b.seeded&&crosses(a.elapsed,b.elapsed,.33))return 'seed'
  if(!b.seeded&&b.harvest>a.harvest&&(a.harvest===0||b.checkpoint===1))return 'harvest'
}

export function createTerraSound(radio){
  const clips=new Map(),playing=new Map()
  let previous
  function reset(){
    previous=null
    for(const [voice,pan] of playing){
      voice.onended=null
      try{voice.stop()}catch{}
      voice.disconnect()
      pan?.disconnect()
    }
    playing.clear()
  }
  function render(e,t,time,hour,low,context={}){
    const output=radio?.effectsOutput,ctx=output?.context
    const silent=!t||radio?.muted||context.paused||globalThis.document?.hidden
    // After a B-menu action the radio resumes just after the first world draw.
    // Keep that edge for one frame only, never across a mute, tab hide or reload.
    if(!silent&&!output&&previous&&!previous.wait){
      previous.wait=true
      return
    }
    if(silent||ctx?.state!=='running'){
      if(previous)reset()
      return
    }
    const s=e?.terra,event=t.event
    const next={
      e,time,shotTime:t.shotTime,checkpoint:t.checkpoint??s?.checkpoint,
      harvest:s?.harvested??t.food,seeded:t.seeded,elapsed:t.elapsed,
      comet:t.comet??-1,impact:t.impact,rain:t.rain,
      breath:t.firstBreath>0?6.5-t.firstBreath:-1,
      flight:t.arrival==null?-1:t.arrival*14,
      launched:event?.launched,pets:event?.pets??0,x:event?.x,z:event?.z,
      celebration:Number.isFinite(t.celebration)?t.celebration:null,wetland:t.wetland??0,
      kind:event?.kind,age:event?.age??0,countered:event?.countered,damaged:t.utilities?.damaged
    }
    const prev=previous
    if(!prev||prev.e!==e||prev.checkpoint!==next.checkpoint||next.shotTime<prev.shotTime||
       time<prev.time||time-prev.time>.8){
      if(prev)reset()
      previous=next
      return
    }
    previous=next
    const id=cueAt(prev,next)
    if(!id||playing.size>=2)return
    try{
      if(!clips.has(id))clips.set(id,makeCue(ctx,id))
      const voice=ctx.createBufferSource()
      voice.buffer=clips.get(id)
      // The herd target advances immediately, so localise the reply at the
      // creature just touched, using the previous frame's position.
      let pan
      const p=context.pilot,basis=context.camera?.matrixWorld?.elements
      if(ctx.createStereoPanner&&p&&basis&&(id==='vortex'||id.startsWith('pet'))){
        const x=prev.x-p.x,z=prev.z-p.z
        const side=(x*basis[0]+z*basis[2])/Math.max(1,Math.hypot(x,z))
        if(Number.isFinite(side)){
          pan=ctx.createStereoPanner()
          pan.pan.value=.42*side
          if(id==='vortex'){
            pan.pan.setValueAtTime(.42*side,ctx.currentTime)
            pan.pan.linearRampToValueAtTime(-.47,ctx.currentTime+.19)
            pan.pan.linearRampToValueAtTime(.43,ctx.currentTime+.48)
            pan.pan.linearRampToValueAtTime(0,ctx.currentTime+.8)
          }
          pan.connect(output)
        }
      }
      voice.connect(pan??output)
      voice.onended=()=>{playing.delete(voice);voice.disconnect();pan?.disconnect()}
      playing.set(voice,pan)
      voice.start()
    }catch{reset()}
  }
  return {reset,render}
}
