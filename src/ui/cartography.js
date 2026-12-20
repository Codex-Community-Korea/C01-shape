// Shaded relief from the live mineable surface. A pixel has the same
// coordinates as a rover fix, including where the chart wraps.
import { W, clamp, wrapi, wdelta } from '../core/constants.js';
import { planet } from '../core/world-size.js';
import { B } from '../data/blocks.js';
import { G } from '../core/state.js';
import { brief } from '../game/fieldwork.js';
import { relativeHeight } from '../game/ore-guidance.js';
import { trails } from '../world/trails.js';

const compass=['북','북동','동','남동','남','남서','서','북서'];
function elevation(point,player){
  // Survey pins mark a column. Equipment and cave targets carry their own height.
  if(point.id==='pin')return '';
  // Charging and recorded trails use the chassis, not the elevated driver seat.
  const origin=G.expedition?.riding&&player===G.player.p?G.expedition.p:player;
  return relativeHeight(point.y??G.world.floorY(point.x,point.z)+1,origin.y);
}
export function mapReading(point,player){
  const x=wdelta(point.x,player.x),z=wdelta(point.z,player.z);
  const meters=Math.round(Math.hypot(x,z)), level=elevation(point,player);
  if(meters<=1)return level||'현재 위치';
  const bearing=Math.round(Math.atan2(x,-z)*4/Math.PI);
  return compass[(bearing+8)%8]+' '+meters+'m'+(level?' · '+level:'');
}
export function targetLabel(point,player,meters,arrow){
  // Keep turn cues short on the road. Directly overhead there is no bearing.
  const level=meters<=10&&elevation(point,player);
  if(meters<=1)return point.name+' · '+(level||'현재 위치');
  return arrow+' '+point.name+' · '+meters+'m'+(level?' · '+level:'');
}

const rock = [162,87,58], river=[45,105,127];
const material={
  [B.SAND]:[196,136,85], [B.DARKSAND]:[119,75,59], [B.BASALT]:[111,82,76],
  [B.ICE]:[159,190,201], [B.GRASS]:[100,126,77], [B.CRYSTAL]:[171,134,205],
  [B.HIVE]:[105,72,130], [B.SILICA]:[216,158,101], [B.PANEL]:[190,182,155],
  [B.IRON_ORE]:[177,81,36], [B.FOUNDATION]:[161,133,110]
};
// A regional altimeter sweep is available from orbit. The coarse layer
// contains height only, never ice, ore, player structures or precise sites.
// Sample outside this page too; turning across a seam must not leave gaps.
function orbitalRelief(world,survey,cx,cz,span,n) {
  const step=survey.cell, count=Math.ceil(span/step)+5, len=count*count;
  const h=new Float32Array(len), seen=new Float32Array(len);
  const x0=Math.floor((cx-span/2)/step)*step-step*1.5;
  const z0=Math.floor((cz-span/2)/step)*step-step*1.5;
  for(let j=0,k=0;j<count;j++)for(let i=0;i<count;i++,k++){
    const x=wrapi(x0+i*step),z=wrapi(z0+j*step);
    seen[k]=survey.known(x,z)?1:0;
    // Average across four samples; interpolate to conceal cell boundaries.
    h[k]=(world.floorY(x-2,z-2)+world.floorY(x+2,z-2)+
          world.floorY(x-2,z+2)+world.floorY(x+2,z+2))*.25;
  }
  const level=new Float32Array(len), light=new Float32Array(len), mask=new Float32Array(len);
  const smooth=(a,k)=>.25*a[k]+.125*(a[k-1]+a[k+1]+a[k-count]+a[k+count])+
    .0625*(a[k-count-1]+a[k-count+1]+a[k+count-1]+a[k+count+1]);
  for(let j=1;j<count-1;j++)for(let i=1;i<count-1;i++){
    const k=j*count+i;
    const dx=(h[k+1]-h[k-1])/(2*step),dz=(h[k+count]-h[k-count])/(2*step);
    const shade=(.77*dx+.55*dz+.34)/Math.sqrt(1+dx*dx+dz*dz);
    level[k]=smooth(h,k);
    light[k]=shade*72+1.55*(level[k]-30);
    mask[k]=smooth(seen,k);
  }
  const axes=origin=>Array.from({length:n},(_,i)=>(origin+(i+.5)*span/n)/step);
  const X=axes(cx-span/2-x0),Z=axes(cz-span/2-z0);
  const blend=(a,k,u,v)=>(1-v)*((1-u)*a[k]+u*a[k+1])+v*((1-u)*a[k+count]+u*a[k+count+1]);
  return (pixels,i,j,k,grain)=>{
    const x=X[i],z=Z[j], u=x%1,v=z%1,m=Math.floor(z)*count+Math.floor(x);
    let a=blend(mask,m,u,v);
    if(a>=.99)return;
    const y=blend(level,m,u,v),shade=blend(light,m,u,v);
    // A glancing contour line, out of phase with the detailed ground chart.
    const contour=Math.max(0,1-Math.abs((y+.5)%5-2.5)*4);
    const intensity=clamp(27+shade+grain*8+contour*14,2,125);
    a=clamp((a-.18)*1.56+grain*.052,0,1);
    const edge=4*a*(1-a);
    a=a*a*(3-2*a);
    pixels[k]   =pixels[k]*a+(1-a)*(7+intensity*.72)+edge*15;
    pixels[k+1] =pixels[k+1]*a+(1-a)*(19+intensity*.78)+edge*62;
    pixels[k+2] =pixels[k+2]*a+(1-a)*(30+intensity*.79)+edge*52;
  };
}

export function topography(world,water,cx=96,cz=96,span=W,n=Math.min(W,1024)) {
  const survey=planet.pioneer && G.routeAtlas?.survey;
  const fog=survey && orbitalRelief(world,survey,cx,cz,span,n);
  const layer=document.createElement('canvas');
  layer.width=layer.height=n;
  const c=layer.getContext('2d'), img=c.createImageData(n,n);
  const h=new Uint8Array(n*n), id=new Uint8Array(n*n);
  const sample=origin=>Int32Array.from({length:n},(_,i)=>wrapi(Math.floor(origin-span/2+(i+.5)*span/n)));
  const xx=sample(cx),zz=sample(cz);
  for(let j=0,k=0;j<n;j++) for(let i=0;i<n;i++,k++){
    const x=xx[i],z=zz[j], y=world.floorY(x,z);
    h[k]=y; id[k]=world.get(x,y,z);
  }
  // North-west illumination with a long cast shadow and a second,
  // wider slope sample. No painted regions or gridded procedural overlay.
  const m=span/n, r=Math.max(2,Math.round(5/m)), far=3*r;
  const index=i=>span===W ? (i+n)%n : clamp(i,0,n-1);
  for(let j=0,k=0;j<n;j++){
    const row=j*n, a=index(j-1)*n,b=index(j+1)*n,lo=index(j-r)*n,hi=index(j+r)*n;
    const horizon=index(j-far)*n;
    for(let i=0;i<n;i++,k++){
      const y=h[k],u=index(i-r),v=index(i+r),left=index(i-1),right=index(i+1);
      const dx=(h[row+right]-h[row+left]+(h[row+v]-h[row+u])*2/r)/(4*m);
      const dz=(h[b+i]-h[a+i]+(h[hi+i]-h[lo+i])*2/r)/(4*m);
      const slope=(.73*dx+.52*dz+.63)/Math.sqrt(1+dx*dx+dz*dz);
      const shade=clamp((Math.max(h[lo+u]-y-r*m*.45,h[horizon+index(i-far)]-y-far*m*.45))/(6*m+2),0,1);
      const peak=clamp((4*y-h[row+u]-h[row+v]-h[lo+i]-h[hi+i])*.035,-.19,.23);
      const grain=(((Math.imul(xx[i]+3245,73856093)^Math.imul(zz[j]+71,19349663))>>>8)&255)/255-.5;
      const line=Math.floor(y/6)!==Math.floor(h[a+i]/6)||Math.floor(y/6)!==Math.floor(h[row+left]/6);
      let value=.63+.5*slope+.012*(y-28)+peak-.34*shade+.105*grain-(line?.059:0);
      const wet=y<water;
      if(wet)value=.65+.5*clamp(1-(water-y)/10,0,1)+.05*grain;
      const base=wet?river:material[id[k]]||rock;
      const cool=1-clamp(value,0,1);
      img.data[k*4]=base[0]*value+14*cool;
      img.data[k*4+1]=base[1]*value+20*cool;
      img.data[k*4+2]=base[2]*value+35*cool;
      img.data[k*4+3]=255;
      if(fog)fog(img.data,i,j,k*4,grain);
    }
  }
  c.putImageData(img,0,0);
  return layer;
}

// Translate each segment to its closest image. Split at the paper edges
// instead of connecting two different sides with a false straight road.
export function trace(ctx,points,cam) {
  const {x,z,scale}=cam;
  let prev;
  for(const p of points){
    const u=256+scale*wdelta(p.x,x), v=256+scale*wdelta(p.z,z);
    if(!prev||Math.abs(u-prev[0])>W*scale/2||Math.abs(v-prev[1])>W*scale/2)ctx.moveTo(u,v);
    else ctx.lineTo(u,v);
    prev=[u,v];
  }
}
function tracks(ctx,survey,cam,weight=1) {
  ctx.beginPath();
  for(const path of survey.paths)trace(ctx,path,cam);
  ctx.lineJoin=ctx.lineCap='round';
  ctx.strokeStyle='#0a1924d9';ctx.lineWidth=4.2*weight;ctx.stroke();
  ctx.strokeStyle='#80f4d2';ctx.lineWidth=2*weight;ctx.stroke();
}

// A return locates a broad sector, never the exact measurement point.
// No hit area is registered until a crew member finds the site in person.
function signalSectors(ctx,atlas,cam,xy) {
  ctx.save();
  const width=Math.min(96,W/12);
  const snap=x=>width*(Math.floor(x/width)+.5);
  for(const site of atlas.fields) {
    if(atlas.seen(site))continue;
    const [x,y]=xy({x:snap(site.x),z:snap(site.z)});
    const r=.76*width*cam.scale;
    if(x<-r||y<-r||x>512+r||y>512+r)continue;
    const glow=ctx.createRadialGradient(x,y,0,x,y,r*1.28);
    glow.addColorStop(0,'#ffbc6012');glow.addColorStop(.66,'#ffc47829');glow.addColorStop(1,'#ffc47800');
    ctx.fillStyle=glow;ctx.fillRect(x-2*r,y-2*r,4*r,4*r);
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);
    ctx.setLineDash([3,5]);ctx.strokeStyle='#ffdb9cb3';ctx.lineWidth=1;ctx.stroke();ctx.setLineDash([]);
    if(r<65){
      ctx.fillStyle='#14202cbf';ctx.beginPath();ctx.arc(x,y,8,0,2*Math.PI);ctx.fill();
      ctx.fillStyle='#ffdaa0';ctx.font='bold 12px sans-serif';ctx.fillText('?',x,y+.5);
    }
  }
  ctx.restore();
}

function pin(ctx,x,y) {
  ctx.save();ctx.translate(x,y);
  ctx.strokeStyle='#122331';ctx.lineWidth=3;
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-18);ctx.lineTo(15,-13);ctx.lineTo(0,-8);
  ctx.stroke();ctx.fillStyle='#ffb253';ctx.fill();
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-18);ctx.strokeStyle='#ffe8bf';ctx.lineWidth=1.5;ctx.stroke();
  ctx.restore();
}

export function wildlifeLegend(){
  return '발자국 친화　! 위험　♥ 펫　'+(G.input?.touchMode?'더보기 → 생물 관찰 · 동행':'G 관찰 · P 동행');
}

// Draw only on the chart. Paw prints never become route targets or pin hit areas.
// All reserved rectangles are [centre x, centre y, half width, half height] on 512 px.
export function wildlifeMarks(ctx,xy,reserved,names=true) {
  if(!G.wildlife)return;
  const atlas=G.routeAtlas, survey=atlas?.survey;
  const fits=(x,y,w,h)=>x>=w&&y>=h&&x<=512-w&&y<=512-h&&
    !reserved.some(([u,v,a,b])=>Math.abs(x-u)<w+a+2&&Math.abs(y-v)<h+b+2);
  ctx.save();
  ctx.font='bold 12px sans-serif';ctx.textBaseline='middle';ctx.textAlign='center';
  // Reserve room for the companion and nearby threats before herd labels.
  const priority=a=>a.pet?2:a.hostile?1:0;
  const markers=[...G.wildlife.markers()].sort((a,b)=>priority(b)-priority(a));
  for(const animal of markers){
    if(!animal.pet&&survey&&(!survey.known(animal.x,animal.z)||(animal.id!=='crash'&&!atlas.seen(animal))))continue;
    const [x,y]=xy(animal);
    if(x<0||x>512||y<0||y>512)continue;
    // At planetary scale the landmark and the animal often share one pixel.
    const spot=[[x,y],[x-27,y],[x+27,y],[x,y-27],[x,y+27],
      [x-25,y-25],[x+25,y-25],[x-25,y+25],[x+25,y+25]]
      .find(([u,v])=>fits(u,v,8,8));
    if(!spot)continue;
    const [u,v]=spot, tint=animal.pet?'#ff99bd':animal.hostile?'#ff994d':'#86f8d1';
    const ink='#0c2031';
    ctx.fillStyle=ink;ctx.strokeStyle=tint;ctx.lineWidth=1.2;
    if(u!==x||v!==y){
      // Point the offset badge towards the occupied coordinate.
      const d=Math.hypot(x-u,y-v), dx=(x-u)/d, dy=(y-v)/d;
      ctx.beginPath();ctx.moveTo(u+7*dx-3*dy,v+7*dy+3*dx);
      ctx.lineTo(u+12*dx,v+12*dy);ctx.lineTo(u+7*dx+3*dy,v+7*dy-3*dx);
      ctx.fill();ctx.stroke();
    }
    ctx.beginPath();ctx.arc(u,v,7.8,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle=tint;
    if(animal.pet){
      ctx.beginPath();ctx.moveTo(u,v+4.8);
      ctx.bezierCurveTo(u-10,v-2,u-3,v-7,u,v-3);
      ctx.bezierCurveTo(u+3,v-7,u+10,v-2,u,v+4.8);
      ctx.fill();
    }else if(animal.hostile){
      ctx.fillRect(u-1.3,v-5,2.6,6.4);
      ctx.beginPath();ctx.arc(u,v+4,1.45,0,Math.PI*2);ctx.fill();
    }else for(const [dx,dy,r] of [[-3.5,-2,1.4],[0,-3.7,1.5],[3.5,-2,1.4],[0,2.4,3]]){
      ctx.beginPath();ctx.arc(u+dx,v+dy,r,0,Math.PI*2);ctx.fill();
    }
    reserved.push([u,v,8,8]);
    if(!names)continue;
    const text=animal.name+(animal.observed?' ✓':''), w=ctx.measureText(text).width/2+5;
    const label=[[u+w+11,v],[u-w-11,v],[u,v-20],[u,v+20]]
      .find(([a,b])=>fits(a,b,w,9));
    if(!label)continue;
    const [a,b]=label;
    ctx.fillStyle=ink+'e6';ctx.beginPath();ctx.roundRect(a-w,b-9,2*w,18,4);ctx.fill();
    ctx.fillStyle=tint;ctx.fillText(text,a,b+.5);
    reserved.push([a,b,w,9]);
  }
  ctx.restore();
}

export function paintTerrain(ctx,base,cam) {
  const u=256-cam.scale*wrapi(cam.x-96+W/2);
  const v=256-cam.scale*wrapi(cam.z-96+W/2);
  const span=cam.scale*W;
  ctx.imageSmoothingEnabled=true;
  ctx.imageSmoothingQuality='high';
  for(const dx of [-span,0,span])for(const dy of [-span,0,span]){
    if(u+dx>=512||v+dy>=512||u+dx+span<=0||v+dy+span<=0)continue;
    ctx.drawImage(base,u+dx,v+dy,span+.1,span+.1);
  }
  if(planet.pioneer)return;
  ctx.beginPath();
  for(const route of trails)trace(ctx,route.points,cam);
  ctx.strokeStyle='#27171494';ctx.lineWidth=2.1;ctx.stroke();
  ctx.setLineDash([3.8,2.4]);ctx.strokeStyle='#f7d9a8c9';ctx.lineWidth=1.15;ctx.stroke();ctx.setLineDash([]);
}

// A moving sheet of the same periodic surface as the rover uses.
export function mapView(canvas,atlas,base,onSelect,onPreview) {
  const c=canvas.getContext('2d'), player=G.player;
  const cam={x:96,z:96,scale:512/W};
  const xy=p=>[256+cam.scale*wdelta(p.x,cam.x),256+cam.scale*wdelta(p.z,cam.z)];
  const chart=canvas.parentNode, labels=[], cache=new Map();
  const survey=atlas.survey;
  const stops=atlas.stops;
  const points=atlas.points.filter(p=>p.id!=='pin'||p===atlas.target);
  let gesture,focus,pinchFrame=null;
  const contacts=new Map();
  function paintPinch(){
    pinchFrame=null;
    if(canvas.isConnected)draw(focus);
  }
  function draw(site) {
    if(pinchFrame!==null){
      cancelAnimationFrame(pinchFrame);
      pinchFrame=null;
    }
    focus=site;
    const task=brief(site);
    if(site&&!cache.has(site))cache.set(site,atlas.routeTo(player.p,site));
    const route=cache.get(site);
    onPreview(site,task,route);
    c.setTransform(2,0,0,2,0,0);
    paintTerrain(c,base,cam);
    labels.length=0;
    c.lineJoin='round';
    c.textAlign='center';c.textBaseline='middle';
    if(survey){
      signalSectors(c,atlas,cam,xy);
      tracks(c,survey,cam);
      if(site&&!route) {
        // Dashed means bearing only, not a known pass through the terrain.
        const a=player.p, dx=wdelta(site.x,a.x),dz=wdelta(site.z,a.z);
        c.beginPath();
        trace(c,Array.from({length:65},(_,i)=>({x:a.x+i*dx/64,z:a.z+i*dz/64})),cam);
        c.setLineDash([3,4]);c.strokeStyle='#ffd493';c.lineWidth=1.5;c.stroke();c.setLineDash([]);
      }
      if(atlas.target?.id==='pin')pin(c,...xy(atlas.target));
    }
    if(route) {
      c.beginPath();trace(c,[player.p,...route.path,site],cam);
      c.strokeStyle='#34201ccc';c.lineWidth=5;c.stroke();
      c.strokeStyle='#ffd084';c.lineWidth=2.6;c.stroke();
    }
    c.textAlign='center';c.textBaseline='middle';
    for(const p of stops){
      if(!p.id.startsWith('post-'))continue;
      const [x,y]=xy(p);
      const damaged=survey&&p.active===false;
      c.save();c.translate(x,y);
      if(survey){
        c.beginPath();c.arc(0,0,6,0,2*Math.PI);c.fillStyle='#09232e';c.fill();
        c.strokeStyle=p===site?'#ffbf69':damaged?'#ffa388':'#7ad9c4';c.lineWidth=p===site?2:1;c.stroke();
        if(damaged)c.rotate(Math.PI/4);
      }
      c.beginPath();c.moveTo(-3,0);c.lineTo(3,0);c.moveTo(0,-3);c.lineTo(0,3);
      c.strokeStyle='#12262acc';c.lineWidth=3.4;c.stroke();c.strokeStyle=damaged?'#ffa388':'#97f3dc';c.lineWidth=1.5;c.stroke();
      c.restore();
    }
    const [px,py]=xy(player.p);
    for(const [i,p] of [...atlas.fields,atlas.home].entries()) {
      const [x,y]=xy(p), active=site===p, home=p===atlas.home;
      if(survey&&!home&&!atlas.seen(p))continue;
      const tint=home?'#b3eaff':brief(p).done?'#8debc9':'#ffe1b5';
      if(x<0||x>512||y<0||y>512)continue;
      if(!home){
        c.beginPath();c.arc(x,y,active?13:11,0,2*Math.PI);
        c.fillStyle=active?'#ffcb7c':'#10212bf5';c.fill();
        c.strokeStyle=tint;c.lineWidth=1.4;c.stroke();
        c.font='bold 12px sans-serif';c.fillStyle=active?'#101c23':tint;
        c.fillText(String(i+1).padStart(2,'0'),x,y+.5);
      }else{
        c.fillStyle=tint;c.fillRect(x-4,y-4,8,8);
      }
      c.font='bold 12px sans-serif';
      const name=home?'회수 기지':p.name;
      const w=c.measureText(name).width+13;
      const u=clamp(x,5+w/2,507-w/2);
      const overlapsPlayer=Math.abs(u-px)<w/2+10&&Math.abs(y+25-py)<21;
      const v=y+(y>467||(y>36&&overlapsPlayer)?-25:25);
      labels.push({u,v,w,p});
      c.fillStyle=active?'#ffcb7c':'#131c24df';
      c.beginPath();c.roundRect(u-w/2,v-10,w,20,4);c.fill();
      c.fillStyle=active?'#13202a':tint;c.fillText(name,u,v+.6);
    }
    if(task?.point&&cam.scale>1.4) {
      const [x,y]=xy(task.point);
      c.font='bold 16px sans-serif';c.lineWidth=3;c.strokeStyle='#182334';c.strokeText('◆',x,y);
      c.fillStyle='#fff6b2';c.fillText('◆',x,y);
    }
    const reserved=labels.map(l=>[l.u,l.v,l.w/2,10]);
    for(const p of points)reserved.push([...xy(p),14,14]);
    reserved.push([px,py,12,12],[65,490,60,22],[60,24,55,20],[450,24,55,20]);
    if(task?.point)reserved.push([...xy(task.point),10,10]);
    wildlifeMarks(c,xy,reserved,cam.scale>=1.4);
    c.save();c.translate(px,py);c.rotate(-player.yaw);
    c.beginPath();c.moveTo(0,-11);c.lineTo(8,9);c.lineTo(0,5);c.lineTo(-8,9);c.closePath();
    c.lineWidth=3;c.strokeStyle='#17232b';c.stroke();c.fillStyle='#fff';c.fill();c.restore();
    const meters=[200,100,50,25,10,5].find(n=>n*cam.scale<=92)||5;
    const bar=chart.querySelector('.routeScale');
    bar.textContent=meters+' m';bar.style.width=meters*cam.scale/5.12+'%';
  }
  function zoom(delta,x=256,y=256) {
    const old=cam.scale;
    cam.scale=clamp(old*delta,512/W,512/128);
    cam.x+=(x-256)*(1/old-1/cam.scale);
    cam.z+=(y-256)*(1/old-1/cam.scale);
    if(contacts.size)anchor();
    draw(focus);
  }
  const mouse=e=>{
    const r=canvas.getBoundingClientRect();
    return [(e.clientX-r.left)*512/r.width,(e.clientY-r.top)*512/r.height];
  };
  function grip(){
    const [a,b]=contacts.values();
    if(!b)return [a[0],a[1],1];
    return [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))];
  }
  // Anchor a world point to the midpoint. Adding or lifting a finger starts
  // a new transform at the current view, never another tap.
  function anchor(tapRadius=0){
    const [u,v,span]=grip();
    gesture={u,v,span,tapRadius,scale:cam.scale,
      x:cam.x+(u-256)/cam.scale,z:cam.z+(v-256)/cam.scale};
  }
  function release(e){
    if(!contacts.delete(e.pointerId))return;
    if(contacts.size)anchor();
    else {
      gesture=null;
      // Keep label hit areas in sync for a tap before the next frame.
      if(pinchFrame!==null)draw(focus);
    }
  }
  function hit([x,y]){
    const label=labels.findLast(l=>Math.abs(x-l.u)<=l.w/2&&Math.abs(y-l.v)<=10);
    if(label)return label.p;
    // At planetary scale several markers can share a hit area.
    let best, distance=Infinity, flag;
    for(const s of points){
      const [u,v]=xy(s), dx=x-u, dy=y-v;
      const d=Math.hypot(dx,dy);
      if(d<distance && d<(s.id.startsWith('post-')?7:14)){
        best=s;distance=d;
      }
      // The pennant drawn by pin() extends beyond its base's tap radius.
      if(s.id==='pin' && dx>=-2 && dx<=16 && dy>=-19 && dy<=-7)flag=s;
    }
    return best||flag;
  }
  canvas.onwheel=e=>{
    e.preventDefault();e.stopPropagation();zoom(Math.exp(-clamp(e.deltaY,-200,200)*.004),...mouse(e));
  };
  canvas.onpointerdown=e=>{
    if(e.button!==0)return;
    // Removing the map to show help sends lostpointercapture to the
    // document. Drop those fingers before starting a new tap or pinch.
    for(const id of contacts.keys()) if(!canvas.hasPointerCapture(id)) contacts.delete(id);
    canvas.setPointerCapture(e.pointerId);
    contacts.set(e.pointerId,mouse(e));
    const touch=e.pointerType==='touch';
    const single=contacts.size===1&&(!touch||e.isPrimary!==false);
    anchor(single?(touch?5*512/canvas.getBoundingClientRect().width:3):0);
  };
  canvas.onpointermove=e=>{
    const pos=mouse(e);
    if(gesture) {
      if(!contacts.has(e.pointerId))return;
      contacts.set(e.pointerId,pos);
      const [u,v,span]=grip();
      if(Math.hypot(u-gesture.u,v-gesture.v)<gesture.tapRadius)return;
      gesture.tapRadius=0;
      cam.scale=clamp(gesture.scale*span/gesture.span,512/W,512/128);
      cam.x=gesture.x-(u-256)/cam.scale;
      cam.z=gesture.z-(v-256)/cam.scale;
      // Both fingers can move before one paint. Keep each transform for re-anchoring.
      if(contacts.size>1)pinchFrame??=requestAnimationFrame(paintPinch);
      else draw(focus);
      return;
    }
    const p=hit(pos);
    canvas.style.cursor=p?'pointer':survey?'crosshair':'grab';
    if((p||atlas.target)!==focus)draw(p||atlas.target);
  };
  canvas.onpointerup=e=>{
    if(!contacts.has(e.pointerId))return;
    const pos=mouse(e);
    const click=e.button===0&&Math.hypot(pos[0]-gesture.u,pos[1]-gesture.v)<gesture.tapRadius;
    release(e);
    if(contacts.size)return;
    if(survey)chart.closest('.routeMap')?.focus({preventScroll:true});
    if(!click||pos.some(v=>v<0||v>512))return;
    const p=hit(pos);
    if(p)onSelect(p);
    else if(survey)atlas.pin(wrapi(cam.x+(pos[0]-256)/cam.scale),wrapi(cam.z+(pos[1]-256)/cam.scale));
  };
  canvas.onpointercancel=canvas.onlostpointercapture=release;
  canvas.onpointerleave=()=>{if(!gesture)draw(atlas.target);};
  chart.querySelector('.closer').onclick=()=>zoom(1.6);
  chart.querySelector('.farther').onclick=()=>zoom(1/1.6);
  chart.querySelector('.center').onclick=()=>{
    cam.x=player.p.x;cam.z=player.p.z;cam.scale=512/W;
    if(contacts.size)anchor();
    draw(atlas.target);
  };
  return draw;
}

// Local sheet. Use metre coordinates for all symbols, including survey targets
// on the other side of a world seam. Draw the player above this layer in HUD.
export function localSurvey(ctx,atlas,player,reserved=[]) {
  const cam={x:player.x,z:player.z,scale:2};
  const xy=s=>[256+2*wdelta(s.x,cam.x),256+2*wdelta(s.z,cam.z)];
  const range=s=>Math.hypot(wdelta(s.x,cam.x),wdelta(s.z,cam.z));
  const nearby=atlas.stops.filter(s=>xy(s).every(v=>v>=0&&v<=512));
  nearby.sort((a,b)=>range(a)-range(b));
  const sites=nearby.filter(s=>atlas.fields.includes(s));
  const mission=sites.includes(atlas.target)&&!brief(atlas.target).done
    ? atlas.target : sites.find(s=>!brief(s).done);
  const active=mission&&brief(mission).point;
  ctx.save();
  ctx.scale(ctx.canvas.width/512,ctx.canvas.height/512);
  if(atlas.survey){
    tracks(ctx,atlas.survey,cam,1.4);
    if(atlas.target)pin(ctx,...xy(atlas.target));
    const cv=ctx.canvas;
    cv.style.cursor='crosshair';
    cv.onclick=e=>{
      const r=cv.getBoundingClientRect();
      atlas.pin(wrapi(cam.x+256*((e.clientX-r.left)/r.width-.5)),
                wrapi(cam.z+256*((e.clientY-r.top)/r.height-.5)));
    };
  } else {
    ctx.beginPath();
    for(const route of trails)trace(ctx,route.points,cam);
    ctx.strokeStyle='#36201c88';ctx.lineWidth=5;ctx.stroke();
    ctx.strokeStyle='#fbe2b7ce';ctx.lineWidth=2;ctx.setLineDash([5,5]);ctx.stroke();ctx.setLineDash([]);
  }
  ctx.font='bold 14px sans-serif';ctx.textBaseline='middle';
  ctx.lineJoin='round';ctx.lineWidth=4;ctx.strokeStyle='#13202a';
  function mark(s,glyph,text,color,offset) {
    const [x,z]=xy(s);
    if(x<0||x>512||z<0||z>512)return;
    reserved.push([x,z,8,8]);
    ctx.textAlign='center';ctx.fillStyle=color;
    ctx.strokeText(glyph,x,z);ctx.fillText(glyph,x,z);
    if(!text)return;
    const half=ctx.measureText(text).width/2+4;
    const u=clamp(x,half,512-half),v=clamp(z+offset,10,502);
    reserved.push([u,v,half,10]);
    ctx.strokeText(text,u,v);ctx.fillText(text,u,v);
  }
  const above=active&&xy(active)[1]<xy(mission)[1];
  for(const s of nearby){
    const field=atlas.fields.includes(s);
    const target=field&&atlas.survey;
    if(atlas.survey&&s.active===false)mark(s,'×','지반 손상','#ffa388',19);
    else mark(s,target?'●':'✚',field?s.name:'',target?'#ffd18d':'#94f5da',above?19:-19);
  }
  if(active){
    const level=elevation(active,player);
    mark(active,'◆',level?'조사 지점 · '+level:'조사 지점','#ffe19b',above?-19:19);
  }
  ctx.restore();
  return [...sites,...nearby.filter(s=>!sites.includes(s))].slice(0,4);
}
