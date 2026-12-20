function factor(key, low, high) {
  const value = `globalThis.__sfLab?.v?.${key}`;
  return `(Number.isFinite(${value}) ? Math.max(${low}, Math.min(${high}, ${value})) : 1)`;
}

// Only direct mining rolls get scaled. Keep fractional units per inventory
// and material, without extra RNG calls, fractional drops or save fields.
const mining = `
const labRemainders = new WeakMap();
const labStructures = new Set([B.BRICK, B.GLASS, B.PANEL, B.LAMP, B.CRYSTAL_LAMP, B.FOUNDATION]);
function labYield(id, key, count) {
  const rate = ${factor('yieldRate', 0.5, 4)};
  if (labStructures.has(id)) return count;
  // Inventory.load replaces items even when the Inventory is reused.
  const bag = G.inv.items;
  if (Number.isInteger(rate)) {
    labRemainders.delete(bag);
    return count * rate;
  }
  let carry = labRemainders.get(bag);
  if (carry?.rate !== rate) {
    carry = { rate, items: new Map() };
    labRemainders.set(bag, carry);
  }
  const total = count * rate + (carry.items.get(key) ?? 0);
  const units = Math.floor(total + 1e-9);
  carry.items.set(key, Math.max(0, total - units));
  return units;
}
`;

export default function balance(file, code) {
  function swap(from, to) {
    const parts = code.split(from);
    if (parts.length !== 2) throw Error(`[balance] ${file} expected 1 match, got ${parts.length - 1} for ${JSON.stringify(from)}`);
    code = parts.join(to);
  }

  if (file === 'src/game/player.js') {
    swap('export class Player {', mining + 'export class Player {');
    const roll = 'if (ore && Math.random() < 0.25) n = 2;';
    swap(roll, roll + '\n        n = labYield(id, def.drop, n);');
    swap("n += 2; G.audio.play('pickup_rare',",
      "const labBonus = labYield(id, def.drop, 2); n += labBonus; G.audio.play('pickup_rare',");
    swap("ITEMS[def.drop].name : ''} +2", "ITEMS[def.drop].name : ''} +${labBonus}");
    swap('G.entities.spawnDrop(def.drop, n,', 'if (n > 0) G.entities.spawnDrop(def.drop, n,');

    const difficulty = factor('difficulty', 0.4, 2);
    swap("if (has('armor')) n *= 0.75;", `if (has('armor')) n *= 0.75;\n    n *= ${difficulty};`);
    swap('survival(dt) {', `survival(dt) {\n    const labDifficulty = ${difficulty};`);
    // Preserve the five-second emergency margin in adjusted survival time.
    swap('this.o2/STORM_DRAIN+this.hp/SUFFOCATION<5', 'this.o2/STORM_DRAIN+this.hp/SUFFOCATION<5*labDifficulty');
    const drain = '(!this.submerged && G.env.storm > 0.5 ? STORM_DRAIN : 1) * dt';
    swap(drain, drain + ' * labDifficulty');
    swap('this.hp -= SUFFOCATION * dt;', 'this.hp -= SUFFOCATION * dt * labDifficulty;');
  }

  if (file === 'src/game/events.js') {
    // Only recurring enemies. Mission raids, hive guards, the queen, siege
    // duration and meteor timers continue normally even at zero frequency.
    swap('update(dt) {', `update(dt) {\n    const labSpawn = ${factor('spawn', 0, 3)};`);
    swap("if (has('ch3') && G.sky.night", "if (labSpawn > 0 && has('ch3') && G.sky.night");
    swap('this.nightT -= dt;', 'this.nightT -= dt * labSpawn;');
    swap('s.wave -= dt;', 's.wave -= dt * labSpawn;');
    swap('if (s.wave <= 0)', 'if (labSpawn > 0 && s.wave <= 0)');
  }
  return code;
}
