import css from './panel.css?inline'
import {groups,controls,baseline,stages,lanes,racing,surveyStarts,bands} from './values.js'
import {clearKeys,flightMetrics} from './recorder.js'
import {ships} from '../orbit/ships.js'
import {nearestCrew,crewState} from './crew.js'
import {meetResident} from './meeting.js'
import {W,near} from '../core/constants.js'

const notes={
 비행:'출격 후 적용됩니다. 관성이 높을수록 방향이 늦게 바뀝니다.',
 카메라:'추적 시점에서 비교하세요. 벽에 가까우면 거리가 자동으로 줄어듭니다.',
 지상:'채굴 속도는 자원이 나오는 시점, 드릴 들기는 팔 동작을 바꿉니다.',
 환경:'지상 화면에 적용합니다. 산소막 밝기는 공급 범위에 영향을 주지 않습니다.',
 진행:'직접 채굴한 자원과 지상 난이도를 바꿉니다. 적은 3장 이후 야간과 최종 방어전 증원에 적용됩니다.'
}
const format=n=>String(Number(n.toFixed(2)))
const button=(action,label,title='')=>'<button id="'+action+'" title="'+title+'">'+label+'</button>'
const byKey=new Map(controls.map(c=>[c.key,c]))
const isGround=()=>window.G?.mode==='play'&&!G.menu&&!G.player?.dead
// The title tools and the hangar's scrollable controls move at different
// breakpoints. Find a clear strip on the chosen edge before trying the other.
function placeMenuTab(host,left){
 const gap=6,w=host.offsetWidth,h=host.offsetHeight
 const controls=[]
 for(const root of [document,document.getElementById('orbit')?.shadowRoot]){
  for(const el of root?.querySelectorAll('button,a[href],select,input,[role="button"],#testBar,#courseInfo,#fleetSummary,#spec,#prompt,#bio,#series,#garage h1,header strong,#balance,.modeHint')||[]){
   if(el.closest('[inert],[hidden]'))continue
   const r=el.getBoundingClientRect()
   if(r.width&&r.height&&r.bottom>0&&r.top<innerHeight)controls.push(r)
  }
 }
 controls.sort((a,b)=>a.top-b.top)
 const right=innerWidth-w-8
 const edges=left?[8,right]:[right,8]
 for(const x of [...edges,Math.round((innerWidth-w)/2)]){
  let y=8
  for(const r of controls){
   if(r.right+gap<=x||r.left>=x+w+gap||r.bottom+gap<=y)continue
   if(r.top>=y+h+gap)break
   y=Math.ceil(r.bottom)+gap
  }
  if(y+h>innerHeight-8)continue
  host.style.setProperty('--menu-x',x+'px')
  host.style.setProperty('--menu-y',y+'px')
  return
 }
 host.style.setProperty('--menu-x',edges[0]+'px')
 host.style.setProperty('--menu-y','8px')
}
// Only move the lab. The cockpit tools live in a shadow tree, the return
// transmission owns its skip button and the surface HUD stacks by content.
function positionDock(host,g,folded){
 const flight=g?.mode==='orbit'&&!!g.orbit?.game
 const cinema=g?.mode==='cinematic'||g?.mode==='ending'
 const ground=g?.mode==='play'&&!g.menu&&!g.ui?.overlay&&g.ui?.hudEl?.style.opacity!=='0'
 const menuTab=folded&&(g?.mode==='title'||g?.mode==='orbit'&&(!flight||['ready','pause','done'].includes(g.orbit.game.state))||
  g?.mode==='play'&&(g.paused||g.menu==='pause'))
 const scene=!menuTab&&(flight||cinema||ground)
 const left=host.classList.contains('left')
 const tray=scene&&!folded&&innerWidth<680&&innerHeight>=innerWidth
 // The test deck reserves 54 px above a surface dialog. Keep its close
 // control reachable even if the player moved the lab to the left.
 host.classList.toggle('dialogBar',!!(folded&&g?.mode==='play'&&(g.menu||g.ui?.overlay)))
 host.classList.toggle('menuTab',!!menuTab)
 host.classList.toggle('scene',scene)
 host.classList.toggle('tray',tray)
 if(menuTab&&!host.hidden)placeMenuTab(host,left)
 if(scene&&!host.hidden){
  const gap=8,dock=host.getBoundingClientRect()
  let top=flight?(left?88:54):14,bottom=12
  function avoid(node,below=false){
   const rect=node?.getBoundingClientRect()
   if(!rect?.height||rect.right+gap<=dock.left||rect.left>=dock.right+gap)return
   if(below)bottom=Math.max(bottom,Math.ceil(innerHeight-rect.top)+gap)
   else top=Math.max(top,Math.ceil(rect.bottom)+gap)
  }
  avoid(document.getElementById('testBar'))
  if(flight){
   const orbit=document.getElementById('orbit')?.shadowRoot
   avoid(orbit?.getElementById('tools'))
   avoid(orbit?.getElementById('touch'),true)
  }else if(cinema){
   avoid(document.querySelector('.homecoming button'))
   avoid(g.ui?.skipEl,true)
  }else{
   const hud=g.ui?.hudEl
   for(const node of hud?.querySelectorAll('#obj,#tf,#colony,#region,#clock,.compass')||[])avoid(node)
   for(const node of hud?.querySelectorAll('.shortcuts,.vitals,#hotbar')||[])avoid(node,true)
  }
  // Even in a short landscape viewport leave the fold button reachable.
  const minimum=folded?44:116
  top=Math.min(top,Math.max(0,innerHeight-minimum-8))
  bottom=Math.min(bottom,Math.max(0,innerHeight-top-minimum))
  host.style.setProperty('--dock-top',top+'px')
  host.style.setProperty('--dock-bottom',bottom+'px')
 }
 // A bottom drawer consumes no horizontal space. Subtracting its width
 // in portrait would leave too little space to draw even the aim marker.
 const width=host.offsetWidth+18
 const margin=host.hidden||folded||tray||flight&&innerWidth-width<220?0:width
 return left?{left:margin,right:0}:{left:0,right:margin}
}
function resultLines(results){
 const rows=[]
 for(const side of ['A','B']){
  const run=results[side]
  if(!run)continue
  const {flight:f}=run
  rows.push(`${side}　${run.seconds.toFixed(1)}초　이동 ${run.meters.toFixed(1)} m　최고 ${run.peak.toFixed(1)} m/s`)
  if(f){
   const details=f.mission==='survey'?'신호 '+f.signals+'개':'요격 '+f.intercepts+'회'
   const end={clear:'탈출',wreck:'파손',impact:'피격'}[f.outcome]
   rows.push(`　 항로 ${Math.round(f.distance)} m · ${details} · 선체 손상 ${Math.round(f.damage.hull*100)}%${end?' · '+end:''}`)
  }
 }
 const {A,B}=results
 if(A&&B&&A.seconds===B.seconds){
  const signed=n=>(n>0?'+':'')+n.toFixed(1)
  rows.push(`B − A　이동 ${signed(B.meters-A.meters)} m　최고 ${signed(B.peak-A.peak)} m/s`)
 }
 return rows.join('\n')
}
export function mount(lab){
 const host=document.createElement('div')
 host.id='sf-lab'
 document.body.append(host)
 const root=host.attachShadow({mode:'open'})
 const $=id=>root.getElementById(id)
 const tabNames=Object.keys(groups)
 const rec=lab.record
 const flying=['training','journey','breakout','trial',...surveyStarts,...Object.keys(bands)]
 let tab=flying.includes(lab.stage)?'비행':'지상',lastNote=0
 root.innerHTML='<style>'+css+'</style>'+ `
 <aside id="dock" aria-label="플레이 실험실">
  <header><div><span class="mark">///</span> PLAY LAB</div>
    <span id="profile"></span>
    <button id="side" title="패널을 반대쪽으로 이동">⇄</button>
    <button id="fold" aria-controls="body" aria-label="시연 패널 접기" aria-expanded="true" title="조작 중 F2로 마우스 해제">F2　−</button></header>
  <div id="body">
   <div class="row stats"><strong id="phase">준비 중</strong><span id="speed">0 m/s</span><span id="clock">0.0 s</span></div>
   <div class="row scenes">${button('prev','‹ 이전','Page Up')}${button('retry','↻ 다시','이 장면 처음부터')}${button('next','다음 장면 ›','Page Down 또는 ]로 즉시 이동')}</div>
   <div class="row time">${button('pause','Ⅱ 정지','F4')}${button('step','한 프레임','F6')}
    <select id="rate" aria-label="시간 배속">${[.1,.25,.5,1,1.5,2].map(v=>'<option value="'+v+'">'+v+'× 속도</option>').join('')}</select></div>
   <nav class="row tabs views">${[['scene','장면'],['gear','장비·주민'],['tune','조절'],['replay','재생']].map(([k,label])=>'<button data-view="'+k+'">'+label+'</button>').join('')}</nav>
   <div id="scene" data-view-body>
    <div class="row hull"><strong id="hull">${ships[0][0]} ${ships[0][1]}</strong><small>실험실 전용 · 저장 안 됨</small></div>
    <div class="paths">${Object.entries(lanes).map(([label,ids])=>'<div class="lane"><b>'+label+'</b>'+ids.map(id=>'<button data-jump="'+id+'">'+stages[id]+'</button>').join('')+'</div>').join('')}</div>
    <div class="row flags">${button('manual','직접 조종')}${button('boostLimit','부스트 제한')}${button('survival','산소 · 부활')}${button('weapons','무기 확장')}</div>
    <div id="help"></div>
    <div class="row quick">${button('god','무적','지상 피해 차단 및 산소 회복')}${button('fly','자유 이동','WASD 이동 · Space 상승 · Z 하강 · Shift 가속')}${button('supply','자원 무제한','테스트 단계에서 재료 소모 없음')}</div>
    <details><summary>위치 · 부활 <span id="coords"></span></summary>
     <div class="row warp"><label>X <input type="number" id="x" step="1"></label><label>Z <input type="number" id="z" step="1"></label>
      ${button('warp','이동')}${button('home','기체로')}</div>
     <div class="row"><small>자유 이동은 Space 상승, Z 하강</small>${button('revive','부활 시험')}</div>
    </details>
   </div>
   <div id="gear" data-view-body hidden>
    <div class="row crew-toggle">${button('crew','주민 행동')}${button('meet','주민 만나기')}</div>
    <p id="crewline"></p>
    <div class="rack">
     ${[['레일건','90 m · 일렬 관통'],['펄스 소총','60 m · 연속 발사'],['산탄총','36 m · 부채꼴 5발'],['충격포','24 m · 반경 4 m']].map(([gun,spec],i)=>'<button id="gun'+i+'"><b>'+gun+'</b><small>'+spec+'</small></button>').join('')}
    </div>
    <div class="row">${button('holster','장비로 복귀')}<button data-jump="upgrade">기체 개조 기지</button></div>
    <p>지상에서 <span id="gunKey"></span>로 무기를 바꾸고 좌클릭으로 발사하세요. 숫자키나 휠로 원래 장비를 듭니다.</p>
    <p>탈출 비행은 왼쪽 드래그로 조향, W 가속, S 제동이에요. 우클릭이나 J로 연사하세요. 1 펄스 · 2 산탄 · 3 레이저 · R 순환</p>
    <p>K로 장착한 무기를 발사하세요. 정비창에서 발사기를 강화하면 탄약이 늘어납니다.</p>
   </div>
   <div id="tune" data-view-body hidden>
    <div class="row tabs">${tabNames.map(n=>'<button data-tab="'+n+'">'+n+'</button>').join('')}</div>
    <div class="row compact">${button('firstPerson','1인칭 시작')}${button('effects','엔진음 · 분사')}</div>
    <div class="row compact">${button('instruments','비행 계기')}${button('hazards','운석 충돌')}${button('reentry','추락 연출')}</div>
    <div id="sliders"></div><div id="explain"></div>
    <div class="row">${button('racing','레이싱 설정')}${button('reset','기본값 복원','B 전체 초기화')}${button('copy','B 값 복사')}</div>
    <textarea id="copyField" aria-label="직접 복사할 B 조절값" rows="3" readonly hidden spellcheck="false"></textarea>
   </div>
   <div id="replay" data-view-body hidden>
    <div class="row tape"><b>조작 기록</b><output id="duration"></output>${button('new','새 기록','선택한 입력과 비교 결과 지우기')}</div>
    <div class="row replay">${button('runA','▶ A')}${button('runB','▶ B')}${button('compare','A → B 연속 재생')}${button('stop','중단')}</div>
    <div class="row files">${button('save','입력 저장','F7 · 최근 60초 이내의 게임 조작')}${button('load','입력 불러오기')}<input id="file" type="file" accept=".json" hidden></div>
    <div id="results"></div>
    <p>직접 조종한 뒤 연속 재생을 누르면 같은 시작점과 입력으로 A와 B를 비교합니다. 불러온 입력은 현재 위치에서 시작합니다.</p>
   </div>
   <div class="row sides">${button('a','A　기본 설정')}${button('b','B　실험 설정')}</div>
   <footer id="status" role="status"></footer>
   <small class="hint">F2 마우스·패널　F3 A/B　F4 정지　PgUp·Dn 장면</small>
  </div>
 </aside>`
 const sequence=Object.values(lanes).flat()
 const move=id=>{
  if(!id)return
  lab.notice(stages[id]+' 시작 중…')
  lab.jump(id,lab.ship,!!window.G?.unlimitedResources)
 }
 const goto=offset=>{
  if(offset===1&&['title','training','journey'].includes(lab.stage))return move('pilot')
  return move(sequence[sequence.indexOf(lab.stage)+offset])
 }
 let view='scene'
 function choose(key){
  view=key
  for(const pane of root.querySelectorAll('[data-view-body]'))pane.hidden=pane.id!==key
  for(const b of root.querySelectorAll('[data-view]'))pressed(b,key===b.dataset.view)
  $('body').scrollTop=0
 }
 lab.syncStage=()=>{
  for(const btn of root.querySelectorAll('[data-jump]'))btn.setAttribute('aria-current',String(lab.stage===btn.dataset.jump))
  $('prev').disabled=sequence.indexOf(lab.stage)<=0
  $('next').disabled=lab.stage===sequence.at(-1)
  $('x').value=$('z').value=''
 }
 lab.syncStage()
 $('rate').value='1'
 const pressed=(btn,on)=>btn.setAttribute('aria-pressed',String(!!on))
 function sliders(){
  $('sliders').innerHTML=groups[tab].map(([key])=>{
   const c=byKey.get(key)
   const dims=' min="'+c.min+'" max="'+c.max+'" step="'+c.step+'"'
   return '<div class="tune"><label for="s-'+key+'">'+c.name+'</label><input type="range" id="s-'+key+'" data-key="'+key+'"'+dims+'><input aria-label="'+c.name+' 값" type="number" id="n-'+key+'" data-key="'+key+'"'+dims+'><small>'+c.unit+'</small></div>'
  }).join('')
  $('explain').textContent=notes[tab]
  for(const btn of root.querySelectorAll('[data-tab]'))pressed(btn,tab===btn.dataset.tab)
 }
 function stats(){
  const g=window.G,orbit=g?.mode==='orbit',o=orbit?g.orbit?.game:g?.player
  const pos=o?.p
  host.hidden=!!g?.filmMode
  lab.safeArea=positionDock(host,g,$('body').hidden)
  $('phase').textContent=(!g||g.mode==='loading')?'불러오는 중':stages[lab.stage]||'진행 중'
  const ground=isGround()
  const mission=orbit&&o?.mission
  $('profile').textContent=lab.side+(lab.paused?' Ⅱ':rec.playing?' ▶':'')
  $('profile').dataset.side=lab.side
  $('weapons').hidden=!ground&&(!orbit||!o?.trial||o?.story||!!mission)
  const gunKey=g?.player?.labWeaponKey?.slice(3)??'Y'
  $('gunKey').textContent=gunKey
  $('help').textContent=ground?
    (lab.v.survival?(g.player.labRecovery>0?'부활 후 채굴 50% · '+g.player.labRecovery.toFixed(1)+'초 남음':g.player.inLS?'산소 공급 중':'산소 −'+(g.player.labO2Rate||0).toFixed(1)+'/초')+'　':'')+(lab.v.weapons?gunKey+' 무기 전환 · 좌클릭 발사':'클릭해서 조종'):
    mission==='escape'?'왼쪽 드래그 조향 · W 가속 · S 제동 · 우클릭/J 연사 · 1~3 선택 · R 순환 · K 장착 무기':
    mission?(!o.surveyStarted?'W 출발':'W 가속')+' · A/D 선회 · S 제동 · '+(mission==='survey'?'U 루미':'K 발사'):
    orbit&&o?(lab.v.manual?'드래그 선회 · W 가속 · S 제동':'비행 보조 사용 중')+(lab.v.weapons&&o.trial&&!o.story?'　K 유도 · L 요격 · I 정밀':''):
    '장면 이름을 누르면 바로 이동합니다.'
  $('manual').hidden=$('boostLimit').hidden=!!ground||!!mission
  $('survival').hidden=!ground
  $('god').parentElement.hidden=!ground
  $('coords').closest('details').hidden=!ground
  if(view==='gear'){
   const nearest=ground&&g.entities?.colonists?.length?nearestCrew(Infinity):null
   $('crewline').textContent=nearest?nearest.name+' · '+(crewState(nearest)?.status||'기지 대기 중'):'주민 만나기를 누르면 기체 개조 기지에서 시작합니다.'
   for(let i=0;i<4;i++){
    const b=$('gun'+i)
    b.disabled=!ground||rec.playing
    pressed(b,ground&&lab.v.weapons&&g.player.labWeaponIndex===i)
   }
   $('holster').disabled=!ground||rec.playing
  }
  $('revive').disabled=!ground||!lab.v.survival||rec.playing
  $('speed').textContent=(o?.v?.length()??0).toFixed(1)+' m/s'
  $('clock').textContent=(orbit?o?.time||0:g?.t||0).toFixed(1)+' s'
  $('coords').textContent=pos?'X '+pos.x.toFixed(1)+'　Z '+pos.z.toFixed(1):''
  if(pos && isGround() && !$('x').value && !$('z').value){
   $('x').value=Math.round(pos.x);$('z').value=Math.round(pos.z)
  }
  const info=rec.info
  $('duration').textContent=rec.playing?(info.index/60).toFixed(1)+' / '+info.clip.toFixed(1)+'초':info.clip?'선택 '+info.clip.toFixed(1)+'초':'최근 '+info.duration.toFixed(1)+' / 60초'
  $('results').textContent=resultLines(info.results)
  $('pause').textContent=lab.paused?'▶ 계속':'Ⅱ 정지'
  pressed($('pause'),lab.paused)
  pressed($('supply'),g?.unlimitedResources)
  $('supply').disabled=!g?.testMode||orbit
  for(const k of ['fly','god'])$(k).disabled=!ground
  $('stop').disabled=!rec.playing
  for(const id of ['runA','runB','compare'])$(id).disabled=rec.playing
  if(Date.now()-lastNote>4200)$('status').textContent=rec.playing?'같은 입력 재생 중':lab.paused?'일시 정지 · F4로 다시 진행':g?.input?.locked?'F2로 마우스를 풀고 조절하세요.':info.problem||'시연 모드 · 본편 진행은 저장되지 않음'
 }
 lab.notice=message=>{lastNote=Date.now();$('status').textContent=message}
 lab.refresh=()=>{
  pressed($('a'),lab.side==='A');pressed($('b'),lab.side==='B')
  for(const [k] of groups[tab]){
   const v=lab.v[k],num=$('n-'+k)
   $('s-'+k).value=v
   if(root.activeElement!==num)num.value=format(v)
   num.classList.toggle('changed',baseline[k]!==v)
  }
  for(const k of ['fly','god','manual','survival','weapons','crew','boostLimit','firstPerson','effects','instruments','hazards','reentry'])pressed($(k),lab.v[k])
  stats()
 }
 function change(el){
  if(el.dataset.key&&Number.isFinite(el.valueAsNumber)&&!rec.playing)lab.set('B',{[el.dataset.key]:el.valueAsNumber})
 }
 root.addEventListener('input',e=>change(e.target))
 root.addEventListener('change',e=>{if(e.target.dataset.key){change(e.target);e.target.value=lab.v[e.target.dataset.key]}})
 $('rate').onchange=()=>{lab.rate=Number($('rate').value);$('rate').blur()}
 const actions={
  fold(){
   const unlock=!rec.playing&&window.G?.input?.locked
   if(unlock){lab.released=true;clearKeys(G);G.input.unlock()}
   $('body').hidden=unlock?false:!$('body').hidden
   $('fold').textContent=$('body').hidden?'F2　＋':'F2　−'
   $('fold').setAttribute('aria-expanded',String(!$('body').hidden))
   $('fold').setAttribute('aria-label',$('body').hidden?'시연 패널 열기':'시연 패널 접기')
  },
  a:()=>lab.set('A'),b:()=>lab.set('B'),reset:()=>lab.set('B',baseline),
  god:()=>lab.set('B',{god:!lab.v.god}),fly:()=>lab.set('B',{fly:!lab.v.fly}),
  supply:()=>document.querySelector('#testBar [data-resources]')?.click(),
  prev:()=>goto(-1),next:()=>goto(1),retry:()=>goto(0),
  side:()=>host.classList.toggle('left'),
  racing:()=>lab.set('B',{...racing,boostLimit:true}),
  firstPerson:()=>lab.set('B',{firstPerson:!lab.v.firstPerson}),
  effects:()=>lab.set('B',{effects:!lab.v.effects}),
  instruments:()=>lab.set('B',{instruments:!lab.v.instruments}),
  hazards:()=>lab.set('B',{hazards:!lab.v.hazards}),
  reentry:()=>lab.set('B',{reentry:!lab.v.reentry}),
  crew:()=>lab.set('B',{crew:!lab.v.crew}),
  boostLimit:()=>lab.set('B',{boostLimit:!lab.v.boostLimit}),
  gun0:()=>equip(0),gun1:()=>equip(1),gun2:()=>equip(2),gun3:()=>equip(3),holster:()=>equip(-1),
  meet(){
   if(!lab.v.crew)lab.set('B',{crew:true})
   if(!isGround()||!G.entities.colonists.length){
    lab.jump('upgrade',lab.ship,true,true)
    return
   }
   if(G.expedition?.riding||G.buildings.ghost)throw Error('로버에서 내리고 건설을 마친 뒤 다시 시도하세요.')
   const c=nearestCrew(Infinity)
   if(!c)throw Error('지금은 대화할 주민이 없습니다.')
   if(!meetResident(G,c))throw Error('주민 주위에 설 자리가 없습니다.')
   rec.clear();clearKeys(G);lab.paused=false
   if(!lab.openCrewDialog(c))throw Error('주민에게 다가가 대화를 시작하세요.')
   lab.notice(c.name+' 곁으로 이동했습니다.')
  },
  manual:()=>lab.set('B',{manual:!lab.v.manual}),
  weapons:()=>lab.set('B',{weapons:!lab.v.weapons}),
  survival:()=>lab.set('B',{survival:!lab.v.survival}),
  revive(){
   if(!lab.respawn?.())throw Error('도보로 이동할 수 있을 때 부활을 시험하세요.')
   rec.clear();clearKeys(G);lab.paused=false
   lab.notice('부활 완료 · 8초 동안 채굴 속도가 절반입니다.')
  },
  pause(){lab.paused=!lab.paused;clearKeys(window.G)},
  step(){lab.paused=lab.once=true},
  new(){rec.clear();lab.paused=false;lab.notice('조작을 시작하면 자동으로 기록합니다.')},
  runA:()=>rec.play('A'),runB:()=>rec.play('B'),compare:()=>rec.compare(),stop:()=>rec.stop(),
  save(){
   const plan=rec.save()
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([JSON.stringify(plan)],{type:'application/json'}))
   a.download='starfall-input.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
   lab.notice('입력 저장 완료 · 같은 세션에서 A/B를 비교하세요.')
  },
  load:()=>$('file').click(),
  copy:async()=>{
   const text=JSON.stringify(lab.b,null,2)
   try{await navigator.clipboard.writeText(text);lab.notice('B 조절값을 복사했습니다.')}
   catch{
    const field=$('copyField')
    field.value=text
    field.hidden=false
    field.focus()
    field.select()
    lab.notice('자동 복사가 차단됐습니다. 선택된 B 조절값을 직접 복사하세요.')
   }
  },
  home:()=>warp(true),warp:()=>warp(false)
 }
 function equip(index){
  if(!isGround())throw Error('지상에서 장착할 수 있습니다.')
  if(!lab.v.weapons&&index!==-1)lab.set('B',{weapons:true})
  if(!G.player.labEquip(index))throw Error('도보로 이동할 때 무기를 바꿀 수 있습니다.')
  rec.clear();clearKeys(G)
  lab.notice(index<0?'원래 장비로 돌아왔습니다.':G.player.labWeapon.name+' 장착 · 좌클릭으로 발사')
 }
 function warp(home){
  if(!isGround()||G.expedition?.riding)throw Error('지상에서 메뉴를 닫고 로버에서 내리세요.')
  const p=G.player,base=G.buildings.get('wreck')
  if(home&&!base)throw Error('기체 위치를 찾을 수 없습니다.')
  let x=home?base.cx+2:$('x').valueAsNumber,z=home?base.cz+8:$('z').valueAsNumber
  if(![x,z].every(n=>Number.isFinite(n)&&Math.abs(n)<1e6))throw Error('X, Z 좌표를 확인하세요.')
  x=near(x,p.p.x);z=near(z,p.p.z)
  const y=G.world.groundY(x,z)+1.1
  p.spawnAt(x,y,z);p.iframes=2
  rec.clear();clearKeys(G);lab.paused=false
  lab.notice('지표면으로 이동 · 행성 폭 '+W+' m')
 }
 async function run(id){
  try{
   if(rec.playing&&!['stop','pause','step','fold','new','side','prev','next','retry'].includes(id))throw Error('먼저 재생을 중단하세요.')
   await actions[id]?.()
  }catch(err){lab.notice(err.message)}
  lab.refresh()
 }
 $('copyField').onblur=event=>{
  event.target.hidden=true
  event.target.value=''
 }
 $('file').onchange=async()=>{
  try{
   const f=$('file').files[0];if(!f)return
   if(f.size>2_000_000)throw Error('입력 파일이 너무 큽니다.')
   rec.load(JSON.parse(await f.text()))
   lab.notice('입력만 불러왔습니다. 지금 위치에서 재생합니다.')
  }catch(err){lab.notice(err.message)}finally{$('file').value=''}
 }
 root.addEventListener('click',event=>{
  const btn=event.target.closest('button')
  if(!btn)return
  btn.blur()
  if(btn.dataset.view){choose(btn.dataset.view);lab.refresh()}
  else if(btn.dataset.jump)move(btn.dataset.jump)
  else if(btn.dataset.tab){tab=btn.dataset.tab;sliders();lab.refresh()}
  else run(btn.id)
 })
 root.addEventListener('pointerdown',()=>{if(!rec.playing)clearKeys(window.G)})
 for(const name of ['wheel','mousedown','pointerdown','pointermove','mousemove','contextmenu'])root.addEventListener(name,e=>e.stopPropagation())
 document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement)lab.released=false})
 const key=e=>{
  const field=e.composedPath().includes(host)&&root.activeElement?.matches('input,select,textarea')
  if(lab.crewDialogOpen||window.G?.testDeck?.paused&&e.code!=='F2')return
  const id={BracketRight:field?null:'next',BracketLeft:field?null:'prev',PageDown:field?null:'next',PageUp:field?null:'prev',F2:'fold',F3:lab.side==='A'?'b':'a',F4:'pause',F6:'step',F7:'save'}[e.code]
  if(id&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   e.preventDefault();e.stopImmediatePropagation()
   if(!e.repeat&&e.type==='keydown'){
    if(field)root.activeElement?.blur()
    run(id)
   }
  }else if(field||rec.playing){
   if(!field&&e.code==='Escape')rec.stop()
   e.stopImmediatePropagation()
   if(field&&['Escape','Enter'].includes(e.code))root.activeElement?.blur()
  }
 }
 for(const name of ['keydown','keyup'])window.addEventListener(name,key,true)
 lab.read=()=>({mode:window.G?.mode,stage:lab.stage,side:lab.side,values:{...lab.v},paused:lab.paused,playing:rec.playing,
  flight:window.G?.mode==='orbit'?flightMetrics(G.orbit?.game):null,...rec.info})
 sliders();choose('scene');lab.refresh();setInterval(stats,180)
 if(lab.offline&&!globalThis.shapeEdition?.lab)actions.fold()
 if(globalThis.shapeEdition?.lab){
  const back=document.createElement('button')
  back.type='button'
  back.textContent='본편으로 돌아가기　⇧ F2'
  back.style.cssText='width:100%;margin-top:5px;color:#a8e9ff'
  back.onclick=e=>{e.stopPropagation();globalThis.shapeEdition.switchMode()}
  $('status').before(back)
 }
 if(new URLSearchParams(location.search).get('meet')==='1'&&lab.stage==='upgrade'){
  const timer=setInterval(()=>{
   if(!isGround()||G.testDeck?.paused||!G.testSettlement)return
   clearInterval(timer)
   choose('gear')
   run('meet')
  },200)
  setTimeout(()=>clearInterval(timer),90000)
 }
}
