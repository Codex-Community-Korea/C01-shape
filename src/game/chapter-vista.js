import { B } from '../data/blocks.js';
import { G } from '../core/state.js';

// A sandstone arch on the far side of the basin. Build only into air,
// leaving existing terrain, ore and facilities intact.
export function carveSkyline(world,chapter,buildings=[]) {
  const cx=chapter===6 ? 120 : 109, cz=chapter===6 ? 43 : 53;
  for(let dx=-23;dx<=23;dx++) for(let dz=-5;dz<=5;dz++) {
    const x=cx+dx, z=cz+dz;
    const depth=Math.abs(dz-1.2*Math.sin(dx*.3));
    const slope=Math.abs(dx+.6*Math.sin(dz));
    if(depth>3.3+Math.sin(dx*.58) + slope*.045) continue;
    if(buildings.some(b=>x>=b.x0 && x<b.x0+b.w && z>=b.z0 && z<b.z0+b.d)) continue;
    const top=Math.floor(51+1.2*Math.sin(.6*dx)-.16*depth*depth
      +4*Math.exp(-((dx+11)**2)/24)-Math.max(0,slope-12)*1.95);
    const bottom=slope<9 ? Math.floor(33+13*Math.sqrt(1-(slope/9)**2)) : world.groundY(x,z)+1;
    for(let y=bottom;y<=top;y++) {
      if(world.get(x,y,z)!==B.AIR) continue;
      const band=Math.floor(y+.9*Math.sin(dx*.3)+dx*.08);
      const rock=band===40||band===48 ? B.DARKSAND : B.REGOLITH;
      world.setRaw(x,y,z,y===top && chapter>=4 ? B.GRASS : rock);
    }
  }
}

export class ChapterVista {
  constructor(chapter) {
    this.center=chapter===6 ? [124.5,29,73] : chapter===1 ? [96,33,96] : [106,33,88];
  }
  stop() {
    if(this.shot && G.photoCam===this.shot) G.photoCam=null;
    this.shot=null;
  }
  canUse() {
    return G.mode==='play' && G.noSave && !G.paused && !G.menu && !G.player.dead &&
      G.input.fieldKeys && !G.input.touchMode && !G.filmMode && (!G.photoCam || G.photoCam===this.shot);
  }
  sync() {
    if(!this.canUse()) {
      this.clean=false;
      this.stop();
    }
    return !!(this.clean || this.shot);
  }
  update(dt) {
    this.hoist?.(G.t);
    if(!this.canUse()) return this.sync();
    const i=G.input;
    if(i.hit('Digit0') || i.hit('Numpad0')) {
      if(this.shot) return this.stop();
      if(!['ShiftLeft','ShiftRight'].some(k=>i.down(k)||i.hit(k))) {
        this.clean=!this.clean;
        return;
      }
      this.time=0;
      const look=G.camera.position.clone().fromArray(this.center);
      this.shot=G.photoCam={look,pos:look.clone()};
    }
    if(!this.shot) return;
    this.time+=dt;
    if(this.time>=8 || i.mouse.dx || i.mouse.dy || i.mouse.left || i.mouse.right ||
        ['KeyW','KeyA','KeyS','KeyD','KeyV','Space'].some(k=>i.down(k))) return this.stop();
    const [x,y,z]=this.center;
    const u=(1-Math.cos(Math.PI*this.time/8))*.5, angle=.68-1.22*u;
    this.shot.pos.set(x+28*Math.sin(angle),y+10+8*u,z+28*Math.cos(angle));
  }
}
