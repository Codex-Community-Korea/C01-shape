// The orbit scene owns the two meshes. Flight ticks advance the interceptor
// before ordinary contacts so a confirmed collision uses the real result path.
export default function asteroids(file,code){
  function change(before,after){
    const parts=code.split(before)
    if(parts.length!==2)throw Error('[lab asteroids] '+file+' expected one '+before)
    code=parts.join(after)
  }
  if(file==='src/orbit/main.js'){
    code="import {installBelt} from '../dev/asteroids.js'\nimport {labRockContact as beltContact} from './flight.mjs'\n"+code
    // setupScene adds physical rocks on several courses. Both density modes
    // need exactly those same collision shapes before we add the lab field.
    const setup='setupScene(scene,game,halo,tex)'
    change(setup,setup+'\n if(!game.mission)installBelt(game,scene,tex,beltContact,track)')
    const frame='!game.viewsReady || game.state!==lastView.state'
    change(frame,'(game.labBelt && game.textureRefresh) || '+frame)
    change('g.sortie?.reset()','g.sortie?.reset()\n if(!g.mission)g.labBelt?.reset()')
    change('launch?.step(g,dt)','if(!g.mission)g.labBelt?.sync()\n launch?.step(g,dt)')
    const hud='if(g.trial)raceHUD(g,ctx,camera,text,W,H)'
    change(hud,hud+'\n if(!g.mission)g.labBelt?.warn(ctx,W,H)')
  }
  if(file==='src/orbit/approach.js'||file==='src/orbit/breakout.mjs')
    change('environment(g,dt);','if(g.mission||!g.labBelt?.advance(prev,dt))environment(g,dt);')
  if(file==='src/orbit/breakout.mjs'){
    const drift='Math.hypot(g.p.x,g.p.y)>1300 || g.p.z>520'
    change('if('+drift+')','if(!g.labBelt?.enabled && ('+drift+'))')
  }
  return code
}
