import * as T from 'three';
import { intercept } from '../breakout.mjs';

const enemyShotScale = .75;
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
  const beam = new T.CapsuleGeometry(.105, 1.7, 3, 6).rotateX(Math.PI / 2);
  const orb = new T.IcosahedronGeometry(.44, 1);
  const ally = new T.MeshBasicMaterial({ color: cyan, toneMapped: false });
  // Shared shapes and matching warning colours avoid per-projectile materials.
  const crystal = new T.OctahedronGeometry(.5);
  const hoop = new T.TorusGeometry(.58, .105, 6, 24);
  const spike = new T.ConeGeometry(.4, 1.8, 6).rotateX(Math.PI / 2);
  function look(color, geo, x=1, y=1, z=1) {
    return { geo, scale: new T.Vector3(x,y,z),
      mat: new T.MeshBasicMaterial({color, toneMapped:false}),
      line: new T.LineBasicMaterial({color, transparent:true, opacity:.92, depthWrite:false, toneMapped:false}) };
  }
  const styles = {
    normal: look(pink, orb), dart: look(0xff7140, spike),
    mantis: look(0xb8ff63, crystal, 1.65, .58, 1.4),
    bell: look(0xffc137, hoop), ray: look(0x55e7ff, crystal, .75, 1.45, 1.8),
    shooter: look(0xd49aff, crystal, 1, 1, 1.65), heavy: look(0xff5160, orb, 1.45, .87, 1),
  };
  const forward = new T.Vector3(0,0,1);
  const trail = new T.MeshBasicMaterial({ color: 0x902cfe, transparent: true, opacity: .54, depthWrite: false });
  let cooldown = 0, serial = 0;
  const caster = new T.Raycaster(), point = new T.Vector3(), direction = new T.Vector3();
  const across = new T.Vector3();
  function aimDirection() {
    if (!g.pointer || !g.aimCamera) return direction.set(0,0,-1);
    caster.setFromCamera(g.pointer,g.aimCamera);
    const ray = caster.ray;
    if (ray.direction.z >= -1e-5) return direction.set(0,0,-1);
    let depth = -Infinity;
    // Only borrow the nearest intersected object's depth. Aiming at an
    // exposed edge must still send the bolt through that exact cursor ray.
    for (const o of g.objects) {
      if (o.dead || !(o.hp > 0)) continue;
      const pos = o.model.position;
      if (pos.z >= g.p.z || pos.z <= depth) continue;
      ray.at((pos.z-ray.origin.z)/ray.direction.z,point);
      if (o.contains ? o.contains(point,.22) : point.distanceToSquared(pos) <= (o.r+.22)**2) depth=pos.z;
    }
    ray.at(((Number.isFinite(depth)?depth:-40)-ray.origin.z)/ray.direction.z,point);
    return direction.subVectors(point,g.p).normalize();
  }

  function incoming(path,wait) {
    const pos=path.route[path.route.length-1], distance=pos.distanceTo(g.p);
    const danger=distance<=1.34, eta=wait+path.remaining/path.speed;
    const old=g.incoming;
    if (old && (old.danger!==danger ? old.danger : old.eta<=eta)) return;
    g.incoming={id:path.id,pos,distance,eta,danger,warning:wait>0};
  }

  function damage(o, amount, point) {
    if (o.dead || !(o.hp > 0)) return;
    const before = o.hp;
    if (o.hit) o.hit(amount, point);
    else o.hp = Math.max(0, o.hp - amount);
    if (before > o.hp && (!g.feedback || g.feedback.type === 'hit' || g.time-g.feedback.time>.45)) {
      g.feedback = { type:'hit', time:g.time, normal:point.clone().sub(g.p).normalize(), loss:0 };
    }
    if (o.hit) return;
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

  function bolt(origin, velocity, enemy, path) {
    const style = path?.style;
    const mesh = new T.Mesh(enemy ? style.geo : beam, enemy ? style.mat : ally);
    if (enemy) {
      mesh.scale.copy(style.scale);
      const aura = new T.Mesh(orb, trail);
      aura.scale.set(1.35, 1.35, 2.3);
      aura.position.z = -.55;
      mesh.add(aura);
    }
    mesh.position.copy(origin);
    mesh.quaternion.setFromUnitVectors(forward, velocity.clone().normalize());
    g.scene.add(mesh);
    bolts.push({ mesh, velocity, enemy, path });
  }

  // The tell and the actual projectile use the same frozen polyline. Arc
  // length governs travel, so a bend never accelerates a shot or retargets it.
  g.volley = (origin, targets, delay = .5, speed = 32, owner) => {
    const from = origin.clone(), points = [];
    const kind = owner?.role === 'flyer' ? owner.kind : owner?.role;
    const style = styles[kind] ?? styles.normal;
    const curved = kind === 'bell' || kind === 'ray' || kind === 'shooter';
    const paths = targets.map((target,i) => {
      const route = [from], count = curved ? 20 : 1;
      let remaining = 0;
      for (let j = 1; j <= count; j++) {
        const t = j/count, pos = from.clone().lerp(target,t);
        const bow = Math.sin(Math.PI*t);
        if (kind === 'bell') {
          pos.x += Math.sign(from.x)*4*bow;
          pos.y += 6*bow;
        } else if (kind === 'ray') {
          pos.x += (i ? -1 : 1)*5*bow;
        } else if (kind === 'shooter') {
          pos.y += (from.y < 0 ? -1 : 1)*3.8*bow;
        }
        remaining += route[j-1].distanceTo(pos);
        points.push(route[j-1],pos);
        route.push(pos);
      }
      return {id:++serial, style, route, remaining, next:1, speed:speed*enemyShotScale};
    });
    const lines = new T.LineSegments(new T.BufferGeometry().setFromPoints(points), style.line);
    g.scene.add(lines);
    warnings.push({ lines, from, paths, at: g.t + T.MathUtils.clamp(delay, .55, .8), owner });
  };
  function advanceShot({mesh,velocity,path},dt) {
    const p=mesh.position;
    let distance=dt*path.speed;
    path.remaining=Math.max(0,path.remaining-distance);
    while(path.next<path.route.length){
      const end=path.route[path.next], remaining=p.distanceTo(end);
      if(distance<remaining)break;
      p.copy(end);
      distance-=remaining;
      if(++path.next<path.route.length){
        velocity.subVectors(path.route[path.next],p).normalize();
        mesh.quaternion.setFromUnitVectors(forward,velocity);
      }
    }
    p.addScaledVector(velocity,distance);
  }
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
    g.incoming=null;
    for (let i = warnings.length - 1; i >= 0; --i) {
      const w = warnings[i];
      if (!w.owner?.dead && g.t < w.at) continue;
      if (!w.owner?.dead) {
        for (const path of w.paths) bolt(w.from, path.route[1].clone().sub(w.from).normalize(), true, path);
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
        const aim=aimDirection();
        across.set(-aim.z,0,aim.x).normalize();
        for (let i = -half; i <= half; i++) {
          bolt(g.p, aim.clone().addScaledVector(across,i*.105).setLength(110), false);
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
        if (enemy) advanceShot(bolts[i],dt);
        else p.addScaledVector(velocity, dt / steps);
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
      if (spent || p.z < -130 || p.z > 4 || Math.abs(p.x)>150 || Math.abs(p.y)>150) {
        mesh.removeFromParent();
        bolts.splice(i, 1);
      } else if (enemy && p.z < g.p.z) incoming(bolts[i].path,0);
    }
    for (const w of warnings) {
      if (!w.owner?.dead) for (const path of w.paths) incoming(path,w.at-g.t);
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
    for (const item of [beam, orb, crystal, hoop, spike, ally, trail]) item.dispose();
    for (const style of Object.values(styles)) { style.mat.dispose(); style.line.dispose(); }
  }
  return { tick, reset, dispose };
}
