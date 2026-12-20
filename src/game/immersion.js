// Match the mean surface used by the water mesh. Wave highlights, camera
// shake and the third-person boom must never toggle a pilot's air supply.
export const EYE_HEIGHT = 1.6;
export const WATER_OFFSET = .12;
export const waterDepth = (feet, level) => level > 2 ? level - WATER_OFFSET - feet : -Infinity;
export function underWater(depth, previous = false) {
  return depth > EYE_HEIGHT + (previous ? -.065 : .045);
}
export const isSwimming = depth => depth > .8;

// The sealed rover has its own supply. Nearby field emitters and a habitable
// atmosphere can refill an exposed suit only while its intake is above water.
export function suitAir(submerged, riding, breathable, supplied) {
  if (riding) return 'cabin';
  if (submerged) return 'tank';
  if (breathable) return 'air';
  return supplied ? 'field' : 'outside';
}
