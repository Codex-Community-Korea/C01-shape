// Reuse the hull's nozzle pivots, volumetric gas, glow textures and cockpit
// light. No extra light sources, custom GLSL, particle pool or timers.
import * as T from 'three';
import { jetColors } from '../orbit/exhaust.js';

const drives=new WeakMap();
const colors=jetColors.map(c=>new T.Color(c));
const whiteHot=new T.Color(0xe5faff),ice=new T.Color(0x7beaff);
const nozzle=new T.Vector3(),eye=new T.Vector3(),axis=new T.Vector3();
const saturate=x=>Math.min(1,Math.max(0,x));

function prepare(tail,r){
  const u=tail.userData.drive;
  const gas=tail.children.find(o=>o.material?.uniforms===u);
  const [halo,core]=tail.children.filter(o=>o.isSprite);
  // PHASE's outboard exhaust is a hollow annulus, centred at 0.69 of
  // the original plume width. The other engines have a single throat.
  const radius=u.annular.value ? .69*gas.scale.x : .76*r;
  const rim=new T.Mesh(new T.TorusGeometry(radius,.052*r,6,40),
    new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
  rim.name='lab-nozzle';
  tail.add(rim);
  const fx={rim,gas,halo,core,tint:u.tint.value.clone(),flare:halo.material.color.clone(),
    spark:core.material.color.clone(),width:halo.scale.x};
  drives.set(tail,fx);
  return fx;
}

function restore(tail,fx){
  fx.rim.visible=false;
  tail.userData.drive.tint.value.copy(fx.tint);
  fx.halo.material.color.copy(fx.flare);
  fx.core.material.color.copy(fx.spark);
  fx.halo.scale.setScalar(fx.width);
}

function cockpit(g,ctx,w,h,burn,boost){
  // instrument() owns the red damage signal and resets this lamp each frame.
  if(g.hit>.15||burn<.005)return;
  const lamp=g.panel.lamp;
  lamp.color.lerp(colors[g.shipIndex],.52*burn).lerp(ice,.46*boost);
  lamp.intensity+=burn*(.041+.064*boost);
  const speed=saturate((g.speed-46)/274);
  if(speed<=0||g.minimal)return;
  // Only the side windows receive passing streaks. The centre, alert area
  // and instrument panels stay clear. Time comes from the flight simulation.
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  ctx.lineWidth=Math.max(1,Math.min(2,h/670));
  ctx.strokeStyle=boost>.4?'#c3faff':'#78c8ff';
  const opacity=burn*speed*(.24+.41*boost);
  for(let i=0;i<18;i++){
    const side=i%2?1:-1;
    const phase=(g.time*(1.85+.11*(i%5))+i*.618034)%1;
    const y=((i*13%19)/18-.5)*.4;
    const reach=.365+.18*phase,span=(.018+.059*boost)*speed;
    ctx.globalAlpha=opacity*Math.sin(Math.PI*phase);
    ctx.beginPath();
    ctx.moveTo(w*(.5+side*reach),h*(.48+y*reach*2));
    ctx.lineTo(w*(.5+side*(reach+span)),h*(.48+y*(reach+span)*2));
    ctx.stroke();
  }
  ctx.restore();
}

export function engineFx(g,flames,jets,camera,ctx,w,h,quiet){
  const active=globalThis.__sfLab?.v?.effects===true && !quiet && g.state==='run' &&
    !g.sortie?.active && !g.wreck && !g.impact && !g.result && !g.docked && g.shot!==3;
  if(!active||g.cockpit){
    for(const tail of flames){
      const fx=drives.get(tail);
      if(fx?.rim.visible)restore(tail,fx);
    }
    if(!active)return;
  }
  // Both quantities are already smoothed and recorded by the flight engine.
  // Deceleration leaves a short thermal glow even as the column contracts.
  const throttle=saturate(g.power)*(g.precision?.1:1);
  const burn=throttle*saturate(g.engineOutput);
  const rushing=g.boost||(g.sling>0&&g.thrust>0);
  const boost=saturate((rushing ? .6 : 0)+.4*g.fx.power);
  if(g.cockpit)return cockpit(g,ctx,w,h,burn,boost);
  const ignition=g.thrust>0?4*throttle*(1-throttle):0;
  camera.getWorldPosition(eye);
  for(let i=0;i<flames.length;i++){
    const tail=flames[i];
    let fx=drives.get(tail);
    // Stock visibility includes wing loss, disabled engines and shutdown.
    if(!tail.visible){
      if(fx?.rim.visible)restore(tail,fx);
      continue;
    }
    const r=jets[i][3];
    fx??=prepare(tail,r);
    const {rim,gas,halo,core,tint,flare,spark,width}=fx;
    const drive=tail.userData.drive;
    const power=saturate(drive.power.value*(g.precision?.1:1));
    const heat=Math.sqrt(power);
    // flyCam rewrites the tail scale and drive power every frame. Cap the
    // back-facing gas volume before the chase camera, including OFFSET's bell.
    tail.getWorldPosition(nozzle);
    nozzle.subVectors(eye,nozzle);
    const axial=nozzle.dot(axis.setFromMatrixColumn(tail.matrixWorld,2).normalize());
    const inside=axial>0 && nozzle.lengthSq()-axial*axial<2*(gas.scale.x*tail.scale.x)**2;
    const clearance=inside?axial:nozzle.length();
    const length=gas.scale.z*tail.scale.z*(1.18+.56*boost+.2*ignition)*(g.precision?.14:1);
    const maxLength=clearance*(.58+.25*boost);
    tail.scale.z=Math.max(.002,Math.min(length,maxLength)/gas.scale.z);
    drive.power.value=power*(1.16+.43*boost+.34*ignition);
    drive.tint.value.copy(tint).lerp(ice,.14*boost).lerp(whiteHot,.15*ignition);
    halo.scale.setScalar(width*(.78+.33*heat+.34*boost+.25*ignition));
    halo.material.color.copy(flare).multiplyScalar(heat*(1.22+.53*boost+.55*ignition));
    core.material.color.copy(spark).multiplyScalar(heat*(.86+.37*boost+.54*ignition));
    rim.visible=true;
    rim.position.z=.17*r/tail.scale.z;
    rim.scale.z=1/tail.scale.z;
    rim.material.color.copy(tint).lerp(whiteHot,.21+.28*boost+.26*ignition).multiplyScalar(3.2);
    rim.material.opacity=heat;
  }
}
