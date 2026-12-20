import * as T from 'three';
import { cut } from '../cuts.js';
import { G } from '../core/state.js';
import { near, wdelta, wrapf, clamp } from '../core/constants.js';
import { withinDrillReach } from './deposits.js';
import { depositLayer } from './ore-guidance.js';
import { BLOCKS } from '../data/blocks.js';
import { curveMaterial } from '../render/curve.js';

const cyan=0x61ecff, amber=0xffb656, red=0xff6045;
const state=new WeakMap();
const direction=['북','북동','동','남동','남','남서','서','북서'];

function marker(parent,geo,color,overlay=false){
  const m=new T.Mesh(geo,curveMaterial(new T.MeshBasicMaterial({
    color,side:T.DoubleSide,transparent:true,depthWrite:false,depthTest:!overlay
  })));
  m.renderOrder=overlay?23:9;
  parent.add(m);
  return m;
}
function ring(parent,color,overlay){
  return marker(parent,new T.RingGeometry(.935,1,72).rotateX(-Math.PI/2),color,overlay);
}

// Entities.scan visits every column from -14 to +14, including all four corners.
const scanHalfWidth=14.5;
function scanWave(){
  const geo=new T.RingGeometry(.965,1,72);
  const pos=geo.attributes.position;
  // Keep subdivisions along each edge for the planet curvature shader.
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i);
    const k=Math.hypot(x,y)/Math.max(Math.abs(x),Math.abs(y));
    pos.setXY(i,x*k,y*k);
  }
  return geo.rotateX(-Math.PI/2);
}

// Two small reusable world labels. Only redraw the texture when a reading changes.
function readout(parent){
  const canvas=document.createElement('canvas');
  canvas.width=640;canvas.height=82;
  const c=canvas.getContext('2d'),map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const sprite=new T.Sprite(curveMaterial(new T.SpriteMaterial({map,depthTest:false,depthWrite:false})));
  sprite.renderOrder=26;
  parent.add(sprite);
  let last='';
  return (pos,text,tint)=>{
    if(last!==text+tint){
      last=text+tint;
      c.clearRect(0,0,640,82);
      c.font='bold 33px "Malgun Gothic", sans-serif';
      const width=Math.min(632,c.measureText(text).width+48);
      c.fillStyle='rgba(7,19,27,.9)';
      c.fillRect(320-width/2,4,width,74);
      c.fillStyle=tint;c.fillRect(320-width/2,4,6,74);
      c.textAlign='center';c.textBaseline='middle';
      c.fillText(text,320,42,584);map.needsUpdate=true;
    }
    sprite.position.copy(pos);
    const h=clamp(G.camera.position.distanceTo(pos)*.064,.25,1.4);
    sprite.scale.set(h*640/82,h,1);
  };
}

function create(){
  const root=new T.Group(),guide=new T.Group(),scan=new T.Group();
  root.name='Lumi survey';root.add(guide,scan);G.scene.add(root);
  const path=new T.Shape();
  path.moveTo(-.35,-.2);path.lineTo(0,.1);path.lineTo(.35,-.2);
  path.lineTo(.35,-.02);path.lineTo(0,.29);path.lineTo(-.35,-.02);path.closePath();
  const geo=new T.ShapeGeometry(path).rotateX(-Math.PI/2);
  const arrows=Array.from({length:5},()=>marker(guide,geo,amber,true));
  const beacon=ring(guide,amber,true),alert=ring(guide,red,true);
  const wave=scanWave();
  const waves=Array.from({length:3},()=>marker(scan,wave,cyan,true));
  const reading=new T.Group();
  scan.add(reading);
  const ping=ring(reading,cyan,true);
  const rod=marker(reading,new T.CylinderGeometry(.028,.028,1,6),cyan,true);
  return {root,guide,scan,arrows,beacon,alert,waves,reading,ping,rod,
    say:readout(guide),report:readout(reading),point:new T.Vector3(),origin:new T.Vector3()};
}

const lowOxygen=p=>p.lowO2||p.o2<p.maxO2*.25;
export function lumiDanger(p){
  return lowOxygen(p)||G.events?.danger||p.hp<p.maxHp*.25;
}

// Both the drone and its arrows follow the same live deposit after mining.
// A fixed destination (e.g. the ship) stays where the player requested it.
export function lumiGuidePin(task){
  if(lumiDanger(G.player))return null;
  if(task&&!task.auto){
    if(task.kind!=='guide')return null;
    if(task.target?.resolve)return task.target.resolve();
    if(!task.target?.key||!G.rally)return task.target;
  }else if(!G.rally?.need)return null;
  return G.rally.waypoint();
}

function updateGuide(v,p,scanning){
  const danger=lumiDanger(p);
  if(!danger&&p.lumiTask?.auto&&p.lumiTask.kind==='warning')p.lumiTask=null;
  const task=p.lumiTask;
  const pin=scanning?null:lumiGuidePin(task);
  if(task?.kind==='guide'&&!pin&&(!danger||task.auto))p.lumiTask=null;
  if(!danger&&!pin)return;
  v.guide.visible=true;
  v.alert.visible=!!danger;
  v.beacon.visible=!danger;
  for(const arrow of v.arrows)arrow.visible=false;
  if(danger){
    if(!p.lumiTask){
      p.assistDrone('warning');
      p.lumiTask.auto=true;
    }
    const pos=p.drone.group.position;
    v.alert.position.copy(pos).y-=.21;
    v.alert.scale.setScalar(.48+.12*Math.sin(G.t*8));
    v.say(v.point.copy(pos).setY(pos.y+.67),lowOxygen(p)?'루미  ·  산소 부족':p.hp<p.maxHp*.25?'루미  ·  체력 위험':'루미  ·  주변 위험','#ff967e');
    return;
  }
  if(!task){
    p.assistDrone('guide',pin);
    p.lumiTask.auto=true;
  }
  const dx=wdelta(pin.x,p.p.x),dz=wdelta(pin.z,p.p.z),dist=Math.hypot(dx,dz);
  const y=(pin.y??G.world.floorY(pin.x,pin.z)+1)+(pin.depth||0);
  const yaw=Math.atan2(-dx,-dz);
  const scale=Math.min(1,dist/4);
  for(let i=0;i<v.arrows.length;i++){
    const arrow=v.arrows[i],d=(1.08+i*1.4)*scale;
    if(d>=dist-.47||dist<1)continue;
    const x=p.p.x+dx*d/dist,z=p.p.z+dz*d/dist;
    const floor=G.world.floorY(Math.floor(x),Math.floor(z))+1;
    arrow.visible=true;
    arrow.position.set(x,clamp(floor,p.p.y-.65,p.p.y+1.25)+.22,z);
    arrow.rotation.y=yaw;
    arrow.scale.setScalar(.76*scale);
    arrow.material.opacity=.55+.36*Math.sin(G.t*5-i*1.34);
  }
  v.beacon.position.set(p.p.x+dx,y+.09,p.p.z+dz);
  v.beacon.scale.setScalar(.59+.11*Math.sin(G.t*4));
  v.beacon.visible=dist<18;
  const pos=p.drone.group.position;
  v.say(v.point.copy(pos).setY(pos.y+.6),'루미  ·  '+pin.label+'  '+Math.round(dist)+'m','#ffd293');
}

function updateScan(v,p){
  const marks=G.entities.scanMarks;
  if(v.marks!==marks){
    v.marks=marks;
    v.origin.set(wrapf(Math.floor(p.p.x)+.5),p.p.y+.22,wrapf(Math.floor(p.p.z)+.5));
    v.samples=marks.map(({s})=>{
      const {x,y,z}=s.position;
      return {x:wrapf(x),y,z:wrapf(z),id:G.world.get(Math.floor(x),Math.floor(y),Math.floor(z))};
    });
    v.start=G.t;
  }
  if(!marks.length)return false;
  const t=G.t-v.start;
  v.scan.visible=true;
  const origin=v.origin;
  v.waves.forEach((wave,i)=>{
    const a=(t-i*.52)/1.65;
    wave.visible=a>0&&a<1;
    wave.position.set(near(origin.x,p.p.x),origin.y,near(origin.z,p.p.z));
    // Reach the outer columns while the pulse is still visible, then fade in place.
    wave.scale.setScalar(scanHalfWidth*clamp(a/.85,0,1));
    wave.material.opacity=.45*clamp((1-a)/.35,0,1);
  });
  const target=v.samples.find(m=>G.world.get(Math.floor(m.x),Math.floor(m.y),Math.floor(m.z))===m.id);
  if(!target){v.scan.visible=false;return false;}
  // Leave the scan wave intact. Underwater, the focused block and oxygen
  // warning already have their own readouts beside the pilot.
  const hit=p.outline?.visible && !p.placement && p.target;
  const focused=hit && hit.y+.5===target.y && wrapf(hit.x+.5)===target.x && wrapf(hit.z+.5)===target.z;
  v.reading.visible=!(p.submerged && (focused || lowOxygen(p)));
  if(!v.reading.visible)return true;
  const dx=wdelta(target.x,p.p.x),dz=wdelta(target.z,p.p.z);
  // A cave ceiling is not overburden on an exposed crystal.
  const top=G.world.groundY(Math.floor(target.x),Math.floor(target.z))+1;
  const visible=top>p.p.y+2 && withinDrillReach(target.x,target.y,target.z);
  const oreTop=Math.floor(target.y)+1;
  const floor=visible?oreTop:top;
  const depth=Math.max(0,floor-oreTop);
  v.ping.position.set(p.p.x+dx,floor+.1,p.p.z+dz);
  v.ping.scale.setScalar(.62+.16*Math.sin(t*5));
  v.rod.position.copy(v.ping.position).y=(floor+target.y+.25)/2;
  v.rod.scale.y=Math.max(.25,floor-target.y+.25);
  v.rod.material.opacity=.77;
  const bearing=direction[(Math.round(Math.atan2(dx,-dz)*4/Math.PI)+8)%8];
  const label=BLOCKS[target.id]?.name||'광물';
  const point=v.point.copy(p.drone.group.position);
  // The existing scan toast occupies the top of the view during ascent.
  point.y-=.62;
  const layer=depositLayer(oreTop,depth,visible?'노출':'지표');
  v.report(point,label+'  ·  '+bearing+' '+Math.round(Math.hypot(dx,dz))+'m  ·  '+layer,'#8aeaff');
  return true;
}

export function updateSurvey(dt){
  if(!cut(4)&&!cut(7))return;
  const p=G.player;
  let v=state.get(G.scene);
  const enabled=G.mode==='play'&&!p.hidden&&!p.dead&&!G.expedition?.riding;
  if(v)v.root.visible=enabled;
  if(!enabled||!dt)return;
  if(!v){v=create();state.set(G.scene,v);}
  v.guide.visible=v.scan.visible=false;
  // A new guide command takes precedence over a previous scan's lingering marks.
  const requested=cut(4)&&p.lumiTask?.kind==='guide'&&!p.lumiTask.auto;
  const scanning=cut(7)&&!requested&&updateScan(v,p);
  if(cut(4))updateGuide(v,p,scanning);
}
