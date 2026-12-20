import {WebGLRenderer,Scene,PerspectiveCamera,DirectionalLight,HemisphereLight,Color,Points,PointsMaterial,BufferGeometry,Float32BufferAttribute} from 'three'
import {createDockPractice} from './dock-practice.mjs'
import {createDockStation} from '../pilot/dock-station.mjs'
import {el,show,button} from './ui.mjs'
import {createShowroom} from '../pilot/showroom.mjs'
import {createDockAudio} from '../pilot/dock-audio.mjs'
import {createKiteRefit} from '../pilot/refit.mjs'
import {applyFrame,decodeFit,encodeFit,frames,weapons,barriers,partKeys} from '../pilot/kite-fit.mjs'
import {launch} from '../pilot/flight.mjs'
import {installations,drillReady,needsDrill} from '../surface/economy.mjs'
import {affordable,bill} from '../surface/work.mjs'
import './kite-bay.css'

const kinds={
  frame:[frames,['기본','중장갑','소형','고속','화력']],
  weapon:[weapons,['유도탄','레이저','산탄포']],
  barrier:[barriers,['빙결막','반사장','펄스장']]
}
const notes={
  standard:'장착한 부품의 기본 성능으로 비행합니다.',
  tank:'방어 2회 추가 · 피격 피해 35% 감소 · 최고 속도 12% 감소',
  compact:'피격 반경 20% 감소 · 선회 속도 15% 증가',
  speed:'최고 속도 15% 증가 · 가속 12% 증가',
  assault:'출격 시 탄약 4발 추가',
  guided:'자동 추적', laser:'720 m 관통', scatter:'표적 최대 3개',
  ice:'1.05초 보호', reflect:'이동 운석 파괴', pulse:'2초 보호'
}
const marks={
  standard:'M12 2L16 11L22 17V20L14 17L12 22L10 17L2 20V17L8 11Z M12 9V14',
  tank:'M12 2L21 6V11Q21 18 12 22Q3 18 3 11V6Z M8 9L12 12L16 9M8 13L12 16L16 13',
  compact:'M3 3L9 9M4 9H9V4M21 3L15 9M20 9H15V4M3 21L9 15M4 15H9V20M21 21L15 15M20 15H15V20',
  speed:'M4 5L11 12L4 19M12 5L19 12L12 19M1 12H6',
  assault:'M3 8V3H8M16 3H21V8M3 16V21H8M16 21H21V16M8 16V12L12 6L16 12V16ZH8M12 15V18',
  guided:'M7 13L16 4L21 3L20 8L11 17ZM7 13H3L7 9H11M11 17V21L15 17V13M3 21L7 17',
  laser:'M3 16L10 9L15 14L8 21ZM12 11L21 2M16 13L22 7',
  scatter:'M8 21V16H16V21ZM12 12V3M7 13L2 6M17 13L22 6M10 5L12 2L14 5',
  ice:'M12 2V22M3 7L21 17M3 17L21 7M8 3L12 6L16 3M8 21L12 18L16 21M3 12L6 10M21 12L18 14',
  reflect:'M2 6L10 15L21 4M14 4H21V11M3 20H21',
  pulse:'M2 12H7L10 5L14 19L17 12H22M6 4Q-1 12 6 20M18 4Q25 12 18 20'
}
const lookouts={all:'전체',front:'기수',rear:'엔진',gyro:'항법',missile:'무장',shield:'방어막'}
const shortNames={iron:'철',quartz:'규사',ice:'얼음',titanium:'티타늄',aurorite:'오로라이트',iridium:'이리듐'}
const groupLook={frame:'all',weapon:'missile',barrier:'shield'}
const icon=id=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${marks[id]}"/></svg>`
function choices(group,gear){
  const {shield,missile,engine,gyro}=gear.modules
  const locks={tank:!shield&&'방어막 I',compact:!gyro&&'항법 I',speed:!engine&&'엔진 I',assault:!missile&&'무기 I',
    guided:!missile&&'무기 I',laser:missile<2&&'무기 II',scatter:missile<2&&'무기 II',
    ice:!shield&&'방어막 I',reflect:shield<2&&'방어막 II',pulse:!(shield&&gyro)&&'방어막·항법 I'}
  const [items,names]=kinds[group]
  return items.map((id,i)=>{
    const lock=locks[id],note=lock?lock+' 필요':group==='frame'?'':notes[id]
    return `<button data-group="${group}" data-choice="${id}" aria-pressed="${!lock&&gear[group]===id}" ${lock?'disabled':''} title="${notes[id]}">
      ${icon(id)}<span>${names[i]}${note?'<small>'+note+'</small>':''}</span></button>`
  }).join('')
}
function instruments(ship){
  const stats=[['최고 속도',ship.maxSpeed,'m/s'],['가속',ship.acceleration,'m/s²'],['선회',ship.turn*180/Math.PI,'°/s'],
    ['안정성',ship.stability,''],['방어',ship.shield,'회'],['탄약',ship.ammo,'발']]
  return stats.map(([name,n,u])=>`<span>${name}<strong>${Math.round(n)} <small>${u}</small></strong></span>`).join('')
}

// The refit model supplies names and performance previews only. Ground inventory
// remains the sole authority on installation, drill unlocks and material costs.
function workshop(e,gear,canUpgrade){
  const plan=createKiteRefit({readings:modules=>{
    const s=applyFrame(launch({index:0,modules}),gear.frame)
    return [s.maxSpeed,s.acceleration,s.turn*180/Math.PI,s.stability,s.shield,s.ammo]
  }})
  for(const key of partKeys)for(let i=1;i<=gear.modules[key];i++)plan.set(key,i)
  const {nodes}=plan.state
  return nodes.map(node=>{
    const {key,level,active,name,effect}=node
    const next=level===gear.modules[key]+1
    const locked=!next||needsDrill(e,key)
    const canFit=canUpgrade&&next&&affordable(e,key)
    const label=active?'장착 완료':!canUpgrade?'지상 전용':!next?'1단계 필요':locked?'드릴 필요':canFit?'장착':'추적'
    const price=next?bill(key,e,shortNames):active?'':node.cost
    const cmd=!canUpgrade||active||locked?'disabled':canFit?'data-fit="'+key+'"':'data-act="find-'+key+'"'
    return `<button data-part="${key}" data-level="${level}" ${cmd} class="${active?'fitted':canFit?'available':''}">
      <span><b>${level===1?'I':'II'}　${name}</b><em>${label}</em></span>
      <small>${effect}</small>${price?'<small>'+price+'</small>':''}</button>`
  }).join('')
}

// The preview shares the hangar renderer. Build the orbital model only on demand.
function stationPreview(){
  const scene=new Scene(),camera=new PerspectiveCamera(40,1,1,1600)
  const station=createDockStation(scene)
  const sun=new DirectionalLight(0xffe4bc,3.1)
  sun.position.set(4,6,3)
  scene.background=new Color(0x030c19)
  scene.add(sun,new HemisphereLight(0xb3dfff,0x4a658a,1.9))
  const stars=[]
  for(let i=0;i<640;i++)stars.push(Math.sin(37.1*i)*980,Math.sin(7.18*i)*520,-1060-i%191)
  const sky=new Points(new BufferGeometry().setAttribute('position',new Float32BufferAttribute(stars,3)),
    new PointsMaterial({size:1.3,sizeAttenuation:false,color:0xb3d0fc}))
  scene.add(sky)
  let fraction=0
  return {
    update(renderer,time,dt,zoom){
      fraction+=((zoom?1:0)-fraction)*(1-Math.exp(-dt*5))
      station.update(time)
      const {x,y,z}=station.port
      camera.aspect=renderer.domElement.width/renderer.domElement.height
      const distance=Math.max(345,598/camera.aspect)
      camera.position.set(x+distance*.21*(1-fraction),y+distance*.1*(1-fraction),z+distance*(1-fraction)+97*fraction)
      camera.lookAt(x,y,z)
      camera.updateProjectionMatrix()
      renderer.render(scene,camera)
    },
    dispose(){station.dispose();sky.geometry.dispose();sky.material.dispose()}
  }
}

export function kiteBay({economy,muted=false,low=false,ground=false,onInstall,onChange}){
  const canUpgrade=ground===true&&economy.repaired&&typeof onInstall==='function'

  const sheet=el('sheet')
  sheet.innerHTML=`<div id="kiteBay" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
    <header><div><i></i>STARFALL</div><h2 id="modalTitle">KITE 01　<span>정비창</span></h2><small>화성　/　격납고 01</small></header>
    <div class="kb-body">
      <section class="kb-preview">
        <div class="kb-view">
          <canvas aria-label="기체를 좌우로 드래그해 회전하세요"></canvas>
          <div class="kb-caption"><span>01　 /　 KITE</span><strong data-kb="frameName"></strong><small data-kb="livery" aria-label="흰색과 주황색 기본 도장">세라믹 도장</small></div>
          <div class="kb-view-tools"><button data-station aria-pressed="false">정거장</button><button data-auto>자동 회전</button></div>
          <button data-dock-practice hidden disabled>도킹 연습　↗</button>
          <div class="kb-camera">${Object.entries(lookouts).map(([id,label])=>'<button data-look="'+id+'">'+label+'</button>').join('')}</div>
        </div>
        <div class="kb-instruments" data-kb="stats"></div>
        <div class="kb-group"><h3>기체 특성</h3><div class="kb-options kb-frames" data-kb="frame"></div>
          <p data-kb="advice"></p></div>
      </section>
      <section class="kb-work">
        <div class="kb-group"><h3>부품 강화 <span data-kb="count"></span></h3>
          <div class="kb-stock"><span data-kb="stock" aria-live="polite"></span>${canUpgrade?'':button('surface','지상으로 복귀')}</div>
          <div class="kb-tree" data-kb="tree"></div>
          <p data-kb="drill" aria-live="polite"></p>
        </div>
        <div class="kb-group"><h3>무기</h3><div class="kb-options" data-kb="weapon"></div></div>
        <div class="kb-group"><h3>방어막</h3><div class="kb-options" data-kb="barrier"></div></div>
      </section>
    </div>
    <footer><div><b>지구 귀환</b><span>5.16 km · 표식 20개 · 시간 제한 없음</span></div>
      ${button('close','돌아가기','Esc')}${button('sortie','화성 돌파전')}${button('launch','지구로 출격','Enter','primary')}</footer>
    <button class="kb-skip" disabled hidden>건너뛰기　Space</button>
  </div>`
  show('sheet')
  const root=el('kiteBay'),canvas=root.querySelector('canvas')
  const ui=Object.fromEntries([...root.querySelectorAll('[data-kb]')].map(n=>[n.dataset.kb,n]))
  const launchButton=root.querySelector('[data-act=launch]')
  const skip=root.querySelector('.kb-skip'),auto=root.querySelector('[data-auto]')
  const train=root.querySelector('[data-dock-practice]')
  const stationButton=root.querySelector('[data-station]'),caption=root.querySelector('.kb-caption span')
  const sound=createDockAudio()
  if(muted)sound.toggle()
  else sound.unlock()
  let practice,station,orbital=false,zoom=false
  let bay,renderer,gear,disposed=false,leaving=false,finish,deadline,request,last=0,time=0
  try{
    renderer=new WebGLRenderer({canvas,antialias:!low})
    bay=createShowroom(canvas,renderer)
    if(low)renderer.shadowMap.enabled=false
  }catch(error){
    console.warn('KITE 01 preview unavailable',error)
    canvas.replaceWith('기체 미리보기를 표시할 수 없습니다.')
    for(const b of root.querySelectorAll('[data-look],[data-auto],[data-station]'))b.disabled=true
  }
  function viewStation(visible){
    if(visible){
      station??=stationPreview()
      bay.setAuto(false)
    }
    ui.livery.hidden=visible
    train.disabled=train.hidden=!visible
    orbital=visible
    zoom=false
    stationButton.setAttribute('aria-pressed',String(orbital))
    stationButton.textContent=orbital?'기체 보기':'정거장'
    caption.textContent=orbital?'MERIDIAN':'01　 /　 KITE'
    ui.frameName.textContent=orbital?'PORT 07':kinds.frame[1][frames.indexOf(gear.frame)]
    canvas.style.pointerEvents=orbital?'none':''
    canvas.setAttribute('aria-label',orbital?'메리디안 정거장 07번 접속구':'기체를 좌우로 드래그해 회전하세요')
    if(orbital)for(const b of root.querySelectorAll('[data-look]'))b.setAttribute('aria-pressed','false')
  }
  function focus(look){
    if(orbital)viewStation(false)
    bay?.focus(look)
    for(const b of root.querySelectorAll('[data-look]'))b.setAttribute('aria-pressed',String(b.dataset.look===look||(look==='engine'&&b.dataset.look==='rear')))
  }
  function refresh(){
    if(disposed||leaving)return
    gear=decodeFit(encodeFit(economy.upgrades,economy.kite))
    const {frame,weapon,barrier,modules}=gear
    bay?.setModules({...modules,weapon,barrier})
    if(!orbital)ui.frameName.textContent=kinds.frame[1][frames.indexOf(frame)]
    ui.stats.innerHTML=instruments(applyFrame(launch({index:0,modules}),frame))
    for(const group of Object.keys(kinds))ui[group].innerHTML=choices(group,gear)
    ui.advice.textContent=notes[frame]
    ui.count.textContent=installations(economy)+' / 8'
    const stock=Object.entries(shortNames).filter(([id])=>economy.bag[id]>0).map(([id,name])=>name+' '+economy.bag[id])
    ui.stock.textContent=economy.unlimited===true?'자원 무제한 · 자재 소모 없음':stock.length?'보유 광물　'+stock.join(' · '):'보유 광물 없음'
    ui.tree.innerHTML=workshop(economy,gear,canUpgrade)
    ui.drill.textContent=!canUpgrade?'부품 강화는 화성 지상에서만 가능합니다.':drillReady(economy)?'드릴 Mk.III 가동　·　심층 광물 채굴 가능':
      economy.unlimited===true?'부품을 두 번 장착하면 심층 채굴이 열립니다.':'부품 두 개를 장착하면 심층 채굴과 2단계 강화가 열립니다.'
  }
  function render(now){
    if(disposed)return
    request=requestAnimationFrame(render)
    if(document.hidden){last=now;return}
    if(low&&!leaving&&now-last<32)return
    const dt=Math.max(0,Math.min(.15,(now-last)/1000))
    time+=dt
    last=now
    bay?.update(time)
    if(practice){practice.update(dt);return}
    if(orbital)station.update(renderer,time,dt,zoom)
    const label=orbital?(zoom?'전체 보기':'접속구 확대'):bay?.auto?'회전 정지':'자동 회전'
    if(auto.textContent!==label)auto.textContent=label
    if(leaving&&time>=deadline)finish?.(true)
  }
  function depart(){
    if(disposed||leaving||practice)return Promise.resolve(false)
    leaving=true
    if(orbital)focus('all')
    const duration=bay?.depart()??0
    if(!duration)return Promise.resolve(true)
    if(!muted)sound.unlock()
    sound.play('accept')
    sound.play('depart')
    root.classList.add('kb-leaving')
    for(const b of root.querySelectorAll('button'))b.disabled=true
    skip.hidden=skip.disabled=false
    skip.focus({preventScroll:true})
    deadline=time+duration
    return new Promise(resolve=>{finish=ok=>{finish=null;resolve(ok)}})
  }
  root.addEventListener('click',e=>{
    const target=e.target.closest('button')
    if(disposed||practice||!target||target.disabled||target.getAttribute('aria-disabled')==='true')return
    if(target===skip){finish?.(true);return}
    if(leaving)return
    if(!muted)sound.unlock()
    const {look,group,choice,fit}=target.dataset
    if(look){focus(look);sound.play('focus')}
    if(target===train&&orbital){
      sound.play('hatchOpen')
      practice=createDockPractice({root,renderer,sound,close(){
        practice.dispose()
        practice=null
        sound.play('hatchClose')
        train.focus({preventScroll:true})
      }})
      return
    }
    if(target===stationButton){
      if(orbital)focus('all')
      else viewStation(true)
      sound.play(orbital?'comm':'hatchClose')
    }
    if(target===auto){
      if(orbital)zoom=!zoom
      else bay.setAuto(!bay.auto)
      sound.play(orbital&&zoom?'comm':'focus')
    }
    if(group){
      if(gear[group]!==choice){
        const {frame,weapon,barrier}=gear
        onChange({frame,weapon,barrier,[group]:choice})
        if(disposed)return
        refresh()
      }
      focus(groupLook[group])
      sound.play('select')
      root.querySelector('[data-choice="'+choice+'"]')?.focus({preventScroll:true})
    }
    if(canUpgrade&&fit&&affordable(economy,fit)){
      const before=economy.upgrades[fit]
      onInstall(fit)
      if(disposed)return
      refresh()
      focus(fit)
      if(economy.upgrades[fit]>before){
        sound.play('fit')
        ui.drill.textContent='장착 완료　·　'+ui.drill.textContent
      }
      // A second Enter on the replaced card must not launch a flight or buy another tier.
      const slot=ui.tree.querySelector('[data-part="'+fit+'"][data-level="'+target.dataset.level+'"]')
      if(slot.disabled){
        slot.disabled=false
        slot.setAttribute('aria-disabled','true')
      }
      slot.focus({preventScroll:true})
    }
  })
  function key(e){
    if(disposed||practice||e.altKey||e.ctrlKey||e.metaKey)return
    if(leaving&&e.code==='Space'){
      e.preventDefault();e.stopPropagation()
      if(!e.repeat)finish?.(true)
    }else if(!leaving&&bay&&['ArrowLeft','ArrowRight'].includes(e.code)){
      e.preventDefault();e.stopPropagation()
      if(orbital)zoom=e.code==='ArrowRight'
      else bay.rotate((e.code==='ArrowLeft'?-1:1)*Math.PI/12)
    }
  }
  function dispose(){
    if(disposed)return
    disposed=true
    finish?.(false)
    cancelAnimationFrame(request)
    window.removeEventListener('keydown',key,true)
    practice?.dispose()
    sound.dispose()
    station?.dispose()
    bay?.dispose()
    if(!bay)renderer?.dispose()
    renderer?.forceContextLoss()
    root.remove()
  }
  window.addEventListener('keydown',key,true)
  refresh()
  focus('all')
  launchButton.focus({preventScroll:true})
  last=performance.now()
  render(last)
  return {refresh,depart,dispose,docking:()=>practice?.snapshot()??null}
}
