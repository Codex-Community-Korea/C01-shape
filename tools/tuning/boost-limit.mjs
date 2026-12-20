// The lab applies this last, after manual steering and the live thrust sliders.
const enabled='!g.mission && globalThis.__sfLab?.v?.boostLimit===true';
const canRefill=`(!(${enabled}) || (!g.boost && !g.boostLock && !g.boostCooldown))`;

export default function boostLimit(file,code){
  function change(anchor,replacement){
    const pieces=code.split(anchor);
    if(pieces.length!==2)throw Error(`[lab boost-limit] ${file}: expected one "${anchor}", got ${pieces.length-1}`);
    code=pieces.join(replacement);
  }
  if(file==='src/orbit/flight.mjs'){
    change('export function initPilot(g){',`export function initPilot(g){
 if(!g.mission){delete g.boostCooldown;delete g.boostBurn}`);
    const originalLock='if(!boostKey||g.fuel>.24)g.boostLock=false';
    change(originalLock,`const limitedBoost=${enabled}
 if(limitedBoost){
  g.boostCooldown??=0
  g.boostBurn??=0
  if(!boostKey){
   if(g.boostBurn>0)g.boostCooldown=.6
   g.boostBurn=0
   g.boostLock=false
  }else if(g.boostCooldown>0||g.fuel<=.001)g.boostLock=true
 }else{
  if(g.boostBurn!==undefined){
   delete g.boostCooldown;delete g.boostBurn;g.boostLock=false
  }
  ${originalLock}`);
    change('if(g.fuel<=.001)g.boostLock=true','if(g.fuel<=.001)g.boostLock=true\n }');
    const originalFuel='g.fuel=clamp(g.fuel+dt*(g.boost?-.39:.135),0,1)';
    change(originalFuel,`if(!limitedBoost)${originalFuel}
 else if(g.boost){
  g.boostBurn=min(1.8,g.boostBurn+dt)
  g.fuel=max(0,g.fuel-dt/1.8)
  if(g.fuel<1e-9)g.fuel=0
  if(!g.fuel||g.boostBurn>=1.8-1e-9)g.boostLock=true
 }else if(boostKey){
  // A blocked or interrupted burn cannot restart on a held key.
  g.boostLock=true
 }else if(g.boostCooldown>0){
  g.boostCooldown=max(0,g.boostCooldown-dt)
  if(g.boostCooldown<1e-9)g.boostCooldown=0
 }else{
  g.fuel=min(1,g.fuel+dt*.25)
  if(g.fuel>1-1e-9)g.fuel=1
 }`);

    // A gate can still grant a bonus, but cannot refill a running/locked jet.
    change('g.fuel=min(1,g.fuel+.09)',`const refill=${canRefill}
 if(refill)g.fuel=min(1,g.fuel+.09)`);
    change('g.bonus++;g.fuel=1','g.bonus++;if(refill)g.fuel=1');
    change("g.msg='롤 정렬 · 부스트 충전'","g.msg=refill?'롤 정렬 · 부스트 충전':'롤 정렬'");
  }
  if(file==='src/orbit/circuits.mjs'){
    change("g.fast++;g.fuel=min(1,g.fuel+.25);if(g.msg!=='ROLL BOOST')g.msg='ICE RUSH　+25%'",
           `g.fast++;if(${canRefill}){g.fuel=min(1,g.fuel+.25);if(g.msg!=='ROLL BOOST')g.msg='ICE RUSH　+25%'}`);
  }
  if(file==='src/orbit/navigation.js'){
    change('export function drawNav(g,c,cam,w,h,course,text){',`export function labBoostHint(g,touch){
 if(!(${enabled}))return ''
 if(g.boostLock)return touch?'부스트를 놓으세요':'Shift를 놓으세요'
 if(g.boostCooldown>0)return '충전까지 '+(Math.ceil(g.boostCooldown*10)/10).toFixed(1)+'초'
 if(!g.boost&&g.fuel<1)return '충전 중　'+min(99,round(g.fuel*100))+'%'
 return ''
}
export function drawNav(g,c,cam,w,h,course,text){`);
    const meter="label(offline?'BOOST   OFFLINE':'BOOST    '+round(g.fuel*100)+'%',w-edge,bottom-22,offline?orange:aqua,'right')";
    change(meter,`const boostHint=!offline&&labBoostHint(g,touch)
 if(boostHint)ink(boostHint,w-edge,bottom-22,small?12:14,g.boostLock?orange:aqua,'right')
 else ${meter}`);
  }
  if(file==='src/orbit/main.js'){
    change("import {drawNav,drawRoute} from './navigation.js'","import {drawNav,drawRoute,labBoostHint} from './navigation.js'");
    const speed="text(Math.round(g.speed)+' m/s',26,80,34,'white','left','grid')";
    change(speed,`${speed}
   if(${enabled} && (g.boost||g.boostLock||g.fuel<1)){
    const hint=labBoostHint(g,matchMedia('(pointer:coarse)').matches)
    text(hint||'BOOST    '+Math.round(g.fuel*100)+'%',26,105,14,g.boostLock?'#ffb455':'#86eaff','left','sans-serif')
   }`);
  }
  return code;
}
