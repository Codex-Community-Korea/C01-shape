// Entry for the lab server and its isolated offline build.
import {PREFIX} from '../campaign/slots.mjs'
import {baseline,clean,stages,defaults} from './values.js'
import {installSkip} from './skip.js'
function memory(){
 const map=new Map()
 return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)}
}
const offline=!!document.querySelector('meta[name=starfall-offline-b]')
const preferences=PREFIX+(offline?'demo.settings':'lab.settings')
let saved
try{saved=JSON.parse(sessionStorage.getItem(preferences))}catch{}
const urlAtStart=new URL(location.href)
const params=urlAtStart.searchParams
if(params.has('ship')&&params.get('ship')!=='0'){
 params.set('ship','0')
 history.replaceState(history.state,'',urlAtStart)
}
const lab=globalThis.__sfLab={
 v:{...baseline},b:clean({...defaults,...saved?.b}),side:saved?.side==='A'?'A':'B',
 rate:1,paused:false,once:false,released:false,storage:memory(),temporary:memory(),
 stage:params.get('test')||params.get('labStart')||'title',
 offline,demo:true,ship:0,
 set(side,changes={}){
  const next=clean({...this.b,...changes})
  if(Object.keys(next).some(k=>next[k]!==this.b[k]))this.record?.invalidateB()
  this.b=next
  this.side=side
  const oldView=this.v.firstPerson
  Object.assign(this.v,side==='A'?baseline:this.b)
  window.G?.orbit?.game?.labBelt?.sync()
  if(oldView!==this.v.firstPerson)this.applyView?.(this.v.firstPerson===true)
  try{sessionStorage.setItem(preferences,JSON.stringify({side,b:this.b}))}catch{}
  this.refresh?.()
 },
 jump(id,ship=this.ship,free=false,meet=false){
  if(!Object.hasOwn(stages,id))return
  if(this.demo)ship=0
  const url=offline?new URL(location.href):new URL('/',location.origin)
  url.search=url.hash=''
  if(globalThis.shapeEdition?.lab)url.searchParams.set('lab','1')
  if(['training','journey','pilot','preimpact','briefing'].includes(id)){
   url.searchParams.set('labStart',id)
   if(['pilot','preimpact','briefing'].includes(id))url.searchParams.set('ship',String(ship))
  }
  else if(id!=='title'){
   url.searchParams.set('test',id)
   url.searchParams.set('ship',String(ship))
   url.searchParams.set('resources',free?'1':'0')
   if(meet)url.searchParams.set('meet','1')
  }
  if(!meet&&window.G?.testDeck?.labJump?.(id,ship,free))return
  if(host()?.switchScene(window,url.href,stages[id]))return
  location.assign(url)
 }
}
function host(){
 try{return window.parent!==window&&window.parent.location.origin===location.origin?window.parent.starfallHost:null}
 catch{return null}
}
installSkip(lab)
lab.set(lab.side)
lab.storage.setItem(PREFIX+'pilot','1')
const [{recorder},{mount}]=await Promise.all([import('./recorder.js'),import('./panel.js')])
const record=recorder(lab)
lab.record=record
let last=0,time=0,carry=0,started=false
let hold=params.get('hold')==='1'
lab.captureReady=()=>{if(hold){hold=false;lab.awaitingCapture=true}}
lab.checkpoint=target=>{
 lab.releaseHeldSky?.()
 record.clear()
 lab.paused=lab.once=lab.released=lab.awaitingCapture=false
 carry=0
 lab.stage=target.sourceId||target.stage.id
 queueMicrotask(()=>host()?.sync(window,location.search))
 lab.ship=lab.demo?0:target.ship
 lab.syncStage?.()
}
const frame=1/60
function captureFrame(lab,drawn,G){
 if(!lab.awaitingCapture||drawn!==true)return
 lab.awaitingCapture=false
 lab.paused=true
 lab.refresh?.()
 // The shared sky normally wakes the orbit renderer. A held surface has
 // no live flight to receive that request. Coalesce late loads until RAF.
 const {sky,mode}=G
 if((mode!=='play'&&mode!=='cinematic')||!sky?.onTextureReady)return
 if(!Object.values(sky.orbitTextures).some(t=>!t.image))return
 const ready=sky.onTextureReady
 const request=()=>{ready.call(sky);lab.heldSkyDirty=true}
 sky.onTextureReady=request
 lab.releaseHeldSky=()=>{
  if(sky.onTextureReady===request)sky.onTextureReady=ready
  lab.heldSkyDirty=false
  lab.releaseHeldSky=null
 }
}
lab.tick=function(G,now,immediate,step,waiting=false){
 if(immediate)return captureFrame(lab,step(now,true,0,true),G)
 if(!started){
  started=true;time=now
  if(G.mode==='title'&&['training','journey'].includes(lab.stage)){
   const text=lab.stage==='training'?'비행 훈련':'새로운 여정'
   const button=[...G.ui.titleEl.querySelectorAll('button')].find(el=>el.innerText.trim().startsWith(text))
   button?.click()
  }
 }
 const delta=last?Math.max(0,Math.min(.1,(now-last)/1000)):frame
 last=now
 if(G.testDeck.paused||document.hidden){carry=0;G.input.endFrame();return}
 // A paused lab must still let the first frame dismiss the loading shell.
 // Render a requested checkpoint at its exact time. A skipped draw retries
 // next RAF without advancing the simulation or recording phantom input.
 if(lab.awaitingCapture||lab.paused&&!lab.once){
  carry=0
  const repaint=G.mode==='orbit'&&G.orbit?.game?.textureRefresh
  if(waiting||lab.awaitingCapture||repaint)captureFrame(lab,step(now,true,0,true),G)
  else if(lab.heldSkyDirty){
   lab.heldSkyDirty=false
   // Even a zero-delta game step would consume input and update entities.
   if(G.mode==='play'||G.mode==='cinematic'){
    if(G.filmMode)G.testDeck.renderFilm(0)
    else G.post.render(0)
   }
  }
  return
 }
 if(lab.once)lab.heldSkyDirty=false
 else lab.releaseHeldSky?.()
 carry=lab.once?frame:Math.min(.13334,carry+delta*lab.rate)
 lab.once=false
 const count=Math.floor((carry+1e-8)/frame)
 for(let i=0;i<count;i++){
  carry-=frame;time+=1000/60
  const mode=G.mode
  const playback=record.before(G)
  // A slow browser frame may owe several physics ticks. Only submit the
  // last view to the GPU, including during the crash and ground cinematic.
  const draw=i===count-1||record.finishing
  const drawn=step(time,false,frame,draw)
  if(draw)captureFrame(lab,drawn,G)
  if(playback)record.after(G)
  if(G.mode!==mode||lab.paused||G.testDeck.paused){carry=0;break}
 }
}
const {installCrewDialog}=await import('./crew-dialog.js')
installCrewDialog(lab)
mount(lab)
window.render_game_to_text=()=>JSON.stringify(lab.read())
import('../main.js').catch(err=>{
 console.error(err)
 const tag=document.getElementById('loadtip')
 if(tag)tag.textContent='개발 모듈을 확인하세요. '+err.message
})
