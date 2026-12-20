import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter } from 'three';

// Input, projection and all HUD positions stay in CSS pixels. Scale only the
// 3D buffers. A low-tier Retina screen should never supersample the world.
export function orbitSize(width,height,pixelRatio,tier,scale=1,limit=8192) {
  if (!(width>0 && height>0)) return null;
  const low=tier==='low', pixels=width*height;
  const hud=Math.min(pixelRatio || 1,1.75,Math.sqrt(3100000/pixels));
  const factor=Number.isFinite(scale)?Math.max(.6,Math.min(1,scale)):1;
  const cap=low?1280*720:tier==='medium'?1920*1080:3100000;
  // A very wide or tall aspect can hit a single-axis GPU limit before
  // the area limit. Keep CSS projection and the 2D HUD independent.
  const bound=limit/Math.max(width,height);
  const dpr=Math.min(hud,low?1:1.75,Math.sqrt(cap/pixels),bound);
  const limitOutput=tier==='medium'||low||factor<1||bound<1;
  const w=Math.max(1,Math.floor(width*dpr*factor)), h=Math.max(1,Math.floor(height*dpr*factor));
  return {
    low,w,h,
    outputWidth:limitOutput?Math.min(w,width):width,
    outputHeight:limitOutput?Math.min(h,height):height,
    hudWidth:Math.max(1,Math.round(width*hud)),hudHeight:Math.max(1,Math.round(height*hud))
  };
}

export function fitOrbit(renderer,target,ldr,size,sharedOutput=false) {
  const {w,h,low,outputWidth,outputHeight}=size;
  const canvas=renderer.domElement;
  if (!sharedOutput && (canvas.width!==outputWidth || canvas.height!==outputHeight || renderer.getPixelRatio()!==1))
    renderer.setDrawingBufferSize(outputWidth,outputHeight,1);
  // Changing only MSAA / mip storage at the same size also needs a fresh FBO.
  const samples=!low && target.texture.type===HalfFloatType?2:0;
  const mips=!low;
  if (target.samples!==samples || target.texture.generateMipmaps!==mips) {
    if (target.width===w && target.height===h) target.dispose();
    target.samples=samples;
    target.texture.generateMipmaps=mips;
    target.texture.minFilter=mips?LinearMipmapLinearFilter:LinearFilter;
  }
  target.setSize(w,h);
  ldr.setSize(w,h);
}

export function fitScene(scene) {
  const low=scene.userData.lowPower;
  scene.userData.deckReflection?.(!low);
  const shadow=scene.children.find(o=>o.isDirectionalLight && o.castShadow)?.shadow;
  const side=low?512:1024;
  if (shadow && shadow.mapSize.x!==side) {
    shadow.dispose();
    shadow.map=null;
    shadow.mapSize.set(side,side);
  }
}

export function fitHud(canvas,ctx,width,height,size) {
  if (canvas.width!==size.hudWidth) canvas.width=size.hudWidth;
  if (canvas.height!==size.hudHeight) canvas.height=size.hudHeight;
  ctx.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
}

// Keep the simulation delta on the original frame clock. Only the hangar
// turntable and preflight idle animation use time between painted frames.
export class OrbitFrames {
  reset() { this.prev=this.painted=null; }
  refresh() { this.painted=null; }
  next(ms,game,idle,low,changed) {
    const dt=this.prev==null?0:Math.max(0,(ms-this.prev)*.001);
    this.prev=ms;
    const run=game?.state==='run' ||
      (game?.state==='done' && (game.docked || game.minimal) && game.outro<2.6);
    const since=this.painted==null?null:ms-this.painted;
    if (!run && since!=null && !changed && (!idle || since+.5<1000/(low?30:60))) return null;
    this.painted=ms;
    return !run && idle && !changed && since!=null ? Math.max(0,since*.001) : dt;
  }
}
