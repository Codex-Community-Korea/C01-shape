// Serve-only. The original engine and all UI audio stay on their existing buses.
export default function engineAudio(file, code) {
  function edit(anchor, replacement) {
    const parts = code.split(anchor)
    if (parts.length !== 2) throw Error('[lab engine-audio] ' + file + ' expected one ' + anchor)
    code = parts.join(replacement)
  }
  if (file === 'src/main.js') {
    // The lab clock skips the entire game loop on F4, test-deck pause and hidden tabs.
    const loop = 'function loop(now, immediate=false) {'
    edit(loop, loop + `
  G.orbit?.engineAudio?.guard();
  if(globalThis.__sfLab?.paused||G.testDeck?.paused||document.hidden)G.orbit?.game?.motion?.mute();
`)
  }
  if (file !== 'src/orbit/main.js') return code
  code = "import { createEngineAudio } from '../dev/engine-audio.js'\n" + code
  edit('function modal(title,text,fn){', `const engineAudio = createEngineAudio(G, {
  get game(){return game},
  get muted(){return !sound},
  get ready(){return !!audio},
  get gain(){return gain?.gain},
  get blocked(){return !live || dialog.open || el('circuits').open},
  button:el('sound')
})
function modal(title,text,fn){`)
  edit('g.state=s;g.joystick=null;', 'g.state=s;engineAudio.status(s);g.joystick=null;')
  edit('++token;game?.fracture?.dispose();', "engineAudio.status('leave');++token;game?.fracture?.dispose();")
  edit("if(gain&&sound&&g.state==='run'){", "if(engineAudio.frame(g,launch)&&gain&&sound&&g.state==='run'){")
  edit(',get game(){return game}}', `,engineAudio,
 get externalFlightEffects(){return globalThis.__sfLab?.v?.effects===true},
 get game(){return game}}`)
  return code
}
