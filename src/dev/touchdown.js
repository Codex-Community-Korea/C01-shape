import { Euler, MathUtils, Quaternion, Vector3 } from 'three';

// Match the lens used by the ground camera without adding its offset twice
// on the return flight. Store only the final pose on this descent instance.
export function followLanding(sequence,G,elapsed,settle){
  const {exit:s,startFov}=sequence,cam=G.camera,p=G.player,v=globalThis.__sfLab?.v??{};
  const lens=cam.userData.sfLabLens;
  const base=lens?.out===startFov?lens.base:startFov;
  const target=base+(Number.isFinite(v.fov)?MathUtils.clamp(v.fov,-20,25):0);
  const first=p.camMode===2||(!sequence.repeat&&v.firstPerson===true&&!G.filmMode&&!G.photoCam);
  const hand=sequence.landing??={point:new Vector3(),angle:new Euler(),rotation:new Quaternion()};
  hand.time=elapsed;
  hand.first=first;
  hand.base=base;
  hand.fov=target;
  if(first){
    // Move alongside the pilot, then into the helmet rather than flying
    // straight through the backpack. Never display the inside of the suit.
    const near=MathUtils.smoothstep(elapsed,Math.max(s.touch+.32,s.duration-2.05),s.duration-.11);
    const {yaw,pitch}=s.view;
    const shoulder=.68*Math.sin(Math.PI*near);
    hand.point.copy(s.goal);
    hand.point.y+=1.70;
    cam.position.lerp(hand.point,near);
    cam.position.x+=Math.cos(yaw)*shoulder;
    cam.position.z-=Math.sin(yaw)*shoulder;
    hand.rotation.setFromEuler(hand.angle.set(pitch,yaw,0,'YXZ'));
    cam.quaternion.slerp(hand.rotation,near);
    if(cam.position.distanceToSquared(hand.point)<1.05**2)p.model.group.visible=false;
  }
  cam.fov+=(target-startFov)*settle;
  cam.updateProjectionMatrix();
}

export function finishLanding(sequence,G){
  const hand=sequence.landing,cam=G.camera;
  // A skipped/cancelled cinematic must not resurrect an earlier camera.
  if(!hand||!G.walkCamera||hand.time<sequence.exit.duration-.16){
    G.walkCamera=null;
    return;
  }
  const walk=G.walkCamera;
  walk.landing=true;
  cam.position.copy(walk.pos);cam.quaternion.copy(walk.rot);
  cam.fov=hand.fov;
  cam.userData.sfLabLens={base:hand.base,out:hand.fov};
  cam.updateProjectionMatrix();
  if(hand.first)G.player.model.group.visible=false;
}
