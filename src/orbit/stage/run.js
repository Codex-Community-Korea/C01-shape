import {ENERGY_CAP,MISSILE_STOCK} from './capacity.js';
import { Vector3, Quaternion, MathUtils } from 'three';
import { initSystems, strike, updateSystems } from '../damage.mjs';
import { chargeBarrier } from '../kite-barrier.mjs';
import { departureStats } from '../breakout.mjs';
import { spawnAliens } from './aliens.js';
import { stage1 } from './stage1.js';
import { stage2, spawnRock } from './stage2.js';
import { createWeapons } from './weapons.js';
import { ARRIVAL_TIME } from '../earth-arrival-time.js';

const routes = [null, stage1, stage2];
const { clamp, damp } = MathUtils;

function release(model) {
  model.removeFromParent();
  const own = new Set();
  model.traverse(node => {
    if (node.geometry) own.add(node.geometry);
    if (node.isInstancedMesh) own.add(node);
    if (node.material) for (const m of [node.material].flat()) own.add(m);
  });
  for (const res of own) res.dispose();
}

// Stage coordinates are local to a moving rail. No campaign positions,
// inventories, race records or persistent damage are used as mutable state.
export function createRun({ stage, shipIndex, levels = {}, kit }, roster, sound) {
  const equipment = departureStats([1, 1, 1, 1], levels, kit);
  const g = {
    stage, shipIndex, trial: { kit }, p: new Vector3(), v: new Vector3(), attitude: new Quaternion(),
    objects: [], roster, sound, score: 0, mult: 1, kills: 0, elapsed: 0, weapon: 0,
    ammo: MISSILE_STOCK + equipment.ammo, shields: 3 + equipment.shields, energy: ENERGY_CAP, pod: false,
    time: 0, t: 0, paused: false, upgraded: false,
    pointer: null, aimCamera: null, incoming: null, feedback: null,
    add(obj) {
      obj.maxHp = obj.hp;
      g.objects.push(obj);
      g.scene.add(obj.model);
      return obj;
    },
    remove(obj) {
      if (obj.dead) return;
      obj.dead = true;
      release(obj.model);
    },
    warn(text, seconds = 1, edge = '') {
      g.warning = { text, left: seconds, edge };
    },
    award(points, combo = false) {
      g.score += points * g.mult;
      if (combo) g.mult = Math.min(8, g.mult + 1);
    },
    hurt(normal, speed = 75, kind = 'rock') {
      if (g.phase !== 'play' || g.protection > 0 || g.time - g.lastStrike < .32) return;
      g.mult = 1;
      const shield = g.shields > 0, before = g.damage.hull;
      if (shield) {
        chargeBarrier(g, normal);
        g.warn('방어막 충격 흡수', .75);
      } else {
        strike(g, normal, speed, kind);
        g.protection = .64;
        if (!g.pod && (Math.abs(normal.x) > .64 || g.damage.hull >= .55)) {
          g.pod = true;
          g.warn('무기 포드 파손 · 확산탄 3발', 1.35);
        } else g.warn(g.alarm || '선체 피격', .8);
        if (g.wreck) g.lose('선체 파손');
      }
      g.feedback = { type: shield ? 'shield' : 'damage', time: g.time, normal: normal.clone().negate(),
        loss: g.damage.hull - before };
      g.sound('hit', .6);
      g.burst(g.p, shield ? 0x28f9ef : 0xff7246, .65);
    },
    win() {
      if (g.phase !== 'play') return;
      change('victory');
      g.sound('explosion', .7);
    },
    lose(reason) {
      if (g.phase !== 'play') return;
      g.reason = reason;
      change('lost');
    },
  };
  initSystems(g);
  const weapons = createWeapons(g);
  let route, cursor, index, saved;

  function change(phase) {
    g.phase = phase;
    g.phaseTime = 0;
    g.paused = false;
  }
  function clear() {
    weapons.reset();
    g.resetFX?.();
    for (const o of g.objects) g.remove(o);
    g.objects.length = 0;
    g.data = {};
    g.warning = g.boss = g.feedback = g.incoming = null;
  }
  function checkpoint(i) {
    index = i;
    g.section = route.sections[i];
    saved = {
      score: g.score, mult: g.mult, kills: g.kills, ammo: g.ammo, shields: g.shields,
      energy: g.energy, weapon: g.weapon, pod: g.pod, damage: { ...g.damage },
    };
  }
  function begin(id, i = 0) {
    clear();
    route = routes[id];
    g.stage = id;
    change('play');
    g.p.set(0, 0, 0);
    g.v.set(0, 0, -24);
    g.boost = false;
    g.dashCd = g.dashTime = g.slow = g.sling = g.protection = 0;
    g.lastStrike = -5;
    g.t = g.time = route.sections[i].at;
    cursor = route.events.findIndex(event => event.at >= g.t);
    if (cursor < 0) cursor = route.events.length;
    checkpoint(i);
  }
  function retry() {
    initSystems(g);
    Object.assign(g, saved, { damage: { ...saved.damage } });
    begin(g.stage, index);
  }
  function service(choice) {
    if (choice && g.score < 300) return;
    if (choice) g.score -= 300;
    if (choice === 1) {
      initSystems(g);
      g.pod = false;
    }
    if (choice === 2) g.upgraded = true;
    begin(2);
  }
  function press(key) {
    if (g.phase === 'lost' && key === 'Enter') return retry();
    if (g.phase === 'service') {
      if (key === 'Enter') service(0);
      if (key === 'Digit1') service(1);
      if (key === 'Digit2') service(2);
      return;
    }
    if (g.phase !== 'play') return;
    if (key === 'KeyP') g.paused = !g.paused;
    if (g.paused) return;
    if (/^Digit[1-3]$/.test(key)) g.weapon = Number(key.at(-1)) - 1;
    if (key === 'KeyQ' || key === 'KeyE') g.weapon = (g.weapon + (key === 'KeyQ' ? 2 : 1)) % 3;
    if (key.startsWith('Shift') && !g.dashCd && g.damage.engine < .75) {
      g.dashTime = .21;
      g.dashCd = 1.4;
      g.sound('whoosh', .42);
    }
  }
  function move(dt, keys) {
    updateSystems(g, keys, dt);
    for (const key of ['dashTime', 'dashCd', 'slow', 'sling']) g[key] = Math.max(0, g[key] - dt);
    g.boost = g.dashTime > 0 && g.damage.engine < .75;
    const loss = Number(g.damage.left >= .75) + Number(g.damage.right >= .75);
    const speed = (g.boost ? 38 : 15) * (1 - loss * .21) * (g.slow ? .5 : g.sling ? 1.4 : 1);
    const down = (a, b) => Number(keys.has(a) || keys.has(b));
    const x = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
    const y = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown');
    const scale = speed / Math.max(Math.hypot(x, y), 1);
    g.v.x = damp(g.v.x, x * scale, 16, dt);
    g.v.y = damp(g.v.y, y * scale, 16, dt);
    g.p.x = clamp(g.p.x + g.v.x * dt, -12, 12);
    g.p.y = clamp(g.p.y + g.v.y * dt, -6.4, 6.4);
    g.energy = Math.min(ENERGY_CAP, g.energy + dt * 9);
  }
  function tick(dt, keys) {
    if (g.paused) return;
    g.phaseTime += dt;
    if (g.phase !== 'play') {
      if (g.phase === 'victory' && g.phaseTime >= 6) {
        clear();
        change(g.stage === 1 ? 'service' : 'ending');
      } else if (g.phase === 'service' && g.phaseTime >= 9) service(0);
      else if (g.phase === 'ending' && g.phaseTime + 1e-8 >= ARRIVAL_TIME) change('complete');
      return;
    }
    g.elapsed += dt;
    g.time = g.t += dt;
    if (g.warning) g.warning.left -= dt;
    if (g.t + 1e-8 >= route.sections[index + 1]?.at) {
      clear();
      checkpoint(index + 1);
    }
    move(dt, keys);
    while (cursor < route.events.length && route.events[cursor].at <= g.t + 1e-8) {
      const event = route.events[cursor++];
      if (event.role && event.role !== 'boss') spawnAliens(g, event);
      else if (event.type === 'rock') spawnRock(g, event);
      else route.spawn(g, event);
    }
    route.update?.(g, dt);
    for (const o of g.objects) {
      if (!o.dead && g.phase === 'play') o.step?.(dt);
    }
    if (g.phase === 'play') weapons.tick(dt, keys);
    g.objects = g.objects.filter(o => !o.dead);
  }
  begin(stage);
  function seek(i) {
    if (!Number.isInteger(i) || !route.sections[i]) throw new RangeError('Invalid checkpoint');
    initSystems(g);
    g.shields = 3 + equipment.shields;
    g.ammo = MISSILE_STOCK + equipment.ammo;
    g.energy = ENERGY_CAP;
    g.pod = false;
    g.weapon = 0;
    g.mult = 1;
    g.score = g.kills = 0;
    begin(g.stage, i);
  }
  return { g, tick, press, seek, dispose() { clear(); weapons.dispose(); } };
}
