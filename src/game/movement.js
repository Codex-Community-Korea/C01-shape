import { PHYSICS_STEP, WALK, SPRINT, JUMP_V, damp } from '../core/constants.js';
import { has } from '../core/state.js';
import { fieldAt } from './regions.js';
import { moveBody } from './physics.js';
import { ceiling, support } from './physics.js';
import { waterDepth, isSwimming } from './immersion.js';

// Sample control edges once, then apply thrust and gravity on the same clock.
// Small steps keep a tap jump high enough to clear a block at low frame rates.
export function moveSuit(p, world, inp, canAct, elapsed, water) {
  const down = key => canAct && inp.down(key);
  const steps = Math.ceil(elapsed / PHYSICS_STEP), dt = elapsed / steps;
  const stepsFor = key => {
    if (!canAct) return 0;
    return inp.down(key) ? steps : Math.round((inp.tapFraction?.(key, elapsed) || 0) * steps);
  };
  const right = stepsFor('KeyD'), left = stepsFor('KeyA'), ahead = stepsFor('KeyW'), back = stepsFor('KeyS');
  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  const wish = { x:0, z:0 };
  const sprint = down('ShiftLeft') || down('ShiftRight');
  const swim = isSwimming(waterDepth(p.p.y, water));
  const area=fieldAt(p.p);
  p.region=area;
  const spd = swim ? (sprint ? 4.1 : 2.75) : sprint ? SPRINT*(area?.speed??1) : WALK;
  const result = {swim, jumped:false, landed:false, landV:0};
  for (let i=0; i<steps; i++) {
    const mx = (i < right) - (i < left), mz = (i < ahead) - (i < back);
    const length = Math.hypot(mx, mz), moving = length > 0;
    wish.x = (cos*mx - sin*mz)/(length||1);
    wish.z = (-sin*mx - cos*mz)/(length||1);
    const first = i === 0;
    const v = p.v;
    const initialSpeed = Math.hypot(v.x, v.z);
    const along = v.x*wish.x + v.z*wish.z;
    const depth = waterDepth(p.p.y, water);
    if (!isSwimming(depth) || v.y <= 0) p.climbingOut = false;
    const afloat = isSwimming(depth) && !p.climbingOut;
    if (afloat) {
      const response = moving ? 5 : 4;
      v.x = damp(v.x, wish.x * spd, response, dt);
      v.z = damp(v.z, wish.z * spd, response, dt);
    } else if (p.body.grounded) {
      const response = !moving ? 24 : along < 0 ? 27 : 18;
      v.x = damp(v.x, wish.x*spd, response, dt);
      v.z = damp(v.z, wish.z*spd, response, dt);
    } else if (moving) {
      // Keep ballistic momentum with no input, but let an opposite input arrest a drift.
      const cross = 1 - Math.exp(-3.5*dt);
      const accel = spd * (along < 0 ? 4.2 : p.jetting ? 3.4 : 2.2);
      v.x += wish.x*accel*dt - (v.x - wish.x*along)*cross;
      v.z += wish.z*accel*dt - (v.z - wish.z*along)*cross;
    } else {
      v.x *= Math.exp(-.5*dt);
      v.z *= Math.exp(-.5*dt);
    }
    // jump / jetpack / swim
    p.jumpT += dt;
    // coyote time (jump just after walking off a ledge) and jump buffering (Space pressed just before landing)
    p.coyote = p.body.grounded ? 0.12 : Math.max(0, (p.coyote || 0) - dt);
    if (first && canAct && inp.hit('Space')) p.jumpBuf = 0.15; else p.jumpBuf = Math.max(0, (p.jumpBuf || 0) - dt);
    if (afloat) {
      p.coyote = p.jumpBuf = 0;
      p.jumpHeld = false;
    }
    if (canAct && p.jumpBuf > 0 && p.coyote > 0 && p.v.y < 3) {
      p.v.y = JUMP_V; p.jumpT = 0; p.jumpBuf = 0; p.coyote = 0; p.jumps = (p.jumps || 0) + 1; p.jumpHeld = true;
      p.body.grounded = false; result.jumped = true;
    }
    // variable height: let go early for a short hop
    // (a tap still rises ~1.3 m so one block can always be cleared; holding goes to ~1.9 m)
    if (p.jumpHeld && (!inp.down('Space') || p.v.y <= 0)) { if (p.jumpT < 0.35) p.v.y = Math.min(p.v.y,5.8*Math.sqrt(Math.max(1,area?.gravity??1))); p.jumpHeld = false; }
    p.jetting = false;
    // the salvaged thruster pack (chapter 1) is a short hop; the crafted jetpack (chapter 2) flies properly
    const fullJet = has('jetpack');
    p.maxJet = (has('jet2') ? 160 : fullJet ? 100 : 40) * (has('shard5') ? 1.35 : 1); p.jet = Math.min(p.jet, p.maxJet);
    const jetCap = has('jet2') ? 9 : fullJet ? 7 : 5.6;
    const boostHeld = !isSwimming(depth) && down('Space');
    // Follow the struck face only while the same Space press is held.
    // Moving out from under it restores thrust even before landing.
    if (p.jetCeiling != null) {
      const gap = p.jetCeiling - (p.p.y + p.body.h);
      if (!boostHeld || p.body.grounded || gap < -.001 || gap > p.body.h ||
          !Number.isFinite(ceiling(world, p.body, gap + .002))) p.jetCeiling = null;
    }
    // thrust only below the pack's speed cap, so holding Space never cuts a jump or geyser launch short
    if (boostHeld && p.jetCeiling == null && !p.body.grounded && (fullJet || has('thrusters')) && p.jet > 0 && (p.jumpT > 0.22 || p.v.y < 1) && p.v.y < jetCap) {
      p.jetting = true; p.boostTime = (p.boostTime || 0) + dt;
      p.v.y = Math.min(p.v.y + (has('jet2') ? 30 : fullJet ? 25 : 23) * dt, jetCap);
      if (moving) { p.v.x += wish.x * 7 * dt; p.v.z += wish.z * 7 * dt; } // directional thrust
      p.jet = Math.max(0, p.jet - (has('jet2') ? 14 : 22) * dt);
    }
    // input never pushes air speed past the cap; outside pushes (geysers, whirlwinds, blasts) bleed off smoothly
    if (!p.body.grounded && moving) {
      const cap = spd * (p.jetting ? 1.45 : 1.15), hs = Math.hypot(p.v.x, p.v.z), hs0 = initialSpeed;
      if (hs > cap) { const k = (hs0 > cap ? Math.max(cap, Math.min(hs, hs0) - 9 * dt) : cap) / hs; p.v.x *= k; p.v.z *= k; }
    }
    if (afloat) {
      // Opposing drag and buoyancy bring an idle suit to rest with the
      // intake above water. Holding Space does not spend thruster fuel.
      const rise = down('Space');
      const dive = !rise && down('KeyZ');
      const target = rise ? 1.06 : 1.26;
      const speed = dive ? -2.65 : Math.max(-1, Math.min(rise ? 3.7 : 1.1, (depth-target) * 3.7));
      p.body.gravity = 0;
      v.y = damp(Math.max(-6,Math.min(4,v.y)),speed,7,dt);
    } else p.body.gravity = area?.gravity??1;
    p.jet=Math.min(p.maxJet,p.jet+((p.body.grounded?18:0)+(area?.jet||0))*dt);
    const contact = moveBody(world, p.body, dt);
    // Cut thrust in a low gap, where it would just pin the helmet in
    // place. A pilot under a high roof still needs lift to break a fall.
    if (boostHeld && contact.headY != null &&
        Number.isFinite(support(world, p.p.x, p.p.y, p.p.z, p.body.hw, p.body.h))) {
      p.jetCeiling = contact.headY;
      p.jetting = false;
    }
    // Avoid repeated helmet strikes under a mined ledge. A shallow bank
    // needs only enough clearance to reach its top below the waterline.
    if (afloat && contact.blocked && moving && down('Space') && depth < 1.42 &&
        !Number.isFinite(ceiling(world, p.body, contact.blockedHeight))) {
      p.climbingOut = true;
      p.jumpT = 0;
      v.y = JUMP_V;
    }
    if (contact.landed) {
      result.landed = true;
      result.landV = Math.min(result.landV, contact.landV);
    }
  }
  return result;
}
