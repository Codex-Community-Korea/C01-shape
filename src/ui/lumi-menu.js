// Same ceramic shell, two thrusters and face as the in-game survey drone.
export const portrait=`<svg class="lumiFace" viewBox="0 0 96 96" aria-hidden="true">
  <path d="M39 32 34 15l6-6" stroke="#182332" stroke-width="7" stroke-linejoin="round" fill="none"/>
  <path d="M36 19 34 15l6-6" stroke="#f5f5eb" stroke-width="5" fill="none"/>
  <path d="M36 13l5-5" stroke="#ff7626" stroke-width="7" stroke-linecap="round"/>
  <g fill="#9affef"><path d="M9 73q6 18 12 0m54 0q6 18 12 0"/></g>
  <path d="M6 62h17v11q-9 5-16 0zm67 0h17l-1 11q-8 5-16 0z" fill="#162331"/>
  <path d="M3 51q0-13 11-13t11 12l-2 17H6zM71 50q0-12 11-12t11 13l-3 16H73z" fill="#ff7420"/>
  <path d="M3 47h22l-1 16H5zM71 47h22l-2 16H72z" fill="#e3e4df"/>
  <circle cx="11" cy="54" r="3" fill="#253444"/><circle cx="85" cy="54" r="3" fill="#253444"/>
  <rect x="16" y="25" width="64" height="52" rx="22" fill="#cdd3d0"/>
  <rect x="16" y="23" width="64" height="50" rx="21" fill="#f5f5eb"/>
  <rect x="20" y="30" width="56" height="40" rx="17" fill="#091625" stroke="#334452" stroke-width="2"/>
  <g class="pupil" fill="#affff2">
    <rect x="34" y="40" width="6" height="14" rx="3"/><rect x="56" y="40" width="6" height="14" rx="3"/>
  </g>
  <path d="M45 59h6" stroke="#affff2" stroke-width="3" stroke-linecap="round"/>
  <path d="M42 74h12" stroke="#ff7420" stroke-width="3"/>
</svg>`;
const paths={
  craft:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10',
  ship:'M9 16l-6 2 2-6 3-2m7 6-2 5 5-2 1-5M7 13Q10 3 21 3q0 10-10 14zM5 17l-3 4m12-11 1-1',
  scan:'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  rover:'M2 17V9h5l2-4h7l2 5 4 1v6h-2m-12 0h6M4 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0m12 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 9h10',
  map:'M2 6l7-4 6 4 7-4v16l-7 4-6-4-7 4zM9 2v16m6-12v16',
  build:'M3 20h18M6 20V8l6-5 6 5v12M3 10l9-8 9 8m-11 9v-6h4v6'
};
const commands=[
  ['craft','제작과 가방','재료 가공과 장비 제작'],
  ['ship','기체 정비','수리 · 강화 · 이륙'],
  ['scan','광물 스캔','주변 14m 탐색'],
  ['rover','로버','경로 · 충전 · 회수'],
  ['map','행성 지도','지역 효과와 길 안내'],
  ['build','건설','시설 선택과 배치']
];
export function commandList({riding=false,rover=true,delay=0,rally=true}={}){
  return commands.map(([id,label,text])=>{
    const onFoot=riding&&!['map','rover'].includes(id);
    const locked=onFoot||(!rover&&id==='rover')||(delay>0&&id==='scan');
    if(id==='ship'&&!rally){label='여정 기록';text='챕터와 진행 상황';}
    if(onFoot)text='하차 후 이용 가능';
    else if(id==='scan'&&delay>0)text='창을 닫고 '+Math.ceil(delay)+'초 후 사용';
    return `<button data-lumi="${id}" ${locked?'disabled':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[id]}"/></svg>
      <span><b>${label}</b><small>${text}</small></span></button>`;
  }).join('');
}
