import './field-actions.css';
import { G } from '../core/state.js';
import { wdist } from '../core/constants.js';
import { canLaunchBoard } from '../game/water-board.js';

// Match the on-foot tool priority in Player.actions.
export function walkingFarm(){
  if (!G.buildings || !G.player || G.buildings.ghost || G.expedition?.riding || G.player.boarding || G.player.swimming) return null;
  return G.buildings.farm;
}

// All actions use the normal field handlers. In particular, the survey and
// companion systems read taps on the next simulation tick after the menu closes.
function activate(ui,code,shift){
  if(G.menu!=='fieldActions')return;
  ui.closeAll(false);
  const input=G.input;
  input.setTouchMode?.(true);
  // The movement stick owns left Shift for sprint. Only the reclaim button
  // sends the right Shift tap that Farm.action recognises.
  const modifier=code==='KeyF'?'ShiftRight':'ShiftLeft';
  if(shift)input.touchKey(modifier,true);
  input.touchKey(code,true);
  input.touchKey(code,false);
  if(shift)input.touchKey(modifier,false);
}

function expeditionActions(add,rover,p){
  if(rover.riding)add('KeyR','로버 내리기');
  else if(p.boarding)add('KeyR','보드 내리기');
  else if(rover.nearby)add('KeyR','로버 타기');
  else if(canLaunchBoard(p,G.water?.level))add('KeyR','수상 보드 타기');

  const distance=q=>wdist(p.p.x,p.p.z,q.x,q.z);
  const grounded=(rover.riding?rover.body:p.body).grounded;
  const last=rover.relays.at(-1),range=distance(last||rover.home);
  if(last&&range<3)add('KeyX','중계기 회수');
  else if(grounded&&range>=4&&range<=19&&rover.relays.length<8)add('KeyX','산소 중계기 설치');

  const survey=G.routeAtlas?.survey;
  if(!survey||(G.testMode&&G.noSave!==true))return;
  add('KeyY',survey.recording?'경로 기록 중지':'경로 기록 시작');
  if(!grounded||(rover.riding&&Math.abs(rover.speed)>1))return;
  if(survey.posts.some(q=>distance(q)<=4&&Math.abs(q.y-p.p.y)<5))add('KeyU','보급소 회수');
  else if(survey.posts.length<48&&!survey.posts.some(q=>distance(q)<20)){
    if(survey.kits>0)add('KeyU','보급소 설치','키트 1개');
    else if(G.inv.craftStock('scrap')>=2&&G.inv.craftStock('iron')>=1)
      add('KeyU','보급소 설치',G.inv.unlimited?'소모 없음':'고철 2 · 철판 1');
  }
}

function wildlifeActions(add){
  // The field prompt already accounts for sight, range, pose and prior visits.
  const {hint='',pet,warning}=G.wildlife||{};
  if(hint?.includes('<b>G</b>')){
    if(hint.includes('관찰'))add('KeyG','생물 관찰');
    else if(hint.includes('인사'))add('KeyG','인사하기');
    else if(!warning&&hint.includes('얼음'))add('KeyG','얼음 건네기',G.inv.unlimited?'소모 없음':'얼음 1개');
  }
  if(hint?.includes('<b>P</b>'))add('KeyP',pet?'동행 교체':'동행 시작');
}

export function openFieldActions(ui){
  const p=G.player,rover=G.expedition,riding=rover?.riding;
  if(G.mode!=='play'||G.menu||G.paused||p.dead||G.testDeck?.paused)return;
  const body=document.createElement('div');
  const actions=document.createElement('div');
  actions.className='fieldActionGrid';
  function add(code,label,note='',shift=false){
    const button=document.createElement('button');
    button.type='button';
    button.className='btn';
    button.dataset.key=code;
    if(shift)button.dataset.shift='true';
    button.textContent=label;
    if(note){
      const detail=document.createElement('small');
      detail.textContent=note;
      button.appendChild(detail);
    }
    button.onclick=()=>activate(ui,code,shift);
    actions.appendChild(button);
  }

  add('KeyM',G.routeAtlas?.survey?'주변 지도':'지도');
  // Keep Use available when the pad assigns its button to dismount or survey.
  if(!riding&&(p.boarding||ui.field?.diveJob)&&!G.buildings.ghost)add('KeyF','이용','캡슐 · 시설 · 루미');
  if(!riding&&!G.buildings.ghost)add('KeyB','건설');
  const farm=walkingFarm();
  if(farm){
    add('Comma',farm.enabled?'농사 종료':'농사 시작');
    if(farm.enabled && farm.plots.includes(farm.target))
      add('KeyF','재배대 회수','작물도 함께 제거',true);
  }
  if(!riding&&!G.buildings.ghost&&G.noSave&&G.quests?.chapter?.key==='blue_mars'){
    add('Enter','기후 코어 가동');
    add('Period',G.quests.climate?.paving?'도로 포장 끄기':'도로 포장 켜기','평지·부두를 걸어서 포장');
  }
  if(!G.buildings.ghost&&(!G.rally||!riding))add('KeyJ',G.rally?'기체 정비':'여정 사진');
  if(rover&&!G.buildings.ghost)add('KeyT','로버 탐사');
  if(!riding){
    add('KeyV','시점 전환');
    if(!farm?.enabled&&!ui.hudEl.querySelector('#fieldControls [data-key="KeyQ"]')) add('KeyQ','광물 스캔');
  }
  if(G.routeAtlas)add('KeyN','원정 지도');
  if(!G.buildings.ghost){
    if(rover)expeditionActions(add,rover,p);
    if(!riding){
      if(!farm?.enabled&&p.drillTier===3&&G.inv.selected()==='drill')add('KeyC',p.wideDig?'한 칸 채굴':'3×3 채굴');
      wildlifeActions(add);
    }
    // Shift + P still dismisses a companion hidden while riding.
    if(G.wildlife?.pet)add('KeyP','동행 해제','',true);
  }
  const guide=document.createElement('p');
  guide.textContent=farm?.enabled
    ?'빈 땅을 가리킨 뒤 작물을 고르고 심으세요. 자란 작물을 가리키면 수확 버튼이 나타납니다. 전력이 공급되는 온실 32m 안에 밭을 두고 물 추출기를 가동하면 자동으로 재배합니다.'
    :riding||p.boarding
    ?'왼쪽 패드로 조종하고 위로 끝까지 밀어 가속하세요. 멈추려면 제동을 길게 누르세요.'
    :p.swimming
    ?'왼쪽 패드로 헤엄치세요. 상승을 길게 누르면 수면으로 올라옵니다. 잠수 버튼이 보이면 길게 눌러 내려가세요.'
    :'왼쪽 패드로 이동하고 위로 끝까지 밀어 달리세요. 배경을 드래그해 둘러보세요. 채광하려면 채광 버튼을 길게 누르세요. 추진팩은 점프를 길게 누르면 작동합니다.';
  body.append(actions,guide);
  ui.open('fieldActions',ui.panel('추가 조작',body,'fieldActions'));
}
