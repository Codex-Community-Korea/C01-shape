import {button,dialog} from './ui.mjs'
export function slots(journey,restart){
  const modeName={campaign:'새로운 여정',explore:'지상 탐사'}
  function resume(id){
    const save=journey[id]
    if(!save)return ''
    const e=save.economy
    const status=save.stage==='launch'?'출격 지점':save.stage==='return'?'비행 결과':e.repaired?'기체 수리 완료':'채취 '+e.depleted.length+'개'
    return button('load-'+id,modeName[id],status+' · 시설 '+e.buildings.length+(save.signals?' · 신호 '+save.signals:''))
  }
  if(restart){
    const id=restart==='new'?'campaign':'explore'
    dialog('CHECKPOINT','진행 기록이 있습니다',
      '<p>처음부터 시작하면 첫 착륙 때 이 모드의 진행 기록이 바뀝니다. 다른 모드의 기록은 유지됩니다.</p>',
      resume(id)+button('fresh-'+restart,modeName[id]+' 처음부터 시작')+button('close','취소','Esc'))
  }else{
    dialog('CHECKPOINT','이어서 하기','<p>이 브라우저에 저장된 기록입니다.</p>',
      resume('campaign')+resume('explore')+button('close','취소','Esc'))
  }
}
