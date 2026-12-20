import * as T from 'three';
import { mineralKit, mineralSkin, mineralUV } from './kite-kit.js';
import { normalizeKit } from './kite-config.mjs';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import jets from './engines.json' with { type: 'json' };
import { cutLine } from './damage.mjs';
import { curveObject } from '../render/curve.js';

// Wing spar height, chord centre and thickness in the six hull frames.
const spars=[[0,1.91,.65],[.015,1.21,.17],[.065,1.23,.92],[.04,.98,.23],[.04,1.28,.65],[-.13,1.53,.1]];
const name='Rally equipment';
const dark=0x1a2634,metal=0x778c9e,white=0xe4e6dc,amber=0xff972d,ice=0x59faff;

// Batch each breakaway section separately. The detached wing must never
// leave an unsupported engine jacket or launcher flying beside the pilot.
const originalScales=new WeakMap();
export function raceKit(rig,ix,levels,ground=false,kitChoice){
  if(ix===0)kitChoice=normalizeKit(kitChoice,levels);
  if(originalScales.has(rig)){
    rig.scale.copy(originalScales.get(rig));
    originalScales.delete(rig);
  }
  if(ix===0 && kitChoice?.frame==='compact'){
    originalScales.set(rig,rig.scale.clone());
    rig.scale.multiplyScalar(.8);
  }
  const old=rig.getObjectByName(name);
  if(old){
    old.removeFromParent();
    const materials=new Set();
    old.traverse(o=>{o.geometry?.dispose();if(o.material)materials.add(o.material);});
    for(const m of materials)m.dispose();
  }
  const {drive,guard,salvo,trim}=levels;
  if(!drive&&!guard&&!salvo&&!trim)return;
  const kit=new T.Group();kit.name=name;rig.add(kit);
  const skin=ix===0?mineralSkin():new T.MeshStandardMaterial({vertexColors:true,roughness:.35,metalness:.48});
  let light,glass;
  const sections=[new T.Group(),new T.Group(),new T.Group()];
  kit.add(...sections);
  const batches=sections.map(()=>[[],[],[]]);
  const tint=new T.Color();
  function part(section,shape,color,x,y,z,rx=0,ry=0,rz=0,glow=color===ice){
    shape.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    const geo=shape.index?shape.toNonIndexed():shape;
    if(ix===0&&!glow)mineralUV(geo,color);
    else geo.deleteAttribute('uv');
    const rgb=new Float32Array(geo.attributes.position.count*3);
    tint.setHex(color);
    if(glow===true)tint.multiplyScalar(ix===0?1.18:2.15);
    for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i);
    geo.setAttribute('color',new T.BufferAttribute(rgb,3));
    batches[section][glow==='glass'?2:glow?1:0].push(geo);
  }
  const tube=(a,b,h)=>new T.CylinderGeometry(a,b,h,12);
  const box=(...s)=>new T.BoxGeometry(...s);
  if(ix===0)mineralKit(levels,jets[ix],part,kitChoice);
  if(ix!==0 && drive)for(const [x,y,z,r] of jets[ix]){
    const slot=Math.abs(x)<cutLine[ix]?0:x<0?1:2;
    // Vented plasma jackets taper back to the original exhaust aperture.
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      const lip=(start,end,radius,depth,color)=>{
        const g=new T.CylinderGeometry(radius*r,(radius+.12)*r,(end-start)*r,5,1,true,a,.64);
        part(slot,g,color,x,y,z+(start+end)*r/2,Math.PI/2);
        const q=a+.32;
        if(depth)part(slot,box(.26*r,.23*r,depth*r),metal,x+r*radius*Math.sin(q),y-r*radius*Math.cos(q),z+r*.62,0,0,q);
      };
      lip(.06,.89,1.09,.96,dark);
      lip(.27,.58,1.25,0,amber);
      if(drive>1)lip(.86,1.49,1.01,0,white);
    }
    for(let i=0;i<drive;i++)part(slot,new T.TorusGeometry(r*1.03,r*.095,6,32),ice,x,y,z+r*(.91+i*.6));
  }
  const [y,z,h]=spars[ix],root=cutLine[ix],top=y+h*.5;
  if(ix!==0)for(const sign of [-1,1]){
    const slot=sign<0?1:2;
    const panel=(color,x,height,aft,w,depth,length,angle=0)=>
      part(slot,box(w,depth,length),color,sign*x,top+height,z+aft,0,sign*angle);
    if(guard){
      // Overlapping swept ceramic scales, with a luminous inset at each seam.
      for(let i=0;i<guard+1;i++){
        const x=root+.23+i*.39, aft=-.23+i*.31;
        panel(dark,x,.01,aft,.53,.26,1.82,.16);
        panel(i===0?metal:white,x,.16,aft,.45,.16,1.66,.16);
        panel(ice,x,.248,aft+.52,.38,.025,.1,.16);
        panel(dark,x,.247,aft-.28,.19,.025,.64,.16);
      }
    }
    if(trim){
      const x=root+.08;
      panel(dark,x,.19,.75,.28,.28,.96);
      for(let i=0;i<trim;i++){
        const p=x+i*.27;
        part(slot,box(.077,.82,1.11),metal,sign*p,top+.47,z+.95,.51,0,-sign*.28);
        part(slot,box(.086,.092,1.13),ice,sign*(p+.1),top+.79,z+1.13,.51,0,-sign*.28);
      }
    }
    if(salvo){
      const center=root+(ix===1?1.84:.78), aft=z+.53;
      const rackY=y-h*.5-.28;
      part(slot,box(.28,.48,1.16),metal,sign*center,rackY+.19,aft);
      part(slot,box(.78,.15,1.76),dark,sign*center,rackY,aft);
      for(let i=0;i<salvo*2;i++){
        const x=sign*(center+(i%2?1:-1)*.188),py=rackY-.19-.314*Math.floor(i/2);
        const round=(geo,color,d)=>part(slot,geo,color,x,py,aft+d,Math.PI/2);
        round(tube(.148,.148,1.89),white,0);
        round(tube(.15,.014,.48),amber,-1.17);
        round(tube(.16,.16,.2),amber,.58);
        round(tube(.18,.15,.25),dark,1.01);
        round(tube(.095,.095,.03),ice,1.14);
      }
    }
  }
  for(const [j,section] of sections.entries())for(const [i,parts] of batches[j].entries()){
    if(!parts.length)continue;
    // Only the ice emitter needs a transparent pass. Keep it out of the
    // opaque batch so its faces never write over the clamps or glowing core.
    let material=skin;
    if(i===1)material=light??=new T.MeshBasicMaterial({vertexColors:true});
    if(i===2)material=glass??=new T.MeshStandardMaterial({vertexColors:true,
      transparent:true,depthWrite:false,opacity:.52,roughness:.19,metalness:.04});
    const mesh=new T.Mesh(mergeGeometries(parts),material);
    mesh.userData.noContact=true;
    section.add(mesh);
  }
  if(ground)curveObject(kit);
  return ({hull=0,left=0,right=0}={})=>{
    kit.visible=hull<1;
    sections[1].visible=left<.75;
    sections[2].visible=right<.75;
  };
}
