// Instant commands do not enter pilotInput. Share their original handlers
// between live keyboard/button events and replay, without dispatching DOM events.
export default function replayActions(file,code) {
  if(file!=='src/orbit/main.js')return code
  function change(before,after) {
    const pieces=code.split(before)
    if(pieces.length!==2)throw Error('[lab replay-actions] expected one '+before.slice(0,65))
    code=pieces.join(after)
  }
  const cam="el('cam').onclick=()=>{if(game&&!game.wreck){game.cockpit=!game.cockpit;game.shot=0}}"
  const keys=code.match(/  else if\(c==='KeyC'\)el\('cam'\)\.click\(\)\n[\s\S]*?(?=\n  else if\(c==='KeyJ')/)?.[0]
  const codes=['KeyC','KeyF','KeyM','KeyV','KeyH','KeyU']
  if(!keys || keys.split('\n').length!==codes.length || !codes.every(k=>keys.includes("c==='"+k+"'")))
    throw Error('[lab replay-actions] flight key bindings changed')
  const handler=keys.replace("else if(c==='KeyC')el('cam').click()", "if(c==='KeyC'){game.cockpit=!game.cockpit;game.shot=0}")
  change(cam,"el('cam').onclick=()=>labFlightAction('KeyC')")
  change(keys,`  else if(${JSON.stringify(codes)}.includes(c))labFlightAction(c)`)
  change('function toggle(){',`function labFlightAction(c,replay=false){
  if(!game||game.wreck)return
  const record=globalThis.__sfLab?.record
  if(!replay){
    if(record?.playing)return
    record?.flightAction(G,c)
  }
${handler}
}
function toggle(){`)
  change('lab:{controls,forgetInput,','lab:{controls,forgetInput,action:c=>labFlightAction(c,true),')
  // Restart and checkpoint recovery reuse the same game object, so identity
  // alone cannot detect that the previous tape no longer describes this run.
  for(const fn of ['function reset(){','function recoverPilot(g){'])
    change(fn,fn+'\n globalThis.__sfLab?.record?.restartFlight(G)')
  return code
}
