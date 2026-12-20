// Only intercept decisions. Keep the original wrapped placement, culling,
// shadow selection, rig and walk animation for both groups.
export default function colonists(file, code) {
  if (file !== 'src/game/entities.js') return code;
  function edit(anchor, value) {
    const parts = code.split(anchor);
    if (parts.length !== 2) throw Error(`[colonists] ${file} expected 1 match, got ${parts.length - 1} for ${anchor}`);
    code = parts.join(value);
  }
  edit('export class Entities {', `import { advanceCrew } from '../dev/crew.js';
export class Entities {`);
  edit('  updateColonists(dt) {', `  updateColonists(dt) {
    const useStockCrew = advanceCrew(this, dt, CREW_R, CREW_H);`);
  edit('if (tickCrew(c, this.colonists,', 'if (useStockCrew(c) && tickCrew(c, this.colonists,');
  return code;
}
