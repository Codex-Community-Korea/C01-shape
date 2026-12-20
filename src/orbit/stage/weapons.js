import * as T from 'three';
import { intercept } from '../breakout.mjs';

const cyan = 0x28f9ef, pink = 0xff339f;
const trigger = new Set(['KeyK']), idle = new Set();

// The flight intercept treats each target as a one-hit rock. Proxies keep
// missile locks stable without letting a hit bypass HP or the queen's shield.
export function createWeapons(g) {
  const locks = new Map();
  const seeker = {
    p: g.p, attitude: g.attitude, launchCd: 0, shots: [], movers: [], kills: 0,
    onLaunch: () => g.sound('whoosh', .48),
    onBurst(m) {
      const shot = seeker.shots.find(s => s.m === m);
      damage(m.target, g.upgraded ? 13 : 9, shot?.p ?? m.pos);
    },
  };
  const missiles = new Map();
  const bolts = [];
  const warnings = [];
  const lineMat = new T.LineBasicMaterial({
    color: 0xff5689, transparent: true, opacity: .8, depthWrite: false, toneMapped: false,
  });
  const beam = new T.CapsuleGeometry(.105, 1.7, 3, 6).rotateX(Math.PI / 2);
  const orb = new T.IcosahedronGeometry(.44, 1);
  const ally = new T.MeshBasicMaterial({ color: cyan, toneMapped: false });
  const hostile = new T.MeshBasicMaterial({ color: pink, toneMapped: false });
  const trail = new T.MeshBasicMaterial({ color: 0x902cfe, transparent: true, opacity: .54, depthWrite: false });
  let cooldown = 0;

  function damage(o, amount, point) {
    if (o.dead || !(o.hp > 0)) return;
    if (o.hit) return o.hit(amount, point);
    o.hp = Math.max(0, o.hp - amount);
    if (o.hp > 0) return;
    o.onKill?.();
    g.award(o.points ?? 40, Boolean(o.role));
    if (o.role) {
      g.kills++;
      g.sound('alien_die', .36);
    }
    g.burst(o.model.position, o.color ?? 0xe5ad70, o.r);
    g.remove(o);
  }

  function bolt(origin, velocity, enemy) {
    const mesh = new T.Mesh(enemy ? orb : beam, enemy ? hostile : ally);
    if (enemy) {
      const aura = new T.Mesh(orb, trail);
      aura.scale.set(1.35, 1.35, 2.3);
      aura.position.z = -.55;
      mesh.add(aura);
    }
    mesh.position.copy(origin);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), velocity.clone().normalize());
    g.scene.add(mesh);
    bolts.push({ mesh, velocity, enemy });
  }

  g.volley = (origin, targets, delay = .5, speed = 32, owner) => {
    // Freeze the telegraph and the actual paths together. Moving after
    // the tell always dodges the original aim point.
    const from = origin.clone();
    const points = targets.flatMap(p => [from, p]);
    const lines = new T.LineSegments(new T.BufferGeometry().setFromPoints(points), lineMat);
    g.scene.add(lines);
    warnings.push({ lines, from, paths: targets.map(p => p.clone().sub(from).setLength(speed)),
      at: g.t + T.MathUtils.clamp(delay, .4, .6), owner });
  };
  function clearLines(lines) {
    lines.removeFromParent();
    lines.geometry.dispose();
  }

  function guide(dt, launch) {
    if (!launch && !seeker.shots.length) {
      seeker.launchCd = Math.max(0, seeker.launchCd - dt * .32);
      return;
    }
    seeker.movers.length = 0;
    for (const [o, m] of locks) {
      if (o.dead || m.destroyed || !o.hp) {
        m.active = false;
        locks.delete(o);
      }
    }
    for (const o of g.objects) {
      if (o.dead || !(o.hp > 0)) continue;
      if (!locks.has(o)) locks.set(o, { target: o, pos: o.model.position, rad: o.r });
      seeker.movers.push(locks.get(o));
    }
    seeker.ammo = g.ammo;
    intercept(seeker, launch ? trigger : idle, dt * .32);
    g.ammo = seeker.ammo;
    for (const s of seeker.shots) {
      if (!missiles.has(s)) {
        const model = new T.Mesh(beam, ally);
        model.scale.set(3, 3, 2.5);
        g.scene.add(model);
        missiles.set(s, model);
      }
      const model = missiles.get(s);
      model.position.copy(s.p);
      model.lookAt(s.m.pos);
    }
    for (const [s, mesh] of missiles) {
      if (!seeker.shots.includes(s)) {
        mesh.removeFromParent();
        missiles.delete(s);
      }
    }
  }

  function tick(dt, keys) {
    for (let i = warnings.length - 1; i >= 0; --i) {
      const w = warnings[i];
      if (!w.owner?.dead && g.t < w.at) continue;
      if (!w.owner?.dead) {
        for (const v of w.paths) bolt(w.from, v, true);
        g.sound('alien_spit', .34);
      }
      clearLines(w.lines);
      warnings.splice(i, 1);
    }
    const firing = keys.has('Space') || keys.has('Mouse0');
    const launch = keys.has('KeyK') || (firing && g.weapon === 2);
    guide(dt, launch);
    cooldown = Math.max(0, cooldown - dt);
    if (firing && g.weapon !== 2 && cooldown < 1e-6) {
      const spread = g.weapon === 1;
      if (!spread || g.energy >= 10) {
        if (spread) g.energy -= 10;
        const half = spread ? (g.pod ? 1 : 2) : 0;
        for (let i = -half; i <= half; i++) {
          bolt(g.p, new T.Vector3(i * .105, 0, -1).setLength(110), false);
        }
        g.sound('laser', spread ? .26 : .12);
        cooldown = spread ? .27 : .1;
      }
    }
    for (let i = bolts.length - 1; i >= 0; --i) {
      const { mesh, velocity, enemy } = bolts[i];
      const p = mesh.position;
      let spent = false;
      // Substeps protect even the smallest second-generation fragments.
      const steps = enemy ? 1 : 3;
      for (let j = 0; j < steps && !spent; j++) {
        p.addScaledVector(velocity, dt / steps);
        if (enemy) {
          if (p.distanceToSquared(g.p) <= 1.34 ** 2) {
            const normal = g.p.clone().sub(p).normalize();
            g.hurt(normal, 69, 'ice');
            spent = true;
          }
        } else {
          for (const o of g.objects) {
            if (o.dead || !(o.hp > 0)) continue;
            if (o.contains ? o.contains(p, .22) : p.distanceToSquared(o.model.position) <= (o.r + .22) ** 2) {
              damage(o, g.upgraded ? 1.5 : 1, p);
              spent = true;
              break;
            }
          }
        }
      }
      if (spent || p.z < -130 || p.z > 4) {
        mesh.removeFromParent();
        bolts.splice(i, 1);
      }
    }
  }
  function reset() {
    for (const w of warnings) clearLines(w.lines);
    for (const { mesh } of bolts) mesh.removeFromParent();
    for (const mesh of missiles.values()) mesh.removeFromParent();
    warnings.length = bolts.length = seeker.shots.length = seeker.movers.length = 0;
    cooldown = seeker.launchCd = 0;
    missiles.clear();
    locks.clear();
  }
  function dispose() {
    reset();
    for (const item of [lineMat, beam, orb, ally, hostile, trail]) item.dispose();
  }
  return { tick, reset, dispose };
}
