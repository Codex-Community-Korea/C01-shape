import {Vector3,MathUtils} from 'three'
import {lockDepth} from './escape-salvo.js'

const view=new Vector3()
const {clamp}=MathUtils
const {abs,min,max,PI}=Math
const ink='#08121d',danger='#ff9073',gold='#ffdb74',lock='#86f6ef',ivory='#fff5df'
const attacks={dart:'속사',mantis:'낫 교차',sky:'부채꼴',space:'십자탄',bell:'부유탄',ray:'가로 파동'}
const salvo={dart:'#ff4522',mantis:'#36ff83',sky:'#379bff',space:'#ee52ff',bell:'#ffbc38',ray:'#34e9ff'}
const rounds=[
 {id:'pulse',name:'펄스',tone:lock},
 {id:'scatter',name:'산탄',tone:'#ffc068'},
 {id:'laser',name:'레이저',tone:'#d9a7ff'}
]

// Keep the reticle on the same world point in chase and cockpit views.
// Test depth before dividing by w, so a passed target never flips on screen.
function project(point,camera,W,H){
 view.copy(point).applyMatrix4(camera.matrixWorldInverse)
 if(view.z>=-camera.near)return false
 view.applyMatrix4(camera.projectionMatrix)
 if(view.z>1||abs(view.x)>.97||abs(view.y)>.94)return false
 view.x=W*.5*(1+view.x)
 view.y=H*.5*(1-view.y)
 return true
}

function evade(g,enemy,camera){
 // The aim mark is drawn ahead of the hull. Use the strike's transverse
 // offset, then rotate with the camera so a roll also rolls the advice.
 view.copy(enemy.aim??enemy.pos).sub(g.p)
 if(abs(view.x)+abs(view.y)<1)view.copy(enemy.pos).sub(g.p)
 // The fan alternates its open side. The X salvo leaves the four cardinal
 // lanes open, so choose a world axis before applying the camera roll.
 if(enemy.kind==='ray')view.set(0,enemy.lockY>g.p.y?1:-1,0)
 else if(enemy.kind==='sky')view.set(0,enemy.attacks%2?-1:1,0)
 else if(abs(view.x)>abs(view.y))view.set(Math.sign(view.x),0,0)
 else view.set(0,Math.sign(view.y)||1,0)
 view.transformDirection(camera.matrixWorldInverse)
 if(abs(view.x)>.42&&abs(view.y)>.42)return view.y>0?
  (view.x>0?'↙ 하강':'↘ 하강'):(view.x>0?'↖ 상승':'↗ 상승')
 if(abs(view.y)>abs(view.x))return view.y>0?'↓ 하강':'↑ 상승'
 return view.x>=0?'← 왼쪽':'오른쪽 →'
}

function stroke(c,color,width=1.6){
 c.strokeStyle=ink;c.lineWidth=width+2;c.stroke()
 c.strokeStyle=color;c.lineWidth=width;c.stroke()
}

function markEnemy(c,m,camera,W,H,special){
 if(project(m.pos,camera,W,H)){
  const {x,y}=view
  const radius=H*.5*camera.projectionMatrix.elements[5]*m.rad/camera.position.distanceTo(m.pos)
  const r=clamp(radius+6,special?24:14,48)
  // raceHUD owns the special-weapon cue. The lead ring also covers a
  // shared lock when raceHUD omits its lock square.
  if(!special){
   c.beginPath()
   for(const s of [-1,1]){
    c.moveTo(x+s*r,y-4)
    c.lineTo(x+s*(r+4),y)
    c.lineTo(x+s*r,y+4)
   }
   stroke(c,m.hurt>0?ivory:m.stagger>0?lock:salvo[m.kind])
  }
  if(m.warning>0){
   c.beginPath()
   c.arc(x,y,r,PI+.35,PI+.35+(PI-.7)*m.warning)
   stroke(c,salvo[m.kind],2.4)
  }
 }
 if(m.weak&&m.core&&project(m.core,camera,W,H)){
  const {x,y}=view
  c.beginPath()
  c.moveTo(x,y-7);c.lineTo(x+7,y);c.lineTo(x,y+7);c.lineTo(x-7,y);c.closePath()
  stroke(c,gold,2)
 }
}

function sight(c,g,camera,W,H,color){
 const gun=g.gun
 const manual=g.pointer
 const target=gun.target?.active&&!gun.target.destroyed
 if(manual){
  view.set(W*.5*(1+manual.x),H*.5*(1-manual.y),0)
 }else{
  view.set(0,0,-1).applyQuaternion(g.attitude).transformDirection(camera.matrixWorldInverse)
  if(view.z>=0)return
  view.applyMatrix4(camera.projectionMatrix)
  view.x=W*.5*(1+view.x)
  view.y=H*.5*(1-view.y)
 }
 const {x,y}=view
 const ready=gun.counter>0,flash=gun.counterFlash
 const tone=ready||flash>0?gold:gun.locked?danger:target?lock:gun.firing?color:ivory
 const r=gun.firing?10:12
 c.beginPath()
 for(let i=0;i<4;i++){
  const a=i*PI*.5
  c.moveTo(x+4*Math.cos(a),y+4*Math.sin(a))
  c.lineTo(x+r*Math.cos(a),y+r*Math.sin(a))
 }
 stroke(c,tone,target?2:1.2)
 if(target){
  c.fillStyle=tone
  c.fillRect(x-1.5,y-1.5,3,3)
 }
 // Use the lower half of the sight. The enemy charge arc sits above it.
 if(ready){
  const span=clamp(gun.counter/2.5,0,1)*PI*.36
  c.beginPath();c.arc(x,y,16,PI*.5-span,PI*.5+span)
  stroke(c,gold,2.5)
 }else if(flash>0){
  c.save()
  c.globalAlpha=clamp(flash*1.6,0,1)
  const reach=11+6*(1-flash)
  c.beginPath()
  for(const dx of [-1,1])for(const dy of [-1,1]){
   c.moveTo(x+reach*dx,y+reach*dy)
   c.lineTo(x+(reach+5)*dx,y+(reach+5)*dy)
  }
  stroke(c,gold,2)
  c.restore()
 }
 if(gun.confirm>0){
  c.save()
  c.globalAlpha=clamp(gun.confirm*2,0,1)
  c.beginPath()
  const d=3+3*(1-gun.confirm)
  for(const dx of [-1,1])for(const dy of [-1,1]){
   c.moveTo(x+d*dx,y+d*dy);c.lineTo(x+(d+4)*dx,y+(d+4)*dy)
  }
  stroke(c,gun.critical?gold:ivory,gun.critical?2.8:2)
  c.restore()
 }
}

function panel(c,x,y,w,h){
 c.fillStyle='#08131ee6'
 c.beginPath();c.roundRect(x,y,w,h,6);c.fill()
}

function meter(c,x,y,w,value,tone){
 c.fillStyle='#374352';c.fillRect(x,y,w,4)
 c.fillStyle=tone;c.fillRect(x,y,w*clamp(value,0,1),4)
}

// A retry or a replay seek replaces the shot list. Never carry damage
// trails across that boundary or advance them while the clock is stopped.
const hullTrail=new WeakMap()
function hull(c,g,x,y,w,small){
 const hp=clamp(1-g.damage.hull,0,1)
 const key=g.shots??g
 let trail=hullTrail.get(key)
 if(!trail||g.time<trail.time){
  const hit=g.gun?.hitEvent
  const loss=hit&&!hit.shield&&hit.at===g.lastStrike?hit.loss:0
  trail={hp,from:min(1,hp+loss),at:g.lastStrike}
  hullTrail.set(key,trail)
 }
 if(hp<trail.hp){
  trail.from=trail.hp
  trail.at=g.lastStrike
 }else if(hp>trail.hp)trail.from=hp
 trail.time=g.time;trail.hp=hp
 const age=g.time-trail.at
 const lost=max(0,trail.from-hp)*clamp((1.1-age)/.7,0,1)
 const narrow=w<180
 const compact=small||narrow
 const height=compact?44:56
 const tone=hp<=.35?'#ff6c65':hp<=.6?'#ffc361':'#68f5c3'
 const pad=narrow?6:11
 const track=w-2*pad
 const barY=y+(compact?28:34),barH=compact?9:13
 const rowY=y+(compact?15:18)
 const shields=g.shields||0
 const active=g.trial?.levels?.guard&&g.protection>0
 const duration=active&&!narrow?'  '+(Math.ceil(g.protection*10)/10).toFixed(1)+'초':''
 const badge=min(w*.48,active?114:86)
 const badgeX=x+w-pad-badge
 c.save()
 panel(c,x,y,w,height)
 c.textAlign='left'
 c.font='800 '+(compact?16:21)+'px Pretendard, sans-serif'
 c.fillStyle=hp<=.35?tone:ivory
 const percent=hp>0?max(1,Math.round(hp*100)):0
 c.fillText((hp<=.35?'! 선체 ':'선체 ')+percent+'%',x+pad,rowY,track-badge-5)
 c.fillStyle=active?'#175671':'#132c42'
 c.beginPath();c.roundRect(badgeX,rowY-10,badge,20,4);c.fill()
 c.font='bold '+(compact?12:14)+'px Pretendard, sans-serif'
 c.textAlign='center'
 c.fillStyle=active?ivory:shields?'#8bdfff':'#b0becc'
 c.fillText('방어막 '+shields+'회'+duration,badgeX+badge/2,rowY,badge-6)
 c.fillStyle='#334354';c.fillRect(x+pad,barY,track,barH)
 c.fillStyle=tone;c.fillRect(x+pad,barY,track*hp,barH)
 if(lost>0){
  c.fillStyle='#fff1d0';c.fillRect(x+pad+track*hp,barY,track*lost,barH)
 }
 c.fillStyle='#08131e99'
 for(let i=1;i<10;i++)c.fillRect(x+pad+Math.round(track*i/10),barY,1,barH)
 c.restore()
 return height+5
}

// Put the hull and its current velocity on the same world XY slice as the
// incoming salvo. The centre dot is the point used by clearance().
function footprint(c,g,m,camera,W,H){
 const inside=m.salvo.clearance()<=0
 const tone=inside?'#ff674b':lock
 c.save()
 c.fillStyle=inside?'#ff452220':'#ff9e3510'
 c.strokeStyle=inside?'#ff7158da':'#ffc169aa'
 c.lineWidth=inside?2:1.4
 m.salvo.shade(c,camera,W,H)
 view.set(g.p.x,g.p.y,g.p.z-lockDepth)
 if(project(view,camera,W,H)){
  const {x,y}=view
  const dt=min(.35,m.windup*(1-m.warning))
  view.set(g.p.x+g.v.x*dt,g.p.y+g.v.y*dt,g.p.z-lockDepth)
  if(project(view,camera,W,H)&&Math.hypot(view.x-x,view.y-y)>12){
   c.beginPath()
   c.moveTo(x,y);c.lineTo(view.x,view.y)
   stroke(c,tone,1.4)
   c.fillStyle=tone
   c.beginPath();c.arc(view.x,view.y,2,0,2*PI);c.fill()
  }
  c.beginPath()
  c.moveTo(x,y-8);c.lineTo(x-9,y+6);c.lineTo(x,y+3);c.lineTo(x+9,y+6);c.closePath()
  c.fillStyle=ink;c.fill();stroke(c,tone,1.8)
  c.fillStyle=ivory;c.fillRect(x-1.5,y-1.5,3,3)
 }
 c.restore()
}

function feedback(c,g,camera,W,H){
 const event=g.gun.hitEvent,age=event?g.time-event.at:Infinity
 const hit=age>=0&&age<1
 const near=g.gun.counter>1.7
 if(!hit&&!near)return
 const tone=hit?(event.shield?lock:'#ff6a50'):gold
 c.save()
 if(hit&&age<.46){
  view.set(event.x-g.p.x,event.y-g.p.y,0).transformDirection(camera.matrixWorldInverse)
  const angle=abs(view.x)+abs(view.y)<.01?-PI/2:Math.atan2(-view.y,view.x)
  const a=1-age/.46
  c.globalAlpha=a*.68
  c.strokeStyle=tone
  c.lineWidth=4+8*a
  c.strokeRect(0,0,W,H)
  c.beginPath()
  c.arc(W*.5,H*.5,min(W,H)*(.25-.045*a),angle-.52,angle+.52)
  stroke(c,tone,2+a*4)
 }
 c.globalAlpha=hit?clamp((1-age)*4,0,1):clamp((g.gun.counter-1.7)*4,0,1)
 const w=min(W-28,178),y=H*.66
 panel(c,(W-w)*.5,y,w,25)
 c.fillStyle=tone
 const label=!hit?'근접 회피 성공':event.shield?'방패로 방어':
  event.loss>0?'피격   선체 −'+Math.ceil(event.loss*100)+'%':'피격   선체 손실 없음'
 c.fillText(label,W*.5,y+12,w-12)
 c.restore()
}

function magazine(c,gun,x,y,w,color,short=false){
 const stack=w<196&&!short
 const cell=stack?w-12:(w-12)/3
 const critical=gun.confirm>0&&gun.critical
 const tone=gun.locked?danger:gun.heat>.75?gold:color
 const reward=gun.reward>0
 const note=gun.locked?'과열 · 냉각 중':gun.interrupt>0?'공격 차단!':critical?'약점 명중':
  gun.pickup>0?'산탄 +3 · 레이저 +2'+(gun.level?' · F +2':''):reward?'편대 격파 · 탄약 보급':stack?'J 연사 · R 교체':'우클릭 / J 연사   R 교체'
 panel(c,x,y,w,short?38:stack?105:61)
 rounds.forEach(({id,name,tone},i)=>{
  const selected=id===gun.mode
  const amount=i===0?'∞':gun.ammo[id]
  const left=x+6+(stack?0:i*cell),top=y+6+(stack?i*22:0)
  if(selected){
   c.fillStyle=color;c.beginPath();c.roundRect(left,top,cell,20,4);c.fill()
  }
  c.fillStyle=selected?ink:amount===0?'#96a1ab':tone
  const label=short&&w<196?(i+1)+'·'+amount:(i+1)+' '+name+' '+amount
  c.fillText(label,left+cell/2,top+10,cell-8)
 })
 if(short){
  meter(c,x+8,y+29,w-16,gun.heat,tone)
  const counter=gun.counter>0||gun.counterFlash>0
  if(counter||gun.locked||gun.interrupt>0||gun.pickup>0||reward){
   const message=gun.counter>0?'반격 '+(Math.ceil(gun.counter*10)/10).toFixed(1)+'초':
    gun.counterFlash>0?'반격 발사!':note
   panel(c,x,y+40,w,20)
   c.fillStyle=counter?gold:gun.locked?danger:lock
   c.fillText(message,x+w/2,y+50,w-10)
  }
  return
 }
 const line=y+(stack?84:40)
 c.fillStyle=gun.locked?danger:gun.interrupt>0?lock:critical?gold:reward?lock:ivory
 const label=w>=252?'강화 +'+gun.level+'   '+note:note
 if(w<160)c.fillText(label,x+w/2,line,w-14)
 else{
  c.fillText(label,x+(w-48)/2,line,w-62)
  c.fillStyle=tone
  c.fillText((stack?'':'열 ')+Math.round(gun.heat*100)+'%',x+w-32,line,48)
 }
 meter(c,x+10,line+10,w-20,gun.heat,tone)
 // One free shot does not change the selected magazine or consume its ammo.
 if(gun.counter>0||gun.counterFlash>0){
  const ready=gun.counter>0
  const time=(Math.ceil(gun.counter*10)/10).toFixed(1)+'초'
  const cue=stack?'J 반격  '+time:'우클릭 / J   무료 관통 레이저 1회   '+time
  const fired=stack?'반격 발사!':'반격 레이저 발사  ·  즉시 냉각'
  panel(c,x,line+24,w,25)
  c.fillStyle=gold
  c.fillText(ready?cue:fired,x+w/2,line+36,w-14)
 }
}

function encounter(c,g,camera,boss,threat,x,y,w){
 const compact=w<196
 const mid=x+w/2
 panel(c,x,y,w,(boss?31:0)+(threat?48:0))
 if(boss){
  const hp=clamp(boss.hp/boss.maxHp,0,1)
  const stun=boss.stagger>0
  const status=Math.ceil(hp*100)+'%'+(stun?'   경직 '+boss.stagger.toFixed(1)+'초':'')
  c.fillStyle=stun?lock:ivory
  c.fillText(boss.name+'   '+status,mid,y+12,w-14)
  meter(c,x+10,y+22,w-20,hp,boss.hurt>0?ivory:salvo[boss.kind])
  y+=31
 }
 if(threat){
  const weak=threat.weak&&threat.guard>0
  const split=weak?Math.floor(w*.58):w
  const name=!boss&&!weak&&!compact?threat.name+' ':''
  const pattern=compact&&weak?'':name+attacks[threat.kind]+'   '
  c.fillStyle=salvo[threat.kind]
  const gap=threat.salvo.clearance()
  const time=threat.windup*(1-threat.warning)
  c.fillText(pattern+(gap<=0?evade(g,threat,camera):'범위 밖'),x+split/2,y+12,split-10)
  if(weak){
   c.fillStyle=gold
   c.fillText((compact?'◇ ':'◇ 약점 ')+threat.guard+'발',x+(w+split)/2,y+12,w-split-8)
  }
  const tone=gap<=0?danger:lock
  c.fillStyle=tone
  const status=gap<=0?'▲ 기체 · 위험 안쪽 ':'▲ 기체 · 벗어남 '
  c.fillText(status+abs(gap).toFixed(1)+'m   '+(Math.ceil(time*10)/10).toFixed(1)+'초',mid,y+31,w-14)
  meter(c,x+8,y+40,w-16,1-threat.warning,tone)
 }
}

export function drawEscapeEnemies(g,c,camera,W,H,testBar=false){
 if(g.mission!=='escape'||g.state!=='run'||g.minimal||g.result||g.impact||g.wreck||
    !g.escapeEnemies?.length||W<220||H<200)return
 c.save()
 c.textAlign='center';c.textBaseline='middle';c.lineCap='round';c.lineJoin='round'
 let boss=null,threat=null,active=false
 for(const m of g.escapeEnemies){
  if(!m.active||m.destroyed)continue
  active=true
  if(m.kind==='sky'||m.kind==='space')boss=m
  if(m.warning>0&&(!threat||m.windup*(1-m.warning)<threat.windup*(1-threat.warning)))threat=m
  markEnemy(c,m,camera,W,H,m===g.escapeTarget)
 }
 const gun=g.gun
 // Match the visible cockpit area used by drawMissionHUD. A dock can hide
 // one LCD and move boost / engine telemetry onto a third row.
 const safe=globalThis.__sfLab?.safeArea
 const scale=W/(globalThis.innerWidth||W)
 const left=(safe?.left||0)*scale,right=(safe?.right||0)*scale
 const span=W-left-right
 const small=span<760||H<520
 const edge=small?13:30
 const top=span<430&&H>420?66:small?24:39
 const hiddenLCD=g.cockpit&&(W/H<1.3||max(left,right)>W*.18)
 const sectorBottom=top+(hiddenLCD||g.cockpit&&g.boostLock?62:42)
 // F2 moves from top centre to the left below the sector gauge at 720px.
 const barBottom=testBar&&W<=720?115:0
 const alert=g.zoneWarning?.text||g.threat?.m||(g.scar&&g.time-g.lastStrike<.9)
 // Offscreen route markers need room for the arrow and its 25px caption
 // offset. Stack both panels below them on phones, leave a central lane
 // in landscape. Keep the optical axis and the touch controls unchanged.
 const stack=span<610&&H>420
 const alertY=small?top+(hiddenLCD?80:60):top+42
 const markerY=min(H*.35,alert?alertY+35:top+73)
 const row=max(sectorBottom,barBottom,alert&&span<1024?alertY+19:0,
   stack?markerY+44:0)
 c.font='bold '+(small?12:13)+'px Pretendard, sans-serif'
 if(threat)footprint(c,g,threat,camera,W,H)
 const color=gun?'#'+gun.color.toString(16).padStart(6,'0'):ivory
 const lane=stack?5:min(118,span*.18)
 const column=span*.5-edge-lane
 const width=min(264,column)
 const x0=left+edge
 const offset=g.cockpit&&g.damage?hull(c,g,x0,row,width,small):0
 if(!g.surveyStarted){c.restore();return}
 if(gun){
  feedback(c,g,camera,W,H)
  const short=g.cockpit&&H*.62<row+offset+(width<196?135:90)
  magazine(c,gun,x0,row+offset,width,color,short)
 }
 if(boss||threat){
  // Keep the centre clear when a navigation alarm uses the row below F2.
  const center=span>=760&&(!testBar||span>=880&&!alert)
  const w=center?252:min(228,column)
  // A folded Play Lab no longer reserves a side margin but its header
  // still sits directly below the flight toolbar. Use its existing top
  // offset without forcing a layout pass in the flight loop.
  const dock=!center&&globalThis.document?.getElementById('sf-lab')
  const onRight=dock&&!dock.hidden&&!dock.classList.contains('left')
  const below=onRight?(parseFloat(dock.style.getPropertyValue('--dock-top'))||67)+46:0
  const x=center?left+(span-w)/2:W-w-edge-right
  const y=center?(testBar?55:7):max(row,below)
  encounter(c,g,camera,boss,threat,x,y,w)
 }
 if(gun&&(g.pointer||active||gun.firing||gun.confirm>0||gun.counter>0||gun.counterFlash>0)){
  sight(c,g,camera,W,H,color)
 }
 c.restore()
}
