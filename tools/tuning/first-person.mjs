// The flight game is replaced on launch and the bag on a fresh checkpoint.
// Store only the view displaced by the lab option. C/V and replay may change
// the live view freely while the option stays unchanged.
const install = `
  if (globalThis.__sfLab) {
    const lab = globalThis.__sfLab, views = new WeakMap();
    lab.applyView = (enabled = lab.v?.firstPerson === true) => {
      if (G.filmMode || G.photoCam || G.cine?.active) return;
      const flight = G.mode === 'orbit';
      const unit = flight ? G.orbit?.game : G.mode === 'play' ? G.player : null;
      if (!unit) return;
      if (flight) {
        if (unit.mission || unit.sortie?.active || unit.wreck || unit.impact || unit.result ||
            unit.docked || unit.outro || unit.state === 'done') return;
      } else if (unit.hidden || unit.dead || G.expedition?.riding ||
                 (G.walkCamera && !G.input?.locked)) return;
      const key = flight ? unit : G.inv || unit;
      if (views.has(key) === enabled) return;
      if (enabled) {
        if (flight) {
          views.set(key, {cockpit:unit.cockpit, shot:unit.shot});
          unit.cockpit = true;
          unit.shot = 0;
        } else {
          views.set(key, {camMode:unit.camMode, camDist:unit.camDist});
          unit.camMode = 2;
          unit.camRise = 0;
        }
      } else {
        Object.assign(unit, views.get(key));
        if (!flight) unit.camRise = 0;
        views.delete(key);
      }
    };
  }`

export default function firstPerson(file, code) {
  function after(anchor, addition) {
    const parts = code.split(anchor)
    if (parts.length !== 2) throw Error('[lab first-person] 연결부 확인 필요 ' + file + ' ' + anchor)
    code = parts.join(anchor + addition)
  }
  if (file === 'src/main.js') {
    after('  G.applyQuality = applyQuality;', install)
    after('    G.expedition?.update(dt);', '\n    globalThis.__sfLab?.applyView?.();')
  }
  if (file === 'src/orbit/main.js') {
    // A skipped launch hands over through status(). A normal launch hands
    // over when sortie.step ends its shot. Neither path touches the hangar.
    after(" if(s==='run'){", 'globalThis.__sfLab?.applyView?.();')
    after(' launch?.step(g,dt)', '\n globalThis.__sfLab?.applyView?.()')
  }
  return code
}
