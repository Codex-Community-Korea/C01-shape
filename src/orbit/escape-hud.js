import {Vector3,MathUtils} from 'three'

const view=new Vector3()
const {clamp}=MathUtils
const {abs,min,max,PI}=Math
const ink='#08121d',danger='#ff9073',gold='#ffdb74',lock='#86f6ef',ivory='#fff5df'
const attacks={dart:'속사',mantis:'낫 교차',sky:'부채꼴',space:'십자탄'}
const salvo={dart:'#ff4522',mantis:'#36ff83',sky:'#379bff',space:'#ee52ff'}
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
 if(enemy.kind==='sky')view.set(0,enemy.attacks%2?-1:1,0)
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
  // shared lock when raceHUD omits its K square.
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
 const target=gun.target?.active&&!gun.target.destroyed&&project(gun.lead,camera,W,H)
 // With no assisted lead, surround the existing flight nose mark.
 if(!target){
  view.set(0,0,-1).applyQuaternion(g.attitude).transformDirection(camera.matrixWorldInverse)
  if(view.z>=0)return
  view.applyMatrix4(camera.projectionMatrix)
  view.x=W*.5*(1+view.x)
  view.y=H*.5*(1-view.y)
 }
 const {x,y}=view
 const ready=gun.counter>0,flash=gun.counterFlash
 const tone=ready||flash>0?gold:gun.locked?danger:target||gun.firing?color:ivory
 const r=gun.firing?10:12
 c.beginPath()
 for(let i=0;i<4;i++){
  const a=i*PI*.5
  c.moveTo(x+r*Math.cos(a-.49),y+r*Math.sin(a-.49))
  c.arc(x,y,r,a-.49,a+.49)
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

function magazine(c,gun,x,y,w,color){
 const stack=w<196
 const cell=stack?w-12:(w-12)/3
 const critical=gun.confirm>0&&gun.critical
 const tone=gun.locked?danger:gun.heat>.75?gold:color
 const reward=gun.reward>0
 const note=gun.locked?'과열 · 냉각 중':gun.interrupt>0?'공격 차단!':critical?'약점 명중':
  reward?'편대 격파 · 탄약 보급':stack?'J 연사 · R 교체':'우클릭 / J 연사   R 교체'
 panel(c,x,y,w,stack?105:61)
 rounds.forEach(({id,name,tone},i)=>{
  const selected=id===gun.mode
  const amount=i===0?'∞':gun.ammo[id]
  const left=x+6+(stack?0:i*cell),top=y+6+(stack?i*22:0)
  if(selected){
   c.fillStyle=color;c.beginPath();c.roundRect(left,top,cell,20,4);c.fill()
  }
  c.fillStyle=selected?ink:amount===0?'#96a1ab':tone
  c.fillText((i+1)+' '+name+' '+amount,left+cell/2,top+10,cell-8)
 })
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
 panel(c,x,y,w,(boss?31:0)+(threat?24:0))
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
  c.fillText(pattern+evade(g,threat,camera),x+split/2,y+12,split-10)
  if(weak){
   c.fillStyle=gold
   c.fillText((compact?'◇ ':'◇ 약점 ')+threat.guard+'발',x+(w+split)/2,y+12,w-split-8)
  }
 }
}

export function drawEscapeEnemies(g,c,camera,W,H,testBar=false){
 if(g.mission!=='escape'||g.state!=='run'||g.minimal||g.result||g.impact||g.wreck||
    !g.surveyStarted||!g.escapeEnemies?.length||W<220||H<200)return
 c.save()
 c.textAlign='center';c.textBaseline='middle';c.lineCap='round';c.lineJoin='round'
 let boss=null,threat=null,active=false
 for(const m of g.escapeEnemies){
  if(!m.active||m.destroyed)continue
  active=true
  if(m.kind==='sky'||m.kind==='space')boss=m
  if(m.warning>0&&(!threat||m.warning>threat.warning))threat=m
  markEnemy(c,m,camera,W,H,m===g.escapeTarget)
 }
 const gun=g.gun
 const small=W<760||H<520
 const edge=small?13:30
 const portrait=W<430&&H>420
 const extra=g.cockpit&&(W/H<1.3||g.boostLock)
 const sectorBottom=(portrait?66:small?24:39)+(extra?62:42)
 // F2 moves from top centre to the left below the sector gauge at 720px.
 const barBottom=testBar&&W<=720?115:0
 const alert=g.zoneWarning?.text||g.threat?.m||(g.scar&&g.time-g.lastStrike<.9)
 const row=max(sectorBottom,barBottom,alert&&W<1024?sectorBottom+36:0)
 c.font='bold '+(small?12:13)+'px Pretendard, sans-serif'
 if(gun){
  const color='#'+gun.color.toString(16).padStart(6,'0')
  if(active||gun.firing||gun.confirm>0||gun.counter>0||gun.counterFlash>0)sight(c,g,camera,W,H,color)
  magazine(c,gun,edge,row,min(264,W*.5-edge-5),color)
 }
 if(boss||threat){
  // Keep the centre clear when a navigation alarm uses the row below F2.
  const center=W>=760&&(!testBar||W>=880&&!alert)
  const w=center?252:min(228,W*.5-edge-5)
  // A folded Play Lab no longer reserves a side margin but its header
  // still sits directly below the flight toolbar. Use its existing top
  // offset without forcing a layout pass in the flight loop.
  const dock=!center&&globalThis.document?.getElementById('sf-lab')
  const right=dock&&!dock.hidden&&!dock.classList.contains('left')
  const inset=right?globalThis.__sfLab?.safeArea?.right||0:0
  const below=right?(parseFloat(dock.style.getPropertyValue('--dock-top'))||67)+46:0
  const x=center?(W-w)/2:max(edge,W-w-edge-inset)
  const y=center?(testBar?55:7):max(row,below)
  encounter(c,g,camera,boss,threat,x,y,w)
 }
 c.restore()
}
