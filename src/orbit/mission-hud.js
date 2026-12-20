// Mission sights are passive. The target comes from the simulation, while
// the flight-path marker follows momentum even when the pilot turns away.
import {Vector3} from 'three'

const {min,max,abs,round,hypot,atan2,PI}=Math
const clamp=(n,a,b)=>max(a,min(n,b))
const pct=n=>round(clamp(n,0,1)*100)+'%'
const ink='#10161d',ivory='#fff5df',cyan='#88e1e6',amber='#ffb060',red='#ff8761'
const body=' Pretendard, "Malgun Gothic", sans-serif'
const eye=new Vector3()
const parts={left:'좌익',right:'우익',engine:'엔진',hull:'선체'}
const materials={rock:'암석',ice:'얼음',metal:'금속 잔해'}
// Match the start of the entry matte in drawApproach for both camera modes.
const entryCut=2.79

function print(c,label,x,y,size,tone=ivory,align='left',width=256,style='body'){
 c.fillStyle=tone;c.textAlign=align
 c.font=style==='speed'?size+'px grid, sans-serif':'600 '+size+'px'+body
 if(style==='target'){
  c.strokeStyle='#08121bed';c.lineWidth=3.5;c.strokeText(label,x,y,width)
 }
 c.fillText(label,x,y,width)
}

function stroke(c,color,width=2){
 c.strokeStyle=ink;c.lineWidth=width+2.5;c.stroke()
 c.strokeStyle=color;c.lineWidth=width;c.stroke()
}

// Clip against the clear part of the windshield without shifting the
// optical axis. Behind the eye, perspective division would flip the arrow.
function project(v,cam,w,h,frame,inset=0){
 const {left,right,top,bottom}=frame
 const x0=clamp(w/2,left+inset,right-inset),y0=clamp(h/2,top+inset,bottom-inset)
 const behind=v.z>=0
 const m=cam.projectionMatrix.elements
 let dx=v.x*w*m[0],dy=-v.y*h*m[5]
 if(!behind){
  const x=w/2*(1-m[8])+dx/(-2*v.z),y=h/2*(1+m[9])+dy/(-2*v.z)
  if(x>=left+inset&&x<=right-inset&&y>=top+inset&&y<=bottom-inset)return {x,y,off:false}
  dx=x-x0;dy=y-y0
 }
 if(hypot(dx,dy)<1e-5)dx=-1
 const tx=dx===0?Infinity:((dx>0?right-inset:left+inset)-x0)/dx
 const ty=dy===0?Infinity:((dy>0?bottom-inset:top+inset)-y0)/dy
 const scale=min(tx,ty)
 return {x:x0+dx*scale,y:y0+dy*scale,off:true,behind,angle:atan2(dy,dx)}
}

const stickRadius=45
function drawStick(c,j,w,h){
 if(!j)return null
 // Recordings contain the stick deflection only, without a pointer origin.
 const x=j.ox??w/2,y=j.oy??h/2
 c.save();c.shadowBlur=0;c.globalAlpha=.62
 c.beginPath();c.arc(x,y,stickRadius,0,PI*2);stroke(c,'#eff7ff',1)
 c.globalAlpha=1
 c.beginPath();c.arc(x+j.x*44,y-j.y*44,4,0,PI*2)
 c.strokeStyle=ink;c.lineWidth=2;c.stroke();c.fillStyle=cyan;c.fill()
 c.restore()
 return {x,y,rx:stickRadius+5,ry:stickRadius+5}
}

// Place the caption next to its exact projection, outside the pointer,
// velocity and nose marks. Prefer short vertical moves. On narrow screens
// a side position keeps the text away from the dashboard and the guide.
function captionPosition(frame,p,half,extra,gap,blocks){
 const x=clamp(p.x,frame.left+half,frame.right-half)
 const top=frame.top-10,bottom=frame.bottom+4-extra
 let best=Infinity,position
 function tryAt(cx,cy){
  if(cx<frame.left+half||cx>frame.right-half||cy<top||cy>bottom)return
  const score=abs(cx-x)+abs(cy+extra*.5-p.y)
  if(score>=best)return
  for(const b of blocks){
   if(abs(cx-b.x)<half+b.rx&&cy+extra+10>b.y-b.ry&&cy-10<b.y+b.ry)return
  }
  position={x:cx,y:cy};best=score
 }
 tryAt(x,p.y-gap-extra);tryAt(x,p.y+gap)
 for(const b of blocks){
  tryAt(x,b.y-b.ry-10-extra);tryAt(x,b.y+b.ry+10)
  const y=clamp(p.y-extra*.5,top,bottom)
  tryAt(b.x-b.rx-half,y);tryAt(b.x+b.rx+half,y)
 }
 return position
}

function sight(g,c,cam,w,h,frame,small){
 const stick=drawStick(c,g.joystick,w,h)
 const nose=project(eye.set(0,0,-1).applyQuaternion(g.attitude).transformDirection(cam.matrixWorldInverse),cam,w,h,frame)
 const travel=g.v.lengthSq()<.25?null:project(eye.copy(g.v).transformDirection(cam.matrixWorldInverse),cam,w,h,frame,16)
 const target=g.missionTarget
 if(target){
  const p=project(eye.copy(target).applyMatrix4(cam.matrixWorldInverse),cam,w,h,frame)
  const {x,y}=p
  const signal=g.mission==='survey'&&g.signalIndex<3
  const strength=signal?clamp(g.scanProgress||0,0,1):0
  const compact=g.mission==='escape'&&g.surveyStarted&&!p.off&&!g.offCourse
  const tone=p.behind||g.offCourse?amber:strength>.6?'#a8ffdb':'#aff5f5'
  const r=signal?(small?16:21):compact?9:small?11:15
  c.save();c.translate(x,y);c.beginPath()
  if(p.off){
   c.rotate(p.angle)
   c.moveTo(10,0);c.lineTo(-7,-7);c.lineTo(-4,0);c.lineTo(-7,7);c.closePath()
   c.strokeStyle=ink;c.lineWidth=4;c.stroke();c.fillStyle=tone;c.fill()
  }else if(signal){
   // Open receiver corners surround the scan point. The crosshair and
   // momentum cue stay visible through the middle during an aligned pass.
   for(const sx of [-1,1])for(const sy of [-1,1]){
    c.moveTo(sx*(r-7),sy*(r-5));c.lineTo(sx*r,sy*(r-5));c.lineTo(sx*r,sy*(r-12))
   }
   stroke(c,tone,2.5)
  }else{
   const arm=compact?4:7
   for(const s of [-1,1]){
    c.moveTo(s*(r-4),-arm);c.lineTo(s*r,0);c.lineTo(s*(r-4),arm)
   }
   stroke(c,tone,compact?1.7:2.4)
  }
  c.restore()
  const name=signal?'위성 신호 0'+(g.signalIndex+1):g.offCourse?'항로 복귀':
   g.mission==='survey'?'비행 항로':'상승 항로'
  const range=round(target.distanceTo(g.p))+' m'
  let caption=(compact?'':(p.behind?'후방  ':'')+name+'   ')+range
  const size=small||compact?13:15
  let hint=signal&&(!g.surveyStarted||g.signalIndex===0||strength>0)
  let half=min((frame.right-frame.left)*.5,max(hint?77:0,caption.length*size*.46))
  const gap=signal?32:compact?19:25
  const blocks=[{x,y,rx:r+4,ry:gap-10}]
  if(stick)blocks.push(stick)
  if(!nose.off)blocks.push({x:nose.x,y:nose.y,rx:29,ry:7})
  if(travel)blocks.push({x:travel.x,y:travel.y,rx:14,ry:14})
  let label=captionPosition(frame,p,half,hint?(strength>0?24:18):0,gap,blocks)
  if(!label){
   // A phone held sideways may have room for only the arrow and distance.
   hint=false
   caption=(p.behind?'후방  ':'')+range
   half=caption.length*size*.4
   label=captionPosition(frame,p,half,0,gap,blocks)
  }
  if(label){
   c.save();c.shadowBlur=0
   print(c,caption,label.x,label.y,size,tone,'center',half*2,'target')
   if(hint)print(c,(g.scanRadius??66)+' m 이내 자동 회수',label.x,label.y+18,size-2,ivory,'center',half*2,'target')
   if(hint&&strength>0){
    const lineY=label.y+30
    c.fillStyle=ink;c.fillRect(label.x-42,lineY-1,84,5)
    c.fillStyle=tone;c.fillRect(label.x-41,lineY,82*strength,3)
   }
   c.restore()
  }
 }

 // The short ivory wings are the nose, the amber circle is actual travel.
 if(!nose.off){
  const {x,y}=nose
  c.beginPath()
  for(const s of [-1,1]){
   c.moveTo(x+s*26,y);c.lineTo(x+s*19,y);c.lineTo(x+s*16,y+3)
  }
  c.moveTo(x,y-1);c.lineTo(x,y+1);stroke(c,ivory,1.7)
 }
 if(!travel)return
 const {x,y}=travel
 c.save();c.translate(x,y);c.beginPath()
 if(travel.off)c.rotate(travel.angle+PI/2)
 c.arc(0,0,5,0,PI*2)
 c.moveTo(-10,0);c.lineTo(-5,0);c.moveTo(10,0);c.lineTo(5,0)
 c.moveTo(0,-5);c.lineTo(0,travel.off?-12:-9)
 stroke(c,amber,1.6);c.restore()
}

function strikeNotice(g){
 const age=g.time-g.lastStrike
 const dir=g.scar?.direction
 if(g.mission!=='escape'||!dir||!g.contactEvent||!(age>=0&&age<.9))return
 // Use the recorded ship-local impact side, as in the escape result.
 // Previous damage elsewhere may be greater than this fresh strike.
 const part=abs(dir.x)>.48?(dir.x<0?'left':'right'):dir.z>.48?'engine':'hull'
 // Round the same remaining fraction as the cockpit LCD, then complement
 // it so the paired percentages always add up to 100.
 const remaining=round(100*clamp(1-g.damage[part],0,1))
 const cause=materials[g.contactEvent.kind]||'잔해'
 return {label:cause+' 충돌   '+parts[part]+' 손상률 '+(100-remaining)+'% · 잔여 '+remaining+'%',hit:true}
}

function warning(g,cam){
 const hit=strikeNotice(g)
 if(hit)return hit
 const zone=g.zoneWarning,rock=g.threat?.m
 let eta=zone?.eta,text=zone?.text,tracked=null
 // Zones report the threat's side in world X. Project it through the same
 // roll as the flight-path marker so right and left don't invert in a bank.
 const v=eye.set(zone?.side||0,0,0).transformDirection(cam.matrixWorldInverse)
 if(rock&&!rock.destroyed&&rock.active!==false&&(!zone||g.threat.eta<eta)){
  tracked=rock
  v.copy(rock.pos).sub(g.p).transformDirection(cam.matrixWorldInverse)
  text=v.z>0?'후방 충돌 위험':'충돌 위험'
  eta=g.threat.eta
 }
 if(text){
  const time=Number.isFinite(eta)&&eta>0?'   '+(Math.ceil(eta*10)/10).toFixed(1)+'초':''
  const direction=hypot(v.x,v.y)<.08?'':abs(v.y)>abs(v.x)?(v.y>0?'위':'아래'):v.x<0?'왼쪽':'오른쪽'
  // This is the source of the hazard, never a turn instruction.
  const source=direction+'에서 '
  const label=(!direction?text:text==='횡풍'?source+'부는 횡풍':text+'   '+source+'접근')+time
  return {label,eta,direction,rock:tracked}
 }
 if(g.noticeUntil>g.time)return {label:g.alarm}
}

function dangerCue(alert,c,cam,w,h,frame){
 const {rock,eta,direction}=alert
 if(!Number.isFinite(eta))return
 const tone=eta<1?red:amber
 if(rock){
  // Bracket the approaching object, outside the smaller weapon lock box.
  const v=eye.copy(rock.pos).applyMatrix4(cam.matrixWorldInverse)
  const p=project(v,cam,w,h,frame,20)
  if(!p.off){
   const r=clamp(h*.5*cam.projectionMatrix.elements[5]*(rock.rad||0)/(-v.z),25,52)
   c.beginPath()
   for(const s of [-1,1]){
    c.moveTo(p.x+s*(r-9),p.y-r);c.lineTo(p.x+s*r,p.y-r);c.lineTo(p.x+s*r,p.y-r+9)
    c.moveTo(p.x+s*(r-9),p.y+r);c.lineTo(p.x+s*r,p.y+r);c.lineTo(p.x+s*r,p.y+r-9)
   }
   stroke(c,tone,2.3)
   return
  }
 }
 // For a broad, untracked hazard such as a gust, mark only its bearing.
 if(!direction)return
 const horizontal=direction==='왼쪽'||direction==='오른쪽'
 const x=horizontal?(direction==='왼쪽'?frame.left:frame.right):(frame.left+frame.right)/2
 const y=horizontal?h*.46:direction==='위'?frame.top+14:frame.bottom-14
 c.save();c.translate(x,y)
 if(!horizontal)c.rotate(PI/2)
 c.beginPath();c.moveTo(0,-19);c.lineTo(0,19)
 stroke(c,tone,3)
 c.restore()
}

function meter(c,x,y,width,ratio,tone){
 c.fillStyle='#74858d80';c.fillRect(x,y,width,5)
 c.fillStyle=tone;c.fillRect(x,y,width*clamp(ratio,0,1),5)
 for(let i=1;i<4;i++){
  c.fillStyle=ink;c.fillRect(x+width*i/4-1,y,2,5)
 }
}

// Bounds of ENG OUTPUT, its digits and the last gauge row on the 512×192 LCD.
const outputCorners=[[268,0],[490,0],[268,149],[490,149]]
export function hasImpactDial(g,left=-1,right=1){
 // flyCam starts lowering the entire cockpit at 2.33 s.
 if(!g.impact||!g.cockpit||!g.dial||g.impact.exterior||g.impact.elapsed>=2.33)return false
 const face=g.panel?.dialFace,pilot=face?.parent,cam=pilot?.parent
 if(!face?.visible||!pilot?.visible||!cam?.isCamera)return false
 if(!face.material?.visible||face.material.map!==g.dial||!cam.layers.test(face.layers))return false
 // The LCD sits on the camera-mounted pilot group. Use both live local
 // poses before the renderer updates the world matrices.
 const {width,height}=face.geometry.parameters
 for(const [u,v] of outputCorners){
  eye.set((u/512-.5)*width,(.5-v/192)*height,0)
  eye.multiply(face.scale).applyQuaternion(face.quaternion).add(face.position)
  eye.multiply(pilot.scale).applyQuaternion(pilot.quaternion).add(pilot.position)
  eye.applyMatrix4(cam.projectionMatrix)
  if(!(eye.x>=left&&eye.x<=right&&abs(eye.y)<=1&&abs(eye.z)<=1))return false
 }
 return true
}

function impactReadout(g,c,x,top,width,size,onDial){
 const d=g.damage,hit=g.impact.report
 const side=hit.direction[0]<0?'좌':'우'
 const part=parts[hit.part]
 print(c,side+'후방 피격   '+round(hit.angle)+'°',x,top,size+3,amber)
 print(c,part+' 손상',x,top+23,size,red)
 const rows=[['좌익',d.left],['우익',d.right],['엔진',d.engine],['선체',d.hull]]
 print(c,'부위별 손상률',x,top+49,size,ivory)
 for(const [i,[name,damage]] of rows.entries()){
  const row=top+70+i*20,color=damage>=.75?red:damage>.2?amber:ivory
  print(c,name,x,row,size)
  meter(c,x+33,row-2,width-78,damage,color)
  print(c,pct(damage),x+width,row,size,color,'right')
 }
 if(!onDial){
  print(c,'남은 엔진 출력   '+pct(g.engineOutput),x,top+157,size+1,amber,'left',width)
  meter(c,x,top+166,width,g.engineOutput,amber)
 }
}

export function drawMissionHUD(g,c,cam,w,h,safe){
 if(g.result||g.impact?.elapsed>=entryCut||g.minimal&&g.shot&&!g.impact)return
 const scale=w/(globalThis.innerWidth||w)
 const left=max(0,safe?.left||0)*scale,right=w-max(0,safe?.right||0)*scale
 const span=right-left,small=span<760||h<520,touch=globalThis.matchMedia?.('(pointer:coarse)').matches
 if(span<220||h<200)return
 const edge=small?13:30,x=left+edge,end=right-edge,cx=(left+right)/2
 const size=small?12:14,width=min(span<520?108:small?128:160,span/2-edge-4)
 const top=span<430&&!g.impact&&h>420?66:small?24:39
 const y=h-(touch&&!g.impact?min(h*.3,w<610?113:80):0)-(small?29:43)
 const survey=g.mission==='survey'
 // A portrait viewport or an open tuning drawer can hide an entire side LCD.
 const hideLeft=g.cockpit&&(left>w*.18||w/h<1.3)
 const hideRight=g.cockpit&&(right<w*.82||w/h<1.3)
 c.save()
 c.textBaseline='middle';c.lineCap=c.lineJoin='round'
 // Fade just the readout edges. Keep the terrain and cockpit unpainted.
 function shade(px,py,dir,height){
  const fade=c.createLinearGradient(px,0,px+dir*(width+64),0)
  fade.addColorStop(0,'#0c131ce0');fade.addColorStop(.65,'#10161d9e');fade.addColorStop(1,'#10161d00')
  c.fillStyle=fade;c.fillRect(px,py,dir*(width+64),height)
 }
 const onDial=hasImpactDial(g,2*left/w-1,2*right/w-1)
 const readoutHeight=g.impact?(onDial?162:197):(hideLeft||hideRight?81:60)
 shade(left,top-20,1,readoutHeight)
 c.shadowColor='#060a0f';c.shadowBlur=3
 if(g.impact){
  impactReadout(g,c,x,top,width,size,onDial)
  c.restore();return
 }
 const alert=warning(g,cam)
 const alertY=small?top+(hideLeft||hideRight?80:60):top+42
 // In short landscape views preserve the optical centre above the touch row.
 const frame={left:x+21,right:end-21,top:min(h*.35,alert?alertY+35:top+73),
  bottom:max(h*.55,min(h*(g.cockpit?.61:.82),y-82))}
 sight(g,c,cam,w,h,frame,small)
 print(c,g.sectorLabel,x,top,size+4,ivory,'left',width+30)
 const altitude=round(max(0,-g.p.z))
 const recovered=survey&&g.signalCount>0&&g.lastSignalIndex>=0&&g.time>=g.lastSignalTime&&g.time-g.lastSignalTime<1.35
 const count=(recovered?'신호 0'+(g.lastSignalIndex+1)+' 회수':'신호 회수')+'   '+(g.signalCount||0)+' / 3'
 print(c,survey?count:'고도   '+altitude+' m',x,top+23,size,recovered?'#a8ffdb':cyan)
 const d=g.damage
 const offline=d.engine>=.75||g.overheat||g.repair>0
 const tone=offline?red:g.boostLock||g.boost?amber:cyan
 const boost=offline?'부스트 차단':g.boostLock?(touch?'부스트 놓기':'Shift 놓기'):
  g.boostCooldown>0?'냉각 중':!g.boost&&g.fuel<1?'충전 중':'부스트'
 if(!g.cockpit){
  shade(left,y-53,1,78)
  shade(right,y-54,-1,79)
  const speed=g.v.length()
  print(c,(speed<10?speed.toFixed(1):round(speed))+' M/S',x,y-29,small?26:36,ivory,'left',width,'speed')
  const mode=g.brake?'제동':g.reverse?'후진':g.boost?'부스트':g.align?'기수 정렬':g.thrust>0?'가속':speed>.1?'관성 비행':'정지'
  print(c,mode,x,y,size,g.brake||g.boost?amber:cyan)
  print(c,boost,end-width,y-4,size,tone,'left',width-38)
  print(c,pct(g.fuel),end,y-4,size,tone,'right')
  meter(c,end-width,y+10,width,g.fuel,tone)
  print(c,'엔진 내구도 '+pct(1-d.engine),end,y-29,size,d.engine>.2?amber:ivory,'right')
  if(!survey)print(c,'선체 내구도 '+pct(1-d.hull),x+width,y,size,d.hull>.2?amber:ivory,'right',width-48)
 }else if(hideLeft||hideRight||g.boostLock){
  const engine=hideLeft?'엔진 내구도 '+pct(1-d.engine):''
  const jet=hideRight?boost+' '+pct(g.fuel):g.boostLock?boost:''
  print(c,[engine,jet].filter(Boolean).join('    '),x,top+44,size-1,tone)
 }
 if(alert){
  if(!g.cockpit)dangerCue(alert,c,cam,w,h,frame)
  const bw=min(span-12,alert.label.length*size*.85+24)
  c.fillStyle='#25180fee';c.fillRect(cx-bw/2,alertY-15,bw,30)
  print(c,alert.label,cx,alertY,size+1,alert.hit?red:amber,'center',bw-14)
 }
 if(!survey&&g.surveyStarted===false){
  print(c,touch?'가속을 눌러 이륙':'W로 이륙',clamp(w/2,x+56,end-56),h*.66,size+4,ivory,'center')
 }
 c.restore()
}
