// The same pilot drives the damaged tug, the field patch and the rebuilt ship.
// Bound the available engine, never the stick, braking or turn response.
// Hull data also powers training and remains unchanged.
export const ENTRY_OUTPUT = .62;
export const PATCH_OUTPUT = .76;
const profiles = new WeakMap();

export function approachSpec(base, patched = false) {
  let stages = profiles.get(base);
  if (!stages) {
    const [top, acceleration, turn, stability] = base;
    stages = [ENTRY_OUTPUT, PATCH_OUTPUT].map(fraction => Object.freeze([
      Math.round(top * fraction), Math.round(acceleration * fraction), turn, stability
    ]));
    profiles.set(base, stages);
  }
  return stages[+!!patched];
}

// Same duty cycle as the limited jet in the flight lab. The release latch
// prevents a held key (including a switch between Shift keys) from pulsing.
const burnSeconds = 1.8, coolSeconds = .6, refillSeconds = 4;
export function missionBoost(g, held, available, dt) {
  g.boost = false;
  if (!held) {
    if (g.boostBurn > 0) g.boostCooldown = coolSeconds;
    g.boostBurn = 0;
    g.boostLock = false;
    if (g.boostCooldown > 0) {
      g.boostCooldown = Math.max(0, g.boostCooldown - dt);
      if (g.boostCooldown < 1e-9) g.boostCooldown = 0;
    } else {
      g.fuel = Math.min(1, g.fuel + dt / refillSeconds);
      if (g.fuel > 1 - 1e-9) g.fuel = 1;
    }
    return;
  }
  if (g.boostLock || !available || g.boostCooldown > 0 || !g.fuel) {
    g.boostLock = true;
    return;
  }
  g.boost = true;
  g.boostBurn = Math.min(burnSeconds, g.boostBurn + dt);
  g.fuel = Math.max(0, g.fuel - dt / burnSeconds);
  if (g.fuel < 1e-9) g.fuel = 0;
  if (!g.fuel || g.boostBurn >= burnSeconds - 1e-9) g.boostLock = true;
}
