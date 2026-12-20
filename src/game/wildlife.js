import { G, flag, has } from '../core/state.js';
import { wdelta, wdist, near, damp } from '../core/constants.js';
import { SITES } from '../world/worldgen.js';
import { wildlifeSites, findFooting } from './wildlife-sites.js';
import { stepWildlife, separatePilot, wildlifeBodies, isReturning, setReturning } from './wildlife-walk.js';
import { createContact } from './wildlife-contact.js';
import { canSeeAnimal, wildlifeSignal } from './wildlife-signal.js';
import { guide, observed, record } from './wildlife-notes.js';
import { companion, adopt, dismiss, friendly } from './wildlife-bond.js';
import { followPilot } from './wildlife-follow.js';
import { hostile, createThreat } from './wildlife-hostile.js';
import { animalMotion } from '../render/fauna/animal-motion.mjs';
import { wildlifeView } from '../render/fauna/view.js';

const health = { horn:36, sand:24, coal:30, titan:196 };
const ice = {ice:1};
const slain = 'wildlife_titan_defeated';

function prompt(animal, riding) {
  const {key} = animal.site;
  const {name, clue} = guide[key];
  if (riding) return name + ' · 정차 후 내려서 관찰하세요';
  if (animal.fleeUntil > G.t) return name + ' · 놀라서 달아나는 중';
  if (animal.range < 1.65) return name + ' · 한 걸음 물러나세요';
  if (animal.range > 5.5) return name + ' · 조금 더 다가가세요';
  if (animal.state.pose !== 'reveal') return name + ' · 잠깐 멈춰서 기다리세요';
  if (!observed(key)) return '<b>G</b>' + name + ' 관찰' + (friendly(key) ? ' 후 동행 가능' : '');
  if (animal.state.startled) return name + ' · 진정할 때까지 기다리세요';
  let reply = name + ' · ' + clue;
  if (animal.state.canGreet) reply = '<b>G</b>' + name + '에게 인사';
  else if (animal.calmUntil > G.t) reply = name + ' · 안심 중 ' + Math.ceil(animal.calmUntil - G.t) + '초';
  else if (G.inv.has(ice)) reply = '<b>G</b>' + name + '에게 얼음 건네기 ×1';
  else reply += ' · 얼음 1개 필요';
  return reply + (friendly(key) ? '　<b>P</b>펫으로 동행' : '');
}

function hide(animal) {
  animal.checkIn = animal.unfold = 0;
  animal.active = false;
  animal.anchor = null;
  animal.range = Infinity;
  animal.view.hide();
  animal.contact.reset();
  animal.threat?.reset();
}

function draw(animal, mode, facing, dt, detail, pet, warning) {
  const {site, anchor:a, range} = animal;
  const p = G.player.p;
  const turn = facing - animal.yaw;
  animal.yaw += Math.atan2(Math.sin(turn),Math.cos(turn)) * (1 - Math.exp(-7*dt));
  animal.view.show({x:near(a.x,p.x),y:a.y,z:near(a.z,p.z)},animal.yaw,
    G.t + animal.offset,mode,animal.unfold,pet ? 0 : animal.state.reply,range,
    {scale:site.scale, detail, pet, hostile:!!animal.threat, warning, hurt:G.t < animal.hurtUntil});
}

export class Wildlife {
  constructor(scene) {
    this.call = wildlifeSignal();
    this.sites = wildlifeSites();
    this.animals = this.sites.map((site,i) => {
      const maxHp = health[site.key];
      return {
        site, view:wildlifeView(scene,site.key), motion:animalMotion(site.key),
        contact:createContact(site.key), anchor:null, checkIn:0, range:Infinity,
        yaw:-.46, unfold:0, state:null, active:false, offset:i * 1.137,
        threat:hostile(site.key) ? createThreat(site.key) : null,
        hp:maxHp, maxHp, calmUntil:0, fleeUntil:0, hurtUntil:0, downUntil:0, boss:site.key === 'titan'
      };
    });
    this.pet = this.attacker = this.hint = this.warning = null;
    this.recoverUntil = 0;
    this.shootable = [];
  }

  markers() {
    const marks = [];
    for (const animal of this.animals) {
      const {site,anchor,boss} = animal;
      const pet = animal === this.pet;
      if ((!site.lead && !pet) || (boss && has(slain))) continue;
      const p = pet ? anchor || G.player.p : anchor || site;
      marks.push({...site, x:p.x, z:p.z, pet, hostile:!!animal.threat,
        name:boss ? '절벽왕' : guide[site.key].name, observed:!boss && observed(site.key)});
    }
    return marks;
  }

  targets() { return this.shootable; }

  // A passing bolt can scare one wild individual without turning it into
  // a target, absorbing the bolt, or interfering with another hit.
  startleAlong(bolt, travel, entry) {
    let first = null;
    for (const a of this.animals) {
      if (!a.active || !a.anchor || a.range > 46 || a === this.pet || a.threat || !friendly(a.site.key)) continue;
      const [radius,height] = wildlifeBodies[a.site.key];
      const t = entry(bolt,travel,a.anchor,radius*a.site.scale,height*a.site.scale);
      if (t < travel) { travel = t; first = a; }
    }
    if (!first) return false;
    first.fleeUntil = G.t + 1.4;
    first.contact.reset();
    return true;
  }

  hit(animal, damage, point) {
    if (!animal.threat || !animal.anchor || animal.hp <= 0) return;
    animal.hp = Math.max(0,animal.hp - damage);
    animal.hurtUntil = G.t + .3;
    animal.calmUntil = 0;
    animal.threat.hit();
    G.ui.damageNumber(point.x,point.y,point.z,damage,false);
    G.fx.sparks(point.x,point.y,point.z,[3,1.6,.6],animal.hp ? 5 : 20,4);
    if (animal.hp) return;
    hide(animal);
    this.shootable = this.shootable.filter(t => t.animal !== animal);
    if (this.attacker === animal) this.attacker = null;
    if (!animal.boss) {
      animal.downUntil = G.t + 75;
    } else if (flag(slain)) {
      G.inv.add('crystal',3);
      G.ui.toast('절벽왕 처치 · 결정 ×3','ok');
    }
  }

  // The saved flag is an individual, so changing partners releases exactly
  // one animal back to its herd. Saves load after scene creation.
  syncPet() {
    const site = companion(this.sites);
    if ((this.pet?.site ?? null) === site) return;
    if (this.pet) hide(this.pet);
    this.pet = site ? this.animals.find(a => a.site === site) : null;
    if (this.pet) {
      this.pet.contact.reset();
      this.pet.unfold = 0;
    }
  }

  follow(dt, riding, occupied) {
    const pet = this.pet;
    if (!pet) return;
    if (riding) { if (pet.anchor) hide(pet); return; }
    const {anchor,mode,facing} = followPilot(pet.anchor,dt,occupied);
    if (!anchor) { hide(pet); return; }
    pet.anchor = anchor;
    pet.active = true;
    const p = G.player.p;
    pet.range = wdist(anchor.x,anchor.z,p.x,p.z);
    draw(pet,mode,facing,dt,true,true,false);
  }

  gather(dt) {
    const p = G.player.p;
    const nearby = [], occupied = [];
    for (const a of this.animals) {
      if (a === this.pet) continue;
      const {site} = a;
      const distance = wdist(p.x,p.z,site.x,site.z);
      if (a.boss && has(slain)) {
        if (a.active) hide(a);
        continue;
      }
      if (a.hp === 0) {
        if (!a.boss && (G.t < a.downUntil || distance <= 46)) continue;
        a.hp = a.maxHp;
      }
      if (distance > 76) {
        if (a.active) hide(a);
        continue;
      }
      a.active = true;
      a.checkIn -= dt;
      if (a.checkIn <= 0 || (a.anchor && a.anchor.y <= G.water.level + .15)) {
        const old = a.anchor;
        const foot = old && findFooting(site,old.x,old.z,0);
        if (!foot) { a.contact.reset(); a.threat?.reset(); }
        a.anchor = foot || findFooting(site,site.x,site.z,10,occupied)
          || findFooting(site,site.x,site.z,26,occupied);
        a.checkIn = a.anchor ? .4 : 2;
      }
      if (!a.anchor) { a.view.hide(); continue; }
      const {x,y,z} = a.anchor;
      occupied.push(a.anchor);
      a.range = Math.hypot(wdelta(x,p.x),wdelta(z,p.z),y-p.y);
      if (a.range > 46) {
        a.contact.step(a.range,dt,false,observed(site.key));
        a.view.hide();
        a.threat?.reset();
        continue;
      }
      nearby.push(a);
    }
    return {nearby:nearby.sort((a,b) => a.range-b.range),occupied};
  }

  // Keep only active encounters and injured animals in a lab rewind.
  // The regular campaign save uses the existing observation and pet flags.
  captureReplay() {
    return {
      attacker:this.attacker?.site.uid, recoverUntil:this.recoverUntil,
      animals:this.animals.filter(a => a.active || a.hp !== a.maxHp || a.calmUntil > G.t || a.fleeUntil > G.t).map(a => ({
        uid:a.site.uid, hp:a.hp, calmUntil:a.calmUntil, fleeUntil:a.fleeUntil,
        downUntil:a.downUntil, hurtUntil:a.hurtUntil,
        yaw:a.yaw, unfold:a.unfold, active:a.active, anchor:a.anchor && {...a.anchor},
        range:a.range, checkIn:a.checkIn, contact:a.contact.snapshot(),
        motion:a.motion.snapshot(), threat:a.threat?.snapshot(), returning:isReturning(a.site)
      }))
    };
  }

  restoreReplay(snapshot) {
    const saved = new Map(snapshot?.animals.map(a => [a.uid,a]));
    this.call.stop();
    this.hint = this.warning = this.attacker = this.pet = null;
    this.recoverUntil = snapshot?.recoverUntil ?? 0;
    this.shootable = [];
    this.showBoss(null);
    this.syncPet();
    for (const a of this.animals) {
      hide(a);
      const s = saved.get(a.site.uid);
      a.hp = s?.hp ?? a.maxHp;
      a.calmUntil = s?.calmUntil ?? 0;
      a.fleeUntil = s?.fleeUntil ?? 0;
      a.downUntil = s?.downUntil ?? 0;
      a.hurtUntil = s?.hurtUntil ?? 0;
      a.yaw = s?.yaw ?? -.46;
      a.motion.restore(s?.motion);
      setReturning(a.site,s?.returning);
      if (!s) continue;
      a.active = s.active;
      a.anchor = s.anchor && {...s.anchor};
      a.unfold = s.unfold;
      a.range = s.range;
      a.checkIn = s.checkIn;
      a.contact.restore(s.contact);
      a.threat?.restore(s.threat);
      if (snapshot.attacker === a.site.uid) this.attacker = a;
      if (a.anchor && a.range <= 46) this.track(a);
    }
  }

  track(a) {
    if (!a.threat || !a.hp) return;
    this.shootable.push({animal:a,p:a.anchor,h:a.boss ? 7 : 1.5*a.site.scale,
      r:a.boss ? 3.5 : .95*a.site.scale});
  }

  showBoss(boss) {
    // The story queen owns the original bar while her battle is active.
    if (!G.events?.boss && (boss || this.bossVisible)) G.ui.bossBar(boss);
    this.bossVisible = !!boss && !G.events?.boss;
  }

  engage(a, visible, allowed, dt) {
    if (!a.threat) return null;
    const {anchor,range} = a;
    const action = a.threat.step({anchor,range,visible,dt,allowed,
      riding:!!G.expedition?.riding,hpRatio:a.hp/a.maxHp});
    if (action.warning) {
      this.warning = action.warning;
      this.attacker = a;
    } else if (this.attacker === a) this.attacker = null;
    if (action.pulse) {
      const p = G.player.p;
      G.fx.ring(near(anchor.x,p.x),anchor.y+.18,near(anchor.z,p.z),1,action.pulse,0x67deff,.56);
      G.audio.play('explosion',{volume:.5});
    }
    if (action.strike) {
      G.player.damage(action.strike,anchor);
      this.recoverUntil = G.t + 1.25;
      this.attacker = null;
    }
    return action;
  }

  update(dt) {
    this.hint = this.warning = null;
    if (!(dt > 0) || G.mode !== 'play' || G.player.dead) {
      this.call.stop();
      return;
    }
    const pilot = G.player, p = pilot.p, input = G.input;
    const riding = !!G.expedition?.riding;
    const still = !riding && pilot.body.grounded && pilot.speed < .15;
    const field = !G.menu && !G.photoCam && !G.rally?.flying && !G.cine?.cur;
    const controls = field && input.fieldKeys && !G.buildings.ghost;
    const combat = field && !riding && wdist(p.x,p.z,SITES.crash.x,SITES.crash.z) > 22;
    this.syncPet();
    this.shootable.length = 0;
    const {nearby,occupied} = this.gather(dt);
    const detailLimit = G.renderTier === 'low' ? 3 : 5;
    if (this.attacker && !nearby.includes(this.attacker)) this.attacker = null;
    let nearest = null, boss = null;
    for (const [index,a] of nearby.entries()) {
      const {site,range,anchor} = a;
      const visible = range <= (a.boss ? 16 : 7) && canSeeAnimal(p,anchor);
      const fleeing = G.t < a.fleeUntil;
      const state = a.state = a.contact.step(visible || range > 7 ? range : Infinity,
        dt,still && !a.boss && !fleeing,observed(site.key));
      if (a.boss && range <= 32) boss = a;
      if (visible && !a.boss && !nearest) nearest = a;
      // A crowd cannot chain attacks. Keep a windup on the same attacker
      // even when another animal moves closer to the player.
      const allowed = combat && G.t >= a.calmUntil && G.t >= this.recoverUntil && (!this.attacker || this.attacker === a);
      const action = this.engage(a,visible,allowed,dt);
      state.startled = action?.mode === 'alert' || action?.mode === 'flee';
      if (pilot.dead) { this.showBoss(null); return; }
      const dx = wdelta(anchor.x,p.x), dz = wdelta(anchor.z,p.z);
      a.unfold = a.boss ? Number(!!action.charge)
        : damp(a.unfold, Number(state.pose === 'reveal'),7,dt);
      const motion = a.motion({...state,anchor:site,range,riding},G.t+a.offset,dt,a.unfold,dx,dz);
      let mode = action?.mode ?? motion.mode, facing = action?.facing ?? motion.facing;
      const contact = field && !riding && visible && !a.boss && range < 3;
      const shy = site.key === 'frost' || site.key === 'whisker';
      if (fleeing || (shy && contact && range < 1.55 && G.t >= a.calmUntil)) {
        mode = 'flee';
        facing = Math.atan2(dx,dz);
      }
      let next = stepWildlife(site,anchor,mode,facing,dt,action?.speed,occupied);
      if (contact) next = separatePilot(site,next,occupied,anchor);
      if (next !== anchor) {
        facing = Math.atan2(wdelta(next.x,anchor.x),wdelta(next.z,anchor.z));
        occupied[occupied.indexOf(anchor)] = next;
        a.anchor = next;
      } else if (mode === 'walk') mode = 'idle';
      this.track(a);
      draw(a,mode,facing,dt,a.boss || index < detailLimit || !!action?.warning,false,!!action?.warning);
    }
    this.showBoss(boss);
    this.follow(dt,riding,occupied);
    if (!field || G.buildings.ghost) return;
    // Short chords can be released before the next low-frame-rate tick.
    const shift = input.down('ShiftLeft') || input.down('ShiftRight') ||
      input.hit('ShiftLeft') || input.hit('ShiftRight');
    if (controls && shift && input.hit('KeyP') && this.pet) {
      dismiss(this.pet.site);
      this.syncPet();
      return;
    }
    if (!nearest) {
      if (this.pet && !riding && still) this.hint = guide[this.pet.site.key].name + ' 동행 중　<b>Shift + P</b>동행 해제';
      return;
    }
    this.hint = prompt(nearest,riding);
    if (!controls || nearest.state.pose !== 'reveal') return;
    const {key} = nearest.site;
    if (input.hit('KeyG')) {
      if (record(key)) G.audio.play('ui_click');
      else if (!nearest.state.startled && nearest.contact.greet()) {
        nearest.calmUntil = Math.max(nearest.calmUntil,G.t + 12);
        this.call.play(key);
        G.ui.toast(guide[key].name + '이 인사에 답했어요.','ok');
      } else if (!nearest.state.startled && !this.warning && G.t >= nearest.calmUntil && G.inv.take(ice)) {
        nearest.calmUntil = G.t + 35;
        this.call.play(key);
        G.ui.toast(guide[key].name + '에게 얼음을 건넸어요 · 35초 동안 안심합니다','ok');
      }
    }
    if (!shift && friendly(key) && input.hit('KeyP')) {
      if (!observed(key)) G.ui.toast('먼저 G로 관찰하세요.','info');
      else if (adopt(nearest.site)) {
        this.syncPet();
        this.call.play(key);
      }
    }
  }
}
