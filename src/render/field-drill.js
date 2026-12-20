import * as T from 'three';
import { curveObject } from './curve.js';
import { createSuitBatches, suitBox, suitFinish } from './suit-batches.js';

// Standalone grip previews curve the drill independently of the suit.
const hardware = suitFinish(new T.MeshStandardMaterial());
const cache = new Map();
function shared(key, create) {
  if (!cache.has(key)) cache.set(key, create());
  return cache.get(key);
}
const alloy = (color, metalness) => shared(color, () =>
  new T.MeshStandardMaterial({ color, metalness, roughness: .42 }));
const box = (w,h,d,r=.006) => shared([w,h,d,r].join(), () =>
  suitBox(w,h,d,r));
const barrel = (a,b,h) => shared([a,b,h].join(), () => new T.CylinderGeometry(b,a,h,12));
function flight() {
  const vertices=[], indices=[];
  for (let i=0; i<=36; i++) {
    const u=i/36, angle=u*2.7*Math.PI;
    for (const r of [.026-.014*u,.071-.038*u]) vertices.push(r*Math.cos(angle), .018+.147*u, r*Math.sin(angle));
    const j=i*2;
    if(i) indices.push(j-2,j-1,j, j,j-1,j+1);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
export function buildFieldDrill(P) {
  const root=P.drill;
  root.clear();
  const yellow=alloy(0xffb51c,.14), orange=alloy(0xd84b0b,.23);
  const gun=alloy(0x293343,.62), rubber=alloy(0x101a22,.06);
  const steel=alloy(0xb7c9d1,.71);
  const lamp=new T.MeshStandardMaterial({color:0x8cfff6,emissive:0x00ffe9});
  const {add:part,mount}=createSuitBatches(new Map(
    [yellow,orange,gun,rubber,steel].map(mat=>[mat,hardware])));
  const body=(shape,mat,x,y,z)=>part(root,shape,mat,x,y,z);
  const collar=(z,a,b,h,mat)=> {
    const m=body(barrel(a,b,h),mat,0,.038,z);
    m.rotation.x=Math.PI/2;
    return m;
  };
  body(box(.049,.134,.052),rubber,0,-.014,0);
  body(box(.077,.032,.08),orange,0,-.081,0);
  body(box(.144,.128,.215,.025),gun,0,.039,.063);
  body(box(.162,.115,.148,.022),yellow,0,.055,.056);
  body(box(.145,.101,.047,.012),orange,0,.041,-.043);
  body(box(.115,.07,.015),rubber,0,.041,-.07);
  body(box(.078,.015,.007),lamp,0,.052,-.079);
  for(const sign of [-1,1]) {
    body(box(.012,.021,.086),rubber,sign*.08,.068,.054);
    body(box(.006,.009,.06),lamp,sign*.087,.068,.054);
    for(const z of [.029,.064,.099])body(box(.008,.036,.013,.002),gun,sign*.081,.026,z).rotation.x=-.38;
  }
  body(box(.088,.039,.05),orange,.077,.025,.17);
  body(barrel(.024,.024,.124),rubber,.10,-.04,.17);
  body(barrel(.032,.032,.016),yellow,.10,-.107,.17);
  collar(.151,.092,.092,.044,orange);
  collar(.193,.084,.068,.046,gun);
  collar(.224,.059,.059,.041,steel);
  // The piston slides independently of the fixed collars and rotating bit.
  const piston=new T.Mesh(barrel(.072,.065,.035),gun);
  piston.castShadow=piston.receiveShadow=true;
  piston.position.set(0,.038,.245);
  piston.rotation.x=Math.PI/2;
  root.add(piston);
  const bit=P.bit=new T.Group();
  root.add(bit);
  bit.position.set(0,.038,.248);
  bit.rotation.x=Math.PI/2;
  part(bit,barrel(.035,.014,.173),gun,0,.0865,0);
  part(bit,barrel(.024,.003,.034),steel,0,.181,0);
  const edge=shared('edge',()=>new T.MeshStandardMaterial({
    color:0xdce8ed,metalness:.64,roughness:.31,side:T.DoubleSide
  }));
  for(const angle of [0,Math.PI]) {
    part(bit,shared('flight',flight),edge,0,0,0).rotation.y=angle;
    const tooth=part(bit,box(.023,.032,.024,.003),steel,0,.159,0);
    tooth.position.x=.026*Math.cos(angle+2.7*Math.PI);
    tooth.position.z=.026*Math.sin(angle+2.7*Math.PI);
    tooth.rotation.y=-angle-2.7*Math.PI;
  }
  mount();
  curveObject(root);
  let load=0;
  return (dt,activity,t)=>{
    load=T.MathUtils.damp(load,T.MathUtils.clamp(activity,0,1),15,dt);
    lamp.emissiveIntensity=.68+load*(2.4+.45*Math.sin(17*t));
    piston.position.z=.245+load*(.005+.005*Math.sin(52*t));
    bit.position.z=.248+load*(.003+.003*Math.sin(52*t));
  };
}
