import {clamp} from '../core/constants.js';

export const HIT=11.25, STOP=12.1;
const stern=Object.freeze([0,0,1]);
const vector=v=>Array.isArray(v)&&v.length===3&&Number.isFinite(v[0])&&Number.isFinite(v[1])&&Number.isFinite(v[2]);
const axis=v=>vector(v)&&v.every(n=>Math.abs(n)<=1)?v:stern;
const nonnegative=n=>Number.isFinite(n)&&n>=0;

// Older saves may only contain impact speed. Use the same neutral stern
// strike as groundedShip and the chapter-preview drift, without editing saves.
export function landingTelemetry(report){
  const speed=nonnegative(report?.speed)?report.speed:190;
  return {
    speed,shipSpeed:nonnegative(report?.shipSpeed)?report.shipSpeed:speed,
    direction:axis(report?.direction),normalX:axis(report?.normal)[0],
    velocityX:vector(report?.velocity)?report.velocity[0]:-28,
  };
}

// Both the flight and the marks left behind use this deceleration interval.
export function touchdown(report,data=landingTelemetry(report)){
  // Relative debris speed determines the damage, but it is the craft's own
  // momentum that carries it across the ground.
  const x=-Math.min(23,14+data.shipSpeed*.035);
  const z=clamp(data.velocityX*.042,-5,5);
  const right=report?.part==='right'||(report?.mission==='survey'&&report.part==='engine'&&data.direction[0]>0);
  return {x,z,dx:-x*(STOP-HIT)/2,dz:-z*(STOP-HIT)/2,side:right?-1:1};
}
