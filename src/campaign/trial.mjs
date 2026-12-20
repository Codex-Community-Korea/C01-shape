import {readTest,testUrl,testCheckpoint,testStages,terraStages} from './teststate.mjs'
import {createLab} from '../interface/lab.mjs'
import {testDeck,deckStage,deckTerra} from '../interface/testdeck.mjs'
import {el,toast} from '../interface/ui.mjs'
import '../interface/trial.css'

const cleanLink=new URL(location.href)
if(readTest(cleanLink))for(const key of ['test','ship','resources','film','shot','terra'])cleanLink.searchParams.delete(key)
const replaceLink=url=>{
  // Some browsers disallow changing the search component of file URLs.
  try{history.replaceState(history.state,'',url)}catch{}
}
function offerLink(url,copy){
  const sheet=el('sheet')
  sheet.querySelector('.trial-link')?.remove()
  const box=document.createElement('div')
  box.className='trial-link'
  const a=document.createElement('a')
  a.href=url
  a.target='_blank'
  a.rel='noopener noreferrer'
  a.textContent='새 탭에서 테스트 시작 ↗'
  const field=document.createElement('input')
  field.type='text'
  field.readOnly=true
  field.value=url
  field.setAttribute('aria-label','테스트 링크')
  field.addEventListener('click',()=>field.select())
  box.append(a,field)
  sheet.querySelector('.actions').before(box)
  if(copy){
    field.focus()
    field.select()
    toast('링크를 선택했습니다. 복사 단축키를 사용하세요.')
  }
}
async function copyLink(url){
  const deck=el('testDeck')
  try{
    await navigator.clipboard.writeText(url)
    if(deck.isConnected)toast('테스트 링크를 복사했습니다.')
  }catch{
    if(deck.isConnected)offerLink(url,true)
  }
}

// Never attach a rehearsal to a journey. A paused expedition stays in its own tab.
export function createTrial({read,begin,home,open,close,clear,redraw}){
  let active=null,draft={id:'egress',ship:1,film:false,resources:false,shot:'free'}
  let paused=false,queued=0,god=false,rate=1,fps=0,lab,hidden=false,camera=false
  const build=document.querySelector('.serial')?.textContent.split('BUILD').at(-1).trim()
  function visibility(){
    const surface=active&&read().stage==='surface'
    document.body.classList.toggle('trial-live',!!active)
    document.body.classList.toggle('trial-film',!!surface&&hidden)
    document.body.classList.toggle('trial-camera',!!surface&&camera)
    if(!surface)lab?.hide()
  }
  function start(config){
    const saved=testCheckpoint(config)
    if(!saved)return
    active={...saved.test,id:config.id}
    paused=god=hidden=camera=false
    rate=1
    queued=0
    lab??=createLab(handle)
    replaceLink(testUrl(active))
    begin(saved,active)
    const world=read().world
    camera=hidden=!!active.film&&world.startCamera(active)
    visibility()
    redraw()
    update()
  }
  function stop(){
    if(!active)return
    if(camera)read().world.stopCamera()
    lab.destroy()
    lab=null
    active=null
    paused=god=hidden=camera=false
    queued=0
    rate=1
    visibility()
    replaceLink(cleanLink.href)
  }
  function deck(){
    draft={...(active??draft)}
    if(active)draft.id=read().world.snapshot().test?.id??active.id
    testDeck(draft)
  }
  function launch(config){
    if(active||read().stage==='intro'){start(config);return}
    const url=testUrl(config)
    if(!url)return
    // An embedded browser may throw when opening windows. Always keep a usable link.
    try{window.open(url,'_blank','noopener,noreferrer')}catch{}
    open('pause')
    offerLink(url,false)
  }
  function fresh(id){
    const config={...(active??draft),id}
    delete config.terra
    return config
  }
  function terraform(n){
    const terra=Number(n)
    if(!Number.isInteger(terra)||terra<1||terra>5)return
    launch({...fresh('upgrade'),terra,film:false,shot:'free'})
  }
  function choose(action){
    const id=deckStage()??draft.id
    const terra=Number(deckTerra())
    draft.id=id
    if(terra>=1&&terra<=5)draft.terra=terra
    else delete draft.terra
    if(action==='test-copy'){
      const config=draft.terra?{...draft,id:'upgrade',film:false,shot:'free'}:draft
      copyLink(testUrl(config))
      return
    }
    if(/^test-terra-[1-5]$/.test(action)){
      launch({...draft,id:'upgrade',terra:Number(action.at(-1)),film:false,shot:'free'})
      return
    }
    if(action.startsWith('test-start-')){
      const config={...draft,id:action.slice(11)}
      delete config.terra
      launch(config)
      return
    }
    if(action==='test-film')draft.film=!draft.film
    if(action==='test-resources')draft.resources=!draft.resources
    if(action.startsWith('test-ship-'))draft.ship=Number(action.slice(10))
    if(action.startsWith('test-shot-'))draft.shot=action.slice(10)
    testDeck(draft)
  }
  function changeStage(direction){
    if(active.terra){
      const index=terraStages.findIndex(s=>s.id===active.terra)
      const n=terraStages.length
      terraform(terraStages[(index+direction+n)%n].id)
      return
    }
    const id=read().world.snapshot().test.id
    const index=testStages.findIndex(s=>s.id===id)
    start(fresh(testStages[(index+direction+testStages.length)%testStages.length].id))
  }
  function endCamera(){
    if(camera)read().world.stopCamera()
    camera=hidden=false
    active.film=false
    active.shot='free'
    clear()
    visibility()
    replaceLink(testUrl(active))
  }
  function labAction(key,value){
    const {world,modal,stage}=read()
    if(!active)return
    if(key==='exit'){home();return}
    if(key==='retry'){start(active);return}
    if(key==='menu'){open('testdeck');return}
    if(key==='prev'||key==='next'){changeStage(key==='prev'?-1:1);return}
    if(key==='stage'){start(fresh(value));return}
    if(key==='terra'){terraform(value);return}
    if(stage!=='surface')return
    if(key==='return'){
      if(modal)close()
      endCamera()
    }else if(key==='toggle'){
      hidden=false
      lab.toggle()
    }else if(key==='film'){
      hidden=!hidden
      clear()
    }else if(key==='free'){
      if(camera)endCamera()
      else{
        active.shot='free'
        active.film=true
        clear()
        camera=hidden=world.startCamera(active)
        replaceLink(testUrl(active))
      }
    }else if(key==='pause'){
      paused=!paused
      queued=0
      clear()
    }else if(key==='step'){
      paused=true
      queued++
    }else if(key==='rate'){
      if([.1,.25,.5,1,1.5,2].includes(value))rate=value
    }else if(key==='resources'){
      active.resources=!active.resources
      world.work.setUnlimited(active.resources)
      replaceLink(testUrl(active))
    }else if(['home','refill','warp','day','night','god'].includes(key)){
      if(camera&&(key==='home'||key==='warp'))endCamera()
      const result=world.debug(key,key==='god'?!god:value)
      if(key==='god'&&result?.ok!==false)god=!god
      if(result?.message)toast(result.message)
    }
    visibility()
    if(paused||key==='return')redraw()
    update()
  }
  function handle(action,value){
    if(/^base-demo-[1-5]$/.test(action))terraform(action.at(-1))
    else if(action==='testdeck')open('testdeck')
    else if(action.startsWith('test-'))choose(action)
    else if(action.startsWith('lab-'))labAction(action.slice(4),value)
    else return false
    return true
  }
  function keydown(event){
    if(event.metaKey||event.ctrlKey||event.altKey||event.isComposing)return
    const {code,key}=event
    const back=code==='Backquote'||key==='₩'||key==='`'||code==='IntlBackslash'
    // The shared menu leaves text and select controls to the browser.
    if((code==='Escape'||active&&back&&!event.shiftKey)&&event.target.closest?.('#deckStage,.trial-link input')){
      event.preventDefault()
      event.stopImmediatePropagation()
      if(!event.repeat)el('sheet').querySelector('[data-act="close"]')?.click()
      return
    }
    if(!active)return
    const {modal,stage}=read()
    if(modal==='sortie'||modal==='testdeck'&&code==='F8')return
    if(event.target.closest?.('input,select,textarea,[contenteditable=true]')&&code!=='F2')return
    let cmd
    if(code==='F2')cmd='toggle'
    else if(back&&event.shiftKey)cmd='retry'
    else if(back&&modal==='testdeck')cmd='dismiss'
    else if(modal)return
    else if(back)cmd=hidden||camera?'return':'menu'
    else if(code==='PageUp')cmd='prev'
    else if(code==='PageDown')cmd='next'
    else if(stage==='surface')cmd=({F4:'pause',F6:'step',F8:'film'})[code]
    if(!cmd)return
    event.preventDefault()
    event.stopImmediatePropagation()
    if(event.repeat)return
    if(cmd==='dismiss')close()
    else if(cmd==='toggle'&&(modal||stage!=='surface'))return
    else labAction(cmd)
  }
  window.addEventListener('keydown',keydown,true)
  // Touch devices need a way back even with every overlay hidden.
  let tap=null
  const canvas=el('universe')
  canvas.addEventListener('pointerdown',event=>{
    if(hidden&&event.pointerType==='touch')tap=event
  })
  canvas.addEventListener('pointerup',event=>{
    if(!tap||event.pointerId!==tap.pointerId)return
    const moved=Math.hypot(event.clientX-tap.clientX,event.clientY-tap.clientY)
    tap=null
    if(hidden&&moved<6)labAction('return')
  })
  canvas.addEventListener('pointercancel',()=>{tap=null})
  function update(dt=0){
    if(!active||read().stage!=='surface')return
    const {world}=read()
    if(camera&&!world.director.active)endCamera()
    if(dt>0)fps=fps?fps*.9+.1/dt:1/dt
    const s=world.snapshot()
    lab.update({...active,id:s.test.id,build,paused,rate,god,fps,
      film:hidden||camera,shot:camera?active.shot:null,hour:s.hour,terra:s.test.terra,
      speed:s.riding?s.speed:world.audio().speed,
      x:s.director.anchor?.x??s.x,z:s.director.anchor?.z??s.z,...s.suit})
  }
  function slice(dt){
    if(!active||read().stage!=='surface')return dt
    if(!paused)return dt*rate
    if(!queued)return 0
    queued--
    return 1/60
  }
  return {deck,handle,update,slice,stop,visibility,
    boot(){const initial=readTest();if(initial)start(initial)},
    get active(){return !!active},
    get paused(){return paused&&read().stage==='surface'},
    get camera(){return camera},
    get hidden(){return hidden},
    snapshot:()=>active&&{...active,rate,god,paused,hidden,camera}
  }
}
