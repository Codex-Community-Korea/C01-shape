import { Vector2 } from 'three';
import { bufferSize } from '../core/render-budget.js';

const current = new Vector2();

// Both sides of atmospheric entry present to the same canvas. Three resets
// its backing store even when assigned the same dimensions. This can wait on
// the previous scene's GPU work and clears the last flight frame.
export function fitSurfaceOutput(G, width, height, dpr) {
  const r = G.renderer, canvas = r.domElement;
  const auto = G.settings.quality === 'auto';
  const tier = auto ? G.renderBudget.surfaceTier : G.renderTier;
  const scale = auto ? G.renderBudget.surfaceScale : 1;
  const size = bufferSize(width, height, dpr, tier, scale, r.capabilities.maxTextureSize);
  r.getSize(current);
  if (current.x !== width || current.y !== height || r.getPixelRatio() !== size.pr ||
      canvas.width !== size.width || canvas.height !== size.height) {
    r.setDrawingBufferSize(width, height, size.pr);
  }
  return size;
}
