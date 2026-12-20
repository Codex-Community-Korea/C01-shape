// The manual course uses the live gate, including missed gates behind the
// pilot. Both the rehearsal and the normal HUD enter through drawRoute().
const manual = 'globalThis.__sfLab?.v?.manual===true';
const target = `
function labTarget(g,c,cam,w,h){
 if(g.result||g.impact||g.wreck||g.contactEvent||(g.story&&!g.lesson&&g.pass>=3))return
 const point=g.gates[g.next]?.position
 if(!point||!Number.isFinite(point.distanceToSquared(g.p)))return
 const eye=point.clone().applyMatrix4(cam.matrixWorldInverse)
 const cx=w*.5,cy=h*.5
 // Project in the full viewport first. Panels change the available HUD area,
 // never the camera, optical axis or position of an on-screen checkpoint.
 const ndc=eye.z<-cam.near?eye.clone().applyMatrix4(cam.projectionMatrix):null
 const px=ndc&&cx*(1+ndc.x),py=ndc&&cy*(1-ndc.y)
 const safe=globalThis.__sfLab?.safeArea,scale=w/(globalThis.innerWidth||w)
 const clamp=(v,lo,hi)=>max(lo,min(hi,v))
 const right=w-12-max(0,safe?.right||0)*scale
 let left=12+max(0,safe?.left||0)*scale
 // Reserve the top instruments and collision alert, the cockpit dashboard,
 // and the race and touch controls along the bottom.
 const touch=globalThis.matchMedia?.('(pointer:coarse)').matches
 let top=min(h*.30,max(w<740?110:144,h*.16+24))
 const bottom=min(g.cockpit?h*.60:h,h-min(h*.30,touch||w<490?136:112))
 const lesson=g.lesson?.panel?.getBoundingClientRect?.()
 if(lesson&&lesson.bottom*scale>top&&lesson.right*scale>left){
  if(right-lesson.right*scale>220)left=lesson.right*scale+10
  else if(bottom-lesson.bottom*scale>80)top=lesson.bottom*scale+8
 }
 const width=right-left,height=bottom-top
 if(width<44||height<44)return
 const small=width<650||h<500,r=small?16:24
 const shown=ndc&&abs(ndc.z)<=1&&px>=left+r+4&&px<=right-r-4&&py>=top+r+4&&py<=bottom-r-4
 const behind=eye.z>1e-6
 const mint='#64ffdc',dark='#031421',tone=behind?'#ffe17b':mint
 let x=px,y=py
 c.save()
 c.shadowBlur=0;c.lineCap='round';c.lineJoin='round'
 if(shown){
  // Open corners keep the flight path visible. The dark stroke survives
  // sunlit terrain while the bright stroke reads against deep space.
  c.beginPath()
  const leg=round(r*.48)
  for(const sx of [-1,1])for(const sy of [-1,1]){
   c.moveTo(x+sx*(r-leg),y+sy*r)
   c.lineTo(x+sx*r,y+sy*r)
   c.lineTo(x+sx*r,y+sy*(r-leg))
  }
  c.strokeStyle=dark;c.lineWidth=8;c.stroke()
  c.strokeStyle=tone;c.lineWidth=3.5;c.stroke()
  c.beginPath();c.moveTo(x,y-6);c.lineTo(x+6,y);c.lineTo(x,y+6);c.lineTo(x-6,y)
  c.closePath();c.strokeStyle=dark;c.lineWidth=4;c.stroke()
  c.fillStyle=white;c.fill()
 }else{
  // A negative clip W would reverse the hint. For an obscured forward
  // target, point from the visible region to its actual projected position.
  const matrix=cam.projectionMatrix.elements
  const inset=r+4
  const x0=clamp(cx,left+inset,right-inset),y0=clamp(cy,top+inset,bottom-inset)
  const dx=ndc?px-x0:eye.x*cx*matrix[0],dy=ndc?py-y0:-eye.y*cy*matrix[5]
  const angle=Math.hypot(dx,dy)<1e-6?PI:atan2(dy,dx)
  const ux=cos(angle),uy=sin(angle)
  const tx=abs(ux)<1e-7?Infinity:((ux>0?right-inset:left+inset)-x0)/ux
  const ty=abs(uy)<1e-7?Infinity:((uy>0?bottom-inset:top+inset)-y0)/uy
  x=x0+min(tx,ty)*ux;y=y0+min(tx,ty)*uy
  c.save();c.translate(x,y);c.rotate(angle)
  const a=small?12:17
  c.beginPath();c.moveTo(a,0);c.lineTo(-a*.72,-a*.73)
  c.lineTo(-a*.4,0);c.lineTo(-a*.72,a*.73);c.closePath()
  c.strokeStyle=dark;c.lineWidth=6;c.stroke();c.fillStyle=tone;c.fill()
  c.restore()
 }
 const number=String(g.next+1).padStart(2,'0')
 const name=(behind?'뒤돌기 · ':'체크포인트 ')+number
 const dist=round(point.distanceTo(g.p))+' m'
 const bw=min(width,small?162:206),bh=small?30:36,gap=r+10
 let bx=clamp(x-bw/2,left,right-bw),by=y-gap-bh
 if(by<top){
  if(y+gap+bh<=bottom)by=y+gap
  else{
   bx=clamp(x>(left+right)/2?x-gap-bw:x+gap,left,right-bw)
   by=clamp(y-bh/2,top,bottom-bh)
  }
 }
 c.beginPath();c.roundRect(bx,by,bw,bh,8)
 c.fillStyle='#031421f2';c.fill()
 c.strokeStyle=tone;c.lineWidth=1.5;c.stroke()
 c.textBaseline='middle';c.font='700 '+(small?14:17)+'px -apple-system, sans-serif'
 c.textAlign='left';c.fillStyle=tone;c.fillText(name,bx+9,by+bh/2,bw*.58-10)
 c.textAlign='right';c.fillStyle=white;c.fillText(dist,bx+bw-9,by+bh/2,bw*.42-10)
 c.restore()
}
`;

export default function targetUI(file, code) {
  function swap(before, after) {
    const parts = code.split(before);
    if (parts.length !== 2) throw Error(`[lab target] ${file}: expected one "${before}", got ${parts.length-1}`);
    code = parts.join(after);
  }
  switch (file) {
    case 'src/orbit/navigation.js':
      swap('export function drawRoute(g,c,cam,w,h){', target + 'export function drawRoute(g,c,cam,w,h){');
      swap('if(usesRibbon(g))return drawRibbon(g,c,cam,w,h)',
        `if(!g.mission&&${manual})return labTarget(g,c,cam,w,h)
 if(usesRibbon(g))return drawRibbon(g,c,cam,w,h)`);
      swap('if(g.shot&&g.minimal)return', `const manual=!g.mission&&${manual}
 if((g.shot&&g.minimal)||(manual&&!g.gates[g.next]))return`);
      // Skip sight, velocity chevrons and path together. The original minimal
      // branch below already calls drawRoute exactly once.
      swap('if(!g.minimal&&!g.shot){', `if(manual&&!g.free&&!g.minimal)drawRoute(g,c,cam,w,h)
 else if(!g.minimal&&!g.shot){`);
      swap("number+'  /  20'", "manual&&g.story?min(3,g.pass)+'  /  3':number+'  /  20'");
      swap('g.trial&&!g.story?max(0,WINDOW-g.time-g.penalty)', '!manual&&g.trial&&!g.story?max(0,WINDOW-g.time-g.penalty)');
      swap('g.trial&&!g.story&&g.time+g.penalty>WINDOW-8', '!manual&&g.trial&&!g.story&&g.time+g.penalty>WINDOW-8');
      swap('if(!g.minimal&&!small)ink((g.precision?', `if(manual&&g.precision&&!g.minimal&&!small)ink('정밀 모드',edge,edge+(g.free?34:71),13)
 if(!manual&&!g.minimal&&!small)ink((g.precision?`);
      swap('if(g.story&&g.protection>0){', `if(manual&&g.story&&g.protection>0){
  ink('진입 방어막　·　응급 키트 '+min(3,g.pass)+' / 3',w-edge,small?94:110,small?12:15,aqua,'right')
 }else if(g.story&&g.protection>0){`);
      swap("g.free&&dock&&!dock.facing&&dist<190?", "!manual&&g.free&&dock&&!dock.facing&&dist<190?");
      swap('if(!msg&&g.story&&!g.minimal', 'if(!manual&&!msg&&g.story&&!g.minimal');
      // A freshly selected manual profile can inherit a short-lived message.
      swap("if(!msg && g.retried)", `if(manual&&msg==='게이트 이탈 · G로 방향 맞추기')msg='게이트 이탈'
 if(manual&&msg==='W 가속 · G 조준 · 12~65 m 유지')msg='W 가속 · 12~65 m 유지'
 if(!msg && g.retried)`);
      swap('if(bank!=null&&(!g.free||dist<185', 'if((!manual||g.free)&&bank!=null&&(!g.free||dist<185');
      break;
    case 'src/orbit/flight.mjs':
      swap("g.msg='게이트 이탈 · G로 방향 맞추기'", `g.msg=${manual}?'게이트 이탈':'게이트 이탈 · G로 방향 맞추기'`);
      break;
    case 'src/orbit/pursuit.js':
      swap("g.msg='W 가속 · G 조준 · 12~65 m 유지'", `g.msg=${manual}?'W 가속 · 12~65 m 유지':'W 가속 · G 조준 · 12~65 m 유지'`);
      break;
    case 'src/orbit/main.js':
      // Refresh a visible briefing on profile switches without replaying
      // status(), which would clear held inputs and alter the flight state.
      swap('if(g.story||g.trial){', `labBrief(p,g,s)
}
function labBrief(p,g,s){
 if(g.story||g.trial){`);
      swap(" 주황색 선과 날개를 맞추면 추가 추진력이 생겨요.'",
        `'+(${manual}?'':' 주황색 선과 날개를 맞추면 추가 추진력이 생겨요.')`);
      swap('　 G 누르기　목표 조준<br>', `'+(${manual}?'':'　 G 누르기　목표 조준')+'<br>`);
      swap('function view(dt,t){', `const labAimButton=$('#touch [data-code="KeyG"]')
function view(dt,t){
 const hideAim=!game.mission&&${manual}
 if(labAimButton.hidden!==hideAim){
  labAimButton.hidden=hideAim
  if(!game.mission&&(game.state==='ready'||game.state==='pause'))labBrief(el('prompt'),game,game.state)
 }`);
      break;
    case 'src/orbit/approach.js':
      swap('export function flightPlan(g,name,trained) {', `export function flightPlan(g,name,trained) {
  const manual=!g.mission&&${manual};`);
      swap('G　항로 정렬', "${manual?'Space / Z　상하 이동':'G　항로 정렬'}");
      swap('방어막이 버티는 ${ENTRY_SECONDS}초 동안 파란 항로를 따라 응급 키트를 확보하세요.',
        "${manual?'표식이 있는 게이트 세 개를 통과해 응급 키트를 확보하세요.':'방어막이 버티는 '+ENTRY_SECONDS+'초 동안 파란 항로를 따라 응급 키트를 확보하세요.'}");
      swap('손을 떼면 기수가 항로 방향으로 돌아옵니다.', "${manual?'Space / Z로 높이를 조절하세요.':'손을 떼면 기수가 항로 방향으로 돌아옵니다.'}");
      break;
    case 'src/orbit/race-view.js':
      swap('const details=stock?', `const manual=!g.mission&&${manual};
  const details=manual?(stock?'게이트 세 개를 통과해 응급 키트를 확보하세요. 세 번째 게이트에서 방어막이 해제됩니다.':
    '게이트 20개를 차례로 통과하세요. 충돌 경고가 뜨면 A나 D로 피하세요.'):stock?`);
      swap("stock?'소행성 폭풍':WINDOW+'초'", "stock?'소행성 폭풍':manual?'게이트 20개':WINDOW+'초'");
      swap('자동 높이 보정　　Shift　부스트　　G　조준 보조', "'+(manual?'Space / Z　상하 이동　　Shift　부스트':'자동 높이 보정　　Shift　부스트　　G　조준 보조')+'");
      break;
    case 'src/ui/hud.js':
      swap("['A / D','선회 · 자동 높이 보정']", `['A / D',${manual}?'선회':'선회 · 자동 높이 보정']`);
      swap("['G 길게','게이트로 기수 정렬'],", `...(${manual}?[]:[['G 길게','게이트로 기수 정렬']]),`);
      break;
  }
  return code;
}
