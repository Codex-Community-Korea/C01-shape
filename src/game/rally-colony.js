// The pilot opts in at the antenna. Rally's flight objectives stay independent.
import { G, has, flag } from '../core/state.js';
import { BUILDINGS } from '../data/content.js';

export function rallyCityDesign(def) {
  return !!G.rally && has('breathable') &&
    (def === BUILDINGS.comms || def === BUILDINGS.house || def === BUILDINGS.pad);
}

export function rallySignalReady(b) {
  return !!G.rally && has('breathable') && G.mode === 'play' && !G.rally.flying && !G.paused && !G.player.dead &&
    b.type === 'comms' && G.buildings.list.includes(b) && !b.hidden && !b.damaged && b.build >= 1 && b.eff >= .3;
}

export function inviteSettlers() {
  if (!flag('earth_contact')) return;
  G.ui.say('EARTH', '대기가 바뀌면서 지하 군락의 신호가 강해졌습니다. 착륙장에 전력이 들어오면 빈자리만큼 이주민을 보내겠습니다. 주거 돔 한 동에 네 명이 살 수 있습니다.');
  G.audio.play('notify');
}

export function scheduleRallyArrivals(crew) {
  if (!has('earth_contact')) {
    if (flag('rally_colony_hint')) G.ui.say('LUMI', '이주민을 맞고 싶다면 B → 도시에서 통신 안테나를 지어요. 전력이 들어오면 안테나 앞에서 F를 누르세요.');
    return;
  }
  // Only the landed roster survives a save. Reserve one pod at a time so
  // seats on approach cannot be booked again before the hatch opens.
  if (crew.podQueue || crew.pods.some(p => p.state === 'fall' || p.state === 'land')) return;
  const beds = crew.vacantBeds();
  // A reservation lets the grid route emergency power to the pad. The
  // normal pod simulation checks actual power and beds through touchdown.
  if (beds > 0 && G.buildings.list.some(b => b.type === 'pad' && !b.hidden && !b.damaged && b.build >= 1))
    crew.podQueue = Math.min(3, beds);
}
