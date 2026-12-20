import {kiteReadout} from './kite-effects.js'

const touch=globalThis.matchMedia?.('(pointer:coarse)')
const weaponTips={
  pulse:'펄스는 탄약이 무제한이에요. 작은 적을 짧게 끊어 쏴요.',
  scatter:'산탄은 일곱 갈래로 퍼져요. 옆으로 늘어선 편대를 노려요!',
  laser:'레이저는 적을 뚫고 나가요. 적이 일렬로 겹칠 때 쏴요!'
}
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
  if(gun?.pickup>0)s.pickup=t
  if(gun&&s.mode!==gun.mode){
    if(s.id==='mode_'+s.mode)s.until=t
    s.mode=gun.mode
    s.changed=!s['next_mode_'+gun.mode]
  }
  if(gun?.firing||gun?.confirm>0)s.fired=true
  if(g.keysDown&12||g.joystick?.x||g.joystick?.y)s.turned=true

  // Give the flight computer exclusive space during an impact or a
  // collision alert. Never queue an obsolete instruction behind it.
  if(g.zoneWarning?.text||g.threat?.m||g.scar&&t-g.lastStrike<.95){
    s.until=t;s.quiet=t+.65
    return
  }
  if(!g.surveyStarted){
    say('launch',mobile?'가속으로 출발하고 제동으로 속도를 줄여요.':'선장님, 왼쪽 드래그로 조종해요. W는 가속, S는 브레이크예요.',1,2.2)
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
  const shoot=mobile?'조준원이 붙으면 J 연사를 길게 눌러요!':'마우스로 적을 겨누고 우클릭이나 J로 쏴요!'
  if(g.offCourse){
    say('return',mobile?'방향 키를 놓고 조준을 길게 눌러요.':'조향을 놓고 G를 길게 눌러 항로를 맞춰요.',4,2,7)
    return
  }
  if(gun?.counter>0&&!attack&&say('graze',mobile?'아슬아슬했어요! 연사로 금빛 반격을 날려요!':
    '아슬아슬했어요! 우클릭으로 반격해요!',3,1.85,10))return
  if(attack){
    const dodge=attack.kind==='sky'?
      (attack.attacks%2?'Space로 올라가요!':'Z로 내려가요!'):
      attack.kind==='space'?'Space로 오르거나 Z로 내려가요!':'왼쪽 버튼을 누른 채 옆으로 끌어 피하세요!'
    if(attack.weak&&!gun?.locked&&attack.warning<.62&&
       say('weak','금색 마름모를 집중 사격해요! 공격을 끊을 수 있어요.',3,1.9,14))return
    if(!s.fired&&gun&&!gun.locked&&!attack.weak&&attack.warning<.6&&say('shoot',shoot,2))return
    say('dodge'+attack.kind,mobile?'화살표 방향으로 피하세요!':dodge,3,1.5,10)
    return
  }
  if(gun?.counterFlash>0&&s.id==='graze')s.until=t
  if(gun?.locked){
    say('heat','잠시 사격을 멈추고 무기를 식혀요.',3,1.7,9)
    return
  }
  if(g.spares&&g.damage&&(g.damage.hull>.35||g.damage.engine>.45)&&!g.repair&&
     say('repair',(mobile?'수리 버튼을':'B를')+' 1.5초 눌러 기체를 수리해요.',3,2.2,12))return
  if(g.boostLock&&say('cool',mobile?'부스트를 놓고 충전을 기다려요.':'Shift를 놓아야 부스트가 충전돼요.',2,2,10))return
  if(gun?.heat>.76&&gun.firing&&say('hot','열이 높아요. 짧게 끊어 쏴요.',2,1.8,12))return
  if(t<s.until&&!request)return
  if(t<3&&say('launch',mobile?'가속과 제동으로 속도를 맞춰요.':'W로 가속하고 S로 속도를 줄여요.',1,2.2))return
  if(s.changed&&gun){
    s.changed=false
    if(say('mode_'+gun.mode,weaponTips[gun.mode],2))return
  }
  if(enemy&&gun&&!s.fired&&say('shoot',shoot,2))return
  if(t<8&&!s.turned&&say('turn',mobile?'가속하며 ◀·▶로 항로를 따라가요.':'왼쪽 버튼을 누른 채 가고 싶은 쪽으로 살짝 끌어요.'))return
  if(t-s.pickup<3&&say('capsule','민트색 십자 캡슐이에요. 산탄과 레이저를 보충했어요!',2))return
  if(t-s.supplied<5&&say('supply','편대를 잡으면 산탄 2발, 레이저 1발이 보충돼요.',2))return
  if(enemy&&g.ammo>0&&!g.launchCd&&g.escapeTarget){
    const weapon=kiteReadout(g)?.weapon.name??'유도탄'
    if(say('special','표적을 잡았어요. K로 '+weapon+' 발사!'))return
  }
  // The decoy works by drawing the pursuit away, even on a no-kill pass.
  // Manual requests should replay controls, never the story.
  if(!request&&g.sector==='ice'&&say('lure','도시로 가던 무리가 우리 쪽으로 방향을 틀었어요!'))return
  if(!request&&g.sector==='final'&&say('blackbox','성운포식자의 신호예요! 우릴 추락시킨 그 파편과 같아요.'))return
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
  if(gun&&!enemy)say('upgrade',gun.level?'무기 시스템 강화로 주무장 공격력이 '+gun.level*15+'% 올랐어요.':
    '수리 기지에서 광물로 무기 시스템을 강화할 수 있어요.')
}

export function updateEscapeGuide(g,request){
  if(g.mission!=='escape'||g.lumiReturn)return
  g.lumiTalking=false
  if(g.state!=='run'||g.hideLumi||g.lesson||g.wreck||g.impact||g.result||g.minimal)return
  const s=g.surveyGuide??={until:0,quiet:0,supplied:-10,mode:'pulse'}
  choose(g,s,request)
  g.lumiTalking=g.time<s.until
}

export function drawEscapeGuide(g,c,w,h){
  const s=g.surveyGuide
  if(g.mission!=='escape'||!s?.text||!g.lumiTalking||g.state!=='run'||g.result||g.minimal||w<220)return
  const size=Math.max(13,Math.min(18,Math.round(h*.021)))
  const y=h*(g.surveyStarted?(g.cockpit?.67:.74):.76)
  const inset=touch?.matches?Math.min(h*.3,w<610?113:80):0
  const gear=w<620&&!g.cockpit?102:30
  const bottom=h-inset-gear-(g.surveyStarted||touch?.matches?32:54)
  if(bottom<h*.57||!g.surveyStarted&&bottom<h*.66+32)return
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
