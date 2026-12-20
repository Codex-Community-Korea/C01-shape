// Refit choices only use parts that have already been paid for. A missing
// field is a pre-refit save. Never let an imported choice create free ammo.
export const standardKit=Object.freeze({frame:'standard',weapon:'missile',barrier:'ice'});
const frameModule={tank:'guard',compact:'trim',speed:'drive',assault:'salvo'};
export function normalizeKit(kit,levels={}){
  // The three slots are independent. A compact hull can still carry a
  // launcher and an ice barrier when those branches have been purchased.
  const unlocked=(id,level=1)=>Number.isInteger(levels?.[id])&&levels[id]>=level;
  const frame=typeof kit?.frame==='string'&&Object.hasOwn(frameModule,kit.frame)&&unlocked(frameModule[kit.frame])?kit.frame:standardKit.frame;
  const weapon=unlocked('salvo',2)&&['laser','scatter'].includes(kit?.weapon)?kit.weapon:standardKit.weapon;
  const barrier=unlocked('guard',2)&&kit?.barrier==='reflect'?'reflect':
    unlocked('guard')&&unlocked('trim')&&kit?.barrier==='pulse'?'pulse':standardKit.barrier;
  return {frame,weapon,barrier};
}
export function specialize(load,frame){
  const {stats}=load;
  if(frame==='tank'){stats[0]*=.88;load.shields+=2;}
  if(frame==='compact')stats[2]*=1.15;
  if(frame==='speed'){stats[0]*=1.15;stats[1]*=1.12;}
  if(frame==='assault')load.ammo+=4;
  return load;
}
