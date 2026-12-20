import { DataTexture, LinearFilter, Vector4, MathUtils } from 'three';
import { clamp, wdelta } from '../core/constants.js';

// Ten metres of lake bed at eight cells per metre. Only moving contact
// starts the solver. The patch keeps its world alignment through turns.
const size = 80, scale = 8, step = 1/30;
const smooth = MathUtils.smoothstep;

function scroll(h, dx, dz) {
  const offset = dz*size + dx;
  if (offset > 0) h.copyWithin(0, offset);
  else h.copyWithin(-offset, 0);
  // Clear newly exposed cells and keep a still border on both sides.
  if (dz) {
    h.fill(0, 0, (1-Math.min(0,dz))*size);
    h.fill(0, (size-1-Math.max(0,dz))*size);
  }
  if (dx) for (let row = 0; row < h.length; row += size) {
    h.fill(0, row, row+1-Math.min(0,dx));
    h.fill(0, row+size-1-Math.max(0,dx), row+size);
  }
}

// The pressure footprint depresses the centre and lifts the sides. Its
// integral is zero, so the passing body cannot raise the whole patch.
function displace(h, x, z, radius, strength) {
  for (let j = Math.ceil(z-radius); j <= z+radius; j++) {
    for (let i = Math.ceil(x-radius); i <= x+radius; i++) {
      const r = ((i-x)**2 + (j-z)**2) / (radius*radius);
      if (r < 1) h[j*size+i] += strength * (4*r-1) * (1-r)**2;
    }
  }
}

// The suspension positions each hub a tyre radius above its contact.
const tyreDepth = (actor, mount, level) => level - actor.p.y - mount.position.y + .46;

function contact(actor, level) {
  if (actor.boarding) return 1;
  if (!actor.riding) {
    const depth = level - actor.p.y - (actor.footOff || 0);
    return smooth(depth,.015,.14) * (1 - smooth(depth,1.4,1.89));
  }
  // On a slope the low tyres can be in the water before the hull.
  const depth = level - (actor.rideHeight ?? actor.p.y);
  if (depth >= 2.14) return 0;
  for (const {mount} of actor.model.wheels) {
    if (tyreDepth(actor,mount,level) > .015) return 1 - smooth(depth,1.6,2.14);
  }
  return 0;
}

function disturb(h, actor, level, x, z, dx, dz, load) {
  if (actor.boarding) {
    // Twin jets apply pressure astern, along the direction of travel.
    for (const sign of [-1,1]) {
      displace(h,x+scale*(sign*.35*dz-dx),z-scale*(sign*.35*dx+dz),3.6,load*.72);
    }
  } else if (actor.riding) {
    const c = Math.cos(actor.yaw), s = Math.sin(actor.yaw);
    for (const {mount} of actor.model.wheels) {
      const p = mount.position, depth = tyreDepth(actor,mount,level);
      if (depth > .015) displace(h, x+scale*(c*p.x+s*p.z), z+scale*(c*p.z-s*p.x),
        3.45, load*.66*smooth(depth,.015,.26));
    }
  } else {
    // The opposite shoulder swings stagger the two sides of the wake.
    const arms = actor.model?.parts;
    const kick = arms?.armL && arms.armR ? clamp(arms.armL.rotation.x - arms.armR.rotation.x,-.8,.8) : 0;
    const side = (actor.swimming ? .255 : .16)*scale;
    for (let sign = -1; sign <= 1; sign += 2) {
      displace(h, x+sign*side*(dz+.62*kick*dx), z+sign*side*(-dx+.62*kick*dz),
        3.1, load*(1+sign*.22*kick));
    }
  }
}

// Signed slope and height in RGB, local agitation in alpha. The shader
// combines these with its existing wind, reflection and shore lighting.
function encode(h, prev, data) {
  for (let j = 1; j < size-1; j++) for (let i = 1; i < size-1; i++) {
    const k = j*size+i, edge = Math.min(1, i/9, j/9, (size-1-i)/9, (size-1-j)/9);
    const dx = (h[k-1]-h[k+1])*scale*.5*edge;
    const dz = (h[k-size]-h[k+size])*scale*.5*edge;
    data[k*4] = clamp(128.5+255*dx, 0, 255);
    data[k*4+1] = clamp(128.5+255*dz, 0, 255);
    data[k*4+2] = clamp(128.5+1400*h[k]*edge, 0, 255);
    data[k*4+3] = Math.min(255, 720*(Math.abs(dx)+Math.abs(dz))+1800*Math.abs(h[k]-prev[k])*edge);
  }
}

export class WaterWake {
  constructor() {
    this.tile = new Vector4(0, 0, scale/size, 0);
    const bytes = new Uint8Array(size*size*4).fill(128);
    for (let i = 3; i < bytes.length; i += 4) bytes[i] = 0;
    this.map = new DataTexture(bytes, size, size);
    this.map.magFilter = this.map.minFilter = LinearFilter;
    this.map.needsUpdate = true;
    this.clear();
  }

  clear() {
    this.actor = null;
    this.x = this.z = this.life = this.time = this.tile.w = 0;
  }

  update(dt, level, camera, player, rover) {
    const actor = rover?.riding ? rover : player;
    if (!actor?.p || player?.dead || player?.hidden) return this.clear();
    const {x,z} = actor.p;
    if (dt > 0) {
      const dx = wdelta(x,this.x), dz = wdelta(z,this.z);
      const speed = Math.hypot(dx,dz)/dt;
      // Allow a boosted rover in the dunes (30.8 m/s), reject teleports.
      if (this.actor !== actor || speed > 34 || dt > .1) {
        this.clear();
        this.actor = actor;
      } else {
        const wet = speed > .18 ? contact(actor,level) : 0;
        if (this.life || wet) this.time += dt;
        while (this.time >= step) {
          this.time -= step;
          const lag = this.time/dt;
          this.advance(x-dx*lag, z-dz*lag, dx/dt, dz/dt, speed, wet, level);
        }
      }
      this.x = x;
      this.z = z;
    }
    // A paused camera can still move across the seam or under the surface.
    this.tile.w = smooth(this.life,0,.45) * smooth(camera.y-level,-.15,.06);
    if (!this.tile.w) return;
    this.tile.x = wdelta(this.cx,Math.round(camera.x));
    this.tile.y = wdelta(this.cz,Math.round(camera.z));
    if (this.changed) {
      encode(this.h, this.prev, this.map.image.data);
      this.map.needsUpdate = true;
      this.changed = false;
    }
  }

  advance(x, z, vx, vz, speed, wet, level) {
    const cx = Math.round(x*scale)/scale, cz = Math.round(z*scale)/scale;
    this.h ??= new Float32Array(size*size);
    this.prev ??= new Float32Array(size*size);
    const h = this.h, next = this.prev;
    if (!this.life) {
      h.fill(0);
      next.fill(0);
    } else {
      const dx = Math.round(wdelta(cx,this.cx)*scale), dz = Math.round(wdelta(cz,this.cz)*scale);
      if (dx || dz) { scroll(h, dx, dz); scroll(next, dx, dz); }
    }
    this.cx = cx;
    this.cz = cz;
    // Damped wave equation, about 1.35 m/s at the fixed time step.
    for (let j = 1; j < size-1; j++) for (let i = j*size+1; i < (j+1)*size-1; i++) {
      const laplace = h[i-1]+h[i+1]+h[i-size]+h[i+size] - 4*h[i];
      next[i] = h[i] + .90*(h[i]-next[i]) + .13*laplace;
    }
    this.life = Math.max(0, this.life-step);
    if (wet) {
      this.life = 1.35;
      const px = (size-1)/2 + (x-cx)*scale, pz = (size-1)/2 + (z-cz)*scale;
      // Sweep the distance travelled, including reverse and a boosted rover.
      const samples = Math.ceil(speed*step/.18);
      for (let k = 0; k < samples; k++) {
        const lag = (k+.5)*step*scale/samples;
        disturb(next, this.actor, level, px-vx*lag, pz-vz*lag, vx/speed, vz/speed, .0044*speed*wet/samples);
      }
    }
    this.h = next;
    this.prev = h;
    this.changed = true;
  }
}
