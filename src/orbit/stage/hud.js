import {ENERGY_CAP} from './capacity.js';
import { MathUtils, Vector3 } from 'three'
import { arrivalCaption } from '../homecoming.js'
import { stage1 } from './stage1.js'
import { stage2 } from './stage2.js'

const cyan='#61fff1', white='#f5fdff', dim='#adc4d2', amber='#ffce78', pink='#ff779b'
const glass='rgba(5,16,29,.83)', track='rgba(196,234,255,.20)'
const routes=[null,stage1.sections,stage2.sections]
const touchTips=[null,
  ['스타 코어 신호 송출 중 · 드래그로 이동 · 발사를 길게 눌러 연사',
   '기울어진 기둥을 피하세요 · 무기 버튼으로 확산탄 선택',
   '추격하는 중장 개체를 조준하세요 · 무기 버튼으로 유도 미사일 선택'],
  ['큰 암석은 두 번 갈라집니다 · 초록 고리 통과 시 배율 상승']
]
const names=['','군락 돌파전','소행성대']
const weapons=['기본 연사','확산탄','유도 미사일']
const {min,max,PI,ceil,floor}=Math
const {clamp}=MathUtils
const pad=n=>String(n).padStart(2,'0')
const clock=t=>pad(floor(t/60))+':'+pad(floor(t%60))
const score=n=>Math.round(n).toLocaleString('ko-KR')

export function createHUD(root,g,view) {
  const canvas=document.createElement('canvas')
  canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none'
  root.append(canvas)
  const c=canvas.getContext('2d')
  const p=new Vector3(), aim=new Vector3()
  let w,h,sceneH,mid,margin,compact,short,touch
  let tipWeapon=-1,tipStage=0,tipUntil=0
  let impact,tracked,passed=-1,lastTime=-1
  const ray=new Vector3()
  function weaponTip(i){
    if(i===0)return '기본 연사는 탄약도 에너지도 안 써요. '+(touch?'정면에 맞춰 쏴요!':'적에게 마우스를 대고 쏴요!')
    if(i===1)return '확산탄은 에너지 10으로 '+(g.pod?3:5)+'발을 퍼뜨려요. 무리를 노려요!'
    return g.ammo?'유도 미사일은 앞쪽 표적을 따라가요. 단단한 적에게 써요!':
      '미사일을 다 썼어요. 기본 연사로 바꿔요!'
  }
  function resize(){
    const width=root.clientWidth||innerWidth, height=root.clientHeight||innerHeight
    const ratio=min(devicePixelRatio,2)
    const scale=clamp(min(width/1320,height/760),.85,1.5)
    if (canvas.width!==Math.round(width*ratio) || canvas.height!==Math.round(height*ratio)) {
      canvas.width=Math.round(width*ratio)
      canvas.height=Math.round(height*ratio)
    }
    w=width/scale
    // The camera projects onto the whole canvas, including the area behind
    // the touch bar. Only the instrument and dialog layout has an inset.
    sceneH=height/scale
    touch=g.touchControls===true||g.touchHeight>0
    const inset=touch ? clamp(g.touchHeight??50,0,height) : 0
    h=(height-inset)/scale
    mid=w/2
    compact=w<760
    short=h<530
    margin=compact||short ? 13 : 28
    c.setTransform(canvas.width/w,0,0,canvas.height/sceneH,0,0)
    c.clearRect(0,0,w,sceneH)
    c.textBaseline='middle'
    c.lineJoin='round'
  }
  function text(value,x,y,size,color=white,align='left',limit=w,weight=700) {
    c.font=weight+' '+size+'px Arial, "Malgun Gothic", sans-serif'
    c.fillStyle=color
    c.textAlign=align
    c.fillText(value,x,y,limit)
  }
  function rect(x,y,width,height,color) {
    c.fillStyle=color
    c.fillRect(x,y,width,height)
  }
  function line(x,y,x2,y2,color,width=1) {
    c.beginPath()
    c.moveTo(x,y)
    c.lineTo(x2,y2)
    c.strokeStyle=color
    c.lineWidth=width
    c.stroke()
  }
  function bar(x,y,len,height,ratio,color,count=1) {
    rect(x,y,len,height,track)
    rect(x,y,len*clamp(ratio,0,1),height,color)
    for(let i=1;i<count;i++) rect(x+len*i/count-1,y,2,height,glass)
  }
  function fade(x,y,toX,toY,opacity) {
    const grad=c.createLinearGradient(x,y,toX,toY)
    grad.addColorStop(0,'rgba(3,10,23,'+opacity+')')
    grad.addColorStop(1,'rgba(3,10,23,0)')
    return grad
  }
  function timeline(sections,y) {
    const current=max(0,sections.findLastIndex(s=>s.at<=g.t))
    const x=mid-min(236,(w-494)/2), gap=(w-x*2)/(sections.length-1)
    const a=sections[current], b=sections[current+1]
    const f=b ? clamp((g.t-a.at)/(b.at-a.at),0,1) : 0
    line(x,y,w-x,y,track,2)
    line(x,y,x+gap*(current+f),y,cyan,2)
    sections.forEach((s,i)=>{
      const active=i===current, col=i<=current?cyan:dim
      const dx=x+gap*i
      c.save()
      c.translate(dx,y)
      c.rotate(PI/4)
      rect(-4,-4,8,8,i<=current?cyan:glass)
      c.strokeStyle=col
      c.strokeRect(-4,-4,8,8)
      if (active) c.strokeRect(-7,-7,14,14)
      c.restore()
      text(s.name,dx,y+22,13,active?white:dim,'center',gap-8)
    })
  }
  function bossPanel(y) {
    const boss=g.boss
    const length=min(476,w-(compact?2*margin:416)), x=mid-length/2
    const timed=Number.isFinite(boss.remaining)
    const hp=clamp(boss.hp/boss.maxHp,0,1)
    const danger=timed && boss.remaining<10
    text(boss.name,x,y,15,white,'left',length-82)
    text(timed?clock(ceil(boss.remaining)):ceil(hp*100)+'%',x+length,y,17,danger?pink:amber,'right')
    bar(x,y+12,length,5,hp,pink)
    text(boss.hint,mid,y+33,14,white,'center',length)
  }
  function header() {
    const y=short?19:29, right=w-margin
    const depth=compact&&g.boss?150:short?85:116
    rect(0,0,w,depth,fade(0,0,0,depth,.97))
    const small=compact||short
    const titleX=margin+(small?34:51)
    text(pad(g.stage),margin,y,small?19:28,cyan)
    line(titleX-15,y+11,titleX-8,y-11,cyan,1.5)
    text(names[g.stage],titleX,y,small?18:23,white,'left',mid-titleX-5)
    const section=g.section?.name||''
    text(clock(g.t)+(compact?'  ·  '+section:''),margin,y+23,13,dim,'left',mid-margin-5)
    const points=score(g.score)
    const size=small?21:29
    text(points,right,y,size,white,'right',mid*.52)
    const labelWidth=min(mid*.52,c.measureText(points).width)
    const sx=right-labelWidth-13
    text('×'+g.mult,sx,y,small?18:24,g.mult===8?amber:cyan,'right',max(32,sx-mid))
    text('점수',right,y+23,12,dim,'right')
    if(g.boss) bossPanel(compact ? y+48 : y-3)
    else if(!compact) timeline(routes[g.stage],y)
    return g.boss&&compact ? y+117 : y+57
  }

  function resources() {
    const hull=clamp(1-g.damage.hull,0,1)
    const low=hull<=.3, right=w-margin
    const small=compact||short
    const len=min(219,mid-margin-11)
    const y=h-(touch?52:small?73:82)
    const x=right-len
    rect(0,y-61,w,h-y+61,fade(0,h,0,y-61,.97))
    text('선체',margin,y,14,dim)
    text(ceil(hull*100)+'%',margin+len,y,19,low?pink:white,'right')
    bar(margin,y+13,len,6,hull,low?pink:cyan,10)
    const dash=g.damage.engine>=.75?'불가':g.dashCd>0?g.dashCd.toFixed(1)+'초':'준비'
    text('방어막  '+g.shields,margin,y+35,14,g.shields?cyan:dim)
    text('대시  '+dash,margin+len,y+35,13,dash==='준비'?white:amber,'right')

    const ammo=g.weapon===2?' ×'+g.ammo:g.weapon===1?(g.pod?' · 3발':' · 5발'):''
    const slot=touch?'':(g.weapon+1)+'  '
    text(slot+weapons[g.weapon]+ammo,right,y,small?15:18,
      g.weapon===2&&!g.ammo?pink:white,'right',len)
    bar(x,y+13,len,6,g.energy/ENERGY_CAP,amber,12)
    text('에너지 '+floor(g.energy)+'/'+ENERGY_CAP,x,y+35,14,amber,'left',len*.58)
    text('미사일 '+g.ammo,right,y+35,13,white,'right',len*.4)
    const loss=[]
    if (g.damage.left>=.75||g.damage.right>=.75) loss.push('날개 파손')
    if (g.damage.engine>=.75) loss.push('엔진 고장')
    if (g.pod) loss.push('포드 파손')
    if(loss.length) text(loss.join('  ·  '),margin,y-24,13,pink,'left',len)
    if(touch){
      if(x-mid>=70&&!g.warning?.edge)text('드래그로 이동',mid,y+29,14,dim,'center',126)
      return
    }
    const controls=compact ? 'WASD 이동   마우스 조준   좌클릭 발사   Q/E 무기   Shift 대시   P 정지   Esc 나가기'
      : 'WASD / 방향키  이동      마우스 조준   Space / 좌클릭 발사      Q E / 1 2 3  무기      Shift  대시      P  일시정지      Esc  나가기'
    text(controls,mid,h-(small?14:20),small?12:13,dim,'center',w-2*margin,600)
  }
  function alertEdge(edge) {
    c.save()
    if(edge==='bottom') {
      c.translate(0,touch&&w<570?h-56:h)
      c.rotate(-PI/2)
    } else if(edge==='right') {
      c.translate(w,0)
      c.scale(-1,1)
    }
    const len=edge==='bottom'?w:h
    const a=.65*clamp(g.warning.left/.2,0,1)
    const grad=c.createLinearGradient(0,0,74,0)
    grad.addColorStop(0,'rgba(255,75,49,'+a+')')
    grad.addColorStop(1,'rgba(255,75,49,0)')
    rect(0,0,74,len,grad)
    for(let j=-1;j<=1;j++) {
      const y=len/2+30*j
      line(9,y-10,20,y,amber,3)
      line(9,y+10,20,y,amber,3)
    }
    c.restore()
  }
  function notice(y) {
    const warning=g.warning?.left>0 ? g.warning : null
    if (warning?.edge) alertEdge(warning.edge)
    const intro=g.section && g.t-g.section.at<5 && !g.boss
    const tip=intro&&touch&&touchTips[g.stage]?.[routes[g.stage].indexOf(g.section)]
    // Share the notice slot. Start the hint only once the route cue clears.
    if(tipStage!==g.stage||tipWeapon!==g.weapon||g.t<tipUntil-2.7){
      tipStage=g.stage
      tipWeapon=g.weapon
      tipUntil=0
    }
    const clear=!warning&&!intro&&!g.paused&&!g.boss
    if(clear&&!tipUntil)tipUntil=g.t+2.7
    const title=warning?.text||tip||(intro?g.section.hint:
      clear&&g.t<tipUntil?'LUMI   '+weaponTip(g.weapon):'')
    if (!title) return
    c.font='700 15px Arial, "Malgun Gothic", sans-serif'
    const len=min(w-2*margin,c.measureText(title).width+42)
    const color=warning?amber:cyan
    rect(mid-len/2,y-14,len,29,glass)
    rect(mid-len/2,y-14,3,29,color)
    rect(mid+len/2-3,y-14,3,29,color)
    text(title,mid,y+1,15,warning?amber:white,'center',len-21)
  }

  function incoming(top){
    const t=g.time, f=g.feedback, shot=g.incoming, cam=view.camera
    if(t<lastTime){tracked=impact=null;passed=-1}
    lastTime=t
    if(f&&f.type!=='hit')impact=f
    // Remember only a shot that actually threatened the hull. A change of
    // nearest target is not itself a dodge.
    if(shot?.danger&&tracked?.id!==shot.id)tracked={id:shot.id}
    if(tracked&&shot?.id===tracked.id){
      tracked.at=t+shot.eta
      tracked.clear=!shot.danger&&!shot.warning&&shot.eta<.12
    }
    if(tracked&&t>=tracked.at){
      if(tracked.clear&&t-(impact?.time??-2)>.25)passed=t
      tracked=null
    }
    aim.copy(g.p).project(cam)
    const x=(1+aim.x)*mid,y=(1-aim.y)*sceneH/2
    p.copy(g.p);p.x+=1.34;p.project(cam)
    const r=Math.abs(p.x-aim.x)*mid
    const age=t-(impact?.time??-2)
    const urgent=shot?.danger, tone=urgent?pink:cyan
    c.save()
    c.shadowColor='#041224';c.shadowBlur=3
    c.beginPath();c.arc(x,y,r,0,2*PI)
    c.strokeStyle=shot?tone:'#b9fffb77';c.lineWidth=urgent?2.8:1.4;c.stroke()
    if(shot){
      p.copy(shot.pos).project(cam)
      const u=(1+p.x)*mid,v=(1-p.y)*sceneH/2
      const color=urgent?pink:amber
      c.beginPath();c.arc(u,v,7,0,2*PI);c.strokeStyle=color;c.lineWidth=2;c.stroke()
      line(u-4,v-4,u+4,v+4,color,2);line(u+4,v-4,u-4,v+4,color,2)
    }
    let label='',color=tone
    if(age>=0&&age<.78){
      const shield=impact.type==='shield'
      color=shield?cyan:pink
      label=shield?'방어막 −1':'선체 −'+Math.round(impact.loss*100)+'%'
      if(age<.38){
        p.copy(impact.normal).transformDirection(cam.matrixWorldInverse)
        const a=Math.hypot(p.x,p.y)<.04?-PI/2:Math.atan2(-p.y,p.x)
        c.globalAlpha=1-age/.38
        c.beginPath();c.arc(x,y,r+9,a-.76,a+.76)
        c.strokeStyle=color;c.lineWidth=6;c.stroke()
        c.globalAlpha=1
      }
    }else if(urgent)label=(shot.warning?'조준됨 ':'위험 ')+max(0,shot.eta).toFixed(1)+'초'
    else if(t-passed<.62)label='회피 성공'
    if(label){
      const cx=clamp(x,57,w-57),cy=clamp(y+r+22,top+31,h-(touch?84:124))
      rect(cx-51,cy-11,102,22,glass)
      text(label,cx,cy,14,color,'center',96)
    }
    c.restore()
  }

  function aimAndLabels(top) {
    let aligned=false
    const labels=[]
    const pointer=g.pointer
    if(pointer)ray.set(pointer.x,pointer.y,.5).unproject(view.camera).sub(view.camera.position).normalize()
    for (const o of g.objects) {
      if (o.dead || !o.model.visible) continue
      const pos=o.model.position
      if(pos.z<g.p.z && o.hp>0) {
        if(pointer&&ray.z<0)p.copy(view.camera.position).addScaledVector(ray,(pos.z-view.camera.position.z)/ray.z)
        else p.copy(g.p)
        p.z=pos.z
        if(o.contains?o.contains(p,.22):p.distanceToSquared(pos)<=(o.r+.22)**2) aligned=true
      }
      if (!o.dummy || !o.label) continue
      const label=o.label
      p.copy(pos)
      p.y+=o.r
      p.project(view.camera)
      if(Math.abs(p.x)>1 || Math.abs(p.z)>1) continue
      const x=clamp((1+p.x)*mid,64,w-64)
      const limit=h-(touch?98:125)
      let y=clamp((1-p.y)*sceneH*.5-17,top+29,limit)
      for(const [x0,y0] of labels) if(Math.abs(x-x0)<122 && Math.abs(y-y0)<24) y=y0+25
      if(touch&&(y>limit||y<top+29))continue
      labels.push([x,y])
      rect(x-56,y-10,112,20,glass)
      text(label,x,y,12,white,'center',105)
      if(o.maxHp>0) bar(x-56,y+9,112,3,o.hp/o.maxHp,pink)
    }
    aim.copy(g.p)
    aim.z-=40
    aim.project(view.camera)
    const x=(1+(pointer??aim).x)*mid, y=(1-(pointer??aim).y)*sceneH/2
    const tone=aligned?amber:cyan, r=aligned?14:18
    c.save()
    c.translate(x,y)
    c.shadowColor='#041224'
    c.shadowBlur=4
    for (let i=0; i<4; i++) {
      c.rotate(PI/2)
      c.beginPath()
      c.arc(0,0,r,.24,PI/2-.24)
      c.lineWidth=2
      c.strokeStyle=tone
      c.stroke()
      line(r-3,0,r+7,0,tone,2)
    }
    rect(-1.6,-1.6,3.2,3.2,white)
    if(g.feedback?.type==='hit'&&g.time-g.feedback.time<.16){
      for(const dx of [-1,1])for(const dy of [-1,1])
        line(dx*5,dy*5,dx*10,dy*10,white,2.6)
    }
    c.restore()
  }

  function intermission() {
    const phase=g.paused?'paused':g.phase
    if (phase==='ending') {
      const cue=arrivalCaption(g.phaseTime)
      rect(0,h-130,w,130,fade(0,h,0,h-130,.93))
      text(cue.info,mid,h-76,15,cyan,'center',w-2*margin)
      text(cue.who+'   “'+cue.text+'”',mid,h-40,compact?17:21,white,'center',w-2*margin)
      if(!touch)text('Esc  건너뛰기',w-margin,margin+10,13,white,'right')
      return
    }
    const summary='점수  '+score(g.score)+'     /     처치  '+g.kills+'     /     배율  ×'+g.mult
    if (phase==='victory') {
      if(g.phaseTime<2) return
      rect(0,h-210,w,210,fade(0,h,0,h-210,.95))
      const mars=g.stage===1
      text(mars?'여왕 핵 파괴':'지구 귀환 항로 확보',mid,h-104,31,cyan,'center',w-2*margin)
      const radio=mars?'도시를 포위했던 무리가 우리 신호를 따라왔어요.':'선장님, 화성 관제에서 응답이 왔어요!'
      text('LUMI  “'+radio+'”',mid,h-145,16,white,'center',w-2*margin)
      text(summary,mid,h-59,17,white,'center',w-2*margin)
      return
    }
    const service=phase==='service', lost=phase==='lost', paused=phase==='paused'
    const size=paused?min(h-12,touch?264:296):touch ? min(h-12,service?206:162) : service?246:207
    const y=(h-size)/2
    const len=min(w-2*margin,536), x=mid-len/2, accent=lost?pink:cyan
    rect(0,0,w,h,'rgba(2,9,19,.37)')
    rect(x,y,len,size,glass)
    line(x,y,x+len,y,accent,2)
    if(paused){
      const row=size/10
      text('일시정지  ·  '+names[g.stage]+'  /  '+g.section.name,mid,y+row,20,cyan,'center',len-28)
      text(touch?'드래그 이동 · 무기 버튼으로 전환 · 발사를 길게 눌러요':
        '마우스 조준 · 좌클릭 / Space 발사 · 1~3 / Q·E 전환 · K 유도탄',
        mid,y+row*2,14,white,'center',len-28)
      for(let i=0;i<3;i++)text((touch?'':(i+1)+'   ')+weaponTip(i),mid,y+row*(3.2+i),
        14,g.weapon===i?cyan:white,'center',len-28)
      text('에너지는 최대 120, 초당 9 회복해요. 얼음 혜성 본체를 깨면 40이 차요.',
        mid,y+row*6.3,14,amber,'center',len-28)
      text('기본 미사일 12발 · 십자 캡슐로 미사일 3발과 에너지 35를 채워요.',
        mid,y+row*7.2,14,amber,'center',len-28)
      text(g.upgraded?'무기 강화 완료 · 연사와 확산탄 위력 50% 증가 · 미사일 위력 9 → 13':
        g.stage===1?'구간 정비 때 300점으로 선체 수리 또는 무기 강화를 골라요.':'적탄의 × 표시가 기체 원 밖으로 벗어나게 피하세요.',
        mid,y+row*8.1,14,amber,'center',len-28)
      if(!touch)text('P  계속하기      Esc  나가기',mid,y+row*9.2,16,cyan,'center',len-30)
      return
    }
    const title=lost?'비행 실패':service?'궤도 정비  ·  '+ceil(max(0,9-g.phaseTime))+'초':'지구 귀환 완료'
    text(title,mid,y+45,29,accent,'center',len-32)
    const detail=lost?(g.reason||'선체 파손'):summary
    text(detail,mid,y+92,17,white,'center',len-32)
    if(touch){
      const tip=service?'수리는 기체 복구 · 강화는 무기 공격력 증가':
        lost?'재도전하면 현재 구간부터 다시 시작합니다':'복귀를 눌러 비행을 마치세요'
      text(tip,mid,y+130,15,cyan,'center',len-32)
      if(service)text(g.score>=300?'하나 선택 · 300점 사용':'정비에 300점이 필요합니다',mid,y+168,15,amber,'center',len-32)
      return
    }
    if (service) {
      text('1  선체 수리       2  무기 강화',mid,y+139,18,g.score>=300?white:dim,'center',len-24)
      text(g.score>=300?'한 가지 선택 · 300점 사용':'정비에 300점이 필요합니다',mid,y+170,14,amber,'center',len-24)
    }
    const action=lost?'Enter  구간 재시작      Esc  나가기':
      service?'Enter  건너뛰기':'Enter  복귀'
    text(action,mid,y+size-38,16,cyan,'center',len-30)
  }
  function render(){
    resize()
    if(g.phase==='play'&&!(touch&&g.paused)) {
      const top=header()
      incoming(top)
      resources()
      aimAndLabels(top)
      notice(top)
    }
    if(g.phase!=='play'||g.paused) intermission()
  }
  return { render,dispose:()=>canvas.remove() }
}
