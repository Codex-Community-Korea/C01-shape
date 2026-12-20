// The landers use their own copies of the flight meshes. Nothing touches
// the hangar's paint, animations, cached hull or the campaign's inventory.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bin } from '../orbit/binary.js';
import { coachwork } from '../orbit/coachwork.js';
import { ships } from '../orbit/ships.js';

const loader=new GLTFLoader();
// Preserve the other designs without decoding a second GLB in the demo.
const hulls=new Map(await Promise.all([0].map(async index=>{
  const {scene}=await loader.parseAsync(bin(index===5?'F':'A'),'');
  coachwork(scene,index);
  scene.name=ships[index][0]+' '+ships[index][1];
  scene.scale.setScalar(.6);
  scene.position.set(0,index===5?2.24:2.13,-.43);
  scene.traverse(o=>{
    if(!o.isMesh)return;
    o.castShadow=o.receiveShadow=true;
    if(o.material.name==='canopy') {
      Object.assign(o.material,{transparent:true,opacity:.65,depthWrite:false,metalness:.38,roughness:.12});
      o.renderOrder=3;
    }
  });
  return [index,scene];
})));

// Batch the fixed parts by finish. Only the ramp, downjets and beacon move.
function fittings(parent) {
  const groups=new Map();
  function add(mat,geo,x,y,z) {
    if(!groups.has(mat))groups.set(mat,[]);
    geo.translate(x,y,z);
    groups.get(mat).push(geo.index?geo.toNonIndexed():geo);
    if(geo.index)geo.dispose();
  }
  function box(m,x,y,z,w,h,d,r=.035) {
    add(m,new RoundedBoxGeometry(w,h,d,1,Math.min(r,w*.4,h*.4,d*.4)),x,y,z);
  }
  function brace(m,a,b,r) {
    const start=new T.Vector3(...a),axis=new T.Vector3(...b).sub(start);
    const mid=start.addScaledVector(axis,.5);
    const tube=new T.CylinderGeometry(r,r,axis.length(),10);
    tube.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()));
    add(m,tube,...mid.toArray());
  }
  function finish() {
    for(const [mat,geos] of groups) {
      const mesh=new T.Mesh(mergeGeometries(geos),mat);
      mesh.castShadow=mesh.receiveShadow=!mat.isMeshBasicMaterial;
      parent.add(mesh);
      geos.forEach(g=>g.dispose());
    }
  }
  return {add,box,brace,finish};
}

const templates=new Map();
const rampLength=1.84, rampHalf=.047;
function build(index,cargo) {
  const offset=index===5;
  const group=new T.Group();
  group.name=cargo?'supply-crate':'colonist-drop-pod';
  group.userData={demoPod:true,ship:index,cargo};
  group.scale.setScalar(cargo ? .48 : 1);
  const hull=hulls.get(index).clone();
  if(!cargo)hull.position.y+=.665;
  group.add(hull);
  const coat=(color,metalness=.43,roughness=.4)=>new T.MeshStandardMaterial({color,metalness,roughness});
  const paint=coat(offset?0xc7ce18:0xf2ede1,.24);
  const trim=coat(offset?0x292d36:0xf26c26,.22);
  const graphite=coat(0x1a2533),steel=coat(0xa6b6bd,.78,.3),rubber=coat(0x0a121d,.1,.64);
  const led=new T.MeshBasicMaterial({color:new T.Color(0x72ecff).multiplyScalar(2.2)});
  const {add,box,brace,finish}=fittings(group);
  // The pressurised belly tapers up to the nose. The ramp faces +Z, where
  // updatePods places the arriving crew. The outer shoes sit at local Y=0.
  const profile=new T.Shape();
  // The cargo hold is solid. Passengers have a full-height aisle under
  // the original flight hull, clear of the seals and window fittings.
  const roof=cargo?1.61:2.275;
  profile.moveTo(-1.8,roof).lineTo(-1.12,.51).lineTo(-.84,.34);
  if(cargo)profile.lineTo(.84,.34).lineTo(.91,1.62).lineTo(-.4,1.81);
  else profile.lineTo(-.62,.34).lineTo(-.62,roof);
  profile.lineTo(-1.8,roof);
  add(paint,new T.ExtrudeGeometry(profile,{depth:1.36,bevelThickness:.06,bevelSize:.05,bevelSegments:2})
    .rotateY(-Math.PI/2),.68,0,0);
  if(cargo)box(graphite,0,.32,-.05,1.44,.18,1.91);
  else box(graphite,0,.28,.02,1.44,.18,2.086);
  box(graphite,0,roof,-.28,1.57,.27,2.44,.1);
  const flameGeo=new T.ConeGeometry(.118,.76,12).rotateX(Math.PI).translate(0,-.38,0);
  const flameMat=new T.MeshBasicMaterial({color:new T.Color(offset?0xb296ff:0x64d9ff).multiplyScalar(2.6),
    transparent:true,opacity:.83,blending:T.AdditiveBlending,depthWrite:false});
  for(const side of [-1,1]) {
    box(trim,.756*side,.86,-.07,.06,.51,1.82);
    box(graphite,.768*side,1.31,-.115,.088,.29,1.99);
    if(cargo) {
      for(const z of [-.75,.52]) {
        box(steel,.825*side,1.03,z,.1,1.26,.13);
        box(graphite,.889*side,.94,z,.053,.22,.19);
      }
      box(led,.803*side,.87,-.1,.04,.092,1.09);
    } else {
      box(paint,.645*side,1.25,.11,.19,1.88,1.63);
      box(graphite,.596*side,1.25,.946,.15,1.88,.12);
      for(const z of [-.78,-.18,.42]) {
        box(steel,.817*side,1.31,z,.058,.251,.43);
        box(rubber,.849*side,1.31,z,.027,.207,.38);
        box(led,.866*side,1.37,z,.012,.028,.29);
      }
    }
    for(const z of [-.82,.66]) {
      brace(steel,[side*.74,.78,z],[side*1.18,.12,z],.067);
      brace(graphite,[side*.74,.78,z],[side*.98,.42,z],.103);
      box(rubber,side*1.18,.05,z,.34,.1,.49);
      box(steel,side*1.18,.127,z,.305,.073,.401);
      add(graphite,new T.CylinderGeometry(.13,.18,.23,16),side*.74,.283,z);
      add(steel,new T.CylinderGeometry(.179,.183,.043,16),side*.74,.174,z);
      add(led,new T.CylinderGeometry(.136,.136,.018,16),side*.74,.15,z);
      const jet=new T.Mesh(flameGeo,flameMat);
      jet.name='thruster-anchor';
      jet.position.set(side*.74,.14,z);
      group.add(jet);
    }
  }
  for(const s of [-1,1])box(led,s*.603,1.07,1.01,.042,.88,.031);
  if(cargo) {
    box(graphite,0,.974,.952,1.34,1.39,.094,.046);
    box(rubber,0,.976,1.01,1.08,1.25,.032);
    // Raised rescue beacon remains visible from the approach and on foot.
    const x=offset ? .623 : 0,y=offset?3.22:3.04;
    add(steel,new T.CylinderGeometry(.105,.15,.48,12),x,y-.24,.88);
    const beacon=new T.Mesh(new T.SphereGeometry(.187,16,10),led);
    beacon.name='crate-beacon';
    beacon.position.set(x,y,.88);
    group.add(beacon);
    for(const s of [-1,1])box(paint,s*.26,.975,1.07,.495,1.16,.09);
    box(trim,0,.99,1.135,1.12,.29,.07);
    box(led,0,.99,1.184,.53,.078,.031);
  } else {
    box(graphite,0,2.205,.946,1.34,.15,.13);
    const door=new T.Group();
    door.name='pod-door-hinge';
    door.position.set(0,.32,1.064);
    group.add(door);
    const ramp=fittings(door);
    ramp.box(paint,0,rampLength/2,0,1.05,rampLength,2*rampHalf);
    ramp.box(trim,0,1.29,.06,1.04,.252,.037);
    ramp.box(graphite,0,.92,.065,.32,.24,.052);
    for(let i=0;i<10;i++)ramp.box(steel,0,.118+i*.176,-.047,.92,.041,.012);
    ramp.finish();
  }
  finish();
  return group;
}

export function createDemoPod(index=0,cargo=false) {
  if(index===5)index=0; // Legacy demo selection.
  if(!hulls.has(index))throw RangeError('Expected KITE 01 (0)');
  const key=index+':'+cargo;
  if(!templates.has(key))templates.set(key,build(index,cargo));
  const group=templates.get(key).clone();
  const parts={thrusters:[],hull:group.getObjectByName(hulls.get(index).name)};
  group.traverse(o=>{if(o.name==='thruster-anchor')parts.thrusters.push(o)});
  const model={group,parts,update(dt,{t=0,fire=0}={}) {
    for(const [i,jet] of parts.thrusters.entries()) {
      jet.visible=fire>0;
      jet.scale.y=jet.visible?fire*(.96+.12*Math.sin(t*39+i)):.001;
    }
    if(parts.beacon)parts.beacon.scale.setScalar(Math.sin(t*4)>0?1.24:.81);
  }};
  if(cargo)parts.beacon=group.getObjectByName('crate-beacon');
  else {
    parts.door=group.getObjectByName('pod-door-hinge');
    const angle=Math.PI/2+Math.asin((parts.door.position.y-rampHalf)/rampLength);
    model.ramp={length:rampLength,half:rampHalf,angle};
    model.setDoorOpen=f=>{parts.door.rotation.x=T.MathUtils.clamp(f,0,1)*angle};
  }
  model.update(0);
  return model;
}
