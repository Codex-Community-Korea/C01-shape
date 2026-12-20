// The cockpit sequence drives the same articulated suit as gameplay.
// World anchors stay still while the pelvis travels over a hand or a boot.
// Angles use radians. Local +Z is the astronaut's forward direction.
import { Vector3 } from 'three';
import { clamp, lerp, smooth } from '../core/constants.js';

export const ease=(t,a,b)=>smooth(clamp((t-a)/(b-a),0,1));
const pulse=(t,a,b,c)=>ease(t,a,b)*(1-ease(t,b,c));
const v=(...p)=>new Vector3(...p);
const sole=.121;
const stand=.936;
const hipDrop=.018;
const thigh=.405,shin=.392;

function bend(u,v,d) {
  return Math.acos(clamp((d*d-u*u-v*v)/(2*u*v),-1,1));
}

// Foot placement on a tread is solved from ankle to hip. Limit pelvic height
// when the legs straddle a step, rather than stretching a leg to fill the gap.
function legs(joints,feet,desired) {
  const {hips,legs}=joints;
  const height=feet.reduce((h,{z,y})=>Math.min(h,
    y+hipDrop+sole+Math.sqrt(Math.max(.01,(thigh+shin-.002)**2-z*z))),desired);
  hips.position.y=height;
  hips.rotation.set(0,0,0);
  for(let i=0;i<2;i++) {
    const {leg,shin:lower,foot}=legs[i], {y,z,toe=0}=feet[i];
    const down=height-hipDrop-y-sole;
    const knee=bend(thigh,shin,Math.hypot(z,down));
    const swing=Math.atan2(-z,down)-Math.atan2(shin*Math.sin(knee),thigh+shin*Math.cos(knee));
    leg.rotation.set(swing,0,0);
    lower.rotation.set(knee,0,0);
    foot.rotation.set(-swing-knee+toe,0,0);
  }
  return height;
}

// Solve the gloves against the coaming in the torso frame, then blend back
// to free swing. The elbow folds in the opposite direction from the knee.
function brace(link,target,mix) {
  const {arm,forearm}=link;
  const d=arm.parent.worldToLocal(target.clone()).sub(arm.position);
  const elbow=-bend(.277,.295,d.length());
  const shoulder=Math.atan2(-d.z,-d.y)-Math.atan2(.295*Math.sin(elbow),.277+.295*Math.cos(elbow));
  const out=Math.atan2(d.x,Math.max(.06,-d.y));
  arm.rotation.x=lerp(arm.rotation.x,shoulder,mix);
  arm.rotation.z=lerp(arm.rotation.z,clamp(out,-.66,.66),mix);
  forearm.rotation.x=lerp(forearm.rotation.x,elbow,mix);
}

export function suitPose(p,dt,t,pose) {
  const {group,parts:P,joints}=p.model;
  const {feet,hip,tilt,twist=0,look=0,nod=0,swing=0,spread=0,reach=0,braces,tool=0}=pose;
  // Keep the scarf, visor, lights and tool grip in their usual animation.
  p.model.anim(dt,{t,grounded:true,jet:pose.jet,helmetOff:false,tool:tool>0?'drill':undefined});
  P.drill.visible=tool>0;
  P.blaster.visible=false;
  P.drill.scale.setScalar(Math.max(.001,tool));
  const h=legs(joints,feet,hip);
  P.torso.position.y=h;
  P.torso.rotation.set(tilt,twist,-.08*swing);
  P.head.rotation.set(-tilt*.67+nod,look,.055*swing);
  group.updateWorldMatrix(true,false);
  for(const link of joints.arms) {
    const {arm,forearm,side}=link;
    arm.rotation.set(-.12-side*swing*.54+reach,0,side*(.105+spread));
    forearm.rotation.set(-.24-Math.abs(swing)*.17-spread*.37,0,0);
    if(braces)brace(link,braces.target(side),braces.mix(side));
  }
}

export function climbPose(p,t,dt,s) {
  const {exit,deck,edge}=s;
  const group=p.model.group;
  const swivel=ease(t,.55,1.76);
  const lift=ease(t,1.18,2.14);
  const forward=ease(t,1.43,2.67);
  const rise=ease(t,2.24,3.02);
  const dip=pulse(t,2.95,3.34,s.off);
  const plant=ease(t,2.59,3.43);
  const push=ease(t,3.33,s.off);
  const stepZ=deck.z-.32;
  // Keep the leading boot against its tread as weight shifts onto it.
  const z=lerp(exit.z,stepZ,forward)+.26*plant+.21*push;
  const x=lerp(exit.x,deck.x,ease(t,1.12,2.39))-.08*Math.sin(Math.PI*forward);
  const y=lerp(exit.y-1.34,deck.y,lift);
  group.position.set(x,y,z);
  group.rotation.set(0,-1.52*(1-swivel)+s.yaw*rise,0);
  const feet=[-1,1].map(side=>{
    const lead=side===1;
    const up=ease(t,lead?1.32:1.84,lead?2.14:2.64);
    const step=lead?0:pulse(t,2.54,2.94,3.25);
    const travel=lead ? stepZ+.16 : stepZ-.14+.57*ease(t,2.54,3.25);
    return {z:lerp(.28,Math.min(.59,travel-z),up),y:.10*(1-up)+.18*Math.sin(up*Math.PI)+.126*step,
      toe:-.2*(1-up)+.18*step+.28*push};
  });
  const hands=pulse(t,.65,1.35,2.69);
  const lean=ease(t,.75,1.44)*(1-ease(t,2.16,2.94));
  const tilt=.09+.55*lean+.28*dip-.055*push;
  const hip=.486+.235*lift-.23*pulse(t,1.58,2.15,2.76)+.19*rise-.251*dip;
  suitPose(p,dt,t,{feet,hip,tilt,twist:-.27*hands,
    look:.58*(1-swivel)+.31*Math.sin(t*3)*hands+.22*rise,
    nod:.23*lean+.16*pulse(t,2.58,3.13,s.off),swing:.37*plant*(1-push),spread:.2*dip,
    reach:-.63*lean+.7*dip-.48*push,
    braces:{
      target:side=>v(edge.x+side*.343,edge.y+.032,edge.z+(side===1?.14:-.05)),
      mix:side=>ease(t,side>0?.98:1.14,1.58)*(1-ease(t,side>0?2.04:1.89,side>0?2.49:2.34))
    }});
}

export function airPose(p,t,dt,s){
  const a=t-s.off,u=clamp(a/s.flight,0,1);
  const body=p.model.group;
  body.position.copy(s.depart).lerp(s.land,u);
  body.position.y+=.5*3.71*s.flight*s.flight*u*(1-u);
  body.rotation.set(0,s.yaw,0);
  const float=Math.sin(Math.PI*u);
  const reach=ease(u,0,.3),fall=ease(u,.52,1);
  const feet=[-1,1].map(side=>({
    z:lerp(side<0?-.04:-.31,side<0?-.16:.16,reach)+side*.21*float,
    y:(side<0?.24:.39)*float,toe:.28*(1-reach)+float*(side<0?.09:.65)
  }));
  suitPose(p,dt,t,{feet,hip:.91-.10*float-.02*fall,tilt:.06+.18*fall,twist:.12*float,
    look:-.16*float,nod:.18*float,jet:s.boarding&&float>.1,swing:-.37*float,spread:.49*float+.17*fall,reach:-.48-.26*fall});
}

export function groundPose(p,t,dt,s){
  const a=t-s.touch;
  const shock=pulse(a,0,.185,.77);
  const walk=clamp((a-.34)/s.walkTime,0,1);
  const root=walk*s.steps;
  const speed=ease(walk,0,.17)*(1-ease(walk,.78,1));
  const phase=Math.PI*root;
  const turn=ease(walk,.58,1);
  const heading=lerp(s.yaw,s.facing,turn);
  const distance=s.land.distanceTo(s.goal);
  const pos=p.model.group.position;
  const travel=clamp((root-.5)/(s.steps-1),0,1);
  pos.copy(s.land).lerp(s.goal,travel);
  pos.y=s.floor(pos.x,pos.z);
  const crouch=.32*shock+.065*speed+.035*Math.sin(phase)**2*speed;
  const movingStep=Math.min(s.steps-1,Math.floor(root));
  const local=root-movingStep;
  const feet=[-1,1].map((side,i)=>{
    const active=movingStep%2===i;
    const offset=k=>k<0 ? .16 : k===0?-.16:Math.min(1,k/(s.steps-1))*distance;
    const start=active ? (movingStep===0?-.16:movingStep===1?.16:offset(movingStep-1)) :
        (movingStep===0?.16:offset(movingStep));
    const end=active?offset(movingStep+1):start;
    const dz=lerp(start,end,smooth(local))-travel*distance;
    const step=active?Math.sin(local*Math.PI)**2:0;
    const px=pos.x+Math.sin(heading)*dz+Math.cos(heading)*side*.113;
    const pz=pos.z+Math.cos(heading)*dz-Math.sin(heading)*side*.113;
    return {z:dz,y:lerp(0,s.floor(px,pz)-pos.y,ease(a,0,.22))+step*.146,toe:step*.22};
  });
  p.model.group.rotation.set(0,heading,0);
  const brace=1-ease(a,.14,.82);
  suitPose(p,dt,t,{feet,hip:stand-.04*brace-crouch,tilt:.23*brace+.47*shock+.10*speed,
    twist:.097*Math.cos(phase)*speed,look:.29*Math.sin(turn*Math.PI),nod:.2*shock+.14*turn,
    spread:.17*brace+.25*shock,reach:-.74*brace-.23*shock,swing:-Math.cos(phase)*speed,
    tool:ease(walk,.82,.98)});
  return movingStep;
}
