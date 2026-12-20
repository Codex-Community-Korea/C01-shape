import * as T from 'three';

const PI = Math.PI;
const V = (x, y, z) => new T.Vector3(x, y, z);
const gap = .61;

function shield() {
  const fan = new T.Group();
  // Offset the hub so even a shot straight through the core must be timed.
  fan.position.set(0, -1.15, 4.4);
  const glass = new T.MeshBasicMaterial({
    color: 0x783fdc, opacity: .75, transparent: true, side: T.DoubleSide, depthWrite: false,
  });
  const edge = new T.MeshBasicMaterial({ color: 0xff92ec, side: T.DoubleSide });
  for (const start of [gap, gap + PI]) {
    const extent = PI - 2 * gap;
    const plate = new T.Mesh(new T.RingGeometry(.06, 4.4, 24, 1, start, extent), glass);
    const rim = new T.Mesh(new T.RingGeometry(4.3, 4.5, 24, 1, start, extent), edge);
    fan.add(plate, rim);
    for (const a of [start, start + extent]) {
      const seam = new T.Mesh(new T.BoxGeometry(4.4, .1, .13), edge);
      seam.position.set(2.2 * Math.cos(a), 2.2 * Math.sin(a), 0);
      seam.rotation.z = a;
      fan.add(seam);
    }
  }
  return fan;
}

function limbModel(x, y, color) {
  const model = new T.Group();
  const shell = new T.MeshStandardMaterial({
    color: 0x64348d, emissive: 0x87228b, emissiveIntensity: .44, flatShading: true,
  });
  const crystal = new T.Mesh(new T.OctahedronGeometry(1), shell);
  crystal.scale.set(3.4, 1.3, 1.4);
  crystal.position.x = -1.65;
  const end = new T.Mesh(new T.IcosahedronGeometry(1.42, 0), new T.MeshStandardMaterial({
    color: 0xffdcf5, emissive: color, emissiveIntensity: .85, flatShading: true,
  }));
  const ring = new T.Mesh(new T.RingGeometry(1.72, 1.81, 12),
    new T.MeshBasicMaterial({ color: 0xff9bd5, side: T.DoubleSide }));
  model.add(crystal, end, ring);
  model.rotation.z = Math.atan2(y, x);
  return { model, end, ring };
}

export function flyingQueen(g, event) {
  const queen = g.roster(event.role);
  const body = new T.Group();
  const fan = shield();
  const origin = body.position.set(event.x, event.y, event.z);
  body.add(queen.model, fan);
  fan.visible = false;
  const limbHP = 26;
  const maxHp = queen.hp + 4 * limbHP;
  const boss = g.boss = {
    name: (queen.dummy ? 'DUMMY · ' : '') + '여왕 비행 개체',
    maxHp, hp: maxHp, hint: '① 부속 4개 파괴', phase: 1,
  };
  let nextShot = g.t + 1.8, pattern = 0, chargeUntil = 0, hintAfter = 0;
  const limbs = [];
  const core = g.add({
    model: body, r: 2.15, label: queen.dummy ? queen.label : '',
    hitCore(damage, point = origin) {
      if (boss.phase === 1 || core.dead) return;
      if (boss.phase === 2) {
        const x = point.x - origin.x - fan.position.x;
        const y = point.y - origin.y - fan.position.y;
        const angle = Math.atan2(y, x) - fan.rotation.z;
        // Identical angular intervals to the two sectors drawn above.
        if (Math.abs(Math.cos(angle)) < Math.cos(gap)) {
          if (g.t >= hintAfter) {
            g.warn('방패에 막힘 · 틈이 핵과 겹칠 때 발사', .9);
            hintAfter = g.t + 2;
          }
          return;
        }
      }
      const floor = boss.phase === 2 ? Math.floor(queen.hp / 2) : 0;
      core.hp = boss.hp = Math.max(floor, core.hp - damage);
      if (core.hp > floor) return;
      if (boss.phase === 2) {
        boss.phase = 3;
        boss.hint = '③ 핵 노출 · 탄막 사이로 회피';
        fan.visible = false;
        g.burst(origin, queen.color, 3);
        g.warn('방패 파괴 · 탄막 증가', 1.6);
        nextShot = g.t + 1;
      } else {
        g.burst(origin.clone(), queen.color, queen.r * 2);
        g.award(1500, true);
        g.remove(core);
        g.win();
      }
    },
    step(dt) {
      const t = g.t - event.at;
      origin.x = event.x + Math.sin(t * .44) * (boss.phase === 1 ? 2.2 : 3.4);
      origin.y = event.y + Math.sin(t * .74) * 1.25;
      queen.animate?.(t, dt, g.t < chargeUntil ? 1 : 0);
      if (fan.visible) fan.rotation.z += .94 * dt;
      for (const limb of limbs) {
        if (limb.dead) continue;
        limb.model.position.copy(origin).add(limb.offset);
        limb.ring.rotation.z += dt * .6;
        limb.end.material.emissiveIntensity = limb.charged > g.t ? 3.8 : .9 + .2 * Math.sin(t * 4);
      }
      if (g.t < nextShot) return;
      let from = origin.clone().add(V(0, 0, 4));
      if (boss.phase === 1) {
        const alive = limbs.filter(limb => !limb.dead);
        const shooter = alive[pattern % alive.length];
        from = shooter.model.position.clone();
        shooter.charged = g.t + .6;
      } else {
        chargeUntil = g.t + .55;
      }
      // Aim is frozen at the warning. In the final phase the fan turns
      // with every volley and accelerates as the core loses health.
      const exposed = boss.phase === 3;
      const width = exposed ? 4 : boss.phase === 2 ? 2 : 1;
      const angle = exposed ? pattern * .72 : pattern % 2 * PI / 2;
      const targets = [];
      for (let i = -width; i <= width; i++) {
        targets.push(V(g.p.x + i * 3.45 * Math.cos(angle), g.p.y + i * 3.45 * Math.sin(angle), 0));
      }
      g.volley(from, targets, boss.phase === 1 ? .6 : .55, exposed ? 36 : 29);
      pattern++;
      nextShot = g.t + (exposed ? .9 + core.hp / queen.hp : boss.phase === 2 ? 1.8 : 2.3);
    },
  });

  for (const x of [-6.2, 6.2]) for (const y of [-3.6, 3.6]) {
    const offset = V(x, y, 1.35);
    const part = limbModel(x, y, queen.color);
    part.model.position.copy(origin).add(offset);
    const limb = g.add({
      ...part, offset, r: 1.7, hp: limbHP,
      hit(damage) {
        if (limb.dead) return;
        boss.hp -= Math.min(limb.hp, damage);
        limb.hp = Math.max(0, limb.hp - damage);
        if (limb.hp > 0) return;
        g.burst(limb.model.position.clone(), queen.color, 1.7);
        g.award(180, true);
        g.remove(limb);
        const remaining = limbs.filter(item => !item.dead).length;
        boss.hint = '① 남은 부속 ' + remaining + '개';
        if (!remaining) {
          boss.phase = 2;
          boss.hint = '② 회전 방패 틈으로 핵 공격';
          fan.visible = true;
          core.hp = queen.hp;
          // The targeting computer only considers exposed parts. Keep the
          // core out of missile locks while any of the four limbs remains.
          core.hit = core.hitCore;
          nextShot = g.t + 1.6;
          g.warn('핵을 가리는 방패가 회전합니다', 1.5);
        }
      },
    });
    limbs.push(limb);
  }
}
