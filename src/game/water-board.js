import { PHYSICS_STEP, damp } from '../core/constants.js';
import { WATER_OFFSET, waterDepth } from './immersion.js';
import { collides, moveBody, support } from './physics.js';

const deck = .14;
const draft = .16;

export function canLaunchBoard(p, level) {
  const depth = waterDepth(p.p.y, level);
  return depth > draft && depth <= 1.6 && !p.submerged && !p.climbingOut && Math.abs(p.v.y) < 4;
}

export function foldBoard(p) {
  p.boarding = false;
  if (p.boardMesh) p.boardMesh.visible = false;
  p.v.x *= .25;
  p.v.z *= .25;
  p.body.gravity = 1;
}

export function toggleBoard(p, world, level) {
  if (p.boarding) {
    foldBoard(p);
    return '수상 보드 회수';
  }
  if (!canLaunchBoard(p, level)) return;
  const {x,y,z} = p.p;
  const top = level - WATER_OFFSET + deck;
  // Sweep the entire rise so a swimmer cannot pop through a cave roof.
  if (collides(world,x,y,z,p.body.hw,p.body.h + top-y)) return '머리 위에 공간이 필요합니다';
  deployBoard(p,top);
  return '수상 보드 탑승 · WASD 이동';
}

// A mounted save starts above the waterline, unlike a fresh R launch.
// Recheck the current surface, headroom and depth before restoring the deck.
export function restoreBoard(p,world,level) {
  const {x,y,z}=p.p, {hw,h}=p.body;
  const top=level-WATER_OFFSET+deck;
  if (!(level>2) || Math.abs(top-y)>.5 ||
      collides(world,x,Math.min(top,y),z,hw,h+Math.abs(top-y)) ||
      Number.isFinite(support(world,x,top,z,hw,deck+draft))) return;
  deployBoard(p,top);
}

function deployBoard(p,top) {
  p.boarding = true;
  p.p.y = top;
  p.v.y = p.jumpBuf = p.coyote = p.footOff = p.boardLean = 0;
  p.body.grounded = p.jetting = p.jumpHeld = p.swimming = false;
  p.jetCeiling = null;
  p.bodyYaw = p.yaw + Math.PI;
}

// The deck follows the mean surface. Keep the suit collider and the existing
// world contacts, including structures and rocks across the torus seam.
export function rideBoard(p, world, input, active, elapsed, level) {
  const {x,y,z} = p.p, {hw,h} = p.body;
  const top = level - WATER_OFFSET + deck;
  if (!(level > 2) || Math.abs(top-y) > .5 ||
      collides(world,x,Math.min(top,y),z,hw,h+Math.abs(top-y))) {
    foldBoard(p);
    return false;
  }
  const held = key => active && input.down(key);
  const right = held('KeyD') - held('KeyA'), forward = held('KeyW') - held('KeyS');
  const brake = held('Space');
  const thrust = (held('ShiftLeft') || held('ShiftRight')) ? 15 : 9;
  const speed = brake ? 0 : thrust / (Math.hypot(right,forward) || 1);
  const response = brake ? 13 : right || forward ? 4 : 1.7;
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  const vx = (c*right - s*forward)*speed, vz = (-s*right - c*forward)*speed;
  const steps = Math.ceil(elapsed / PHYSICS_STEP), dt = elapsed / steps;
  p.body.gravity = p.v.y = 0;
  p.p.y = top;
  for (let i=0; i<steps; i++) {
    p.v.x = damp(p.v.x,vx,response,dt);
    p.v.z = damp(p.v.z,vz,response,dt);
    moveBody(world,p.body,dt);
    // Stow before the deck can skate onto dry ground.
    if (p.body.grounded || Number.isFinite(support(world,p.p.x,top,p.p.z,hw,deck+draft))) {
      foldBoard(p);
      break;
    }
  }
  const cross = vx*Math.cos(p.bodyYaw) - vz*Math.sin(p.bodyYaw);
  p.boardLean = damp(p.boardLean, -.22*cross/thrust, 7, elapsed);
  return true;
}
