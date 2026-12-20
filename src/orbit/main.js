import { PREFIX } from '../campaign/slots.mjs'
import { orbitSize, fitOrbit, fitHud, fitScene, OrbitFrames } from './render-budget.mjs'
import { fitSurfaceOutput } from '../render/shared-output.js'
import {pursuit} from './pursuit.js'
import {wake,minerals} from './space-weather.js'
import {drydock} from './drydock.js'
import {hullShadows,localLight} from './illumination.js'
import {prepareFlight} from './flight-programs.js'
import {entryAir} from './entry-air.js'
import {hangar} from './hangar.js'
import {cut} from '../cuts.js'
import {hover} from './berth.js'
import {mods,sortie,engineLayers,reduced} from './sortie.js'
import {reviewFleet} from './fleet-review.js'
import {nozzleActuators} from './outfit.js'
import {initSystems,restoreCheckpoint} from './damage.mjs'
import {makeFracture} from './fracture.js'
import {FXAAShader} from 'three/addons/shaders/FXAAShader.js'
import {makeImpacts} from './impacts.js'
import {contactFeedback,soundImpact,rupture} from './contact.js'
import {routes,order,line,environment,resetConditions,makeHazards,moveHazard,reward} from './circuits.mjs'
import {skyline,cloudBanks} from './atmosphere.js'
import {landscape,city,geysers} from './land.js'
import {traffic,solarFlares} from './traffic.js'
import {initPilot,flip,dragStick,flightCode,pilotInput,pilot as simulatePilot,rocks,dock,crossGate,spin as portSpin,axis} from './flight.mjs'
import {port,jets3D} from './port.js'
import {celestial} from './sky.js'
import {drawNav,drawRoute} from './navigation.js'
import {jetColors} from './exhaust.js'
import {plume,setupScene,flyCam,cockpitFit,instrument,inCabin} from './cinema.js'
import {createExpedition} from './expedition.js'
import {missionBrief} from './mission-brief.js'
import {makeLumi} from './lumi-flight.js'
import {makeMissionMotion} from './mission-motion.js'
import {updateSurveyGuide,drawSurveyGuide} from './survey-guide.js'
import {ships, nameOf, raster, loadHull} from './fleet.js'
import {Lesson} from './lesson.js'
import {beginApproach, approachTick, flightPlan, drawApproach, FALL_SECONDS} from './approach.js'
import {approachSpec,ENTRY_OUTPUT} from './powertrain.mjs'
import {armRace,raceTick,targetRock,weaponNotice} from './breakout.mjs'
import {createLaunchTransfer} from './launch-transfer.js'
import {createEscapeEnemies} from './escape-enemies.js'
import {createFlightScore} from '../audio/flight-score.js'
import {createCombatAudio} from './escape-audio.js'
import {drawEscapeEnemies} from './escape-hud.js'
import {raceBrief,raceEffects,raceHUD} from './race-view.js'
import {PHYSICS_STEP} from '../core/constants.js'
import shell from './shell.html?raw'
import * as T from 'three'
import {studioMap} from './studio-map.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import jets from './engines.json'
import * as binary from './binary.js'
// The canvas moves between the hangar, flight and surface scenes. Only the
// instruments live in a shadow tree so the two sets of HUD selectors stay local.
export function createOrbit(G, onReturn) {
const host=document.createElement('div')
host.id='orbit'; host.hidden=true
host.style.cssText='position:fixed;inset:0;z-index:100'
document.body.append(host)
const root=host.attachShadow({mode:'open'})
root.innerHTML=shell
const $=s=>root.querySelector(s), el=id=>root.getElementById(id), deck=el('deck')
const font=new FontFace('grid','url('+binary.data['barlow.ttf']+')')
document.fonts.add(font);font.load()
let story=false,trial=null,trained=false
if(!G.testMode)try{trained=localStorage.getItem(PREFIX+'pilot')==='1'}catch{}
const active=()=>G.mode==='orbit'

const keys='ABCDEF', fmt=n=>n.toLocaleString('en-US'),storeId=PREFIX+'hangar.v1'
let save={cash:125000,owned:[0],pick:0,best:{}}
if(!G.testMode)try{
 const d=JSON.parse(localStorage.getItem(storeId)||'{}')
 if(Number.isSafeInteger(d.cash)&&d.cash>=0)save.cash=d.cash
 if(Array.isArray(d.owned))save.owned=[...new Set([0,...d.owned.filter(i=>Number.isInteger(i)&&ships[i])])]
 if(save.owned.includes(d.pick))save.pick=d.pick
 for(const [k,v] of Object.entries(d.best||{}))if(Number.isFinite(v)&&v>0)save.best[k]=v
}catch{}
function persist(){if(G.testMode)return;try{localStorage.setItem(storeId,JSON.stringify(save))}catch{}}
let ix=save.pick??1,tab=0,sound=false,audio,hum,gain,live=false,world,game
let engine,inspectionTime=0
const rack=el('rack'),stage=el('stage'),flight=el('flight'),dialog=el('dialog'),nav=[...root.querySelectorAll('nav button')],canvas=el('hud'),ctx=canvas.getContext('2d')
function beep(hz=600,duration=.09,volume=.025){
 if(!sound)return
 const tone=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime
 tone.frequency.value=hz;tone.frequency.exponentialRampToValueAtTime(hz*1.4,t+duration)
 g.gain.setValueAtTime(volume,t);g.gain.exponentialRampToValueAtTime(.00001,t+duration)
 tone.connect(g).connect(G.audio.sfxBus);tone.start();tone.stop(t+duration)
}
el('sound').onclick=()=>{
 if(!G.audio.ctx)return
 if(!audio){audio=G.audio.ctx;hum=audio.createOscillator();gain=audio.createGain();gain.gain.value=0;hum.type='triangle';hum.connect(gain).connect(G.audio.sfxBus);hum.start()}
 if(mods.sound&&!engine)engine=engineLayers(audio,gain)
 sound=!sound;if(!sound)gain.gain.setTargetAtTime(0,audio.currentTime,.04);beep();el('sound').textContent=sound?'사운드 끄기':'사운드 켜기'
 if(!sound){game?.motion?.mute();game?.combatAudio?.stop();stopScore()}
}
function modal(title,text,fn){
 dialog.innerHTML='<h2>'+title+'</h2><p>'+text+'</p><div class="row">'+(fn?'<button style="width:50%">취소</button>':'')+'<button class="primary">확인</button></div>'
 dialog.querySelector('button').onclick=()=>dialog.close()
 dialog.querySelector('.primary').onclick=()=>{dialog.close();fn?.()}
 dialog.showModal()
}
el('credit').onclick=()=>modal('ORBIT GRID','여섯 기체의 외관·조종석·주행은 생성한 콘셉트 원화예요. 3D 보기와 시험 비행에서는 Blender로 제작한 모델을 사용해요.<br><br>행성과 은하수　<a href="https://www.solarsystemscope.com/textures/" target="_blank">Solar System Scope</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC BY 4.0</a> · 조명 및 색상 조정<br>스튜디오 조명과 암석　<a href="https://polyhaven.com/" target="_blank">Poly Haven</a> · CC0<br>렌더링　<a href="licenses/three.txt" download="three.txt">Three.js</a> · MIT<br>서체　<a href="licenses/Barlow.txt" download="Barlow.txt">Barlow Condensed</a> · OFL')
function focusShip(){
 const card=rack.children[ix]
 card.focus({preventScroll:true})
 card.scrollIntoView({block:'nearest',inline:'nearest'})
}
el('reset').onclick=()=>modal('구매 내역 초기화','비행 기록은 유지하고 기체와 크레딧을 처음 상태로 되돌릴까요?',()=>{
 Object.assign(save,{cash:125000,owned:[0],pick:0})
 persist();show(save.pick);focusShip()
})
el('buy').onclick=()=>{
 const act=()=>{
  if(!save.owned.includes(ix)){save.cash-=ships[ix][6];save.owned.push(ix)}
  save.pick=ix;persist();beep(930);show();focusShip()
 }
 if(save.owned.includes(ix))act()
 else modal(ships[ix][0]+' 구매',fmt(ships[ix][6])+' CR을 사용해 이 기체를 구매하고 기본 기체로 지정할까요?',act)
}
el('course').innerHTML=order.map((i,n)=>'<option value="'+i+'">'+String(n+1).padStart(2,'0')+'　'+routes[i][0]+'　 /　'+routes[i][1]+'</option>').join('')
function describe(){
 const k=+el('course').value
 el('courseInfo').innerHTML='<span>'+'★'.repeat(routes[k][4])+'☆'.repeat(5-routes[k][4])+'</span> '+routes[k][6]
}
el('course').onchange=describe;describe()
const chooser=el('circuits')
for(const [n,i] of order.entries()){
 const [name,code,,,rank,,hint]=routes[i],item=document.createElement('button')
 item.value=i
 item.innerHTML='<img src="'+binary.data['circuits/'+i+'.jpg']+'" alt=""><b>'+String(n+1).padStart(2,'0')+'　'+code+'</b><span class="row">'+name+'<small>'+'★'.repeat(rank)+'</small></span>'
 item.onfocus=item.onmouseenter=()=>el('tips').textContent=name+'　/　'+hint
 item.onclick=()=>{el('course').value=i;describe();chooser.close()}
 el('circuitGrid').appendChild(item)
}
el('dismiss').onclick=()=>chooser.close()
const grid=el('circuitGrid')
function focusCourse(item){
 item.focus({preventScroll:true})
 item.scrollIntoView({block:'nearest',inline:'nearest'})
}
grid.onkeydown=e=>{
 if(e.defaultPrevented||e.isComposing||e.altKey||e.metaKey||e.ctrlKey)return
 const key=({KeyA:'ArrowLeft',KeyD:'ArrowRight',KeyW:'ArrowUp',KeyS:'ArrowDown'})[e.code]||e.code
 if(!key.startsWith('Arrow')&&key!=='Home'&&key!=='End')return
 const items=[...grid.children],index=items.indexOf(root.activeElement)
 if(index<0)return
 e.preventDefault()
 // Use the rendered rows so changing orientation also changes the stride.
 const columns=items.filter(b=>b.offsetTop===items[0].offsetTop).length
 const next={ArrowLeft:index-1,ArrowRight:index+1,ArrowUp:index-columns,
  ArrowDown:index+columns,Home:0,End:items.length-1}[key]
 if(items[next])focusCourse(items[next])
}
el('browse').onclick=()=>{
 for(const item of grid.children)item.setAttribute('aria-pressed',item.value===el('course').value)
 chooser.showModal()
 focusCourse(grid.querySelector('[aria-pressed=true]'))
}

function show(idx=ix,v=tab){
 ix=(idx+6)%6;tab=v
 const [name,no,cls,color,bio,base,cost]=ships[ix],own=save.owned.includes(ix)
 const stats=story?approachSpec(base):base
 deck.style.setProperty('--accent',color)
 el('balance').textContent=fmt(save.cash)+' CR'
 el('series').textContent=story?cls+'　 /　노후 엔진 '+Math.round(100*ENTRY_OUTPUT)+'%':'TYPE '+keys[ix]+'　 /　'+cls
 $('h1').innerHTML=name+' <span>'+no+'</span>'
 el('bio').textContent=bio
 el('spec').innerHTML=stats.map((n,i)=>'<div>'+['최고 속도','가속력','선회력','안정성'][i]+'<i style="--w:'+n/(i?1:3.55)+'%"></i><b>'+n+(i?'':' m/s')+'</b></div>').join('')
 el('buy').textContent=save.pick===ix?'✓　기본 기체':own?'기본 기체로 지정':cost>save.cash?'크레딧 부족　'+fmt(cost)+' CR':'기체 구매　 /　'+fmt(cost)+' CR'
 el('buy').disabled=save.pick===ix||(!own&&cost>save.cash)
 el('stepLabel').textContent=story?'기체 선택':'비행 훈련'
 el('handling').textContent=['안정성 우선','추천 기체 · 균형 잡힌 조종','가속력 1위','선회력 1위','장거리 비행','최고 속도 1위'][ix]
 el('collection').textContent=story?'비행 가능 기체　'+(ix+1)+' / '+ships.length:'FLEET　 /　보유 '+save.owned.length+' ⁄ 6'
 // Keep the six decoded portraits and their buttons across selections.
 if(!rack.childElementCount){
  rack.innerHTML=ships.map(([n],i)=>'<button><span class="thumb"><span class="plate"><img alt="" src="'+binary.data['portraits/'+keys[i]+'.jpg']+'"></span><em>'+keys[i]+'</em></span><span class="row"><b>'+n+'</b><small></small></span></button>').join('')
  ;[...rack.children].forEach((b,i)=>b.onclick=()=>select(i))
 }
 ships.forEach(([,number,,,,,price],i)=>{
  const button=rack.children[i]
  button.setAttribute('aria-pressed',String(ix===i))
  button.classList.toggle('on',ix===i)
  button.querySelector('small').textContent=story?number:save.pick===i?'기본':save.owned.includes(i)?'보유':fmt(price)
 })
 if(mods.fleet)reviewFleet(root,ships,ix,story?approachSpec:undefined)
 setView(tab)
 if(!live && ship && world===token && stage.dataset.hull===keys[ix])resize()
 else enter(false)
}
function select(i){beep(400+i*35);show(i)}
function setView(index){
 tab=index
 nav.forEach((b,i)=>{
  b.classList.toggle('active',i===tab)
  b.setAttribute('aria-pressed',String(i===tab))
 })
 const long=ix===0||ix===5
 const preset=[
  [.81,.39,mods.fleet&&ix===1?16.6:14.9,0,0,0],
  [.47,.42,long?7.25:6.85,ix===5?-1.25:0,.28,long?-1.72:-.62],
  [2.78,.25,11.7,ix===5?.82:0,.08,2.1],
  [0,1.561,19.9,0,0,0]
 ][index]
 ;[angle,elev,dist]=preset
 lookTarget.set(...preset.slice(3))
 spin(index===0&&!reduced.matches)
}
function spin(on){
 orbit=on
 const b=el('spin')
 b.textContent=orbit?'회전 멈춤':'자동 회전'
 b.setAttribute('aria-pressed',String(orbit))
}
nav.forEach((b,i)=>b.onclick=()=>setView(i))
el('left').onclick=()=>select(ix-1);el('right').onclick=()=>select(ix+1)
el('spin').onclick=()=>spin(!orbit)
el('resetView').onclick=()=>setView(0)
function zoom(){
 const expanded=deck.classList.toggle('zoom'),button=el('expand')
 for(const part of el('garage').querySelectorAll(':scope > :not(main),:scope > main > :not(#display)'))part.inert=expanded
 button.textContent=expanded?'축소':'전체 화면'
 button.setAttribute('aria-expanded',String(expanded))
 button.focus({preventScroll:true})
 resize()
}
el('expand').onclick=zoom
const V=(...p)=>new T.Vector3(...p), C=x=>new T.Color(x),TAU=2*Math.PI,{sin,cos,abs,min,max,exp,sqrt}=Math
const mat=(color,metalness=.55,roughness=.32,extra={})=>new T.MeshStandardMaterial({color,metalness,roughness,...extra}),lit=(color,intensity=1)=>new T.MeshBasicMaterial({color:C(color).multiplyScalar(intensity)})
function node(parent,obj,x=0,y=0,z=0){parent.add(obj);obj.position.set(x,y,z);return obj}
const mesh=(o,g,m,...p)=>node(o,new T.Mesh(g,m),...p)
const box=(o,m,x,y,z,w,h,d)=>mesh(o,new T.BoxGeometry(w,h,d),m,x,y,z)
const group=(o,...p)=>node(o,new T.Group(),...p)
const halo=raster(256,256,c=>{let a=c.createRadialGradient(128,128,0,128,128,128);[1,.65,.35,.18,.1,.055,.03,.017,.009,.003,0].forEach((v,i)=>a.addColorStop(i/10,'rgba(255,255,255,'+v+')'));c.fillStyle=a;c.fillRect(0,0,256,256)})
function glow(p,x,y,z,col,size,k=1){
 const a=node(p,new T.Sprite(new T.SpriteMaterial({map:halo,color:C(col).multiplyScalar(k),transparent:true,depthWrite:false,blending:T.AdditiveBlending})),x,y,z)
 a.scale.setScalar(size);return a
}
let renderer,camera,scene,ship,rig,pilot,flames=[],R,warm,post,ps,pc,ldr,aa,edges,pmrem,studio
const frames=new OrbitFrames()
const lastView={}
const lookTarget=V()
let orbit=true,angle=.78,elev=.34,dist=12.8,drag,token=0,W,H,seed
const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
const cache={},textures=G.sky?.orbitTextures??Object.create(null),texLoader=new T.TextureLoader()
function textureReady(){
 frames.refresh()
 if(game)game.textureRefresh=true
}
if(G.sky)G.sky.onTextureReady=textureReady
function tex(file,srgb=true){
 if(!textures[file]){
  const t=textures[file]=texLoader.load(binary.data[file],textureReady)
  if(srgb)t.colorSpace=T.SRGBColorSpace
  t.anisotropy=4
 }
 return textures[file]
}
// Quality sampling may finish after a frame. Resize just before the next
// draw so changing the shared canvas never presents a cleared back buffer.
let resizePending=false,directOutput=false
function applyQuality(){resizePending=true}
function resize(){
 if(!active()||!renderer||!scene)return
 W=live?innerWidth:stage.clientWidth;H=live?innerHeight:stage.clientHeight
 const size=orbitSize(W,H,devicePixelRatio,G.renderTier??G.settings.quality,G.renderScale,renderer.capabilities.maxTextureSize)
 if(!size)return
 resizePending=false
 // Start the survey at the eventual surface output size. Flight's HDR
 // targets, antialiasing and the separate cockpit HUD keep their own sizes.
 const shared=live&&game?.mission==='survey'
 if(shared)fitSurfaceOutput(G,W,H,devicePixelRatio)
 directOutput=fitOrbit(renderer,R,ldr,size,shared)
 aa.uniforms.resolution.value.set(1/R.width,1/R.height)
 scene.userData.lowPower=post.uniforms.lowPower.value=size.low
 if(scene.userData.inspectionRails)scene.userData.inspectionRails.visible=!size.low
 fitScene(scene)
 camera.aspect=W/H;camera.updateProjectionMatrix()
 if(live)fitHud(canvas,ctx,W,H,size)
 frames.refresh()
}
addEventListener('resize',applyQuality)
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)suspend()
 else {frames.reset();applyQuality()}
})
function setup(){
 renderer=G.renderer
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
 renderer.toneMapping=T.ACESFilmicToneMapping
 camera=new T.PerspectiveCamera(55,2,.21,85000)
 let view=renderer.domElement
 view.addEventListener('webglcontextrestored',applyQuality)
 const points=new Map()
 const spread=()=>{
  const [a,b]=points.values()
  return Math.max(5,Math.hypot(a.x-b.x,a.y-b.y))
 }
 const zoomBy=f=>{dist=T.MathUtils.clamp(dist*f,5.3,24)}
 view.onpointerdown=e=>{
  if(!active()||live||e.button!==0)return
  spin(false);points.set(e.pointerId,e);drag=true
  view.setPointerCapture(e.pointerId)
 }
 view.onpointermove=e=>{
  const last=points.get(e.pointerId)
  if(!active()||live||!last)return
  if(points.size===2){
   const d=spread()
   points.set(e.pointerId,e)
   zoomBy(d/spread())
  }else{
   angle-=(e.clientX-last.clientX)*.009
   elev=T.MathUtils.clamp(elev+(e.clientY-last.clientY)*.008,-.105,1.565)
   points.set(e.pointerId,e)
  }
 }
 view.onlostpointercapture=view.onpointercancel=view.onpointerup=e=>{
  points.delete(e.pointerId);drag=points.size>0
 }
 view.onwheel=e=>{
  if(active()&&!live){e.preventDefault();zoomBy(Math.exp(T.MathUtils.clamp(e.deltaY*(e.deltaMode?.025:.0016),-.45,.45)))}
 }
 new ResizeObserver(()=>{if(!live && stage.clientWidth>0)applyQuality()}).observe(stage)
 const half=renderer.extensions.has('EXT_color_buffer_float')
 R=new T.WebGLRenderTarget(2,2,{type:half?T.HalfFloatType:T.UnsignedByteType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,samples:half?2:0})
 // Upload the alternate camera and impact materials without resolving a
 // second full-size multisampled frame or rebuilding its mip chain.
 warm=new T.WebGLRenderTarget(32,32,{type:R.texture.type})
 ps=new T.Scene();pc=new T.OrthographicCamera(-1,1,1,-1,0,2)
 // Resolve subpixel edges after tone mapping so tiny emissive lights don't
 // dominate the edge detector. The independent 2D flight display stays sharp.
 ldr=new T.WebGLRenderTarget(2,2,{depthBuffer:false})
 edges=new T.Scene()
 aa=new T.ShaderMaterial({...FXAAShader,toneMapped:false})
 aa.uniforms.tDiffuse.value=ldr.texture
 mesh(edges,new T.PlaneGeometry(2,2),aa)
 post=new T.ShaderMaterial({toneMapped:false,uniforms:{lowPower:{value:false},toneMappingExposure:{value:1},pic:{value:R.texture},shock:{value:0},strike:{value:new T.Vector2()},flashColor:{value:new T.Color()},rush:{value:0},power:{value:1},flare:{value:V()},sunPower:{value:0},clock:{value:0}},vertexShader:'varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`
 #include <tonemapping_pars_fragment>
 uniform bool lowPower;uniform sampler2D pic;uniform float shock;uniform vec3 flashColor;uniform vec2 strike;uniform float rush,power,clock,sunPower;uniform vec3 flare;varying vec2 uv0;
 void main(){
 vec2 p=uv0-.5;float r=dot(p,p);vec2 o=p*r*(.002+rush*.006);
 vec3 col=texture2D(pic,uv0).rgb;
 if(!lowPower){
  col.r=mix(col.r,texture2D(pic,uv0+o).r,.6);
  col.b=mix(col.b,texture2D(pic,uv0-o).b,.6);
 }
 if(shock>.005){
  float side=clamp(.52+dot(p,strike)*1.88,.04,1.);
  vec2 shift=shock*r*(p*.039+strike*.011);
  col=mix(col,texture2D(pic,uv0-shift).rgb,.31);
  col.r=mix(col.r,texture2D(pic,uv0+shift).r,.24);
  col+=flashColor*shock*side*(.065+r*r*3.6);
 }
 if(lowPower){
  if(rush>.05)col=mix(col,texture2D(pic,uv0-p*r*.09*rush).rgb,rush*r*.52);
  col=clamp(col,0.,12.);
 }else{
  if(rush>.05){for(int i=1;i<=6;i++){col=mix(col,texture2D(pic,uv0-p*r*float(i)*.025*rush).rgb,rush*r*.28);}}
  vec3 glow=textureLod(pic,uv0,2.8).rgb*.34+textureLod(pic,uv0,4.6).rgb*.39+textureLod(pic,uv0,6.5).rgb*.27;
  vec3 streak=vec3(0.);
  for(int i=1;i<=6;i++){
   float f=float(i);
   vec2 q=vec2(f*f*.003,0.);
   streak+=max(textureLod(pic,uv0+q,2.4).rgb-.88,0.)/(f+1.);
   streak+=max(textureLod(pic,uv0-q,2.4).rgb-.88,0.)/(f+1.);
  }
  col=clamp(col,0.,12.);glow=clamp(glow,0.,4.);streak=clamp(streak,0.,10.);col+=max(glow-.29,0.)*.31+glow*.067+streak*vec3(.012,.021,.032);
  if(sunPower>.1){
   vec2 src=flare.xy*.5;
   float visible=1.-smoothstep(.42,.53,max(abs(src.x),abs(src.y)));
   visible*=smoothstep(.75,2.,textureLod(pic,src+.5,4.).r);
   vec2 dd=(p-src)*vec2(1.777,1.);
   float ray=exp(-abs(dd.y)*210.)*exp(-abs(dd.x)*2.85);
   vec2 ghost=(p+src*.66)*vec2(1.777,1.);
   col+=visible*(vec3(1.,.68,.4)*(.31*exp(-length(dd)*3.6)+.52*ray)+vec3(.09,.19,.27)*(.27*exp(-dot(ghost,ghost)*120.)+.084*exp(-abs(length(ghost)-.159)*350.)));
  }
 }
 if(any(isnan(col))||any(isinf(col)))col=clamp(texture2D(pic,uv0).rgb,0.,3.); col*=power*(1.-.86*r);
 col=mix(col,col*vec3(.94,1.,1.065)+vec3(.0013,.0028,.0059),.8);
 gl_FragColor=sRGBTransferOETF(vec4(ACESFilmicToneMapping(col),1.));
 gl_FragColor.rgb+=.011*(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+clock*.53)*43758.5453)-.5);
 }`})
 mesh(ps,new T.PlaneGeometry(2,2),post)
}
// The service bay shares the studio reflection with all six hulls. Keep
// changes on the scene so no inspection colour follows the ship into flight.
function dressInspectionBay(bay,paint) {
 const [key,fill,strip]=bay.children.filter(o=>o.isDirectionalLight)
 key.position.set(-6,8,-3.4)
 key.color.set(0xfff2df);key.intensity=3.05
 fill.position.set(6,2,-3)
 fill.color.set(0xacdcff);fill.intensity=1.48
 strip.position.set(2,2.9,7)
 strip.color.set(0xbceaff).lerp(C(paint),.12);strip.intensity=3.45
 const bounce=bay.children.find(o=>o.isHemisphereLight)
 bounce.groundColor.set(0x754738);bounce.color.set(0xc6dafa)
 bay.environmentIntensity=1.05
 bay.environmentRotation.y=.44

 // A single static batch for both alignment tracks and the turntable scale.
 // Keep the reflector clear of raised structures in the inspection cameras.
 const parts=[],part=new T.Object3D()
 const recess=C(0x070e16),lip=C(0x445767),tick=C(0x94aabc)
 const ice=C(0xbceeff).multiplyScalar(2.3),signal=C(paint).multiplyScalar(1.88)
 function bar(x,y,z,w,h,d,tint,yaw=0){
  part.position.set(x,y,z);part.scale.set(w,h,d);part.rotation.y=yaw;part.updateMatrix()
  parts.push([part.matrix.clone(),tint])
 }
 for(const side of [-1,1]){
  const x=side*2.12
  for(const end of [-1,1]){
   const y=mods.fleet?-1.834:-1.791
   bar(x,y,end*7.36,.34,.022,4.44,recess)
   for(const edge of [-1,1])bar(x+edge*.142,y+.014,end*7.36,.029,.022,4.44,lip)
   for(let j=0;j<7;j++){
    const z=end*(5.52+j*.614)
    bar(x,y+.022,z,.124,.013,.454,j===0?signal:j%3===0?ice:lip)
    bar(x+side*.244,y+.015,z-.22,.11,.01,.031,tick)
   }
  }
 }
 // Keep the index aligned with the nose; short opposing arcs leave the
 // machine's diagonal support shoes unobstructed.
 for(let q=0;q<4;q++)for(let j=-7;j<=7;j++){
  const a=q*TAU/4+j*.047,r=4.77
  bar(sin(a)*r,-1.786,cos(a)*r,.223,.02,.123,recess,a)
  bar(sin(a)*r,-1.77,cos(a)*r,.19,.016,.038,abs(j)<3?signal:lip,a)
  if(j%2===0)bar(sin(a)*4.58,-1.784,cos(a)*4.58,.04,.016,j?.105:.213,j?tick:ice,a)
 }
 const rails=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),parts.length)
 parts.forEach(([matrix,tint],i)=>{rails.setMatrixAt(i,matrix);rails.setColorAt(i,tint)})
 rails.name='Inspection rails and turntable index'
 rails.rotation.y=mods.fleet?.81:0
 rails.visible=!bay.userData.lowPower
 bay.userData.inspectionRails=rails
 bay.add(rails)
}
function studioLight(){
 if(studio)return studio
 // Only changing in-flight reflections need an on-device filter.
 studio=studioMap(binary.bin('studio'))
 pmrem=new T.PMREMGenerator(G.renderer)
 return studio
}
function dispose(){
 if(!scene)return
 scene.userData.probe?.dispose()
 if(ship)ship.removeFromParent()
 camera.removeFromParent()
 if(pilot)camera.remove(pilot)
 for(const parent of [scene,pilot])parent?.traverse(o=>{
  if(o.isLight)o.dispose?.()
  if(o.isMesh||o.isLine||o.isPoints)o.geometry.dispose()
  if(o.isInstancedMesh||o.isReflector)o.dispose()
  if(o.material?.map?.isCanvasTexture&&o.material.map!==halo)o.material.map.dispose()
  o.material?.dispose()
 })
 pilot=null;rig=null;flames=[]
}
async function enter(fly, immediate=false){
 if(fly && deck.classList.contains('zoom'))zoom()
 const id=++token
 // If a second hull is still loading, keep its pending indicator until the
 // flight frame takes over. The previous model must not represent the selection.
 if(!fly)stage.setAttribute('aria-busy','true')
 el('garage').inert=fly
 deck.classList.toggle('groundLaunch',!!(fly&&trial))
 el('launching').hidden=!fly
 try{
 await document.fonts.ready;if(id!==token)return;if(!renderer)setup()
 const key=keys[ix],chosen=ix
 if(!cache[key])cache[key]=loadHull(chosen)
 const model=await cache[key];if(id!==token)return
 disposeMission()
 game?.fracture?.dispose();live=fly;game=null;dispose()
 scene=new T.Scene();scene.add(camera);scene.environment=studioLight();scene.environmentIntensity=fly?.47:1.2
 scene.background=C(0x080d16)
 camera.rotation.set(0,0,0);camera.fov=fly?62:29
 if(fly){
  // Changing the drawing buffer size clears the shared WebGL canvas.
  // Keep the hangar or vertical launch visible until the first flight draw.
  scene.userData.lowPower=(G.renderTier??G.settings.quality)==='low'
  camera.aspect=innerWidth/Math.max(innerHeight,1)
  camera.updateProjectionMatrix()
 }else{
  scene.userData.lowPower=(G.renderTier??G.settings.quality)==='low'
  camera.aspect=stage.clientWidth/Math.max(1,stage.clientHeight)
  camera.updateProjectionMatrix()
 }
 rig=group(scene);ship=node(rig,model)

 node(scene,new T.DirectionalLight(fly?0xffecd8:0xfffffa,fly?4.7:2.6),-7,5,fly?-4:4)
 node(scene,new T.DirectionalLight(0xa7d9ff,fly?1.05:2.1),5,2,-4)
 node(scene,new T.HemisphereLight(0xbcdcff,0x554455,fly?.16:.58))
 post.uniforms.power.value=fly?1.06:1
 post.uniforms.shock.value=0;post.uniforms.rush.value=0;post.uniforms.sunPower.value=0
 if(fly){
  let leader
  const leadId=chosen===3?1:3
  if(!trial&&!story&&+el('course').value===6&&el('modePick').value==='free'){
   // A fresh mesh keeps the leader isolated from player damage and disposal.
   leader=await loadHull(leadId)
   if(id!==token)return
  }
  makeGame()
  if(leader&&game.free&&game.kepler)pursuit(scene,game,leader,leadId,ships[chosen][5],glow)
 }
 else{
  camera.up.set(0,1,0)
  setView(tab)
  nozzleActuators(rig,ix)
  hangar(scene,ships[ix][3],renderer,raster,keys[ix]+'  /  '+ships[ix][1],mods.fleet?tex:null)
  dressInspectionBay(scene,ships[ix][3])
 }
 hullShadows(scene,ship,renderer)
 fitScene(scene)
 if(fly){
  localLight(scene,game,rig,pilot,renderer,pmrem,textures)
  if(game.mission==='survey')game.entryAir=entryAir(scene,game,camera)
  if(game.mission){
   await prepareFlight(renderer,scene,camera,warm)
   if(id!==token)return
  }
  resizePending=true
 }else{
  // Prepare the hangar before touching the shared back buffer. The aircraft
  // may be reselected, launched or dismissed while the driver is working.
  await prepareFlight(renderer,scene,camera,warm)
  if(id!==token)return
  stage.prepend(renderer.domElement);flight.hidden=true
  deck.classList.remove('flying')
  resizePending=true
 }
 frames.reset()
 world=id
 if(immediate)depart()
 if(!fly){stage.dataset.hull=keys[ix];stage.setAttribute('aria-busy','false')}
 }catch(e){if(id!==token)return;console.error(e);if(trial){finish(null);return G.ui.toast('비행 로딩 실패 · 다시 출격하세요','warn')}leave();modal('3D 로딩 실패','WebGL 2를 사용할 수 있는 브라우저에서 열어 주세요. '+String(e).slice(0,120))}
}
function space(route){
 if([0,1,3,6].includes(route))celestial(scene,game,tex,glow)
 else skyline(scene,game,tex)
 const xyz=[]
 for(let i=0;i<2000;i++)xyz.push((rnd()-.5)*170,(rnd()-.5)*170,(rnd()-.5)*170)
 wake(scene,game,xyz)
}
function track(z){return line(game.route,z,game.free)}
function beltGeometry(k,low){
 const detail=k<4?(low?2:6):(low?0:1)
 const g=new T.IcosahedronGeometry(1,detail)
 const a=g.attributes.position
 for(let i=0;i<a.count;i++){
  let x=a.getX(i),y=a.getY(i),z=a.getZ(i),f=1+.15*sin(4*x+k)*cos(3*y-k)+.098*cos(7*z-4*x+k)+.054*sin(x*13+z*8)*cos(y*17)
  a.setXYZ(i,x*f,y*f*(.57+k*.047),z*f*.86)
 }
 g.computeVertexNormals()
 return g
}
function belt(route){
 const map=tex('diff.jpg'),normalMap=tex('nor_gl.jpg',false)
 const m=mat([0xc5deeb,0x978579,0xe58357,0x5d514c][route],.09,route===0?.57:.83,{map,normalMap,normalScale:new T.Vector2(1.7,1.7),envMapIntensity:.095})
 const d=new T.Object3D()
 minerals(m,route)
 game.drifters=[]
 const batches=[]
 let low=scene.userData.lowPower
 for(let k=0;k<7;k++){
 const g=beltGeometry(k,low)
 let count=k<4?(route===1?140:103):695
 const inst=node(scene,new T.InstancedMesh(g,m,count))
 batches.push(inst)
 for(let i=0;i<count;i++){
 const z=i<4?48+51*i+rnd()*12:rnd()*5750,theta=rnd()*TAU,sz=k<4?3+rnd()**2*(i<4?11:route===1?48:32):.38+rnd()**3*6
 const offset=(k<4?43:38)+sz*1.55+(i<4?rnd()*29:rnd()**1.6*630)
 d.position.copy(track(z)).add(V(cos(theta)*offset,sin(theta)*offset,0))
 if(game.free){
  const r=Math.hypot(d.position.x,d.position.y)
  const limit=Math.abs(d.position.z+560)<205?195:64
  if(r<limit+sz*1.4)d.position.set((limit+sz*1.4)*cos(theta),(limit+sz*1.4)*sin(theta),-z)
  if(i%3===0&&z>850)d.position.z=z*.42
 }
 d.rotation.set(rnd()*TAU,rnd()*TAU,rnd()*TAU)
 d.scale.setScalar(sz);d.updateMatrix();inst.setMatrixAt(i,d.matrix)
 if(k<4&&i<33)game.drifters.push({inst,i,obj:d.clone(),rate:(.016+.052*Math.sin(7*i+2*k))})
 const tone=.57+.41*(.5+.5*sin(i*32+k))
 inst.setColorAt(i,new T.Color(tone*(.99+.08*sin(i)),tone,tone*(.98+.09*cos(i))))
 if(sz>1.1)game.rocks.push([d.position.clone(),sz*.81])
 }
 }
 // Keep the seeded positions, moving instances and collision records intact
 // when the automatic budget changes during a run.
 scene.userData.beltDetail=next=>{
  if(next===low)return
  low=next
  batches.forEach((inst,k)=>{
   inst.geometry.dispose()
   inst.geometry=beltGeometry(k,low)
   inst.boundingSphere=null
  })
 }
}
const spacing=265,gateN=20
// Waypoints are virtual. Their exact radius is projected onto the flight HUD.
function beacons(){
 for(let i=0;i<gateN;i++){
  const gate=new T.Object3D()
  gate.position.copy(track(125+i*spacing))
  if((i+1)%4===0)gate.userData.bank=(i%8===3?1:-1)*Math.PI*(.19+.03*(game.route%4))
  game.gates.push(gate)
 }
}
function bridge(){
 pilot=group(camera);game.screens=[]
 const dark=mat(0x0e121a,.42,.34),iron=mat(0x555e67,.78,.26),accent=mat(ships[ix][3],.51,.29),panel=mat([0xd6d8d6,0x202127,0x211830,0x33383b,0xcab193,0x393e30][ix],.31,.38)
 const aqua=lit(0x5aeaff,2),orange=lit(0xff5212,3)
 function pad(parent,m,x,y,z,w,h,d,r=.012){return mesh(parent,new RoundedBoxGeometry(w,h,d,2,r),m,x,y,z)}
 function tube(path,r,m,steps=30){
  const curve=new T.CatmullRomCurve3(path.map(p=>V(...p)))
  mesh(pilot,new T.TubeGeometry(curve,steps,r,10),m)
 }
 // A continuous arch remains visible when the pilot looks up on entry.
 // Joining both sides in one path avoids showing the open cut ends.
 for(let j=0;j<3;j++){
  const x=.91-j*.046+(ix===4?.12:0)
  const side=s=>[[s*x,-.52,-.91],[s*(x+.01),.04,-1.03],[s*(x-.22),.44,-1.05],[s*(x-.54),.745,-1.05]]
  tube([...side(-1),[0,.85-j*.04,-1.05],...side(1).reverse()],[.053,.012,.023][j],[dark,iron,dark][j],68)
 }
 for(let s of [-1,1]){
  tube([[s*.27,-.399,-1.08],[s*.71,-.37,-1.03],[s*1.34,-.22,-.85]],.085,panel)
  tube([[s*.29,-.32,-1.08],[s*.71,-.29,-1.03],[s*1.28,-.165,-.85]],.008,accent)
  const pod=group(pilot,s*.577,-.419,-.92);pod.rotation.set(-.32,-s*.36,s*.09)
  pad(pod,panel,0,0,0,.565,.306,.148,.033)
  pad(pod,dark,0,0,.075,.319,.21,.024)
  const screen=raster(320,192,c=>{
   c.fillStyle='#061421';c.fillRect(0,0,320,192);c.fillStyle='#82f3ff';c.font='bold 22px monospace';c.fillText(s===1?'PROPULSION':'ORBIT  /  NAV',19,34)
   c.strokeStyle='#3096bf';c.lineWidth=2
   for(let i=0;i<7;i++){
    c.beginPath();c.ellipse(146,108,23+i*16,7+i*7,-.23,0,TAU);c.stroke()
    if(s>0)c.fillRect(28+i*37,125-6*i,18,32+6*i)
   }
  })
  game.screens.push([s,screen])
  mesh(pod,new T.PlaneGeometry(.29,.177),new T.MeshBasicMaterial({map:screen}),0,0,.09)
  for(let i=0;i<6;i++){
   pad(pod,dark,.205*s,.087-i*.035,.084,.048,.028,.042)
   box(pod,i===1?orange:aqua,.205*s,.087-i*.035,.106,.027,.007,.004)
   mesh(pod,new T.CylinderGeometry(.014,.016,.027,12),iron,-.2*s,.093-i*.037,.093).rotation.x=Math.PI/2
  }
 }
 pad(pilot,panel,0,-.492,-.938,.693,.343,.229,.07)
 pad(pilot,dark,0,-.445,-.818,.505,.21,.065,.022)
 const display=raster(512,192,()=>{});game.dial=display
 mesh(pilot,new T.PlaneGeometry(.47,.169),new T.MeshBasicMaterial({map:display}),0,-.445,-.783)
 game.wheel=group(pilot,0,-.367,-.57)
 let yoke=game.wheel
 for(let s of [-1,1]){
  pad(yoke,dark,s*.237,.021,0,.072,.218,.084,.032).rotation.z=.15*s
  pad(yoke,accent,s*.237,.095,0,.072,.018,.082)
  pad(yoke,iron,s*.15,-.018,-.026,.191,.083,.037).rotation.z=.26*s
  mesh(yoke,new T.CylinderGeometry(.02,.026,.024,16),s<0?orange:aqua,.207*s,.039,.043).rotation.x=Math.PI/2
 }
 pad(yoke,dark,0,-.048,.004,.259,.102,.064,.025)
 for(let i=0;i<15;i++)box(yoke,i<10?aqua:orange,(i-7)*.013,-.01,.038,.008,.006,.004)
}
// A key pressed and released between two frames still gets one simulation tick.
const controls=pilotInput()
const {held,press}=controls
// Store the same command in the recorder for a mouse, a touch or a key.
// Releasing one source never cuts off a burst still held by another source.
const weaponKeys=new Set(['KeyJ','KeyK','KeyR','Digit1','Digit2','Digit3'])
const weaponInputs=new Map()
let escapeMouse=null
function holdWeapon(code,source){
 if(game?.mission!=='escape'||game.impact||game.result||game.wreck||
    (game.state!=='run'&&game.state!=='ready')||globalThis.__sfLab?.record?.playing)return
 weaponInputs.set(source,code)
 press(code)
}
function releaseWeapon(source,cancelled=false){
 const code=weaponInputs.get(source)
 if(!code)return
 weaponInputs.delete(source)
 for(const other of weaponInputs.values())if(other===code)return
 if(cancelled)controls.cancel(code)
 else controls.release(code)
}
function releaseAll(){
 if(game?.mission==='escape')game.pointer=null
 escapeMouse=null
 weaponInputs.clear()
 controls.clear()
 game?.combatAudio?.stop();stopScore()
}
// A launch, a turn in the simulator or a checkpoint can reset the ship
// while a real key remains down. Reapply only movement, never toggle actions.
const movementKeys=new Set(['KeyW','KeyA','KeyS','KeyD'])
const downKeys=new Set()
function restoreMovement(){downKeys.forEach(press)}
function forgetInput(){downKeys.clear();releaseAll()}
// A modal or a hidden tab may suppress both RAF and key releases.
function suspend(){
 frames.reset()
 forgetInput()
 if(game)game.joystick=null
}
function releaseKey(code){
 if(game?.mission==='escape'&&weaponKeys.has(code))return releaseWeapon(code)
 downKeys.delete(code);controls.release(code)
}
let accum=0
function disposeMission(){
 // The lamp is a sibling of the pilot on the persistent camera. Leaving it
 // there changes the shader light count for every subsequent flight.
 const lamp=game?.panel?.lamp
 if(lamp?.parent){
  lamp.removeFromParent()
  lamp.dispose()
 }
 game?.motion?.dispose()
 game?.combatAudio?.stop();stopScore()
 game?.lumi?.dispose()
 game?.entryAir?.dispose()
 game?.transfer?.dispose()
 game?.expedition?.dispose()
}
function makeGame(){
 let route=story||trial?1:+el('course').value
 seed=2305+route*903
 game={route,story,trial,shipIndex:ix,free:!trial&&!story&&el('modePick').value==='free',radius:story?24:routes[route][5],blocks:[],drifters:[],animate:[],tempQ:new T.Quaternion(),rollAxis:V(0,0,1),gates:[],rocks:[],state:'ready',cockpit:tab===1}
 game.mission=trial?(story?null:'escape'):story?'survey':null
 if(game.mission==='escape'){game.pointer=null;game.aimCamera=camera}
 game.attempt=trial?.attempt||0
 game.signalCount=trial?.surveySignals||0
 if(game.mission){game.cockpit=true;game.motion=makeMissionMotion(game,G)}
 if(!trial)game.mods=mods
 initSystems(game)
 const fog=[[0x0c1219,.00061],[0x161623,.0008],[0xd58a5d,.00155],[0x2d100b,.00087],[0x392954,.00143],[0x236694,.0027],[0x09172c,.00084],[0xac3c20,.00198],[0x957167,.0017],[0x110c20,.00052]][route]
 scene.fog=new T.FogExp2(...fog)
 space(route);if(game.free)port(scene,game,glow,raster);else beacons()
 if(game.mission!=='escape'&&[0,1,3].includes(route))belt(route)
 if([2,4,5,7].includes(route))landscape(scene,game,tex,rnd,glow)
 if(route===4)city(scene,game,rnd,raster,glow)
 if(route===7)geysers(scene,game,glow)
 if(route===8)cloudBanks(scene,game,raster,rnd)
 if(route===3)solarFlares(scene,game,glow)
 drydock(scene,game,raster,glow)
 if(game.mission==='escape')game.movers=[]
 else {makeHazards(game);traffic(scene,game,tex,rnd,raster,glow)}
 bridge();game.rcs=jets3D(rig,game,glow,ix);cockpitFit(game,pilot,raster,ix);setupScene(scene,game,halo,tex)
 game.actuate=nozzleActuators(rig,ix)
 game.fracture=makeFracture(scene,game,ship,rig,ix)
 if(game.mission==='survey')game.entryShell=ship
 game.impacts=makeImpacts(scene,game)
 game.impacts.prime(renderer,warm,camera)
 game.fracture.prime(renderer,warm,camera)
 game.contact=contactFeedback(game,(kind,power,pan)=>{if(sound&&audio)soundImpact(audio,kind,power,pan,G.audio.sfxBus)})
 flames=[]
 for(const [x,y,z,r] of jets[ix]){
  const col=jetColors[ix]
  const tail=group(rig,x,y,z)
  glow(tail,0,0,.14,col,4.4*r,1.05)
  glow(tail,0,0,.03,0xffffff,1.4*r,2.1)
  plume(tail,r,col,ix===2&&Math.abs(x)>1)
  flames.push(tail)
 }
 if(trial&&!story)raceEffects(scene,game,rig,beep)
 if(story&&!trial)game.sortie=sortie(scene)
 if(game.mission){
  game.lumi=makeLumi(scene,game,pilot)
  game.expedition=createExpedition(scene,game,tex)
  if(game.mission==='escape'){
   game.combatAudio=createCombatAudio(G,()=>sound&&!!audio&&game?.state==='run')
   game.flock=createEscapeEnemies(scene,game)
   if(trial.fromPad&&!reduced.matches)game.transfer=createLaunchTransfer(scene,G,game)
  }
 }
 reset()
}
function reset(){
 const g=game;if(g.wreck)g.cockpit=g.returnView;releaseAll();accum=0;g.fx.v.set(0,0,0);g.fx.roll=g.fx.power=g.cutAt=g.shot=g.outro=0
 Object.assign(g,{retried:false,p:V(),v:V(),roll:0,bank:0,speed:0,time:0,bonus:0,sling:0,penalty:0,hit:0,pass:0,next:0,fuel:1,boost:false,flash:0,msg:'',steer:0,rollV:0})
 initSystems(g);g.fracture.reset();g.pursuit?.reset()
 g.gates.forEach(o=>o.visible=true);initPilot(g);resetConditions(g);g.contact.reset();g.movers.forEach(m=>moveHazard(m,0))
 if(g.story)beginApproach(g,scene,tex)
 else if(g.trial)armRace(g,ships[ix][5])
 g.sortie?.reset()
 if(g.mission){
  g.surveyStarted=false
  g.surveyGuide=null
  g.cockpit=true;g.shot=0
  g.expedition.reset()
  g.flock?.reset()
  g.lumi.reset()
  g.motion.reset()
 }
 status('ready')
 if(g.transfer?.active){g.transfer.align();el('prompt').hidden=true;el('tools').hidden=true}
}
const record=()=>'forge-'+game.route+'-'+ix
flight.tabIndex=-1
function status(s){
 const p=el('prompt'),g=game
 g.state=s;g.joystick=null;if(s!=='run')releaseAll();p.hidden=s==='run'||((g.free||g.minimal)&&s==='done');el('pause').textContent=s==='run'?'Ⅱ　일시정지':'▶　비행'
 el('touch').hidden=s!=='run'
 el('lesson').hidden=!g.lesson||s!=='run'
 const combat=g.mission==='escape'&&s==='run'
 el('escapeControls').hidden=!combat
 el('touch').classList.toggle('combat',combat)
 if(gain&&s!=='run')gain.gain.setTargetAtTime(0,audio.currentTime,.04)
 if(s!=='run')g.motion?.mute()
 if(s==='pause'||s==='done')downKeys.clear()
 if(!flight.hidden)flight.focus({preventScroll:true})
 if(s==='run'){restoreMovement();beep(800);if(!g.lesson&&(g.story||g.trial))G.audio.setMusic(combat?'none':'danger');return}
 p.scrollTop=0
 if(g.story||g.trial){
  p.innerHTML=g.trial?raceBrief(g,nameOf(ix)):g.mission==='survey'&&s==='ready'
   ?missionBrief(g,nameOf(ix),trained):flightPlan(g,nameOf(ix),trained)
  if(el('practice')){
   el('practice').onclick=practice
   el('launchNow').onclick=depart
  }else p.querySelector('button').onclick=go
  return
 }
 let name=routes[g.route][0],best=save.best[record()]
 const mode=g.free?'자유 비행':'게이트 레이스'
 const title={ready:name+'　/　'+mode,pause:'일시정지',done:g.free?'도킹 성공　/　PORT 07':g.retried?'구간 연습 완료':'완주　'+(g.time+g.penalty).toFixed(2)+'초'}[s]
 const objective=g.free?'정거장 주변을 자유롭게 비행하세요. 도킹은 선택이에요.<br>주황색 선에 날개를 맞추고 중앙 6 m 안으로 접근하세요.<br>도킹 속도 9 m/s 이하 · T를 누른 채 저속 조작':'게이트 20개를 차례로 통과하세요. 놓친 게이트는 돌아가서 반대편으로 지나도 돼요. 주황색 선과 날개를 맞추면 추가 추진력이 생겨요.'
 const controls='<div class="guide">W　가속　 S　제동　 X　후진　 Shift　부스트<br>A / D　선회　 드래그　시선 조종<br>Space / Z　상하 이동　 Q / E　롤<br>F　180° 반전　 G 누르기　목표 조준<br>M　추력 보정 전환　 C　시점　 R　재시작<br>B　1.5초 유지 · 응급 수리 1회'+(g.free?'':'<br>Backspace　현재 구간 다시 연습 · 기록 제외')+(g.startSlip&&g.free?'<br>K　케플러 단독 통과　 J　근접 추격 훈련':'')+'</div>'
 const results=s!=='done'?'':g.free?'회전 정거장과 접속했습니다. 비행 시간 '+g.time.toFixed(2)+'초':'통과 '+g.pass+' / '+gateN+' · 롤 보너스 '+g.bonus+'회 · 가산 '+g.penalty.toFixed(1)+'초　 ·　파괴 '+g.losses+'회　 ·　'+(g.retried?'구간 연습 · 기록 제외':'최고 기록 '+best.toFixed(2)+'초')
 p.innerHTML='<h2>'+title+'</h2><div>'+(s==='done'?results:(g.free?'':'<strong>'+routes[g.route][6]+'</strong><br>')+objective+controls+(!g.free&&best?'개인 최고 '+best.toFixed(2)+'초':''))+'</div><button>'+(s==='done'?'다시 도전':s==='pause'?'계속 비행':'비행 시작')+'　 ↗</button>'
 p.querySelector('button').onclick=go
}
function practice(){
 if(!game||game.state!=='ready'||game.trial||!game.story)return
 if(game.mission==='survey'){
  game.mission=null
  game.expedition.training(true)
  game.hideLumi=true
 }
 game.lesson=new Lesson(game,el('lesson'),depart)
 game.sortie?.skip()
 status('run')
}
function depart(){
 if(!game||!game.story||game.trial)return
 if(game.lesson){
  if(game.lesson.complete){
   trained=true
   if(!G.testMode)try{localStorage.setItem(PREFIX+'pilot','1')}catch{}
  }
  game.lesson=null
  if(game.expedition){
   game.mission='survey'
   game.expedition.training(false)
   game.hideLumi=false
  }
  reset()
 }
 status('run')
}
function go(){
 if(!game)return
 if(game.transfer?.active)game.transfer.active=false
 if(game.state==='done')reset()
 if(game.state==='ready'&&game.story&&!game.trial&&!trained&&!game.mission)return practice()
 status('run')
}
function leave(){
 el('lesson').hidden=true
 if(game?.story)G.audio.setMusic('title')
 disposeMission()
 ++token;game?.fracture?.dispose();live=false;game=null;world=null;forgetInput();if(gain)gain.gain.cancelScheduledValues(audio.currentTime),gain.gain.value=0
 el('launching').hidden=true;flight.hidden=true;deck.classList.remove('flying')
 el('garage').inert=false;deck.classList.remove('groundLaunch')
 renderer?.domElement.remove();dispose();scene=null;ship=null
}
function toggle(){if(game?.impact||game?.result)return;if(game?.state==='run')status('pause');else go()}
function abort(){
 if(game?.impact||game?.result)return
 if(trial||(G.showcase===1&&!G.returnToMars))return finish(null)
 leave();show(ix,0)
 el('drive').focus({preventScroll:true})
}
el('exit').onclick=abort;el('cam').onclick=()=>{if(game&&!game.wreck){game.cockpit=!game.cockpit;game.shot=0}};el('pause').onclick=toggle
el('drive').onclick=()=>enter(true)
addEventListener('keydown',e=>{
 if(!active()||dialog.open||el('circuits').open||e.defaultPrevented||G.testDeck?.paused)return
 if(e.metaKey||e.ctrlKey||e.altKey)return
 const loading=!el('launching').hidden
 const c=e.code==='NumpadEnter'?'Enter':live||loading?flightCode(e,game?.mission):e.code
 if(!c)return
 if(e.repeat&&(c==='Enter'||c==='Space')){e.preventDefault();return}
 if(live||loading){
  if(!loading&&game&&game.state!=='run'){
   const actions='#tools button:enabled,#prompt button:enabled,#prompt summary[data-lumi-guide]'
   const prompt=el('prompt')
   if(!prompt.hidden&&['PageDown','PageUp','Home','End','ArrowDown','ArrowUp'].includes(c)){
    const body=prompt.querySelector(':scope > div:not(.launchButtons), :scope > .escapeBrief')
    const scroll=body?.scrollHeight>body?.clientHeight?body:prompt
    const step=c.startsWith('Arrow')?44:scroll.clientHeight*.85
    e.preventDefault()
    if(c==='Home'||c==='End')scroll.scrollTop=c==='Home'?0:scroll.scrollHeight
    else scroll.scrollTop+=c.endsWith('Up')?-step:step
    return
   }
   // Let the focused action handle Enter or Space, including Space on keyup.
   if((c==='Enter'||c==='Space')&&root.activeElement?.matches(actions))return
   if(c==='Tab'){
    e.preventDefault()
    const buttons=[...flight.querySelectorAll(actions)].filter(b=>b.getClientRects().length)
    if(e.shiftKey){
     buttons.reverse()
     releaseAll() // Shift used for navigation must not queue a boost.
    }
    const next=buttons[buttons.indexOf(root.activeElement)+1]??buttons[0]
    next?.focus({preventScroll:!el('prompt').contains(next)})
    return
   }
  }
  e.preventDefault()
  const drive=movementKeys.has(c)
  if(drive&&(loading||game?.state==='ready'||game?.state==='run'))downKeys.add(c)
  if(loading){
   if(c==='Escape'&&!e.repeat)abort()
   return
  }
  if(!game||game.impact||game.result)return
  // Repeats can restore held steering if focus changed during loading.
  // press() is idempotent, so OS repeat rates never change the impulse.
  if(e.repeat&&(!drive||game.state!=='run'))return
  if(game.mission==='escape'&&weaponKeys.has(c))return holdWeapon(c,c)
  if(c==='Escape'&&game.state!=='run')abort()
  else if(c==='Escape'||c==='KeyP')toggle()
  else if(game.lesson?.complete&&game.state==='run'&&c==='Enter')depart()
  else if(game.lesson?.complete&&game.state==='run'&&c==='KeyR'){releaseAll();game.lesson.restart(game);restoreMovement()}
  else if(c==='Backspace'&&!trial&&!game.story&&!game.free&&game.state==='run'){
   const g=game
   releaseAll()
   if(!g.wreck)g.returnView=g.cockpit
   recoverPilot(g);restoreMovement()
   g.retried=true;g.sling=0;g.boost=false;g.fuel=1;g.penalty=0
   g.alarm='구간 연습　·　기록 제외　 /　 R 처음부터'
  }
  else if(game.wreck&&c!=='KeyR')return
  else if(c==='KeyC')el('cam').click()
  else if(c==='KeyF'&&!game.lesson&&game.state==='run'&&!game.sortie?.active)flip(game)
  else if(c==='KeyM'){game.assist=!game.assist;game.msg=game.assist?'추력 보정 켜짐':'관성 비행 · 추력 보정 꺼짐';game.flash=1}
  else if(c==='KeyV'&&game.state!=='done'){game.cockpit=false;game.shot=(game.shot+1)%3;game.cutAt=game.time}
  else if(c==='KeyH'&&game.state!=='done')game.minimal=!game.minimal
  else if(c==='KeyU'&&game.lumi&&game.cockpit&&game.state==='run')game.lumi.call()
  else if(c==='KeyJ'&&game.pursuit&&game.state!=='done'){reset();game.pursuit.start();go()}
  else if(c==='KeyK'&&game.free&&game.startSlip&&game.state!=='done'){reset();game.startSlip();go()}
  else if(c==='KeyR'&&!trial&&!game.lesson){reset();game.sortie?.skip();go()}
  else if((c==='Enter'||c==='Space')&&game.state==='run'&&game.sortie?.active)game.sortie.skip()
  else if((c==='Enter'||c==='Space')&&game.state!=='run')go()
  else if(c==='KeyW'&&game.state==='ready'){go();press(c)}
  else if(game.state==='run'||game.state==='ready')press(c)
 }else if(c==='Escape'){
  const field=root.activeElement
  if(e.isComposing||field?.matches('select')&&(!globalThis.CSS?.supports('selector(select:open)')||field.matches(':open')))return
  e.preventDefault()
  if(e.repeat)return
  if(deck.classList.contains('zoom'))zoom()
  else el('back').click()
 }else if(c==='Tab'&&deck.classList.contains('zoom')){
  e.preventDefault()
  const buttons=[...el('display').querySelectorAll('button:enabled')].filter(b=>b.getClientRects().length)
  if(e.shiftKey)buttons.reverse()
  const next=buttons[buttons.indexOf(root.activeElement)+1]??buttons[0]
  next?.focus({preventScroll:true})
 }else if(!e.composedPath().some(n=>n.tagName==='SELECT')){
  const direction=c==='KeyA'||c==='ArrowLeft'?-1:c==='KeyD'||c==='ArrowRight'?1:0
  if(direction){
   e.preventDefault()
   const previous=ix
   select(ix+direction)
   if(ix!==previous&&!deck.classList.contains('zoom'))focusShip()
  }
  if(/^Digit[1-4]$/.test(c))setView(+c.at(-1)-1)
 }
})
addEventListener('keyup',e=>{
 const code=flightCode(e,game?.mission)
 if(code)releaseKey(code)
})
addEventListener('blur',()=>{suspend();if(live&&game?.state==='run'&&!game.impact&&!game.result)status('pause')})
// Browsers only synthesize a click for the primary touch. Allow a second
// finger to operate the camera and pause while the first is steering.
el('tools').addEventListener('pointerup',e=>{
 if(e.pointerType!=='touch'||e.isPrimary||!e.target.matches('button:enabled'))return
 if(root.elementFromPoint(e.clientX,e.clientY)===e.target)e.target.click()
})
for(let b of root.querySelectorAll('#touch button')){
 const code=flightCode(b.dataset,b.closest('#escapeControls')?'escape':null)
 b.onpointerdown=e=>{
  if(game?.state!=='run'||game.impact||game.result||e.button!==0)return
  if(code==='Space'&&game?.sortie?.active&&game.state==='run'){game.sortie.skip();return}
  b.setPointerCapture(e.pointerId)
  if(weaponKeys.has(code))return holdWeapon(code,e.pointerId)
  if(movementKeys.has(code))downKeys.add(code)
  press(code)
 }
 if(!weaponKeys.has(code))b.onlostpointercapture=()=>releaseKey(code)
}
// The gun uses the absolute cursor in the current viewport. A stick drag
// remains relative to its press, independently of button order and DPI.
function trackAim(e){
 if(game?.mission!=='escape'||game.state!=='run'||game.result||game.wreck||
    globalThis.__sfLab?.record?.playing)return
 if(e.pointerType!=='mouse'){
  if(e.type==='pointerdown')game.pointer=null
  return
 }
 const canvas=renderer.domElement
 if(e.target!==canvas||e.type==='pointerleave'||e.type==='pointercancel'){
  game.pointer=null
  return
 }
 const {left,top,width,height}=canvas.getBoundingClientRect()
 const u=(e.clientX-left)/width,v=(e.clientY-top)/height
 game.pointer=u>=0&&u<=1&&v>=0&&v<=1?{x:2*u-1,y:1-2*v}:null
}
for(const type of ['pointerdown','pointermove','pointerup','pointerleave','pointercancel'])
 flight.addEventListener(type,trackAim)
function startStick(e){
 const mouse=e.pointerType==='mouse'
 game.joystick={id:e.pointerId,x:0,y:0,ox:e.clientX,oy:e.clientY,
  fine:mouse&&!!game.mission,returnMouse:mouse&&game.mission==='escape'&&!!game.trial}
}
function endFlightPointer(id,cancelled){
 if(escapeMouse===id)escapeMouse=null
 releaseWeapon(id,cancelled)
 if(game?.joystick?.id===id)game.joystick=null
}
flight.addEventListener('contextmenu',e=>{
 if(game?.mission==='escape'&&game.state==='run'&&e.target.tagName==='CANVAS')e.preventDefault()
})
flight.addEventListener('pointerdown',e=>{
 if(globalThis.__sfLab?.record?.playing)return
 if(!game||game.state!=='run'||e.target.tagName!=='CANVAS')return
 const combatMouse=e.pointerType==='mouse'&&game.mission==='escape'
 if(e.button!==0&&!(combatMouse&&e.button===2))return
 e.target.setPointerCapture(e.pointerId)
 if(combatMouse)escapeMouse=e.pointerId
 if(e.button===2)return holdWeapon('KeyJ',e.pointerId)
 startStick(e)
})
flight.addEventListener('pointermove',e=>{
 if(globalThis.__sfLab?.record?.playing)return
 // Pointer Events reports intermediate button presses and releases as moves.
 if(e.pointerId===escapeMouse){
  if(e.clientX<0||e.clientY<0||e.clientX>=innerWidth||e.clientY>=innerHeight||!e.buttons)
   return endFlightPointer(e.pointerId,true)
  if(e.buttons&2){
   if(!weaponInputs.has(e.pointerId))holdWeapon('KeyJ',e.pointerId)
  }else releaseWeapon(e.pointerId)
  if(!(e.buttons&1)){
   if(game.joystick?.id===e.pointerId)game.joystick=null
   return
  }
  if(game.joystick?.id!==e.pointerId)startStick(e)
 }
 const j=game?.joystick;if(!j||j.id!==e.pointerId)return
 const r=Math.min(118,H*.18)
 dragStick(j,e.clientX-j.ox,j.oy-e.clientY,r,G.settings)
})
flight.addEventListener('lostpointercapture',e=>{if(game?.joystick?.id===e.pointerId)game.joystick=null})
for(const type of ['pointerup','pointercancel','lostpointercapture'])flight.addEventListener(type,e=>{
 endFlightPointer(e.pointerId,type!=='pointerup')
})
document.addEventListener('mouseleave',()=>{
 if(game?.mission==='escape'&&!globalThis.__sfLab?.record?.playing)game.pointer=null
 if(escapeMouse!==null)endFlightPointer(escapeMouse,true)
})
function recoverPilot(g){
 restoreCheckpoint(g);initPilot(g);g.contact.reset();g.fracture.reset();g.actuate(g,1)
 if(!g.free)g.attitude.setFromUnitVectors(V(0,0,-1),g.gates[g.next].position.clone().sub(g.p).normalize())
 g.fx.power=0;beep(580,.18)
}
function tick(dt,lastStep){
 const g=game,prev=g.p.clone(),rescues=g.respawns
 if(g.lesson){
  if(g.lesson.update(g,approachSpec(ships[ix][5]),controls,dt))beep(g.lesson.complete?1100:820,.1)
  return
 }
 if(g.mission&&!g.surveyStarted){
  if(!controls.has('KeyW')&&!controls.has('ShiftLeft')&&!controls.has('ShiftRight')){
   if(controls.has('KeyK'))weaponNotice(g)
   return
  }
  g.surveyStarted=true
 }
 if(g.trial&&!g.story){
  raceTick(g,controls,dt,lastStep)
  if(g.result&&!g.result.sounded){
   if(g.mission==='escape')releaseAll()
   g.result.sounded=true
   if(g.result.win)G.audio.play('chapter_complete')
   else if(sound&&audio)rupture(audio,G.audio.sfxBus)
  }
  return
 }
 if(g.story){
  if(g.mission==='survey'&&!g.impact)g.expedition.updateSurvey(dt)
  approachTick(g,ships[ix][5],controls,dt)
  if(g.mission==='survey')updateSurveyGuide(g,controls,dt)
  if(g.impact&&!g.impact.sounded){g.impact.sounded=true;if(sound&&audio)rupture(audio,G.audio.sfxBus)}
  return
 }
 if(g.wreck){
  g.time+=dt;g.wreck=max(0,g.wreck-dt)
  g.p.addScaledVector(g.v,dt);g.v.multiplyScalar(exp(-dt*2.4))
  if(!g.wreck){
   recoverPilot(g)
  }
  return
 }
 const prior=g.lastStrike,spares=g.spares
 simulatePilot(g,ships[ix][5],controls,dt);environment(g,dt);if(!g.wreck)rocks(g);if(!g.wreck)g.structureContact?.()
 if(g.pursuit?.active){
  g.pursuit.tick(dt)
  if(!g.pursuit.active)held.delete('KeyG')
 }
 if(spares!==g.spares)beep(1140,.33)
 if(g.wreck){if(sound&&audio)rupture(audio,G.audio.sfxBus);return}
 if(g.free){
  dock(g)
  if(g.docked){
   beep(930,.46);g.shot=0;g.cockpit=false;g.joystick=null
   g.capturePose=g.attitude.clone();g.capturePos=g.p.clone()
   status('done')
  }
 }else if(g.respawns===rescues&&crossGate(g,prev)){
  reward(g)
  beep(g.msg==='ROLL BOOST'?1270:890)
  if(g.next===gateN){
   if(!g.retried){save.best[record()]=min(save.best[record()]||Infinity,g.time+g.penalty);persist()}
   status('done')
  }
 }
 if(g.wreck){if(sound&&audio)rupture(audio,G.audio.sfxBus)}
 else if(prior!==g.lastStrike&&g.damage.engine>=.75)beep(142,.4,.06)
 if(g.respawns>rescues)beep(73,.32,.1)
}
let flightScore
function stopScore(){
 flightScore?.dispose()
 flightScore=null
}
function scoreFlight(g){
 const a=G.audio
 if((g.state!=='run'&&!g.transfer?.active)||!sound||g.result||g.wreck||dialog.open||el('circuits').open||
    a.ctx?.state!=='running'||!a.musicBus||!a.volumes.master||!a.volumes.music||
    G.paused||G.testDeck?.paused||globalThis.__sfLab?.paused||document.hidden)return stopScore()
 if(!flightScore){
  a.setMusic('none')
  flightScore=createFlightScore(a.ctx,a.musicBus)
 }
 let threat=0
 for(const enemy of g.escapeEnemies){
  if(!enemy.active||enemy.destroyed)continue
  if(enemy.kind==='sky'||enemy.kind==='space'){threat=1;break}
  threat=min(.84,threat+.24)
 }
 flightScore.update(max(threat,g.boost ? .77 : .18+min(.37,g.speed/440)))
}
function view(dt,t){
 const g=game,launch=g.sortie
 launch?.step(g,dt)
 if(g.transfer?.active&&g.viewsReady&&g.transfer.advance(dt))go()
 const run=g.state==='run'&&!launch?.active
 if(g.docked&&g.outro<2.6){
  g.outro=Math.min(2.6,g.outro+dt)
  const k=T.MathUtils.smoothstep(g.outro,0,1.25)
  const angle=portSpin(g.time+g.outro)
  const aligned=new T.Quaternion().setFromAxisAngle(V(0,0,1),angle)
  if(axis(g,1,0,0).dot(V(cos(angle),sin(angle),0))<0)aligned.multiply(new T.Quaternion().setFromAxisAngle(V(0,0,1),Math.PI))
  g.attitude.copy(g.capturePose).slerp(aligned,k)
  g.p.copy(g.capturePos).lerp(g.gates[0].position.clone().add(V(0,0,1)),k)
  g.strafe=g.lift=g.steer=0
 }
 if(!g.free&&g.state==='done'&&g.minimal&&g.outro<2.6){
  g.outro=Math.min(2.6,g.outro+min(.08,dt))
  g.cockpit=false;g.shot=3
  g.p.addScaledVector(g.v,min(.08,dt)*Math.exp(-g.outro*.86))
  g.bank*=Math.exp(-dt*5);g.roll*=Math.exp(-dt*2.5)
  g.sling=max(0,g.sling-dt*2);g.boost=false
 }
 if(g.state==='done'&&g.outro>=2.6)el('prompt').hidden=false
 if(run){
  accum+=min(dt,.15)
  while(accum+1e-9>=PHYSICS_STEP&&g.state==='run'){
   const remaining=accum-PHYSICS_STEP
   tick(PHYSICS_STEP,remaining+1e-9<PHYSICS_STEP)
   controls.advance(PHYSICS_STEP)
   accum=remaining
  }
 }
 el('tools').hidden=!!(g.impact||g.result||g.transfer?.active)
 if(g.mission==='survey'){
  if(g.impact)g.cockpit=inCabin(g)
  else if(launch?.active||launch?.wasActive)g.cockpit=launch.active?launch.inCockpit:true
  if(launch)launch.wasActive=launch.active
 }
 const cp=g.cockpit
 if(g.free)g.port.rotation.z=portSpin(g.time+g.outro)
 if(run)for(const {inst,i,obj,rate} of g.drifters){
  if(obj.position.distanceToSquared(g.p)>850*850)continue
  obj.rotateX(rate*min(dt,.15));obj.rotateY(.6*rate*min(dt,.15));obj.updateMatrix()
  inst.setMatrixAt(i,obj.matrix);inst.instanceMatrix.needsUpdate=true
 }
 for(const fn of g.animate)fn()
 g.impacts.update(run?min(dt,.15):0)
 g.fracture.update(run?min(dt,.15):0)
 g.rcs();g.actuate(g,run?min(.15,dt):0)
 const rush=g.boost||g.sling>0&&g.thrust>0?1:0
 rig.visible=!cp;pilot.visible=cp
 flyCam(g,rig,pilot,flames,camera,run||g.outro>0?dt:0,cp,post)
 g.raceCamera?.(camera,cp)
 if(launch?.active){
  launch.frame(g,rig,camera,flames,post)
  // Held controls survive the shot. Discard short taps before flight begins.
  if(g.state==='run')controls.advance(dt)
 }else if(g.mods?.feel&&g.free&&!cp&&!g.impact&&!g.wreck&&!reduced.matches){
  // flyCam already banks the airframe on the assisted course.
  rig.rotateZ(g.bank*1.55)
 }
 if(g.mission)g.motion.update(camera,pilot,flames,reduced.matches||G.filmMode,sound&&!!audio&&!dialog.open&&!el('circuits').open)
 g.lumi?.update(run||g.state==='ready'||launch?.active?dt:0)
 if(!g.mission&&g.mods?.sound&&!reduced.matches&&!g.impact&&!g.wreck){
  const kick=launch?.active?launch.drive:g.boost?.65:g.power*.23
  const phase=launch?.active?launch.idle:g.time
  camera.translateY(kick*(.009*sin(phase*43)+.005*sin(phase*72)))
 }
 // A replay tick can advance the camera without a renderer draw.
 if(g.transfer?.active)g.transfer.pose(rig,pilot,flames,camera)
 if(g.aimCamera)camera.updateMatrixWorld()
 g.sky.position.copy(camera.position)
 scene.userData.followKey?.(g.p)
 g.entryAir?.()
 if(launch?.active)launch.bay.visible=false
 if(!scene.userData.lowPower)g.captureEnvironment?.()
 if(launch?.active)launch.bay.visible=launch.visible
 if(gain&&sound&&g.transfer?.active){
  gain.gain.setTargetAtTime(.031,audio.currentTime,.09)
  hum.frequency.setTargetAtTime(68,audio.currentTime,.13)
 }
 if(gain&&sound&&g.state==='run'){
  const power=launch?.active?launch.drive:g.power
  const speed=launch?.active?launch.drive*82:g.speed
  if(g.mods?.sound)engine?.(power,speed,rush)
  gain.gain.setTargetAtTime(g.wreck||g.mission&&(g.result||g.impact?.elapsed>=1.42)?0:.008+(power*.037+rush*.02)*g.engineOutput+Number(g.brake)*.008,audio.currentTime,.055)
  hum.frequency.setTargetAtTime(31+power*47*g.engineOutput+speed*.16+sin(t*14)*1.4,audio.currentTime,.055)
 }

 if(cp){
  game.wheel.rotation.z=-.18*g.steer
  instrument(g)
 }
 // Update the view here. The renderer updates the cockpit meshes once.
 camera.updateWorldMatrix(false,false)

 ctx.clearRect(0,0,W,H)
 if(g.transfer?.active)return g.transfer.overlay(ctx,W,H)
 if(launch?.active){if(g.mission==='survey')drawSurveyGuide(g,ctx,W,H);return}
 function text(s,x,y,size=14,c='#fff',align='left',face='monospace'){
 ctx.fillStyle=c;ctx.textAlign=align;ctx.font=(face==='grid'?'':'600 ')+size+'px '+face;ctx.shadowColor='#02080e';ctx.shadowBlur=5;ctx.fillText(s,x,y);ctx.shadowBlur=0
 }
 if(g.docked){
  ctx.save();ctx.globalAlpha=T.MathUtils.smoothstep(g.outro,.15,.67)
  ctx.fillStyle='#020a13c9';ctx.fillRect(W*.5-156,H*.21-36,312,80)
  text('MERIDIAN    /    PORT 07',W*.5,H*.21-8,14,'#9eeaff','center')
  text('DOCKED',W*.5,H*.21+27,32,'#fff','center','grid')
  ctx.restore();return
 }
 if(!g.free&&g.minimal&&g.state==='done'){
  const k=T.MathUtils.smoothstep(g.outro,.42,1.1)
  ctx.save();ctx.globalAlpha=k
  const scale=Math.min(W/1480,H/830)
  ctx.scale(scale,scale)
  const low=H/scale-96
  const veil=ctx.createLinearGradient(0,low-180,0,low+96)
  veil.addColorStop(0,'#02071200');veil.addColorStop(1,'#02060cdf')
  ctx.fillStyle=veil;ctx.fillRect(0,low-180,W/scale,276)
  text('ORBIT GRID    /    '+routes[g.route][1]+'    +    '+ships[ix][0]+' '+ships[ix][1],58,low-60,16,'#a9edff')
  text('FINISH     '+(g.time+g.penalty).toFixed(2)+' S',55,low+15,78,'white','left','grid')
  text('GATES   '+g.pass+' / 20       ROLL BOOST   × '+g.bonus,58,low+53,16,'#d1e8ef')
  ctx.restore()
  return
 }
 if(g.trial&&g.result){raceHUD(g,ctx,camera,text,W,H);return}
 if(g.impact){
  drawApproach(g,text,W,H,ctx,reduced.matches)
  if(g.mission)drawNav(g,ctx,camera,W,H,null,text)
  return
 }
 if(g.wreck){
  text('선체 파괴　 /　'+g.wreck.toFixed(1)+'초 후 복귀',W*.5,H*.77,18,'#ffb274','center','sans-serif')
  return
 }
 if(g.lesson){
  if(g.state==='run')drawRoute(g,ctx,camera,W,H)
  if(g.state==='run'){
   text('SIM    /    '+nameOf(ix),26,42,18,'#ffbe75','left','grid')
   text(Math.round(g.speed)+' m/s',26,80,34,'white','left','grid')
  }
  return
 }
 if(g.state==='run')drawNav(g,ctx,camera,W,H,g.trial?.stock?'TEST':g.trial?'ESCAPE':g.story?'MARS':routes[g.route][1],text)
 if(g.state==='run'&&g.mission==='survey')drawSurveyGuide(g,ctx,W,H)
 if(g.trial)raceHUD(g,ctx,camera,text,W,H)
 if(g.flock&&g.state==='run'){
  const lock=g.ammo&&targetRock(g)
  g.escapeTarget=lock?.isFlyer?lock:null
  drawEscapeEnemies(g,ctx,camera,W,H,G.testMode && !G.filmMode)
  g.lumi?.drawGuide?.(ctx,W,H)
 }
}
function loop(ms){
 let terminal=false
 if(!renderer||!scene||world!==token||document.hidden)return false
 if(resizePending)resize()
 if(!W||!H)return false
 // Keep a parked camera still. Pointer drags, zoom, camera switches,
 // asynchronous texture loads and quality/viewport changes redraw immediately.
 const changed=live
  ? !game.viewsReady || game.state!==lastView.state || game.cockpit!==lastView.cockpit ||
    game.shot!==lastView.shot || game.minimal!==lastView.minimal
  : angle!==lastView.angle || elev!==lastView.elev || dist!==lastView.dist || tab!==lastView.tab
 const animate=live?game.state==='ready' && (game.sortie?.active||game.transfer?.active) && !reduced.matches:orbit && !drag
 const dt=frames.next(ms,game,animate,scene.userData.lowPower,changed)
 if(dt===null)return false
 if(live){
  const state=game.state
  view(dt,ms*.001)
  if(game.mission==='escape')scoreFlight(game)
  lastView.state=state;lastView.cockpit=game.cockpit;lastView.shot=game.shot;lastView.minimal=game.minimal
  terminal=!!((game?.result&&game.reentry>=1.65)||game?.impact?.elapsed>=FALL_SECONDS)
 }
 else{
  if(!drag&&orbit){
   inspectionTime+=Math.min(.08,dt)
   angle+=Math.min(.08,dt)*(mods.fleet?.093:.139)
   if(!reduced.matches){
    rig.position.set(0,0,0);rig.rotation.set(0,0,0)
    hover(rig,inspectionTime,.75)
   }
  }
  camera.position.set(-dist*sin(angle)*cos(elev),dist*sin(elev),-dist*cos(angle)*cos(elev))
  camera.position.add(lookTarget);camera.lookAt(lookTarget)
  lastView.angle=angle;lastView.elev=elev;lastView.dist=dist;lastView.tab=tab
 }
 // Upload the other camera's geometry and textures before the first visible
 // frame. This offscreen draw never advances the simulation or changes keys.
 if(live&&!game.viewsReady){
  const lamp=game.panel.lamp
  const saved=[rig.visible,pilot.visible,lamp.intensity]
  try{
   rig.visible=game.cockpit
   pilot.visible=!game.cockpit
   if(pilot.visible)instrument(game)
   renderer.setRenderTarget(warm);renderer.render(scene,camera)
   game.viewsReady=true
   if(game.state==='ready'&&!game.transfer?.active&&downKeys.has('KeyW'))go()
  }finally{
   ;[rig.visible,pilot.visible,lamp.intensity]=saved
  }
 }
 renderer.setRenderTarget(R);renderer.render(scene,camera)
 renderer.setRenderTarget(directOutput?null:ldr);renderer.render(ps,pc)
 if(!directOutput){renderer.setRenderTarget(null);renderer.render(edges,pc)}
 if(live&&!el('launching').hidden){
  flight.prepend(renderer.domElement);flight.hidden=false
  deck.classList.add('flying');deck.classList.remove('groundLaunch')
  el('launching').hidden=true
  flight.focus({preventScroll:true})
 }
 if(game)game.textureRefresh=false
 // A slow saved-world reset must not clear the visible shared canvas.
 if(terminal&&game.preparingSurface)return true
 if(terminal&&game.impact)return finish(game.impact.report)
 if(terminal)return finish(game.result)
 return true
}
function finish(report){
 // Dispose temporary flight-only cuts, then pass the real mesh to the surface.
 const hull=report&&!trial ? ship : null
 if(hull&&(game.mission==='survey'||cut(11))){
  G.entryCamera={offset:camera.position.clone().sub(rig.position),attitude:rig.quaternion.clone(),
   rotation:camera.quaternion.clone(),fov:camera.fov}
 }
 if(hull)delete cache[keys[report.shipIndex]]
 leave()
 if(deck.classList.contains('zoom'))zoom()
 host.hidden=true
 const r=G.renderer
 r.setRenderTarget(null)
 // Mars owns the renderer again. Release flight-only storage until next use.
 R?.dispose();ldr?.dispose();warm?.dispose()
 canvas.width=canvas.height=1
 frames.reset()
 document.body.prepend(r.domElement)
 G.input.keys.clear();G.input.endFrame()
 trial=null;el('exit').textContent='격납고'
 const training=G.returnToMars
 onReturn(report,hull)
 if(!report&&G.mode==='title')G.ui.titleEl?.querySelector('.menu button.current')?.focus({preventScroll:true})
 if(!report&&training&&G.menu==='pause')G.ui.overlay?.querySelector('#pause-training')?.focus()
}
el('back').onclick=()=>finish(null)
function launch(index,setup){
 trial=setup;story=setup.stock;ix=index;tab=0
 host.hidden=false;deck.classList.add('story')
 if(!audio&&G.settings.volume>0&&(G.settings.sfx>0||G.settings.music>0))el('sound').click()
 el('exit').textContent='화성 복귀'
 G.renderer.toneMappingExposure=1
 G.input.keys.clear();G.input.endFrame()
 enter(true)
}
function open(campaign, selected, immediate=false){
 trial=null
 story=campaign
 host.hidden=false
 deck.classList.toggle('story',story)
 el('drive').textContent=story?'비행 준비　→':'시험 비행'
 G.renderer.toneMappingExposure=1
 G.input.keys.clear();G.input.endFrame()
 if(!audio&&G.settings.volume>0&&(G.settings.sfx>0||G.settings.music>0))el('sound').click()
 if(immediate){
  ix=0;tab=0
  return enter(true,true)
 }
 show(selected??(campaign?0:save.pick),0)
 deck.scrollTop=0
 if(!el('garage').inert){
  const action=el('drive')
  const entry=action.getBoundingClientRect().bottom<=innerHeight?action:nav[0]
  entry.focus({preventScroll:true})
 }
}
return {open,launch,loop,studioLight,applyQuality,suspend,get inspection(){return live?null:{angle,elev,dist,orbit,ix}},get game(){return game}}
}
