import {Vector3, MathUtils} from 'three'

const view=new Vector3()
const {clamp}=MathUtils
const danger='#ff956f', lock='#9af5ec', ivory='#fff5df'

function evade(g,enemy,camera){
 // Steering is lateral. Use the committed strike line in the pilot's frame.
 view.copy(enemy.aim??enemy.pos).sub(g.p).transformDirection(camera.matrixWorldInverse)
 if(Math.abs(view.x)<.015)view.copy(enemy.pos).sub(g.p).transformDirection(camera.matrixWorldInverse)
 return view.x>=0?'← 왼쪽 회피':'오른쪽 회피 →'
}

export function drawEscapeEnemies(g,ctx,camera,W,H,testBar=false){
 if(g.mission!=='escape'||g.state!=='run'||g.minimal||g.result||g.impact||g.wreck||
    !g.surveyStarted||!g.escapeEnemies?.length||W<220||H<200)return
 let boss=null,threat=null
 ctx.save()
 ctx.textAlign='center'
 ctx.textBaseline='middle'
 ctx.lineCap='round'
 ctx.font='bold 12px sans-serif'
 ctx.shadowColor='#09111d'
 ctx.shadowBlur=3
 for(const enemy of g.escapeEnemies){
  if(!enemy.active||enemy.destroyed)continue
  const large=enemy.kind==='sky'||enemy.kind==='space'
  if(large)boss=enemy
  if(enemy.warning>0&&(!threat||enemy.warning>threat.warning))threat=enemy

  view.copy(enemy.pos).applyMatrix4(camera.matrixWorldInverse)
  if(view.z>=-camera.near)continue
  const radius=H*.5*camera.projectionMatrix.elements[5]*enemy.rad/(-view.z)
  view.applyMatrix4(camera.projectionMatrix)
  if(view.z>1||Math.abs(view.x)>.96||Math.abs(view.y)>.91)continue
  const x=(1+view.x)*W*.5,y=(1-view.y)*H*.5
  const target=enemy===g.escapeTarget
  const r=clamp(radius+5,target?23:11,large?56:31)
  const tint=enemy.hurt>0?ivory:enemy.warning>0?danger:target?lock:'#ffc580'
  ctx.strokeStyle=ctx.fillStyle=tint
  ctx.lineWidth=target||large?2:1.5
  // raceHUD already draws the square and K / reload prompt on its locked target.
  if(!target){
   ctx.beginPath()
   for(const side of [-1,1]){
    ctx.moveTo(x+side*r,y-4)
    ctx.lineTo(x+side*(r+4),y)
    ctx.lineTo(x+side*r,y+4)
   }
   ctx.stroke()
  }
  if(enemy.warning>0){
   ctx.beginPath()
   ctx.arc(x,y,r,-Math.PI/2,Math.PI*(2*enemy.warning-.5))
   ctx.stroke()
  }
  if(target&&y+r+20<H-(g.cockpit?100:55)){
   ctx.fillText(enemy.name,x,y+r+11)
  }
 }
 if(boss||threat){
  // Leave room for the sector readout and the navigation alert underneath.
  const portrait=W<430&&H>420
  const width=portrait?Math.min(W-32,228):clamp(W-300,124,248)
  const x=W*.5,top=testBar && W>720 ? 56 : 7,bar=width-22
  const height=(boss?31:0)+(threat?21:0)
  ctx.fillStyle='#0c151fea'
  ctx.beginPath()
  ctx.roundRect(x-width/2,top,width,height,8)
  ctx.fill()
  if(boss){
   const hp=clamp(boss.hp/boss.maxHp,0,1)
   ctx.fillStyle=ivory
   ctx.fillText(boss.name+'   '+Math.ceil(hp*100)+'%',x,top+12,bar)
   ctx.fillStyle='#513c40'
   ctx.fillRect(x-bar/2,top+22,bar,4)
   ctx.fillStyle=boss.hurt>0?ivory:boss.kind==='space'?'#dfacff':danger
   ctx.fillRect(x-bar/2,top+22,bar*hp,4)
  }
  if(threat){
   ctx.fillStyle=danger
   const source=threat===boss||width<162?'':threat.name+'  ·  '
   ctx.fillText(source+evade(g,threat,camera),x,top+height-10,bar)
  }
 }
 ctx.restore()
}
