import {kiteReadout} from './kite-effects.js'

const touch=globalThis.matchMedia?.('(pointer:coarse)')
const face='Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'

// Flight anchors already capture a flat guide record. Keep all timing on
// the simulation clock so a pause or a rewind also pauses or rewinds LUMI.
function choose(g,s,request){
  const t=g.time, gun=g.gun, mobile=touch?.matches
  const say=(id,text,rank=1,duration=2.6,delay=Number.MAX_SAFE_INTEGER)=>{
    if(t<s.until&&s.id===id)return true
    if(!request&&t<s['next_'+id])return false
    if(t<s.until&&s.rank>=rank&&(!request||s.rank>=3))return true
    if(rank===1&&!request&&t<s.quiet)return true
    s.id=id;s.text=text;s.rank=rank;s.until=t+duration
    s.quiet=s.until+1.15
    s['next_'+id]=t+delay
    return true
  }
  if(gun?.reward>0)s.supplied=t
  if(gun?.firing||gun?.confirm>0)s.fired=true
  if(g.keysDown&12||g.joystick?.x)s.turned=true

  // Give the flight computer exclusive space during an impact or a
  // collision alert. Never queue an obsolete instruction behind it.
  if(g.zoneWarning?.text||g.threat?.m||g.scar&&t-g.lastStrike<.95){
    s.until=t;s.quiet=t+.65
    return
  }
  if(!g.surveyStarted){
    say('launch',mobile?'가속으로 출발하고 제동으로 속도를 줄여요.':'선장님, W로 가속하고 S로 감속해요.',1,2.2)
    return
  }

  let enemy=null,attack=null
  for(const m of g.escapeEnemies||[]){
    if(!m.active||m.destroyed)continue
    enemy=m
    if(m.warning>0&&(!attack||m.warning>attack.warning))attack=m
  }
  // Release time-sensitive prompts as soon as their actions stop applying.
  if((s.id==='return'&&!g.offCourse)||(s.id==='heat'&&!gun?.locked)||
     (s.id==='weak'&&!attack?.weak)||(s.id?.startsWith('dodge')&&!attack)||
     (s.id==='special'&&(!g.ammo||!g.escapeTarget))||(s.id==='repair'&&!g.spares))s.until=t
  const shoot=mobile?'조준원이 붙으면 J 연사를 길게 눌러요!':'조준원이 붙으면 J나 좌클릭을 길게 눌러요!'
  if(g.offCourse){
    say('return',mobile?'방향 키를 놓고 조준을 길게 눌러요.':'조향을 놓고 G를 길게 눌러 항로를 맞춰요.',4,2,7)
    return
  }
  if(attack){
    const dodge=attack.kind==='sky'?
      (attack.attacks%2?'Space로 올라가요!':'Z로 내려가요!'):
      attack.kind==='space'?'Space로 오르거나 Z로 내려가요!':'W를 누른 채 A·D로 옆으로 피하세요!'
    if(attack.weak&&!gun?.locked&&attack.warning<.62&&
       say('weak','금색 마름모를 쏘면 공격을 끊을 수 있어요!',3,1.9,14))return
    if(!s.fired&&gun&&!gun.locked&&!attack.weak&&attack.warning<.6&&say('shoot',shoot,2))return
    say('dodge'+attack.kind,mobile?'화살표 방향으로 피하세요!':dodge,3,1.5,10)
    return
  }
  if(gun?.locked){
    say('heat','잠시 사격을 멈춰 기관포를 식혀요.',3,1.7,9)
    return
  }
  if(g.spares&&g.damage&&(g.damage.hull>.35||g.damage.engine>.45)&&!g.repair&&
     say('repair',(mobile?'수리 버튼을':'B를')+' 1.5초 눌러 기체를 수리해요.',3,2.2,12))return
  if(g.boostLock&&say('cool',mobile?'부스트를 놓고 충전을 기다려요.':'Shift를 놓아야 부스트가 충전돼요.',2,2,10))return
  if(gun?.heat>.76&&gun.firing&&say('hot','열이 높아요. 짧게 끊어 쏴요.',2,1.8,12))return
  if(t<s.until&&!request)return
  if(t<3&&say('launch',mobile?'가속과 제동으로 속도를 맞춰요.':'W로 가속하고 S로 속도를 줄여요.',1,2.2))return
  if(enemy&&gun&&!s.fired&&say('shoot',shoot,2))return
  if(t<8&&!s.turned&&say('turn',mobile?'가속하며 ◀·▶로 항로를 따라가요.':'W를 누른 채 A·D로 항로를 따라가요.'))return
  if(t-s.supplied<5&&say('supply','편대를 잡으면 산탄 2발, 레이저 1발이 보충돼요.',2))return
  if(enemy&&g.ammo>0&&!g.launchCd&&g.escapeTarget){
    const weapon=kiteReadout(g)?.weapon.name??'유도탄'
    if(say('special','표적을 잡았어요. K로 '+weapon+' 발사!'))return
  }
  if(gun){
    if(!gun.ammo.scatter&&!gun.ammo.laser&&say('empty','펄스는 무제한이에요. 편대를 잡아 탄약을 채워요.'))return
    if(!mobile&&gun.ammo.scatter&&gun.ammo.laser&&say('ammo','1은 무제한 펄스, 2는 산탄, 3은 관통 레이저예요.'))return
    if((gun.ammo.scatter||gun.ammo.laser)&&say('switch','R로 무장을 바꿔요. 빈 무장은 건너뛰어요.'))return
  }
  if(g.shields>0){
    const shield=kiteReadout(g)?.barrier.name??'방어막'
    if(say('shield',shield+' 준비 완료! 자동으로 '+g.shields+'번 막아 줘요.'))return
  }
  if(!enemy&&!g.boost&&g.fuel>.6&&say('boost',mobile?'길이 열렸어요. 부스트를 짧게 눌러요.':'길이 열렸어요. Shift로 짧게 가속해요.'))return
  if(gun&&!enemy)say('upgrade',gun.level?'무기 시스템 강화로 기관포 공격력이 '+gun.level*15+'% 올랐어요.':
    '수리 기지에서 광물로 무기 시스템을 강화할 수 있어요.')
}

export function updateEscapeGuide(g,request){
  if(g.mission!=='escape'||g.lumiReturn)return
  g.lumiTalking=false
  if(g.state!=='run'||g.hideLumi||g.lesson||g.wreck||g.impact||g.result||g.minimal)return
  const s=g.surveyGuide??={until:0,quiet:0,supplied:-10}
  choose(g,s,request)
  g.lumiTalking=g.time<s.until
}

export function drawEscapeGuide(g,c,w,h){
  const s=g.surveyGuide
  if(g.mission!=='escape'||!s?.text||!g.lumiTalking||g.state!=='run'||g.result||g.minimal||w<220)return
  const size=Math.max(13,Math.min(18,Math.round(h*.021)))
  const y=h*(g.surveyStarted?(g.cockpit?.67:.74):.76)
  const inset=touch?.matches?Math.min(h*.3,w<610?113:80):0
  const bottom=h-inset-(w<620&&!g.cockpit?126:76)
  if(bottom<h*.57)return
  c.save()
  c.font='600 '+size+'px '+face
  c.textBaseline='middle';c.textAlign='left'
  const tag='LUMI',lead=c.measureText(tag).width+14
  const width=Math.min(w-28,lead+c.measureText(s.text).width+30)
  c.translate((w-width)/2,Math.min(y,bottom))
  c.fillStyle='#08151fec'
  c.beginPath();c.roundRect(0,-size-2,width,2*size+4,8);c.fill()
  c.fillStyle=s.rank>=3?'#ffb672':'#9cefee'
  c.fillText(tag,14,0)
  c.fillStyle='#fff8ec'
  c.fillText(s.text,14+lead,0,width-lead-28)
  c.restore()
}
