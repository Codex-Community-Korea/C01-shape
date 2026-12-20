import * as T from 'three';
import { ENERGY_CAP } from './capacity.js';

const mint = 0x54ffd0;
const duration = 3.5, radius = 1.85;
const { clamp } = T.MathUtils;

export const supply = (at, side, y, intro = false) => ({ at, type: 'supply', side, y, intro });

// The capsule turns within an upright beacon so the cross never goes edge-on.
// Each event owns its resources, released by the stage's normal remove/clear.
function capsule() {
  const model = new T.Group(), drum = new T.Group();
  model.add(drum);
  const shell = new T.MeshStandardMaterial({ color: 0x214058, metalness: .36, roughness: .31 });
  const lamps = new T.MeshBasicMaterial({ color: mint, toneMapped: false, fog: false });
  const badge = new T.MeshBasicMaterial({ color: 0xfafffa, toneMapped: false, fog: false });
  const rib = new T.BoxGeometry(.12, 1.08, .14);
  const band = new T.CylinderGeometry(.75, .75, .17, 16);
  drum.add(new T.Mesh(new T.CapsuleGeometry(.72, 1.13, 5, 16), shell));
  for (const side of [-1, 1]) {
    const rim = new T.Mesh(band, lamps);
    rim.position.y = side * .63;
    drum.add(rim);
  }
  for (let i = 0; i < 6; i++) {
    const a = Math.PI * i / 3;
    const rail = new T.Mesh(rib, i % 3 ? shell : lamps);
    rail.position.set(.71 * Math.sin(a), 0, .71 * Math.cos(a));
    rail.rotation.y = a;
    drum.add(rail);
  }
  const seal = new T.Mesh(new T.CylinderGeometry(.72, .72, .13, 24), shell);
  seal.rotation.x = Math.PI / 2;
  seal.position.z = .83;
  model.add(seal);
  const mark = new T.BoxGeometry(.34, 1.13, .09);
  for (const angle of [0, Math.PI / 2]) {
    const bar = new T.Mesh(mark, badge);
    bar.position.z = .94;
    bar.rotation.z = angle;
    model.add(bar);
  }
  const halo = new T.Mesh(new T.TorusGeometry(1.52, .051, 6, 40), lamps);
  model.add(halo);
  return { model, drum, halo };
}

export function spawnSupply(g, event) {
  const { model, drum, halo } = capsule();
  // Choose the adjacent lane once, turning in from the dangerous outer walls.
  // Hold XY fixed for the entire approach, including the pilot's last dodge.
  const side = Math.abs(g.p.x) > 2 ? -Math.sign(g.p.x) : event.side;
  const x = clamp(g.p.x + side * 2.75, -4, 4);
  const y = clamp(event.y + .2 * g.p.y, -3, 3);
  const p = model.position.set(x, y, -23 * duration);
  if (event.intro && !(g.warning?.left > 0)) {
    g.warn('민트색 십자 캡슐에 닿으면 미사일과 에너지를 보급합니다', 2.3);
  }
  // No hp, role or hit handler. Guns and K locks pass straight through.
  const item = g.add({
    type: 'supply', model, r: radius,
    step() {
      const age = g.t - event.at;
      p.z = (age - duration) * 23;
      drum.rotation.set(.12 * Math.sin(age * 3), age * 2.4, .21 * Math.cos(age * 2));
      halo.scale.setScalar(1 + .07 * Math.sin(age * 6));
      if (age + 1e-8 < duration || item.dead) return;
      // Just one crossing, like the precision gates. Retrying the section
      // restores pre-pickup stock and rewinds the same event cursor.
      g.remove(item);
      if (Math.hypot(g.p.x - x, g.p.y - y) > radius) return;
      g.ammo += 3;
      const before = g.energy;
      g.energy = Math.min(ENERGY_CAP, before + 35);
      const gain = Math.floor(g.energy) - Math.floor(before);
      g.sound('pickup_rare', .54);
      g.burst(p, mint, .67);
      if (!(g.warning?.left > 0 && g.warning.edge)) {
        g.warn('미사일 +3 · 에너지 ' + (gain ? '+' + gain : '가득'), 1.6);
      }
    },
  });
}
