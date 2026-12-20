import * as T from 'three';
import { G, has } from '../core/state.js';
import { loadHull, nameOf } from '../orbit/fleet.js';
import { surfaceDamage } from '../orbit/fracture.js';
import jets from '../orbit/engines.json';
import { curveObject } from '../render/curve.js';
import { buildingContact } from './contact-grid.js';
import { glowSprite } from '../render/characters.js';
import { studyOn } from '../study.js';

export const damageNames = { left:'좌현 날개', right:'우현 날개', engine:'추진 엔진', hull:'압력 선체' };
export const callsign = () => nameOf(G.recovery?.ix ?? 1);
export const PATCH = Object.freeze({scrap:2,regolith:1});
// Surface deposits near the crash are all drill I. Keep a missing part
// on legacy reports at the original price. Both wings use the same ceramic.
const wingPatch=Object.freeze({...PATCH,silica:1});
const patches={
  left:wingPatch, right:wingPatch,
  engine:Object.freeze({...PATCH,iron_ore:1}),
  hull:Object.freeze({...PATCH,regolith:2})
};
export function repairCost(part){
  return Object.hasOwn(patches,part)?patches[part]:PATCH;
}
export function diagnosis() {
  const {part, speed} = G.flight || {part:'engine',speed:0};
  if(G.rally)return {label:damageNames[part]||'기체',cost:repairCost(part)};
  const extra = Math.min(3, Math.floor(speed / 85));
  const cost = {iron:2+extra};
  if (part==='engine') cost.fuel=1;
  else if (part==='hull') cost.glass=2;
  else cost.circuit=1;
  return {label:damageNames[part],cost};
}

// The GLBs share materials between the seated pilot and the shell. Split
// the index range in the private fracture geometry, ordered by distance
// from the visor, so an empty cockpit keeps the paint and pressure seal.
function seatVisibility(model){
  let lens;
  model.traverse(o=>{if(o.material?.name==='visor')lens=o.geometry.attributes.broken;});
  if(!lens)return ()=>{};
  const bounds=new T.Box3().setFromBufferAttribute(lens);
  const center=bounds.getCenter(new T.Vector3()),r=bounds.getSize(new T.Vector3()).x/1.87;
  const cuts=[];
  model.traverse(o=>{
    const name=o.material?.name||'',g=o.geometry;
    if(!g?.index||!g.attributes.broken||!(/^(visor|fabric|seal|enamel|[A-F] trim)$/.test(name)))return;
    const skin=[],person=[],a=g.attributes.broken,idx=g.index.array;
    for(let k=0;k<idx.length;k+=3){
      const i=idx[k],x=Math.abs(a.getX(i)-center.x),y=a.getY(i)-center.y,z=a.getZ(i)-center.z;
      const seated=name==='visor'||name==='fabric'||(x<1.31*r && y<1.12*r && y>-2.65*r && z>-1.48*r && z<1.69*r);
      (seated?person:skin).push(i,idx[k+1],idx[k+2]);
    }
    if(person.length){
      idx.set(skin);idx.set(person,skin.length);g.index.needsUpdate=true;
      cuts.push([g,skin.length]);
    }
  });
  return occupied=>{for(const [g,n] of cuts)g.setDrawRange(0,occupied?g.index.count:n);};
}

// The registry decals belong to one hull. Paint relief is shared across
// the fleet, so retain every map still referenced by the replacement.
function hullAssets(root) {
  const assets = new Set();
  root.traverse(o => {
    if (!o.isMesh) return;
    assets.add(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      assets.add(m);
      if (m.map?.isCanvasTexture) assets.add(m.map);
    }
  });
  return assets;
}

// A single hull changes parent between the falling, grounded and launch rigs.
// Keep flight's local axes intact until after the fracture attributes are baked.
export async function prepareHull(report, transferred) {
  const ix = report?.shipIndex ?? 1;
  const model = transferred || await loadHull(ix);
  model.traverse(o => {
    if (o.isMesh && o.material?.isMeshStandardMaterial && !o.material.transparent) {
      o.castShadow = o.receiveShadow = true;
    }
  });
  const rig = new T.Group();
  rig.name = nameOf(ix);
  rig.add(model);
  const damage = surfaceDamage(model,rig,ix,report);
  damage.restore({},false);
  curveObject(rig);
  if (G.recovery) {
    G.recovery.rig.removeFromParent();
    G.recovery.damage.dispose(); // restores the original meshes
    const live = hullAssets(rig);
    for (const asset of hullAssets(G.recovery.rig)) if (!live.has(asset)) asset.dispose();
  }
  G.flight = report;
  const seat=seatVisibility(model);
  seat(false);
  G.recovery = {rig,damage,ix,seat};
}

// Wing cuts affect both the fragment shader and the pilot's support surface.
export function resampleHull(w,service=false) {
  if(service)w.model.parts.service();
  w.contact.sample(w.model.group,w.model.clip);
  const {p,hw,h}=G.player.body;
  const deck=buildingContact(w,p.x,p.z,hw,p.y,p.y+h,true);
  if(!Number.isFinite(deck))return false;
  G.player.spawnAt(p.x,deck+.01,p.z);
  return true;
}

// Ground-only fittings. Attach to the same nozzles as the launch plume,
// outside the flight rig and the collision grid, even during a second crash.
function serviceCollars(body, ix, damage) {
  const mounts = new T.Group();
  mounts.visible = false;
  body.add(mounts);
  const lamp = new T.MeshBasicMaterial();
  const shell = new T.MeshStandardMaterial({color:0x263545,metalness:.7,roughness:.35});
  const ice = new T.MeshBasicMaterial({color:0x71ebff});
  const rim = new T.TorusGeometry(.79,.058,6,36);
  const clamp = new T.TorusGeometry(1.03,.135,6,14,Math.PI*.78);
  const strip = new T.TorusGeometry(1.15,.04,6,14,Math.PI*.70);
  const collars = jets[ix].map(([x,y,z,r]) => {
    const mount = new T.Group(), shield = new T.Group();
    mount.position.set(x,y,z);
    mount.scale.setScalar(r);
    mounts.add(mount);
    const ring = new T.Mesh(rim,lamp);
    ring.position.z = .13;
    mount.add(ring,shield);
    for (const side of [0, Math.PI]) {
      const brace = new T.Mesh(clamp,shell), edge = new T.Mesh(strip,ice);
      brace.rotation.z = side + .11*Math.PI;
      edge.rotation.z = side + .15*Math.PI;
      edge.position.z = .055;
      shield.add(brace,edge);
    }
    mount.traverse(o=>{ if(o.isMesh) o.userData.noContact=true; });
    return {mount,shield};
  });
  function update(patched) {
    mounts.visible = studyOn();
    if (!mounts.visible) return;
    const levels = G.rally?.levels;
    lamp.color.setHex(!patched ? 0xff7526 : levels?.drive ? 0x75ddff : 0xffedbd);
    lamp.color.multiplyScalar(patched ? 2.1 : 1.2 + .5*Math.sin(5*G.t));
    for (const {mount,shield} of collars) {
      mount.visible = damage.contains(mount.position);
      shield.visible = !!levels?.guard;
    }
  }
  return {mounts,update};
}

export function groundedShip() {
  const {rig,damage} = G.recovery;
  const group = new T.Group(), body = new T.Group();
  group.add(body); body.add(rig);
  body.position.y = 1.24;
  body.scale.setScalar(1.38);
  const collars = serviceCollars(body,G.recovery.ix,damage);
  // A new world can replace the wreck but reuse its flight rig.
  group.addEventListener('removed', () => {
    for (const asset of hullAssets(collars.mounts)) asset.dispose();
  });
  const fireAnchors = [new T.Object3D(),new T.Object3D()];
  body.add(...fireAnchors);
  fireAnchors[0].position.set(0,.48,3);
  let serviced=false;
  const fixed={hull:true,shield:true,engines:true};
  function service(){serviced=true;damage.restore(fixed,true);}
  function align(report){
    serviced=false;
    const dir=report?.direction || [0,0,1];
    body.rotation.set(dir[0]*.22,Math.PI/2,.105,'XYZ');
    const p=fireAnchors[1].position.set(...dir).multiplyScalar(2);
    p.y=Math.max(.48,p.y);
    damage.impact(report);
  }
  align(G.flight);
  return {group, clip:{frame:rig,contains:damage.contains}, parts:{fireAnchors,body,align,service,collars}, update(){
    if (rig.parent!==body) return;
    const patched = has('field_repair');
    damage.restore(serviced?fixed:{},patched);
    collars.update(patched);
  }};
}

export function launchShip() {
  const {rig,damage,ix} = G.recovery;
  const group = new T.Group(), cradle = new T.Group();
  cradle.rotation.x = Math.PI/2;
  cradle.scale.setScalar(1.38);
  cradle.position.y = 1.1 + Math.max(...jets[ix].map(j=>j[2]))*1.38;
  group.add(cradle); cradle.add(rig);
  // Pad service lights illuminate the livery even during a night launch.
  const key = new T.SpotLight(0xffe2c1, 460, 28, .74, .66);
  key.position.set(6,13,8); key.target=cradle; group.add(key);
  const rim = new T.PointLight(0x72caff, 100, 16);
  rim.position.set(-4,7,-3); group.add(rim);
  const plumes = new T.Group();
  const nozzles = [];
  for (const [x,y,z,r] of jets[ix]) {
    const flame = new T.Mesh(new T.ConeGeometry(r*.83,5,16),new T.MeshBasicMaterial({color:0x80dfff,transparent:true,opacity:.92,blending:T.AdditiveBlending,depthWrite:false}));
    flame.rotation.x = Math.PI/2; flame.position.set(x,y,z+2.5);
    const light = glowSprite('#73ccff',3.8); light.position.set(x,y,z+.4);
    plumes.add(flame,light);
    nozzles.push({flame,light,z});
  }
  cradle.add(plumes); plumes.visible=false;
  return { group, center:cradle.position.y, setParts(s){ damage.restore(s,true); },
    update(dt,{fire,launchTime}){
      plumes.visible=fire>0;
      const flicker=1+Math.random()*.06;
      const firing=studyOn() && launchTime!=null;
      plumes.scale.copy(rig.scale);
      plumes.scale.z*=firing?1:flicker;
      // Extend each jet from its own nozzle, without scaling its origin.
      const burn=firing ? Math.min(1,launchTime/1.2)*(.28+.93*T.MathUtils.smoothstep(launchTime,3.7,4.6)) : 1;
      for (const {flame,light,z} of nozzles) {
        flame.scale.y=firing?burn*flicker:1;
        flame.position.z=z+2.5*flame.scale.y;
        light.material.opacity=Math.min(1,burn*1.5);
      }
    } };
}
