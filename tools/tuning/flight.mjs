// Only the tuning server applies these edits. All flight modes call pilot().
export default function flight(file,code) {
  if(file!=='src/orbit/flight.mjs')return code;
  function replace(anchor,replacement,count=1) {
    const parts=code.split(anchor);
    if(parts.length-1!==count){
      throw new Error(`[lab flight] ${file}: expected ${count} matches for "${anchor}", got ${parts.length-1}`);
    }
    code=parts.join(replacement);
  }

  // Read the current profile each step, without touching the ship's base stats.
  replace('export function pilot(g,stats,keys,dt){',`const labScale=x=>Number.isFinite(x)?clamp(x,.4,2):1
export function pilot(g,stats,keys,dt){`);
  replace('const [vmax,acc,turn,stability]=stats,down=k=>+keys.has(k)',`const [vmax,acc,baseTurn,stability]=stats,down=k=>+keys.has(k)
 const lab=globalThis.__sfLab?.v
 const accel=labScale(lab?.accel),turn=baseTurn*labScale(lab?.turn)
 const inertia=labScale(lab?.inertia),boost=labScale(lab?.boost),brakeScale=labScale(lab?.brake)`);
  replace('(.72*acc+23)*(g.boost?2.28:1)','(.72*acc+23)*accel*(g.boost?2.28*boost:1)');
  replace('const side=dt*acc*authority','const side=dt*acc*accel*authority');
  replace('const stop=108+stability*.71','const stop=(108+stability*.71)*brakeScale');

  // Higher inertia lengthens both the rotation and velocity response times.
  // A pilot coasting straight ahead still conserves speed.
  replace('1-exp(-dt*response)','1-exp(-dt*response/inertia)',2);
  replace('1-exp(-dt*stability*.061),dt*(175+75*',
          '1-exp(-dt*stability*.061/inertia),dt/inertia*(175+75*');
  return code;
}
