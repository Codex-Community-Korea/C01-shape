// Expedition routes in metres, relative to the wreck. Deliberately avoid
// equal spacing, a central grid or a mountain / cavern on the carriageway.
import { W, wrapi, wdelta, clamp, smooth, lerp } from '../core/constants.js';
import { planet } from '../core/world-size.js';
import { hash2 } from '../core/noise.js';

const scale = (W-384)/1152;
const m = (small,large) => Math.round(lerp(small,large,scale));
const design = [
  ['polar','극지 빙원',-105,-158,-361,-582,274],
  ['sea','고대 바다',17,-132,89,-353,205],
  ['volcano','화산 칼데라',132,-120,472,-491,180],
  ['basalt','현무암 산맥',-144,-38,-532,-102,240],
  ['lava','용암 동굴',132,3,385,28,157],
  ['shelf',null,-116,129,-443,358,145],
  ['red','붉은 황무지',4,148,-81,310,174],
  ['storm','모래폭풍 회랑',136,140,333,566,259]
];
export const wildDistricts = !planet.wild ? [] : design.map(([id,name,a,b,x,z,r])=>({
  id,name,x:wrapi(96+m(a,x)),z:wrapi(96+m(b,z)),r:m(55,r)
}));
export const wildSites=wildDistricts.filter(s=>s.name);
const nodes = Object.fromEntries(wildDistricts.map(s=>[s.id,s]));
// The south pass is the only constructed access inside the protected survey.
nodes.pass = {x:96,z:209,id:'pass'};
export const trails = [], posts = [];
const established = planet.wild && !planet.pioneer;
const mask = established ? new Uint8Array(W*W) : null;
// One byte per metre sampled by the tyre ruts in the surface shader.
export const roadDistance=established ? new Uint8Array(W*W).fill(255) : null;
export function roadAt(x,z) {
  return mask ? mask[wrapi(Math.round(z))*W+wrapi(Math.round(x))]/255 : 0;
}

function stamp(x,z,d) {
  const width=4.4+Math.sin(d*.052)*.46, edge=7+1.8*Math.cos(d*.073);
  for(let j=Math.floor(z)-14;j<=z+14;j++)for(let i=Math.floor(x)-14;i<=x+14;i++){
    const k=wrapi(j)*W+wrapi(i);
    const radial=Math.sqrt((x-i)**2+(z-j)**2);
    if(radial<6)roadDistance[k]=Math.min(roadDistance[k],Math.round(255*radial/6));
    if(mask[k]===255) continue;
    const t=(radial-width)/edge;
    if(t<1)mask[k]=Math.max(mask[k],Math.round(255*smooth(clamp(1-t,0,1))));
  }
}

// Sample open Catmull-Rom curves in the unwrapped frame. The same points
// are consumed by terrain, rover navigation, fieldwork and cartography.
function trail(from,to,via=[],wx=0,wz=0) {
  const a=nodes[from], b=nodes[to], x=96+wdelta(a.x,96),z=96+wdelta(a.z,96);
  const path=[[x,z],...via.map(([u,v])=>[96+u,96+v]),[96+wdelta(b.x,96)+wx*W,96+wdelta(b.z,96)+wz*W]];
  const points=[], length=[0];
  const at=(i,k)=>path[clamp(i,0,path.length-1)][k];
  function sample(i,k,t) {
    const a=at(i-1,k),b=at(i,k),c=at(i+1,k),d=at(i+2,k);
    return b+.5*t*((c-a)+t*((2*a-5*b+4*c-d)+t*(-a+3*b-3*c+d)));
  }
  function add(x,z) {
    const last=points.at(-1);
    if(last) length.push(length.at(-1)+Math.hypot(x-last.x,z-last.z));
    points.push({x,z});
    stamp(x,z,length.at(-1));
  }
  add(x,z);
  for(let i=0;i<path.length-1;i++) {
    const steps=Math.max(1,Math.ceil(Math.hypot(at(i+1,0)-at(i,0),at(i+1,1)-at(i,1))));
    for(let n=1;n<=steps;n++){
      const x=sample(i,0,n/steps), z=sample(i,1,n/steps);
      const last=points.at(-1);
      const pieces=Math.ceil(Math.hypot(x-last.x,z-last.z)/1.8);
      for(let j=1;j<=pieces;j++)add(lerp(last.x,x,j/pieces),lerp(last.z,z,j/pieces));
    }
  }
  const total=length.at(-1), legs=Math.ceil(total/129);
  for(let i=1;i<legs;i++) {
    const at=total*(i+.18*(hash2(i,trails.length,817)-.5))/legs;
    const p=points[length.findIndex(s=>s>=at)];
    posts.push({x:wrapi(Math.round(p.x)),z:wrapi(Math.round(p.z)),id:'post-'+(posts.length+1),name:'보급소 '+(posts.length+1),tint:'#82e6ca'});
  }
  trails.push({from,to,points,length,total});
}
if(established) {
  const via=(...list)=>list.map(([a,b,c,d])=>[m(a,c),m(b,d)]);
  trail('pass','red',via([0,125,0,150],[3,134,-21,199],[3,141,-71,249]));
  trail('red','shelf',via([-41,159,-169,354],[-87,141,-247,334],[-102,129,-371,375]));
  trail('shelf','basalt',via([-137,96,-454,256],[-149,42,-539,173],[-139,12,-573,59],[-139,-15,-511,-19]));
  trail('basalt','polar',via([-150,-89,-590,-229],[-136,-128,-514,-320],[-112,-136,-472,-475]));
  trail('polar','sea',via([-70,-168,-288,-485],[-31,-145,-164,-469],[1,-140,-92,-383]));
  trail('sea','volcano',via([47,-151,157,-364],[75,-162,269,-469],[101,-140,354,-450]));
  trail('volcano','lava',via([151,-85,504,-372],[143,-49,396,-278],[131,-27,358,-125]));
  trail('lava','storm',via([128,33,341,156],[128,73,381,262],[147,113,302,403]));
  trail('storm','red',via([101,152,239,507],[53,140,111,475],[27,150,71,359]));
  trail('basalt','lava',via([-175,-65,-651,-146],[-205,-57,-864,-117],[-233,-43,-978,-41],[-249,-26,-1111,-33],[-252,-12,-1148,-9]),-1);
  trail('shelf','polar',via([-104,161,-348,494],[-114,198,-431,720],[-111,215,-395,849]),0,1);
  if(W>=768) {
    trail('lava','red',via([117,34,249,73],[105,93,166,196],[45,125,42,224]));
    trail('volcano','storm',via([103,-155,382,-631],[84,-211,398,-771],[120,-235,283,-879]),0,-1);
  }
}

// The first leg follows the established landing corridor. Leave its voxels
// unchanged. Route costs use track length, including crossings of either seam.
const approach = Array.from({length:108},(_,i)=>({x:96,z:102+i}));
const routes = established ? [...trails, {from:'home',to:'pass',points:approach}] : [];
const graph = new Map();
function join(a,b) {
  if(!graph.has(a))graph.set(a,[]);
  graph.get(a).push({point:b,distance:Math.hypot(wdelta(a.x,b.x),wdelta(a.z,b.z))});
}
for(const {from,to,points} of routes) {
  const endpoints = [nodes[from],nodes[to]];
  if (endpoints[0]) { join(endpoints[0],points[0]); join(points[0],endpoints[0]); }
  if (endpoints[1]) { join(endpoints[1],points.at(-1)); join(points.at(-1),endpoints[1]); }
  for(let i=1;i<points.length;i++) {
    join(points[i-1],points[i]);
    join(points[i],points[i-1]);
  }
}
function nearestTrack(p) {
  let nearest, best=Infinity;
  for (const node of graph.keys()) {
    const dx=wdelta(node.x,p.x),dz=wdelta(node.z,p.z),d=dx*dx+dz*dz;
    if(d<best){best=d;nearest=node;}
  }
  return nearest;
}
// A suffix of a shortest path is itself shortest. Keep one destination
// and its remaining distances, never the full search maps. A detour or a
// different destination falls back to a fresh search on the same graph.
let lastRoute;
const gap=(p,q)=>Math.hypot(wdelta(p.x,q.x),wdelta(p.z,q.z));
export function directions(p,goal) {
  if(!established || !goal) return null;
  const a=nearestTrack(p);
  if(lastRoute && goal.x===lastRoute.x && goal.z===lastRoute.z) {
    const i=lastRoute.path.indexOf(a);
    if(i!==-1) return {path:lastRoute.path.slice(i),meters:lastRoute.left[i]+gap(p,a)+lastRoute.tail};
  }
  const b=nearestTrack(goal);
  const dist=new Map([[a,0]]), previous=new Map(), open=new Set([a]);
  while(open.size){
    let u, best=Infinity;
    for(const k of open)if(dist.get(k)<best){u=k;best=dist.get(k);}
    open.delete(u);
    if(u===b)break;
    for(const edge of graph.get(u)){
      const v=edge.point, cost=best+edge.distance;
      if(cost>=(dist.get(v)??Infinity))continue;
      dist.set(v,cost);previous.set(v,u);open.add(v);
    }
  }
  if(!dist.has(b))return null;
  const path=[];
  for(let point=b;point;point=previous.get(point))path.push(point);
  path.reverse();
  const meters=dist.get(b), tail=gap(goal,b);
  lastRoute={x:goal.x,z:goal.z,tail,path:path.slice(),left:path.map(point=>meters-dist.get(point))};
  return {path,meters:meters+gap(p,a)+tail};
}
