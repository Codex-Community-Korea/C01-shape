// Expedition equipment is instantiated only when a placed unit comes into
// view. All units share the same mesh buffers, gauges and signal materials.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from '../core/state.js';
import { near, wdist, clamp } from '../core/constants.js';
import { surfaceY } from '../game/rigid.js';
import { curveObject } from './curve.js';
import { detailify } from './pbr.js';
import { contactShadow } from './contact-shadow.js';
import { updateTrail } from './terrainmat.js';

const white=0xefe9d8, graphite=0x252d35, steel=0x9fabb0, rubber=0x111923;
const orange=0xff6a18, cobalt=0x0b728a, mint=0x6cffe3;
const up=new T.Vector3(0,1,0);

function stationKit() {
  const group=new T.Group(), parts=[], diodes=[];
  // Combine static fittings into one draw with baked paint colours.
  function add(g,tint,x,y,z,q,items=parts) {
    if(g.index)g=g.toNonIndexed();
    if(q)g.applyQuaternion(q);
    g.translate(x,y,z);
    const c=new T.Color(tint), n=g.attributes.position.count;
    const rgb=new T.BufferAttribute(new Float32Array(n*3),3);
    for(let i=0;i<n;i++)rgb.setXYZ(i,c.r,c.g,c.b);
    g.setAttribute('color',rgb);
    items.push(g);
  }
  const turn=(x,y,z)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z));
  const box=(t,x,y,z,w,h,d,r=0,q,items)=>
    add(r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),t,x,y,z,q,items);
  const pipe=(t,a,b,r)=>{
    const p=new T.Vector3(...a),v=new T.Vector3(...b).sub(p);
    const mid=p.addScaledVector(v,.5);
    add(new T.CylinderGeometry(r,r,v.length(),10),t,mid.x,mid.y,mid.z,
      new T.Quaternion().setFromUnitVectors(up,v.normalize()));
  };
  const hose=(t,points,r)=>add(new T.TubeGeometry(
    new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),24,r,6,false),t,0,0,0);
  const lit=(t,x,y,z,w,h,d)=>box(t,x,y,z,w,h,d,0,null,diodes);

  // Dust skirt, shock-isolated pack and four short telescoping feet.
  box(graphite,0,.24,0,1.04,.17,.64,.06);
  box(orange,0,.32,0,1.03,.06,.63,.026);
  box(white,0,.69,0,.59,.77,.54,.06);
  box(graphite,0,.70,0,.46,.57,.585,.036);
  for(const s of [-1,1]) {
    for(const f of [-1,1]){
      pipe(steel,[s*.32,.27,f*.17],[s*.49,.02,f*.32],.048);
      pipe(rubber,[s*.49,-.10,f*.32],[s*.49,.06,f*.32],.102);
      pipe(orange,[s*.49,.058,f*.32],[s*.49,.084,f*.32],.087);
    }
    // Twin pressure bottles with retainers and separate regulator lines.
    const x=.419*s;
    add(new T.CapsuleGeometry(.124,.49,4,14),cobalt,x,.702,0);
    for(const y of [.49,.88]) {
      pipe(graphite,[x,y-.037,0],[x,y+.037,0],.137);
      pipe(steel,[x,y-.018,0],[x,y+.018,0],.141);
    }
    pipe(white,[x,.62,0],[x,.755,0],.132);
    pipe(steel,[x,1.034,0],[x,1.112,0],.061);
    hose(rubber,[[x,1.1,0],[x,1.18,.03],[s*.31,1.19,.1],[s*.21,1.055,.09]],.023);
    pipe(orange,[s*.26,.35,.235],[s*.26,1.01,.235],.023);
    // Charging socket, insulated service loop and recessed status strips.
    const z=.303*s;
    pipe(steel,[-.108,.538,z*.9],[-.108,.538,z*1.063],.078);
    pipe(rubber,[-.108,.538,z],[-.108,.538,z*1.11],.055);
    hose(s===1?orange:rubber,[[-.108,.538,z*1.05],[-.105,.404,z*1.24],
      [.128,.37,z*1.24],[.185,.546,z*.93]],.019);
    box(rubber,0,.803,z,.411,.278,.038,.014);
    for(let i=0;i<5;i++) {
      const height=.055+i*.015;
      lit(mint,(.046+i*.028)*s,.74+height/2,.327*s,.018,height,.013);
    }
    // + oxygen indicator and pressure arc.
    lit(white,-.091*s,.807,.329*s,.086,.023,.011);
    lit(white,-.091*s,.807,.329*s,.023,.086,.011);
    add(new T.TorusGeometry(.079,.009,6,24,Math.PI*1.65),mint,
      -.091*s,.806,.329*s,turn(0,0,-1.02),diodes);
    for(let i=-2;i<=2;i++)box(rubber,i*.052,.632,.293*s,.031,.019,.01);
  }
  for(const side of [-1,1]){
    // Paired vents, reflective stripes and service latch fasteners.
    for(const k of [-1,1]){
      pipe(steel,[side*.176,.936,k*.31],[side*.176,.936,k*.326],.012);
      box(white,side*.377,.321,k*.318,.12,.035,.009);
      box(rubber,side*.185,.235,k*.317,.27,.082,.017,.006);
      for(let j=0;j<4;j++)box(steel,side*(.079+.064*j),.235,k*.329,.022,.068,.011);
    }
  }
  // Folding solar leaf above the pack, tilted so the cells catch grazing light.
  pipe(graphite,[0,.97,-.15],[0,1.275,-.15],.06);
  const tilt=.38, q=turn(tilt,0,0);
  function panel(t,x,h,z,w,d,b) {
    const p=new T.Vector3(x,h,z).applyQuaternion(q);
    box(t,p.x,1.295+p.y,-.2+p.z,w,b,d,0,q);
  }
  panel(steel,0,0,0,1.22,.561,.048);
  panel(graphite,0,.028,0,1.193,.538,.016);
  for(let i=-4;i<4;i++)for(let k=-2;k<2;k++)
    panel((i+k)%3===0?0x35518b:0x26396a,.147*(i+.5),.04,(k+.5)*.13,.139,.123,.012);
  for(const s of [-1,1])panel(orange,s*.595,.05,0,.028,.563,.035);
  // A folding whip keeps the lit rescue sign above cockpit height.
  pipe(graphite,[0,.96,.181],[0,1.52,.181],.047);
  pipe(steel,[0,1.52,.181],[0,1.99,.181],.024);
  pipe(orange,[0,1.395,.181],[0,1.495,.181],.053);
  add(new T.CylinderGeometry(.068,.068,.071,10),mint,0,1.958,.181,null,diodes);

  const body=new T.Mesh(mergeGeometries(parts),detailify(new T.MeshStandardMaterial({
    vertexColors:true,metalness:.36,roughness:.46,
  }),.68));
  body.name='Field oxygen and battery pack';
  body.castShadow=body.receiveShadow=true;
  const led=new T.Mesh(mergeGeometries(diodes),new T.MeshBasicMaterial({vertexColors:true}));
  led.name='Pressure and charge';
  group.add(body,led,contactShadow(1.81,1.32,.7));
  const marker=new T.Group();
  marker.name='Service signal';
  marker.position.set(0,2.21,.181);
  marker.add(new T.Mesh(new T.CylinderGeometry(.201,.201,.04,24).rotateX(Math.PI/2),
    new T.MeshStandardMaterial({color:graphite,roughness:.64})));
  const glyph=mergeGeometries([new T.TorusGeometry(.182,.013,6,32).toNonIndexed(),
    new T.BoxGeometry(.23,.065,.014).toNonIndexed(),new T.BoxGeometry(.065,.23,.014).toNonIndexed()]);
  glyph.translate(0,0,.028);
  const cross=new T.Mesh(glyph,new T.MeshBasicMaterial({color:mint}));
  marker.add(cross);
  group.add(marker);
  return curveObject(group);
}

let kit,scene,clock=0;
const pool=[];
function ensureUnit(index) {
  if(!pool[index]){
    kit??=stationKit();
    const root=kit.clone(),marker=root.getObjectByName('Service signal');
    const led=root.getObjectByName('Pressure and charge');
    const cross=marker.children[1];
    cross.material=cross.material.clone();
    led.material=led.material.clone();
    pool[index]={root,marker,led,cross};
    scene.add(root);
  }
  return pool[index];
}

export function updatePioneer(dt,survey) {
  const cam=G.camera.position;
  updateTrail(survey,cam);
  if(scene!==G.scene){
    for(const {root,led,cross} of pool){
      root.removeFromParent();led.material.dispose();cross.material.dispose();
    }
    pool.length=0;
    scene=G.scene;
  }
  clock+=dt;
  let used=0;
  const nearby=[];
  for(const p of survey.posts){
    const distance=wdist(p.x,p.z,cam.x,cam.z);
    if(distance<88)nearby.push({p,distance});
  }
  nearby.sort((a,b)=>a.distance-b.distance);
  for(const {p,distance} of nearby){
    if(used===8)break;
    const x=near(p.x,cam.x),z=near(p.z,cam.z);
    const floor=G.world.floorY(x,z)+1;
    const y=surfaceY(G.world,x,floor+1,z)??floor;
    if(y<G.water.level-.1)continue;
    const {root,marker,led,cross}=ensureUnit(used++);
    root.name=p.id;
    root.visible=true;
    root.position.set(x,y-.024,z);
    marker.rotation.y=Math.atan2(cam.x-x,cam.z-z-.181);
    const mag=clamp(distance/12,1,3.2);
    marker.scale.setScalar(mag);
    marker.position.y=2.21+.19*(mag-1);
    const power=p.active!==false;
    const pulse=.5+.5*Math.sin(3.4*clock+p.x);
    cross.material.color.setHex(power?mint:orange).multiplyScalar(power?1.8+1.5*pulse:.65);
    led.material.color.setScalar(power?1.52+.49*pulse:.05);
  }
  for(let i=used;i<pool.length;i++)pool[i].root.visible=false;
}
