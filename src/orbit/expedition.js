// The survey and the climb share controls, but only the survey has a scripted
// emergency. The three escape environments overlap along the same world axis.
import * as T from 'three'
import {line} from './circuits.mjs'
import {impact} from './flight.mjs'
import {hullRadius} from './kite-barrier.mjs'
import {makeLow} from './strata-low.js'
import {makeIce} from './strata-ice.js'
import {makeHigh,makeSatellite} from './strata-high.js'

const {min,max,abs}=Math, {smoothstep:smooth,clamp}=T.MathUtils
const END=5160
const layers=['low','ice','high','final']
const labels=['붉은 협곡','얼음 구름','폐위성 궤도','마지막 잔해']
const color=x=>new T.Color(x)
const dust=color(0xbb795c), frost=color(0x839eb0), night=color(0x141927)
const still=new T.Vector3()

// Depth-tested against the opaque world, ahead of the stars but behind the
// terrain. A thin limb holds the eye level steady across consecutive strata.
function airShell(g){
 if(!g.sky)return null
 const air=new T.Mesh(new T.SphereGeometry(11600,24,12),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,transparent:true,
  uniforms:{dust:{value:0},ice:{value:0}},
  vertexShader:`varying vec3 v;
   void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 v;
   uniform float dust,ice;
   void main(){
    vec3 d=normalize(v);
    float horizon=1.-smoothstep(.0,.42,abs(d.y+.08));
    float ground=1.-smoothstep(-.28,.18,d.y);
    float haze=horizon*horizon;
    float halo=max(dot(d,normalize(vec3(.77,.51,-.72))),0.);
    vec3 sand=mix(vec3(.32,.128,.058),vec3(.092,.092,.14),smoothstep(-.08,.54,d.y));
    vec3 cloud=mix(vec3(.33,.395,.48),vec3(.029,.077,.15),smoothstep(-.08,.69,d.y));
    vec3 sky=mix(sand,cloud,ice/max(dust+ice,.0001));
    sky+=mix(vec3(.36,.215,.11),vec3(.16,.255,.32),ice)*haze;
    sky+=vec3(1.,.74,.43)*pow(halo,16.)*.36;
    gl_FragColor=vec4(sky,clamp(dust*(.82+.14*ground)+ice*(.38+.42*ground+.19*haze),0.,.97));
   }`
 }))
 air.name='Mars atmospheric limb'
 air.renderOrder=-9
 g.sky.add(air)
 return air
}

function makeClimb(scene,g,tex){
 const air=airShell(g)
 const low=makeLow(scene,g,tex), ice=makeIce(scene,g), high=makeHigh(scene,g,tex)
 const rel=new T.Vector3(),offset=new T.Vector3()
 let collisions=false
 g.zoneHit=({normal,depth,kind,velocity=still,rock})=>{
  if(!collisions||g.wreck||g.result||depth<=0)return
  g.v.sub(velocity)
  impact(g,normal,depth,kind,velocity,rock)
  g.v.add(velocity)
  g.speed=g.v.length()
 }
 function advance(dt){
  const s=-g.p.z
  const phase=s<1620?0:s<3320?1:s<4660?2:3
  g.sector=layers[phase];g.sectorLabel=labels[phase]
  g.zoneWarning=null;g.zoneFog=0;g.threat=null
  const d=1-smooth(s,1400,1840),h=smooth(s,3100,3540),i=1-d-h
  collisions=dt>0&&g.surveyStarted!==false
  low.update(dt,d,s);ice.update(dt,i,s);high.update(dt,h,s)
  collisions=false
  if(air){
   air.visible=h<1
   air.material.uniforms.dust.value=d
   air.material.uniforms.ice.value=i
  }
  if(scene.fog){
   scene.fog.color.copy(dust).lerp(frost,1-d).lerp(night,h)
   scene.fog.density=.00044+d*.00148+i*.0013+g.zoneFog*.00195
  }
  // It is a suggestion, never a force on the ship. Keep a forward look-ahead
  // under acceleration and guide a pilot who flew wide back to the last lane.
  const look=g.offCourse?65:clamp(170+g.speed*.31,180,260)
  g.missionTarget.copy(line(1,clamp(s+look,0,END)))
  const velocity=g.v
  let soonest=2.35+.25*(g.signalCount||0)
  for(const m of g.zoneTargets){
   if(!m.active||m.destroyed)continue
   rel.copy(velocity).sub(m.velocity||still);offset.copy(m.pos).sub(g.p)
   const eta=offset.dot(rel)/max(1,rel.lengthSq())
   if(eta>0&&eta<soonest&&offset.addScaledVector(rel,-eta).lengthSq()<(m.rad+10)**2){
    soonest=eta;g.threat={m,eta}
   }
  }
 }
 g.tickZones=advance
 return {
  reset(){g.offCourse=false;low.reset?.();ice.reset?.();high.reset?.();advance(0)},
  seek(){advance(0)},
  dispose(){low.dispose?.();ice.dispose?.();high.dispose?.()}
 }
}

// A recoverable relay stays at its original coordinates even if the pilot
// turns back. Only the nearest unpassed signal is highlighted. The scan volume
// is offset from the antenna, so the suggested trajectory never clips a panel.
function makeSurvey(scene,g){
 const relays=new T.Group()
 relays.name='Mars observation network';scene.add(relays)
 const radius=g.scanRadius=66
 const shard=new T.OctahedronGeometry(1.6)
 const glints=new T.BufferGeometry()
 const streaks=[]
 for(let j=0;j<12;j++){
  const a=j*2.399963,b=(j+.5)/6-1,w=Math.sqrt(1-b*b)
  for(const r of [1,1.75])streaks.push(Math.cos(a)*w*r,b*r,Math.sin(a)*w*r)
 }
 glints.setAttribute('position',new T.Float32BufferAttribute(streaks,3))
 const scanSites=[[32,11,-650],[-46,-22,-1640],[52,26,-2750]]
 const stations=scanSites.map((position,index)=>{
  const point=new T.Vector3(...position),side=index===1?-1:1
  const relay=makeSatellite()
  relay.position.copy(point).add(new T.Vector3(64*side,-14,0))
  relay.rotation.set(.23*side,-.13,.12+index*.53)
  relays.add(relay)
  const marker=new T.Mesh(shard,new T.MeshBasicMaterial({color:0xace8e2}))
  marker.position.copy(point);relays.add(marker)
  const pulse=new T.LineSegments(glints,new T.LineBasicMaterial({
   color:0xa0f0e9,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  pulse.position.copy(point);pulse.visible=false;relays.add(pulse)
  return {point,relay,marker,side,pulse}
 })
 const fallback=new T.Vector3(0,0,-4650)
 const fog=scene.fog,baseFog=fog?.density||0
 const clear=fog?.color.clone()
 function survey(dt){
  let closest=stations.length
  const s=-g.p.z
  g.zoneWarning=null
  if(fog){
   const mist=smooth(s,1760,2140)*(1-smooth(s,2460,2880))
   fog.density=baseFog+.00168*mist
   fog.color.copy(clear).lerp(frost,mist*.77)
  }
  // Deterministic motion with an opening panel visible during the first turn.
  for(let i=0;i<stations.length;i++){
   const {point,relay,marker,side,pulse}=stations[i]
   const dz=g.p.z-point.z
   // Passing a relay changes the navigation target, not its scan state.
   // A pilot can double back, including after scanning a later relay.
   const bit=1<<i
   if(!(g.signalMask&bit)){
    if(dt>0&&g.p.distanceToSquared(point)<=radius**2){
     g.signalMask|=bit
     g.lastSignalTime=g.time;g.lastSignalIndex=i
     g.signalCount++;g.pass=g.signalCount
     g.flash=.65;g.msg='조사 기록 수신'
    }else if(dz> -74&&closest===stations.length)closest=i
   }
   relay.visible=dz<1580&&dz>-440
   marker.visible=relay.visible&&i===closest
   const age=g.time-g.lastSignalTime
   pulse.visible=relay.visible&&i===g.lastSignalIndex&&age>=0&&age<.62
   if(pulse.visible){
    const t=age/.62
    pulse.scale.setScalar(2+16*(1-(1-t)**2))
    pulse.material.opacity=.95*(1-t)**2
   }
   if(!relay.visible)continue
   relay.userData.animate(g.time+i,i===0?smooth(g.time,1.8,4.5):1)
   relay.rotation.z=.12+i*.53+Math.sin(g.time*.49+i)*.35
   marker.rotation.y=g.time
   marker.rotation.z=g.time*.7+i
   const eta=dz/max(1,-g.v.z)
   if(eta>0&&eta<2.5&&abs(g.p.x-relay.position.x)<58)
    g.warnZone('관측 위성',eta,Math.sign(relay.position.x-g.p.x)||side)
   if(dt>0&&abs(dz)<55){
    // A near brush loads the entry shield, not the survey failure timer.
    const hit=relay.userData.contact?.(g.p,hullRadius(g))
    if(hit)impact(g,hit.normal,hit.depth,'metal')
   }
  }
  g.signalIndex=closest
  g.missionTarget.copy(stations[closest]?.point??fallback)
  g.scanProgress=closest<stations.length?1-smooth(g.p.distanceTo(g.missionTarget),radius,240):0
  if(g.time>27.65)g.warnZone('후방 파편 접근',max(.01,30-g.time),0)
 }
 return {
  reset(){
   g.lastSignalIndex=-1;g.lastSignalTime=-1;g.signalIndex=0;g.signalMask=0
   g.sector='survey';g.sectorLabel='화성 궤도 조사';g.signalCount=0;survey(0)
  },
  updateSurvey:survey,
  training(on){relays.visible=!on},
  seek(){survey(0)},dispose(){}
 }
}

export function createExpedition(scene,g,tex){
 g.missionTarget=new T.Vector3()
 g.zoneTargets=[]
 g.warnZone=(text,eta,side)=>{
  if(eta>=0&&Number.isFinite(eta)&&(!g.zoneWarning||eta<g.zoneWarning.eta))
   g.zoneWarning={text,eta,side}
 }
 return g.mission==='escape'?makeClimb(scene,g,tex):makeSurvey(scene,g)
}
