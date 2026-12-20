// Serve-only source transforms for the ground controls. Every read is inside
// a simulation or animation call, so changing a slider never resets the game.
function numeric(key, low = .4, high = 2, fallback = 1) {
  const value = `globalThis.__sfLab?.v?.${key}`;
  return `(Number.isFinite(${value}) ? Math.max(${low}, Math.min(${high}, ${value})) : ${fallback})`;
}

export default function surface(file, code) {
  function swap(from, to) {
    const hits = code.split(from).length - 1;
    if (hits !== 1) throw new Error(`[surface] ${file} expected 1 match, got ${hits} for ${JSON.stringify(from)}`);
    code = code.replace(from, () => to);
  }
  switch (file) {
    case 'src/game/movement.js':
      swap('import { PHYSICS_STEP, WALK, SPRINT, JUMP_V, damp }', 'import { H, PHYSICS_STEP, WALK, SPRINT, JUMP_V, damp }');
      swap("import { has } from '../core/state.js';", "import { G, has } from '../core/state.js';");
      swap("import { moveBody } from './physics.js';", `import { collides, moveBody } from './physics.js';
const labFlying = new WeakSet();`);
      // Resolve the exit from noclip before classifying the new water depth.
      const swim = 'const swim = isSwimming(waterDepth(p.p.y, water));';
      swap(swim,
        `const labMove = ${numeric('move')};
  const labJump = ${numeric('jump')};
  const labFly = globalThis.__sfLab?.v?.fly === true && G.mode === 'play' && !p.dead;
  const labVertical = labFly ? down('Space') - down('KeyZ') : 0;
  if (labFly) {
    p.jumpT = p.jumpBuf = p.coyote = 0;
    p.body.grounded = p.jumpHeld = p.jetting = p.climbingOut = false;
    labFlying.add(p);
  } else if (labFlying.delete(p)) {
    // Resume normal physics outside any block entered in noclip mode.
    p.v.set(0, 0, 0);
    p.p.y = Math.max(0, p.p.y);
    while (p.p.y < H + 2 && collides(world, p.p.x, p.p.y, p.p.z, p.body.hw, p.body.h))
      p.p.y += .25;
  }
  ${swim}`);
      const speed = 'swim ? (sprint ? 4.1 : 2.75) : sprint ? SPRINT*(area?.speed??1) : WALK';
      swap(`const spd = ${speed};`, `const spd = (${speed}) * labMove;`);
      // Sample between-frame WASD taps in individual physics steps.
      // Use those same directions in noclip so a short press isn't lost or extended.
      const direction = 'const length = Math.hypot(mx, mz), moving = length > 0;';
      swap(direction, `${direction}
    if (labFly) {
      const rate = (sprint ? SPRINT : WALK) * labMove / (Math.hypot(length, labVertical) || 1);
      p.v.set(cos*mx - sin*mz, labVertical, -sin*mx - cos*mz).multiplyScalar(rate);
      p.p.addScaledVector(p.v, dt);
      p.p.y = Math.max(-19, p.p.y); // Stay above the void-respawn trigger.
      result.swim = false;
      continue;
    }`);
      swap('p.v.y = JUMP_V;', 'p.v.y = JUMP_V * labJump;');
      swap('5.8*Math.sqrt(Math.max(1,area?.gravity??1))', '5.8*Math.sqrt(Math.max(1,area?.gravity??1))*labJump');
      break;
    case 'src/game/player.js':
      swap('damage(n, src) {', `damage(n, src) {
    if (globalThis.__sfLab?.v?.god === true) return;`);
      swap("const breathable = this.airSource === 'air';", `const breathable = this.airSource === 'air';
      const labGod = globalThis.__sfLab?.v?.god === true;
      if (labGod) this.o2 = this.maxO2;`);
      swap('else this.o2 = Math.max(0, this.o2 -', 'else if (!labGod) this.o2 = Math.max(0, this.o2 -');
      swap('this.mine.prog += dt * speed * (this.region?.drill??1)',
        `this.mine.prog += dt * speed * (this.region?.drill??1) * ${numeric('mine')}`);
      break;
    case 'src/game/events.js':
      // Radiation bypasses Player.damage and writes HP directly.
      swap("if (!P.inLS && !has('breathable') && !P.dead) { P.hp -= 5 * dt;",
        "if (globalThis.__sfLab?.v?.god !== true && !P.inLS && !has('breathable') && !P.dead) { P.hp -= 5 * dt;");
      break;
    case 'src/render/mining-pose.js':
      swap('o.mining ? 17 : 10, dt', `o.mining ? ${numeric('drill', 6, 28, 17)} : 10, dt`);
      break;
  }
  return code;
}
