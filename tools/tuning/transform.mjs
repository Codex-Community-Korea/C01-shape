import flight from './flight.mjs'
import surface from './surface.mjs'
import camera from './camera.mjs'
import look from './look.mjs'
import balance from './balance.mjs'
import manual from './manual.mjs'
import target from './target.mjs'
import pilotFlow from './pilot-flow.mjs'
import survival from './survival.mjs'
import weapons from './weapons.mjs'
import flightWeapons from './flight-weapons.mjs'
import skip from './skip.mjs'
import sceneJump from './scene-jump.mjs'
import demo from './demo.mjs'
import demoRover from './demo-rover.mjs'
import demoPod from './demo-pod.mjs'
import reentry from './reentry.mjs'
import touchdown from './touchdown.mjs'
import shield from './shield.mjs'
import asteroids from './asteroids.mjs'
import shieldFx from './shield-fx.mjs'
import instruments from './instruments.mjs'
import engineFx from './engine-fx.mjs'
import engineAudio from './engine-audio.mjs'
import pointer from './pointer.mjs'
import firstPerson from './first-person.mjs'
import replayActions from './replay-actions.mjs'
import colonists from './colonists.mjs'
import boostLimit from './boost-limit.mjs'
import weaponModels from './weapon-models.mjs'

function hook(file,code,before,after){
 const at=code.indexOf(before)
 if(at<0||code.indexOf(before,at+before.length)!==-1)throw Error('개발 연결부 확인 필요 '+file+' '+before.slice(0,70))
 return code.slice(0,at)+after+code.slice(at+before.length)
}

export function applyLab(file,raw){
 let code=raw.replaceAll('\r\n','\n')
 const change=(a,b)=>{code=hook(file,code,a,b)}
 // A separate, in-memory save namespace covers settings, pilot profile and campaign.
 if(/\b(localStorage|sessionStorage)\b/.test(code))
  code=code.replace(/\blocalStorage\b/g,'globalThis.__sfLab.storage').replace(/\bsessionStorage\b/g,'globalThis.__sfLab.temporary')
 if(file==='src/main.js'){
  // The frame() wrapper keeps errors during the first real draw on
  // the loading screen. Keep that wrapper and its single RAF untouched.
  const delayed=code.includes('function frame(now, immediate) {')
  change('  const rdt = immediate ? 0 : Math.max(0, Math.min(0.05, (now - last) / 1000 || 0.016)); last = now;',`  last=now
  return globalThis.__sfLab.tick(G,now,immediate,labStep,${delayed?'loading.waiting':'false'})
}
function labStep(now,immediate,rdt,draw){`)
  // last belongs to the outer requestAnimationFrame loop. Per-tick virtual
  // time is fixed at 60 Hz even when an overloaded display presents 20 fps.
  if(code.includes("tune(now,'orbit',")){
   change("    tune(now,'orbit',","    if(draw)tune(last,'orbit',")
   // Preserve the game's play-only policy. A fast stretch of the descent
   // otherwise requests an unwarmed shadow shader in the middle of impact.
   change("  tune(now,'surface',","  if(draw)tune(last,'surface',")
  }
  // A requested draw can still be skipped while an orbit model loads or
  // the camera is idle. Report only images actually submitted to the GPU.
  if(!delayed)change('    G.orbit.loop(now);','    const drawn =\n      G.orbit.loop(now);')
  change('      G.orbit.loop(now);','      G.orbit.loop(now,rdt,draw);')
  change("    return;\n  }\n  if (G.mode === 'orbit') {","    return true;\n  }\n  if (G.mode === 'orbit') {")
  change("    return;\n  }\n  if (G.mode === 'landing'","    return draw && drawn === true;\n  }\n  if (G.mode === 'landing'")
  change('  G.input.endFrame();\n}\n\nboot().catch','  G.input.endFrame();\n  return true;\n}\n\nboot().catch')
  change('  G.sky.updateEnv(G.renderer, rdt);','  if(draw) G.sky.updateEnv(G.renderer, rdt);')
  change('    G.cine.update(rdt);','    G.cine.update(rdt);\n    if(G.mode===\'play\'&&G.walkCamera?.landing)globalThis.__sfLab?.applyView?.();\n    if(G.mode!==\'cinematic\')draw=true;')
  const placement='placeTerrain(focus.x, focus.z)'
  if(code.includes('const hiddenTime = '+placement)){
   change('const hiddenTime = '+placement+';', 'const hiddenTime = draw ? '+placement+' : 0;')
  }else change('  '+placement+';','  if(draw)'+placement+';')
  change('  if (G.filmMode) G.testDeck.renderFilm(rdt);','  if (!draw) { G.input.endFrame(); return; }\n  if (G.filmMode) G.testDeck.renderFilm(rdt);')
  change('  if (G.mode === \'title\' || G.cine.cur?.kind===\'orbit\') {', "  if (G.mode === 'title' || G.cine.cur?.kind==='orbit') {\n    if(!draw) return;")
 }
 if(file==='src/orbit/main.js'){
  if(code.includes('const dt=frames.next(')){
   change('function loop(ms){','function loop(ms,labDelta,draw=true){')
   change('const dt=frames.next(ms,game,animate,scene.userData.lowPower,changed)',`let dt=frames.next(ms,game,animate,scene.userData.lowPower,changed)
 if(labDelta!=null&&live&&game?.state==='run')dt=labDelta`)
  }else change('function loop(ms){\n let dt=max(0,(ms-prev)*.001);prev=ms', 'function loop(ms,dt=max(0,(ms-prev)*.001),draw=true){\n prev=ms')
  change(' // Upload the other camera', ' if(!draw&&!terminal)return\n // Upload the other camera')
  change('return {open,launch,loop,studioLight,',`return {open,launch,loop,studioLight,lab:{controls,forgetInput,
   clear(){forgetInput();accum=0;if(game)game.joystick=null},
   resume(){if(game&&live)status('run')}, get camera(){return camera}},`)
 }
 if(file==='src/ui/test-deck.js')change('    current = target;', '    globalThis.__sfLab.checkpoint(target);\n    current = target;')
 if(file==='src/ui/hud.js')change('  onLock(locked) {','  onLock(locked) {\n    if(!locked && globalThis.__sfLab.released){globalThis.__sfLab.released=false;return;}')
 for(const transform of [flight,surface,camera,look,balance,manual,target,pilotFlow,survival,weapons,flightWeapons,skip,sceneJump,weaponModels,colonists,boostLimit,replayActions,firstPerson,pointer,engineAudio,engineFx,shield,asteroids,shieldFx,demo,demoRover,demoPod,reentry,touchdown,instruments])code=transform(file,code)
 return code
}
