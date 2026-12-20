import {el,button,dialog} from './ui.mjs'
import {mapPainter} from '../planet/chart.mjs'
import {sites} from '../surface/expedition.mjs'

export function createChart(ground){
  const paint=mapPainter(ground)
  return function chart(p,trip,nature){
    const {trail,posts,recording}=trip.survey.state
    const animals=Array.isArray(nature)?nature:nature?.animals??(nature?.anchor?[nature]:[])
    const observed=animals.filter(a=>a.observed).length
    const record=animals.length>1?'관찰 기록 · '+observed+' / '+animals.length+'종':observed?'관찰 기록 · 두 겹의 허물':''
    const labels=animals.map((a,i)=>'<span style="white-space:nowrap">'+(i+1)+' '+a.name+(a.observed?' ✓':'')+'</span>').join('　')
    const notes=animals.filter(a=>a.observed&&a.detail).map(a=>'<div><strong>'+a.name+(a.clue?' · '+a.clue:'')+'</strong>　'+a.detail+'</div>').join('')
    const route='경로 '+trail.length+'점　 /　보급소 '+posts.length+'개　 /　표본 '+trip.collected+'개'
    const options=button('record',recording?'경로 기록 정지':'경로 기록 시작','Y')+(!trip.riding?button('base','기지 건설','B')+button('maintenance','기체 정비','M'):'')+button('recover','착륙지로 복귀','조종사와 로버')+button('close','돌아가기','Esc')
    dialog('SURVEY   /   288 × 288 M','탐사 지도',
      '<div class="chart-layout"><svg id="chart" viewBox="0 0 288 288" aria-label="화성 지형도"></svg><div><b>현재 위치　'+Math.floor(p.x)+' E / '+Math.floor(p.z)+' S</b>'+
      '<p>흰색 ● 나　 주황 △ 착륙선<br>하늘색 ■ 로버　 민트 + 보급소<br>숫자 · 서식지　 노랑 미관찰 / 민트 관찰</p><p>'+route+'</p>'+
      '<p>로버로 파란 원에 접근해 멈춘 뒤 E로 시추하세요. 시료는 착륙지에 반납하면 자원으로 바뀝니다.</p>'+
      (animals.length>1?'<div style="color:#ffdf94;line-height:1.5">'+labels+'</div>':'')+
      (record?'<strong>'+record+'</strong>':'')+
      (notes?'<div tabindex="0" aria-label="생물별 관찰 단서" style="max-height:4.5em;overflow:auto;line-height:1.5">'+notes+'</div>':'')+'</div></div>',options,true)
    paint(el('chart'),p,trip.survey.state,nature?.anchor,{
      ship:{x:144,z:144},rover:trip.riding?p:trip.park,sites,animals
    })
  }
}
