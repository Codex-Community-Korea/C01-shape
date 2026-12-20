import { REACH, wdist } from '../core/constants.js';
import { G } from '../core/state.js';
import { EYE_HEIGHT, isSwimming, underWater, waterDepth } from './immersion.js';

export function relativeHeight(y,feet) {
  const dy=y-feet;
  return Math.abs(dy)>=1.5?Math.round(Math.abs(dy))+'m '+(dy>0?'위':'아래'):'';
}

// A deposit's depth counts solid cover only. Report the water above that
// cover separately, using the same live surface as the suit.
export function depositLayer(top, cover, surface = '지표면', feet) {
  const water = waterDepth(top + cover, G.water?.level);
  const rock = cover ? '지하 ' + cover + 'm' : '';
  if (isSwimming(water)) return '수심 ' + Math.round(water) + 'm' + (rock ? ' · ' + rock : '');
  // A pinned mineral under the surface can still be above a pilot in a cave.
  if (Number.isFinite(feet) && Math.abs(top + cover - feet) >= 1.5)
    return relativeHeight(top, feet) || '같은 높이';
  return rock || surface;
}

// The drill tests the distance from the pilot's eyes to a voxel centre.
// Guide the diver once the marker is within horizontal reach.
export function needsDive(p, pin) {
  if (p.submerged || p.lowO2 || p.dead || p.target || G.inv.selected() !== 'drill') return false;
  const { x, y, z } = p.p;
  const range = REACH + .6;
  const distance = pin ? wdist(x, z, pin.x, pin.z) : Infinity;
  if (distance <= range) {
    const bed = pin.y + pin.depth;
    return underWater(waterDepth(bed, G.water?.level)) &&
      Math.hypot(distance, y + EYE_HEIGHT - (bed - .5)) > range;
  }
  // Without a pin, cue only an attempted drill into deep water.
  return G.input.mouse.left && p.pitch < -Math.PI / 4 &&
    y + EYE_HEIGHT - (G.world.groundY(x, z) + .5) > range;
}
