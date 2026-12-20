// The lab can switch profiles while a flight is in progress.
const manual = 'globalThis.__sfLab?.v?.manual===true';

export default function pilotFlow(file, code) {
  function change(before, after) {
    const parts = code.split(before);
    if (parts.length !== 2) throw Error(`[lab pilot-flow] ${file}: expected one "${before}", got ${parts.length-1}`);
    code = parts.join(after);
  }

  if (file === 'src/orbit/lesson.js') {
    const free = "'W를 누른 채 A와 D로 피하세요. 손을 떼면 항로 방향으로 돌아옵니다. R로 다시 연습하고 Enter로 출격합니다.'";
    change(free, `${manual}?'드래그로 목표를 겨누고 W로 전진하세요. R로 다시 연습하고 Enter로 출격합니다.':${free}`);
    change('this.tip.textContent=tip;', `this.tip.textContent=${manual} && index===0
        ? '드래그로 기수를 돌리고 W로 게이트 두 개를 통과하세요.'
        : ${manual} && index===2 ? 'A/D 또는 드래그로 선회하고 다음 게이트를 통과하세요.' : tip;`);
    change("'A/D 선회 · G 정렬'", `(${manual}?'A/D 또는 드래그로 선회':'A/D 선회 · G 정렬')`);
    change("if(!this.moving&&!input.has('KeyW'))return;\n    this.moving=true;",
      `const direct=${manual}, waiting=!this.moving, beforeTime=g.time;
    if(waiting&&!direct&&!input.has('KeyW'))return;`);
    change('pilot(g,stats,input,dt);', `pilot(g,stats,input,dt);
    if(direct&&waiting&&g.speed===0){g.time=beforeTime;return;}
    this.moving=true;`);
    // A missed gate remains selectable. crossGate checks a swept crossing in
    // either direction, so a pilot can brake and turn back through the ring.
    change('if(g.p.z<=gate.position.z){', 'if(direct||g.p.z<=gate.position.z){');
    change('if(!passed)g.next++;', 'if(!passed&&!direct)g.next++;');
    change('if(end||g.p.distanceToSquared(', 'if(end||!direct&&g.p.distanceToSquared(');
  }

  if (file === 'src/orbit/approach.js') {
    // Entry and the first reflight both award up to three emergency kits.
    // Keep physical deflection, but don't start the crash sequence on a timer
    // before the pilot has collected them. Leave the impact report and
    // original falling/landing cinematic entirely to the approach simulation.
    change('const prev=g.p.clone();', `const direct=!g.mission&&${manual}, collecting=direct&&g.pass<3;
  if(collecting){
    g.protection=Math.max(g.protection,2*dt);
    if(g.lastGate||g.next!==g.pass||g.gates[g.next]?.visible===false){
      const open=g.gates.findIndex(gate=>gate.visible!==false);
      if(open>=0){g.next=open;g.lastGate=false;}
    }
  }
  const prev=g.p.clone();`);
    change('if (!g.contactEvent) shower(g,dt);', 'if (!g.contactEvent && !collecting) shower(g,dt);');
    change('if (!g.contactEvent && !g.lastGate) {',
      'if (!g.contactEvent && !g.lastGate && (!direct || collecting)) {');
    change('} else if (g.p.z<gate.position.z && !g.contactEvent) {',
      `  if(collecting&&g.pass===3){g.protection=0;g.release=g.time;}
    } else if (!direct && g.p.z<gate.position.z && !g.contactEvent) {`);
  }

  if (file === 'src/orbit/breakout.mjs') {
    // Only the real twentieth crossing can produce a win. Keep wreck/drift
    // failures, score, results and the call back to Rally.returnFromFlight.
    change('if(g.time+g.penalty>WINDOW)', `if(!(${manual})&&g.time+g.penalty>WINDOW)`);
    change('if(g.p.z<g.gates[g.next].position.z-135)',
      `if(!(${manual})&&g.p.z<g.gates[g.next].position.z-135)`);
  }
  return code;
}
