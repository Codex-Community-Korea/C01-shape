// Manual steering is opt-in. Keep the ship stats and the lab's live multipliers.
// Survey and escape own their launch clocks, orientation and explicit G aim.
const enabled='!g.mission && globalThis.__sfLab?.v?.manual===true';

export default function manual(file,code){
  function change(anchor,edit){
    const pieces=code.split(anchor);
    if(pieces.length!==2)throw Error(`[lab manual] ${file}: expected one "${anchor}", got ${pieces.length-1}`);
    code=pieces.join(edit);
  }

  // Allow rotation on the start line. The first actual movement starts the
  // clock and shield. Braking later in the race must not pause either.
  function launch(speed,call){
    change(speed,`if(${enabled}){g.v.set(0,0,0);g.speed=0;}else{${speed}}`);
    change(call,`const waiting=${enabled} && g.time===0 && g.speed===0;
  const launchShield=g.protection;
  ${call}
  if(waiting && g.speed===0){g.time=0;g.protection=launchShield;return;}`);
  }

  if(file==='src/orbit/flight.mjs'){
    change('if(!g.free)g.attitude.setFromUnitVectors(forward,',
           `if(!(${enabled})&&!g.free)g.attitude.setFromUnitVectors(forward,`);
    change('const course=g.assist&&!g.free',`const manualFlight=${enabled}
 const course=!manualFlight&&g.assist&&!g.free`);
    change("g.align=!!down('KeyG')","g.align=!manualFlight&&!!down('KeyG')");
    // Let the velocity respond to the pilot's stick while coasting. No
    // target position, course tangent or altitude enters this response.
    change('const dockSteering=g.free&&g.assist','const dockSteering=(manualFlight||g.free)&&g.assist');
  }
  if(file==='src/orbit/approach.js'){
    launch('g.v.copy(axis(g,0,0,-82)); g.speed = 82;', 'pilot(g,g.entryStats,keys,dt);');
    change('if(!g.brake&&!g.reverse&&!g.flip&&g.speed<72)',
           `if(!(${enabled})&&!g.brake&&!g.reverse&&!g.flip&&g.speed<72)`);
  }
  if(file==='src/orbit/breakout.mjs'){
    launch('g.v.copy(axis(g,0,0,-72));g.speed=72;', 'pilot(g,g.stats,keys,dt);');
  }
  if(file==='src/orbit/main.js'){
    change('if(!g.free)g.attitude.setFromUnitVectors(V(0,0,-1),',
           `if(!(${enabled})&&!g.free)g.attitude.setFromUnitVectors(V(0,0,-1),`);
  }
  return code;
}
