import {WINDOW,threatAction} from './breakout.mjs'
import {hole} from './circuits.mjs'
import {axis,rollError} from './flight.mjs'
import {reviewSight} from '../study.js'
import {usesRibbon,drawRibbon} from './route-ribbon.js'
import {drawMissionHUD} from './mission-hud.js'
const {min,max,sin,cos,atan2,round,abs,PI}=Math
const aqua='#86eaff',orange='#ffb455',white='#f1f9ff'
// The sight follows the nose, not the velocity vector or the assist key.
// Its screen-space radius stays bounded even as the gate passes the camera.
function gateSight(c,x,y,r,open){
 const gap=open*.59
 c.save()
 c.beginPath()
 if(!open)c.arc(x,y,r,0,2*PI)
 else for(let i=0;i<3;i++){
  const a=-PI/2+i*2*PI/3
  c.moveTo(x+r*cos(a+gap),y+r*sin(a+gap))
  c.arc(x,y,r,a+gap,a+2*PI/3-gap)
 }
 c.lineCap='round'
 c.lineWidth=4.5;c.strokeStyle='#001724bd';c.stroke()
 c.lineWidth=2.25;c.strokeStyle=open?aqua:'#94ffe4';c.stroke()
 c.restore()
}

// Project the actual course plane, including the roll reference. Only the
// current aperture has side marks. A short trail previews the next bend.
export function drawRoute(g,c,cam,w,h){
 if(g.mission||g.free||g.lastGate||g.next>=g.gates.length)return
 if(usesRibbon(g))return drawRibbon(g,c,cam,w,h)
 const gate=g.gates[g.next],p=gate.position
 const inv=cam.matrixWorldInverse,proj=cam.projectionMatrix
 function screen(point){
  const v=point.clone().applyMatrix4(inv)
  if(v.z>=-2)return null
  v.applyMatrix4(proj)
  return [(v.x+1)*w/2,(1-v.y)*h/2]
 }
 const center=screen(p)
 if(!center)return
 const [x,y]=center,r=g.radius,bank=gate.userData.bank
 const aim=axis(g,0,0,-1),delta=p.clone().sub(g.p)
 const lined=aim.dot(delta)>0 && delta.clone().cross(aim).length()<min(r*.5,delta.length()*.044)
 const near=min(1,abs(delta.z)/26)
 const sight=reviewSight()&&!g.pursuit?.active
 const radius=sight?min(52,max(34,h*.055)):0
 const showRing=sight&&x>=radius+4&&x<=w-radius-4&&y>=radius+28&&y<=h-76
 c.save()
 c.shadowColor='#051421';c.shadowBlur=3;c.lineCap='round'
 // A short tangent from the nose blends into the path through the next
 // three waypoints. Taper toward the horizon and leave the cockpit clear.
 const reach=delta.length(), lead=min(17,reach*.29);
 const origin=g.p.clone().addScaledVector(aim,lead).addScaledVector(axis(g,0,1,0),g.cockpit?-2.4:-.55);
 const points=[origin,...g.gates.slice(g.next,g.next+4).map(o=>o.position)];
 c.shadowBlur=0;c.lineJoin='round';
 const at=screen(origin);
 if(at && reach>9 && aim.dot(delta)>0){
  let prev=at;
  for(let i=0;i<points.length-1;i++){
   const a=points[i],b=points[i+1],span=a.distanceTo(b);
   const aa=i===0?aim.clone():b.clone().sub(points[i-1]).normalize();
   const bb=(points[i+2]||b).clone().sub(a).normalize();
   const start=screen(a.clone().addScaledVector(aa,.29*span));
   const end=screen(b.clone().addScaledVector(bb,-.29*span));
   const dst=screen(b);
   if(!start||!end||!dst)break;
   const len=Math.hypot(dst[0]-prev[0],dst[1]-prev[1]);
   if(len>2.2*h)break;
   c.beginPath();c.moveTo(...prev);c.bezierCurveTo(...start,...end,...dst);
   c.strokeStyle='#79cffa';
   const alpha=near*(i===0?.47:.58/(i+.6));
   c.globalAlpha=.27*alpha;c.lineWidth=i===0?min(12,h*.012):4;c.stroke();
   c.globalAlpha=alpha;c.lineWidth=i===0?2.6:1.7;c.stroke();
   prev=dst;
  }
 }
 c.shadowBlur=3;
 for(const side of [-1,1]){
  const theta=bank??0
  // Straight datum ticks stay on the real crossing plane during a roll.
  c.globalAlpha=near*.77;c.lineWidth=1.8
  c.strokeStyle=bank==null?white:orange
  const edge=p.clone();edge.x+=side*r*cos(theta);edge.y+=side*r*sin(theta)
  const ticks=[-1,1].map(sign=>{
   const v=edge.clone();v.x-=sign*r*.105*sin(theta);v.y+=sign*r*.105*cos(theta);
   return screen(v)
  })
  if(ticks.every(Boolean)){c.beginPath();c.moveTo(...ticks[0]);c.lineTo(...ticks[1]);c.stroke()}
  if(bank!=null){
   const point=f=>{
    const v=p.clone();v.x+=side*r*f*cos(theta);v.y+=side*r*f*sin(theta)
    return screen(v)
   }
   const tip=point(.68),outer=point(1)
   if(tip&&outer){c.beginPath();c.moveTo(...tip);c.lineTo(...outer);c.stroke()}
  }
  if(showRing)continue
  // The pair closes near the sight only when the nose is aligned.
  const gap=lined?9:18
  c.globalAlpha=.92;c.lineWidth=1.8;c.strokeStyle=lined?'#b2f5e0':white
  c.beginPath();c.moveTo(x+side*(gap+4),y-5);c.lineTo(x+side*gap,y)
  c.lineTo(x+side*(gap+4),y+5);c.stroke()
 }
 if(showRing){
  // Preserve the course's own alignment test, including distance-dependent tolerance.
  const open=lined?0:min(1,max(.15,aim.angleTo(delta)*180/PI/12))
  c.globalAlpha=.95
  gateSight(c,x,y,radius,open)
 }
 c.restore()
 return showRing?radius:0
}
// Use one input strip in orbit and on the second launch. Read the same
// bit mask as the thrusters, including simultaneous braking and steering.
const driveKeys=[['W','가속',1],['S','제동',2],['A','좌회전',4],['D','우회전',8]]
export function showControls(g,c,x,y,width,full=true){
 const labels=width>=716, wide=labels&&full&&width>=1000
 const space=labels?[77,77,90,90]:[32,32,32,32]
 const span=(labels?314:121)+(wide?190:0)
 c.save()
 c.font='600 14px -apple-system, sans-serif'
 c.textBaseline='middle'
 c.shadowBlur=0
 let at=x-span/2
 for(const [i,[key,label,bit]] of driveKeys.entries()){
  const down=g.keysDown&bit
  c.fillStyle=down?orange:'#192635de'
  c.strokeStyle=down?'#ffd49e':'#d4e7fb61'
  c.beginPath()
  c.roundRect(at+.5,y-11.5,24,24,5)
  c.fill()
  c.stroke()
  c.fillStyle=down?'#111923':white
  c.textAlign='center'
  c.fillText(key,at+12.5,y+1)
  if(labels){
   c.textAlign='left'
   c.fillStyle=down?orange:'#e4edf6'
   c.fillText(label,at+32,y+1)
  }
  at+=space[i]
 }
 if(wide){
  c.fillStyle=g.boost?orange:'#c6d6e1'
  c.fillText('Shift 부스트',at,y+1)
  c.fillStyle='#c6d6e1'
  c.fillText('Esc 도움말',at+99,y+1)
 }
 c.restore()
}
// Phones stack notices below the two instrument columns. In landscape
// they fit in the gap between the columns, just below the view controls.
function touchNotice(c,w,message,alarm=false){
 const stacked=w<520,span=min(296,stacked?w-24:w-352)
 const y=(stacked?165:64)+(alarm?25:0)
 c.save()
 c.fillStyle=alarm?'#190d07de':'#020b16cc'
 c.beginPath();c.roundRect((w-span)/2,y-15,span,22,7);c.fill()
 c.fillStyle=orange;c.textAlign='center';c.font='600 12px -apple-system, sans-serif'
 c.fillText(message,w/2,y,span-12)
 c.restore()
}
export function drawNav(g,c,cam,w,h,course,text){
 if(g.mission)return drawMissionHUD(g,c,cam,w,h)
 if(g.shot&&g.minimal)return
 const chase=g.pursuit?.active?g.pursuit:null
 const gate=g.gates[g.next],target=chase?chase.position:gate.position
 const dist=target.distanceTo(g.p),cx=w/2,cy=h/2
 const small=w<740,edge=small?18:35
 const touch=matchMedia('(pointer:coarse)').matches
 const compact=touch&&small
 const flight=touch&&c.canvas?.parentElement
 const ink=(str,x,y,size,col=white,align='left')=>text(str,x,y,size,col,align,'-apple-system, sans-serif')
 function label(str,x,y,col=white,align='left',room=Infinity){
  if(str.length*7>room){
   const [name,goal]=str.split('   /   ')
   text(name,x,19,11,col)
   text(goal.replace(/ +/g,' ').replace(' / ','/'),x,35,11,col)
  }else text(str,x,y,small?11:13,col,align)
 }
 function marker(point,vel=false,sightRadius=0){
  const rel=point.clone().sub(cam.position).applyQuaternion(cam.quaternion.clone().invert())
  const p=point.clone().project(cam)
  let x=cx*(1+p.x),y=cy*(1-p.y)
  const behind=rel.z>=0,off=behind||x<edge||x>w-edge||y<60||y>h-76
  const color=vel?orange:aqua
  if(off){
   const a=Math.hypot(rel.x,rel.y)<.0001?PI:atan2(-rel.y,rel.x)
   const r=max(30,min((cx-edge-12)/max(.001,abs(cos(a))),(cy-(g.cockpit?110:83))/max(.001,abs(sin(a))))-(vel?23:0))
   x=cx+r*cos(a);y=cy+r*sin(a)
   c.save();c.translate(x,y);c.rotate(a);c.fillStyle=color
   c.beginPath();c.moveTo(10,0);c.lineTo(-7,-7);c.lineTo(-3,0);c.lineTo(-7,7);c.fill();c.restore()
  }else{
   c.strokeStyle=color;c.lineWidth=1.65;c.beginPath()
   if(vel&&!g.free){
    c.moveTo(x-6,y-3);c.lineTo(x,y+2);c.lineTo(x+6,y-3)
   }else if(vel){
    c.arc(x,y,8,0,2*PI);c.moveTo(x-15,y);c.lineTo(x-8,y);c.moveTo(x+8,y);c.lineTo(x+15,y)
   }else if(chase){
    c.strokeStyle=chase.lock?'#75ffb7':orange
    const size=min(108,max(18,4.7*h/max(1,point.distanceTo(cam.position))))
    for(const side of [-1,1])for(const top of [-1,1]){
     c.moveTo(x+side*size,y+top*(size*.42-7));c.lineTo(x+side*size,y+top*size*.42);c.lineTo(x+side*(size-9),y+top*size*.42)
    }
    y-=size*.42
   }else if(g.free){c.moveTo(x,y-10);c.lineTo(x+10,y);c.lineTo(x,y+10);c.lineTo(x-10,y);c.closePath()}
   c.stroke()
  }
  if(!vel)label((behind?'후방  ':'')+round(dist)+' m',max(55,min(w-55,x)),y-(sightRadius?sightRadius+9:17),color,'center')
 }
 if(!g.minimal&&!g.shot){
  c.save();c.shadowBlur=4;c.shadowColor='#000'
  const sightRadius=drawRoute(g,c,cam,w,h)
  const ribbon=usesRibbon(g)
  if(!ribbon||!g.lastGate)marker(target,false,sightRadius)
  if(g.speed>1&&(g.free||g.v.angleTo(axis(g,0,0,-1))>.05))marker(g.v.clone().normalize().multiplyScalar(1000).add(cam.position),true)
  c.strokeStyle='#ffffffdf';c.lineWidth=1.6;c.beginPath()
  c.moveTo(cx-26,cy);c.lineTo(cx-12,cy);c.lineTo(cx,cy+5);c.lineTo(cx+12,cy);c.lineTo(cx+26,cy);c.stroke()
  c.restore()
 }
 const mode=g.flip?'반전 중':g.brake?'제동':g.reverse?'후진':g.boost?'부스트':g.thrust>0?'가속':g.strafe||g.lift?'보조 추력':g.speed>.1?'관성 비행':'정지'
 const fade=c.createLinearGradient(0,h-137,0,h)
 fade.addColorStop(0,'#02050b00');fade.addColorStop(1,'#02050bba')
 c.fillStyle=fade;c.fillRect(0,h-137,w,137)
 // Read the actual wrapped control bar. The two groups can occupy one
 // or two rows depending on font metrics, safe insets and screen width.
 const controls=flight&&flight.querySelector('#touch')
 const bottom=touch?(controls?.offsetTop||h-(w<460?101:57))-16:h-32
 const room=compact?(flight?.querySelector('#tools')?.offsetLeft||w-198)-edge-5:Infinity
 const number=String(g.next+1).padStart(2,'0')
 label(course+'   /   '+(chase?'KEPLER  /  PURSUIT':g.free?'MERIDIAN  07':number+'  /  20'),edge,edge+9,aqua,'left',room)
 if(!g.free)text((g.trial&&!g.story?max(0,WINDOW-g.time-g.penalty):g.time+(g.story?0:g.penalty)).toFixed(2)+' S',edge,edge+46,compact?26:34,g.trial&&!g.story&&g.time+g.penalty>WINDOW-8?orange:white,'left','grid')
 if(!g.minimal&&!small)ink((g.precision?'정밀 모드　':'')+(g.assist?'추력 보정 ON':'추력 보정 OFF'),edge,edge+(g.free?34:71),13)
 text((g.speed<10?g.speed.toFixed(1):round(g.speed))+' M/S',edge,bottom-24,small?29:41,white,'left','grid')
 ink(mode+(g.trial?.stock?'　·　대기권 상승 중':g.story?'　·　대기권 진입 중':(compact&&w<370?' · 제동 ':'　·　제동 거리 ')+Math.ceil(g.stopDist)+' m'),edge,bottom,small?11:14,g.brake?orange:aqua)
 const offline=g.damage?.engine>=.75||g.overheat||g.repair>0
 label(offline?'BOOST   OFFLINE':'BOOST    '+round(g.fuel*100)+'%',w-edge,bottom-22,offline?orange:aqua,'right')
 for(let k=0;k<22;k++){
  c.fillStyle=offline?'#a34f36':k/22<g.fuel?(g.sling?orange:aqua):'#888e974f';c.fillRect(w-edge-131+k*6,bottom-7,4,6)
 }
 if(g.minimal){drawRoute(g,c,cam,w,h);return}
 faults(g,c,w,h,ink,compact)
 if(chase){
  const tone=chase.lock?'#75ffb7':orange
  const y=small?54:99
  const status=chase.travel<=330?'진입 중':chase.tracked>=2?'출구까지 추적':chase.lock?'포착':'추적'
  ink(status+'  '+min(2,chase.tracked).toFixed(1)+' / 2.0초',edge,y,13,tone)
  c.fillStyle='#ffffff55';c.fillRect(edge,y+7,136,3)
  c.fillStyle=tone;c.fillRect(edge,y+7,136*min(1,chase.tracked/2),3)
 }else if(!g.free||-g.p.z>760)conditions(g,c,cam,w,h,label,ink,touch)
 if(!g.cockpit&&!g.trial&&!touch)
  showControls(g,c,cx,bottom-(w<490?54:8),w)
 if(g.joystick){
  const j=g.joystick;c.beginPath();c.strokeStyle='#fff9';c.arc(j.ox,j.oy,45,0,PI*2);c.stroke()
  c.beginPath();c.fillStyle=aqua;c.arc(j.ox+j.x*44,j.oy-j.y*44,5,0,PI*2);c.fill()
 }
 const dock=chase?null:g.dockInfo,bank=chase?null:g.free?g.port.rotation.z:gate.userData.bank
 let msg=g.flash>0?g.msg:g.align?'':g.flip?'180° 반전':g.free&&dock&&!dock.facing&&dist<190?'G  정거장 방향으로 회전':g.speed>2&&g.deltaV<-2?'역방향 이동 중 · W 역추진':g.speed<.1&&dist>150?'W로 가속 · A / D로 선회':''
 if(!chase&&g.free&&g.speed>10&&dist<g.stopDist+g.speed*.48+14&&g.p.z>target.z&&g.v.z<0)msg='S　지금 제동'
 if(g.noticeUntil>g.time&&msg!=='S　지금 제동')msg=g.alarm
 if(g.story&&g.protection>0){
  const time=Math.ceil(g.protection),low=time<=5
  const x=compact?edge+130:w-edge,y=compact?121:small?94:110
  ink((low?'방어막 해제까지 ':'진입 방어막　')+time+'초',x,y,small?12:15,low?orange:white,'right')
  c.fillStyle='#111921ad';c.fillRect(x-130,y+9,130,4)
  c.fillStyle=low?orange:'#b4deef';c.fillRect(x-130,y+9,130*g.protection/g.shieldTime,4)
  if(!msg){
   const offCourse=axis(g,0,0,-1).dot(target.clone().sub(g.p).normalize())<.45
   msg=low?'충돌 주의　·　A / D로 회피':offCourse?'G를 누르면 항로로 복귀':g.pass<2?'항로 통과 시 응급 키트 획득':'응급 키트　'+min(g.pass,3)+' / 3'
  }
 }
 if(!msg&&g.story&&!g.minimal&&!g.cockpit&&w>800)msg=(g.wave>1?'밀집 구역 · 충돌 주의':g.trial?'시험 비행 · 소행성 폭풍':'화성 진입 · 소행성 폭풍')+'　/　응급 키트 '+min(g.pass,3)+'개'
 if(!msg && g.retried)msg='구간 연습　/　기록 제외'
 // A crossing rock takes priority over scoring and optional roll bonuses.
 // Keep hull and shield readouts at the edges during the avoidance window.
 if(g.threat && !g.free && !chase)return
 if(msg&&compact)touchNotice(c,w,msg)
 else if(msg){
  const y=max(63,h*.128)
  c.fillStyle='#020b1699';c.fillRect(cx-148,y-20,296,29)
  ink(msg,cx,y,small?12:15,orange,'center')
 }
 if(bank!=null&&(!g.free||dist<185&&g.deltaV>=-1&&g.dockInfo?.depth>0)){
  const bw=compact&&w>=520?min(490,w-352):min(490,w*.95)
  const row=compact?(w<520?215:114):h*.212
  const two=compact&&bw<390
  const size=g.free?(compact&&!two?42:56):(compact?22:27)
  c.fillStyle='#030e1bba';c.fillRect(cx-bw/2,row-(compact?15:18),bw,size)
  const e=rollError(g,bank)
  const ok=abs(e)<(g.free?.26:.31)
  const turn=compact?(e>0?'↶ 왼쪽':'↷ 오른쪽'):(e>0?'Q  왼쪽':'E  오른쪽')
  const a=ok?'롤 정렬 ✓':turn+' '+round(abs(e)*180/PI)+'°'
  ink(a,cx,row,compact?13:16,ok?aqua:orange,'center')
  if(g.free&&dock){
   const items=[['중심 '+dock.range.toFixed(1)+' / 6 m',dock.range<=6],['속도 ≤ 9 m/s',g.speed<=9],['기수',dock.facing],['접근 ≤ 12 m',dock.depth<=12&&dock.depth>=-1]]
   items.forEach(([s,yes],i)=>{
    const x=two?(i%2-.5)*bw/2:(i-1.5)*(compact?bw/4:min(w*.237,134))
    const y=row+(compact?17:26)+(two&&i>=2?16:0)
    ink((yes?'✓ ':'')+s,cx+x,y,small?10:13,yes?aqua:white,'center')
   })
  }
 }
}

function conditions(g,c,cam,w,h,label,ink,touch){
 const k=g.route,s=w<740,x=s?18:35,y=g.free?(s?52:94):(s?85:119)
 const p=g.p,t=g.threat
 // Project into the pilot's current view so the direction survives a full roll.
 function arrow(force){
  const v=force.clone().applyQuaternion(cam.quaternion.clone().invert())
  if(Math.hypot(v.x,v.y)<.05*v.length())return v.z>0?'후방':'전방'
  return '→↗↑↖←↙↓↘'[(round(atan2(v.y,v.x)*4/PI)+8)%8]
 }
 let title,value,tone=aqua,progress=0,alert=''
 if(k===3){
  title=g.overheat?'출력 제한':'선체 온도';value=Math.round(g.heat)+' %';progress=g.heat/100
  tone=g.heat>75?'#ff5c36':orange
  if(g.heat>80)alert='과열 경보 · 추력 줄이기'
 }else if(k===8){
  title='기류　'+(g.wind.length()>.1?arrow(g.wind):'');value=g.wind.length().toFixed(1)+' m/s²';progress=g.turbulence
  if(progress>.63){tone=orange;alert='강한 난기류 · 자세 보정'}
 }else if(k===9){
  title='중력　'+(g.gravity>.01?arrow(hole.clone().sub(p)):'');value=g.gravity.toFixed(1)+' m/s²';tone='#dfb3ff';progress=g.gravity/96
  if(progress>.6)alert='강한 인력 · 이탈 추력 필요'
 }else if(k===2||k===4||k===5||k===7){
  title='지상고';value=round(g.alt)+' m';progress=g.alt/130
  if(!Number.isFinite(g.alt)){value='—';progress=0}
  if(g.alt<21){tone=orange;alert='저고도 · 상승'}
  if(k===5&&g.ceiling<g.alt){
   title='천장 거리';value=round(g.ceiling)+' m';progress=g.ceiling/90
   if(g.ceiling<21){tone=orange;alert='천장 접근 · 하강'}
  }
  if(g.eruptionWarning){alert=g.eruptionWarning;tone=orange}
 }else{
  title=k===6?'위성 접근':k===0?'고속 통과':'암석 접근'
  value=k===0?'× '+g.fast:'정상';progress=k===0?g.speed/195:0
  if(t){
   const action=!touch&&(g.story||g.trial)?threatAction(g):''
   const seconds=(Math.ceil(t.eta*10)/10).toFixed(1)
   alert=action?'충돌 '+seconds+'초　·　'+action:'충돌 예상　'+seconds+'초'
   tone=orange
   progress=1-t.eta/2.8;value=seconds+' s'
   const q=t.m.pos.clone().project(cam)
   if(q.z<1&&q.z>0&&abs(q.x)<1&&abs(q.y)<1){
    const X=(q.x+1)*w/2,Y=(1-q.y)*h/2
    // Short corner marks follow the hazard, leaving the route and
    // the surface of the approaching rock visible through the centre.
    const r=min(92,max(13,h*.5*cam.projectionMatrix.elements[5]*t.m.rad/t.m.pos.distanceTo(cam.position)))
    const leg=min(13,r*.46)
    c.save();c.lineCap='round';c.beginPath()
    for(const sx of [-1,1])for(const sy of [-1,1]){
     c.moveTo(X+sx*(r-leg),Y+sy*r);c.lineTo(X+sx*r,Y+sy*r);c.lineTo(X+sx*r,Y+sy*(r-leg))
    }
    c.lineWidth=4;c.strokeStyle='#241409b8';c.stroke()
    c.lineWidth=2;c.strokeStyle=orange;c.stroke();c.restore()
   }
  }
 }
 const width=s?142:188
 c.fillStyle='#030916a1';c.fillRect(x-6,y-14,width+12,31)
 ink(title,x,y,s?10:12,tone);label(value,x+width,y,tone,'right')
 c.fillStyle='#ffffff36';c.fillRect(x,y+7,width,3)
 c.fillStyle=tone;c.fillRect(x,y+7,width*max(0,min(1,progress)),3)
 if(alert){
  if(touch&&s)return touchNotice(c,w,alert,true)
  const ay=t&&!g.free?max(59,h*.16):h*.32
  const span=min(w-16,s?190:222)
  c.fillStyle='#190d07de'
  c.beginPath();c.roundRect((w-span)*.5,ay-19,span,29,10);c.fill()
  ink(alert,w/2,ay,s?12:15,orange,'center')
 }
}

// Only call out faults when present. Keep the centreline and approach bars clear.
function faults(g,c,w,h,ink,mobile){
 const d=g.damage
 if(!d||!g.repair&&d.hull===0&&d.engine===0&&d.left===0&&d.right===0)return
 const compact=w<830,width=compact?(mobile&&w<350?132:144):204
 const x=w-width-(compact?13:26),y=compact?54:78
 const rows=[['선체',d.hull],['엔진',d.engine],['좌익',d.left],['우익',d.right]]
 c.save()
 c.translate(x,y)
 c.fillStyle='#050e1acc';c.fillRect(0,0,width,compact?89:111)
 c.fillStyle='#ff8f50';c.fillRect(0,0,2,compact?89:111)
 for(const [i,[k,v]] of rows.entries()){
  const col=v>=.75?'#ff7766':v>.22?'#ffbf76':'#8de6f8'
  const height=(compact?15:19)*i+16
  ink(k,10,height,compact?10:12,'#dde7ef')
  const length=(width-(compact?85:104))/13
  for(let j=0;j<13;j++){
   c.fillStyle=j<round((1-v)*13)?col:'#425468'
   c.fillRect((compact?36:48)+j*length,height-7,length-1,6)
  }
  const state=v>=.75&&i>0?(i===1?'고장':'이탈'):round(100-v*100)+'%'
  ink(state,width-9,height,compact?10:12,col,'right')
 }
 const tip=g.repair?'수리 중　'+round(g.repair*100)+'%':g.spares?(mobile?'수리 길게　× 1':'B 길게　응급 수리 × 1'):'수리 키트 소진'
 if(g.repair){c.fillStyle='#218e9288';c.fillRect(2,compact?67:83,(width-2)*g.repair,21)}
 ink(tip,10,compact?82:100,compact?10:12,g.spares?aqua:'#b3c3d4')
 c.restore()
}
