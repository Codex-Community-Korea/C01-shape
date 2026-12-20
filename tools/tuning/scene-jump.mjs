// Lab only. The first direct launch still owns a pristine surface. Once play
// edits it, let the host provide a new document just as the test deck does.
export default function sceneJump(file, code) {
  function replace(anchor, text) {
    const parts = code.split(anchor)
    if (parts.length !== 2) throw Error('[lab scene-jump] 연결부 확인 필요 ' + file + ' ' + anchor)
    code = parts.join(text)
  }
  if (file === 'src/orbit/main.js') {
    // skip.mjs identifies the direct launch. A later flight from the hangar
    // must not inherit eligibility even if the URL still says labStart=pilot.
    const direct = ' const direct=globalThis.__sfLab?.skip?.hangar(campaign)'
    replace(direct, direct + '\n labPilotOpen=direct!=null')
    replace('function leave(){', 'let labPilotOpen=false\nfunction leave(){')
    const cancel = ' globalThis.__sfLab?.skip?.cancel()'
    replace(cancel, cancel + '\n labPilotOpen=false')
    replace('function finish(report){', `function exitPilot(){
 if(!labPilotOpen||!live||!story||trial||!game?.viewsReady||game.state!=='run'||
    game.lesson||game.impact||game.contactEvent||game.result||game.wreck||
    dialog.open||el('circuits').open)return false
 finish(null,true)
 return true
}
function finish(report,labJump=false){`)
    // Keep all normal teardown including token cancellation, input reset and
    // renderer handoff. Only the caller that owns the next scene may skip title.
    replace(' onReturn(report,hull)', ' if(!labJump)onReturn(report,hull)')
    replace('lab:{controls,forgetInput,', 'lab:{controls,forgetInput,exitPilot,')
  }
  if (file === 'src/ui/test-deck.js') {
    replace('  if (initial) G.input.allowKeys = () => !busy && !dialog?.open && !G.paused && !document.hidden;',
      `  const allowKeys = () => !busy && !dialog?.open && !G.paused && !document.hidden;
  if (initial) G.input.allowKeys = allowKeys;`)
    replace('  function bind(root) {', `  function labJump(id, ship, unlimited = false) {
    const lab = globalThis.__sfLab;
    const stage = resolveCheckpoint(id);
    const params = new URLSearchParams(location.search);
    if (!lab?.storage || !stage || ![0, 5].includes(ship) || params.has('meet') ||
        busy || dialog?.open || G.paused || G.menu || G.ui.overlay || document.hidden ||
        G.worldFromSave || G.testSettlement || G.expedition || G.rally || G.returnToMars ||
        G.world.edits.size !== initialEdits || G.stats.mined || G.stats.placed ||
        G.stats.crafted || G.stats.built || G.buildings.ghost) return false;
    if (!current) {
      if (G.testMode || bar || !['pilot','preimpact'].includes(lab.stage) || params.get('labStart') !== lab.stage ||
          G.mode !== 'orbit' || !G.raceStory || G.flight || G.cine.cur ||
          !G.orbit.lab.exitPilot()) return false;
      G.testMode = G.noSave = true;
      G.mode = 'landing';
      G.input.enabled = true;
      G.input.allowKeys = allowKeys;
      G.cover?.dispose();
      G.cover = null;
      G.ui.hideTitle();
      G.applyQuality();
    } else if (!bar || !G.noSave || G.mode !== 'cinematic' ||
               G.cine.cur?.kind !== 'intro' || !canRewind(initialEdits)) return false;
    G.input.mouse.left = G.input.mouse.right = false;
    G.unlimitedResources = free = !!unlimited;
    return run({ stage, ship, sourceId: id });
  }
  function bind(root) {`)
    replace('  return { open, exit, renderFilm,', '  return { labJump, open, exit, renderFilm,')
  }
  return code
}
