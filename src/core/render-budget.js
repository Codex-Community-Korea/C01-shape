// Auto only changes the 3D drawing buffer and graphics passes. The DOM, input,
// and fixed-step simulation always use the original viewport and clock.
export const QUALITY = {
  low: { label: '낮음', ratio: .75, pixels: 1280 * 720 },
  medium: { label: '중간', ratio: 1, pixels: 1920 * 1080 },
  high: { label: '높음', ratio: 1.5, pixels: 2560 * 1440 },
};

export function bufferSize(width, height, dpr, tier, scale=1, limit=8192) {
  width=Math.max(1,width); height=Math.max(1,height);
  const {ratio,pixels}=QUALITY[tier];
  const pr=Math.min(dpr||1,ratio,Math.sqrt(pixels/(width*height)),limit/Math.max(width,height))*scale;
  return {pr, width:Math.max(1,Math.floor(width*pr)), height:Math.max(1,Math.floor(height*pr))};
}

// A software adapter can report plenty of CPU cores and all HDR extensions.
// Check the existing context once, without retaining a device identifier.
// Privacy settings may hide the adapter. In that case keep the normal start.
function softwareAdapter(renderer) {
  try {
    const gl=renderer.getContext?.();
    const info=gl?.getExtension('WEBGL_debug_renderer_info');
    if (!info) return false;
    return /SwiftShader|llvmpipe|softpipe|Microsoft Basic Render Driver|\bWARP\b|Apple Software Renderer/i
      .test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  } catch { return false; }
}

// Frame times decide how far to raise detail on every adapter.
const levels = [
  ['low',.5], ['low',.68], ['low',.84], ['low',1],
  ['medium',.87], ['medium',1], ['high',1]
];
export class RenderBudget {
  constructor({hardwareConcurrency:cores=0,deviceMemory:ram=0}={}) {
    const constrained=(cores>0&&cores<=4)||(ram>0&&ram<=4);
    const start=constrained?2:5;
    this.profiles={surface:{index:start},orbit:{index:start}};
    this.active='surface';
    this.hdr=true;
    this.maxIndex=levels.length-1;
    this.reset();
  }
  // A WebGL2 device can sample half floats without being able to render
  // into them. Cap both profiles before any of the surface assets load.
  configureRenderer(renderer) {
    const {extensions}=renderer;
    this.software=softwareAdapter(renderer);
    this.hdr=extensions.has('EXT_color_buffer_float') || extensions.has('EXT_color_buffer_half_float');
    this.maxIndex=this.hdr ? levels.length-1 : levels.findLastIndex(([tier])=>tier==='low');
    for(const profile of Object.values(this.profiles)) {
      profile.index=this.software ? 0 : Math.min(profile.index,this.maxIndex);
    }
  }
  reset() {
    this.last=0;
    this.elapsed=0;
    this.frames=0;
    this.longest=0;
    this.runnerUp=0;
    this.slow=0;
    this.fast=0;
  }
  select(scene) {
    if(this.active===scene)return false;
    this.active=scene;
    this.reset();
    return true;
  }
  get profile(){return this.profiles[this.active];}
  get tier(){return levels[this.profile.index][0];}
  get surfaceTier(){return levels[this.profiles.surface.index][0];}
  get surfaceScale(){return levels[this.profiles.surface.index][1];}
  get scale(){return levels[this.profile.index][1];}
  // During the capped title and landing, only intervene for severe stalls.
  // Don't promote to an unwarmed shader or report these as gameplay FPS.
  frame(now, auto=true, fallbackOnly=false) {
    if(this.fallbackOnly!==fallbackOnly) {
      this.reset();
      this.fallbackOnly=fallbackOnly;
    }
    const profile=this.profile;
    const elapsed=now-this.last;
    if(!this.last || elapsed<=0 || elapsed>=5000 || now<(profile.settle||0)) {
      this.reset();
      this.last=now;
      return false;
    }
    this.last=now;
    this.elapsed+=elapsed;
    this.frames++;
    if(elapsed>=this.longest){
      this.runnerUp=this.longest;
      this.longest=elapsed;
    } else if(elapsed>this.runnerUp)this.runnerUp=elapsed;
    if(this.elapsed<1250 || this.frames<3)return false;
    const fps=this.frames*1000/this.elapsed;
    if(!fallbackOnly)profile.fps=fps;
    // A single resource upload should not trigger another allocation. Exclude
    // at most one extreme interval from demotion, but keep it in the measured
    // FPS and never reward that window with higher quality. Regular slow
    // frames (even over one second on software adapters) still count.
    const typical=(this.elapsed-this.longest)/(this.frames-1);
    const sustained=this.longest>Math.max(100,this.runnerUp*3) ? 1000/typical : fps;
    this.elapsed=this.frames=this.longest=this.runnerUp=0;
    if(!auto)return false;
    // Short drops should not trigger a reallocation. A struggling machine
    // can step down quickly. Promotion needs a long, consistently fast run.
    this.fast=!fallbackOnly && fps>=55?this.fast+1:0;
    this.slow=!fallbackOnly && sustained<37?this.slow+1:0;
    let index=profile.index;
    if(sustained<21)index-=2;
    else if(this.slow>=2)index--;
    else if(this.fast>=6 && now>=(profile.retry||0))index++;
    index=Math.min(this.maxIndex,Math.max(0,index));
    if(index===profile.index)return false;
    if(index<profile.index)profile.retry=now+30000;
    profile.index=index;
    profile.settle=now+900;
    this.reset();
    return true;
  }
}
