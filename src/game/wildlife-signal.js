import { G } from '../core/state.js';
import { wdelta } from '../core/constants.js';
import { createReplySound } from '../audio/wildlife-calls.mjs';
import { EYE_HEIGHT } from './immersion.js';

export function wildlifeSignal() {
  // The audio graph may only become available after the first user gesture.
  const { play, stop } = createReplySound({
    get effectsOutput() { return G.audio?.sfxBus; },
    get muted() {
      const volume = G.audio?.volumes;
      return !volume?.master || !volume.sfx || G.paused || G.testDeck?.paused ||
        G.menu || globalThis.document?.hidden;
    },
  });
  return { play, stop };
}

export function canSeeAnimal(p, anchor) {
  if (!anchor || !G.world) return false;
  const eye = p.y + EYE_HEIGHT;
  const dx = wdelta(anchor.x, p.x), dz = wdelta(anchor.z, p.z);
  const dy = anchor.y + .75 - eye;
  const length = Math.hypot(dx, dy, dz);
  if (length < .001) return true;
  return !G.world.raycast(p.x, eye, p.z, dx / length, dy / length, dz / length,
    length, id => G.world.isSolidId(id));
}
