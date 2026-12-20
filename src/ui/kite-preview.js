import * as T from 'three';
import { G } from '../core/state.js';
import { raceKit } from '../orbit/race-kit.js';
import { normalizeKit } from '../orbit/kite-config.mjs';

const front=[2.17,.33], rear=[-1,.32];
const poses={front,rear,drive:[-.79,.27],trim:[-.95,.46],guard:[2.11,.62],salvo:[2.3,-.34]};
const origin=new T.Vector3(),point=new T.Vector3();

// Measure the actual hull after fitting, including the outermost fin, beam
// muzzle and engine petals. Keep eight corners per occupied slice so each
// frame only projects a few hundred points instead of all mesh vertices.
export function previewBounds(rig){
  const slices=new Map();
  rig.updateMatrixWorld(true);
  rig.traverse(o=>{
    const p=o.geometry?.attributes.position;
    if(!p)return;
    for(let i=0;i<p.count;i++){
      point.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);
      const key=Math.floor(point.z*4);
      if(!slices.has(key))slices.set(key,new T.Box3());
      slices.get(key).expandByPoint(point);
    }
  });
  const corners=[];
  for(const {min,max} of slices.values()){
    for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
      corners.push(new T.Vector3(x,y,z));
    }
  }
  return corners;
}

export function aimPreview(camera,aspect,yaw,pitch,bounds,scale=1){
  // Recenter in projection space so the near wing and the nose keep equal
  // margins. Preserve the compact frame's authored scale after fitting.
  camera.aspect=aspect;
  camera.zoom=1;
  camera.clearViewOffset();
  camera.position.setFromSphericalCoords(18,Math.PI/2-pitch,yaw);
  camera.lookAt(origin);
  camera.updateMatrixWorld();
  let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
  for(const p of bounds){
    point.copy(p).project(camera);
    left=Math.min(left,point.x);right=Math.max(right,point.x);
    bottom=Math.min(bottom,point.y);top=Math.max(top,point.y);
  }
  const zoom=scale*Math.min(1.8/(right-left),1.76/(top-bottom),3.6);
  camera.zoom=zoom;
  camera.setViewOffset(aspect,1,(left+right)*aspect*zoom/4,-(bottom+top)*zoom/4,aspect,1);
}

// Match the physical mounts in mineralKit. Use the side facing the camera.
function mountPoint(part,rally,camera,scale){
  const side=camera.position.x<0?-1:1,kit=rally.kit;
  if(part==='drive')point.set(side*.69,-.39,rally.levels.drive===2?4.89:4.58);
  if(part==='trim')point.set(side*1.32,kit.frame==='compact'?1.16:1.74,2.55);
  if(part==='guard')point.set(side*(kit.frame==='assault'?2.06:1.74),.65,1.39);
  if(part==='salvo')point.set(side*1.64,-.8,-.2);
  return point.multiplyScalar(scale).project(camera);
}

function materials(root){
  const set=new Set();
  root.traverse(o=>{
    if(o.material)for(const m of [].concat(o.material))set.add(m);
  });
  return set;
}

// loadHull creates private meshes, but shares its paint relief across the
// fleet. Use private texture handles so disposal cannot evict the flying hull.
function isolatePaint(hull){
  const copies=new Map();
  for(const m of materials(hull)){
    for(const key of ['map','bumpMap','roughnessMap']){
      const map=m[key];
      if(!map)continue;
      if(!copies.has(map))copies.set(map,map.clone());
      m[key]=copies.get(map);
    }
  }
}
function release(root){
  const resources=materials(root);
  for(const m of resources){
    if(m.isMaterial)for(const value of Object.values(m))if(value?.isTexture)resources.add(value);
  }
  root.traverse(o=>{if(o.geometry)resources.add(o.geometry);});
  for(const item of resources)item.dispose();
}

// Keep marker positions and input in CSS pixels. Only the hull is scaled.
export function previewRatio(w,h,dpr,low,limit=8192){
  const ratio=low ? Math.min(dpr||1,1,Math.sqrt(640*360/(w*h))) : T.MathUtils.clamp(dpr||1,1.5,2);
  return Math.min(ratio,limit/Math.max(w,h));
}

function rendererFor(canvas,options){
  const context=canvas.getContext('webgl2',options);
  if(!context)throw Error('WebGL2 unavailable');
  try{return new T.WebGLRenderer({canvas,context,...options});}
  catch(error){context.getExtension('WEBGL_lose_context')?.loseContext();throw error;}
}

// The HUD removes its overlay on every exit, including J, Esc and launch.
// Mount once per overlay. Fitting a part only replaces the flight rig's kit.
export function kitePreview(host,rally,{loadHull,studioLight,createRenderer=rendererFor,view={}}){
  const low=G.renderTier==='low';
  const canvas=host.querySelector('canvas'),controls=host.querySelectorAll('[data-view]');
  const marker=host.querySelector('.kiteMarker');
  const scene=new T.Scene(),rig=new T.Group(),camera=new T.PerspectiveCamera(30,1,.1,64);
  const events=new AbortController(),options={signal:events.signal};
  const watch=new MutationObserver(()=>{if(!host.isConnected)dispose();});
  const resize=new ResizeObserver(()=>queue());
  let {yaw=front[0],pitch=front[1],spinning=!window.matchMedia('(prefers-reduced-motion: reduce)').matches,manual=false}=view;
  let bounds,highlight,flash;
  let renderer,raf=0,last=0,stopped=false,drag=null,visible=true;
  const visibility=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    if(visible)queue();
  });
  function dispose(){
    if(stopped)return;
    stopped=true;
    if(raf)cancelAnimationFrame(raf);
    flash?.cancel();
    events.abort();watch.disconnect();resize.disconnect();visibility.disconnect();
    raceKit(rig,0,{});
    release(scene);
    scene.environment?.dispose();
    if(renderer){
      renderer.dispose();
      renderer.forceContextLoss();
      renderer=null;
    }
  }
  function fallback(){
    if(stopped)return;
    dispose();
    host.dataset.ready='false';
  }
  function queue(){
    if(!stopped&&renderer&&visible&&!raf)raf=requestAnimationFrame(draw);
  }
  function draw(now){
    raf=0;
    if(stopped||!visible)return;
    if(!host.isConnected)return dispose();
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    if(spinning&&last&&now-last<32){queue();return;}
    if(spinning&&last)yaw-=Math.min(80,now-last)*.00021;
    last=now;
    try{
      const ratio=previewRatio(w,h,window.devicePixelRatio,low,renderer.capabilities?.maxTextureSize);
      const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio));
      if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false);
      aimPreview(camera,w/h,yaw,pitch,bounds,rig.scale.x);
      if(highlight){
        const p=mountPoint(highlight,rally,camera,rig.scale.x);
        marker.style.left=(1+p.x)*50+'%';
        marker.style.top=(1-p.y)*50+'%';
      }
      renderer.render(scene,camera);
      if(host.dataset.ready!=='true')host.dataset.ready='true';
    }catch{return fallback();}
    if(spinning)queue();
  }
  function focusMount(part){
    if(flash){flash.onfinish=null;flash.cancel();flash=undefined;}
    highlight=part;
    if(!part||!marker?.animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      highlight=undefined;
      return;
    }
    marker.dataset.mount=part;
    flash=marker.animate([
      {opacity:0,scale:1.7},{opacity:1,scale:1,offset:.18},
      {opacity:1,scale:1,offset:.58},{opacity:0,scale:.85}
    ],{duration:1650});
    flash.onfinish=()=>{highlight=flash=undefined;};
  }
  function sync(){
    for(const b of controls)if(b.dataset.view==='spin'){
      b.setAttribute('aria-pressed',String(spinning));
      b.textContent=spinning?'회전 멈춤':'자동 회전';
    }
    last=0;queue();
  }
  function turn(dx,dy){
    manual=true;spinning=false;
    yaw+=dx;
    pitch=T.MathUtils.clamp(pitch+dy,-.72,.94);
    sync();
  }
  for(const b of controls)b.addEventListener('click',()=>{
    manual=true;
    if(b.dataset.view==='spin')spinning=!spinning;
    else{
      spinning=false;
      [yaw,pitch]=poses[b.dataset.view];
      focusMount(['guard','salvo'].includes(b.dataset.view)?b.dataset.view:undefined);
    }
    sync();
  },options);
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||drag)return;
    canvas.setPointerCapture(e.pointerId);
    drag=e;turn(0,0);
  },options);
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.pointerId)return;
    turn((drag.clientX-e.clientX)*.013,(e.clientY-drag.clientY)*.01);
    drag=e;
  },options);
  canvas.addEventListener('lostpointercapture',()=>{drag=null;},options);
  canvas.addEventListener('keydown',e=>{
    const step={ArrowLeft:[-.25,0],ArrowRight:[.25,0],ArrowUp:[0,.12],ArrowDown:[0,-.12]}[e.key];
    if(step){e.preventDefault();turn(...step);}
  },options);
  canvas.addEventListener('webglcontextlost',fallback,options);
  function update(part){
    if(stopped)return;
    if(part&&!manual&&poses[part])[yaw,pitch]=poses[part];
    highlight=part;
    if(!renderer)return; // The load callback always reads the latest selection.
    try{
      raceKit(rig,0,rally.levels,false,normalizeKit(rally.kit,rally.levels));
      bounds=previewBounds(rig);
      if(!bounds.length)return fallback();
      for(const b of controls){
        const view=b.dataset.view;
        if(view==='salvo'||view==='guard')b.hidden=!rally.levels[view];
      }
      focusMount(highlight);
      sync();
    }catch{fallback();}
  }
  async function mount(){
    const hull=await (view.hullRef?.deref() ?? loadHull(0));
    isolatePaint(hull);
    if(stopped||!host.isConnected){release(hull);dispose();return;}
    scene.add(rig);
    rig.add(hull);
    renderer=createRenderer(canvas,{alpha:true,antialias:!low});
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=.85;
    const studio=studioLight();
    scene.environment=new T.CompressedCubeTexture(studio.image).copy(studio);
    scene.environmentIntensity=1.12;
    for(const [color,power,x,y,z] of [[0xfff7ed,2.8,-7,5,4],[0xa7d9ff,2.2,5,2,-4],[0xffcc8a,1.55,2,-4,3]]){
      const light=new T.DirectionalLight(color,power);
      light.position.set(x,y,z);scene.add(light);
    }
    scene.add(new T.HemisphereLight(0xbcdcff,0x554455,.66));
    resize.observe(canvas);visibility.observe(canvas);update(highlight);
  }
  // Release GPU resources as usual. A quick return can reuse the private CPU
  // mesh without keeping it alive under memory pressure or retaining the rig.
  update.suspend=()=>{
    if(stopped)return;
    dispose();
    const hull=rig.children[0];
    hull?.removeFromParent();
    const hullRef=hull && typeof WeakRef==='function' ? new WeakRef(hull) : undefined;
    return {yaw,pitch,spinning,manual,hullRef};
  };
  watch.observe(host.closest('.overlay').parentNode,{childList:true});
  mount().catch(fallback);
  return update;
}
