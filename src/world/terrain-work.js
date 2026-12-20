// Terrain iterators stop only between rows or contiguous batches. Drain the
// same work immediately for synchronous callers, without timers or promises.
export function finishSteps(steps) {
  let step;
  do { step = steps.next(); } while (!step.done);
  return step.value;
}

// Keep a single time budget across stages, including the final height scan.
export function* phase(steps, from, to) {
  let step;
  while (!(step = steps.next()).done) yield from + (to - from) * step.value;
  return step.value;
}

export async function runSteps(steps, progress) {
  progress?.(0);
  let start = performance.now();
  let step;
  while (!(step = steps.next()).done) {
    if (performance.now() - start < 8) continue;
    if (step.value < 1) progress?.(step.value);
    if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
    else await new Promise(resolve => setTimeout(resolve, 0));
    start = performance.now();
  }
  progress?.(1);
  return step.value;
}
