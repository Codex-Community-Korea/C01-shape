import { hasSlot } from '../campaign/slots.mjs';
import { updateCometGuide } from './comet-guide.js';
import { MenuNavigation } from './menu-navigation.js';
import { fieldControls, touchAdvice, touchObjective, touchPrompt } from './field-controls.js';
import { walkingFarm, openFieldActions } from './field-actions.js';
import { fieldHelp } from './field-help.js';
import { brief } from '../game/fieldwork.js';
import { canLaunchBoard } from '../game/water-board.js';
import { needsDive } from '../game/ore-guidance.js';
import { topography, localSurvey, mapReading, targetLabel, wildlifeMarks, wildlifeLegend } from './cartography.js';
import { openLumi,attachLumi,portrait,roverCharge } from './lumi.js';
import { REGIONS,fieldAt } from '../game/regions.js';
import { recipeBook, showRecipePin } from './recipes.js';
import { suitGauges, setGauge, stockLabel, bagControls } from './kit.js';
// HTML overlay: HUD, dialogue, notifications, menus (craft, build, building, ship, map, pause, help), title & ending.
import * as THREE from 'three';
import { QUALITY } from '../core/render-budget.js';
import { G, has, flag } from '../core/state.js';
import { planet, atlasKey, planetKey, wildKey, DEFAULT_WIDTH, SAVE_KEY } from '../core/world-size.js';
import { W, CURVE, near, wdelta, wdist, clamp } from '../core/constants.js';
import { ITEMS, RECIPES, BUILDINGS, BUILD_CATS, SHIP_PARTS, SHIP_FUEL } from '../data/content.js';
import { BLOCKS, B } from '../data/blocks.js';
import { itemIcon, blockColor } from '../render/atlas.js';
import { IC, noEmoji } from './icons.js';
import { thumbImg } from '../render/thumbs.js';
import { SITES } from '../world/worldgen.js';
import { rallyPanel } from './rally.js';
import { fieldGarden } from './field-garden.js';
import './build-menu.css';
import { rallyCityDesign, rallySignalReady, inviteSettlers } from '../game/rally-colony.js';
import { callsign, diagnosis, damageNames } from '../game/recovery.js';
import { data as fleetArt } from '../orbit/binary.js';
import { blueMars } from '../game/blue-mars.js';
import { chapterPicker } from './chapter-select.js';
import { CHAPTERS } from '../game/quests.js';
import { MIN_POWER, REPAIR_COST, productionRate } from '../game/buildings.js';
import { ENDINGS, ENDING_ORDER, endingsSeen, TANK_MIN_POWER } from '../game/fate.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const setText = (el,value) => { if(el.textContent!==value)el.textContent=value; };
// The compact HUD hides the compass. Keep a heading next to the objective
// distance, including for markers behind the player or across the world seam.
function objectiveDistance(wp, player, touch) {
  if (!wp) return '';
  const {x,z} = player.p;
  const dx = wdelta(wp.x,x), dz = wdelta(wp.z,z);
  const metres = Math.round(Math.hypot(dx,dz));
  const heading = touch && metres > 0
    ? '↑↗→↘↓↙←↖'[Math.round((Math.atan2(dx,-dz)+player.yaw)*4/Math.PI) & 7]+' '
    : '';
  return heading+(wp.label ? wp.label+' · ' : '')+metres+'m';
}

// Free-cursor play also accepts clicks. A construction preview owns them even with the drill selected.
function showMiningClick() {
  const p=G.player;
  if (G.mode!=='play' || G.menu || G.paused || p.dead || !(G.input.locked || G.input.touchMode && G.input.fieldKeys) || G.input.enabled===false) return false;
  if (G.buildings.ghost || !p.outline.visible || p.placement || !p.target || G.inv.selected()!=='drill') return false;
  const block=BLOCKS[p.target.id];
  return block.hard!==Infinity && p.drillTier>=(block.tier||1);
}
const setLabel = (el,cls,value) => { if(el.className!==cls)el.className=cls; setText(el,value); };
const setStyle = (el,key,value) => { if(el.style[key]!==value)el.style[key]=value; };
const setHidden = (el,hidden) => { if(el.hidden!==hidden)el.hidden=hidden; };
// The suit gauges display whole units. Skip DOM queries while fractional
// consumption stays in the same unit, but redraw immediately on upgrades.
function updateGauge(ui, id, value, max) {
  const gauges = ui.gauges ??= {};
  const gauge = gauges[id] ??= {};
  const units = Math.ceil(value);
  if (gauge.units === units && gauge.max === max) return;
  setGauge(ui.hudEl, id, value, max);
  gauge.units = units;
  gauge.max = max;
}
// Don't round a shortfall up to the demand or the tank safety threshold.
const powerText = n => Math.floor(n * 10) / 10;
const chargeText = n => n > 0 && n < 1 ? '&lt;1' : Math.floor(n);
function raidReadout(hab, player) {
  if (!G.events?.raid || G.mode !== 'play' || G.menu || G.paused || player.dead ||
      G.photoCam || G.filmMode || G.events.comet || G.fate?.crisis?.kind === 'rock') return '';
  // Keep the threatened home in view even if several outer buildings are hit.
  const recent = b => b?.raidHitAt > G.t - 3.5 && !b.damaged && b.hp < b.maxHp;
  const b = recent(hab) ? hab : G.buildings.list.find(recent);
  if (!b) return '';
  const dx = wdelta(b.cx, player.p.x), dz = wdelta(b.cz, player.p.z);
  const turn = Math.round((Math.atan2(dx, -dz) + player.yaw) * 4 / Math.PI);
  const arrow = '↑↗→↘↓↙←↖'[(turn % 8 + 8) % 8];
  const meters = Math.round(Math.hypot(dx, dz));
  const hp = Math.floor(100 * b.hp / b.maxHp) || '<1';
  return `${b.def.name} 피격 · 내구도 ${hp}% ${meters ? arrow + ' ' + meters + 'm' : '현재 위치'}`;
}
function powerWarning(hab, grid, release) {
  const repair = release ? release + ' 후 수리' : G.input?.touchMode ? '이용 → 수리' : '수리(F)';
  if (hab.damaged) return '거주 모듈 ' + repair;
  if (G.fate?.crisis?.kind === 'rock') {
    const beacon = G.buildings.get('comet');
    if (beacon?.damaged) return '비콘 ' + repair;
    // Only an unused beacon gets priority, and a bank cannot generate power.
    if (beacon && !beacon.used && beacon.build >= 1 && beacon.eff < MIN_POWER &&
        !grid.cap && grid.prod > 0 && grid.prod >= grid.startup) {
      const bank = G.buildings.get('battery');
      if (!bank) return release ? release + ' 후 배터리 뱅크 건설' : G.input?.touchMode ? '배터리 뱅크 · 더보기 → 건설' : '배터리 뱅크 건설(B)';
      if (bank.damaged) return '배터리 뱅크 ' + repair;
    }
  }
  return grid.ratio < 1 && !hab.blastIn ? '부족' : '';
}
const chips = (cost, mult = 1, building = false) => Object.entries(cost).map(([k, n]) => {
  const have = building ? G.inv.craftStock(k) : G.inv.available(k), need = n * mult;
  return `<span class="chip ${have >= need ? 'ok' : 'no'}"><img src="${itemIcon(k, 32)}">${ITEMS[k].name} ${stockLabel(have)}/${need}</span>`;
}).join('');

// A second press confirms only while the player stays on that action.
// Safari may tap a button without focusing it, so blur alone is insufficient.
function watchStartConfirmation(button, panel) {
  const label = button.textContent;
  const cancel = () => {
    if (!button.dataset.sure) return;
    delete button.dataset.sure;
    button.textContent = label;
  };
  const leave = e => { if (!button.contains(e.target)) cancel(); };
  button.addEventListener('blur', cancel);
  panel.addEventListener('pointerdown', leave, true);
  panel.addEventListener('focusin', leave, true);
  return cancel;
}

export class UI {
  constructor() {
    this.root = document.getElementById('ui');
    this.talking = false; this.queue = []; this.floats = []; this.feedItems = [];
    this.navigation = new MenuNavigation(this);
    // A shorter viewport can leave the focused repair, pause action
    // or setting out of view while the keyboard can still activate it.
    window.addEventListener('resize', () => {
      const target = document.activeElement;
      if (target?.closest('.launchWindow .part, .repair-window .repair-action, .sessionWindow .pb :focus-visible')) target.scrollIntoView({block:'nearest',inline:'nearest'});
    });
    this.buildHUD();
    this.field = fieldControls(this);
    this.lastSel = -1; this.selT = 0;
    G.input.handlers.push((e) => this.key(e));
    G.input.onLockChange = (locked) => this.onLock(locked);
    G.input.canRelock = () => G.mode === 'play' && !G.menu && !G.player.dead;
    // a window closed with Esc re-grabs the mouse only once Esc is released: grabbing it while Esc is still down
    // lets the browser's own "Esc releases the mouse" (key repeat) drop it again and the pause menu would pop up
    window.addEventListener('keyup', (e) => {
      if (e.code !== 'Escape') return;
      this.lockLostAt = null;
      if (!this.relockOnEscUp) return;
      this.relockOnEscUp = false;
      if (G.mode === 'play' && !G.menu && !G.input.locked && !G.player.dead) G.input.lock();
    });
  }

  // HUD
  buildHUD() {
    const r = this.root;
    this.hudEl = h('div', ''); this.hudEl.id = 'hud'; r.appendChild(this.hudEl);
    const H = this.hudEl;
    H.innerHTML = `
      ${suitGauges()}
      <aside id="recipePin" hidden></aside>
      <div class="shortcuts">${portrait} <kbd>E</kbd> <span id="eAction">루미 호출</span></div>
      <div id="region" hidden></div>
      <div class="compass"><div class="strip"></div><div class="center"></div></div>
      <div class="clock" id="clock"></div>
      <div id="roverHUD"><div><strong id="rSpeed"></strong><span id="rEnergy"></span><span id="rCargo"></span><b id="rTarget"></b></div>
        <div class="driveKeys">W/S 전후진　A/D 조향　Shift 가속　Space 제동　Q 시추　T 탐사　M 지도　R 하차${planet.pioneer?'　N 원정　Y 기록　U 보급':''}</div>
      </div>
      <div id="orePin" hidden></div>
      <div id="digFocus" hidden><i></i><img alt=""><div><strong></strong><small></small><progress max="1"></progress></div></div>
      <div class="keyhint hidden" id="keyhint"></div>
      <div class="objective" id="obj"><div class="chap"></div><div class="txt"></div><div class="pbar"><i></i></div><div class="meta"><span class="pt"></span><span class="dist"></span></div></div>
      <div class="tfpanel hidden" id="tf"></div>
      <div class="colony hidden" id="colony"></div>
      <div class="selname" id="selname"></div>
      <div class="hotbar" id="hotbar"></div>
      <div class="crosshair" id="cross"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" fill="none" stroke="rgba(95,243,255,0.9)" stroke-width="3" stroke-dasharray="0 200" id="ring"/></svg></div>
      <div class="prompt hidden" id="prompt"></div>
      <div class="ghost hidden" id="ghost"></div>
      <div class="feed" id="feed"></div>
      <div class="countdown hidden" id="cd"></div>
      <div class="bossbar hidden" id="boss"><div class="name">결정 여왕 — 오래된 주인</div><div class="vbar"><i></i></div></div>
      <div class="toasts" id="toasts"></div>`;
    this.dialog = h('div', 'dialog off', `<div><div class="who"></div><div class="text"></div></div>`); r.appendChild(this.dialog);
    this.floatLayer = h('div', ''); r.appendChild(this.floatLayer);
    this.alertEl = h('div', 'alert hidden'); r.appendChild(this.alertEl);
    this.cineEl = h('div', 'cinetext hidden'); r.appendChild(this.cineEl);
    this.skipEl = h('button', 'skip hidden', '<kbd>Space</kbd>건너뛰기');
    this.skipEl.type = 'button';
    this.skipEl.setAttribute('aria-label','건너뛰기');
    this.skipEl.onclick = () => {
      if (this.canSkip()) G.cine.skip();
    };
    r.appendChild(this.skipEl);
    this.ctp = h('div', 'clicktoplay hidden', '클릭해서 조종 시작'); r.appendChild(this.ctp);
    this.overlay = null;
    // hotbar slots
    this.slots = [];
    const hb = H.querySelector('#hotbar');
    for (let i = 0; i < 9; i++) { const s = h('div', 'slot', `<span class="k">${i + 1}</span><img><span class="n"></span>`); hb.appendChild(s); this.slots.push(s); }
    // compass ticks
    const strip = H.querySelector('.compass .strip');
    this.compassStrip = strip;
    const dirs = { 0: 'N', 90: 'E', 180: 'S', 270: 'W', 45: 'NE', 135: 'SE', 225: 'SW', 315: 'NW' };
    for (let k = -1; k <= 1; k++) for (let a = 0; a < 360; a += 15) {
      const t = h('div', dirs[a] ? 'tick' : 'tick minor', dirs[a] || '');
      t.style.left = ((a + k * 360) * 3) + 'px'; strip.appendChild(t);
    }
    this.markWp = h('div', 'mark', '◆'); this.markWp.style.color = '#ffd36e'; H.querySelector('.compass').appendChild(this.markWp);
    this.markEv = h('div', 'mark', '✶'); this.markEv.style.color = '#ff9ad5'; H.querySelector('.compass').appendChild(this.markEv);
    this.markBase = h('div', 'mark', '⌂'); this.markBase.style.color = '#5ff3ff'; H.querySelector('.compass').appendChild(this.markBase);
    this.markField=h('div','mark','▲');
    H.querySelector('.compass').appendChild(this.markField);
    this.markRover=h('div','mark','◆');this.markRover.style.color='#6ef7df';H.querySelector('.compass').appendChild(this.markRover);
    // ID nodes live for the entire HUD. Dynamic descendants (e.g. the
    // build ghost status) still use a fresh query after innerHTML changes.
    const ids = new Map(Array.from(H.querySelectorAll('[id]'), el => ['#'+el.id, el]));
    this.q = s => ids.get(s) || H.querySelector(s);
    this.watchPanels();
  }

  watchPanels() {
    const objective=this.q('#obj'), tf=this.q('#tf'), colony=this.q('#colony');
    // Read both heights before writing either position. ResizeObserver runs
    // after layout, including text wrapping, font loads, zoom and visibility.
    const position=()=>{
      const showTf=!tf.classList.contains('hidden'), showColony=!colony.classList.contains('hidden');
      if(!showTf && !showColony)return;
      const top=objective.classList.contains('hidden') ? 20 : objective.offsetHeight+32;
      const below=showTf && showColony ? tf.offsetHeight+12 : 0;
      if(showTf)setStyle(tf,'top',top+'px');
      if(showColony)setStyle(colony,'top',(top+below)+'px');
    };
    if(typeof ResizeObserver==='undefined'){this.positionPanels=position;return;}
    const observer=new ResizeObserver(position);
    for(const el of [objective,tf,colony])observer.observe(el,{box:'border-box'});
  }
  hud(on) {
    if (!on) this.field?.hide();
    this.hudEl.style.opacity = on ? 1 : 0;
    this.dialog.style.visibility = on ? 'visible' : 'hidden';
  }

  canSkip() {
    const scene = G.cine?.cur;
    return !G.menu && !G.testDeck?.paused && (
      (G.mode === 'cinematic' && scene?.endTime > scene?.t) ||
      (G.mode === 'ending' && scene?.kind === 'ending' && scene.t > 4 && scene.t < 22)
    );
  }

  update(dt) {
    this.root.classList.toggle('chapterClean', !!G.player?.vista?.sync());
    this.skipEl.classList.toggle('hidden', !this.canSkip());
    const P = G.player; if (!P) return;
    const q = this.q;
    // vitals
    updateGauge(this,'hp',P.hp,P.maxHp);
    updateGauge(this,'o2',P.o2,P.maxO2);
    updateGauge(this,'jet',P.jet,P.maxJet);
    const noPack=!has('jetpack')&&!has('thrusters');
    if(this.noPack!==noPack){
      this.noPack=noPack;
      q('#jetrow').classList.toggle('unequipped',noPack);
      q('#jetrow .vbar').setAttribute('aria-hidden',String(noPack));
    }
    const ls = q('#ls');
    if (P.submerged) {
      setLabel(ls, 'lsbadge ' + (P.lowO2 ? 'out' : 'in'),
        P.o2 <= 0 ? '산소 고갈 · 수면으로' : '잠수 · 산소 ' + Math.ceil(P.o2) + '초');
    } else if (P.airSource === 'cabin') setLabel(ls, 'lsbadge in', '로버 산소 공급');
    else if (has('breathable')) setLabel(ls, 'lsbadge air', '호흡 가능');
    else if (P.inLS) setLabel(ls, 'lsbadge in', '산소 공급 중');
    else setLabel(ls, 'lsbadge out', '산소 소모 중');
    // compass
    const yawDeg = ((-P.yaw * 180 / Math.PI) % 360 + 360) % 360; // 0 = facing -z (north)
    if(this.compassYaw!==yawDeg){
      this.compassYaw=yawDeg;
      this.compassStrip.style.transform = `translateX(${-yawDeg * 3 - 360 * 3}px)`;
    }
    const placeMark = (el, x, z) => {
      if (x == null) { setStyle(el,'display','none'); return; }
      const dx = wdelta(x, P.p.x), dz = wdelta(z, P.p.z);
      let a = Math.atan2(dx, -dz) * 180 / Math.PI - yawDeg; a = ((a + 540) % 360) - 180;
      const visible=Math.abs(a)<85;
      setStyle(el,'display',visible?'block':'none');
      if(visible && el.bearing!==a){
        el.bearing=a;
        if(!el.style.left)el.style.left='50%';
        el.style.transform='translateX('+a*3+'px) translateX(-50%)';
      }
    };
    this.hudEl.classList.toggle('racing',!!G.rally);
    const rover=G.expedition;
    this.hudEl.classList.toggle('driving',!!rover?.riding);
    const eAction=this.quickCraft?(G.inv.pinned?'고정 제작':'제작과 가방'):'루미 호출';
    setText(q('#eAction'),eAction);
    const recipe=q('#recipePin');
    if(rover?.riding){
      // The driving HUD does not show recipes, targeting or on-foot actions.
      if(!this.wasDriving){
        recipe.hidden=true;recipe.deposit=null;
        q('#digFocus').hidden=true;
      }
    }else if(G.inv.pinned || !recipe.hidden)showRecipePin(recipe);
    this.wasDriving=!!rover?.riding;
    const local=fieldAt(P.p);
    const target=this.fieldTarget;
    const field=local?.field;
    const zone=q('#region');
    const hideZone=!(field||target) || G.mode!=='play';
    setHidden(zone,hideZone);
    placeMark(this.markField,target?.x,target?.z);
    if(!zone.hidden){
      const focus=field||target;
      const toward=target&&field!==target;
      const dx=toward?wdelta(target.x,P.p.x):0, dz=toward?wdelta(target.z,P.p.z):0;
      const bearing=Math.atan2(-dx,-dz)-P.yaw;
      const angle=Math.atan2(Math.sin(bearing),Math.cos(bearing));
      const arrow=Math.abs(angle)<.2?'↑':Math.abs(angle)>2.8?'↓':angle>0?'←':'→';
      const line=toward?targetLabel(target,rover?.riding?rover.p:P.p,Math.round(Math.hypot(dx,dz)),arrow):'';
      const effect=field?(local.gain<1?'경계 · '+Math.round(local.gain*100)+'%':field.effect):
        (G.input.touchMode?'더보기 → '+(G.routeAtlas?.target?'원정 지도':'지도'):
          G.routeAtlas?.target?'N 원정 지도':'M 지도')+'에서 안내 해제';
      const readout=(field?field.name:'')+line+effect;
      if(readout!==this.zoneReadout){
        this.zoneReadout=readout;
        zone.style.setProperty('--tint',focus.tint);
        if(target)this.markField.style.color=target.tint;
        const detail=!!(field&&toward);
        if(this.zoneDetail!==detail){
          this.zoneDetail=detail;
          zone.innerHTML='<strong></strong><span></span>'+(detail?'<span></span>':'');
        }
        setText(zone.children[0],field?field.name:line);
        setText(zone.children[1],effect);
        if(detail)setText(zone.children[2],line);
      }
    }
    const dest=rover?.riding?(G.routeAtlas?.nextTurn ?? G.routeAtlas?.target ?? rover.target):rover?.p;
    const outer=!!dest?.route;
    if(this.outerRoute!==outer){
      this.outerRoute=outer;
      this.markRover.style.color=this.outerRoute?'#d999ff':'#6ef7df';
    }
    placeMark(this.markRover,dest?.x,dest?.z);
    if(rover?.riding){
      setText(q('#rSpeed'),Math.round(Math.abs(rover.speed)*3.6)+' km/h');
      setText(q('#rEnergy'),rover.battery<3?'비상 저속':'전력 '+roverCharge(rover.battery)+'%');
      setText(q('#rCargo'),'적재 '+rover.count+'/3');
      let hint=!dest&&rover.outer?.available.length?'T 외곽 탐사 · 태양광 충전 ×3':'탐사 완료 · 태양광 충전 ×3';
      if(dest){
        const dx=wdelta(dest.x,P.p.x),dz=wdelta(dest.z,P.p.z);
        const angle=Math.atan2(-dx,-dz)-rover.yaw;
        const turn=Math.atan2(Math.sin(angle),Math.cos(angle));
        hint=targetLabel(dest,rover.p,dest.remaining??Math.round(Math.hypot(dx,dz)),Math.abs(turn)<.18?'↑':turn>0?'좌회전':'우회전');
      }
      if(rover.atSite?.route)hint=rover.scan?'분석 중 '+Math.floor(rover.scan/1.5*100)+'%':rover.surveyHint;
      else if(rover.atSite) hint=rover.scan?'시추 중 '+Math.floor(rover.scan/1.5*100)+'%':Math.abs(rover.speed)>1?'Space 제동 · 표본 지점':'Q 시추 · '+rover.atSite.sample;
      setText(q('#rTarget'),hint);
      q('#rTarget').classList.toggle('outer',outer && !rover.atSite?.bit);
    }
    const wp = rover?.riding ? null : G.quests.waypoint();
    this.trackedDeposit = recipe.deposit && !recipe.deposit.empty ? recipe.deposit : wp?.key ? wp : null;
    const pin=q('#orePin');
    let showOre=false;
    if(wp?.key && !G.menu && G.mode==='play' && !rover?.riding){
      const x=near(wp.x,P.p.x), z=near(wp.z,P.p.z), cam=G.camera;
      const d= Math.hypot(x-P.p.x,z-P.p.z);
      if(d<13){
        const drop=CURVE*((x-cam.position.x)**2+(z-cam.position.z)**2);
        cam.updateMatrixWorld();
        const dot = (this.orePoint ??= new THREE.Vector3()).set(x,wp.y+wp.depth+.12-drop,z).project(cam);
        if(dot.z<1 && dot.z>0 && Math.abs(dot.x)<.85 && Math.abs(dot.y)<.8){
          showOre=true;
          if(this.oreX!==dot.x){this.oreX=dot.x;pin.style.left=(dot.x+1)*50+'%';}
          if(this.oreY!==dot.y){this.oreY=dot.y;pin.style.top=(1-dot.y)*50+'%';}
          setText(pin,wp.label);
        }
      }
    }
    placeMark(this.markWp, wp ? wp.x : null, wp ? wp.z : null);
    const ev = G.happen && G.happen.marker();
    placeMark(this.markEv, ev ? ev.x : null, ev ? ev.z : null);
    const hab = G.buildings.get('hab');
    placeMark(this.markBase, hab ? hab.cx : SITES.crash.x, hab ? hab.cz : SITES.crash.z);
    // clock
    const day = Math.floor(G.t / 360) + 1;
    const hours = (G.dayTime * 24 + 6) % 24;
    const hour=Math.floor(hours), minute=Math.floor((hours%1)*60), night=G.sky.night>.5;
    const log=G.routeAtlas?.survey;
    const meters=log?.recording ? Math.round(log.meters) : null;
    const hit=meters===null && raidReadout(hab,P);
    const stamp=hit || `${day}/${hour}/${minute}/${night}/${meters}`;
    if(this.clkS!==stamp){
      this.clkS=stamp;
      const clock=q('#clock');
      clock.classList.toggle('raidHit',!!hit);
      if(hit)setText(clock,hit);
      else {
        let clk=`${night ? IC.moon : IC.sun}<span>SOL ${day} · ${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}</span>`;
        if(meters!==null)clk+='<span style="color:#83fbde">● '+meters+' m</span>';
        clock.innerHTML=clk;
      }
    }
    // objective
    const o = q('#obj'); const st = rover?.riding ? null : G.rally?.objective(showMiningClick()) ?? G.quests.step; const ch = G.quests.chapter;
    o.classList.toggle('hidden',!st || !ch);
    if (st && ch) {
      const parts = this.objectiveParts ??= {
        chapter:o.querySelector('.chap'), text:o.querySelector('.txt'), bar:o.querySelector('.pbar'),
        fill:o.querySelector('.pbar i'), count:o.querySelector('.pt'), distance:o.querySelector('.dist')
      };
      setText(parts.chapter,st.title ?? `CHAPTER ${G.showcase || G.quests.ci + 1} · ${ch.name}`);
      if (parts.source !== st.text || parts.touch !== G.input.touchMode) {
        parts.source = st.text;
        parts.touch = G.input.touchMode;
        setText(parts.text,parts.touch ? touchObjective(st.text) : st.text);
      }
      const kh = q('#keyhint'), keys = st.keys && !this.overlay && !G.rally ? st.keys.join('|') : '';
      if (kh.dataset.k !== keys) { kh.dataset.k = keys; kh.innerHTML = keys ? st.keys.map((k) => k === '→' ? '<i>→</i>' : `<b>${k}</b>`).join('') : ''; kh.classList.toggle('hidden', !keys); }
      const pr = G.rally ? st.pr : G.quests.progress();
      // The opening toast fades while a city wave is still in progress.
      const raid = !G.rally && G.quests.c?.raidEnd === false && G.events.raid;
      const count = pr ? `${pr[0]} / ${pr[1]}` : raid && raid.i >= 0
        ? `웨이브 ${raid.i + 1}/${raid.total}` + (raid.alive ? ` · 적 ${raid.alive}마리` : '')
        : '';
      if(parts.progress!==count){
        parts.progress=count;
        setStyle(parts.bar,'display',pr?'block':'none');
        if(pr)parts.fill.style.width=(pr[0]/pr[1])*100+'%';
        setText(parts.count,count);
      }
      setText(parts.distance,objectiveDistance(wp,P,parts.touch));
    }
    // terraform panel
    const tf = q('#tf');
    const terraforming=has('tf_ui');
    tf.classList.toggle('hidden',!terraforming);
    if (terraforming) {
      if(!this.terraRows){
        const row=(lab,c)=>`<div class="tfrow"><span>${lab}</span><div class="vbar"><i style="background:${c}"></i></div><span></span></div>`;
        tf.innerHTML='<div class="head"><b>테라포밍</b><span class="big"></span></div>'+
          row('대기압','#edbb8a')+row('온도','#f48266')+row('수분','#85cde9')+row('생명','#b2d785');
        this.terraOverall=tf.querySelector('.big');
        this.terraRows=Array.from(tf.querySelectorAll('.tfrow'),(el,i)=>({
          key:['pressure','temp','water','bio'][i],bar:el.querySelector('i'),value:el.lastElementChild
        }));
      }
      setText(this.terraOverall,Math.floor(G.terraform.overall)+'%');
      for(const row of this.terraRows){
        const value=G.terraform.s[row.key];
        if(row.last===Math.floor(value))continue;
        row.last=Math.floor(value);
        row.bar.style.width=value+'%';
        setText(row.value,Math.floor(value)+'%');
      }
    }
    const col = q('#colony');
    col.classList.toggle('hidden',!hab);
    if (hab) {
      const p = G.buildings.power;
      const tankRisk=hab.blastIn>0;
      // In a preview, vehicle or garden the same touch buttons have different jobs.
      const release = !G.input.touchMode ? '' : G.buildings.ghost ? '건설 취소' :
        G.expedition?.riding || G.player.boarding ? '하차' : G.buildings.farm?.enabled ? '농사 종료' : '';
      const minimum = p.cons * TANK_MIN_POWER;
      const tankGuide = !tankRisk ? '' : release ? `${release} 후 발전량 ${minimum} 이상 확보` : G.input.touchMode
        ? `발전량 ${minimum} 이상(더보기 → 건설) 또는 정제기 이용 → 철거`
        : `발전량 ${minimum} 이상(B) 또는 정제기 철거(F)`;
      const power=`${powerText(p.prod)} / ${p.cons}`;
      const warning = powerWarning(hab, p, release);
      const battery=p.cap ? chargeText(p.stored/p.cap*100)+'%' : '';
      const people=(has('ch4') || G.entities.colonists.length) ? G.entities.colonists.length+' / '+G.buildings.housing() : '';
      const buildings=G.buildings.list.length-(G.buildings.get('wreck')?1:0), shards=G.play?.count||0;
      const farm=G.buildings.farm;
      const beds=farm?.plots.length;
      const water=beds ? G.inv.count('water') : 0;
      const tending=beds ? farm.plots.reduce((n,b)=>n+(b.auto?1:0),0) : 0;
      // Compare the displayed values before constructing inline SVG strings.
      const summary=`${power}|${warning}|${battery}|${people}|${buildings}|${shards}|${tankGuide}|${beds}|${tending}|${water}`;
      if(this.colonyPanel!==summary){
        this.colonyPanel=summary;
        col.innerHTML=`<span>${IC.power} ${power}${warning?` <b style="color:#ff9aa6">${warning}</b>`:''}</span>`+
          (battery?`<span>${IC.battery} ${battery}</span>`:'')+
          (people?`<span>${IC.people} ${people}</span>`:'')+
          `<span>${IC.build} ${buildings}</span>`+(shards?`<span>${IC.shard} ${shards} / 20</span>`:'')+
          (beds?`<span style="color:#7cdfff">물 ${water}</span><span style="color:#bcf79a">자동 재배 ${tending}/${beds}</span>`:'')+
          (tankRisk?`<div style="flex-basis:100%;word-break:keep-all"><b style="color:#ff9aa6">거주 모듈 폭발까지 <time></time>초</b><br>${tankGuide}</div>`:'');
        this.tankClock=tankRisk ? col.querySelector('time') : null;
      }
      if(tankRisk)setText(this.tankClock,String(hab.blastIn));
    }
    this.positionPanels?.();
    if(rover?.riding){this.selT-=dt;setHidden(pin,true);}
    else this.onFoot(dt,P,rover,wp,pin,eAction,showOre);
    updateCometGuide(this);
    // floats
    this.updateFloats(dt);
    // dialogue
    this.updateDialog(dt);
    this.field?.update();
    // click to play
    const hint = G.mode === 'play' && !G.menu && !G.input.locked && !G.input.touchMode && !P.dead && !this.overlay &&
      !G.testMode;
    if (hint) {
      const text = '클릭으로 시점 조작';
      if (this.ctp.textContent !== text) this.ctp.textContent = text;
    }
    this.ctp.classList.toggle('hidden', !hint);
  }

  onFoot(dt,P,rover,wp,pin,eAction,showOre) {
    const q=this.q;
    // hotbar
    const inv = G.inv;
    const views = this.slotViews ??= this.slots.map(s=>({img:s.querySelector('img'),label:s.querySelector('.n')}));
    for (let i = 0; i < 9; i++) {
      const k = inv.hotbar[i] || null, s = this.slots[i], view = views[i];
      if (i === inv.sel || i === this.lastSel) s.classList.toggle('sel', i === inv.sel);
      if(view.key!==k){
        view.key=k;
        s.classList.toggle('unused',!k);
        if(k)view.img.src=itemIcon(k,64);
        view.img.dataset.k=k||'';
        view.img.style.visibility=k?'visible':'hidden';
      }
      const count=k && ITEMS[k].kind!=='tool' ? inv.count(k) : '';
      const label=k==='drill' ? (has('drill3')?'III':has('drill2')?'II':'') : count;
      if(view.value!==label){view.value=label;setText(view.label,String(label));}
      const empty=count===0 || (k==='blaster' && !has('blaster'));
      if(view.empty!==empty){view.empty=empty;s.classList.toggle('empty',empty);}
    }
    if (this.lastSel !== inv.sel || this.lastSelK !== inv.selected()) { this.lastSel = inv.sel; this.lastSelK = inv.selected(); this.selT = 1.6; this.selVisible=null; const k = inv.selected(); q('#selname').textContent = k ? ITEMS[k].name : ''; }
    this.selT -= dt;
    if (this.selVisible !== (this.selT > 0)) {
      this.selVisible=this.selT>0;
      q('#selname').style.opacity = this.selT > 0 ? 1 : 0;
    }
    // crosshair + mining ring
    const cross = q('#cross'); cross.classList.toggle('gun', inv.selected() === 'blaster');
    const ring = q('#ring'); const prog = P.mine.key ? clamp(P.mine.prog, 0, 1) : 0;
    if(this.ringProgress!==prog){
      this.ringProgress=prog;
      ring.setAttribute('stroke-dasharray', `${prog * 100.5} 200`);
    }
    setStyle(cross,'display',G.mode === 'play' && !G.menu ? 'block' : 'none');
    const miningGoal=this.focusBlock(P,wp,prog);
    setHidden(pin,!showOre || !!miningGoal);
    // prompt
    const pr = q('#prompt');
    const interactive=G.mode==='play' && !G.menu && !G.buildings.ghost;
    const crate=interactive && G.entities.crateInReach(P.p);
    let ptxt = null;
    if (interactive) {
      if (P.lookBuilding) {
        const b = P.lookBuilding;
        ptxt = `<b>F</b>${b.def.name}`;
        if (b.fateOff) ptxt += ' · 일시 정지';
        else if (b.damaged) {
          const short = REPAIR_COST.iron - inv.available('iron');
          ptxt += ' 수리 · ' + (short > 0 ? `<span style="color:#ff9aa6">철판 ${short}장 부족</span>` : `철판 ${REPAIR_COST.iron}장`);
        } else if (b.type === 'comet' && !b.used && !G.events?.comet && b.build >= 1) {
          ptxt += b.eff < MIN_POWER ? ' · 전력 부족' : ' · 호출 가능';
        }
      }
      else if (!G.rally && P.nearbyWreck()) ptxt = '<b>F</b>'+callsign()+' 기체 점검';

      if (crate) ptxt = '<b>F</b>보급 캡슐 열기';
    }
    if(rover?.nearby && interactive && pin.hidden)
      ptxt=(ptxt?.includes('<b>F')?ptxt+'　':'')+'<b>R</b>로버 탑승　<b>E</b>'+eAction;
    if((miningGoal || prog>0) && !crate)ptxt=null;
    if(G.rally && !pin.hidden && !P.lookBuilding && interactive && wp?.key && !crate)ptxt=null;
    if (interactive && !ptxt && !P.swimming && !miningGoal && !prog) ptxt = G.wildlife?.hint;
    if (interactive && rover && !prog && P.boarding) {
      ptxt = '수상 보드 · '+Math.round(P.speed*3.6)+' km/h　<b>Shift</b>가속　<b>Space</b>제동　<b>R</b>내리기';
    } else if (interactive && P.swimming && P.submerged && P.lowO2) {
      ptxt = '<b>Space</b>수면으로' + (G.inv.available('o2can') ? '　<b>E</b>산소통' : '');
    } else if (interactive && !ptxt && !prog) {
      // Keep the drill or interaction cue at the surface. Wading has no dive input.
      const swim = '<b>Space</b>수면으로　<b>Z</b>잠수';
      if (P.swimming && needsDive(P,this.trackedDeposit)) ptxt = '<b>Z</b>길게 눌러 잠수';
      else if (rover && !rover.nearby && canLaunchBoard(P,G.water.level))
        ptxt = '<b>R</b>수상 보드' + (P.swimming ? '　'+swim : '');
      else if (P.swimming && (!P.submerged || P.diveTime < 4)) ptxt = swim;
    }
    if(interactive && walkingFarm()?.enabled) ptxt=G.buildings.farm.prompt;
    if (interactive && G.wildlife?.warning) ptxt = G.wildlife.warning;
    if (P.swimming && G.input.touchMode && this.field?.diveJob && ptxt?.startsWith('<b>F</b>'))
      ptxt = ptxt.replace('<b>F</b>', '<b>더보기 → 이용</b>');
    pr.classList.toggle('hidden', !ptxt);
    if (ptxt && (pr.dataset.hint !== ptxt || this.promptTouch !== G.input.touchMode ||
        (G.input.touchMode && this.promptSwim !== P.swimming))) {
      this.promptTouch = G.input.touchMode;
      this.promptSwim = P.swimming;
      pr.dataset.hint = ptxt;
      pr.innerHTML = this.promptTouch ? touchPrompt(ptxt) : ptxt;
    }
  }

  // notifications
  pickup(k, n) {
    const f = this.q('#feed');
    const ex = this.feedItems.find((x) => x.k === k && x.t > 0);
    if (ex) { ex.n += n; ex.t = 3; ex.el.querySelector('span').textContent = `+${ex.n} ${ITEMS[k].name}`; ex.el.style.animation = 'none'; void ex.el.offsetWidth; ex.el.style.animation = ''; return; }
    const el = h('div', 'it' + (ITEMS[k].rare ? ' rare' : ''), `<img src="${itemIcon(k, 32)}"><span>+${n} ${ITEMS[k].name}</span>`);
    f.appendChild(el);
    const it = { k, n, el, t: 3 }; this.feedItems.push(it);
    if (this.feedItems.length > 6) { const o = this.feedItems.shift(); o.el.remove(); }
    const tick = () => { it.t -= 0.1; if (it.t <= 0) { el.style.transition = 'opacity .4s'; el.style.opacity = 0; setTimeout(() => { el.remove(); this.feedItems = this.feedItems.filter((x) => x !== it); }, 400); } else setTimeout(tick, 100); };
    setTimeout(tick, 100);
  }
  toast(msg, kind = '', facility = null) {
    msg = noEmoji(msg);
    if (G.input?.touchMode && typeof msg === 'string' && !msg.includes('<')) {
      msg = touchAdvice(msg);
      // The new objective is already shown. Keep the checkmark compact.
      if (msg.startsWith('✔ ')) msg = msg.split(' — ')[0];
    }
    const t = h('div', 'toast ' + kind, msg); const box = this.q('#toasts');
    if (facility) {
      Array.from(box.children).find(el => el.facility === facility)?.remove();
      t.facility = facility;
    }
    box.appendChild(t);
    while(box.children.length>2){
      const oldest=box.querySelector('.toast:not(.bad):not(.warn)');
      (oldest && oldest!==t?oldest:box.firstChild).remove();
    }
    setTimeout(() => { t.style.transition = 'opacity .5s'; t.style.opacity = 0; setTimeout(() => t.remove(), 500); }, 3400);
  }
  alert(title, sub, kind = '') {
    title = noEmoji(title); sub = noEmoji(sub);
    const a = this.alertEl; a.className = 'alert ' + kind; a.innerHTML = `<div class="t">${title}</div><div class="s">${sub}</div>`;
    a.style.opacity = 1; clearTimeout(this.alertT);
    // A new alert can arrive during the previous half-second fade.
    this.alertT = setTimeout(() => {
      a.style.opacity = 0;
      this.alertT = setTimeout(() => a.classList.add('hidden'), 500);
    }, 4200);
  }
  countdown(label, secs) {
    const c = this.q('#cd');
    c.classList.toggle('hidden',!label);
    if(label)setText(c,`${label} ${Math.ceil(secs)}초`);
  }
  bossBar(a) {
    const b = this.q('#boss');
    const on = !!(a && a.hp > 0); this.root.classList.toggle('hud-boss', on);
    if (!on) { b.classList.add('hidden'); return; }
    setText(b.querySelector('.name'), a.site?.key === 'titan' ? '절벽왕 · ' + a.site.region : '결정 여왕 — 오래된 주인');
    b.classList.remove('hidden'); b.querySelector('i').style.width = (a.hp / a.maxHp) * 100 + '%';
  }
  lootPopup(title, loot) {
    this.toast(`<b>${title}</b><br>` + Object.entries(loot).map(([k, n]) => `<span class="chip ok"><img src="${itemIcon(k, 32)}">${ITEMS[k].name} ×${n}</span>`).join(' '), 'ok');
  }
  floatText(x, y, z, text, color = '#fff') {
    // Adjacent farm beds mature together. Combine the existing notifications
    // in the pickup list without changing inventory or obscuring the reticle.
    const crop = /^(.+) 자동 수확 · 식량 \+(\d+)$/.exec(text);
    if (!crop) return this.addFloat(x, y, z, text, 'txt', color, 1.6);
    if (!this.harvest) {
      const el = h('div', 'it harvest', `<img alt="" src="${itemIcon('food',32)}"><span></span>`);
      this.q('#feed').prepend(el);
      this.harvest = { label:el.querySelector('span'), crops:new Set(), total:0 };
      setTimeout(() => { el.remove(); this.harvest = null; }, 2000);
    }
    const batch = this.harvest;
    batch.crops.add(crop[1]);
    batch.total += Number(crop[2]);
    const name = batch.crops.size === 1 ? crop[1] : batch.crops.size + '종';
    setText(batch.label, `${name} 자동 수확 · 식량 +${batch.total}`);
  }
  damageNumber(x, y, z, n, crit) { this.addFloat(x + (Math.random() - 0.5), y, z + (Math.random() - 0.5), crit ? `${n}!` : `${n}`, 'dmg' + (crit ? ' crit' : ''), null, 0.9); }
  addFloat(x, y, z, text, cls, color, life) {
    const el = h('div', 'float ' + cls, text); if (color) el.style.color = color;
    // Keep the layout origin fixed as the camera moves and the number rises.
    el.style.left = el.style.top = '0';
    this.floatLayer.appendChild(el);
    this.floats.push({ el, p: new THREE.Vector3(x, y, z), t: 0, life, scaling: el.classList.contains('dmg') });
    if (this.floats.length > 40) { const f = this.floats.shift(); f.el.remove(); }
  }
  updateFloats(dt) {
    if(!this.floats.length)return;
    const cam = G.camera; const w = innerWidth, hh = innerHeight; const v = this.floatPoint ??= new THREE.Vector3();
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]; f.t += dt;
      if (f.t >= f.life) { f.el.remove(); this.floats.splice(i, 1); continue; }
      v.copy(f.p); v.y += f.t * 1.2;
      const dx = v.x - cam.position.x, dz = v.z - cam.position.z; v.y -= (dx * dx + dz * dz) * 0.0042;
      v.project(cam);
      if (v.z > 1) { setStyle(f.el, 'display', 'none'); continue; }
      setStyle(f.el, 'display', 'block');
      const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * hh;
      if ('translate' in f.el.style) f.el.style.translate = `${x}px ${y}px`;
      else { f.el.style.left = x + 'px'; f.el.style.top = y + 'px'; }
      if (f.scaling) {
        if (f.t < .3) f.el.style.transform = `translate(-50%,-50%) scale(${1 + (.3 - f.t) * 2})`;
        else { f.el.style.transform = ''; f.scaling = false; }
      }
      const opacity = (f.life - f.t) * 3;
      if (opacity < 1) f.el.style.opacity = opacity;
    }
  }

  // dialogue
  say(who, text, dur) {
    text = noEmoji(text);
    if (G.input?.touchMode && who === 'LUMI') text = touchAdvice(text);
    if (this.queue.length > 6) this.queue.splice(1, this.queue.length - 6);
    this.queue.push({ who, text, dur: dur || Math.max(3.2, text.length * 0.075 + 1.6) });
  }
  updateDialog(dt) {
    const d = this.dialog;
    if (!this.cur && this.queue.length) {
      this.cur = this.queue.shift(); this.cur.t = 0; this.cur.shown = 0;
      d.classList.remove('off'); d.classList.toggle('earth', this.cur.who === 'EARTH');
      d.querySelector('.who').textContent = this.cur.who === 'EARTH' ? 'EARTH CONTROL · 지구 관제' : this.cur.who === 'LUMI' ? 'LUMI · 동반 드론' : this.cur.who;
    }
    if (!this.cur) { this.talking = false; return; }
    const c = this.cur; c.t += dt;
    const n = Math.min(c.text.length, Math.floor(c.t * 38));
    if (n > c.shown) { c.shown = n; d.querySelector('.text').textContent = c.text.slice(0, n); if (n % 3 === 0) G.audio.play('typewriter', { volume: 0.25 }); }
    this.talking = n < c.text.length;
    if (c.t > c.dur + c.text.length / 38) { this.cur = null; if (!this.queue.length) d.classList.add('off'); }
  }

  // cinematic text / cards
  cineText(t, s, delay = 0) {
    const e = this.cineEl;
    clearTimeout(this.captionTimer);
    cancelAnimationFrame(this.captionFrame);
    if (!t) { e.style.opacity = 0; this.captionTimer=setTimeout(() => e.classList.add('hidden'), 800); this.skipEl.classList.add('hidden'); return; }
    this.captionTimer=setTimeout(() => {
      e.classList.remove('hidden'); e.style.opacity = 0; e.innerHTML = `<div class="t">${t}</div><div class="s">${s || ''}</div>`;
      this.captionFrame=requestAnimationFrame(() => (e.style.opacity = 1));
    }, delay * 1000);
  }
  bigCount(n) { const e = h('div', 'bigcount', n); this.root.appendChild(e); setTimeout(() => e.remove(), 1000); }
  chapterCard(n, name, sub) {
    const e = h('div', 'chapter', `<div class="n">CHAPTER ${n}</div><div class="name">${name}</div><div class="line"></div><div class="sub">${sub}</div>`);
    this.root.appendChild(e); setTimeout(() => e.remove(), 4000);
  }
  chapterDone(n, name) {
    const e = h('div', 'chapdone', `<div class="t">CHAPTER ${n} COMPLETE</div><div class="s">${name} — 완료</div>`);
    this.root.appendChild(e); setTimeout(() => e.remove(), 4600);
  }
  objective() { const o = this.q('#obj'); o.classList.remove('flash'); void o.offsetWidth; o.classList.add('flash'); }
  showDeath() {
    if(G.mode==='dead'){
      this.closeAll(false);this.hud(false);G.input.unlock();
      const secs=Math.floor(G.stats.playTime);
      const demo=G.testDeck?.demo;
      const preview=!demo && !G.testMode && G.noSave && G.showcase;
      this.deathEl=h('div','death missionLost',`<div id="lostTitle" class="t">${demo?'데모 종료':preview?'챕터 시연 종료':'원정 종료'}</div>
        <div id="lostReason" class="s">${G.player.o2<=0?'산소 고갈':'슈트 파손'}　·　${G.rally?G.rally.objective().title:'CH '+(preview || G.quests.ci+1)}　·　${Math.floor(secs/60)}분 ${secs%60}초</div>
        <div id="lostSave" class="s">${demo?'데모는 저장되지 않습니다.':G.testMode?'테스트가 끝났습니다. 일반 원정 기록은 그대로 유지됩니다.':preview?'시연 진행은 저장되지 않습니다. 타이틀에서 ‘챕터 선택’으로 다시 시작하세요.':G.save.has()?'마지막 저장 기록에서 다시 도전할 수 있습니다.':'저장된 기록이 없습니다.'}</div>
        <button class="btn gold big">${demo?'이 구간 다시 시작':G.testMode?'이 지점에서 다시 테스트':'타이틀로 돌아가기'}</button>`);
      this.deathEl.setAttribute('role','dialog');
      this.deathEl.setAttribute('aria-labelledby','lostTitle');
      this.deathEl.setAttribute('aria-describedby','lostReason lostSave');
      const retry=this.deathEl.querySelector('button');
      retry.onclick=()=>G.testMode ? G.testDeck.replay() : location.reload();
      this.root.appendChild(this.deathEl);
      retry.focus();
      return;
    }
    this.deathEl = h('div', 'death', `<div class="t">슈트 기능 정지</div><div class="s">${G.player.o2 <= 0 ? '산소가 바닥났습니다' : '치명상을 입었습니다'} — 거주 모듈에서 재가동합니다...</div>`);
    this.root.appendChild(this.deathEl);
  }
  hideDeath() { if (this.deathEl) this.deathEl.remove(); this.deathEl = null; }
  ghostHint(type) {
    const g = this.q('#ghost');
    if (!type) { g.classList.add('hidden'); return; }
    // A preview can also start outside the build menu.
    this.buildCat = BUILDINGS[type].cat;
    g.classList.remove('hidden');
    g.innerHTML = `<div class="planning"><b>${BUILDINGS[type].name}</b><span class="st"></span></div>
      <div class="buildKeys"><span><kbd>클릭</kbd> 건설</span><span><kbd>R</kbd> 회전</span><span><kbd>B</kbd> 취소</span><span><kbd>Shift</kbd> 연속 건설</span></div>`;
  }
  ghostStatus(res) {
    const s = this.q('#ghost .st');
    if(s)setLabel(s, res.ok ? 'st ok' : 'st bad', res.ok ? '건설 가능' : res.reason || '건설 불가');
  }

  // input / menus
  get quickCraft(){return !G.expedition?.riding && !G.player?.submerged && (!G.rally || !!G.inv.pinned);}
  key(e) {
    const c = e.code;
    if (G.mode === 'title' && !this.overlay) {
      if (c === 'Escape') this.cancelStart?.();
      this.navigation.title(e);
      return;
    }
    if (c === 'Escape' && this.overlay) {
      // Only the same press that released pointer lock is ignored. Keyup
      // clears this guard, so a quick second Esc still resumes the game.
      if (this.overlayName === 'pause' && this.lockLostAt != null && performance.now() - this.lockLostAt < 400) return;
      this.navigation.back(true);
      return;
    }
    if (G.mode === 'cinematic' || G.mode === 'ending') { if (c === 'Space' || c === 'Enter' || c === 'Escape') G.cine.skip(); return; }
    if (G.mode !== 'play' || G.player.dead) return;
    if(c==='Escape'){
      if(G.buildings.ghost)G.buildings.cancelGhost();
      // Some hosts send Escape without releasing pointer lock. openPause
      // also unlocks the cursor, and onLock ignores the already open panel.
      else this.openPause();
      return;
    }
    if(c==='KeyK' && G.showcase===3 && !this.overlay && !G.buildings.ghost){
      this.returnShip();
      return;
    }
    if(c==='KeyT' && G.expedition && !G.buildings.ghost){
      if(this.overlayName==='expedition') this.closeAll(true);
      else if(!this.overlay || this.overlay.querySelector('.raceWindow [data-surveys]')) this.openExpedition();
      return;
    }
    if(c==='KeyE'){
      if(G.buildings.ghost)return;
      if(this.overlay)this.closeAll(true);
      // Keep direct access to pinned recipes and the original chapter lessons.
      else if(this.quickCraft)this.openCraft();
      else this.openLumi();
      return;
    }
    if(G.expedition?.riding && c==='KeyB')return;
    if(c==='KeyJ' && G.buildings.ghost)return;
    if(G.expedition?.riding && G.rally && c==='KeyJ'){
      // Lumi cannot lead a driver on foot. Keep the active rover route.
      if(!this.overlay)this.toast('R로 내린 뒤 J로 기체 정비 · 로버 경로는 T');
      return;
    }
    if (c === 'KeyB') { if (G.buildings.ghost) { G.buildings.cancelGhost(); return; } if (this.overlay && this.overlayName === 'build') this.closeAll(true); else this.openBuild(); }
    else if (c === 'KeyM') { if (this.overlay && this.overlayName === 'map') this.closeAll(true); else this.openMap(); }
    else if (c === 'KeyJ' && G.rally) {
      if (this.overlay?.querySelector('.raceWindow')) this.closeAll(true);
      else if(!this.overlay) this.openRally();
    }
    else if (c === 'KeyJ') { if (this.overlay && this.overlayName === 'journey') this.closeAll(true); else this.openJourney(); }
    else if (c === 'KeyH' || c === 'F1') {
      if (c === 'F1') e.preventDefault();
      if (this.overlayName === 'help') this.navigation.back(); else this.openHelp();
    }
    else if (c === 'KeyF' && ['lumi','building'].includes(this.overlayName)) {
      // Closing can return control before the next frame. Don't interact a second time.
      G.input.pressed.delete(c);
      this.closeAll(true);
    }
  }
  onLock(locked) {
    if (G.testDeck?.paused) return;
    const now = performance.now();
    // A pending lock may finish after the player has opened another menu.
    if (this.overlay) { if (locked) G.input.unlock(); return; }
    if (locked) { this.lockGainedAt = now; return; }
    // the mouse was grabbed back a moment ago by closing a window with Esc and the same Esc press let it go again:
    // that is not a request to pause, so just show the click prompt
    if (!G.input.free && now - this.lockGainedAt < 700 && now - this.escCloseAt < 1500) return;
    // Esc while placing a building means "cancel placement", not "pause": the click prompt brings control back
    if (G.mode === 'play' && G.buildings.ghost) { G.buildings.cancelGhost(); return; }
    if (G.mode === 'play' && !G.player.dead) { this.lockLostAt = now; this.openPause(); }
  }
  openLumi(){ openLumi(this); }
  open(name, panel) {
    // A field menu can open during the title's one-second fade above the HUD.
    if (G.mode === 'play' && this.titleEl?.isConnected && this.titleEl.style.opacity === '0') this.titleEl.remove();
    this.field?.hide();
    const restore = this.navigation.remember(name);
    const fromPause = this.overlayName === 'pause' && (name === 'help' || name === 'journey');
    this.relockOnEscUp = false;
    attachLumi(this,name,panel);
    // Refresh recipes in place so fast batches do not replay the opening
    // animation, lose scroll position or trigger the close/open sound pair.
    if(name==='craft' && this.overlayName===name && this.overlay){
      panel.style.animation='none';
      this.overlay.replaceChildren(panel);
      this.navigation.open(panel, restore);
      return;
    }
    this.closeAll(false);
    G.menu = name; this.overlayName = name;
    if (fromPause) G.paused = true;
    const ov = h('div', 'overlay'); ov.appendChild(panel);
    // over the title screen, panels go to the body above it (the HUD layer sits under the title)
    (G.mode === 'title' ? document.body : this.root).appendChild(ov);
    if (G.mode === 'title') {ov.style.zIndex = 60;this.titleEl.inert=true;}
    ov.addEventListener('mousedown', (e) => {
      if (e.target !== ov || e.button !== 0) return;
      if (this.navigation.pausePage || this.navigation.panel?.returnFromHelp) e.preventDefault(); // Keep the restored focus.
      this.navigation.back();
    });
    this.overlay = ov;
    this.navigation.open(panel, restore);
    G.input.unlock({menu:true});
    G.audio.play('ui_open');
  }
  closeAll(relock, escape = false) {
    if (this.overlay) {
      this.overlay.remove(); this.overlay = null; G.audio.play('ui_close');
      if(G.mode==='title' && this.titleEl)this.titleEl.inert=false;
      this.navigation.close();
    }
    G.menu = null; this.overlayName = null; G.paused = false;
    if (relock && G.mode === 'play') {
      if (escape || G.input.down('Escape')) { this.relockOnEscUp = true; this.escCloseAt = performance.now(); } else G.input.lock();
    }
  }
  panel(title, body, cls = '') {
    const p = h('div', 'panel ' + cls);
    p.innerHTML = `<div class="ph"><h2>${title}</h2><button type="button" class="x">Esc 닫기</button></div>`;
    p.querySelector('.x').onclick = () => this.navigation.back();
    const pb = h('div', 'pb'); p.appendChild(pb);
    if (typeof body === 'string') pb.innerHTML = body; else pb.appendChild(body);
    return p;
  }

  focusBlock(p,wp,progress){
    const card=this.q('#digFocus'),t=p.target;
    setHidden(card,!p.outline.visible || !t || !!G.menu || G.mode!=='play' || !!G.buildings.ghost || !!G.expedition?.riding);
    if(card.hidden)return;
    const bar = this.focusBar ??= card.querySelector('progress');
    // At the landing site the rover sits just right of the reticle. Keep
    // its silhouette and the first piece of salvage visible together.
    card.classList.toggle('repairTarget',!!(G.rally&&!G.rally.repaired&&wp?.key&&!p.placement&&BLOCKS[t.id]?.drop===wp.key));
    if(p.placement){
      const key=G.inv.selected(),item=ITEMS[key],blocked=p.placement.blocked;
      const hint=(blocked?'설치 불가':G.input.touchMode?'설치 버튼':'클릭 설치')+'　보유 '+G.inv.count(key);
      if(this.focusLabel!==key+hint){
        this.focusLabel=key+hint;
        card.querySelector('strong').textContent=item.name;
        card.querySelector('small').textContent=hint;
        card.classList.toggle('locked',blocked);
        const img=card.querySelector('img');img.hidden=false;img.src=itemIcon(key,64);
        setHidden(bar,true);
      }
      return false;
    }
    const def=BLOCKS[t.id],drop=ITEMS[def.drop];
    const wanted=!!wp?.key && def.drop===wp.key;
    const tier=(def.tier||1)>p.drillTier;
    const locked=tier||def.hard===Infinity;
    const count=drop?G.inv.count(def.drop):0;
    const title=def.name+(drop&&!def.name.includes(drop.name)?' → '+drop.name:'');
    const action=p.drillTier===3?(p.wideDig?'3×3':'한 칸')+(G.input.touchMode?' · 더보기에서 전환':' · C 전환'):showMiningClick()?(G.input.touchMode?'채광 길게':'좌클릭 길게'):'';
    const hint=tier?'드릴 Mk.'+(def.tier===2?'II':'III')+' 필요':locked?'채굴 불가':
      [wanted&&'목표',action,drop&&'보유 '+count].filter(Boolean).join('　');
    const id=title+hint;
    if(id!==this.focusLabel){
      this.focusLabel=id;
      card.querySelector('strong').textContent=title;
      card.querySelector('small').textContent=hint;
      card.classList.toggle('locked',locked);
      const img=card.querySelector('img');img.hidden=!drop;
      if(drop)img.src=itemIcon(def.drop,64);
    }
    setHidden(bar,locked);
    if(this.focusProgress!==progress){this.focusProgress=progress;bar.value=progress;}
    return wanted;
  }
  processingButton(parent,cost,refresh){
    if(G.inv.has(cost)) return;
    const steps=G.inv.processing(cost);
    if(!steps?.length) return;
    const result={};
    for(const id of steps){
      const r=RECIPES.find(r=>r.id===id);
      for(const [k,n] of Object.entries(r.in)) result[k]=(result[k]||0)-n;
      for(const [k,n] of Object.entries(r.out)) result[k]=(result[k]||0)+n;
    }
    const label=sign=>Object.entries(result).filter(([,n])=>n*sign>0).map(([k,n])=>ITEMS[k].name+' ×'+Math.abs(n)).join(' · ');
    const btn=h('button','btn processMissing','부족분 가공');
    btn.title=label(-1)+' → '+label(1);
    btn.onclick=e=>{
      e.stopPropagation();
      if(!G.inv.processMissing(cost)) return;
      G.audio.play('craft');
      if(this.overlayName==='craft')this.receipt='<strong>가공 완료</strong>'+label(1);
      else this.toast('가공 완료 · '+label(1));
      refresh();
    };
    parent.appendChild(btn);
    return btn;
  }
  // crafting / inventory
  openCraft(tab) {
    const inv=G.inv, prior=this.overlayName==='craft'?this.overlay:null;
    const tutorial=G.quests?.active?G.quests.step?.craftHint:null;
    if(!prior){
      this.craftFilter=null;this.receipt=null;
      this.recipeID=tab?null:(inv.pinned||tutorial);
    }
    const hint=RECIPES.find(r=>r.id===this.recipeID);
    this.craftTab=tab||hint?.cat||this.craftTab||'가공';
    const body = h('div', 'workbench');
    const left = h('div', 'col');
    const keys = Object.keys(inv.items).filter(k=>inv.items[k]>0);
    left.innerHTML='<h3>가방 <small>'+keys.length+'종</small></h3>';
    if(this.receipt){
      const result=h('div','receipt',this.receipt);
      result.setAttribute('role','status');
      left.appendChild(result);
    }
    const grid = h('div', 'invgrid scroll'); left.appendChild(grid);
    grid.setAttribute('role','group');
    grid.setAttribute('aria-label','가방');
    for (const k of keys) {
      const c=h('button','icell',`<img src="${itemIcon(k,64)}" alt=""><span class="n">${G.inv.items[k]}</span><small>${ITEMS[k].name}</small>`);
      c.dataset.item=k;
      c.classList.toggle('chosen',this.craftFilter===k);
      grid.appendChild(c);
    }
    if (!keys.length) grid.innerHTML = '<div class="hint emptyBag">가방이 비었습니다.</div>';
    left.appendChild(bagControls(grid,inv,k=>{
      this.craftFilter=this.craftFilter===k?null:k;
      this.openCraft(this.craftTab);
    },()=>G.audio.play('ui_click')));
    const right = h('div', 'col'); right.style.flex = '1';
    const tabs = h('div', 'tabs');
    for (const t of ['가공', '블록', '소모품', '장비']) {
      const selected = !this.craftFilter && t === this.craftTab;
      const b = h('button', 'tab' + (selected ? ' on' : ''), t);
      b.setAttribute('aria-pressed', String(selected));
      b.onclick = () => { this.craftFilter=null;this.recipeID=null;this.receipt=null;this.craftTab = t; this.openCraft(t); }; tabs.appendChild(b);
    }
    right.appendChild(tabs);
    if(this.craftFilter){
      const clear=h('button','showAll',ITEMS[this.craftFilter].name+' 조합 보기　×');
      clear.onclick=()=>{this.craftFilter=null;this.openCraft(this.craftTab);};
      right.appendChild(clear);
    }
    const matches=RECIPES.filter(r=>this.craftFilter?!!r.in[this.craftFilter]:r.cat===this.craftTab);
    const view=this.craftFilter||this.craftTab;
    const sameView=prior && this.craftView===view;
    // Freeze the order while browsing, including when a craft changes the stock.
    if(!sameView){
      const priority=r=>r.id===tutorial?3:!inv.recipeVisible(r)?0:inv.batches(r)?2:1;
      this.orderedRecipes=matches.sort((a,b)=>priority(b)-priority(a));
    }
    const book=h('div','book');
    right.appendChild(book);
    recipeBook(this,book,this.orderedRecipes,tutorial);
    body.append(left,right);
    const scroll=sameView && prior.querySelector('.recipes')?.scrollTop;
    const oldGrid=prior?.querySelector('.invgrid');
    const bagTop=oldGrid?.scrollTop, bagLeft=oldGrid?.scrollLeft;
    const priorCard=prior?.querySelector('.rcard');
    const detailScroll=priorCard?.dataset.recipe===this.recipeID ? priorCard?.scrollTop : 0;
    this.craftView=view;
    this.open('craft',this.panel('작업대와 가방',body,'craftWindow'));
    if(bagTop)grid.scrollTop=bagTop;
    if(bagLeft)grid.scrollLeft=bagLeft;
    const list=book.querySelector('.recipes');
    if(scroll && list)list.scrollTop=scroll;
    const current=list?.querySelector('[aria-pressed=true]');
    if(current)current.scrollIntoView({block:'nearest',inline:'nearest'});
    if(detailScroll)book.querySelector('.rcard')?.scrollTo(0,detailScroll);
  }
  doCraft(id, n) {
    const made = G.inv.craft(id, n);
    if(made)G.player.assistDrone('craft');
    if (made) {
      G.audio.play('craft');
      const r = RECIPES.find((x) => x.id === id);
      if(r.flag){
        this.receipt='<strong>'+r.name+'</strong>장착 완료';G.audio.play('levelup');
      }else{
        const [k,qty]=Object.entries(r.out)[0];
        this.receipt='<strong>'+ITEMS[k].name+' '+qty*made+'개 제작 완료</strong>가방에 총 '+G.inv.count(k)+'개';
      }
      this.recipeID=id;
      G.quests.event('craft', id);
    } else G.audio.play('ui_error');
    this.openCraft(this.craftTab);
  }

  // build menu
  openBuild(cat) {
    const previous = this.buildCat;
    this.buildCat = cat || previous || '생존';
    const body = h('div', 'col'); body.style.flex = '1';
    const tabs = h('div', 'tabs');
    // Keep the initial checkpoint designs available after demolition.
    const available = d => !d.req || has(d.req) || (G.rally?.tries && d.req === 'ch3') ||
      rallyCityDesign(d) ||
      (G.testMode && G.testSettlement?.buildings.some(b => b.def === d));
    for (const c of BUILD_CATS) {
      const any = Object.values(BUILDINGS).some((b) => b.cat === c && available(b));
      if (!any) continue;
      const t = h('button', 'tab' + (c === this.buildCat ? ' on' : ''), c);
      t.type = 'button'; t.setAttribute('aria-pressed', String(c === this.buildCat));
      t.onclick = () => this.openBuild(c); tabs.appendChild(t);
    }
    const garden = fieldGarden(this);
    if (garden) tabs.appendChild(garden);
    body.appendChild(tabs);
    const cards = h('div', 'bcards scroll');
    for (const [k, d] of Object.entries(BUILDINGS)) {
      if (d.cat !== this.buildCat) continue;
      const unlocked = available(d);
      if(G.rally && !unlocked)continue;
      const can = unlocked && Object.entries(d.cost).every(([key,n])=>G.inv.craftStock(key)>=n);
      const c = h('div', 'bcard' + (can ? ' can' : '') + (unlocked ? '' : ' locked'));
      const pw = d.power > 0 ? `<span class="pw plus">${IC.power}+${d.power}</span>` : d.power < 0 ? `<span class="pw minus">${IC.power}${d.power}</span>` : '';
      c.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><span class="em">${thumbImg(k)}</span><span class="meta">${d.size[0]}×${d.size[1]} ${pw} ${G.buildings.count(k) ? '· 보유 ' + G.buildings.count(k) : ''}</span></div>
        <button type="button" class="nm" data-build="${k}" ${unlocked ? '' : 'disabled'}>${unlocked ? d.name : '잠김'}</button><div class="ds">${unlocked ? (G.input.touchMode ? touchObjective(d.desc) : d.desc) : '이야기를 진행하면 해금'}</div><div class="chips">${chips(d.cost, 1, true)}</div>`;
      if(unlocked) this.processingButton(c,d.cost,()=>{
        this.openBuild(this.buildCat);
        // The processing button is gone. Return to the same building after scroll restoration.
        const target=this.overlay?.querySelector(`[data-build="${k}"]:enabled`);
        target?.closest('.bcard').querySelector('.ds')?.prepend('가공 완료 · ');
        target?.focus({preventScroll:true});
        target?.scrollIntoView({block:'nearest',inline:'nearest'});
      });
      c.onclick = () => { if(!unlocked) return; this.closeAll(true); G.buildings.startGhost(k); };
      cards.appendChild(c);
    }
    body.appendChild(cards);
    const hold = G.rally?.repaired === false && !G.inv.unlimited && G.rally.target;
    body.appendChild(h('div','hint',hold
      ? '응급 수리용 ' + Object.entries(hold).map(([k,n])=>ITEMS[k].name+' '+n+'개').join(' · ') + ' 제외'
      : G.input.touchMode ? '건물을 고른 뒤 설치할 땅을 조준하고 건설을 누르세요.' : '건물을 고르고 설치할 땅을 클릭하세요.'));
    const prior = previous===this.buildCat && this.overlayName==='build' ? this.overlay : null;
    const scroll = prior?.querySelector('.bcards')?.scrollTop;
    const page = prior?.querySelector('.pb')?.scrollTop;
    this.open('build', this.panel('건설 <span style="opacity:.5;font-size:13px">B</span>', body));
    if(scroll)this.overlay.querySelector('.bcards').scrollTop=scroll;
    if(page)this.overlay.querySelector('.pb').scrollTop=page;
  }

  // building panel
  openBuilding(b, selectedPart) {
    if (b.type === 'wreck') return this.repairPanel();
    const d = b.def;
    const single = b.type !== 'launchpad' && b.type !== 'lab';
    const body = h('div', single ? 'binfo' : 'facilityDetails');
    if (single) body.style.cssText = 'display:flex;gap:24px;flex:1;min-height:0';
    const info = h('div', single ? 'col' : 'col binfo');
    const art = thumbImg(b.type, 'bthumb big');
    if (single) body.appendChild(h('div', 'em', art));
    const online = !b.damaged && b.build >= 1;
    const supply = online ? b.eff : 0;
    let effTxt = '—';
    if (d.power > 0) {
      const output = d.solar ? powerText(d.power * clamp(G.sky.sunDir.y * 1.8 + 0.1, 0, 1) * (1 - G.env.storm * 0.75)) : d.power;
      effTxt = online && output ? '+' + output : '0';
    } else if (d.power < 0) {
      // Never round a stalled beacon up to the activation threshold.
      effTxt = Math.floor(supply * 1000) / 10 + '%';
    }
    let status = b.status, description = d.prod ? '기본 성능 · ' + d.desc : d.desc;
    if (b.type === 'launchpad') description = '기체의 부품과 연료를 점검하고 발사를 준비합니다.';
    const beacon = b.type === 'comet' && !b.used && !G.events?.comet;
    if (b.fateOff) status = '일시 정지';
    else if (b.damaged) {
      status = '파손';
      if (b.type === 'hab') description = `수리 후 발전량 +${d.power} · 산소 공급 반경 ${d.ls}m`;
      if (beacon) description = `수리 후 전력이 ${MIN_POWER * 100}% 이상이면 혜성을 호출할 수 있습니다.`;
    } else if (!online) status = '건설 중';
    else if (b.type === 'greenhouse' && b.nursery) {
      description = '기체에서 가져온 첫 모판은 정전 중에도 식량 2개까지 자랍니다.';
    } else if (beacon && supply < MIN_POWER) {
      status = `호출에 전력 ${MIN_POWER * 100}% 이상 필요`;
      if (!G.buildings.power.prod && G.buildings.list.some(g => g.damaged && g.def.power > 0))
        description = '파손된 발전 시설을 조준하고 F를 눌러 수리하세요.';
    }
    let production = '';
    if (d.prod) {
      const rate = productionRate(b, G.entities?.colonists?.length ?? G.buildings.population);
      // An extractor later in the update order may have delivered water
      // after this refinery checked its input. Read the finished inventory.
      const lines = Object.entries(d.prod);
      const full = lines.every(([key,[amount]]) => G.inv.room(key) < amount);
      const blocked = d.use && G.buildings.feedBlock(d.use);
      const running = rate && !full && !blocked;
      if (rate) status = full ? '저장 한도 도달' : blocked || (b.nursery ? '보온 재배 중' : '가동 중');
      else if (online && supply >= MIN_POWER && d.needPop) status = `이주민 ${d.needPop}명 필요`;
      const outputs = lines.map(([key,[amount,period]]) => {
        const item = `${ITEMS[key].name} ${amount}`;
        if (!running) return item;
        if (G.inv.room(key) < amount) return item + ' · 저장 한도';
        const left = (period - (b.timers[key] || 0)) / rate;
        return item + (left <= 0 ? ' · 재개 즉시' : ` · 약 ${Math.ceil(left)}초 후`);
      });
      production = `<div class="statline"><span>${running ? '다음 생산' : '생산 품목'}</span><b>${outputs.join(', ')}</b></div>`;
    }
    info.innerHTML = `${single ? '' : `<div class="em">${art}</div>`}<h3 style="margin:6px 0 4px">${d.name}</h3><div class="hint" style="margin:0 0 10px">${G.input.touchMode ? touchObjective(description) : description}</div>
      <div class="statline"><span>내구도</span><b>${Math.ceil(b.hp)} / ${b.maxHp}</b></div>
      <div class="statline"><span>${d.power > 0 ? '현재 발전량' : '전력'}</span><b>${effTxt}</b></div>
      ${status ? `<div class="statline"><span>상태</span><b>${status}</b></div>` : ''}
      ${d.ls ? `<div class="statline"><span>생명유지 반경</span><b>${!online || (b.type === 'oxygen' && supply < MIN_POWER) ? '작동 중단' : d.ls + 'm'}</b></div>` : ''}
      ${d.housing ? `<div class="statline"><span>수용 인원</span><b>${online ? d.housing : 0}명</b></div>` : ''}
      ${production}
      ${b.type === 'battery' ? `<div class="statline"><span>기지 저장 전력</span><b>${chargeText(G.buildings.power.stored)} / ${G.buildings.power.cap}</b></div>` : ''}`;
    const acts = h('div', 'btns'); acts.style.marginTop = '14px'; acts.style.flexWrap = 'wrap';
    if (b.hp < b.maxHp) {
      const action = b.damaged ? '수리' : '보수';
      const have = G.inv.available('iron'), need = REPAIR_COST.iron, short = need - have;
      const stock = short > 0 ? `<span class="short">${short}장 부족</span>` : G.inv.unlimited ? '소모 없음' : `보유 ${have}장`;
      info.appendChild(h('div', 'statline', `<span>${action} 비용</span><b>철판 ${need}장 · ${stock}</b>`));
      const process = this.processingButton(acts, REPAIR_COST, () => this.openBuilding(b));
      if (process) process.textContent = '가공 · ' + process.title;
      else if (short > 0 && !G.inv.craftStock('iron_ore')) {
        const track = h('button', 'btn', G.inv.pinned && G.inv.pinned !== 'iron' ? '철광석 추적으로 변경' : '철광석 추적');
        track.onclick = () => { G.inv.pinned = 'iron'; this.closeAll(true); };
        acts.appendChild(track);
      }
      const repair = h('button', 'btn gold', IC.wrench + ' ' + action);
      repair.disabled = short > 0;
      repair.setAttribute('aria-label', G.inv.unlimited ? action : `${action} · 철판 ${need}장 소모`);
      repair.onclick = () => {
        const reconnect = b.damaged && (d.power < 0 || !!d.store);
        if (!G.buildings.repair(b)) return;
        // Reconnect the repaired load or bank before inspecting it again.
        if (reconnect) this.closeAll(true);
        else this.openBuilding(b);
      };
      acts.appendChild(repair);
    }
    if (b.type === 'comet') {
      const c = h('button', 'btn gold big', b.used ? '혜성 유도 완료' : G.events?.comet ? '혜성 유도 중' : IC.comet + ' 혜성 호출');
      c.disabled = b.used || !!G.events?.comet || supply < MIN_POWER;
      c.onclick = () => { this.closeAll(true); G.events.startComet(b); }; acts.appendChild(c);
    }
    if (b.type === 'comms') {
      const canCall = () => !has('earth_contact') && (G.rally ? rallySignalReady(b) : has('ch4'));
      const c = h('button', 'btn gold big', IC.antenna + (has('earth_contact') ? ' 지구와 교신 중' : ' 지구와 교신'));
      c.disabled = !canCall();
      c.onclick = () => {
        if (!canCall()) return;
        this.closeAll(true);
        if (G.rally) inviteSettlers(); else this.earthCall();
      };
      acts.appendChild(c);
    }
    if (!['hab', 'launchpad', 'wreck'].includes(b.type)) {
      const label = '철거 (50% 환급)';
      const dm = h('button', 'btn warn', label);
      const cancel = () => {
        delete dm.dataset.sure;
        dm.textContent = label;
      };
      // Safari can tap a button without focusing it, so blur alone misses taps elsewhere.
      const elsewhere = e => { if (dm.dataset.sure && !dm.contains(e.target)) cancel(); };
      dm.onblur = cancel;
      dm.onclick = () => {
        if (dm.dataset.sure) {
          G.buildings.remove(b, true); this.closeAll(true); this.toast(`${d.name} 철거됨`);
          return;
        }
        dm.dataset.sure = 1;
        dm.textContent = '정말 철거할까요?';
        this.overlay.addEventListener('pointerdown', elsewhere, true);
        this.overlay.addEventListener('focusin', elsewhere, true);
      };
      acts.appendChild(dm);
    }
    info.appendChild(acts);
    body.appendChild(info);
    if (b.type === 'launchpad') body.appendChild(this.shipPanel(b));
    if (b.type === 'lab') body.appendChild(h('div', 'col', `<h3 style="margin-top:0">연구 해금</h3><div class="hint" style="font-size:14px;opacity:.85">${G.input.touchMode?(this.quickCraft?'가방':'루미 → 제작과 가방'):'제작(E)'} → 장비 탭에서 고급 장비를 만들 수 있어요.<br><br>· 드릴 Mk.III — 3×3 범위 채굴<br>· 블래스터 Mk.II — 3연발 확산탄<br>· 강화 슈트 — 최대 체력 160<br>· 제트팩 부스터 — 연료 효율 ×2</div>`));
    const windowClass=single?'facilityWindow':b.type==='lab'?'labWindow':'launchWindow';
    const panel = this.panel(single ? '시설 점검' : d.name, body, windowClass);
    panel.reopenBuilding = () => this.openBuilding(b, selectedPart);
    this.open('building', panel);
    if (selectedPart) {
      // Restoring a different repair or ending would spend the next Enter
      // on an action the player hasn't chosen.
      const part=body.querySelector('[data-part="'+selectedPart+'"]');
      const button=part?.querySelector('button:enabled');
      if (part && !button) {
        part.tabIndex=0;
        part.onblur=()=>part.removeAttribute('tabindex');
      }
      const target=button||part;
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    // A disabled action must not make demolition the default Enter key.
    if (document.activeElement?.matches('.binfo .warn')) this.overlay.querySelector('.x').focus({preventScroll:true});
  }
  openRally() { rallyPanel(this); }
  repairPanel(returning = false) {
    if(G.rally)return this.openRally();
    const f = G.flight, done = has('field_repair') || !f;
    const {cost,label} = diagnosis();
    const pane = h('div','recovery');
    pane.innerHTML = `<section><div class="hull-photo"><img alt="${callsign()}" src="${fleetArt['portraits/'+'ABCDEF'[G.recovery.ix]+'.jpg']}"></div>
      <div class="hint">${f ? '화성 진입　/　'+f.time.toFixed(1)+'초　·　게이트 '+f.gates+'개　·　충돌 속도 '+Math.round(f.speed)+'&nbsp;m/s' : '화성 불시착 지점'}</div>
      </section><section class="repair-action">
      ${f ? '<div class="flight-record">충돌 당시 손상률</div>'+Object.entries(damageNames).map(([id,name]) => {
        const pct=Math.round(100*f.damage[id]);
        return `<div class="damage-row"><span>${name}</span><div class="vbar hp"><i style="width:${pct}%"></i></div><b>${pct}%</b></div>`;
      }).join('') : ''}
      <h3>${done ? '응급 수리 완료' : label + ' 손상'}</h3>
      <div class="hint">${done ? '발사대를 세우면 이 기체를 인양합니다. 다섯 부위를 복구하고 연료를 채우세요.' : '응급 수리로 화재를 진압하고 손상 부위를 보강하세요.'}</div>
      <div class="chips">${done ? '' : chips(cost)}</div></section>`;
    if (!done) {
      const repair = h('button','btn gold big',IC.wrench + ' 응급 수리');
      const action = pane.querySelector('.repair-action');
      const process = this.processingButton(action,cost,()=>this.repairPanel(true));
      repair.disabled = !G.inv.has(cost);
      if (repair.disabled) action.querySelector('.hint').textContent = process
        ? '‘부족분 가공’으로 필요한 재료를 만든 뒤 응급 수리를 선택하세요.'
        : '루미 → 제작과 가방에서 부족한 재료의 제작법을 확인하세요.';
      repair.onclick = () => {
        if (!G.inv.has(cost) || !flag('field_repair')) return;
        G.inv.take(cost);
        G.cine.departure('repair',()=>{
          G.mode='play';this.hud(true);
          this.repairPanel(true);
          this.toast(label+' 응급 수리 완료', 'ok');
        });
      };
      pane.querySelector('.repair-action').appendChild(repair);
    }
    const panel=this.panel(callsign()+'　/　기체 점검',pane,'repair-window');
    panel.reopenBuilding=()=>this.repairPanel(returning);
    this.open('building',panel);
    if (returning) {
      const repair = pane.querySelector('.repair-action .gold:enabled');
      repair?.focus({preventScroll:true});
      (repair || pane.querySelector('h3')).scrollIntoView({block:'nearest'});
    }
  }
  shipPanel(b) {
    const s = G.buildings.ship;
    const col = h('div', 'col'); col.style.flex = '1';
    col.innerHTML = '<h3 style="margin-top:0">'+callsign()+'　/　귀환 정비</h3>';
    const parts = h('div', 'parts scroll');
    for (const p of SHIP_PARTS) {
      const row = h('div', 'part' + (s[p.id] ? ' ok' : ''));
      row.dataset.part=p.id;
      row.innerHTML = `<span class="nm">${p.name}</span><div style="flex:1"><div class="hint" style="margin:0 0 4px">${p.desc}</div><div class="chips">${s[p.id] ? '' : chips(p.cost)}</div></div>`;
      if (s[p.id]) row.appendChild(h('span', 'done', IC.check + ' 복구'));
      else {
        const bt = h('button', 'btn', '수리'); bt.disabled = !G.inv.has(p.cost);
        bt.setAttribute('aria-label',p.name+' 수리');
        bt.onclick = () => { if (!G.inv.take(p.cost)) return; s[p.id] = true; G.audio.play('build'); G.audio.play('levelup', { volume: 0.5 }); this.toast(`${p.name} 수리 완료!`, 'ok'); G.fx.burst(near(b.cx, G.player.p.x), b.y + 6, near(b.cz, G.player.p.z), { n: 50, speed: 6, life: 1.2, size: 0.3, size1: 0.02, color: [1, 2.6, 3], gravity: 3, spread: 2 }); this.openBuilding(b,p.id); };
        this.processingButton(row,p.cost,()=>this.openBuilding(b,p.id));
        row.appendChild(bt);
      }
      parts.appendChild(row);
    }
    const allParts = SHIP_PARTS.every((p) => s[p.id]);
    const frow = h('div', 'part' + (s.fuel >= SHIP_FUEL ? ' ok' : ''));
    frow.dataset.part='fuel';
    frow.innerHTML = `<span class="nm">연료</span><div style="flex:1"><div class="vbar jet" style="height:10px"><i style="width:${s.fuel / SHIP_FUEL * 100}%"></i></div><div class="hint" style="margin:4px 0 0">${s.fuel} / ${SHIP_FUEL} 수소 연료 · 보유 ${stockLabel(G.inv.available('fuel'))}</div></div>`;
    const fb = h('button', 'btn', '주입'); fb.disabled = s.fuel >= SHIP_FUEL || !G.inv.available('fuel');
    fb.onclick = () => { const n = Math.min(SHIP_FUEL - s.fuel, G.inv.available('fuel')); if (!n || !G.inv.remove('fuel', n)) return; s.fuel += n; G.audio.play('craft'); this.openBuilding(b,'fuel'); };
    frow.appendChild(fb); parts.appendChild(frow);
    const go = h('button', 'btn gold big', IC.rocket + ' 탑승 및 발사');
    const ready = allParts && s.fuel >= SHIP_FUEL && has('siege_done') && !b.damaged;
    // Once the ship can depart, put both choices before the completed repair log.
    // Keep all rows for inspection and for focus after the final repair or refuel.
    if (ready) {
      col.classList.add('launchReady');
      col.firstElementChild.textContent = callsign() + '　/　발사 준비 완료';
      col.appendChild(h('div', 'launchSummary', `부품 ${SHIP_PARTS.length}개 복구 · 연료 ${s.fuel} / ${SHIP_FUEL}`));
    } else col.appendChild(parts);
    go.disabled = !ready; go.style.marginTop = '14px';
    go.title = ready ? '' : '모든 부품 + 연료 + 발사 카운트다운 방어가 필요해요';
    go.onclick = () => { this.closeAll(false); G.cine.ending(); };
    col.appendChild(go);
    const stay = h('button', 'btn big', IC.home + ' 이 별에 남는다');
    stay.disabled = !ready; stay.style.marginTop = '8px';
    stay.title = '기체를 두고, 이 별의 첫 주민이 됩니다 (다른 결말)';
    stay.onclick = () => { this.closeAll(false); G.fate.finish(G.fate.peaceful() ? 'peace' : 'stay'); };
    col.appendChild(stay);
    if (ready) col.appendChild(parts);
    else col.appendChild(h('div', 'hint', allParts && s.fuel >= SHIP_FUEL ? '발사 카운트다운을 버텨내면 탑승할 수 있어요.' : '다섯 부위를 수리하고 연료를 채우세요.'));
    return col;
  }
  earthCall() {
    const lines = [
      ['EARTH', '…지지직… 여기는 지구 관제 센터. SOLACE, 응답하라… SOLACE…'],
      ['LUMI', '들려요! 여기는 SOLACE의 LUMI! 선장님은 무사해요!'],
      ['EARTH', '맙소사… 18개월 만의 신호입니다. 그 별의 대기 데이터가… 녹색이라니, 이게 사실입니까?'],
      ['EARTH', '이주민 캡슐을 보내겠습니다. 착륙장과 주거 돔을 준비해 주십시오.'],
      ['EARTH', '그리고 선장님. 집으로 돌아올 귀환 항로가 곧 열립니다. 다만 그 궤도엔 거대 운석대가 지나갑니다.'],
    ];
    for (const [w, t] of lines) this.say(w, t);
    flag('earth_contact');
    G.audio.play('notify');
  }

  // map
  openMap() {
    const stride = Math.max(1, Math.floor(W / 384));
    const size = W / stride, S = Math.min(3, 1152 / W);
    const cv = document.createElement('canvas');
    // Before the expedition system is ready, keep the full campaign map.
    const local=planet.wild && !!G.routeAtlas, span=local?256:W;
    cv.width = cv.height = local?768:W*S;
    const zoom=cv.width/span, px0=G.player.p.x,pz0=G.player.p.z;
    const mapX=x=>local ? (128+wdelta(x,px0))*zoom : wrapMap(x)*S;
    const mapZ=z=>local ? (128+wdelta(z,pz0))*zoom : wrapMap(z)*S;
    function wrapMap(t){ return ((t%W)+W)%W; }
    const ctx = cv.getContext('2d');
    if(local){
      ctx.drawImage(topography(G.world,G.water.level,px0,pz0,span,512),0,0,cv.width,cv.height);
    } else {
      const img = ctx.createImageData(size, size);
      const wl = G.water.level;
      for (let z = 0; z < W; z += stride) for (let x = 0; x < W; x += stride) {
        const y = G.world.groundY(x, z); const id = G.world.get(x, y, z);
        let c = BLOCKS[id] && BLOCKS[id].tex ? blockColor(id, 0) : [0.5, 0.5, 0.55];
        const sh = 0.6 + (y - 20) / 50;
        c = c.map((v) => v * sh);
        if (y < wl) c = [0.1, 0.35, 0.55];
        const i = (z * size + x) / stride * 4; img.data[i] = c[0] * 255; img.data[i + 1] = c[1] * 255; img.data[i + 2] = c[2] * 255; img.data[i + 3] = 255;
      }
      const tmp = document.createElement('canvas'); tmp.width = tmp.height = size; tmp.getContext('2d').putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = false; ctx.drawImage(tmp, 0, 0, W * S, W * S);
    }
    // Soft patches stay below the map symbols and never cover the terrain in play.
    const survey=G.routeAtlas?.survey;
    const visible=f=>!survey||survey.known(f.x,f.z);
    for(const f of REGIONS){
      if(!visible(f))continue;
      const x=mapX(f.x),z=mapZ(f.z),r=f.r*zoom;
      const g=ctx.createRadialGradient(x,z,0,x,z,r);
      g.addColorStop(0,f.tint+'c9');g.addColorStop(.8,f.tint+'89');g.addColorStop(1,f.tint+'00');
      ctx.fillStyle=g;ctx.fillRect(x-r,z-r,2*r,2*r);
    }
    const unit=cv.width/512, reserved=[];
    const reserve=(x,y,w,h)=>reserved.push([x/unit,y/unit,w/unit,h/unit]);
    const dot = (x, z, col, r, label) => {
      x = ((x % W) + W) % W; z = ((z % W) + W) % W;
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(mapX(x), mapZ(z), r, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
      if (label) { ctx.font = 'bold 12px sans-serif'; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeText(label, mapX(x) + 8, mapZ(z) + 4); ctx.fillText(label, mapX(x) + 8, mapZ(z) + 4); }
      const w=label?ctx.measureText(label).width/2+4:0;
      reserve(mapX(x)+w,mapZ(z),r+w,Math.max(r,10));
    };
    // The canvas clips at the map edges. Repeat overflowing footprints on the opposite side.
    for (const b of G.buildings.list) {
      ctx.fillStyle = b.type === 'wreck' ? '#bbb' : '#5ff3ff';
      if(local){
        // Coordinates already use the closest wrapped image on this sheet.
        ctx.fillRect(mapX(b.x0),mapZ(b.z0),b.w*zoom,b.d*zoom);
        continue;
      }
      const xs = b.x0 + b.w > W ? [b.x0, b.x0 - W] : [b.x0];
      const zs = b.z0 + b.d > W ? [b.z0, b.z0 - W] : [b.z0];
      for (const x of xs) for (const z of zs) ctx.fillRect(x*S, z*S, b.w * S, b.d * S);
    }
    dot(SITES.crash.x, SITES.crash.z, '#ccc', 4, G.buildings.get('launchpad') ? '불시착 지점' : callsign());
    for (const c of G.entities.crates) if(visible(c))dot(c.x, c.z, '#e8e2d6', 4, c.landed ? '보급 캡슐' : '투하 중');
    if (G.play) for (const m of G.play.markers()) if(visible(m))dot(m.x, m.z, '#e8e2d6', 3);
    if (has('ch3')&&visible(SITES.cave)) dot(SITES.cave.x - 16, SITES.cave.z, '#c27bff', 5, '결정 동굴');
    if (has('ch5')&&visible(SITES.hive)) dot(SITES.hive.x, SITES.hive.z, '#ff4fd8', 7, '외계 군락');
    if (has('ch2')&&visible(SITES.mesa)) dot(SITES.mesa.x, SITES.mesa.z, '#ffb347', 4, '메사');
    const readings=h('span','mapKey');
    const note=(point,name,color)=>{
      const line=h('span');
      line.style.color=color;
      line.textContent='● '+name+' · '+mapReading(point,G.player.p);
      readings.appendChild(line);
    };
    const wp=G.quests.waypoint(), r=G.expedition;
    const ore=(G.inv.pinned&&this.trackedDeposit) || (wp?.key?wp:null);
    if(wp&&(!ore||wp.key!==ore.key)){
      dot(wp.x,wp.z,'#ffd36e',6,'목표');
      if(Number.isFinite(wp.y))note(wp,wp.label||'목표','#ffd36e');
    }
    if(ore){
      dot(ore.x,ore.z,'#ffd36e',6);
      note(ore,ITEMS[ore.key].name,'#ffd36e');
    }
    if(r){
      for(const s of r.sites) if(visible(s)&&!(s.bit&(r.delivered|r.cargo))) dot(s.x,s.z,'#6ef7df',4,s.name);
      dot(r.home.x,r.home.z,'#ffbc56',4,'회수 기지');
      for(const relay of r.relays) if(visible(relay)) dot(relay.x,relay.z,'#76ff99',3);
      if(!r.riding){
        dot(r.p.x,r.p.z,'#6ef7df',5,r.nearby||wdist(px0,pz0,r.p.x,r.p.z)>12?'로버':'');
        if(!r.nearby)note(r.p,'로버','#6ef7df');
        const relay=r.relays.find(s=>visible(s)&&wdist(px0,pz0,s.x,s.z)<10&&Math.abs(G.player.p.y-s.mesh.position.y)>=10);
        if(relay&&!r.supplies(G.player.p))note(relay.mesh.position,'산소 중계기','#76ff99');
      }
    }
    for(const [i,f] of REGIONS.entries()){
      if(!visible(f))continue;
      const x=mapX(f.x),y=mapZ(f.z-f.r*.6);
      reserve(x,y,12,12);
      ctx.fillStyle='#0c151c';ctx.beginPath();ctx.arc(x,y,12,0,Math.PI*2);ctx.fill();
      ctx.font='bold 17px sans-serif';ctx.fillStyle=f.tint;ctx.textAlign='center';ctx.fillText(i+1,x,y+6);
    }
    const trips=r?.outer?.available??[];
    if(trips.length){
      const hitAreas=[];
      ctx.save();
      ctx.font='bold 22px sans-serif';ctx.textAlign='center';
      for(const route of trips){
        const point=r.outer.current(route.id),x=point.x*S,y=point.z*S;
        const labelX=Math.min(x,cv.width-58),selected=r.goal===route.id;
        reserve(labelX,y-23,58,15);
        dot(point.x,point.z,'#d999ff',9);
        ctx.lineWidth=selected?4:2;ctx.strokeStyle=selected?'#fff':'#25122f';
        ctx.beginPath();ctx.arc(x,y,13,0,7);ctx.stroke();
        ctx.fillStyle='#fbe6ff';ctx.strokeStyle='#231c2b';ctx.lineWidth=5;
        ctx.strokeText(route.name,labelX,y-23);ctx.fillText(route.name,labelX,y-23);
        hitAreas.push({route,x,y,labelX});
      }
      ctx.restore();
      cv.style.cursor='crosshair';
      cv.onclick=e=>{
        const box=cv.getBoundingClientRect();
        const x=(e.clientX-box.left)*cv.width/box.width,y=(e.clientY-box.top)*cv.height/box.height;
        const hit=hitAreas.find(a=>Math.hypot(a.x-x,a.y-y)<30 || (Math.abs(a.labelX-x)<58 && Math.abs(a.y-y-30)<15));
        if(!hit)return;
        this.selectSurvey(hit.route);
      };
    }
    const vicinity=local&&G.routeAtlas ? localSurvey(ctx,G.routeAtlas,G.player.p,reserved) : [];
    reserve(mapX(px0),mapZ(pz0),12,12);
    ctx.save();ctx.scale(unit,unit);
    wildlifeMarks(ctx,p=>[mapX(p.x)/unit,mapZ(p.z)/unit],reserved);
    ctx.restore();
    // player arrow
    const away=(survey||vicinity.length>0) && Math.max(Math.abs(wdelta(px0,96)),Math.abs(wdelta(pz0,96)))>112;
    const P = G.player; const px = ((P.p.x % W) + W) % W, pz = ((P.p.z % W) + W) % W;
    ctx.save(); ctx.translate(mapX(px), mapZ(pz)); ctx.rotate(-P.yaw); ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#5ff3ff'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.restore();
    const body = h('div', 'mapBody');
    const wrap = h('div', 'mapwrap'); wrap.appendChild(cv); cv.style.width = Math.min(576, innerHeight * 0.66) + 'px';
    body.appendChild(wrap);
    const legend=h('div','legend','<h3>특수 환경</h3><p>구역을 선택하면 방향과 거리가 표시됩니다.</p>');
    if(survey)legend.innerHTML='<h3>측량한 지형</h3><p>'+survey.hint+'</p>';
    if(trips.length)legend.querySelector('p').innerHTML='구역 이름을 누르면 방향을 안내합니다.<br><span style="color:#d999ff">● 외곽 탐사</span> 보라색 표지를 눌러 로버 경로를 선택하거나 해제하세요.';
    if(away){
      legend.innerHTML='<h3>주변 탐사</h3><p>◆ 조사 지점　✚ 산소와 로버 충전<br>다른 지역을 찾으려면 N을 누르세요.</p>';
      if(survey)legend.innerHTML='<h3>주변 탐사</h3><p>'+survey.hint+'<br>◆ 조사 지점　✚ 보급소</p>';
      for(const f of vicinity){
        const job=brief(f), selected=this.fieldTarget===f;
        const button=h('button','regionLink');
        button.setAttribute('aria-pressed',String(selected));
        button.style.setProperty('--tint',job?'#ffcb8e':'#80e4d0');
        button.dataset.stop=f.id;
        const location=mapReading(f,G.player.p);
        const service=f.active===false?(G.input.touchMode?'지반 손상 · 더보기에서 회수':'지반 손상 · U 회수'):G.player.submerged?'수면 위에서 산소 충전':'충전 반경 10m, 높이 차 5m 미만';
        button.append(h('b',null,job?String(G.routeAtlas.fields.indexOf(f)+1):'✚'),
          h('strong',null,f.name),h('em',null,selected?'안내 해제':location),
          h('span',null,job?job.title+'　'+job.progress+'<br>'+job.hint:
            (selected?location+' · ':'')+service));
        button.onclick=()=>{this.fieldTarget=selected?null:f;this.closeAll(true);};
        legend.appendChild(button);
      }
    } else for(const [i,f] of REGIONS.entries()){
      if(!visible(f))continue;
      const selected=this.fieldTarget===f;
      const meters=Math.round(wdist(P.p.x,P.p.z,f.x,f.z));
      const b=h('button','regionLink',`<b>${i+1}</b><strong>${f.name}</strong><em>${selected?'안내 해제':meters+'m'}</em><span>${f.effect}</span>`);
      b.dataset.field=f.id;b.setAttribute('aria-pressed',String(selected));
      b.style.setProperty('--tint',f.tint);
      b.onclick=()=>{this.fieldTarget=selected?null:f;this.closeAll(true);};
      legend.appendChild(b);
    }
    if(survey){
      const info=legend.querySelector('p');
      const record=h('button','btn big');
      record.type='button';
      record.dataset.track='';
      info.append(h('br'),record,h('br'),'보급소 설치·회수 · 지도 닫고 '+(G.input.touchMode?'더보기':'U'));
    }
    // Near the landing site, region buttons replace the station list.
    if(G.wildlife)readings.appendChild(h('span',null,wildlifeLegend()));
    const post=survey?.posts.find(s=>wdist(px0,pz0,s.x,s.z)<=10);
    if(post&&(!away||!vicinity.includes(post)))note(post,post.name+(post.active?'':' · 손상'),post.active?'#94f5da':'#ffa388');
    if(readings.childElementCount)legend.querySelector('p').append(readings);
    if(!away)legend.appendChild(h('div','mapKey',`<span>▲ 내 위치</span><span style="color:#ffd36e">● 목표</span><span style="color:#6ef7df">● 시추 지점 · 로버</span><span style="color:#76ff99">● 중계기</span><span>● 간헐천</span><span style="color:#5ff3ff">■ 시설</span><span>별조각 ${G.play?.count||0} / 20</span>`));
    body.appendChild(legend);
    this.open('map', this.panel(local?'주변 지형 · 256 m':'행성 지도', body, 'mapWindow'));
    G.routeAtlas?.link(this.overlay);
  }

  selectSurvey(route){
    const r=G.expedition;
    if(!r?.outer?.current(route.id))return;
    r.goal=r.goal===route.id?0:route.id;
    this.closeAll(true);
    const board=r.riding?'':G.input.touchMode?'로버 탑승 후 ':'R로 탑승 후 ';
    this.toast(r.goal?route.name+' · '+board+route.guide:'로버 자동 안내로 복귀');
  }
  openExpedition(){
    const r=G.expedition,p=G.player.p, link=r.relays.at(-1)??r.home;
    const range=a=>Math.round(wdist(a.x,a.z,p.x,p.z))+'m';
    const touch=G.input.touchMode, percent=roverCharge(r.battery);
    const full=percent===100;
    const guideFor=route=>touch?touchAdvice(route.guide):route.guide;
    const body=h('div','surveyPanel');
    body.innerHTML=`
      <div class="surveyStatus"><strong>R-06　/　${r.riding?'운전 중':'주차 중 · '+range(r.p)}</strong> 전력 ${percent}%　적재 ${r.count}/3　반납 ${r.progress}/3</div>
      <p>${r.riding?'':touch?'로버 옆에서 탑승을 누르세요. ':'R로 탑승하세요. '}청록색 표지 6m 안에서 ${touch?'제동을 길게 눌러 멈춘 뒤 시추를 누르세요.':'Space로 정차하고 Q로 시추하세요.'}<br>주황색 회수 기지 8m 안으로 돌아오면 자동으로 하역합니다. 기지까지 ${range(r.home)}</p>
      ${r.sites.map(s=>`<div class="surveyLine"><b>${s.name}</b><span>${s.sample} · ${Object.entries(s.reward).map(([k,n])=>ITEMS[k].name+' ×'+n).join(' + ')}</span><strong>${r.delivered&s.bit?'반납 완료':r.cargo&s.bit?'적재 중':range(s)}</strong></div>`).join('')}
      <p>${r.progress===3?'태양광 충전 효율 3배 적용 중':'세 표본을 모두 반납하면 태양광 충전 효율이 3배로 증가합니다.'}</p>
      <div class="surveyNav">${[{name:'자동 안내',bit:0},...r.sites.filter(s=>!((r.cargo|r.delivered)&s.bit)),{name:'기지 복귀',bit:-1}].map(s=>`<button class="btn ${r.goal===s.bit?'gold':''}" data-route="${s.bit}">${s.name}</button>`).join('')}</div>
      <h3>산소 중계기　${r.relays.length}/8　·　연결점까지 ${range(link)}</h3>
      <p>로버에서 7m, 중계기에서 10m 안에 있으면 산소가 충전됩니다.<br>회수 기지부터 4~19m 간격으로 ${touch?'더보기 → 산소 중계기 설치를 누르세요. 마지막 중계기 옆에서 더보기 → 중계기 회수로 거둡니다.':'X를 눌러 연결하세요. 마지막 지점에서 X로 회수합니다.'}</p>
      <h3>차량 정비</h3>
      <p>기지에서 급속 충전하고 낮에는 햇빛으로 충전합니다. 방전되면 비상 저속으로 주행합니다.</p>
      <div class="surveyLine"><button class="btn" id="rUpgrade" ${r.upgraded||!r.nearby||!G.inv.has(r.upgradeCost)?'disabled':''}>${r.upgraded?'강화 완료':'모터 강화'}</button><span>최고 속도 · 효율 향상</span><span>${chips(r.upgradeCost)}</span></div>
      <div class="surveyLine"><button class="btn" id="rRefill" ${!r.nearby||full||!G.inv.available('fuel')?'disabled':''}>완전 충전</button><span>${!r.nearby?'차량 근처에서 정비 가능':full?'전력 100%':''}</span><span>${chips({fuel:1})}</span></div>
      <button class="btn gold" id="rRecall" ${r.riding?'disabled':''}>근처 평지로 로버 회수</button>`;
    const log=r.outer;
    if(log){
      const routes=h('div','surveyTrips');
      const complete=log.routes.length-log.available.length;
      const note=h('p','surveyHelp');
      const selected=log.routes.find(route=>route.id===r.goal);
      const guide=selected?guideFor(selected):log.available.length?'경로를 선택하세요. 마지막 지점에서 재료를 받습니다.':'모든 표본 회수 완료';
      note.append(h('b',null,'외곽 탐사 '+complete+'/'+log.routes.length),guide);
      for(const route of log.routes){
        const n=log.steps[route.id], total=route.points.length;
        const loot=Object.entries(route.reward).map(([k,count])=>ITEMS[k].name+' ×'+count).join(' · ');
        const b=h('button','btn',route.name+'　'+n+'/'+total);
        b.dataset.survey=route.id;
        b.disabled=n===total;
        b.title=guideFor(route);
        b.setAttribute('aria-pressed',String(route===selected));
        b.append(h('small',null,b.disabled?'회수 완료':loot));
        b.onclick=()=>this.selectSurvey(route);
        routes.append(b);
      }
      body.querySelector('.surveyNav').after(note,routes);
    }
    for(const button of body.querySelectorAll('[data-route]')) button.onclick=()=>{
      r.goal=Number(button.dataset.route); this.closeAll(true);
      this.toast('로버 경로 · '+button.textContent);
    };
    const recall=body.querySelector('#rRecall'),notice=h('p');
    notice.setAttribute('role','alert');
    recall.onclick=()=>{
      if(r.recall())return this.closeAll(true);
      recall.after(notice);
      notice.textContent='주변에 평지가 없습니다. 넓은 지면으로 이동하세요.';
      notice.scrollIntoView({block:'nearest'});
    };
    for(const id of ['rRefill','rUpgrade']) body.querySelector('#'+id).onclick=()=>{
      const top=body.parentElement.scrollTop;
      r.service(id==='rUpgrade');
      this.openExpedition();
      const button=this.overlay.querySelector('#'+id);
      // A successful service disables the button. Keep the result in view
      // without moving a second Enter press onto a different route.
      const focus=button.disabled?button.closest('.surveyLine'):button;
      if(button.disabled){
        focus.setAttribute('role','group');
        focus.setAttribute('aria-label',id==='rUpgrade'?'모터 강화 완료':'충전 완료 · 전력 100%');
        focus.tabIndex=0;
        focus.onblur=()=>focus.removeAttribute('tabindex');
      }
      focus.closest('.pb').scrollTop=top;
      focus.focus({preventScroll:true});
      focus.scrollIntoView({block:'nearest'});
    };
    const panel=this.panel('화성 탐사　/　로버',body,'surveyWindow');
    this.open('expedition',panel);
    G.routeAtlas?.link(this.overlay);
  }

  helpHTML() {
    const touch = fieldHelp(G, planet.pioneer);
    const list = rows => '<dl>' + rows.map(([key,action]) =>
      '<div><dt>'+key+'</dt><dd>'+action+'</dd></div>').join('') + '</dl>';
    const section = (name, rows, note) => {
      const guide = touch[name];
      const keys = guide ? '<details class="guideKeys"><summary tabindex="0">키보드 · 마우스 조작</summary>' +
        list(rows) + '</details>' : '';
      return '<section aria-label="'+name+'">'+list(guide?.rows ?? rows)+
        '<p class="controlNote">'+(guide?.note ?? note)+'</p>'+keys+'</section>';
    };
    const labKey=globalThis.__sfLab?.v?.weapons && G.mode==='play' && G.player?.labWeaponKey;
    return '<div class="controls">'+section('비행',[
      ['W / S','가속 / 제동'],['A / D','선회 · 자동 높이 보정'],['드래그','기수 직접 조종'],['Space / Z','상승 / 하강'],
      ['Q / E','기체 회전'],['Shift','부스트'],['G 길게','게이트로 기수 정렬'],
      ['C / V','조종석 전환 / 외부 시점 변경'],['U','관측 임무 조종석에서 루미 호출'],
      ['B 1.5초','예비 부품으로 응급 수리'],['T 길게','도킹 저속 조작'],['M','추력 보정 전환'],
      ['Backspace','게이트 레이스 구간 연습 · 기록 제외'],['R','훈련 비행 다시 시작'],['P / Esc','비행 일시정지']
    ],'일시정지 중 P 또는 계속 비행을 누르면 재개합니다. Esc를 다시 누르면 현재 비행을 종료합니다.')+
    section('화성',[
      ['WASD / Shift','이동 / 달리기'],['Space','점프 · 길게 눌러 비행'],['물속 Space / Z','수면으로 / 잠수'],['왼쪽 버튼','선택한 도구 사용'],
      ['좌클릭 또는 우클릭','블록 설치 · 소모품 사용'],['1–9 / 휠','장비 선택'],
      ...(labKey?[[labKey.slice(3),'시연 무기 장착 / 전환']]:[]),
      ...(G.noSave && G.quests?.chapter?.key==='blue_mars'
        ? [['Enter','기후 코어 가동'],['.','자동 도로 포장 켜기 / 끄기']] : []),
      ...(G.showcase===3 ? [['K','발사대 열기 · 탑승 및 발사']] : []),
      ...(G.noSave && G.player?.vista && !G.input.touchMode
        ? [['0','화면 표시 숨기기 / 보이기'],['Shift + 0','8초간 전경 보기 · 0으로 복귀']] : []),
      ['쉼표 (,)','농사 시작 / 종료'],['빗금 (/)','감자 · 토마토 · 옥수수 선택'],
      ['농사 중 F','심기 · 물 주기 · 수확'],['농사 중 Shift+F','재배대와 작물 회수'],
      ['F','수리 · 장착 · 시설 이용'],['E','루미 · 제작과 가방'],['B','건설 / 배치 취소'],['R / 우클릭','건물 회전 / 배치 취소'],
      ['J',G.mode==='title'?'기체 개조 또는 캠페인 사진':G.rally?'광물 추적 / 개조':'캠페인 사진'],['Q / M','광물 스캔 / 지도'],['C','드릴 Mk.III · 한 칸 / 3×3'],['V','시점 전환'],
      ['H / F1','조작법'],['Esc','일시정지 / 이전 화면']
    ],'파란 돔 안에서 산소를 채울 수 있습니다. 간헐천 위에서 점프하면 높이 솟아오릅니다.')+
    section('로버',[
      ['R','탑승 / 하차'],['W / S','전진 / 후진'],['A / D','조향'],['Shift','가속'],['Space','제동'],['Q','정차 후 시추'],
      ['T','탐사 경로 / 회수'],['X','산소 중계기 설치 / 회수'],
      ...(planet.pioneer?[['N','원정 지도 · 핀 지정'],['Y','탐사로 기록 / 중지'],['U','보급소 설치 / 회수'],['L','현장 조사']]:[])
    ],'로버를 멈추고 R로 내리면 도보로 주변을 조사할 수 있습니다.')+
    section('수상 보드',[
      ['수면에서 R','보드 타기 / 내리기'],['WASD','이동'],['Shift','가속'],['Space','제동']
    ],'머리 위가 트인 수면에서 보드를 펼치세요. 로버 옆에서는 R로 로버에 탑승합니다. 물가에 닿으면 보드가 자동으로 접힙니다.')+
    section('생물',[
      ['G','관찰 또는 인사'],['G · 얼음 안내가 뜰 때','얼음 1개 건네기 · 35초 안심'],
      ['P','관찰한 친화 생물과 동행 / 교체'],['Shift + P','동행 해제'],['M','지도에서 발자국과 펫 위치 확인']
    ],'로버에서 내려 생물과 1.65~5.5 m 거리를 두고 잠시 멈추세요. 먼저 관찰한 뒤 화면에 뜨는 안내에 따라 인사하거나 얼음을 건넬 수 있습니다.')+
    section('화성 탈출',[
      ['W / S','가속 / 제동'],['왼쪽 드래그','기수 조종'],['A / D','좌우 선회'],['Space / Z','상승 / 하강'],
      ['마우스 이동','주무장 직접 조준'],['J / 우클릭','길게 눌러 주무장 연사'],['1 / 2 / 3','펄스 / 산탄 / 레이저'],
      ['R','탄약이 남은 주무장으로 전환'],['F','장착한 보조 무장으로 표적 요격'],['Y','180° 반전'],
      ['P','일시정지 → 루미 조종 안내 펼치기'],['P 다시 누르기','비행 재개']
    ],'민트색 십자 캡슐로 날아가 탄약을 보충하세요. 터치 화면에서는 드래그로 조종하고 ‘J 연사’를 길게 누르세요. ‘R 전환’으로 주무장을 바꾸고 ‘F 무장’으로 보조 무장을 발사합니다.')+'</div>';
  }
  openHelp() {
    const panel=this.panel('조작법',this.helpHTML(),'helpWindow');
    const body=panel.querySelector('.pb'), sections=[...body.querySelectorAll('.controls>section')];
    // Opening the last row should reveal the keys, even on a short phone.
    for (const keys of body.querySelectorAll('.guideKeys')) {
      keys.addEventListener('toggle', () => {
        if (keys.open && !keys.closest('[hidden]')) keys.scrollIntoView({block:'start',inline:'nearest'});
      });
    }
    const nav=h('div','guideNav');
    nav.setAttribute('role','group'); nav.setAttribute('aria-label','조작법 분류');
    body.before(nav);
    const buttons=sections.map((section,i)=>{
      const b=h('button','','');
      const name=section.getAttribute('aria-label');
      b.textContent=name==='수상 보드'?'보드':name==='화성 탈출'?'탈출':name;
      b.setAttribute('aria-label',name);
      b.onclick=()=>{
        select(i);
        // The category row is outside the scroll pane. A tap should leave
        // the instructions ready for arrow keys, Space and Page Down.
        body.focus({preventScroll:true});
      };
      nav.append(b);
      return b;
    });
    function select(i) {
      buttons.forEach((b,k)=>{
        b.setAttribute('aria-pressed',String(k===i)); b.tabIndex=k===i?0:-1;
        sections[k].hidden=k!==i;
      });
      body.scrollTop=0;
    }
    // Keep reading in the text pane. From the header, move focus to the
    // selected category so Enter cannot activate the old close button.
    panel.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
      const step=({ArrowLeft:-1,KeyA:-1,ArrowRight:1,KeyD:1})[e.code];
      if(!step)return;
      e.preventDefault();
      if(e.repeat)return;
      const i=(sections.findIndex(s=>!s.hidden)+step+sections.length)%sections.length;
      select(i);
      if(!body.contains(document.activeElement))buttons[i].focus({preventScroll:true});
    });
    select(G.mode==='play'?(G.expedition?.riding?2:G.player?.boarding?3:1):0);
    // Restore the same field panel, including a pending slot choice, zoom or photo.
    // The return action belongs to this guide only. Switching menus discards it.
    const name=this.overlayName;
    const fieldPages=['craft','map','build','journey','expedition','fieldActions','lumi'];
    const workshop=name==='building' && G.rally && this.navigation.panel?.matches('.raceWindow');
    const reopen=name==='building' && this.navigation.panel?.reopenBuilding;
    if (G.mode==='play' && !G.paused && (fieldPages.includes(name) || workshop || reopen)) {
      const previous=this.navigation.panel, focus=document.activeElement, free=G.inv.unlimited;
      const scroll=[...previous.querySelectorAll('.pb,.scroll,.routeList,.bcards,.jstrip')].map(el=>[el,el.scrollLeft,el.scrollTop]);
      const resume=previous.suspendPreview?.();
      // Never restore a pending demolition, including a tap without focus.
      const confirming=!!previous.querySelector('.warn[data-sure]');
      panel.returnFromHelp=()=>{
        if (reopen && (confirming || free!==G.inv.unlimited)) return reopen();
        if (workshop && free!==G.inv.unlimited) return this.openRally();
        G.menu=this.overlayName=name;
        previous.style.animation='none';
        panel.replaceWith(previous);
        // Completed repair and upgrade rows drop their temporary tab stop on blur.
        if ((workshop || reopen) && focus?.matches('.refit article,.part')) focus.tabIndex=0;
        this.navigation.open(previous,null,resume ? resume(focus) : focus);
        for (const [el,x,y] of scroll) el.scrollTo(x,y);
        // TEST can change the available resources while the guide is open.
        if (free!==G.inv.unlimited) {
          if (name==='craft') this.openCraft(this.craftTab);
          if (name==='build') return this.openBuild(this.buildCat);
          if (name==='expedition') return this.openExpedition();
          if (name==='lumi') return this.openLumi();
          if (name==='fieldActions') return openFieldActions(this);
        }
        G.audio.play('ui_close');
      };
    }
    this.open('help',panel);
  }
  // journey preview: what the planet becomes, from real in-game captures
  journeyStages() {
    const stages = [
      { img: 'journey/1.jpg', ch: 1, name: '불시착', desc: '추락선 주변에는 아직 산소가 남아 있다. 부서진 외판에서 고철을 꺼내고, 얼음과 붉은 흙을 모은다.' },
      { img: 'journey/2.jpg', ch: 1, name: '첫 거주지', desc: '얼음을 녹인 물로 벽돌을 빚어 거주 모듈을 세운다. 문 앞에서 산소를 채우면 더 멀리 갈 수 있다.' },
      { img: 'journey/3.jpg', ch: 2, name: '생존 기지', desc: '태양광 패널에 아침 햇빛이 닿으면 지하수를 뽑아 산소와 연료를 만든다.' },
      { img: 'journey/4.jpg', ch: 3, name: '테라포밍', desc: '얼음 혜성이 지나간 자리로 비가 내린다. 파종기가 뿌린 씨앗에서 별나무가 자란다.' },
      { img: 'journey/5.jpg', ch: 4, name: '정착지', desc: '안테나에 지구의 응답이 잡혔다. 주거 돔과 착륙장을 갖추면 첫 이주민이 도착한다.' },
      { img: 'journey/6.jpg', ch: 5, name: '탈출', desc: '협곡에서 얻은 티타늄으로 선체를 보강한다. 연료를 채우고 마지막 공세를 막아 내면 이륙할 수 있다.' },
    ];
    // The picker-only settlement is not the next objective of the main story.
    if (G.quests?.chapter === blueMars) stages.push({
      img: 'journey/blue-mars.jpg', ch: CHAPTERS.length + 1, name: blueMars.name,
      desc: '분화구에 물이 차올라 호수가 되었다. 기후 코어를 가동하고 호숫가에 도로를 깐다. 수상 보드로 물을 건널 수 있다.'
    });
    return stages;
  }
  journeyReached(stages = this.journeyStages()) {
    if (G.mode === 'title' || G.rally || !G.quests || G.quests.ci < 0) return -1;
    // Chapter one has two pictures. All subsequent chapters start one tile later.
    if (G.quests.ci > 0) return Math.min(stages.length - 1, G.quests.ci + 1);
    return G.buildings?.count('hab') ? 1 : 0;
  }
  openJourney(sel) {
    const S = this.journeyStages(), R = this.journeyReached(S);
    let cur = clamp(sel ?? Math.max(R, 0), 0, S.length - 1);
    const b = h('div', 'journey');
    const view = h('div', 'jview'); const strip = h('div', 'jstrip'); b.appendChild(view); b.appendChild(strip);
    const status = (i) => R < 0 ? '' : i < R ? '완료' : i === R ? '지금 여기' : i === R + 1 ? '다음 목표' : '앞으로';
    const draw = (showPhoto = false) => {
      const s = S[cur]; const st = status(cur);
      const nav = view.contains(document.activeElement) && (document.activeElement.matches('.l') ? '.l' : '.r');
      const thumbnail = strip.contains(document.activeElement);
      view.innerHTML = `<img src="${s.img}" alt="${s.name} 단계의 실제 게임 화면"><div class="jcap" aria-live="polite">
        <div class="jk">${s.ch}장${st ? ` <span class="jst ${st === '지금 여기' ? 'now' : st === '완료' ? 'done' : ''}">${st}</span>` : ''}</div>
        <div class="jn">${s.name}</div><div class="jd">${s.desc}</div>
        <div class="jpage">${String(cur+1).padStart(2,'0')} / ${String(S.length).padStart(2,'0')}</div></div>
        <button class="jnav l" aria-label="이전 사진" ${cur === 0 ? 'disabled' : ''}>‹</button><button class="jnav r" aria-label="다음 사진" ${cur === S.length - 1 ? 'disabled' : ''}>›</button>`;
      view.querySelector('.jnav.l').onclick = () => { if (cur > 0) { cur--; draw(); G.audio.play('ui_click'); } };
      view.querySelector('.jnav.r').onclick = () => { if (cur < S.length - 1) { cur++; draw(); G.audio.play('ui_click'); } };
      strip.innerHTML = '';
      S.forEach((t, i) => {
        const st2 = status(i);
        const c = h('button', 'jthumb' + (i === cur ? ' on' : '') + (st2 === '지금 여기' ? ' now' : '') + (R >= 0 && i > R ? ' future' : ''));
        c.type = 'button';
        c.setAttribute('aria-pressed', String(i === cur));
        c.innerHTML = `<img src="${t.img}" alt=""><div><b>${i + 1}</b> ${t.name}</div>`;
        c.onclick = e => { cur = i; draw(e.detail > 0 && b.closest('.pb').scrollTop > 0); G.audio.play('ui_click'); };
        strip.appendChild(c);
      });
      if (showPhoto) {
        // A tapped thumbnail can be an entire screen below the picture.
        const body = b.closest('.pb');
        if (!body.hasAttribute('tabindex')) body.tabIndex = -1;
        body.focus({preventScroll:true});
        body.scrollTop = 0;
      } else {
        const target = thumbnail ? strip.querySelector('.on') :
          nav && (view.querySelector('.jnav'+nav+':enabled') || view.querySelector('.jnav:enabled'));
        if (target) {
          target.focus({preventScroll:true});
          target.scrollIntoView({block:'nearest', inline:'nearest'});
        }
      }
    };
    draw();
    if (R >= 0 && G.progress) { const lad = h('div'); lad.innerHTML = G.progress.ladderHTML(); b.appendChild(lad.firstElementChild); }
    const p = this.panel('정착 캠페인 사진', b, 'wide journeyWindow');
    this.open('journey', p);
  }
  returnShip() {
    const pad=G.buildings.get('launchpad');
    if (!pad) return this.toast('우주 발사대가 필요합니다.', 'warn');
    if (this.overlay) this.closeAll(false);
    this.openBuilding(pad);
  }
  openPause() {
    const b = h('div', 'pauseActions');
    const icon = path => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
      stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
    const btn = (label, glyph, run, cls = '') => {
      const e = h('button', 'tbtn ' + cls, glyph + label);
      e.onclick = run; b.appendChild(e); return e;
    };
    // The playfield toast sits behind this dialog. Keep its result readable here too.
    const notice = h('div', 'pauseNotice');
    notice.setAttribute('role', 'status');
    const report = (msg, kind = 'warn') => {
      this.toast(msg, kind);
      notice.className = 'pauseNotice ' + kind;
      notice.textContent = msg;
    };
    btn('계속하기', icon('M6 4v16l13-8z'), () => this.closeAll(true), 'resume');
    if (G.showcase===3) btn('지구 귀환', IC.rocket, () => this.returnShip());
    if (!G.testDeck?.demo) btn('비행 훈련', IC.rocket, () => {
      if(!G.noSave && !G.save.save()) return report('저장하지 못해 훈련으로 이동하지 않았습니다.');
      this.closeAll(false);this.hud(false);
      G.returnToMars=true;G.mode='orbit';G.input.enabled=false;
      G.orbit.open(false,G.flight?.shipIndex);
    }).id = 'pause-training';
    btn(G.rally?'정착 캠페인 사진':'여정 미리보기', icon('M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15 8h1'), () => this.openJourney()).id = 'pause-journey';
    btn('조작법', icon('M2 5h20v14H2zM6 9h.5M10 9h.5M14 9h.5M18 9h.5M6 12h.5M10 12h.5M14 12h.5M18 12h.5M8 15h8'), () => this.openHelp()).id = 'pause-help';
    btn('설정', icon('M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z'), () => this.openSettings()).id = 'pause-settings';
    const save = () => {
      if (G.save.save()) return true;
      report(G.save.stale ? '다른 탭에서 기록을 바꿔 저장하지 못했습니다. 새로고침하면 최신 기록을 불러옵니다.' :
        '저장하지 못했습니다. 브라우저의 저장 공간과 권한을 확인하세요.');
      return false;
    };
    btn(G.testDeck?.demo ? '데모 구간 선택' : '테스트 모드', IC.flask, () => G.testDeck.open());
    b.appendChild(h('hr'));
    if (G.noSave) notice.textContent = G.testDeck?.demo ? '데모는 저장되지 않습니다.' : G.testMode ? '테스트 기록은 저장되지 않습니다.' : '챕터 시연 중에는 진행 상황을 저장하지 않아요.';
    else btn('저장하기', icon('M4 3h12l4 4v14H4zM8 3v6h7V3M8 21v-7h8v7'), () => { if (save()) report('저장되었습니다', 'ok'); });
    btn(G.testDeck?.demo ? '첫 데모로' : '타이틀로', IC.home, () => {
      if (G.testMode) return G.testDeck.exit();
      if (G.noSave || save() || window.confirm('저장하지 못했습니다. 진행 상황을 잃고 타이틀로 돌아갈까요?')) location.reload();
    });
    const elapsed = Math.floor(G.stats.playTime);
    const mode = G.testDeck?.demo ? '데모 · 저장 안 함' : G.testMode ? '테스트 모드' : G.noSave ? '챕터 시연' : '본편';
    const footer = h('footer', '', `<div>원정 시간 <b>${Math.floor(elapsed/60)}분 ${elapsed%60}초</b><span>${mode}</span></div>`);
    footer.appendChild(notice);
    b.appendChild(footer);
    const p = this.panel('일시정지', b, 'sessionWindow pauseWindow');
    this.open('pause', p); G.paused = true;
  }
  openSettings() {
    const S = G.settings;
    const b = h('div', 'gameSettings');
    const slider = (label, key, min, max, step, on) => {
      const row = h('label', 'statline settingRange', `<span>${label}</span>`);
      const inp = h('input');
      inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = S[key];
      inp.setAttribute('aria-label', label);
      const value = h('b');
      value.setAttribute('aria-hidden', 'true');
      const show = () => {
        const n = inp.valueAsNumber;
        value.textContent = key === 'sens' ? n.toFixed(2) + '×' : Math.round(n * 100) + '%';
        inp.setAttribute('aria-valuetext', key === 'sens' ? n + '배' : value.textContent);
        inp.style.setProperty('--fill', 100 * (n - min) / (max - min) + '%');
      };
      inp.oninput = () => { S[key] = inp.valueAsNumber; show(); on && on(); G.save.saveSettings(); };
      show();
      row.append(inp, value); b.appendChild(row);
    };
    slider('마우스 감도', 'sens', 0.3, 2.5, 0.05);
    slider('전체 볼륨', 'volume', 0, 1, 0.05, () => G.audio.setVolumes({ master: S.volume }));
    slider('음악', 'music', 0, 1, 0.05, () => G.audio.setVolumes({ music: S.music }));
    slider('효과음', 'sfx', 0, 1, 0.05, () => G.audio.setVolumes({ sfx: S.sfx }));
    const q = h('div', 'statline');
    const label = h('label', '', '그래픽 품질');
    const sel = h('select');
    label.htmlFor = sel.id = 'graphics-quality';
    for (const [v, text] of [['auto', '자동 (권장)'], ['low', '낮음 · 성능 우선'],
      ['medium', '중간 · 균형'], ['high', '높음 · 그림자와 반사']]) sel.add(new Option(text, v));
    sel.value = S.quality;
    q.append(label, sel);
    const info = h('div', 'qualityInfo');
    info.setAttribute('role', 'status');
    const resolution = h('strong');
    const showResolution = () => {
      const {width, height} = G.renderer.domElement;
      setText(resolution, '지상 '+QUALITY[G.renderTier].label+' · '+width+' × '+height);
    };
    const explain = () => {
      showResolution();
      const {surface, orbit} = G.renderBudget.profiles;
      const readings = [ ['지상', surface], ['비행', orbit] ]
        .filter(([,p]) => p.fps > 0).map(([scene,p]) => scene+' '+Math.round(p.fps)+' FPS');
      const sub = S.quality==='auto' ? '지상과 비행의 화질을 각각 조절합니다.' :
        '선택한 화질을 지상과 비행에 고정합니다.';
      info.replaceChildren(resolution, h('span', '', sub));
      if(readings.length) info.append(h('span', '', '최근 플레이　'+readings.join('　')));
    };
    sel.onchange = () => {
      S.quality = sel.value;
      G.applyQuality();
      G.save.saveSettings();
      explain();
    };
    b.append(q, info);
    explain();
    const inv = h('label', 'statline invertSetting', '<span>마우스 Y축 반전</span>');
    const cb = h('input');
    cb.type = 'checkbox'; cb.setAttribute('aria-label', inv.textContent); cb.checked = S.invertY;
    cb.onchange = () => { S.invertY = cb.checked; G.save.saveSettings(); };
    inv.appendChild(cb); b.appendChild(inv);
    const back = h('button', 'btn', '← 돌아가기'); back.onclick = () => this.navigation.back(); b.appendChild(back);
    const p = this.panel('설정', b, 'sessionWindow settingsWindow');
    this.open('settings', p); if (G.mode === 'play') G.paused = true;
    // The dialog can stay the same width when the drawing buffer changes.
    if (typeof ResizeObserver !== 'undefined') {
      const viewport = new ResizeObserver(() => {
        if (p.isConnected) showResolution(); else viewport.disconnect();
      });
      viewport.observe(this.overlay);
    }
  }

  // title & ending
  openCredits() {
    const b=h('div','gameCredits');
    b.appendChild(h('p','hint','SHAPE 팀 · C01<br>STARFALL · OrbitGrid'));
    const sound = h('a','soundCredit','지상 음향 출처 받기 · TXT');
    sound.href = 'licenses/mars-sound.txt';
    sound.download = 'STARFALL-mars-sound.txt';
    b.appendChild(sound);
    const licenses = h('p','hint');
    licenses.innerHTML = '화성·은하수 <a target="_blank" rel="noopener noreferrer" href="https://www.solarsystemscope.com/textures/">Solar System Scope</a> · <a target="_blank" rel="noopener noreferrer" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · 투영·색상·조명 조정<br>암석·조명 Poly Haven · CC0';
    b.appendChild(licenses);
    const notices = h('div','gameNotices');
    for (const [path, text] of [
      ['licenses/scene-effects.txt','Kenney 효과음 23종 · CC0'],
      ['licenses/three.txt','Three.js · MIT'],
      ['licenses/fflate.txt','fflate · MIT'],
      ['licenses/Barlow.txt','Barlow Condensed · OFL']
    ]) {
      const link = h('a','soundCredit',text);
      link.href = path;
      link.download = text.split(' ')[0] + '.txt';
      notices.appendChild(link);
    }
    b.appendChild(notices);
    this.open('credits',this.panel('제작 정보',b));
  }
  title(save, cb) {
    const hasSave = !!save;
    const t=h('div',''); t.id='title';
    t.innerHTML=`<div class="mast">
      <div class="insignia"><svg viewBox="0 0 50 22" aria-hidden="true"><path d="M1 21 12 1h6L7 21zm11 0L23 1h24L36 21z"/></svg>ORBIT GRID</div>
      <h1 class="logo">STARFALL</h1><div class="sub">화성 불시착</div>
      <nav class="menu" aria-label="게임 시작"></nav>
      <p class="modeHint"></p></div>
      <nav class="utilities" aria-label="안내"></nav>`;
    const menu=t.querySelector('.menu'), utility=t.querySelector('.utilities');
    function action(parent,label,run) {
      const b=h('button','tbtn',label);
      b.onclick=()=>{G.audio.init();G.audio.play('ui_click');run();};
      parent.appendChild(b);
      return b;
    }
    if(hasSave){
      const resume=action(menu,'이어하기',()=>cb('continue'));
      const detail=save?.rally ? callsign() : '정착 캠페인';
      resume.appendChild(h('small','',detail+'　SOL '+(1+Math.floor((save?.t||0)/360))));
    }
    if (!planet.explicit) {
      const slots = [[SAVE_KEY,'기존 행성','legacy'],[atlasKey(DEFAULT_WIDTH),'1차 확장','atlas'],
        [wildKey(DEFAULT_WIDTH),'외곽 탐사','wild'],[planetKey(DEFAULT_WIDTH),'미개척 화성','pioneer']];
      for (const [key,label,mode] of slots) {
        if (key===planet.key) continue;
        try {
          if (mode!=='pioneer' && !hasSlot(key)) continue;
          action(utility,label+' 열기',()=>{
            const url=new URL(location.href);
            url.searchParams.delete('layout');
            url.searchParams.delete('planet');
            url.searchParams.set(mode==='legacy'?'planet':'layout',mode);
            location.href=url.href;
          });
        } catch { /* Storage disabled */ }
      }
    }
    const nb=action(menu,'새로운 여정',()=>{
      if(G.save.has({newCampaign:true}) && !nb.dataset.sure){
        nb.dataset.sure=1;
        nb.innerHTML='새로 시작할까요?<small>'+(planet.protectedSlot?'기존 행성은 보존하고 확장 행성에 덮어씁니다':hasSave?'착륙하면 이전 기록을 덮어씁니다':'착륙하면 손상된 저장 기록을 덮어씁니다')+'</small>';
        return;
      }
      cb('new');
    });
    this.cancelStart = watchStartConfirmation(nb, t);
    action(menu,'비행 훈련',()=>cb('training'));
    action(menu,'챕터 선택',()=>this.chapterSelect(cb));
    action(utility,'여정 미리보기',()=>this.openJourney());
    action(utility,'조작법',()=>this.openHelp());
    action(utility,'설정',()=>this.openSettings());
    const test = action(utility, '테스트 모드', () => G.testDeck.open());
    test.title = '테스트 모드 열기 (₩)';
    test.appendChild(h('kbd', 'testKey', '₩'));
    test.setAttribute('aria-label', '테스트 모드');
    const titleTools = h('div','titleTools');
    t.appendChild(titleTools);
    action(titleTools,'제작 정보',()=>this.openCredits()).classList.add('creditsLink');
    const edition = globalThis.shapeEdition;
    if (edition) {
      const mode = action(titleTools, edition.lab ? '본편으로' : 'F2　시연 모드', edition.switchMode);
      mode.classList.add('editionLink');
      mode.title = edition.lab ? '본편 첫 화면으로 돌아가기' : '임시 저장으로 시연 도구 열기';
    }
    const tips=[
      ...(hasSave?['마지막으로 저장한 화성 기지에서 재개합니다.　'+W+' × '+W+' m']:[]),
      '기체를 골라 화성으로 향합니다. 불시착하면 광물로 기체를 개조하세요.',
      '10개 항로에서 레이스, 자유 비행, 도킹을 연습합니다.',
      '화성 불시착 · 정착지 건설 · 지구 귀환 중 한 장면을 바로 시작합니다.'
    ];
    const hint=t.querySelector('.modeHint');
    const highlight=i=>{
      [...menu.children].forEach((b,k)=>b.classList.toggle('current',k===i));
      hint.textContent=tips[i];
    };
    [...menu.children].forEach((b,i)=>{
      b.onfocus=()=>highlight(i);
      b.onpointermove=()=>{if(document.activeElement!==b)b.focus({preventScroll:true});};
    });
    highlight(0);
    document.body.appendChild(t);
    this.titleEl=t;
    menu.firstElementChild.focus({preventScroll:true});
  }
  chapterSelect(cb) {
    const classic=h('button','btn big','정착 캠페인');
    classic.onclick=()=>{
      if(G.save.has({newCampaign:true}) && !classic.dataset.sure){
        classic.dataset.sure=1; classic.textContent=planet.protectedSlot?'기존 행성 보존 · 확장 행성에 덮어쓰기':'불시착하면 기존 기록이 바뀝니다 · 계속하기';return;
      }
      this.closeAll(false);cb('classic');
    };
    const body = chapterPicker(i => {
      this.closeAll(false);
      cb('chapter', i);
    }, classic);
    const panel = this.panel('챕터 선택', body, 'chapterWindow');
    watchStartConfirmation(classic, panel);
    this.open('chsel', panel);
  }
  hideTitle() { if (this.titleEl) { this.titleEl.inert=true;this.titleEl.style.pointerEvents='none';this.titleEl.style.transition = 'opacity 1s'; this.titleEl.style.opacity = 0; setTimeout(() => this.titleEl && this.titleEl.remove(), 1000); } }
  ending(kind = 'escape') {
    const s = G.stats; const mins = Math.floor(s.playTime / 60), secs = Math.floor(s.playTime % 60);
    const E = ENDINGS[kind] || ENDINGS.escape;
    const seen = new Set(endingsSeen()); seen.add(kind);
    const chips = ENDING_ORDER.map((k) => `<span class="echip${k === kind ? ' now' : seen.has(k) ? ' seen' : ''}">${seen.has(k) ? ENDINGS[k].title : '???'}</span>`).join('');
    const e=h('div','ending');
    if(G.rally){
      const {last,record,total}=G.rally;
      e.classList.add('finish');
      e.innerHTML=`<div class="result">
        <div class="etag">${callsign()}　 /　 TROJAN</div>
        <h2 class="etitle">궤도 탈출 성공</h2>
        <div class="lap">${last.score.toFixed(2)}<span>초</span></div>
        <p>${last.score===record?'개인 최고 기록':'최고 기록　'+record.toFixed(2)+'초'}</p>
        <dl><div><dt>통과한 게이트</dt><dd>${last.gates} / 20</dd></div>
        <div><dt>소행성 요격</dt><dd>${last.kills}회</dd></div>
        <div><dt>기체 강화</dt><dd>${total}회</dd></div>
        <div><dt>날개 정렬 · 부스트 충전</dt><dd>${last.aligned||0}회</dd></div></dl>
        <div class="btns"><button class="btn big gold" id="again">화성에서 재도전</button>
        <button class="btn big" id="totitle">첫 화면</button></div></div>`;
    } else {
      if(E.tag==='BAD' || E.tag==='UNLUCKY')e.classList.add('bad');
      e.innerHTML=`<div class="endingStory"><div class="logo">STARFALL</div>
      <div class="etag">결말 ${ENDING_ORDER.indexOf(kind) + 1} / ${ENDING_ORDER.length}</div><div class="etitle">${E.title}</div>
      <div class="epi">${E.epi.replace('{pop}', G.entities.colonists.length)}</div>
      ${G.flight ? '<div class="hint">'+callsign()+' · 궤도 비행 '+G.flight.time.toFixed(1)+'초 · '+diagnosis().label+' 손상'+(has('field_repair')?' · 응급 수리 완료':'')+'</div>' : ''}
      </div><div class="endingReport">
      <div class="echips">발견한 결말 ${seen.size} / ${ENDING_ORDER.length}<div>${chips}</div></div>
      <div class="stats">
        <div>플레이 시간<b>${mins}:${String(secs).padStart(2, '0')}</b></div><div>채굴한 블록<b>${s.mined}</b></div><div>지은 건물<b>${s.built}</b></div>
        <div>처치<b>${s.kills}</b></div><div>제작<b>${s.crafted}</b></div><div>사망<b>${s.deaths}</b></div>
      </div>
      <div class="btns"><button class="btn big gold" id="totitle">첫 화면으로</button></div>
      <div class="credits">SOLACE 화성 원정대</div></div>`;
    }
    e.tabIndex=-1;
    e.setAttribute('role','dialog');
    e.querySelector('.etitle').id='endingTitle';
    e.setAttribute('aria-labelledby','endingTitle');
    e.setAttribute('aria-modal','true');
    this.root.appendChild(e);
    const clear = () => { if (!G.noSave && !G.rally) G.save.clear(); };
    const retry=e.querySelector('#again'), home=e.querySelector('#totitle');
    if (retry) retry.onclick = () => { G.cine.returnToSite(); e.remove(); };
    // Start at the story on short screens. Only arm a visible action.
    const scrollable=e.scrollHeight>e.clientHeight+1;
    (scrollable?e:retry||home).focus({preventScroll:true});
    e.addEventListener('keydown',event=>{
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
      if (event.repeat && ['Space','Enter','NumpadEnter'].includes(event.code)) event.preventDefault();
      if (event.code==='Tab') {
        event.preventDefault();
        const stops=[...(e.scrollHeight>e.clientHeight+1?[e]:[]),retry,home].filter(Boolean);
        const i=stops.indexOf(document.activeElement);
        stops[(i+(event.shiftKey?-1:1)+stops.length)%stops.length].focus();
      } else if (event.code==='ArrowLeft' || event.code==='ArrowRight') {
        event.preventDefault();
        (event.code==='ArrowLeft' && retry ? retry : home).focus();
      }
    });
    home.onclick = () => { if (G.testMode) return G.testDeck.exit(); clear(); location.reload(); };
    clear();
  }
}
