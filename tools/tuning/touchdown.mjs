// The orbital handoff, impact report, landing physics and skip/cleanup paths
// belong to the game. Only change the live presentation of the landing.
const on='globalThis.__sfLab?.v?.reentry===true';

export default function touchdown(file,code){
  function edit(anchor,replacement){
    const parts=code.split(anchor);
    if(parts.length!==2)throw Error(`[touchdown] ${file}: expected one "${anchor}", got ${parts.length-1}`);
    code=parts.join(replacement);
  }
  if(file==='src/game/descent.js'){
    code="import { followLanding, finishLanding } from '../dev/touchdown.js';\n"+code;
    edit('this.continuous=this.survey||cut(11);',`this.continuous=this.survey||cut(11)||${on};`);
    edit('G.post.u.uFlash.value=.78;',`G.post.u.uFlash.value=${on}?(this.motion?.matches?0:.24):.78;`);
    edit('this.survey?.115:.32',`(this.survey||${on}) ? .115 : .32`);
    edit('this.survey?STOP+.06:12.55',`(this.survey||${on}) ? STOP+.06 : 12.55`);
    const hand='if(settle>0)G.walkCamera={pos:cam.position.clone(),rot:cam.quaternion.clone(),time:0};';
    edit(hand,`if((this.survey||${on})&&settle>0)followLanding(this,G,elapsed,settle);
        ${hand}`);
    edit('G.player.hidden=false;',`G.player.hidden=false;
    if(this.survey||${on})finishLanding(this,G);`);
  }
  if(file==='src/game/egress-motion.js'){
    const anchor='const local=root-movingStep;';
    edit(anchor,`${anchor}
  if(${on}&&!s.boarding&&walk===1){
    // Let the normal joint dampers take over while the boots are stationary.
    p.model.group.rotation.set(0,heading,0);
    p.model.anim(dt,{t,grounded:true,tool:'drill',aimPitch:s.view.pitch});
    return movingStep;
  }`);
  }
  if(file==='src/main.js'){
    const guard='G.walkCamera && !G.input?.locked';
    // first-person.mjs normally waits for the entire third-person pan. This
    // camera is already at the eye point when control becomes available.
    if(code.includes(guard))edit(guard,`${guard} && !G.walkCamera.landing`);
    edit('if(k===0||G.input.locked)G.walkCamera=null;',
      `if(k===0||(G.input.locked&&!hand.landing))G.walkCamera=null;`);
  }
  return code;
}
