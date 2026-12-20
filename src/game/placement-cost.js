import { G } from '../core/state.js';
import { ITEMS } from '../data/content.js';

// Only explain a refusal caused by the printer's repair reserve. Ordinary
// shortages keep their own feedback, and Rally.repair can spend the full bag.
export function repairReserveWarning(cost) {
  if (G.rally?.repaired !== false) return;
  for (const key in cost) {
    const stock = G.inv.available(key);
    if (stock < cost[key]) continue;
    const spare = G.inv.craftStock(key);
    if (spare < cost[key]) {
      return `응급 수리용 ${ITEMS[key].name} ${stock - spare}개 보관 중 · ${cost[key] - spare}개 더 필요`;
    }
  }
}
