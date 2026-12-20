import {button,dialog,el} from './ui.mjs'
import {ships} from '../pilot/flight.mjs'
import {tracks} from '../race/tracks.mjs'
import './debrief.css'

const number=n=>n.toLocaleString('ko-KR')
const duration=r=>(r.elapsed+r.penalty).toFixed(2)+'초'
const two=n=>String(n).padStart(2,'0')

function homecoming(ground){
  const e=ground?.economy
  const buildings=e?.buildings?.length??0
  const samples=ground?.expedition?.returned?.length??0
  const observed=Number(!!ground?.nature?.observed)+(ground?.nature?.records?.filter(r=>r.observed).length??0)
  const green=Math.round((e?.green??0)*100)
  const message=[
    '기체를 고친 그날의 발자국이 아직 보일까요?',
    '해가 뜨면 우리가 세운 태양광 발전기가 다시 깨어날 거예요.',
    '화성 거주동에서 두 사람이 손을 흔들고 있어요.',
    green?'화성에 남겨 둔 온실이 초록빛으로 물들고 있어요.':'곧 화성 온실에서 첫 싹이 돋을 거예요.'
  ][buildings]
  const cargo=observed?'화성 생물 '+observed+'종의 관찰 일지를 지구로 전송했다.':
    samples?'화성에서 모은 시료의 분석 기록을 지구로 전송했다.':'루미가 창 너머 푸른 바다를 처음으로 촬영했다.'
  return `<div class="db-story"><b>루미</b> “${message}” <span>${cargo}</span></div>
    <div class="db-log"><b>화성 원정 기록</b><span>시설 ${buildings}곳</span><span>녹화 ${green}%</span>
    <span>시료 반납 ${samples}개</span><span>생물 ${observed}/7</span><span>궤도 신호 ${ground?.signals??0}/3</span></div>`
}

function briefing(r,rehearsing){
  if(r.outcome==='success')return '<div class="db-story">이 구간을 완주했습니다. 연습 결과는 화성 탐사 기록에 반영되지 않습니다.</div>'
  const interrupted=r.outcome==='abort'
  const reason=interrupted?'비행을 중단했습니다.':r.reason==='missed'?
    (r.passed+1)+'번 게이트를 벗어났습니다.':'제한 시간 36초를 넘겼습니다.'
  const hint=rehearsing?'선택 구간 재시작은 처음 선택한 게이트에서 출발합니다.':
    interrupted?(r.practice?'같은 구간부터 다시 출발할 수 있습니다.':'기체와 장착한 부품은 그대로입니다. 재료 없이 다시 출격할 수 있습니다.'):
    document.body.classList.contains('touch')?'가속 + 정렬을 길게 눌러 게이트 중심으로 향하세요.':'W와 G를 함께 누른 채로 게이트 중심을 따라가세요.'
  const replay=r.practice&&r.outcome==='failure'&&r.passed<20?
    ' '+(r.passed+1)+'번부터 연습하면 이번 세션 기록에서 제외됩니다.':''
  return `<div class="db-story"><b>${reason}</b> ${hint}${replay}</div>`
}

export function debrief(receipt,summary,ground,warning=''){
  const r=receipt,practice=r.practice,success=r.outcome==='success'
  const landed=success&&!practice
  const start=r.startGate??0,passed=r.passed-start
  const rehearsing=practice&&summary?.rehearsing
  const course=practice?tracks.find(t=>t.id===r.track)?.name:''
  const distance=number(r.distance??5160)+' m'
  const best=practice?summary?.practiceBest?.[start]:summary?.best
  const title=landed?'지구 귀환 성공':success?'구간 연습 완료':r.outcome==='abort'?'비행 중단':practice?'구간 연습 실패':'재도전 준비'
  const label=practice?'SIMULATOR　 /　 '+two(start+1)+(start<19?' – 20':''):landed?'EARTH　 /　 SPLASHDOWN':'MARS　 /　 FLIGHT LOG'
  const metrics=[['점수',number(r.score)+' PT'],['기록',duration(r)],
    [r.escape?'표식':'게이트',passed+' / '+(20-start)],
    r.escape?['중심 보너스',(r.centered??0)+' / 20']:['PERFECT',r.perfect??0]]
  const record=rehearsing?'<span>구간 연습 · 이번 기록 제외</span>':best?`<span>${practice?'구간 최고':'최고 기록'}　${number(best.score)} PT · ${duration(best)}</span>`:''
  const body=`<div class="debrief ${success?'db-win':''}" role="region" aria-label="비행 결과 상세" tabindex="0">
    ${warning?'<div class="db-warning" role="alert"></div>':''}
    <div class="db-track"><b>${ships[r.index].name}</b><span>${course?course+' · ':''}${distance}</span>
      ${practice?`<span>${two(start+1)}번 게이트부터 연습</span>`:''}
      <span>충돌 ${r.hits??0}회${r.penalty?'　+'+r.penalty+'초':''}</span><span>격파 ${r.kills??0}개</span>
      ${r.escape?`<span>PERFECT ${r.perfect??0}회</span>`:''}</div>
    <div class="db-rail" aria-hidden="true">${Array.from({length:20},(_,i)=>'<i class="'+(i<start?'skip':i<r.passed?'lit':'')+'"></i>').join('')}</div>
    <div class="db-stats">${metrics.map(([key,value])=>'<span>'+key+'<strong>'+value+'</strong></span>').join('')}</div>
    ${landed?homecoming(ground):briefing(r,rehearsing)}
    <div class="db-best">${!practice?'<span>귀환 '+(summary?.wins??0)+'회</span>':''}${record}</div>
  </div>`
  const surface=button('surface','화성 탐사 계속','',landed?'primary':'')
  const retry=button('retry',rehearsing?'선택 구간 재시작':practice?'구간 다시 연습':'다시 출격','R','primary')
  const actions=(landed?surface:retry)+(success?button('sortie','화성 돌파전'):'')+
    (practice&&r.outcome==='failure'&&r.passed<20?button('practice-replay',(r.passed+1)+'번부터 연습','Backspace'):'')+
    button('reselect',practice?'항로 목록':'기체 다시 선택',practice?'M':'')+
    (!landed&&!practice?surface:'')+button('home','제목 화면')
  dialog(label,title,body,actions,true)
  if(practice){
    const sheet=el('sheet'),stats=summary?.trainingStats
    if(stats?.wins&&!rehearsing){
      const row=document.createElement('span')
      row.textContent='최단 '+stats.fastest.toFixed(3)+'초 · 완주 '+stats.wins+'회'
      sheet.querySelector('.db-best').append(row)
    }
    sheet.querySelector('.dialog').addEventListener('keydown',event=>{
      if(event.ctrlKey||event.altKey||event.metaKey)return
      const action={KeyM:'reselect',Backspace:'practice-replay'}[event.code]
      if(!action)return
      event.preventDefault()
      event.stopPropagation()
      if(!event.repeat)sheet.querySelector('[data-act="'+action+'"]')?.click()
    })
  }
  if(warning)el('sheet').querySelector('.db-warning').textContent=warning
}
