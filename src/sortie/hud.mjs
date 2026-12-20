import {Vector3} from 'three'
import {route} from './route.mjs'
import {drawReentry} from './reentry.mjs'
import {drawWarning} from './warning.mjs'
import {drawArmory} from './armory-hud.mjs'
const white='#ffffff',cyan='#65fff3',amber='#ffad50',red='#ff657a',dim='#d1dcea',ink='#06111e'
const {PI,min,max,sin,ceil,floor}=Math
const weapons=['펄스 연사','확산탄','유도탄','관통 레이저']
const barriers={ice:'빙결',reflect:'반사',pulse:'펄스'}
const pad=v=>String(v).padStart(2,'0')
const clock=t=>pad(floor(t/60))+':'+pad(floor(t%60))
const score=n=>n.toLocaleString('en-US')
export function createHUD(root,g,camera){
  const cv=document.createElement('canvas')
  root.append(cv)
  const ctx=cv.getContext('2d')
  const pt=new Vector3()
  let w,h,m,cx,cy,thin,drawnMode
  const buttons=[]
  function button(key,name,x,y,width,height=64,accent=white,fill='#07192ee5'){
    buttons.push({key,x,y,width,height})
    box(x,y,width,height,fill)
    box(x,y,width,2,accent)
    text(name,x+width/2,y+height/2,18,accent,'center',800,width-10)
  }
  function actionAt(e){
    if(g.mode!==drawnMode)return null
    const bounds=cv.getBoundingClientRect()
    const px=(e.clientX-bounds.left)*w/bounds.width,py=(e.clientY-bounds.top)*h/bounds.height
    for(const b of buttons){
      if(px>=b.x&&px<=b.x+b.width&&py>=b.y&&py<=b.y+b.height)return b.key
    }
    if(g.mode==='play'){
      if(g.touch&&e.pointerType==='touch'&&px<cx)return 'stick'
      return g.chapter===7?null:'Mouse0'
    }
    return null
  }
  function box(x,y,l,d,color){
    ctx.fillStyle=color
    ctx.fillRect(x,y,l,d)
  }
  function text(s,x,y,size,color=white,align='left',weight=700,width=w,italic=false){
    ctx.textAlign=align
    ctx.textBaseline='middle'
    ctx.fillStyle=color
    ctx.font=(italic?'italic ':'')+weight+' '+size+'px Arial,"Malgun Gothic",sans-serif'
    ctx.fillText(s,x,y,width)
  }
  function fade(x,y,x2,y2,a,b){
    const f=ctx.createLinearGradient(x,y,x2,y2)
    f.addColorStop(0,a);f.addColorStop(1,b)
    return f
  }
  function bar(x,y,length,f,color,height=5,segments=1){
    box(x,y,length,height,'#dbe6ff40')
    box(x,y,max(0,min(1,f))*length,height,color)
    for(let i=1;i<segments;i++)box(x+i*length/segments-1,y,2,height,ink)
  }
  function ring(x,y,r,color,width=1.8,a=0,b=PI*2){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath()
    ctx.arc(x,y,r,a,b);ctx.stroke()
  }
  function label(s,x,y,color=white){
    const l=min(w-24,s.length*13+32)
    box(x-l/2,y-14,l,28,'#04111ed6')
    box(x-l/2,y-14,3,28,color)
    text(s,x,y,14,color,'center',700,l-15)
  }
  function title(time){
    const stacked=w<h||w<760
    const compact=stacked&&h<550
    const x=w*.068,y=compact?min(h*.37,h-260):stacked?min(h*.29,285):min(h*.41,h-284)
    box(0,0,w,h,fade(0,0,thin?0:w,thin?h:0,'#03101ff5','#03101f00'))
    box(0,h-185,w,185,fade(0,h,0,h-185,'#020b16ea','#020b1600'))
    box(x,40,32,5,amber)
    text('S T A R F A L L     /     0 8',x+45,43,16)
    button('Escape','복귀',w-x-92,16,92,60)
    if(y>157)text('M A R S    /    E S C A P E',x,y-85,15,amber)
    text('BREAKOUT',x-6,y-20,100,white,'left',1000,w*(stacked?.86:.5),true)
    text('화성 돌파전',x,y+50,34,white)
    const width=compact?w-x*2:min(stacked?w-x*2:w*.44,435),row=h-97
    // Short windows need one shared row. Keep the launch and ship hit areas disjoint.
    const selector=compact?min(318,width*.54):318
    const launchY=compact?row-80:min(y+95,row-100)
    button('Enter',g.touch?'출격하기   ↗':'출격하기     ENTER  ↗',x,launchY,compact?min(225,width-selector-12):225,66,ink,amber)
    const selX=compact?w-x-selector/2:stacked?cx:w*.74,selY=compact?launchY:stacked?row-112:row-16
    if(g.selectable){
      button('ArrowLeft','◀',selX-selector/2,selY,65,64,cyan)
      button('ArrowRight','▶',selX+selector/2-65,selY,65,64,cyan)
    }
    text(g.shipName,selX,selY+32,22,white,'center',800,selector-138)
    for(const [i,name] of ['여왕전','소행성대','붕괴 핵','재진입'].entries()){
      button('Digit'+(i+2),(g.touch?'':i+2+'   ')+name,x+i*width/4,row,width/4-6,64,cyan)
    }
    if(!stacked&&!g.touch)text('WASD 이동   SPACE 연사   K 유도탄   B 정비   V 방어 전환',selX,selY-26,14,white,'center',700,w*.38)
  }
  function touchPad(compact){
    const sx=110,sy=h-117
    ctx.fillStyle='#081426b8'
    ctx.beginPath();ctx.arc(sx,sy,82,0,2*PI);ctx.fill()
    ring(sx,sy,82,'#98d7f392',2)
    for(let i=0;i<4;i++){
      const a=i*PI/2
      ring(sx,sy,72,cyan,4,a-.14,a+.14)
    }
    const dx=g.stick?.dx??0,dy=g.stick?.dy??0
    ctx.fillStyle='#75eeeaad'
    ctx.beginPath();ctx.arc(sx+dx*46,sy+dy*46,29,0,2*PI);ctx.fill()
    if(g.chapter===7){
      button('KeyP','정지',w-156,h-168,134)
      button('ShiftLeft',g.dashCd?'대시 '+g.dashCd.toFixed(1):'대시',w-156,h-94,134,70,g.dashCd?dim:cyan)
      return
    }
    button('KeyB',g.available?'정비 +'+g.available:'정비',18,h-261,88,56,g.available?cyan:amber)
    button('KeyV',barriers[g.barrier],112,h-261,88,56,cyan)
    const x=w-208,y=h-232
    button('KeyP','정지',x,y,91)
    button('KeyE','무기',x+98,y,91)
    button('ShiftLeft','대시',x,y+70,91,64,g.dashCd?dim:cyan)
    button('KeyX',compact?'노바 '+(g.flux===100?'준비':floor(g.flux)+'%'):'노바',x+98,y+70,91,64,g.flux===100?cyan:dim)
    button('KeyK','유도탄',x,y+140,91,70,g.ship.ammo?amber:dim)
    button('Mouse0','연사',x+98,y+140,91,70,ink,amber)
  }
  function project(p){
    pt.set(p.x,p.y,p.z).project(camera)
    return [(1+pt.x)*cx,(1-pt.y)*cy]
  }
  function aim(){
    ctx.save()
    ctx.shadowColor='#001222'
    ctx.shadowBlur=4
    for(const o of g.enemies){
      const [x,y]=project(o)
      if(o.kind==='exit'||o.kind==='gate'){
        const pass=Math.hypot((g.ship.x-o.x)/o.radius,(g.ship.y-o.y)/(o.kind==='exit'?3.6:3.2))<1
        text(pass?'▼   정렬 완료':'◇   통과',x,y-34,14,pass?cyan:white,'center')
      }
      if(o.armored||['pod','sentry','ace'].includes(o.kind)){
        const py=project({...o,y:o.y+o.radius+.58})[1]
        bar(x-20,py,40,o.hp/o.max,o.flash?white:o.armored?red:amber,3,4)
      }
      if(o===g.lock&&g.ship.ammo>0){
        const r=max(21,project({...o,x:o.x+o.radius})[0]-x+5)
        for(let i=0;i<4;i++){
          const a=PI/2*i+PI*.25
          ring(x,y,r,amber,2,a-.29,a+.29)
        }
        if(!g.touch)text('K',x+r+8,y-3,12,amber,'center',900)
      }
      if(o.z>-17 && o.vz>0 && o.hp>0 && Math.hypot(o.x-g.ship.x,o.y-g.ship.y)<o.radius+1.4)
        ring(x,y,24+o.radius*3,red,2)
    }
    const p=g.ship
    const [x,y]=project(g.target&&!g.target.dead?g.target:{x:p.x,y:p.y,z:-40})
    const r=g.target?12:17,col=g.comboHit?white:g.target?amber:cyan
    ctx.translate(x,y)
    for(let i=0;i<4;i++){
      ctx.rotate(PI*.5)
      ring(0,0,r,col,1.7,.26,1.32)
      box(r-3,-1,g.comboHit?14:9,2,col)
    }
    box(-1.7,-1.7,3.4,3.4,white)
    ctx.restore()
  }
  function descentPanel(){
    const s=g.reentry,need=max(0,3-(s?.passed??0)),hot=s?.heat>=70
    const done=s&&!s.target,accent=hot?red:s?.aligned||done?cyan:amber
    const advice=done?'착수 준비':hot?'과열 주의 · 대시를 멈추고 고리 안에서 냉각':
      s?.aligned?'고리 안에서 위치 유지 · 통과 시 열 15 감소':'고리 중앙으로 이동 · 대시 시 열 상승'
    const goal=need?'통과 목표까지 '+need+'개':'통과 목표 달성'
    const dash=g.dashCd?'대시 대기 '+g.dashCd.toFixed(1)+'초':'대시 준비'
    // Keep the guidance clear of both thumb controls and the approach line.
    const narrow=g.touch&&w<810
    if(narrow&&h<720){
      box(m,h-24,w-2*m,24,'#061323e8')
      text(advice+'  ·  '+goal,cx,h-12,15,accent,'center',800,w-2*m-10)
      return
    }
    const width=min(560,g.touch&&!narrow?w-418:w-2*m),top=narrow?164:h-110
    box(cx-width/2,top,width,75,'#061323d9')
    box(cx-width/2,top,width,2,accent)
    text(advice,cx,top+26,18,accent,'center',800,width-20)
    text(goal+'     /     '+dash,cx,top+55,15,white,'center',700,width-20)
  }
  function flight(){
    if(g.hit){
      const fade=ctx.createRadialGradient(cx,cy,h*.24,cx,cy,max(h,w)*.6)
      fade.addColorStop(0,g.hitColor+'00');fade.addColorStop(1,g.hitColor+'a0')
      ctx.globalAlpha=min(1,g.hit*3)
      box(0,0,w,h,fade)
      ctx.globalAlpha=1
    }
    box(0,0,w,140,fade(0,0,0,140,'#02091afb','#02091a00'))
    box(0,h-144,w,144,fade(0,h,0,h-144,'#02091af5','#02091a00'))
    const r=w-m,part=g.chapter
    const [name,duration,tip]=route[part]
    const compact=g.touch&&w<800&&h<690
    text(pad(part+1)+'  /  '+pad(route.length),m,compact?24:28,14,amber)
    text(name,m,compact?49:55,22,white,'left',800,thin?cx-m-3:206)
    text(score(g.points),r,compact?24:32,30,white,'right',900)
    text(part===7?clock(ceil(max(0,duration-g.t)))+' 남음':'×'+g.mult+'   COMBO',r,compact?49:59,14,part!==7&&g.mult===8?amber:cyan,'right')
    const length=thin?w-2*m:min(460,w*.42),y=compact?73:thin?95:31
    if(g.boss){
      const q=part===3
      const count=g.enemies.filter(o=>o.kind==='pod')
      const hp=q?(g.boss.hp+count.reduce((sum,o)=>sum+o.hp,0))/136:g.boss.hp/g.boss.max
      const title=q?['','날개 동력핵   × '+count.length,g.boss.blocked?'회전 방패   /   대기':'방패 개방   /   집중 사격','핵 노출   /   최종 공격'][g.phase]:
        g.phase===1?'붕괴 핵 파괴':'초록 틈으로 탈출'
      text(title,cx-length/2,y,16,q&&g.phase===2&&!g.boss.blocked?cyan:white,'left',700,length-65)
      text(q?ceil(hp*100)+'%':clock(ceil(max(0,45-g.t))),cx+length/2,y,17,!q&&g.t>35?red:amber,'right')
      bar(cx-length/2,y+16,length,hp,red,6,q?3:1)
    }else if(!thin){
      bar(cx-length/2,y,length,g.t/duration,cyan,3)
      text(clock(g.elapsed),cx,y+22,14,dim,'center')
    }
    const loot=part!==7&&g.lootText&&g.t<g.lootUntil&&g.t>=g.noteUntil
    const msg=g.t<g.noteUntil?g.note:loot?g.lootText:g.t<3.25&&!g.boss?tip:''
    if(part===7){
      if(msg)label(msg,cx,91,amber)
      drawReentry(ctx,g,w,h)
      descentPanel()
      if(g.touch)touchPad(compact)
      else text('WASD  이동    SHIFT  대시    P  정지    M  '+(g.muted?'소리 켜기':'음소거')+'    ESC  복귀',cx,h-24,14,dim,'center',600,w-2*m)
      return
    }
    const narrow=g.touch&&w<800,above=narrow&&h<1150
    const split=g.touch&&w>=800&&w<1040
    const edge=g.touch&&!narrow?224:m,right=w-edge
    const b=above?(g.boss?(compact?108:139):96):narrow?h-309:split?h-118:h-84
    const detail=b+(compact?31:36)
    const l=min(210,(w-edge*2-(thin||narrow||split?26:220))/2)
    const msgY=compact?b+56:above?b+123:thin?(g.boss?144:101):94
    if(above){
      const top=b-(compact?12:20)
      box(0,top,w,124,fade(0,top,0,b+104,'#04111ecc','#04111e00'))
    }
    text('선체   '+ceil(max(0,min(8,g.hp))*12.5)+'%',edge,b,16,g.hp<3?red:white,'left',700,l*.6)
    if(!g.touch)text(g.available?'B 정비 +'+g.available:'B 정비',edge+l,b,15,g.available?cyan:amber,'right',800,l*.37)
    bar(edge,b+13,l,g.hp/8,g.hp<3?red:cyan,6,8)
    text((g.touch?'':'V  ')+barriers[g.barrier]+' 방어막 '+g.ship.shield,edge,detail,14,cyan,'left',700,l*.62)
    text(g.dashCd?'대시  '+g.dashCd.toFixed(1):'대시 준비',edge+l,detail,13,dim,'right',700,l*.35)
    const laser=g.weapon===3,low=laser&&g.energy<24
    text((g.touch?'':(g.weapon+1)+'   ')+weapons[g.weapon]+(low?' · 충전 중':''),right,b,17,
      low?red:laser?'#d8bfff':white,'right',700,l)
    bar(right-l,b+13,l,g.energy/100,low?red:amber,6,10)
    if(laser)box(right-l*.76-1,b+11,2,10,white)
    const energy=low?'에너지 '+floor(g.energy)+' / 24':'에너지  '+floor(g.energy)
    text(g.weapon===2&&!g.ship.ammo?(g.touch?'무기 전환':'1 · 2 전환'):energy,right-l,detail,13,low?red:amber,'left',700,l*.57)
    text((g.touch?'유도탄':'K')+'   × '+g.ship.ammo,right,detail,14,g.lock&&g.ship.ammo?amber:white,'right',700,l*.41)
    const nova=g.nova>0||g.flux>=100
    const paint=nova?cyan:'#a6bdff'
    const xbar=cx, ybar=above||split?b+79:thin||narrow?b-55:b+12,span=thin?134:182
    // The charge lives on the button on short screens. A collision alert takes
    // precedence over a tip so neither covers the reticle or the touch controls.
    if(!compact){
      box(xbar-span/2-8,ybar-20,span+16,43,'#091328ae')
      text((g.touch?'':'X    ')+(nova?'노바 캐논   ◆':'노바    '+floor(g.flux)+'%'),xbar,ybar-4,15,paint,'center',850)
      bar(xbar-span/2,ybar+11,span,g.nova?g.nova/1.15:g.flux/100,paint,5,5)
    }
    const alert=drawWarning(ctx,g,w,h,compact?msgY:above?msgY+36:undefined)
    if(msg&&(!compact||!alert))label(g.touch?msg.replace('Space 연사','연사 버튼 누르기').replace('K 유도탄','유도탄'):msg,cx,msgY,loot?cyan:g.t<g.noteUntil?amber:white)
    if(g.skim&&(!compact||(!msg&&!alert)))text('GRAZE    +45 × '+g.mult,cx,compact?msgY:ybar-36,17,cyan,'center',900)
    if(g.touch)touchPad(compact)
    else if(thin){
      text('WASD 이동   SPACE 발사   1~4 무기   K 유도탄   SHIFT 대시',cx,h-28,14,dim,'center',600,w-2*m)
      text('B 정비   V 방어 전환   X 노바   P 정지   M '+(g.muted?'소리 켜기':'음소거')+'   ESC 복귀',cx,h-11,14,dim,'center',600,w-2*m)
    }
    else text('WASD 이동   SPACE 발사   Q E / 1~3 무기   4 레이저'+(g.ship.modules.missile?'':' 잠김')+'   K 유도탄   X 노바   SHIFT 대시   V 방어 전환   B 정비   P 정지   M '+(g.muted?'소리 켜기':'음소거')+'     ESC  복귀',cx,h-17,13,dim,'center',600,w-2*m)
  }
  function card(){
    const {mode,clock:t}=g
    if(mode==='ending'||mode==='victory'){
      box(0,h-165,w,165,fade(0,h,0,h-165,'#040c1bed','#040c1b00'))
      text(mode==='victory'?'여왕 격파':t<4?'지구 진입':'착수 성공',cx,h-77,29,white,'center')
      return
    }
    const lost=mode==='lost',paused=mode==='paused',service=mode==='service'
    const color=lost?red:amber
    const title=paused?'일시정지':lost?g.reason:service?'궤도 정비  /  '+ceil(9-t)+'초':'지구 귀환 성공'
    box(0,0,w,h,'#030d1aa8')
    const l=min(w-28,550)
    box(cx-l/2,cy-125,l,250,'#060e1bee')
    box(cx-l/2,cy-125,l,3,color)
    text(title,cx,cy-73,29,color,'center',800,l-20)
    text(score(g.points)+'점      격파  '+g.kills+'      비행  '+clock(g.elapsed),cx,cy-19,17,white,'center',600,l-22)
    const half=l/2-18
    if(service){
      button('Digit1','1  수리 · 300점',cx-half-4,cy,half,56,g.points>=300?cyan:dim)
      button('Digit2','2  강화 · 300점',cx+4,cy,half,56,g.points>=300?cyan:dim)
    }else if(paused)button('KeyM',g.muted?'소리 켜기':'음소거',cx-half,cy,half*2,56)
    else text((g.practice?'구간 연습':'전체 비행')+'    /    재시도  '+g.retries,cx,cy+20,15,dim,'center')
    button(paused?'KeyP':'Enter',(g.touch?'':paused?'P   ':'ENTER   ')+(paused?'이어하기':service?'건너뛰기':lost?'구간 재시작':'다시 출격'),cx-half-4,cy+62,half,60,ink,amber)
    button('Escape',g.touch?'복귀':'ESC   복귀',cx+4,cy+62,half,60)
  }
  function draw(time){
    buttons.length=0
    drawnMode=g.mode
    const ww=root.clientWidth,hh=root.clientHeight
    const d=min(devicePixelRatio,1.75),scale=max(.68,min(ww/1260,hh/755,1.65))
    if(cv.width!==Math.round(ww*d)||cv.height!==Math.round(hh*d)){
      cv.width=Math.round(ww*d);cv.height=Math.round(hh*d)
    }
    w=ww/scale;h=hh/scale;cx=w/2;cy=h/2
    thin=w<860||ww<hh;m=thin?19:34
    ctx.setTransform(cv.width/w,0,0,cv.height/h,0,0)
    ctx.clearRect(0,0,w,h)
    if(g.mode==='ready')title(time)
    else if(g.mode==='armory')drawArmory(ctx,g,w,h,buttons)
    else if(g.mode==='play'){if(g.chapter!==7)aim();flight()}
    else card()
  }
  return {draw,actionAt,dispose:()=>cv.remove()}
}
