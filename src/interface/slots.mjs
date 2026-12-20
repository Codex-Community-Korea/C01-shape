import {button,dialog} from './ui.mjs'
const modeName={campaign:'새로운 여정',explore:'지상 탐사',settlement:'정착 캠페인'}
const restartMode={new:'campaign',quick:'explore',settle:'settlement'}
export function slots(journey,restart){
  const cancel=button('close','취소',globalThis.document?.body?.classList?.contains('touch')?'':'Esc')
  function resume(id){
    const save=journey[id]
    if(!save)return ''
    const label=restart?'이어서 하기':modeName[id]
    const e=save.economy
    const flight=save.stage==='launch'?'출격 지점':save.stage==='return'?'비행 결과':''
    const facilities='시설 '+e.buildings.length
    if(id==='settlement'){
      const progress=save.colony.complete?'귀환 완료':flight||
        (save.colony.pad?'발사대 준비':save.colony.chapter===5?'발사대 복구':save.colony.chapter===4?'온실 방어':facilities)
      return button('load-settlement',label,save.colony.chapter+'장 · '+progress)
    }
    const status=flight||(e.repaired?'기체 수리 완료':'채취 '+e.depleted.length+'개')
    const signals=Number.isInteger(save.signals)&&save.signals>0?' · 신호 '+save.signals:''
    return button('load-'+id,label,status+' · '+facilities+signals)
  }
  if(restart){
    const id=restartMode[restart]
    const when=id==='explore'?'바로':'첫 저장 때'
    dialog('CHECKPOINT',modeName[id]+' 기록이 있습니다',
      '<p>처음부터 시작하면 '+when+' 이 기록을 덮어씁니다. 다른 모드의 기록은 유지됩니다.</p>',
      resume(id)+button('fresh-'+restart,'처음부터 시작','기록 덮어쓰기')+cancel)
  }else{
    dialog('CHECKPOINT','이어서 하기','<p>이 브라우저에서 이어갈 기록을 선택하세요.</p>',
      resume('campaign')+resume('explore')+resume('settlement')+cancel)
  }
}
