import { G } from '../core/state.js';
import { BUILDINGS, ITEMS, RECIPES } from '../data/content.js';
import { MIN_POWER, REPAIR_COST } from '../game/buildings.js';
import { findDeposit } from '../game/deposits.js';
import { IC } from './icons.js';
import { guide } from './lumi.js';
import { depositLayer } from '../game/ore-guidance.js';

// Count only the raw materials still needed for this building. Brick batches
// need water in addition to the greenhouse's own supply. Use spare sand too.
function nextMaterial(cost, useSand = false) {
  const need = { ...cost }, inv = G.inv;
  for (const key of ['brick', 'water', 'iron', 'glass']) {
    let missing = (need[key] || 0) - inv.craftStock(key);
    if (missing <= 0) continue;
    let recipe = RECIPES.find(r => r.id === key);
    if (key === 'glass') {
      const sand = RECIPES.find(r => r.id === 'glass_sand');
      const spare = useSand ? recipe : sand;
      missing = Math.max(0, missing - inv.batches(spare) * spare.out.glass);
      if (useSand) recipe = sand;
    }
    const batches = Math.ceil(missing / recipe.out[key]);
    for (const [k, n] of Object.entries(recipe.in)) need[k] = (need[k] || 0) + n * batches;
  }
  // Digging down to ice often supplies the regolith as well.
  for (const key of ['iron_ore', 'silica', 'sand', 'ice', 'regolith']) {
    const count = (need[key] || 0) - inv.craftStock(key);
    if (count > 0) return { key, count };
  }
}

function locate(ui, cost, key) {
  let pin;
  const resolve = () => {
    // A water extractor or a supply drop may finish the order mid-search.
    const remaining = nextMaterial(cost, key === 'sand');
    if (remaining?.key !== key) return null;
    pin = findDeposit(key, pin);
    if (!pin || pin.empty) return null;
    const layer = depositLayer(pin.y, pin.depth, '');
    pin.label = ITEMS[key].name + ' ' + remaining.count + '개' + (layer ? ' · ' + layer : '');
    return pin;
  };
  const first = resolve();
  if (!first && key === 'silica') return locate(ui, cost, 'sand');
  const label = key === 'sand' ? '규사 대신 붉은 모래' : '정원용 ' + ITEMS[key].name;
  guide(ui, first && { ...first, label, resolve });
}

// Prefer an operating facility over a broken or unfinished copy. The first
// insulated tray can grow both crops even when the grid is completely dark.
function gardenStep() {
  const { inv, buildings: { list }, sky } = G;
  const intact = list.filter(b => !b.damaged);
  if (intact.some(b => b.type === 'seeder')) return;
  const repair = b => ({ type: b.type, broken: b, note: G.input?.touchMode ? '파손 · 이용 → 수리' : '파손 · F로 수리' });
  const seeder = list.find(b => b.type === 'seeder');
  if (seeder) return repair(seeder);
  const food = inv.craftStock('food'), need = BUILDINGS.seeder.cost.food;
  if (food >= need) return { type: 'seeder' };

  const greenhouse = intact.find(b => b.type === 'greenhouse' && b.build >= 1)
    || intact.find(b => b.type === 'greenhouse');
  const power = intact.filter(b => b.def.power > 0);
  const brokenGenerator = list.find(b => b.damaged && b.def.power > 0 && !b.def.solar);
  const sun = sky.sunDir.y;
  if (!greenhouse) {
    const broken = list.find(b => b.type === 'greenhouse');
    if (broken) return repair(broken);
    if (power.length || sun <= 0 || inv.processing(BUILDINGS.greenhouse.cost))
      return { type: 'greenhouse', note: `파종기용 식량 ${food}/${need}` };
  } else {
    const grow = note => ({ type: 'seeder', greenhouse, note });
    if (greenhouse.build < 1) return grow('온실 건설 중');
    if (greenhouse.nursery) return grow('보온 재배 중');
    if (greenhouse.eff >= MIN_POWER) return grow('온실 재배 중');
    if (power.some(b => b.build < 1)) return grow('발전 시설 건설 중');
    if (!brokenGenerator && power.some(b => b.def.solar) && sun < .5)
      return grow(sun <= 0 ? '야간 전력 부족' : '온실 전력 부족');
  }
  const broken = brokenGenerator || list.find(b => b.damaged && b.def.solar);
  if (broken) return repair(broken);
  const note = sun <= 0 ? '온실 전력 부족 · 낮에 발전' : '온실 전력 부족';
  return { type: 'solar', note: greenhouse ? note : '온실에 전력 공급' };
}

// A single optional action in B, refreshed from the same stock as the printer.
export function fieldGarden(ui) {
  const { rally, inv, buildings, terraform } = G;
  if (!rally?.tries || !rally.repaired || G.expedition?.riding || inv.unlimited || terraform?.overall >= 100 || terraform?.pulse > 0) return;
  const step = gardenStep();
  if (!step) return;
  const { type, greenhouse, broken, note } = step;
  const { name } = BUILDINGS[type];
  const cost = broken ? REPAIR_COST : BUILDINGS[type].cost;
  const row = document.createElement('div');
  row.className = 'fieldGarden';
  let waiting = false;

  // Reuse the printer's ordinary confirmation, accounting and receipt.
  let button = ui.processingButton(row, cost, () => ui.openBuild());
  if (button) {
    button.textContent = broken ? '수리용 철판 가공' : name + ' 재료 가공';
    button.setAttribute('aria-label', button.textContent + ' · ' + button.title);
  } else {
    button = document.createElement('button');
    button.className = 'btn';
    button.type = 'button';
    if (broken && inv.has(cost)) {
      button.textContent = '수리 위치 안내';
      button.onclick = () => guide(ui, { x: broken.cx, z: broken.cz, label: '파손된 ' + name });
    } else if (inv.has(cost)) {
      button.textContent = name + ' 배치';
      button.onclick = () => { ui.closeAll(true); buildings.startGhost(type); };
    } else {
      const material = nextMaterial(cost);
      if (material) {
        button.textContent = ITEMS[material.key].name + ' ' + material.count + '개 찾기';
        button.onclick = () => locate(ui, cost, material.key);
      } else if (greenhouse) {
        waiting = true;
        button.textContent = '식량 ' + inv.craftStock('food') + '/' + cost.food + ' · 온실로';
        button.onclick = () => guide(ui, { x: greenhouse.cx, z: greenhouse.cz, label: '온실' });
      } else return;
    }
    row.appendChild(button);
  }
  const shown = { ...cost };
  if (waiting) delete shown.food; // Already on the greenhouse button.
  const pending = waiting && inv.processing(shown)?.length;
  const stock = Object.entries(shown).map(([key, need]) => {
    const have = inv.craftStock(key);
    return `<span class="${have < need && !pending ? 'short' : ''}">${ITEMS[key].name} ${have}/${need}</span>`;
  });
  if (pending) stock.push('<span>수확 후 가공</span>');
  row.insertAdjacentHTML('afterbegin', `<b>${IC.leaf}기지 정원</b><div id="gardenInfo">
    <strong aria-current="step">${name}</strong>${note ? ' · ' + note : ''}
    <div class="gardenStock" title="보유 / 필요">${stock.join(' ')}</div></div>`);
  button.id = 'gardenAction';
  button.setAttribute('aria-describedby', 'gardenInfo');
  return row;
}
