// Only the lab's Vite transform calls this module. Read the sliders per frame.
function slider(key,low,high,fallback=1) {
  const value=`globalThis.__sfLab?.v?.${key}`;
  return `(Number.isFinite(${value})?Math.max(${low},Math.min(${high},${value})):${fallback})`;
}
const shake=slider('shake',0,2);
const settings=`const labDistance=${slider('distance',.5,2)},labFov=${slider('fov',-20,25,0)},
      labShake=${shake},labFollow=${slider('follow',.4,2)}`;

// Walking and driving share one lens. Remember its unmodified FOV and recognize
// an external lens reset, e.g. when a checkpoint or landing hands back control.
function groundLens(cam) {
  return `{
      const lens=${cam},last=lens.userData.sfLabLens;
      const base=last?.out===lens.fov?last.base:lens.fov;
      const out=base+labFov;
      if(lens.fov!==out){
        lens.userData.sfLabLens={base,out};
        lens.fov=out;
        lens.updateProjectionMatrix();
      }
    }`;
}

export default function camera(file, code) {
  function edit(anchor, replacement) {
    const pieces=code.split(anchor);
    if(pieces.length!==2)throw new Error(`[lab camera] ${file}: expected one "${anchor}", got ${pieces.length-1}`);
    code=pieces.join(replacement);
  }
  switch(file) {
    case 'src/game/player.js':
      // The camera boom is scaled before the shoulder, wall and ceiling sweeps.
      edit('const dist = this.camMode === 0 ? 5.2 : this.camMode === 1 ? 9.5 : 0;',
        `${settings};
    ${groundLens('cam')}
    const dist = (this.camMode === 0 ? 5.2 : this.camMode === 1 ? 9.5 : 0)*labDistance;`);
      edit('damp(this.camDist, dist, 8, dt)','damp(this.camDist, dist, 8*labFollow, dt)');
      edit('damp(this.pivotY, this.p.y, 14, dt)','damp(this.pivotY, this.p.y, 14*labFollow, dt)');
      edit('damp(this.camD, d, 5, dt)','damp(this.camD, d, 5*labFollow, dt)');
      edit('rise > (this.camRise || 0) ? 10 : 4, dt','(rise > (this.camRise || 0) ? 10 : 4)*labFollow, dt');
      edit('this.pivotY + 1.62 - this.camDip','this.pivotY + 1.62 - this.camDip*labShake');
      // Keep the three original random samples even at zero shake. Sweep the
      // amplified offset so a large kick cannot jump through a thin obstacle.
      edit('if (sh > 0) pos.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(sh * 0.35));',
        `if (sh > 0) {
      const kick=new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(sh*.35*labShake);
      if(labShake>1){
        const length=kick.length();
        kick.normalize().multiplyScalar(sweepCamera(G.world,pos,kick,length));
      }
      pos.add(kick);
    }`);
      break;
    case 'src/game/rover-camera.js':
      // Cast both the current and predictive rays at the requested distance.
      // The hard limit from the current ray always wins over follow smoothing.
      edit('const safe=sweepCamera(world,pivot,back,boom);',
        `${settings};
    ${groundLens('camera')}
    const labBoom=boom*labDistance;
    const safe=sweepCamera(world,pivot,back,labBoom);`);
      edit('sweepCamera(world,next,look,boom)','sweepCamera(world,next,look,labBoom)');
      edit('target<this.distance?17:5,dt','(target<this.distance?17:5)*labFollow,dt');
      break;
    case 'src/orbit/cinema.js':
      // Keep the chase offset in ship space. Filtering the world position would
      // push the camera into the hull under braking and across teleports.
      edit('f.power=damp(f.power,rushing?1:0,rushing?6:3.5,dt)',
        `${settings}
 const startHeat=f.power
 f.power=damp(f.power,rushing?1:0,rushing?6:3.5,dt)`);
      edit('const pos=camera.position.copy(p)',`const pos=camera.position.copy(p)
 const reset=f.labTime==null||t<f.labTime||cp!==f.labCP||g.impact||g.wreck||g.shot
 const zoom=labFollow===1?f.power:damp(reset?startHeat:f.labZoom,rushing?1:0,(rushing?6:3.5)*labFollow,dt)
 // pilot() already damps steering at 7/s. Recover its target for the camera
 // only, so a faster setting can respond sooner without changing flight.
 let steer=g.steer
 if(!reset&&labFollow!==1){
   const target=dt>0?f.labInput+(g.steer-f.labInput)/(-Math.expm1(-7*dt)):f.labSteer
   steer=damp(f.labSteer,T.MathUtils.clamp(target,-1.27,1.27),7*labFollow,dt)
 }
 f.labTime=t;f.labCP=cp;f.labInput=g.steer;f.labSteer=steer;f.labZoom=zoom`);
      edit('g.plume*.048)*h','g.plume*.048)*h*labShake');
      edit('(cp?1.03:2.76+heat*.33)+bounce','(cp?1.03:(2.76+zoom*.33)*labDistance)+bounce');
      edit('cp?.55:-11.54-drift*.81-heat*.98','cp?.55:(-11.54-drift*.81-zoom*.98)*labDistance');
      edit('xaxis,-g.steer*.48','xaxis,-steer*.48*labDistance');
      edit('yaxis,g.rates.x*.24','yaxis,g.rates.x*.24*labDistance');
      edit('.008*g.hit*sin(t*76)','.008*g.hit*sin(t*76)*labShake');
      edit('.005*g.hit*cos(t*71)','.005*g.hit*cos(t*71)*labShake');
      edit('(cp?67:54)+drift*5+heat*4.8','(cp?67:54)+drift*5+zoom*4.8+labFov');
      break;
    case 'src/orbit/contact.js':
      edit('const amount=cp?.65:1',`const amount=(cp?.65:1)*${shake}`);
      edit('pilot.position.z+=.033*z*recoil;pilot.position.x-=.028*x*recoil',
        `pilot.position.z+=.033*z*recoil*${shake};pilot.position.x-=.028*x*recoil*${shake}`);
      break;
    case 'src/orbit/race-distress.js':
      // Preserve the static list from a missing wing. Scale only vibration.
      edit('engine*(1-g.engineOutput)*power',`engine*(1-g.engineOutput)*power*${shake}`);
      edit('.009*sin(t*15)',`.009*sin(t*15)*${shake}`);
      break;
    case 'src/orbit/main.js':
      edit('camera.translateY(kick*(.009*sin(phase*43)+.005*sin(phase*72)))',
        `camera.translateY(kick*(.009*sin(phase*43)+.005*sin(phase*72))*${shake})`);
      break;
  }
  return code;
}
