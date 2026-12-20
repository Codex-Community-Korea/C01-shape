// A toroidal disk of detailed meshes. Voxel state and edits never live in
// the cache. Changing direction or teleporting cancels obsolete work.
import { CS, NC, wdelta, wrapi } from '../core/constants.js';

// The closest unloaded tile at six rings is 80 m from a chunk corner.
// The coarse landscape already covers the ground beyond 50 m.
const LOAD = 8, LOW_LOAD = 6;
export const LOW_VIEW = LOW_LOAD*CS - CS/2;
export class SurfaceStream {
  constructor(renderer) {
    this.renderer = renderer;
    this.live = new Set();
    this.todo = [];
  }
  plan(x,z,low=false) {
    const load = low ? LOW_LOAD : LOAD;
    const cx = Math.floor(wrapi(x)/CS), cz = Math.floor(wrapi(z)/CS);
    if (this.cx === cx && this.cz === cz && this.load === load) return;
    this.load = load;
    this.cx = cx; this.cz = cz;
    const keep2 = ((load + (low ? 1 : 2))*CS)**2;
    const mx = (cx+.5)*CS, mz = (cz+.5)*CS;
    for (const c of this.live) {
      const dx = wdelta((c.cx+.5)*CS,mx), dz = wdelta((c.cz+.5)*CS,mz);
      if (dx*dx + dz*dz > keep2) this.release(c);
    }
    this.todo.length = 0;
    for (let dz=-load; dz<=load; dz++) for (let dx=-load; dx<=load; dx++) {
      const d2 = dx*dx + dz*dz;
      if (d2 > load*load) continue;
      const k = ((cz+dz+NC)%NC)*NC + (cx+dx+NC)%NC;
      const c = this.renderer.chunks[k];
      if (!this.live.has(c)) this.todo.push({c,d2});
    }
    this.todo.sort((a,b) => b.d2-a.d2);
  }
  start(x,z,radius=6) {
    this.cancelIdle();
    for (const c of this.live) this.release(c);
    this.cx = null;
    this.plan(x,z);
    const first = [];
    while (this.todo.length && this.todo.at(-1).d2 <= radius * radius) first.push(this.todo.pop().c);
    return first;
  }
  cancelIdle() {
    if (this.idle != null) globalThis.cancelIdleCallback?.(this.idle);
    this.idle = this.deferred = null;
  }
  // Only warm the far rim between frames. If the callback has no headroom,
  // the next tick handles that job normally. A new plan cancels old work.
  defer(job) {
    this.deferred = job;
    if (!globalThis.requestIdleCallback) return;
    this.idle = globalThis.requestIdleCallback(deadline => {
      this.idle = null;
      if (this.deferred !== job || this.todo.at(-1) !== job || deadline.timeRemaining() < 5) return;
      this.deferred = null;
      const { c } = this.todo.pop();
      if (this.live.has(c)) return;
      this.renderer.rebuild(c.k);
      // Placement chooses the correct wrapped image before the next draw.
      c.group.visible = false;
    });
  }
  // At low frame rates a nearer chunk edge can lie in the next ring
  // when the camera is near a corner. Only re-rank the inner five rings.
  nearestEdge(x,z) {
    let index = this.todo.length-1, best = Infinity;
    for (let i=index; i>=0 && this.todo[i].d2<=25; i--) {
      const { c } = this.todo[i];
      const dx = Math.max(0, Math.abs(wdelta((c.cx+.5)*CS,x)) - CS/2);
      const dz = Math.max(0, Math.abs(wdelta((c.cz+.5)*CS,z)) - CS/2);
      const dist = dx*dx + dz*dz;
      if (dist < best) { index = i; best = dist; }
    }
    return this.todo.splice(index,1)[0];
  }
  tick(x,z,riding=false,low=false,edited=false) {
    const previous = this.deferred;
    this.cancelIdle();
    this.plan(x,z,low);
    // On a distant restore prime the first visible terrain ring as well.
    const immediate = this.live.size ? 2 : 12;
    const end = performance.now() + 5;
    let count = 0;
    while (this.todo.length) {
      // Spread the outer rim across frames while driving. Allow two
      // rebuilds when the rover catches up, then the full budget nearer in.
      const job = this.todo.at(-1), d2 = job.d2;
      if (low && d2 > 25) {
        if (count) break;
        if (previous !== job && (edited || globalThis.requestIdleCallback)) {
          this.defer(job);
          break;
        }
      }
      const urgent = low ? d2 <= 12 : !riding || d2 <= 36;
      const limit = urgent ? 6 : d2 <= 49 ? 2 : 1;
      // Discontinuous moves still guarantee collision contacts underfoot.
      if (d2 > immediate && count && (count >= limit || performance.now() >= end)) break;
      const { c } = low && d2 > immediate && d2 <= 25 ? this.nearestEdge(x,z) : this.todo.pop();
      if (!this.live.has(c)) { this.renderer.rebuild(c.k); count++; }
    }
  }
  release(c) {
    this.live.delete(c);
    this.renderer.salvageChunks.delete(c);
    if (c.contacts) for (const key of c.contacts.keys()) this.renderer.world.propContacts.delete(key);
    if (c.outcrops) for (const m of c.outcrops.children) m.dispose();
    for (const m of Object.values(c.meshes)) m?.geometry.dispose();
    this.renderer.root.remove(c.group);
    c.meshes = {};
    c.groundView = c.group = c.contacts = c.spots = c.outcrops = c.salvage = null;
  }
}
