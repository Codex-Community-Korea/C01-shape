// I and L retain their guided projectiles even when K uses a beam or spread.
// All three triggers share a magazine, launch timer and kill credit.
const enabled = '!g.mission && globalThis.__sfLab?.v?.weapons===true && g.trial && !g.trial.stock && !g.story && !g.free';

export default function flightWeapons(file,code){
  function edit(anchor,replacement){
    const pieces=code.split(anchor);
    if(pieces.length!==2)throw Error(`[lab flight weapons] ${file}: expected one "${anchor}", got ${pieces.length-1}`);
    code=pieces.join(replacement);
  }

  if(file==='src/orbit/breakout.mjs'){
    edit('function selectRock(g,weapon,hits){',"function selectRock(g,weapon,hits,trigger='KeyK'){");
    // I accepts a rock if the nose ray intersects its existing hit volume.
    // L waits for the actual collision predictor, even if other rocks are near.
    edit('const weight=offset*3+z-(g.threat?.m===m?1000:0);',`if(trigger==='KeyL' && m!==g.threat?.m)continue;
    if(trigger==='KeyI' && offset>m.rad+8)continue;
    const weight=trigger==='KeyI'?z:offset*3+z-(g.threat?.m===m?1000:0);`);
    edit("if(keys.has('KeyK') && !g.launchCd && g.ammo){",`const trigger=keys.has('KeyK')?'KeyK':${enabled}
    ?(keys.has('KeyL')?'KeyL':keys.has('KeyI')?'KeyI':null):null;
  if(trigger && !g.launchCd && g.ammo){`);
    edit('const weapon=weaponFor(g);',"const weapon=trigger==='KeyK'?weaponFor(g):'missile';");
    edit('const m=selectRock(g,weapon,hits);','const m=selectRock(g,weapon,hits,trigger);');
  }
  if(file==='src/orbit/race-view.js'){
    edit("fireKey+'C　시점",`fireKey+(g.ammo&&${enabled}?'L 길게 충돌 경고 시 요격　 I 기수 정면만<br>':'')+'C　시점`);
    edit("const hotkeys=g.ammo?' [K]':'';",`const hotkeys=g.ammo?(${enabled} && w>=716?
      (kit?' [K] L/I':'　K 유도 · L 경고 · I 정면'):' [K]'):'';`);
  }
  return code;
}
