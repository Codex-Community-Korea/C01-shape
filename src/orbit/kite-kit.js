// KITE 01. Keep the fittings on the same breakaway spar as their mounts.
// Coordinates follow the flight hull in metres, with the nose pointing at -Z.
import * as T from 'three';
import { ITEMS } from '../data/content.js';

// Use the vein colours from render/outcrops, desaturated beside the hull paint.
// Only a few light pipes and exposed seams retain the crystal and meteor hues.
const iron=0xbe693b, titanium=0xa7b9ce, silica=0xebe3da, frost=0x89bdca;
const ceramic=0xe9e2d7, frame=0x202935, steel=0x637183;
const ore=(key,tint,amount)=>new T.Color(ITEMS[key].icon.c1).lerp(new T.Color(tint),amount).getHex();
const aurora=ore('crystal',0x938fa0,.79), iridium=ore('iridium',0x584352,.52);
const ember=0xe39b59, core=0x9ccdd6;
const finishes=[
  // pigment, roughness, metalness
  [frame,.55,.44], [steel,.38,.68], [ceramic,.36,.34], [iron,.63,.34],
  [titanium,.28,.72], [silica,.31,.13], [iridium,.35,.67], [frost,.22,.06]
];
const tile=64;
let finishData;
function makeFinish(){
  // Share immutable texels, never GPU handles, across the workshop, wreck and flight.
  const pixels=tile*tile*finishes.length*4;
  const paint=new Uint8Array(pixels), metal=new Uint8Array(pixels);
  let seed=54369;
  const grain=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)-.5;
  for(const [row,[pigment,rough,metallic]] of finishes.entries()){
    for(let y=0;y<tile;y++){
      const brush=grain();
      for(let x=0;x<tile;x++){
        const i=((row*tile+y)*tile+x)*4;
        const vein=Math.sin(x*.21+y*.32+Math.cos(x*.36-y*.22));
        const fleck=grain();
        let relief=fleck*.05;
        if(pigment===iron)relief+=.15*fleck+.08*vein;
        if(pigment===iridium)relief+=vein>.86?.13:-.04;
        if(pigment===titanium||pigment===steel)relief+=brush*.15;
        if(pigment===frost||pigment===silica)relief+=vein>.91?.06:-.015;
        const tone=Math.min(255,Math.round(233+relief*205));
        paint[i]=paint[i+1]=paint[i+2]=tone;
        metal[i+1]=Math.round((rough-relief*.7)*255);
        metal[i+2]=Math.round(metallic*255);
        paint[i+3]=metal[i+3]=255;
      }
    }
  }
  return [paint,metal];
}

export function mineralSkin(){
  const [paint,metal]=(finishData??=makeFinish()).map(data=>{
    const texture=new T.DataTexture(data,tile,tile*finishes.length);
    texture.wrapS=T.RepeatWrapping;
    texture.generateMipmaps=true;
    texture.magFilter=T.LinearFilter;
    texture.minFilter=T.LinearMipmapLinearFilter;
    texture.needsUpdate=true;
    return texture;
  });
  const skin=new T.MeshStandardMaterial({vertexColors:true,map:paint,bumpMap:paint,bumpScale:.009,
    roughness:1,metalness:1,roughnessMap:metal,metalnessMap:metal});
  // Ground recovery and orbit also dispose the material directly. Multiple
  // sections may share it, so the textures must only be released once.
  function release(){
    skin.removeEventListener('dispose',release);
    paint.dispose();
    metal.dispose();
  }
  skin.addEventListener('dispose',release);
  return skin;
}

export function mineralUV(geo,color){
  const row=Math.max(0,finishes.findIndex(([c])=>c===color));
  const p=geo.attributes.position;
  const uv=new T.BufferAttribute(new Float32Array(p.count*2),2);
  for(let i=0;i<p.count;i++){
    const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i);
    // Project along the hull. Leave a gutter between finishes for minification.
    uv.setXY(i,z*1.65+y*.4,(row+.29+x*.105+y*.081)/finishes.length);
  }
  geo.setAttribute('uv',uv);
}

// A chamfered housing with a tapered nose and a short return at the tail.
function fairing(w,h,d){
  const positions=[],index=[];
  for(const [z,k] of [[-.5,.49],[-.28,1],[.34,1],[.5,.74]]){
    for(const [x,y] of [[1,.56],[.66,1],[-.66,1],[-1,.56],[-1,-.56],[-.66,-1],[.66,-1],[1,-.56]])
      positions.push(x*k*w*.5,y*k*h*.5,z*d);
  }
  for(let j=0;j<24;j++){
    const next=j%8===7?j-7:j+1;
    index.push(j,next,j+8,next,next+8,j+8);
  }
  for(let i=1;i<7;i++)index.push(0,i+1,i,24,24+i,25+i);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setIndex(index);
  const flat=geometry.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

function blade(span,height,chord,sweep){
  const shape=new T.BoxGeometry(span,height,chord);
  const p=shape.attributes.position;
  for(let i=0;i<p.count;i++)if(p.getY(i)>0){
    p.setX(i,p.getX(i)*.61);
    p.setZ(i,p.getZ(i)*.48+sweep);
  }
  shape.computeVertexNormals();
  return shape;
}

function engine([x,y,z,r],level,part){
  const slot=x===0?0:x<0?1:2;
  const long=level===2, end=long?1.34:.78;
  const casing=(start,stop,front,back,c,angle=0,arc=Math.PI*2)=>{
    const shape=new T.CylinderGeometry(back*r,front*r,(stop-start)*r,arc<1?3:24,1,true,angle,arc);
    part(slot,shape,c,x,y,z+(start+stop)*r*.5,Math.PI/2);
  };
  const lip=(at,inner,outer,c,lit=false)=>
    part(slot,new T.RingGeometry(inner*r,outer*r,24),c,x,y,z+at*r,0,0,0,lit);
  casing(-.37,end,1.08,.89,frame);
  casing(-.27,.17,1.14,1.08,iron);
  casing(.19,.29,1.08,1.06,steel);
  // The exposed iron band stays visible under the second-stage turbine petals.
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    casing(.31,end-.08,1.075,.94,long?titanium:iron,a,.449);
    if(long)casing(.75,.91,1.045,1.015,steel,a,.449);
  }
  casing(end-.09,end,.95,.94,steel);
  lip(end,.71,.94,long?titanium:iron);
  lip(end+.01,.7,.77,long?core:ember,true);
  lip(end-.13,.5,.89,frame);
  lip(end-.14,.32,.51,core,true);
  part(slot,new T.CircleGeometry(.33*r,20),0x7497b2,x,y,z+(end-.15)*r,0,0,0,true);
}

export function mineralKit(levels,jets,part,kit={}){
  const {drive,trim,guard,salvo}=levels;
  if(drive)for(const jet of jets)engine(jet,drive,part);
  for(const s of [-1,1]){
    const slot=s<0?1:2;
    const mount=(shape,color,x,y,z,pitch=0,bank=0,glow=false)=>
      part(slot,shape,color,s*x,y,z,pitch,0,-s*bank,glow);
    const plate=(w,h,l,c,x,y,z)=>mount(new T.BoxGeometry(w,h,l),c,x,y,z);
    const pod=(w,h,l,c,x,y,z)=>mount(fairing(w,h,l),c,x,y,z);
    const tube=(r,l,c,x,y,z,lit=false,n=12)=>
      mount(new T.CylinderGeometry(r,r,l,n),c,x,y,z,Math.PI/2,0,lit);
    const light=(w,h,l,c,x,y,z)=>mount(new T.BoxGeometry(w,h,l),c,x,y,z,0,0,true);

    if(kit.frame==='tank'){
      // The heavier armour sits outboard of the emitters, clear of the gyro.
      pod(1.84,.49,2.96,frame,1.83,-.08,1.43);
      for(let j=0;j<2;j++){
        const x=2.21+j*.44,z=1.09+j*.48;
        pod(.57,.82,3.38,steel,x,.03,z);
        pod(.59,.54,3.18,ceramic,x,.29,z);
        plate(.4,.045,.2,iron,x,.558,z-.69);
        for(let i=0;i<4;i++)plate(.32,.031,.08,frame,x,.56,z+.29+i*.17);
        for(const end of [-1,1]){
          plate(.21,.25,.045,frame,x,.03,z+end*1.69);
          plate(.22,.06,.06,iron,x,.048,z+end*1.69);
        }
      }
      pod(.16,.28,2.21,guard===2?iridium:frame,2.92,.02,1.55);
    }
    if(kit.frame==='compact'){
      // Low, swept steering ducts instead of a scaled copy of the basic tail.
      pod(.64,.48,1.71,frame,1.43,.06,3.19);
      pod(.55,.31,1.71,ceramic,1.48,.22,3.19);
      for(let j=0;j<3;j++)plate(.33,.035,.09,j===0?iron:steel,1.48,.376,3.01+j*.18);
      light(.31,.08,.03,core,1.43,.04,4.049);
    }
    if(kit.frame==='speed'){
      mount(blade(.25,2.35,2.37,1.57),frame,2.25,-.08,2.15,0,1.41);
      mount(blade(.19,2.28,2.29,1.57),ceramic,2.25,.012,2.15,0,1.41);
      mount(blade(.13,.49,1.26,.29),iron,3.25,.18,3.49,0,1.41);
      pod(.52,.5,2.7,steel,1.59,-.016,3.27);
      tube(.22,.36,iron,1.59,-.016,4.51);
      tube(.18,.06,frame,1.59,-.016,4.70);
      tube(.13,.026,core,1.59,-.016,4.74,true);
    }
    if(kit.frame==='assault'){
      // Upper ammunition sponsons leave the interchangeable weapon below.
      pod(.86,.57,2.98,frame,1.48,.52,.83);
      pod(.76,.42,2.72,ceramic,1.48,.74,.86);
      for(let j=0;j<2;j++){
        const x=1.31+j*.34;
        tube(.15,1.76,steel,x,.62,-.72);
        tube(.16,.15,iron,x,.62,-1.48);
        tube(.10,.045,frame,x,.62,-1.59);
      }
      for(let j=0;j<3;j++)plate(.47,.035,.1,j===2?iron:steel,1.48,.95,.68+j*.22);
    }

    if(trim){
      const compact=kit.frame==='compact', bank=compact?.84:.32;
      pod(.61,.31,1.78,frame,1.02,.79,2.16);
      for(let i=0;i<trim;i++){
        const height=compact?.57-i*.16:1.19-i*.38;
        const x=1.01+i*.33,y=.84,z=2.05+i*.29;
        if(i)pod(.45,.24,1.48,steel,x,.79,z);
        const fin=(shape,c,h,d,lit=false)=>
          mount(shape,c,x+h*Math.sin(bank),y+h*Math.cos(bank),z+d,0,bank,lit);
        fin(blade(.18,height,1.68,.68),steel,height*.5,0);
        fin(blade(.19,height*.76,1.42,.55),silica,height*.5,.025);
        fin(blade(.14,height*.15,.87,.1),iron,height*.94,.61);
        if(trim===2)fin(blade(.19,.085,.86,.07),aurora,height*.79,.48,true);
      }
    }

    if(guard){
      const x=kit.frame==='assault'?2.06:1.74;
      const clamp=guard===2?iridium:steel;
      pod(x-.64,.38,2.21,frame,(x+1.1)*.5,.073,1.39);
      pod(.7,.31,2.49,clamp,x,.256,1.38);
      const count=guard+1;
      for(let i=0;i<count;i++){
        const z=1.39+(i-(count-1)*.5)*.68;
        // The insulated base stays visible through the ice rim. Reflectors and
        // pulse coils use the same three hardpoints, with different profiles.
        plate(.59,.13,.56,frost,x,.417,z);
        if(kit.barrier==='reflect'){
          mount(new T.CylinderGeometry(.36,.29,.19,6),iridium,x,.551,z);
          mount(new T.CylinderGeometry(.31,.29,.08,6),titanium,x,.679,z);
          mount(new T.CylinderGeometry(.19,.19,.025,6),ember,x,.724,z,0,0,true);
        }else if(kit.barrier==='pulse'){
          mount(new T.TorusGeometry(.27,.067,4,12),clamp,x,.625,z);
          mount(new T.TorusGeometry(.212,.031,4,12),aurora,x,.625,z,0,0,true);
          tube(.078,.62,aurora,x,.625,z,true,8);
        }else{
          mount(blade(.57,.26,.56,.083),frost,x,.55,z);
          mount(blade(.68,.28,.6,.087),0xc1edf0,x,.62,z,0,0,'glass');
          light(.32,.034,.069,core,x,.76,z+.084);
        }
        if(guard===2){
          plate(.093,.225,.48,iridium,x+.31,.454,z);
          light(.095,.034,.11,ember,x+.31,.573,z);
        }
      }
    }

    if(salvo){
      // Beam origin is shared with kite-effects. Keep the muzzle near
      // (±1.64, -.8, -.2) even when the entire rig is scaled for compact.
      const x=1.64,y=-.8,z=1.45;
      pod(.88,.48,1.95,frame,1.39,-.313,z);
      pod(.9,.154,2.32,salvo===2?iridium:iron,x,-.47,z);
      if(kit.weapon==='laser'){
        pod(.61,.48,2.39,ceramic,x,y,1.77);
        for(const side of [-1,1]){
          const px=x+side*.211;
          pod(.145,.29,1.65,steel,px,y,.42);
          light(.06,.037,1.04,aurora,px,y+.14,.46);
        }
        tube(.127,1.14,aurora,x,y,.37,true);
        tube(.158,.108,iridium,x,y,-.141);
        tube(.111,.045,core,x,y,-.21,true);
        continue;
      }
      if(kit.weapon==='scatter'){
        tube(.4,1.74,steel,x,y,1.59,false,8);
        tube(.42,.16,iron,x,y,.82,false,8);
        tube(.35,.095,iridium,x,y,.727);
        for(let j=0;j<6;j++){
          const a=Math.PI*j/3,px=x+.24*Math.cos(a),py=y+.24*Math.sin(a);
          tube(.098,1.03,titanium,px,py,.236,false,8);
          tube(.068,.034,frame,px,py,-.276,false,8);
        }
        tube(.11,.93,iridium,x,y,.232);
        tube(.068,.04,aurora,x,y,-.227,true);
        continue;
      }
      for(let i=0;i<salvo*2;i++){
        const px=x+(i%2?1:-1)*.195,py=-.692-.307*Math.floor(i/2);
        tube(.147,1.94,salvo===2?iridium:silica,px,py,z);
        mount(new T.CylinderGeometry(.147,.023,.53,10),salvo===2?silica:iron,px,py,z-1.235,Math.PI/2);
        tube(.155,.084,salvo===2?aurora:ember,px,py,z-.84,true);
        tube(.159,.158,steel,px,py,z+.64);
        tube(.129,.148,frame,px,py,z+1);
        tube(.084,.027,salvo===2?core:ember,px,py,z+1.079,true);
      }
    }
  }
}
