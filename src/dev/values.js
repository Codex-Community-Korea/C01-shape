export const groups={
 '비행':[
  ['pointer','마우스 감도',.2,1.5],['accel','가속력'],['turn','선회 반응'],['inertia','관성'],['boost','부스트'],['brake','제동력']
 ],
 '카메라':[
  ['distance','카메라 거리',.5,2],['fov','시야각 보정',-20,25,1,0,'°'],['shake','화면 흔들림',0,2],['follow','추적 반응']
 ],
 '지상':[
  ['move','이동 속도'],['jump','도약 속도'],['mine','채굴 속도'],['drill','드릴 들기',6,28,1,17,'']
 ],
 '환경':[
  ['exposure','노출'],['fog','안개 농도',0,2],['saturation','채도',0,2],['oxygen','산소막 밝기',0,2]
 ],
 '진행':[
  ['yieldRate','채굴 산출량',.5,4],['difficulty','피해 · 산소 소모'],['spawn','야간 적 · 증원',0,3]
 ]
}
export const controls=Object.values(groups).flat().map(([key,name,min=.4,max=2,step=.05,start=1,unit='×'])=>({key,name,min,max,step,start,unit}))
export const baseline=Object.freeze({...Object.fromEntries(controls.map(c=>[c.key,c.start])),god:false,fly:false,manual:false,survival:false,weapons:false,crew:false,boostLimit:false,firstPerson:false,effects:false,instruments:false,hazards:false,reentry:false})
export function clean(input){
 const out={...baseline}
 for(const {key,min,max,step} of controls){
  const v=input?.[key]
  if(Number.isFinite(v))out[key]=Number(Math.min(max,Math.max(min,Math.round(v/step)*step)).toFixed(3))
 }
 for(const k of ['god','fly','manual','survival','weapons','crew','boostLimit','firstPerson','effects','instruments','hazards','reentry'])out[k]=input?.[k]===true
 return out
}
export const racing=Object.freeze({manual:true,pointer:.45,turn:1.45,inertia:.85,accel:1.15})
export const defaults={...baseline,...racing,survival:true,weapons:true,crew:true,boostLimit:true,firstPerson:true,effects:true,instruments:true,hazards:true,reentry:true}
export const surveyStarts=['briefing','pilot','preimpact']
export const bands=Object.freeze({low:0,ice:1620,high:3320,final:4660})
export const stages={
 title:'첫 화면',training:'훈련',journey:'격납고',briefing:'임무 수락',pilot:'첫 조종',preimpact:'피격 3초 전',
 descent:'대기 진입',impact:'추락',contact:'접지 직전',egress:'하선',ground:'첫 채굴',repair:'기체 수리',
 reflight:'수리 완료',trial:'첫 이륙',upgrade:'기체 개조',escape:'발사 준비',breakout:'강화 출격',
 low:'저공 협곡',ice:'빙하 지대',high:'폐위성',final:'마지막 잔해'
}
export const lanes={
 출발:['title','training','journey'],조사:surveyStarts,추락:['descent','impact','contact'],
 지상:['egress','ground','repair'],복구:['reflight','trial','upgrade'],
 탈출:['low','ice','high'],귀환:['final','escape','breakout']
}
