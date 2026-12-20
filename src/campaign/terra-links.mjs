// C01's numbered rehearsals use STARFALL's ordinary checkpoint buildings,
// production, comet, breathing threshold and passenger scheduler.
import { G, flag } from '../core/state.js';
import { BUILDINGS } from '../data/content.js';
import { COMET_DURATION } from '../game/events.js';
import { inviteSettlers, rallySignalReady } from '../game/rally-colony.js';

export function terraIndex(id, number) {
  return id === 'upgrade' && G.testMode && G.noSave && !G.filmMode &&
    Number.isInteger(number) && number >= 1 && number <= 5 ? number : 0;
}

export function terraPlans(n, settlement) {
  const plan = settlement.filter(([type]) =>
    n >= 4 || ['greenhouse', 'atmos', 'heater'].includes(type) || (n === 3 && type === 'seeder'));
  if (n === 3) plan.push(['comet', 95, 74]);
  if (n === 5) plan.push(['house', 86, 85]);
  return plan;
}

export function prepareTerra(n) {
  if (n <= 2) {
    G.terraform.set(48, 42, 24, 0);
    const house = G.buildings.get('greenhouse');
    house.timers.food = n === 1 ? house.def.prod.food[1] - 2 : 0;
    for (const [item, cost] of Object.entries(BUILDINGS.seeder.cost)) {
      const quantity = item === 'food' && n === 1 ? cost - 1 : cost;
      G.inv.add(item, quantity, { silent: true });
    }
    // A refinery already on the terrace can consume water before placement.
    G.inv.add('water', 4, { silent: true });
    return;
  }
  if (n === 3) G.terraform.set(66, 54, 24, 34);
  if (n === 4) G.terraform.set(100, 100, 100, 97);
  if (n === 5) {
    G.terraform.set(100, 100, 100, 100);
    flag('breathable');
    G.player.helmetPopped = true;
    G.entities.populateBase(3, G.buildings.get('hab'));
  }
}

export function positionTerra(n) {
  const p = G.player;
  if (n === 3) {
    // Start just before the same 24-second impact used by the campaign.
    const { x, y, z } = p.crashSpawn(24.5, 164.5);
    p.spawnAt(x, y, z);
    G.events.spawnComet(G.buildings.get('comet'), { t: COMET_DURATION - 3 });
    const { tx, tz } = G.events.comet;
    p.yaw = Math.atan2(x - tx, z - tz);
    p.pitch = .19;
  } else {
    const anchor = n <= 2 ? 'greenhouse' : n === 4 ? 'hab' : 'pad';
    p.enterBase(G.buildings.get(anchor));
    if (n === 1) G.ui.toast('온실 · 잠시 후 두 번째 식량을 수확합니다.');
    if (n === 2) {
      // Aim the first placement ray at open soil beside the greenhouse.
      p.yaw += .8;
      p.pitch = -.3;
      G.ui.toast('B → 테라포밍 → 생명 파종기를 설치하세요.');
    }
    if (n === 4) G.ui.toast('첫 숨 · 잠시 멈춰 대기가 완성되길 기다리세요.');
    if (n === 5 && rallySignalReady(G.buildings.get('comms'))) {
      inviteSettlers();
      G.entities.podTimer = 1;
      p.pitch = .19;
    }
  }
  p.bodyYaw = p.yaw + Math.PI;
}
