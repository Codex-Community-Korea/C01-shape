import * as T from 'three';
import jets from './engines.json' with { type: 'json' };
import { MODULES } from './breakout.mjs';
import { kiteReadout } from './kite-effects.js';
import { jetColors, plume } from './exhaust.js';

// Use the same nozzle-space gas as powered flight. The cover renders straight
// to the screen without bloom, so add a faint, progressively finer afterglow.
function arrivalJets(ship,ix){
  const exhaust=new T.Group();exhaust.name='Arrival exhaust';ship.add(exhaust);
  const pixels=new Uint8Array(32*32*4).fill(255);
  for(let i=0;i<32*32;i++){
    const x=(i%32-15.5)/15.5,y=(Math.floor(i/32)-15.5)/15.5;
    pixels[i*4+3]=255*Math.max(0,1-x*x-y*y)**4;
  }
  const map=new T.DataTexture(pixels,32,32);
  map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;
  const tint=new T.Color(jetColors[ix]).lerp(new T.Color(0x85dcff),ix===0?.59:.19);
  // Fraction of jet length, diameter in nozzle radii, intensity.
  const glow=[[.045,3.65,.40],[.31,2.12,.21],[.55,1.36,.12],[.77,.82,.052]].map(([at,size,gain])=>({
    at,size,gain,material:new T.SpriteMaterial({map,color:tint,blending:T.AdditiveBlending,
      transparent:true,depthWrite:false,toneMapped:false})
  }));
  const engines=jets[ix].map(([x,y,z,r],i)=>{
    const jet=new T.Group();jet.position.set(x,y,z);exhaust.add(jet);
    const ring=ix===2&&Math.abs(x)>1;
    plume(jet,r,tint,ring);
    const gas=jet.children[0];
    // OFFSET has one oversized bell. Limit the burn length in hull space
    // so its broad jet also clears the rail camera during the close pass.
    gas.scale.z=Math.min(gas.scale.z,5.4);
    for(const {at,size,material} of glow){
      if(ring&&at<.3)continue;
      const light=new T.Sprite(material);
      light.position.z=gas.scale.z*at;
      light.scale.setScalar(size*r);jet.add(light);
    }
    return {jet,gas,drive:jet.userData.drive,phase:i*2.39996};
  });
  return {
    draw(t,turn){
      for(const {jet,drive,phase} of engines){
        const ripple=.021*Math.sin(t*18+phase)+.014*Math.sin(t*29-phase);
        jet.scale.z=(.36+.41*(1-turn)**2.4)*(1+ripple);
        drive.clock.value=t+phase;
        drive.power.value=.51-.35*turn+ripple;
      }
      for(const {material,gain} of glow)material.opacity=gain*(1-.35*turn);
    },
    dispose(){
      exhaust.removeFromParent();
      for(const {gas} of engines){gas.geometry.dispose();gas.material.dispose();}
      for(const {material} of glow)material.dispose();
      map.dispose();
    }
  };
}

// The winner keeps the selected rig and its installed equipment. The camera
// overtakes the ship, then settles into a steady tracking shot.
export function orbitPass(scene,sky,ship,ix,still){
  const smooth=T.MathUtils.smoothstep;
  const exhaust=arrivalJets(ship,ix);
  const particles=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array(6*90),3).setUsage(T.DynamicDrawUsage);
  particles.setAttribute('position',pos);
  const streaks=new T.LineSegments(particles,new T.LineBasicMaterial({
    color:0x9fdfff,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }));
  streaks.frustumCulled=false;scene.add(streaks);
  return {
    draw(t,aspect,d){
      const age=still?6:t,turn=smooth(age,.35,4.8),climb=smooth(age,0,2.95);
      const tall=aspect<1.05;
      // Pan the whole celestial shell to retain the common lighting and moons.
      sky.rotation.set(.18*(1-climb)-.13*turn,.25*(1-turn)+.026*turn,.12*turn);
      const depth=d*(1.17-.28*Math.sin(Math.PI*turn)-.055*turn);
      // Leave room for the nozzles as they rotate into profile.
      const x=(tall?.03:.146)-.056*smooth(age,.4,2.8)-.025*Math.sin(Math.PI*turn);
      ship.position.set(depth*aspect*(x+.026*(1-climb)),depth*((tall?.17:.035)-.15*(1-climb)+.01*Math.sin(t*.55)),-depth);
      ship.rotation.set(.25+.15*(1-climb)+.045*Math.sin(t*.47),
        -.29+turn*1.28+.082*Math.sin(t*.4),-.39+.91*turn+.07*Math.sin(t*.5),'YXZ');
      exhaust.draw(age,turn);
      streaks.visible=!still&&turn<1;
      if(!streaks.visible)return;
      streaks.material.opacity=.55*(1-turn);
      for(let i=0;i<90;i++){
        const angle=i*2.39996,rad=3+(i%11)*.87;
        const x=rad*Math.sin(angle),y=rad*Math.cos(angle);
        const z=-45+((i*13.7+t*24)%45);
        pos.setXYZ(2*i,x,y,z);
        pos.setXYZ(2*i+1,x,y,z+1.72*(1-turn));
      }
      pos.needsUpdate=true;
    },
    dispose(){
      exhaust.dispose();
      streaks.removeFromParent();particles.dispose();streaks.material.dispose();
    }
  };
}

export function flightLog(root,rally,report){
  const result=root.querySelector('.ending.finish .result');
  if(!result||!rally?.last)return;
  // The orbit camera skips the ground HUD update until the player returns.
  root.querySelector('.clicktoplay')?.classList.add('hidden');
  const summary=result.querySelector('.lap + p');
  const previous=report?.previousRecord;
  const expedition=Number.isFinite(report?.surveySignals);
  if(expedition){
    const tag=result.querySelector('.etag');
    if(tag)tag.textContent=tag.textContent.replace('TROJAN',previous===null?'지구 궤도':'화성 궤도');
    const heading=result.querySelector('.etitle');
    if(previous===null&&heading)heading.textContent='지구 귀환';
    // In expedition mode distance advances the course. Crossing the center
    // is a separate precision result, unrelated to the initial survey.
    const rows=result.querySelectorAll('dl > div');
    if(rows.length===4){
      rows[0].querySelector('dt').textContent='회수한 위성 신호';
      rows[0].querySelector('dd').textContent=report.surveySignals+'건';
      rows[1].querySelector('dt').textContent='잔해 요격';
      rows[3].querySelector('dt').textContent='항로 중심 통과';
      rows[3].querySelector('dd').textContent=(rally.last.aligned||0)+' / '+rally.last.gates;
    }
  }
  if(summary&&previous===null)summary.textContent='첫 완주';
  if(summary&&Number.isFinite(previous)){
    if(rally.last.score<previous)summary.textContent='개인 신기록';
    else if(rally.last.score===previous)summary.textContent='개인 최고 기록과 동률';
  }
  const log=document.createElement('section');
  log.className='orbit-log';
  const style=document.createElement('style');
  style.textContent=`
    .ending.finish .orbit-log {position:absolute;right:5vw;bottom:7vh;width:min(37vw,440px);
      padding:14px 18px;background:linear-gradient(100deg,#10141bec,#10141bae);
      border-left:2px solid var(--k-amber);text-align:left;color:var(--k-bone);line-height:1.55;font-size:14px;
      font-variant-numeric:tabular-nums}
    .orbit-log strong {display:block;color:var(--k-lumi);letter-spacing:.05em;margin-bottom:6px}
    .orbit-log .fit {display:grid;grid-template-columns:1fr 1fr;margin-top:10px;gap:4px 12px}
    .orbit-log .fit span {display:flex;justify-content:space-between;gap:4px;word-break:keep-all;
      border-top:1px solid #abcdef42;padding-top:5px;font-size:13px}
    .orbit-log .fit b {color:var(--k-amber);white-space:nowrap}
    @media(prefers-reduced-motion:reduce){.ending.finish{animation:none}}
    @media(max-width:880px),(max-height:560px){
      .ending.finish .orbit-log {position:static;margin-top:18px;width:100%;padding:10px 12px;font-size:13px}
      .orbit-log .fit span {font-size:12px}
    }`;
  log.append(style);
  const append=(parent,tag,value)=>{
    const node=document.createElement(tag);node.textContent=value;parent.append(node);return node;
  };
  append(log,'strong','비행 기록　/　'+rally.tries+'번째 출격');
  if(Number.isFinite(report?.time)){
    const penalty=Math.max(0,rally.last.score-report.time);
    append(log,'div','비행 '+report.time.toFixed(2)+'초　·　가산 '+penalty.toFixed(2)+'초');
  }
  const split=rally.last.score-rally.record;
  if(Number.isFinite(split)&&split>0){
    const gap=split<.01?'0.01초 미만':split.toFixed(2)+'초';
    append(log,'div','개인 최고 기록보다 '+gap+' 늦게 도착');
  }
  const kit=kiteReadout({trial:rally,shipIndex:report?.shipIndex});
  const fit=append(log,'div','');fit.className='fit';
  for(const {id,name} of MODULES){
    const level=rally.levels[id];
    const equipment=id==='salvo'?kit?.weapon:id==='guard'?kit?.barrier:null;
    const label=level?equipment?.name||name:id==='guard'?'방어막':id==='salvo'?'무기':name;
    const bare=id==='salvo'||id==='guard'?'없음':'기본';
    append(append(fit,'span',label),'b',level?'Lv. '+level:bare);
  }
  result.append(log);
}
