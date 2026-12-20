export default function demoRover(file,code){
  function edit(anchor,after){
    const parts=code.split(anchor);
    if(parts.length!==2)throw Error(`[demo rover] ${file}: expected one "${anchor}", got ${parts.length-1}`);
    code=parts.join(after);
  }
  if(file==='src/render/rover.js'){
    code="import { fitRover } from '../dev/demo-rover.js';\n"+code;
    edit('return { group,body,wheels,cargo,beam,shadow };',
      'return fitRover({ group,body,wheels,cargo,beam,shadow },{hull,amber,glass,dark,cyan,white});');
  }
  if(file==='src/game/expedition.js'){
    const pose='poseSuspension(G.world,this,dt);';
    edit(pose,pose+'\n    this.model.demoPose?.(this,dt);');
  }
  return code;
}
