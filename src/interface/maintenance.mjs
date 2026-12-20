import {button,dialog} from './ui.mjs'
import './maintenance.css'
import {labels,modules,installations,drillReady} from '../surface/economy.mjs'
import {bill,affordable} from '../surface/work.mjs'

const shortNames={titanium:'티타늄',iron:'철',quartz:'규사'}
const effects={
  engine:n=>'속도 +'+18*n+'% · 가속 +'+30*n+'%',
  gyro:n=>'선회 +'+24*n+'% · 측면 제어 +'+45*n+'%',
  shield:n=>'충돌 '+2*n+'회 흡수',
  missile:n=>'유도탄 '+4*n+'발 · K 발사'
}

export function maintenance(work,near){
  const e=work.economy
  if(!e.repaired){
    dialog('KITE 01   /   SERVICE','응급 수리', '<p>'+bill('repair',e)+'<br>Q로 수리 재료를 찾고 기체 발판에서 E로 수리하세요.</p>',button('close','돌아가기','Esc'))
    return
  }
  const drill=drillReady(e)
  const action=id=>{
    const current=e.upgrades[id]??0
    const full=current===2,locked=current===1&&!drill
    const next=Math.min(current+1,2)
    const part=labels[id]+' <em>'+next+'단계</em>'
    const stat=effects[id](next)
    const price=bill(id,e,shortNames)
    const name='<span>'+part+'<br><small>'+stat+'</small></span>'
    if(full||locked){
      const reason=full?'최대 강화 완료':'다른 부품 먼저 장착'
      return '<button disabled>'+name+'<small>'+reason+'</small></button>'
    }
    const ready=affordable(e,id)
    const hint=ready?(near?'장착':'기체 위치 추적'):work.tracking===id?'추적 중':'재료 추적'
    return button((ready&&near?'install-':'find-')+id,name,price+'<br><b>'+hint+'</b>')
  }
  const tip=drill?'드릴 Mk.III · '+(work.wide?'심층 3×3':'심층 한 칸')+' · C 범위 전환':'드릴 Mk.III · 부품 장착 '+installations(e)+'/2회 후 심층 채굴이 열립니다.'
  dialog('KITE 01   /   SERVICE','기체 정비','<p class="service">'+tip+'</p>',
    (near?button('hangar','지구 귀환 준비','출격','primary'):'')+
    '<div class="service-parts">'+modules.map(action).join('')+'</div>'+button('close','돌아가기','Esc'),true)
}
