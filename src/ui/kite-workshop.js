import {normalizeKit} from '../orbit/kite-config.mjs';

const groups={
  frame:[
    ['standard','기본','장착한 부품의 성능을 그대로 사용합니다.','', 'M12 3 20 18 12 14 4 18Z'],
    ['tank','중장갑','방어막 +2회 · 소진 후 피해 −35% · 최고 속도 −12%','방어막 I','M12 2 21 6 19 16 12 22 5 16 3 6Z M7 9h10M8 13h8'],
    ['compact','소형','피격 반경 −20% · 선회 +15%','자이로 I','M2 2 8 8M3 8h5V3M22 2l-6 6h5m-5 0V3M2 22l6-6H3m5 0v5M22 22l-6-6h5m-5 0v5'],
    ['speed','고속','최고 속도 +15% · 가속 +12%','엔진 I','M3 5l7 7-7 7M12 5l7 7-7 7'],
    ['assault','화력','K 보조 무장 탄약 +4발','무기 I','M3 12h6m6 0h6M12 3v6m0 6v6M5 12a7 7 0 1 1 14 0 7 7 0 1 1-14 0']
  ],
  weapon:[
    ['missile','유도탄','표적 추적','무기 I','M3 21l4-4m1-4 6-7 7-3-3 7-7 6zM9 12l-4 1-2 3m9-1-1 4-3 2'],
    ['laser','레이저','720 m 관통','무기 II','M4 17 17 4l3 3L7 20zM3 11l3 1M12 18l1 3M13 4l-2-2M20 11l2 2'],
    ['scatter','산탄포','최대 3개 · 1~2발','무기 II','M12 21V4M8 19 3 8m13 11 5-11M10 6l2-3 2 3M2 10l1-3 3 1m12 0 3-1 1 3']
  ],
  barrier:[
    ['ice','빙결막','1.05초 보호','방어막 I','M12 2 21 6 19 16 12 22 5 16 3 6ZM8 10l8 4m0-4-8 4m4-7v10'],
    ['reflect','반사장','이동 운석 파괴','방어막 II','M3 6h10a6 6 0 0 1 0 12H6m4-4-4 4 4 4M3 3v6'],
    ['pulse','펄스장','2초 보호','방어막 I + 자이로 I','M3 12h4l3-8 4 16 3-8h4M6 4a10 10 0 0 0 0 16M18 4a10 10 0 0 1 0 16']
  ]
};
const slotNames={frame:'기체 특성',weapon:'K 보조 무장',barrier:'방어막'};
const labelFor=(slot,id)=>groups[slot].find(row=>row[0]===id);
// A frame specializes a branch already installed. A second tier, a weapon
// selection or a barrier mode never adds another branch on its own.
const branches={trim:'기동',drive:'고속',guard:'방어',salvo:'공격'};
export function mixedLabel(levels){
  const active=Object.keys(branches).filter(id=>levels[id]>0);
  return active.length>1?'혼합 · '+active.map(id=>branches[id]).join('+'):'';
}

export function equipped(r){
  const kit=normalizeKit(r.kit,r.levels);
  const frame=labelFor('frame',kit.frame)[1];
  return [frame.endsWith('형')?frame:frame+'형',r.levels.salvo?'K '+labelFor('weapon',kit.weapon)[1]:'K 보조 무장 없음',
    r.levels.guard?labelFor('barrier',kit.barrier)[1]:'방어막 없음'].join(' · ');
}

export function equipment(r,slot){
  const kit=normalizeKit(r.kit,r.levels);
  const buttons=groups[slot].map(([id,label,detail,need,icon])=>{
    const available=normalizeKit({[slot]:id},r.levels)[slot]===id &&
      (slot!=='weapon'||r.levels.salvo>0) && (slot!=='barrier'||r.levels.guard>0);
    const selected=available&&kit[slot]===id;
    const note=available?detail:need+' 필요';
    return `<button type="button" data-${slot}="${id}" aria-pressed="${selected}"
      title="${label} · ${available?detail:detail+' · '+note}" ${available&&r.near?'':'disabled'}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg>
      <span>${label}</span>${slot==='frame'&&available?'':'<small>'+note+'</small>'}</button>`;
  }).join('');
  return `<div class="kitePick ${slot}" role="group" aria-label="${slotNames[slot]}">${buttons}</div>`+
    (slot==='frame'?'<div class="kiteTip" data-frame-tip>'+labelFor('frame',kit.frame)[2]+'</div>':'');
}

export function connectKit(body,r,refresh){
  for(const slot of Object.keys(groups)){
    for(const button of body.querySelectorAll('[data-'+slot+']')){
      const value=button.dataset[slot];
      if(slot==='frame'&&!button.disabled){
        const tip=body.querySelector('[data-frame-tip]');
        const show=id=>{tip.textContent=labelFor(slot,id)[2];};
        button.onmouseenter=button.onfocus=()=>show(value);
        button.onmouseleave=button.onblur=()=>show(r.kit.frame);
      }
      button.onclick=()=>{
        if(!r.setKit({[slot]:value}))return;
        const part={weapon:'salvo',barrier:'guard'}[slot];
        const mount={weapon:'날개 아래',barrier:'날개 위'}[slot];
        const note=mount?mount+' · '+labelFor(slot,value)[1]:'기체 특성 변경';
        refresh(part,'[data-'+slot+'="'+value+'"]',note);
      };
    }
  }
}
