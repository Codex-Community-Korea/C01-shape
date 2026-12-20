export default function engineFx(file,code){
  if(file!=='src/orbit/main.js')return code;
  // flyCam and instrument have written the unmodified values for this frame.
  // Run before the HUD and before the launch return so A can restore immediately.
  const anchor='ctx.clearRect(0,0,W,H)';
  const parts=code.split(anchor);
  if(parts.length!==2)throw Error(`[engine fx] ${file}: expected one "${anchor}", got ${parts.length-1}`);
  return "import { engineFx } from '../dev/engine-fx.js';\n"+parts.join(`${anchor}
 engineFx(g,flames,jets[ix],camera,ctx,W,H,reduced.matches||G.filmMode)`);
}
