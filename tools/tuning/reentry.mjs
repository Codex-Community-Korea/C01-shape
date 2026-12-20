// Only the classic approach needs lab assistance. The survey already owns
// the cinematic, damage dial and rendered terminal frame.
export default function reentry(file,code) {
  function change(anchor,replacement) {
    const parts=code.split(anchor)
    if(parts.length!==2)throw Error('[lab reentry] 연결부 확인 필요 '+file+' '+anchor)
    code=parts.join(replacement)
  }
  function use(names) {
    code="import {"+names+"} from '../dev/reentry.js'\n"+code
  }
  if(file==='src/orbit/main.js'){
    use('inCabin as labCabin,drawDamageDial,entryFlare,transferOrbit')
    change(' const cp=g.cockpit',' if(!g.mission&&g.impact&&g.story)g.cockpit=labCabin(g)\n const cp=g.cockpit')
    change('  instrument(g)\n','  instrument(g)\n  if(labCabin(g))drawDamageDial(g)\n')
    const approach='drawApproach(g,text,W,H,ctx,reduced.matches)'
    change(approach,'if(!entryFlare(g,ctx,W,H,reduced.matches))'+approach)
    const finish='if(terminal&&game.impact)return finish(game.impact.report)'
    change(finish,'if(terminal&&game.impact&&!game.mission&&cut(11))transferOrbit(game,rig,camera,null,renderer.domElement,canvas)\n '+finish)
  }
  if(file==='src/orbit/cinema.js'){
    use('active as labEntry,inCabin as labCabin')
    change("if(g.mission==='survey')entryCamera(g,camera)","if(g.mission==='survey'||labEntry(g))entryCamera(g,camera)")
    // Lift the physical instrument cluster above the lower screen edge.
    change('  pilot.position.set(g.steer*.013,-.015*heat+bounce*.24,-.013*heat)',
      '  pilot.position.set(g.steer*.013,-.015*heat+bounce*.24,-.013*heat)\n  if(labCabin(g))pilot.position.y+=.08')
  }
  if(file==='src/game/descent.js'){
    use('beginDescent')
    change('export class Descent {','export class Descent {\n  get labEntry(){return this.incoming;}')
    change('const pose=this.continuous&&!repeat?G.entryCamera:null;',
      'const pose=beginDescent(report)??(this.continuous&&!repeat?G.entryCamera:null);')
  }
  if(file==='src/main.js'){
    code="import {surfaceDrawn} from './dev/reentry.js'\n"+code
    change('  else G.post.render(rdt);','  else G.post.render(rdt);\n  surfaceDrawn(G);')
  }
  return code
}
