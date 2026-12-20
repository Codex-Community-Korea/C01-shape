import { G } from '../core/state.js';
import { wdelta } from '../core/constants.js';

// Ordinary predators leave room for a quiet observation from 4–5.5 metres.
const attacks = {
  horn: { trigger: 3.8, start: 3.8, chase: 0, windup: 1.15, duration: .62,
    speed: 7.6, reach: 1.5, damage: 17, cooldown: 3.2, warning: '주상뿔소 돌진 · 옆으로 피하세요' },
  sand: { trigger: 3.5, start: 1.95, chase: 2.65, windup: .7, duration: .28,
    speed: 2.8, reach: 1.55, damage: 10, cooldown: 2.4, warning: '모래아귀 물기 · 뒤로 물러나세요' },
  coal: { trigger: 3.7, start: 2.65, chase: 1.4, windup: 1.25, duration: .35,
    speed: 0, reach: 3, damage: 13, cooldown: 3.6, warning: '불턱 열기 · 3m 밖으로 피하세요' },
};

export function hostile(key) {
  return key === 'titan' || Object.hasOwn(attacks, key);
}

const idle = Object.freeze({mode:null, facing:null, speed:0, warning:'', strike:0, pulse:0});

export function createThreat(key) {
  if (key === 'titan') return createTitanThreat();
  const attack = hostile(key) ? attacks[key] : null;
  let phase = 'idle', left = 0, aim = 0;

  function reset() {
    phase = 'idle';
    left = 0;
  }
  function hit() {
    if (!attack) return;
    // A blaster hit interrupts even a committed charge.
    phase = 'stunned';
    left = .55;
  }
  function recover() {
    phase = 'cooldown';
    left = attack.cooldown;
  }

  function step({anchor, range, visible, riding, dt, allowed}) {
    if (!attack || !(dt > 0)) return idle;
    if (phase === 'stunned') {
      left -= dt;
      if (left > 0) return {...idle, mode:'alert'};
      // Keep the original stagger. Spend the rest of the 1.4 s reaction
      // retreating along the existing terrain-aware path.
      phase = 'retreat';
      left += .85;
    } else if (phase === 'retreat' || phase === 'cooldown') left -= dt;
    if (phase === 'retreat' || phase === 'cooldown') {
      if (left > 0) {
        if (visible && !riding && anchor && (phase === 'retreat' || left > attack.cooldown - .75)) {
          const p = G.player.p;
          return {...idle, mode:'flee', facing:Math.atan2(wdelta(anchor.x,p.x),wdelta(anchor.z,p.z))};
        }
        return idle;
      }
      reset();
    }
    if (!allowed || riding || !visible || !anchor || !(range <= 5.5)) {
      if (phase === 'strike') recover();
      else reset();
      return idle;
    }

    const p = G.player.p;
    const dx = wdelta(p.x, anchor.x), dz = wdelta(p.z, anchor.z);
    const facing = Math.atan2(dx, dz);
    const warning = attack.warning;
    if (phase === 'idle') {
      if (range > attack.trigger) return idle;
      phase = 'approach';
      left = 2;
    }
    if (phase === 'approach') {
      if (range > attack.trigger) { reset(); return idle; }
      // Give up if a cliff or a structure blocks the approach.
      if ((left -= dt) <= 0) { recover(); return idle; }
      if (range > attack.start) return {mode:'walk', facing, speed:attack.chase, warning, strike:0};
      // Lock the heading before the windup so a sidestep can evade the horns.
      phase = 'windup';
      aim = facing;
      left = attack.windup;
    }
    if (phase === 'windup') {
      if (key !== 'horn') aim = facing;
      left -= dt;
      if (left > 0) return {mode:'alert', facing:aim, speed:0, warning, strike:0};
      phase = 'strike';
      left = attack.duration;
    }

    // Test against the live position each frame, never a predicted impact.
    // The heat pulse is radial, while the charge and bite only hit in front.
    const ahead = dx * Math.sin(aim) + dz * Math.cos(aim);
    const connects = range <= attack.reach && (key === 'coal' || ahead >= -.1);
    left -= dt;
    if (connects || left <= 0) recover();
    return {mode:'attack', facing:aim, speed:connects ? 0 : attack.speed,
      warning, strike:connects ? attack.damage : 0};
  }
  function snapshot() { return {phase, left, aim}; }
  function restore(data) {
    if (!data) return reset();
    ({phase, left, aim} = data);
  }
  return {step, reset, hit, snapshot, restore};
}

function createTitanThreat() {
  let phase, left, aim, charge, enraged, stagger, poise;

  function reset() {
    phase = 'idle';
    left = aim = stagger = poise = 0;
    charge = enraged = false;
  }
  reset();

  function hit() {
    // A volley can stagger the approach once. A committed attack cannot
    // be cancelled by holding the trigger or firing multiple pellets.
    if (poise > 0 || (phase !== 'idle' && phase !== 'approach')) return;
    stagger = .24;
    poise = 4;
  }
  function recover() {
    charge = !charge;
    phase = 'cooldown';
    left = enraged ? 1.45 : 2.3;
  }

  function step({anchor, range, visible, riding, dt, allowed, hpRatio = 1}) {
    if (!(dt > 0)) return idle;
    poise = Math.max(0, poise - dt);
    stagger = Math.max(0, stagger - dt);
    if (phase === 'cooldown') {
      left -= dt;
      if (left > 0) return idle;
      phase = 'idle';
    }
    if (!allowed || riding || !anchor || !visible || !(range <= 16)) {
      if (phase === 'dash') recover();
      else phase = 'idle';
      return idle;
    }
    if (stagger > 0) return {...idle, mode:'alert'};

    const p = G.player.p;
    const dx = wdelta(p.x, anchor.x), dz = wdelta(p.z, anchor.z);
    const facing = Math.atan2(dx, dz);
    const warning = charge ? '절벽왕 돌진 · 옆으로 피하세요' : '절벽왕 충격파 · 9m 밖으로 피하거나 점프하세요';
    if (phase === 'idle') {
      phase = 'approach';
      left = 2.4;
    }
    if (phase === 'approach') {
      left -= dt;
      if (!charge && range > 7.5 && left > 0)
        return {...idle, mode:'walk', facing, speed:hpRatio < .5 ? 5.5 : 4, warning};
      // Fix the direction and the timing together. Damage taken during
      // the windup must not shorten the player's dodge window.
      aim = facing;
      enraged = hpRatio < .5;
      phase = 'windup';
      left = (charge ? 1.45 : 1.35) * (enraged ? .84 : 1);
    }
    if (phase === 'windup') {
      left -= dt;
      if (left > 0) return {...idle, mode:'alert', facing:aim, warning, charge};
      if (!charge) {
        // A single ground impact. Jumping at contact also clears the whole
        // pulse if the pilot lands before its visible ring fades.
        const grounded = G.player.body.grounded && Math.abs(p.y - anchor.y) < 2.7;
        const strike = grounded && dx*dx + dz*dz <= 9*9 ? (enraged ? 22 : 17) : 0;
        recover();
        return {...idle, mode:'attack', facing:aim, strike, pulse:9};
      }
      phase = 'dash';
      left = enraged ? .84 : .96;
    }

    const ahead = dx * Math.sin(aim) + dz * Math.cos(aim);
    const side = dx * Math.cos(aim) - dz * Math.sin(aim);
    const connects = ahead >= -.1 && ahead <= 4.1 && Math.abs(side) <= 3.4
      && Math.abs(p.y - anchor.y) <= 3.5;
    left -= dt;
    if (connects || left <= 0) recover();
    return {...idle, mode:'attack', facing:aim, warning, charge:true,
      speed:connects ? 0 : enraged ? 16.4 : 14,
      strike:connects ? (enraged ? 25 : 20) : 0};
  }
  function snapshot() { return {phase, left, aim, charge, enraged, stagger, poise}; }
  function restore(data) {
    if (!data) return reset();
    ({phase, left, aim, charge, enraged, stagger, poise} = data);
  }
  return {step, reset, hit, snapshot, restore};
}
