// Only the demo entry preloads the flight hulls. Entity creation stays synchronous.
export default function demoPod(file, code) {
  function swap(anchor, replacement) {
    const parts=code.split(anchor);
    if(parts.length!==2)throw Error(`[demo-pod] ${file}: expected 1 match, got ${parts.length-1} for ${anchor}`);
    code=parts.join(replacement);
  }
  if(file==='src/render/models.js') {
    code=`const labPod=globalThis.__sfLab?.demo===true
  ? (await import('../dev/demo-pod.js')).createDemoPod : null;
`+code;
    for(const [name,cargo] of [['createDropPodModel',false],['createSupplyCrateModel',true]]) {
      const anchor='export function '+name+'() {';
      swap(anchor,anchor+`
  if(labPod && globalThis.__sfLab?.demo===true){
    const index=Number(globalThis.__sfLab.ship);
    if(index===0||index===5)return labPod(index,${cargo});
  }`);
    }
  }
  if(file==='src/game/entities.js') {
    // Passenger craft share the production deck and hatch sequence.
    const update='c.m.update && c.m.update(dt, { t: G.t, dt });';
    swap(update,`if(c.m.group.userData.demoPod)c.m.update(dt,{t:G.t,dt,fire:c.landed?0:1});
      else ${update}`);
  }
  return code;
}
