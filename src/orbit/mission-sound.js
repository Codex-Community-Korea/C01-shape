import {Vector3} from 'three'

// Reuse the flight mixer. The hull hum, turbine, gunfire, contacts and rupture
// already have voices. This layer supplies pressure, interlocks and proximity.
const noise=new WeakMap()
const unit=n=>Math.max(0,Math.min(1,n||0))
function airBuffer(ctx){
 if(noise.has(ctx))return noise.get(ctx)
 const buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate)
 const data=buffer.getChannelData(0)
 let seed=3869
 for(let i=0;i<data.length;i++){
  seed=(Math.imul(1664525,seed)+1013904223)>>>0
  data[i]=seed/2147483648-1
 }
 noise.set(ctx,buffer)
 return buffer
}

function mixer(ctx,bus){
 const out=ctx.createGain(),air=ctx.createBufferSource()
 out.gain.value=0
 out.connect(bus)
 air.buffer=airBuffer(ctx)
 air.loop=true
 const sources=[air]
 function voice(filter,q){
  const node=filter?ctx.createBiquadFilter():ctx.createOscillator()
  if(filter){
   node.type=filter
   node.Q.value=q
   air.connect(node)
  }else sources.push(node)
  const gain=ctx.createGain(),pan=ctx.createStereoPanner()
  gain.gain.value=0
  node.connect(gain).connect(pan).connect(out)
  return {level:gain.gain,pitch:node.frequency,pan:pan.pan}
 }
 const jet=voice('lowpass',1.5),wind=voice('bandpass',.78),valve=voice('bandpass',1.1)
 const body=voice(),radio=voice()
 for(const src of sources)src.start()
 function sweep(v,from,to,level,length,side=0){
  const t=ctx.currentTime
  v.pan.setTargetAtTime(side,t,.006)
  v.pitch.cancelScheduledValues(t)
  v.pitch.setValueAtTime(from,t)
  v.pitch.exponentialRampToValueAtTime(to,t+length*.8)
  const start=Math.max(.00001,v.level.value)
  v.level.cancelScheduledValues(t)
  v.level.setValueAtTime(start,t)
  v.level.linearRampToValueAtTime(level,t+.009)
  v.level.exponentialRampToValueAtTime(.00001,t+length)
  v.level.setTargetAtTime(0,t+length,.004)
 }
 function bed(g,lab){
  const t=ctx.currentTime,launch=g.sortie?.active
  const speed=unit(g.speed/285),power=unit((launch?g.sortie.drive:g.power)*g.engineOutput)
  const boost=g.boost&&!g.impact,inside=g.cockpit
  // Let the audio clock fade the bus even when a paused lab skips every frame.
  out.gain.cancelScheduledValues(t)
  out.gain.setTargetAtTime(inside?.78:1,t,.026)
  out.gain.setTargetAtTime(0,t+.18,.021)
  jet.pitch.setTargetAtTime(116+(inside?340:575)*power+(boost?230:0),t,.08)
  jet.level.setTargetAtTime(lab?0:power*(boost?.144:.093),t,.07)
  const low=g.sector==='low',ice=g.sector==='ice'
  const atmosphere=g.mission==='escape'&&g.surveyStarted&&!g.impact
  const load=atmosphere?speed*(1+.37*unit(g.zoneFog)+.25*Number(!!g.brake)):0
  // Dense, broad buffeting gives way to a thinner ice hiss, then vacuum.
  wind.pitch.setTargetAtTime(low?205+speed*365:1330+speed*970,t,.35)
  wind.level.setTargetAtTime(load*(low?.125:ice?.051:0)*(lab?.65:1),t,.36)
  wind.pan.setTargetAtTime(Math.max(-.45,Math.min(.45,(g.wind?.x||0)/85)),t,.17)
 }
 function lock(side){
  sweep(body,side?258:182,side?83:54,.052,.155,side)
  sweep(valve,side?2520:1640,410,side?.11:.084,side?.115:.27,side)
 }
 function boost(on){
  if(on)sweep(body,136,45,.069,.39)
  sweep(valve,on?450:2490,on?1690:365,on?.113:.094,on?.24:.63)
 }
 function alert(eta,side){
  const pitch=eta<.82?950:692
  sweep(radio,pitch,pitch*1.06,eta<.82?.043:.033,.145,side*.79)
 }
 function fail(side,final){
  sweep(body,final?236:417,final?39:105,.046,final?.94:.54,side)
  sweep(valve,final?980:1700,185,.079,final?.71:.38,side)
 }
 function stop(){
  const t=ctx.currentTime,fade=ctx.state==='running'?.045:0
  out.gain.cancelScheduledValues(t)
  out.gain.setTargetAtTime(0,t,.006)
  const detach=()=>{for(const src of sources)src.disconnect();out.disconnect()}
  if(fade)air.onended=detach
  for(const src of sources)src.stop(t+fade)
  if(!fade)detach()
 }
 return {ctx,bus,bed,lock,boost,alert,fail,stop}
}

export function makeMissionSound(g,G){
 const right=new Vector3(),delta=new Vector3()
 let mix,lastAlarm=-Infinity,launchTime=0,fallTime=0
 function mute(){
  if(mix)G.audio?.effects?.stop()
  mix?.stop()
  mix=null
 }
 function reset(){
  mute()
  launchTime=fallTime=0
  lastAlarm=-Infinity
 }
 function warn(){
  let eta=g.zoneWarning?.eta??Infinity,side=g.zoneWarning?.side??0
  if(g.threat?.eta<eta&&g.threat.m?.pos){
   eta=g.threat.eta
   right.set(1,0,0).applyQuaternion(g.attitude)
   const x=delta.subVectors(g.threat.m.pos,g.p).dot(right)
   side=Math.abs(x)<1?0:Math.sign(x)
  }
  const rear=g.shieldTime-g.time
  if(g.mission==='survey'&&rear<=2.35){eta=rear;side=0}
  if(eta>0&&eta<=2.8&&g.time-lastAlarm>=.26+.22*eta){
   mix.alert(eta,Math.sign(side))
   lastAlarm=g.time
  }
 }
 function update(enabled,lab,edge){
  const {audio,settings}=G
  const ctx=audio?.ctx,bus=audio?.sfxBus
  const active=enabled&&g.mods?.sound!==false&&g.state==='run'&&!g.result&&!g.wreck&&!g.docked&&
   G.mode==='orbit'&&!G.menu&&!G.paused&&!G.testDeck?.paused&&!globalThis.document?.hidden&&
   settings.volume>0&&settings.sfx>0&&audio?.volumes?.master!==0&&audio?.volumes?.sfx!==0&&
   ctx?.state==='running'&&bus
  if(!active||mix?.ctx!==ctx||mix?.bus!==bus)mute()
  if(active){
   mix??=mixer(ctx,bus)
   mix.bed(g,lab&&!g.impact)
  }
  // Advance the event cursors even while muted. Enabling sound halfway
  // through a cut should never replay the locks or a missed engine failure.
  const launch=g.sortie?.active?g.sortie.elapsed:0,fall=g.impact?.elapsed||0
  if(mix){
   const fx=audio.effects
   if(launchTime<.34&&launch>=.34)fx?.hit('metalLatch',.21,.87,-.64)
   if(launchTime<.5&&launch>=.5)fx?.hit('metalLatch',.21,.93,.64)
   if(launchTime<2.35&&launch>=2.35)fx?.hit('spaceEngineLarge',.18,1.13)
   if(fallTime<.5&&fall>=.5)fx?.hit('impactMetal',.27,.74,.44)
   if(fallTime<1.42&&fall>=1.42)fx?.hit('lowFrequency_explosion',.27,.83)
   if(launchTime<.34&&launch>=.34)mix.lock(-.68)
   if(launchTime<.5&&launch>=.5)mix.lock(.68)
   if(launchTime<1.3&&launch>=1.3)mix.lock(0)
   if(launchTime<2.35&&launch>=2.35)mix.lock(0)
   if(fallTime<.5&&fall>=.5)mix.fail(Math.sign(g.scar?.direction?.x||0)*.66,false)
   if(fallTime<1.42&&fall>=1.42)mix.fail(0,true)
   if(!g.impact&&!g.sortie?.active&&g.surveyStarted){
    if(edge>0)fx?.hit('thrusterFire',.19,1.25,0,.46)
    if(edge<0)fx?.hit('doorOpen',.09,.77)
    if(edge&&!lab)mix.boost(edge>0)
    warn()
   }
  }
  launchTime=launch
  fallTime=fall
 }
 return {update,mute,reset}
}
