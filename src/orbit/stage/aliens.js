import {
  Group, IcosahedronGeometry, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  RingGeometry, Vector3,
} from 'three';

const { PI, sin, cos, hypot } = Math;
const { clamp, smoothstep } = MathUtils;
const points = { swarm: 80, shooter: 125, heavy: 300, elite: 240 };

function formation(g, e, i, speed) {
  // Keep a leader even in an even-sized group. The wings lift in pairs,
  // banking out from the surface or from the rocks brought along from Mars.
  const lane = Math.ceil(i / 2) * (i % 2 ? -1 : 1), rank = Math.abs(lane);
  const flight = (4.25 + rank * .17) / speed;
  return {
    flight,
    place(model, age) {
      const u = Math.min(1, age / (flight - .55));
      const rise = smoothstep(u, rank * .025, .27 + rank * .03);
      const bank = sin(u * 2 * PI + lane * .8);
      const x = e.x + lane * 2.95 + (i ? 1.9 : .46) * bank;
      const y = e.y + (i ? 2.1 * sin(lane * 1.3 + u * PI) : .3 * sin(u * 2 * PI));
      const fromGround = g.stage === 1;
      model.position.set(
        fromGround ? x : MathUtils.lerp(Math.sign(lane) * 7, x, rise),
        MathUtils.lerp(fromGround ? -8.6 : e.y - 1, y, rise),
        (e.z - rank * 3) * (1 - age / flight),
      );
      model.rotation.z = -.35 * bank;
      model.rotation.x = -.65 * (1 - rise);
    },
  };
}

function wall(e, model, speed) {
  // The outcrop moves with the canyon surface. A species' speed controls
  // its attack cadence, never the speed of the wall it is attached to.
  const side = Math.sign(e.x);
  const ledge = new Mesh(new IcosahedronGeometry(1, 1),
    new MeshStandardMaterial({ color: 0x9f5c43, roughness: .95, flatShading: true }));
  ledge.scale.set(6.8, 2.5, 3.5);
  ledge.position.set(side * 7.4, -.55, -.2);
  model.add(ledge);
  const gap = clamp(.48 / speed, .57, .9);
  return {
    flight: -e.z / 23,
    place(root, age) { root.position.set(e.x, e.y, e.z + age * 23); },
    // Stagger speeds as the wall approaches. Equal speeds near the scroll
    // speed would make all three crystals reach the ship at the same time.
    shots: [0, 1, 2].map(i => ({ at: .48 + i * gap, width: 0, speed: 30 - i * 5 })),
  };
}

function barrage(e, speed) {
  const elite = e.role === 'elite';
  const flight = 6.2 / speed;
  return {
    flight,
    place(model, age) {
      const u = Math.min(1, age / (flight - .55));
      const enter = smoothstep(u, 0, .25);
      const dive = smoothstep(u, .72, 1);
      const x = e.x + (elite ? 7 : 3.6) * sin(u * PI * (elite ? 4 : 2));
      const y = e.y + 2.3 * sin(u * PI * 3);
      const z = MathUtils.lerp(MathUtils.lerp(e.z, -38, enter), -12, dive);
      model.position.set(x, y, z + 12 * Math.max(0, 1 + (age - flight) / .55));
      model.rotation.z = .25 * cos(u * PI * 4);
    },
    shots: [.23, .44, .65].map((fraction, i) => ({
      at: fraction * flight, width: elite ? 1 : 3, speed: elite ? 39 : 33, angle: i * PI / 4,
    })),
  };
}

export function spawnAliens(g, event) {
  const { role, count = 1 } = event;
  for (let i = 0; i < count; i++) {
    const creature = g.roster(role);
    const { r, hp } = creature;
    // Slow pursuit and strafing without detaching wall creatures from the canyon.
    const speed = clamp(creature.speed, .5, 1.5) * (role === 'shooter' ? 1 : .89);
    const model = new Group();
    model.add(creature.model);
    const pattern = role === 'swarm' ? formation(g, event, i, speed)
      : role === 'shooter' ? wall(event, model, speed) : barrage(event, speed);
    const ring = new Mesh(new RingGeometry(1, 1.08, 32),
      new MeshBasicMaterial({ color: 0xff548b, toneMapped: false }));
    model.add(ring);
    ring.visible = false;
    pattern.place(model, 0);
    let next = 0, chargedUntil = 0, contactWarning = null, passed = false;
    const obj = g.add({
      ...creature, model, role, maxHp: hp, points: points[role],
      step(dt) {
        const age = g.t - event.at, eta = pattern.flight - age;
        pattern.place(model, age);
        const p = model.position;
        const shot = pattern.shots?.[next];
        if (shot && age >= shot.at) {
          const angle = shot.angle || 0, targets = [];
          for (let k = -shot.width; k <= shot.width; k++) {
            // Leave a full lane clear in each heavy fan, alternating its side.
            if (role === 'heavy' && k === (next % 2 ? -1 : 1)) continue;
            targets.push(new Vector3(g.p.x + 3.5 * k * cos(angle), g.p.y + 3.5 * k * sin(angle), 0));
          }
          g.volley(p.clone(), targets, .72, shot.speed, obj);
          chargedUntil = g.t + .72;
          next++;
        }
        // Even a melee pass gives a full warning. A late spawn or a skipped
        // warning can never inflict contact damage on the same frame.
        if (eta <= .72 && contactWarning === null) contactWarning = g.t;
        ring.visible = contactWarning !== null && eta > 0;
        if (ring.visible) ring.scale.setScalar(r * (1.1 + eta));
        creature.animate?.(age, dt, ring.visible || g.t < chargedUntil ? 1 : 0);
        if (!passed && eta <= 0) {
          passed = true;
          if (g.t - contactWarning >= .4 && hypot(p.x - g.p.x, p.y - g.p.y) < r + .8) {
            g.hurt(new Vector3(g.p.x - p.x, g.p.y - p.y, 1).normalize(), role === 'heavy' ? 85 : 58);
          }
        }
        if (eta < -.26) g.remove(obj);
      },
    });
  }
}
