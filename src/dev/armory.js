// Development-only attachments. A template owns the shared geometry and
// materials. Only the transforms and recoil clock belong to the astronaut.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { curveObject } from '../render/curve.js';

const designs=[
  {name:'rail',color:0x52edff,length:.756,kick:.044,lift:.074,time:.27},
  {name:'pulse',color:0xff8128,length:.432,kick:.021,lift:.042,time:.085},
  {name:'scatter',color:0xc36aff,length:.508,kick:.061,lift:.145,time:.39},
  {name:'shock',color:0xffdf32,length:.484,kick:.078,lift:.19,time:.52}
];
const templates=[],mounts=new WeakMap();

function build(index){
  const {name,color,length}=designs[index];
  const root=new T.Group(),slide=new T.Group(),muzzle=new T.Group();
  root.name='lab-'+name;slide.name='action';muzzle.name='bore';
  root.position.y=.056;
  root.add(slide);
  (index===0?slide:root).add(muzzle);
  muzzle.position.z=length;
  const metal=(color,metalness)=>new T.MeshStandardMaterial({color,roughness:.4,metalness});
  const dark=metal(0x172433,.54),steel=metal(0x91a9b5,.72),shell=metal(0xe0e8e5,.28);
  const trim=metal(color,.29);
  const light=new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:1.85});
  const batches=new Map();
  function part(parent,material,geometry,x,y,z){
    const geo=geometry.index?geometry.toNonIndexed():geometry;
    if(geo!==geometry)geometry.dispose();
    if(!batches.has(parent))batches.set(parent,new Map());
    const mats=batches.get(parent);
    if(!mats.has(material))mats.set(material,[]);
    mats.get(material).push(geo.translate(x,y,z));
  }
  const block=(mat,x,y,z,w,h,d,parent=root,angle=0)=>
    part(parent,mat,new RoundedBoxGeometry(w,h,d,1,.008).rotateX(angle),x,y,z);
  const pipe=(mat,x,y,z,r,d,parent=root)=>
    part(parent,mat,new T.CylinderGeometry(r,r,d,14).rotateX(Math.PI/2),x,y,z);
  const hoop=(mat,x,y,z,r,t,parent=root)=>
    part(parent,mat,new T.TorusGeometry(r,t,6,20),x,y,z);
  const sides=[-1,1];

  // The wrist socket points along +Z. A bright rear charge strip is visible
  // over the pilot's shoulder even when the barrel faces away from the camera.
  block(dark,0,-.08,-.028,.052,.15,.064,root,.24);
  block(steel,0,-.149,-.048,.068,.022,.073);
  block(dark,0,0,.057,.123,.121,.276);
  block(shell,0,.036,.043,.135,.073,.181);
  block(light,0,.009,-.084,.083,.024,.009);
  for(const side of sides)block(trim,side*.067,.012,.044,.016,.066,.151);

  if(index===0){
    // Two exposed rails, an open channel and a raised optical sight.
    block(steel,0,.086,.095,.05,.055,.108);
    pipe(dark,0,.132,.085,.045,.217);
    pipe(steel,0,.132,-.017,.054,.037);
    pipe(light,0,.132,-.037,.039,.008);
    block(dark,0,-.044,.303,.086,.05,.34);
    for(const side of sides){
      block(steel,side*.047,.008,.444,.046,.074,.575,slide);
      block(dark,side*.047,.008,.68,.058,.094,.137,slide);
      block(light,side*.047,.048,.426,.019,.012,.528,slide);
      block(light,side*.071,.006,.4,.009,.023,.452,slide);
      for(const z of [.199,.24,.281])block(dark,side*.074,0,z,.019,.082,.019);
      block(trim,side*.047,.008,.725,.063,.1,.026,slide);
    }
  }else if(index===1){
    // Stubby rotary emitter, sloped magazine and a vented orange receiver.
    block(dark,0,-.104,.122,.081,.164,.092,root,-.23);
    block(trim,0,-.18,.14,.091,.038,.097);
    block(trim,0,.04,.144,.146,.09,.207);
    block(dark,0,.098,.113,.056,.034,.164);
    for(const side of sides)for(const z of [.083,.127,.171])
      block(light,side*.074,.045,z,.009,.044,.019,root,-.32);
    pipe(steel,0,0,.246,.077,.084);
    pipe(dark,0,0,.35,.062,.158,slide);
    for(let n=0;n<3;n++){
      const a=n*Math.PI*2/3;
      pipe(light,.06*Math.cos(a),.06*Math.sin(a),.345,.012,.111,slide);
    }
    hoop(trim,0,0,.404,.067,.013);
    pipe(light,0,0,.43,.032,.004);
  }else if(index===2){
    // Twin bores above a ribbed pump. Pellets share the centre of the pair.
    block(shell,0,.005,.168,.207,.125,.175);
    for(const side of sides){
      const x=side*.055;
      pipe(dark,x,0,.351,.05,.291);
      pipe(steel,x,0,.446,.057,.058);
      hoop(light,x,0,.49,.047,.009);
      pipe(dark,x,0,.496,.034,.024);
      block(trim,side*.101,.002,.147,.019,.074,.12);
    }
    block(trim,0,-.064,.322,.188,.067,.128,slide);
    for(const z of [.28,.306,.332,.358])block(dark,0,-.089,z,.193,.024,.014,slide);
    block(light,0,.071,.144,.03,.016,.131);
  }else{
    // A suspended charge enclosed by rotating field coils and four jaws.
    pipe(steel,0,0,.157,.12,.099);
    pipe(dark,0,0,.205,.14,.052);
    hoop(trim,0,0,.183,.135,.014);
    part(slide,light,new T.SphereGeometry(.107,20,12),0,0,.325);
    for(const z of [.238,.399])hoop(steel,0,0,z,.137,.018);
    for(const side of sides)for(const up of sides){
      block(dark,side*.097,up*.097,.343,.044,.046,.256,slide);
      block(light,side*.097,up*.097,.458,.052,.054,.022,slide);
    }
    hoop(trim,0,0,.446,.098,.015);
  }

  // Batch by rigid joint and finish once, independent of the number of swaps.
  for(const [parent,mats] of batches)for(const [mat,pieces] of mats){
    const geo=mergeGeometries(pieces);
    for(const p of pieces)p.dispose();
    const mesh=new T.Mesh(geo,mat);
    mesh.castShadow=mesh.receiveShadow=mat!==light;
    parent.add(mesh);
  }
  const flash=new T.Group();
  flash.name='flash';flash.visible=false;muzzle.add(flash);
  const glow=new T.MeshBasicMaterial({color,transparent:true,opacity:.88,blending:T.AdditiveBlending,depthWrite:false});
  const flare=new T.OctahedronGeometry(1);
  for(const x of index===2?[-.055,.055]:[0]){
    const mesh=new T.Mesh(flare,glow);
    const r=[.047,.055,.066,.152][index],z=[.24,.09,.135,.13][index];
    mesh.scale.set(r,r,z);mesh.position.set(x,0,z*.8);
    flash.add(mesh);
  }
  return curveObject(root);
}

function select(P,index){
  const active=globalThis.__sfLab?.v?.weapons===true && Number.isInteger(index) && !!designs[index];
  let mount=mounts.get(P);
  if(!active&&!mount)return null;
  if(!mount){
    if(!P.blaster)return null;
    mount={stock:P.blaster.children.map(child=>[child,child.visible]),guns:[],current:null};
    mounts.set(P,mount);
  }
  if(active&&mount.current?.index===index)return mount.current;
  if(mount.current){
    mount.current.root.removeFromParent();
    mount.current=null;
  }else if(!active)return null;
  for(const [child,visible] of mount.stock)child.visible=!active&&visible;
  if(!active)return null;
  if(!mount.guns[index]){
    const root=(templates[index]??=build(index)).clone();
    mount.guns[index]={index,root,slide:root.getObjectByName('action'),
      muzzle:root.getObjectByName('bore'),flash:root.getObjectByName('flash')};
  }
  const gun=mount.current=mount.guns[index];
  P.blaster.add(gun.root);
  gun.age=Infinity;
  pose(gun);
  return gun;
}

function pose(gun){
  const {root,slide,flash,index,age}=gun;
  const spec=designs[index];
  const phase=Math.min(1,age/spec.time),kick=(1-phase)**3;
  root.position.z=-spec.kick*kick;
  root.rotation.x=-spec.lift*kick;
  slide.position.z=index===0?-.072*kick:index===2?-.099*Math.sin(Math.PI*phase):0;
  slide.rotation.z=index===1?1.4*kick:index===3?1.8*(1-phase):0;
  flash.visible=age<.065;
  if(flash.visible)flash.scale.setScalar(1-age/.065);
}

export function labMuzzle(P,index){
  const gun=select(P,index);
  if(!gun)return P.muzzle;
  gun.age=0;
  return gun.muzzle;
}

export function animateArm(P,index,dt){
  const gun=select(P,index);
  if(!gun)return;
  pose(gun);
  gun.age+=dt;
}
