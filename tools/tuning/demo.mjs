// KITE 01 is the only playable demo hull. Preserve real fleet ids in the
// regular build, save data and historical releases.
const demo = 'globalThis.__sfLab?.demo===true'

export default function demoFleet(file, code) {
  function replace(anchor, replacement) {
    const parts = code.split(anchor)
    if (parts.length !== 2) throw Error('[lab demo] 연결부 확인 필요 ' + file + ' ' + anchor)
    code = parts.join(replacement)
  }
  function after(anchor, body) { replace(anchor, anchor + body) }

  if (file === 'src/game/recovery.js') {
    // Title preparation also loads a hull, before the hangar exists.
    replace('  const ix = report?.shipIndex ?? 1;',
      `  const ix = ${demo} ? 0 : report?.shipIndex ?? 1;
  if (${demo} && report && report.shipIndex !== ix) {
    report = {...report, shipIndex:ix};
    transferred = null;
  }`)
  }
  if (file === 'src/orbit/main.js') {
    replace('let ix=save.pick??1,tab=0', `let ix=${demo}?0:save.pick??1,tab=0`)
    after(' ix=(idx+6)%6;tab=v',
      `\n const kiteOnly=${demo}
 if(kiteOnly){
  ix=0
  const lab=globalThis.__sfLab
  if(lab.ship!==ix){lab.ship=ix;lab.syncStage?.()}
 }`)
    // A direct restart can reuse the displayed KITE. It still needs a flight scene.
    replace('if(!live && ship && world===token', 'if(!fly && !live && ship && world===token')
    // Ignore A/D and arrows without reloading the active rig.
    after('function select(i){', `if(${demo})return;`)
    replace('if(!rack.childElementCount){', `const fleet=kiteOnly?ships.slice(0,1):ships
 if(rack.childElementCount!==fleet.length){`)
    replace('rack.innerHTML=ships.map(([n],i)=>','rack.innerHTML=fleet.map(([n],i)=>')
    replace('ships.forEach(([,number,,,,,price],i)=>','fleet.forEach(([,number,,,,,price],i)=>')
    after(' if(mods.fleet)reviewFleet(root,ships,ix,story?approachSpec:undefined)',
      `\n rack.style.gridTemplateColumns=kiteOnly?'minmax(0,clamp(150px,18vw,280px))':''
 rack.style.justifyContent=kiteOnly?'center':''
 for(const key of ['left','right','reset','buy'])el(key).hidden=kiteOnly
 const salesHint=el('collection').nextElementSibling
 if(salesHint)salesHint.hidden=kiteOnly
 if(kiteOnly){
  el('stepLabel').textContent=story?'비행 준비':'비행 훈련'
  el('collection').textContent='KITE 01　·　본편에서 기체 6종 선택 가능'
 }`)
    replace('trial=setup;story=setup.stock;ix=index;tab=0',
      `trial=setup;story=setup.stock;ix=${demo}?0:index;tab=0`)
    replace('const leadId=chosen===3?1:3',
      `const leadId=${demo}?0:chosen===3?1:3`)
  }
  if (file === 'src/orbit/fleet-review.js') {
    replace("previous == null ? '다른 기체를 골라 비교'",
      `${demo} ? 'KITE 01' : previous == null ? '다른 기체를 골라 비교'`)
  }
  if (file === 'src/ui/test-deck.js') {
    replace('  const ship = /^[0-5]$/.test(index) ? Number(index) : 1;',
      `  const ship = ${demo} ? 0
    : /^[0-5]$/.test(index) ? Number(index) : 1;`)
    replace('ships.map((s, i) => `<label>',
      'ships.map((s, i) => '+demo+'&&i!==0 ? "" : `<label>')
    replace('  document.body.append(dialog);',
      `  if (${demo}) {
    const grid = dialog.querySelector('.testShips');
    grid.style.gridTemplateColumns = 'minmax(0,180px)';
    dialog.querySelector('legend').textContent = 'KITE 01 · 본편에서 기체 6종 선택 가능';
    grid.style.justifyContent = 'center';
  }
  document.body.append(dialog);`)
    replace('    const selected = current?.ship ?? G.flight?.shipIndex ?? 1;',
      `    const selected = ${demo} ? 0
      : current?.ship ?? G.flight?.shipIndex ?? 1;`)
    after('  async function run(target) {',
      `\n    if (${demo}) target = {...target, ship:0};`)
    replace("    url.searchParams.set('ship', target.ship);",
      `    url.searchParams.set('ship', ${demo} ? 0 : target.ship);`)
  }
  return code
}
