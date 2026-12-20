// One persistent Mars site, with the same pilot and ship on each launch.
import { G, flag } from '../core/state.js';
import { findDeposit, scrapView } from './deposits.js';
import { ITEMS } from '../data/content.js';
import { SITES } from '../world/worldgen.js';
import { MODULES } from '../orbit/breakout.mjs';
import { damageNames, repairCost, resampleHull } from './recovery.js';
import { cut } from '../cuts.js';
import { raceKit } from '../orbit/race-kit.js';
import { normalizeKit } from '../orbit/kite-config.mjs';

export { PATCH } from './recovery.js';

const windTip='바람이 불어오는 쪽으로 기수를 살짝 돌려 협곡 중앙을 따라가세요.';

function collisionTip({hazard,part,direction,sector}){
  // A rock can also be the canyon floor or wall. Never assume it can be shot.
  const obstacle=hazard==='암석'?'암석이':hazard==='얼음'?'얼음이':hazard==='금속 잔해'?'금속 잔해가':'잔해가';
  if(part==='left')return '왼쪽에 '+obstacle+' 보이면 D로 미리 선회해 날개가 지날 틈을 두세요.';
  if(part==='right')return '오른쪽에 '+obstacle+' 보이면 A로 미리 선회해 날개가 지날 틈을 두세요.';
  // Breakout classifies stern impacts from the ship-local scar, not the
  // world-space normal. Leave the closing path before adding thrust.
  if(part==='engine')return '뒤쪽에 '+obstacle+' 보이면 A나 D로 빈 쪽을 향한 뒤 W로 거리를 벌리세요.';
  if(hazard==='암석'){
    // The scar direction is measured in the ship's frame, as are Space and Z.
    if(direction?.[1]<-.7)return '아래쪽 암석에 부딪혔어요. S로 감속한 뒤 Space로 올라가세요.';
    if(direction?.[1]>.7)return '위쪽 암석에 부딪혔어요. S로 감속한 뒤 Z로 내려가세요.';
    return '앞에 암석이 보이면 S로 속도를 줄인 뒤 A나 D로 빈 쪽을 향하세요.';
  }
  if(hazard==='얼음')return 'S로 속도를 줄이고 얼음이 지나간 뒤 빈틈으로 올라가세요.';
  if(hazard==='금속 잔해')return 'S로 감속하고 회전하는 위성 잔해가 지나간 뒤 통과하세요.';
  if(hazard==='잔해'||part==='hull')return '잔해에 다가가기 전에 S로 감속하고 앞이 트인 쪽으로 선회하세요.';
  if(sector==='ice')return '구름 가장자리에서 감속해 얼음이 지나간 뒤 올라가세요.';
  if(sector==='high'||sector==='final')return '속도를 늦추고 위성 날개가 접힐 때 빈틈으로 지나가세요.';
  return windTip;
}

export function flightSummary(report,levels={}) {
  const {sector,sectorLabel,hazard,distance,signalCount}=report;
  const last={reason:report.reason||(report.win?'clear':'wreck'),gates:report.gates,score:report.score??report.time,
    kills:report.kills||0,aligned:report.aligned||0,damage:damageNames[report.part],
    sector,sectorLabel,hazard,distance,signalCount};
  // Only the live report supplies both clocks. Score-only checkpoints and
  // older saves cannot tell us how long the pilot actually flew.
  if(Number.isFinite(report.time)&&Number.isFinite(report.score))last.time=report.time;
  if(last.reason!=='wreck')return last;
  const options=hazard==='암석'?['guard','trim','salvo']:
    hazard==='얼음'||sector==='ice'?['guard','salvo','trim']:
    hazard==='금속 잔해'||sector==='high'||sector==='final'?['salvo','guard','trim']:['trim','guard','salvo'];
  last.tip=collisionTip(report);
  last.recommend=options.find(id=>MODULES.some(m=>m.id===id && (levels[id]||0)<m.cost.length));
  return last;
}

export class Rally {
  constructor(saved={}) {
    this.repaired=!!saved.repaired;
    this.tries=saved.tries||0;
    // A subsequent wreck replaces G.flight. Never count escape gates as survey data.
    const signals=saved.surveySignals??(this.tries?0:G.flight?.signalCount);
    this.surveySignals=Number.isSafeInteger(signals)?Math.max(0,Math.min(3,signals)):0;
    // Save accepts an omitted or null level as uninstalled. Use that same
    // zero when looking up the cost of the next part in the workshop.
    this.levels=Object.fromEntries(MODULES.map(m=>[m.id,saved.levels?.[m.id]??0]));
    this.kit=normalizeKit(saved.kit,this.levels);
    this.track=saved.track||null;
    this.last=saved.last||null;
    if(this.last?.reason==='wreck'){
      // Legacy saves contain the display name and a cached tip. Regenerate
      // stale advice from that flight, never from a different survey report.
      const part=this.last.damage==='엔진'?'engine':Object.keys(damageNames).find(key=>damageNames[key]===this.last.damage);
      if(part==='engine'||(this.last.hazard==='암석'&&this.last.tip===windTip)){
        this.last={...this.last,tip:collisionTip({...this.last,part})};
      }
    }
    // The emergency patch unlocks launches permanently. A later crash can
    // still leave the grounded hull torn until the next refit or ignition.
    // Some saves record pendingService only after a wreck. Others have
    // neither field. A launch or refit may have kept the last result intact.
    const restored=this.last?.reason==='wreck' ? saved.pendingService===false
      : this.last?.reason!=='stock'||this.total>0;
    this.serviced=this.repaired && (typeof saved.serviced==='boolean'?saved.serviced:restored);
    this.best=saved.best||0;
    this.record=saved.record||null;
    this.flying=false;
  }
  start() {
    G.quests.active=false;
    flag('thrusters');
    if(this.repaired){flag('field_repair');flag('drill2');}
    this.fitKit();
    if(this.repaired){
      const wreck=G.buildings.get('wreck');
      if(!this.serviced){
        wreck.model.parts.align?.(G.flight);
        this.setKitDamage?.(G.flight.damage);
      }
      resampleHull(wreck,this.serviced);
    }
    if(this.tries)flag('ch2');
    if(this.total>=2)flag('drill3');
  }
  faceScrap(){
    const pin=findDeposit('scrap',this.pin), p=G.player.p;
    const view=scrapView(p,pin);
    if(view)Object.assign(G.player,view,{bodyYaw:view.yaw+Math.PI});
  }
  serialize() {
    const {repaired,serviced,tries,surveySignals,levels,track,last,best,record}=this;
    return {repaired,serviced,tries,surveySignals,levels:{...levels},kit:{...this.kit},track,last,best,record,
      ...(last?.reason==='wreck'?{pendingService:!serviced}:{})};
  }
  get total(){return Object.values(this.levels).reduce((a,b)=>a+b,0);}
  get near(){
    return !G.expedition?.riding && !!G.player.nearbyWreck();
  }
  get canFly(){return this.repaired;}
  get patch(){return repairCost(G.flight?.part);}
  get target(){
    if(!this.repaired)return this.patch;
    const mod=MODULES.find(m=>m.id===this.track);
    return mod?.cost[this.levels[mod.id]];
  }
  get need(){return this.target && G.inv.missing(this.target)[0]?.[0];}
  waypoint(){
    const k=this.need;
    if(!k)return {...SITES.crash,label:'기체 정비'};
    const b=this.pin=findDeposit(k,this.pin);
    if(b?.empty)return null;
    return b && {...b,label:ITEMS[k].name+(b.depth?' · 지하 '+b.depth+'m':'')};
  }
  objective(showMiningClick=true){
    const k=this.need;
    if(k){
      const material=k==='scrap'?'부서진 외판':k==='regolith'?'붉은 흙(레골리스)':ITEMS[k].name;
      const hint=G.inv.selected()!=='drill'?'1 드릴 선택':showMiningClick?'좌클릭 길게':'';
      return {
        title:this.repaired?'기체 개조':'응급 수리 · '+(damageNames[G.flight?.part]||'기체'),
        text:material+' 채굴'+(hint?'　·　'+hint:''),
        pr:[G.inv.count(k),this.target[k]]
      };
    }
    if(!this.repaired)return {title:'응급 수리',text:'기체 옆에서 F를 눌러 수리'};
    if(this.target)return {title:'기체 개조',text:'기체 옆에서 F로 부품 장착 또는 출격'};
    return {title:'궤도 탈출',text:'기체 옆에서 F로 출격　　J 정비'};
  }
  save(){if(!G.save.save()&&!G.noSave)G.ui.toast('진행 기록을 저장하지 못했어요','warn');}
  repair(){
    if(!this.near || this.repaired || !G.inv.take(this.patch))return;
    this.repaired=this.serviced=true;flag('field_repair');flag('drill2');this.save();
    G.cine.departure('repair',()=>{
      G.mode='play';G.ui.hud(true);this.save();G.ui.openRally();
    });
  }
  setKit(patch){
    if(!patch || G.flight?.shipIndex!==0 || !this.repaired || this.flying || !this.near)return false;
    const next=normalizeKit({...this.kit,...patch},this.levels);
    if(Object.keys(patch).some(slot=>!Object.hasOwn(next,slot)||next[slot]!==patch[slot]))return false;
    if(next.frame===this.kit.frame && next.weapon===this.kit.weapon && next.barrier===this.kit.barrier)return false;
    const resize=(this.kit.frame==='compact')!==(next.frame==='compact');
    this.kit=next;
    this.fitKit();
    this.serviceHull(resize);
    this.save();
    return true;
  }
  fitKit(){
    if(cut(8)&&G.recovery){
      const {rig,ix}=G.recovery;
      this.setKitDamage=raceKit(rig,ix,this.levels,true,ix===0?this.kit:undefined);
      if(ix===0)G.buildings.get('wreck')?.model.parts.collars?.mounts.scale.copy(rig.scale);
    }
  }
  serviceHull(resize=false){
    // Sample before boarding reparents the rig out of the contact grid.
    if(!this.serviced || resize)resampleHull(G.buildings.get('wreck'),true);
    this.serviced=true;
    this.setKitDamage?.();
  }
  install(id){
    if(!this.near || this.flying || !this.repaired)return;
    const cost=MODULES.find(m=>m.id===id)?.cost[this.levels[id]];
    if(!cost || !G.inv.take(cost))return;
    this.levels[id]++;
    this.fitKit();
    this.serviceHull();
    this.track=null;
    if(this.total>=2)flag('drill3');
    G.audio.play('build');this.save();
  }
  launch(route){
    if(!this.canFly || !this.near || this.flying || G.mode!=='play')return;
    this.serviceHull();
    this.save();
    this.flying=true;
    G.cine.departure('liftoff',()=>{
      const setup={stock:false,attempt:this.tries,surveySignals:this.surveySignals,levels:{...this.levels}};
      if(G.flight.shipIndex===0)setup.kit={...this.kit};
      if(route==='shooting'){
        return G.startStage({
          stage:1,shipIndex:G.flight.shipIndex,test:false,levels:setup.levels,kit:setup.kit,
          onFinish:result=>{
            // Stage points must never be recorded as a lap time or a race attempt.
            if(result?.win){
              G.stats.playTime+=result.time;
              G.fate.markSeen('escape');
            }
            this.returnFromFlight(null);
            if(result?.win)G.ui.toast('지구 귀환 · '+result.score.toLocaleString()+'점 · '+result.kills+'기 격파','ok');
          },
        });
      }
      G.mode='orbit';G.input.enabled=false;
      G.orbit.launch(G.flight.shipIndex,setup);
    });
  }
  returnFromFlight(report){
    this.flying=false;
    const resume=()=>{
      G.mode='play';G.ui.hud(true);G.audio.setMusic('explore');
      G.ui.openRally();
    };
    if(!report)return resume(); // A cancelled launch does not consume an attempt.
    const previousRecord=this.record;
    this.tries++;
    G.stats.playTime+=report.time;
    this.last=flightSummary(report,this.levels);
    if(this.tries===1){
      if(report.gates)G.inv.add('medkit',Math.min(3,report.gates),{silent:true});
      flag('ch2');flag('drill2');
    }
    this.best=Math.max(this.best,report.gates);
    if(report.win)this.record=Math.min(previousRecord??Infinity,this.last.score);
    // Retain the latest physical impact across launch, landing and reload.
    // A missed gate or a successful lap does not change the wreck.
    const crashed=this.last.reason==='wreck' && !report.win;
    if(crashed){
      this.serviced=false;
      G.flight=report;
      this.setKitDamage?.(report.damage);
    }
    this.save();
    if(report.win){
      G.mode='ending';G.fate.markSeen('escape');
      G.audio.setMusic('finale');
      G.cine.orbitFinish({...report,previousRecord,surveySignals:this.surveySignals});return;
    }
    if(!crashed)return resume();
    G.cine.intro(resume,report,true);
  }
}
