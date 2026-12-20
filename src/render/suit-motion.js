import { Euler, MathUtils, Quaternion, Vector3 } from 'three';

const { clamp, euclideanModulo, lerp, smoothstep } = MathUtils;
const tau = 2 * Math.PI;

// One rigid two-link solve for both suits. Targets are in the root's frame,
// measured at the tread. The pelvis can move while the supporting sole stays put.
export function createBootRig(hips, legs) {
  const feet = legs.map(({ leg, shin, foot, side }) => ({
    leg, shin, foot, side, joint: new Vector3(), x: 0,
    rest: side * .029, from: side * .029, fromPitch: 0, fromLift: 0,
    z: side * .029, pitch: 0, lift: 0, yaw: 0,
    upper: shin.position.length(), lower: foot.position.length(),
    thighOffset: Math.atan2(shin.position.z, -shin.position.y),
    shinOffset: Math.atan2(foot.position.z, -foot.position.y),
  }));
  const inverse = new Quaternion(), sole = new Quaternion();
  const xAxis = new Vector3(1, 0, 0), tilt = new Euler(0, 0, 0, 'ZXY');

  let heading, free, age = 0, duration = 0;
  // In-place turns load one boot and replant the other. Keep the standing
  // sole facing its old bearing until the foot has lifted to catch up.
  function pivot(dt, yaw, standing) {
    const delta = yaw - (heading ?? yaw);
    heading = yaw;
    if (!standing || Math.abs(delta) > 1) {
      free = null;
      for (const step of feet) step.yaw = Math.abs(step.yaw) < .001 ? 0 : MathUtils.damp(step.yaw, 0, 22, dt);
      return;
    }
    for (const step of feet) step.yaw = clamp(step.yaw - delta, -.73, .73);
    if (!free) {
      const [a, b] = feet;
      const next = Math.abs(a.yaw) > Math.abs(b.yaw) ? a : b;
      if (Math.abs(next.yaw) < .125) return;
      free = next;
      duration = lerp(.315, .181, smoothstep(Math.abs(delta) / Math.max(dt, 1e-5), .6, 3));
      age = 0;
    }
    const before = smoothstep(age, 0, duration);
    age += dt;
    const lift = smoothstep(age, 0, duration);
    const stepHeight = Math.sin(Math.PI * lift);
    free.lift += .034 * stepHeight;
    hips.position.x -= .011 * free.side * stepHeight;
    free.yaw *= (1 - lift) / (1 - before);
    if (lift === 1) free = null;
  }

  function plant(height, cushion = 0) {
    inverse.copy(hips.quaternion).invert();
    for (const step of feet) {
      const { leg, joint, upper, lower } = step;
      const edge = step.pitch > 0 ? .1455 : -.0355;
      const co = Math.cos(step.pitch), si = Math.sin(step.pitch);
      joint.copy(leg.position).applyQuaternion(hips.quaternion);
      const x = leg.position.x + step.x, z = step.z + .121 * si + edge * (1 - co);
      const c = Math.cos(step.yaw), s = Math.sin(step.yaw);
      step.dx = x * c + z * s - joint.x - hips.position.x;
      step.dz = z * c - x * s - joint.z;
      // At toe-off the rounded front of the sole takes over from the tread.
      step.ankle = Math.max(.121 * co + edge * si, .115 * co + .1645 * si, .10973 * co + .17723 * si) + step.lift;
      const vertical = Math.sqrt(Math.max(0, (upper + lower - .004) ** 2 - step.dx ** 2 - step.dz ** 2));
      const limit = step.ankle + vertical - joint.y;
      // Ease the pelvis down before a long recovery step reaches full extension.
      const margin = Math.max(0, cushion - Math.abs(limit - height));
      height = Math.min(height, limit) - (margin ? margin * margin / (4 * cushion) : 0);
    }
    hips.position.y = height;
    for (const { leg, shin, foot, upper, lower, joint, ankle, dx, dz, pitch, yaw, thighOffset, shinOffset } of feet) {
      const dy = height + joint.y - ankle;
      const down = Math.sqrt(dx * dx + dy * dy);
      const bend = Math.acos(clamp((down * down + dz * dz - upper * upper - lower * lower) / (2 * upper * lower), -1, 1));
      const thigh = Math.atan2(-dz, down) - Math.atan2(lower * Math.sin(bend), upper + lower * Math.cos(bend));
      leg.quaternion.setFromEuler(tilt.set(thigh + thighOffset, 0, Math.atan2(dx, dy), 'ZXY'));
      shin.rotation.x = bend + shinOffset - thighOffset;
      if (yaw) sole.setFromEuler(tilt.set(pitch, yaw, 0, 'YXZ'));
      else sole.setFromAxisAngle(xAxis, pitch);
      foot.quaternion.copy(leg.quaternion).multiply(shin.quaternion).invert().multiply(sole);
      leg.quaternion.premultiply(inverse);
    }
  }
  return { feet, plant, pivot };
}

// Hold a look or a gesture before releasing it. Rise and release deliberately
// have independent timing so the wrist can follow the shoulder.
export function beat(t, start, peak, release, end) {
  return smoothstep(t, start, peak) * (1 - smoothstep(t, release, end));
}

export function createPilotStride(group, hips, hipHeight, legs) {
  const { feet, plant, pivot } = createBootRig(hips, legs);
  const motion = { walk: 0, run: 0, turn: 0, reach: 0, weight: 0, fall: 0, kick: 0 };
  let phase = 0, kickPhase = 0, elapsed = 0, travel = 0, mode, loaded = feet[1];
  let lastX, lastY, lastZ, yaw, forward = 1, lateral = 0, direction = 1, pace = 0, sinceLanding = 1;

  return (dt, o, smooth) => {
    const speed = Math.max(0, o.speed || 0);
    const air = !o.grounded || o.swimming;
    const next = air ? 'air' : speed > .002 ? 'stride' : 'rest';
    const pos = group.position, heading = group.rotation.y;
    const dx = pos.x - lastX, dz = pos.z - lastZ;
    const moved = Math.hypot(dx, dz);
    const dy = lastY == null ? 0 : pos.y - lastY;
    const turn = yaw == null ? 0 : heading - yaw;
    const tick = Math.max(dt, 1e-5);
    lastX = pos.x; lastY = pos.y; lastZ = pos.z; yaw = heading;
    // Cutscenes drive their own boot and hand targets and omit speed.
    if (o.speed == null) {
      mode = undefined;
      hips.position.x = 0;
      motion.walk = motion.run = motion.reach = motion.weight = motion.turn = 0;
      return motion;
    }
    const walking = next === 'stride';
    // Use actual root travel through acceleration and strafe. In a stationary
    // preview there is only a supplied speed. Ignore teleports and respawns.
    const tracked = moved > 1e-6 && moved < speed * dt + .27;
    const advance = walking ? (tracked ? moved : speed * dt) / group.scale.z : 0;
    const sin = Math.sin(heading), cos = Math.cos(heading);
    const stepZ = tracked ? (dx * sin + dz * cos) / group.scale.z : advance;
    const stepX = tracked ? (dx * cos - dz * sin) / group.scale.x : 0;
    if (walking) {
      const front = stepZ / (advance || 1), across = stepX / (advance || 1);
      // Reverse the cycle for backpedalling, including the heel and toe roll.
      if (Math.abs(front) > .18 || mode !== next) direction = front < 0 ? -1 : 1;
      forward = mode === next ? smooth(forward, Math.abs(front)) : Math.abs(front);
      lateral = mode === next ? smooth(lateral, across * direction) : across * direction;
    }
    motion.walk = smooth(motion.walk, walking ? smoothstep(speed, .05, 1.25) : 0);
    motion.run = smooth(motion.run, walking ? smoothstep(speed, 1.75, 4.55) : 0);
    motion.turn = smooth(motion.turn, mode ? clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) / (4 * tick), -1, 1) : 0);
    const { walk, run } = motion;
    // Shorter ground contact at speed, leaving a flight interval in a run.
    // The toe still releases at the same distance behind the pelvis.
    pace = smooth(pace, speed);
    const length = 1.14 + .107 * Math.min(2, pace) + .46 * Math.max(0, pace - 2);
    const breadth = Math.abs(lateral), span = 1 - .62 * breadth;
    const lead = .22 * span, rear = .43 * span;
    const change = next !== mode;
    if (change) {
      elapsed = travel = 0;
      loaded = feet[0].lift < feet[1].lift ? feet[0] : feet[1];
      if (walking && mode === 'rest' && breadth > .55 && feet[0].lift + feet[1].lift < .001)
        loaded = stepX > 0 ? feet[0] : feet[1];
      const stagger = clamp(loaded.z, -.08, .08);
      for (const step of feet) {
        step.planted = step === loaded && mode === 'rest';
        step.shiftX = step.shiftZ = 0;
        step.from = step.z;
        step.fromX = step.x;
        step.fromLift = step.lift;
        step.fromPitch = step.pitch;
        step.rest = step === loaded ? stagger : -stagger;
      }
      if (walking) phase = (loaded.side < 0 ? .5 : 0) - stagger / length;
      if (mode === 'air') sinceLanding = 0;
      mode = next;
    }
    elapsed += dt;
    travel += advance;
    phase = (phase + direction * advance / length) % 1;
    const angle = phase * tau;
    const weight = Math.cos(angle - .16), reach = -Math.sin(angle);
    motion.weight = lerp(.64 * Math.sin((o.t || 0) * .74), weight, walk);
    motion.reach = -Math.sin(angle - .21) * walk * forward;
    sinceLanding += dt;
    if (air) {
      kickPhase = (kickPhase + dt * (4.2 + Math.min(3, speed))) % tau;
      motion.kick = Math.sin(kickPhase);
      motion.fall = smooth(motion.fall, o.jet ? 0 : smoothstep(-dy / tick, .4, 5));
    } else {
      motion.fall = smooth(motion.fall, 0);
    }
    const sway = motion.weight * .019;
    hips.position.x = sway;
    hips.rotation.set(0, -.095 * reach * walk * forward, .021 * motion.weight);
    for (const step of feet) {
      const { side } = step;
      if (air) {
        const high = step !== loaded;
        const kick = side * motion.kick;
        const tuck = o.jet ? .62 : 1 - motion.fall;
        step.x = smooth(step.x, side * .025);
        step.z = smooth(step.z, o.swimming ? -.12 + .19 * kick : high ? .11 * tuck : -.08 - .16 * tuck);
        step.lift = smooth(step.lift, o.swimming ? .13 + .052 * kick : .014 + (high ? .176 : .061) * tuck);
        step.pitch = smooth(step.pitch, o.swimming ? .29 - .11 * kick : (high ? .13 : .39) * tuck);
      } else if (walking) {
        const cycle = euclideanModulo(phase + (side < 0 ? .5 : 0) + lead / length, 1);
        const distance = cycle * length;
        const swingLength = length - lead - rear;
        const u = clamp((distance - lead - rear) / swingLength, 0, 1);
        const swing = smoothstep(u, 0, 1);
        // Match the supporting foot's velocity at both ends of the swing.
        // Limit overshoot for long strides so neither knee snaps straight.
        const arc = u * (1 - u);
        const z = u === 0 ? lead - distance : lerp(-rear, lead, swing) -
          swingLength * arc * (1 - 2 * u) / (1 + swingLength * swingLength * arc);
        const stance = distance / span;
        const toe = smoothstep(stance, .31, .65) * (1 - smoothstep(u, .32, .76));
        const heel = 1 - smoothstep(stance, 0, .09) + smoothstep(u, .72, .96);
        const lift = (.092 + .056 * run) * Math.sin(Math.PI * (swing + .092 * Math.sin(Math.PI * swing)));
        const enter = step === loaded ? 1 : smoothstep(Math.max(elapsed / .19, travel / .47), 0, 1);
        const targetZ = lerp(step.from, z * forward + side * .052 * breadth, enter);
        // Widen the stance for a shuffle so the recovering boot clears its mate.
        const targetX = lerp(step.fromX, .09 * side * breadth +
          clamp((z + (rear - lead) / 2) * lateral, -.112, .112), enter);
        step.pitch = lerp(step.fromPitch, (.718 * toe - .19 * heel) * (.23 + .77 * forward), enter);
        step.lift = lerp(step.fromLift, lift, enter) + .045 * Math.sin(Math.PI * enter);
        // Acceleration changes the stride length. Keep the flat boot fixed
        // through that change, then release the correction as it rolls off.
        const flat = step.lift < 1e-6 && Math.abs(step.pitch) < 1e-6;
        if ((flat || change) && step.planted) {
          const prevX = step.leg.position.x + step.x;
          step.shiftX = prevX * Math.cos(turn) - step.z * Math.sin(turn) - step.leg.position.x - stepX - targetX;
          step.shiftZ = prevX * Math.sin(turn) + step.z * Math.cos(turn) - stepZ - targetZ;
        } else {
          const release = Math.exp(-26 * dt);
          step.shiftX *= release;
          step.shiftZ *= release;
        }
        const allowance = .075 + .065 * breadth;
        step.z = targetZ + clamp(step.shiftZ, -allowance, allowance);
        step.x = side * Math.max(-.035, side * (targetX + clamp(step.shiftX, -.1, .1)));
        step.planted = flat;
      } else {
        const delay = step === loaded ? .18 : 0;
        const settle = smoothstep(elapsed, delay, delay + .2);
        step.x = lerp(step.fromX, 0, settle);
        step.z = lerp(step.from, step.rest, settle);
        step.pitch = step.fromPitch * (1 - settle);
        step.lift = step.fromLift * (1 - smoothstep(elapsed, 0, .12)) +
          .046 * Math.sin(Math.PI * settle) * smoothstep(Math.abs(step.rest - step.from) + Math.abs(step.fromX), 0, .16);
      }
    }
    pivot(dt, heading, mode === 'rest' && elapsed > .38);
    const flex = walk * lerp(.014 + .044 * reach * reach, .036 + .034 * weight * weight, run);
    const impact = .035 * beat(sinceLanding, 0, .08, .095, .29);
    plant(hipHeight - .009 - flex - impact, .024);
    return motion;
  };
}
