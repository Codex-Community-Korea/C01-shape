import {chapters} from '../campaign/colony.mjs'
import {button,dialog,el} from './ui.mjs'
import './colony.css'

const number=n=>String(n).padStart(2,'0')
const names=['수리','정착','녹화','방어','귀환']
const symbols=[
  'M14 3a6 6 0 0 0-7 8L2 16l6 6 5-6a6 6 0 0 0 8-7l-4 4-5-5z',
  'M3 20V10l9-7 9 7v10H3Zm6 0v-7h6v7',
  'M3 21 16 8m-9 9C2 5 14 6 21 3c0 11-3 18-14 14Z',
  'M12 2 3 6v5q1 7 9 11 8-4 9-11V6ZM8 12l3 3 5-6',
  'M9 16C8 9 14 4 21 3c-1 8-6 13-12 13Zm0-5-6 3 6 2 2 6 3-7M3 21l3-3'
]
const glyph=i=>'<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true"><path d="'+symbols[i]+'"/></svg>'

export function chapterMenu(rehearsing=false){
  let actions=rehearsing?'':button('settlement','정착 캠페인','전편 플레이','primary')
  chapters.forEach(({title,task},i)=>{
    actions+=button('demo-'+(i+1),'<span>'+glyph(i)+number(i+1)+'　'+title+'</span>',task,'colony-demo')
  })
  dialog('MARS   /   SETTLEMENT','화성 정착 작전',
    '<p class="colony-select">'+(rehearsing?'새 장을 선택하면 현재 연습을 끝냅니다.':'첫 착륙부터 귀환까지 도전하세요.')+' 장별 연습은 저장 기록에 영향을 주지 않습니다.</p>',
    actions+button('close','돌아가기',document.body.classList.contains('touch')?'':'Esc'),true)
}

function milestones(chapter,complete){
  return '<ol class="colony-steps">'+names.map((name,i)=>{
    const status=complete||i+1<chapter?'class="done"':i+1===chapter?'aria-current="step"':''
    return '<li '+status+'>'+glyph(i)+name+'</li>'
  }).join('')+'</ol>'
}

const relays=['전력','관제','점화']
function launchPanel(){
  const buttons=[1,2,0].map(i=>'<button type="button" data-relay="'+i+'">'+relays[i]+'</button>')
  return '<div class="colony-relays" role="group" aria-label="발사대 회로"><output aria-live="polite">'+relays.join(' → ')+'</output>'+buttons.join('')+'</div>'
}

function connect(){
  const panel=el('sheet').querySelector('.colony-relays')
  const send=el('sheet').querySelector('[data-act="colony-align"]')
  const progress=el('sheet').querySelector('.colony-log progress')
  const switches=Array.from(panel.querySelectorAll('button'))
  const signal=panel.querySelector('output')
  send.disabled=true
  let next=0
  for(const control of switches)control.addEventListener('click',()=>{
    const correct=Number(control.dataset.relay)===next
    next=correct?next+1:0
    progress.value=next/(2*(relays.length+1))
    for(const item of switches)item.disabled=Number(item.dataset.relay)<next
    send.disabled=next!==relays.length
    signal.textContent=send.disabled?(correct?'다음　':'다시　')+relays.slice(next).join(' → '):'회로 3개 연결 완료'
    const focus=send.disabled?switches.find(item=>!item.disabled):send
    focus.focus()
  })
}

export function colonyMenu(colony,status){
  const touch=document.body.classList.contains('touch')
  const {chapter,title,label,hint,progress,bill,action}=colony.objective({...status,touch})
  const {demo,complete}=colony.state
  const aligning=action==='colony-align'
  let signal=chapters[chapter-1].signal
  if(chapter===2&&status?.buildings===1)signal='발전기가 돌아가요. 이제 저 전선을 거주동까지 이어 봐요.'
  if(chapter===3&&status?.buildings>=3)signal='온실 유리에 물방울이 맺혀요. 첫 잎이 어디서 날지 궁금해요.'
  if(colony.state.pad)signal='발사대가 응답했어요. 여기 있는 사람들은 제가 돌볼게요.'
  if(complete)signal='지구 관제소에서 수신을 확인했습니다.'
  const body='<section class="colony-log">'+milestones(chapter,complete)
    +'<p><b>루미</b> '+signal+'</p><div class="colony-goal"><strong>'+label+'</strong>'
    +(bill?'<span>'+bill+'</span>':'')+'</div><progress aria-label="현재 장 진행률" max="1" value="'+progress+'"></progress>'
    +'<p>'+hint+'</p>'+(aligning?launchPanel():'')+'</section>'
  const commands={base:'기지 건설','colony-defense':'온실 방어 시작','colony-align':'발사대 복구',hangar:'KITE 01 정비창'}
  const primary=action==='close'?'':button(action,commands[action]??'재료 추적 시작','','primary')
  const back=button('close',primary?'돌아가기':'교신 종료',touch?'':'Esc',primary?'':'primary')
  dialog((demo?'DEMO':'SETTLEMENT')+'   /   '+number(chapter)+' OF 05',title,body,primary+back,true)
  if(aligning)connect()
}


// The world owns the normal mission text. Leave it intact for the rover,
// surveying and the other journeys, then reveal it again on leaving.
export function createColonyHud(){
  const mission=el('mission'),target=document.createElement('button')
  target.id='colonyTarget'
  target.dataset.act='colony'
  target.setAttribute('aria-keyshortcuts','5')
  target.setAttribute('aria-haspopup','dialog')
  target.hidden=true
  target.innerHTML='<small></small><strong></strong><span></span>'
  const [tag,title,detail]=target.children
  mission.append(target)
  let refresh=0
  function hide(){
    if(target.hidden)return
    target.hidden=true
    mission.classList.remove('colony-focus')
    refresh=0
  }
  function update(colony,readStatus,time){
    if(time<refresh)return
    refresh=time+.16
    const status=readStatus()
    const goal=colony.objective(status)
    const touch=document.body.classList.contains('touch')
    const compact=status.riding||!!status.guide||!!status.fieldwork?.near
    const hint=goal.bill??(goal.action==='colony-defense'?'교신을 열어 방어 시작':
      goal.action==='colony-align'?'교신을 열어 회로 연결':
      goal.action==='hangar'?'KITE 01 정비창':
      goal.chapter===5&&!colony.state.complete?goal.hint:goal.title)
    mission.classList.toggle('colony-focus',!compact)
    target.classList.toggle('compact',compact)
    target.hidden=false
    const label=(colony.state.demo?'연습 · ':'')+goal.chapter+'장　'+(touch?'교신 열기':'5 교신')+'　›'
    if(tag.textContent!==label)tag.textContent=label
    if(title.textContent!==goal.label)title.textContent=goal.label
    if(detail.textContent!==hint)detail.textContent=hint
    target.style.setProperty('--colony-progress',Math.round(goal.progress*100)+'%')
  }
  return {hide,update}
}
