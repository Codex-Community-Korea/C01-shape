import {el,button,dialog} from './ui.mjs'
import {mapPainter} from '../planet/chart.mjs'
import {sites} from '../surface/expedition.mjs'

export function createChart(ground){
  const paint=mapPainter(ground)
  return function chart(p,trip,nature){
    const {trail,posts,recording}=trip.survey.state
    const route='경로 '+trail.length+'점　 /　보급소 '+posts.length+'개　 /　표본 '+trip.collected+'개'
    const options=button('record',recording?'경로 기록 정지':'경로 기록 시작','Y')+(!trip.riding?button('base','기지 건설','B')+button('maintenance','기체 정비','M'):'')+button('recover','착륙지로 복귀','조종사와 로버')+button('close','돌아가기','Esc')
    dialog('SURVEY   /   288 × 288 M','탐사 지도',
      '<div class="chart-layout"><svg id="chart" viewBox="0 0 288 288" aria-label="화성 지형도"></svg><div><b>현재 위치　'+Math.floor(p.x)+' E / '+Math.floor(p.z)+' S</b>'+
      '<p>흰색 ● 나　 주황 △ 착륙선<br>하늘색 ■ 로버　 민트 + 보급소</p><p>'+route+'</p>'+
      '<p>로버로 파란 원에 접근해 멈춘 뒤 E로 시추하세요. 시료는 착륙지에 반납하면 자원으로 바뀝니다.</p>'+
      (nature?.observed?'<strong>관찰 기록 · 두 겹의 허물</strong>':'')+'</div></div>',options,true)
    const svg=el('chart')
    paint(svg,p,trip.survey.state,nature?.anchor)
    const v=trip.riding?p:trip.park
    svg.insertAdjacentHTML('beforeend','<g fill="none" stroke="#73cfff" stroke-width="1.4">'+sites.map(r=>'<circle cx="'+r.x+'" cy="'+r.z+'" r="6"/>').join('')+'</g>'+
      '<path d="M144 138l5 10h-10z" fill="#ff924a"/><rect x="'+(v.x-3)+'" y="'+(v.z-3)+'" width="6" height="6" fill="#78caff"/>'+
      '<circle cx="'+p.x+'" cy="'+p.z+'" r="3" fill="white" stroke="#0b1a2c"/>')
  }
}
