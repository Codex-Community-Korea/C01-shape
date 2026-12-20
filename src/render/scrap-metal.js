// Closed skins with torn ends made from the same triangles sampled for boots
// and drill hits. Build once, then batch every piece into the terrain mesh.
import { BoxGeometry, CylinderGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function metal(g, warp) {
  const p=g.attributes.position;
  if(warp)for(let i=0;i<p.count;i++)p.setXYZ(i,...warp(p.getX(i),p.getY(i),p.getZ(i)));
  g.computeVertexNormals();
  return g;
}

function sheet(width,depth,bend=1){
  const h=width*.5;
  const seam=(x,z)=>bend*(.2*Math.abs(x+.1)-.14*Math.sin(4*x)-.04*Math.abs(z));
  // Crenellations stop at the last ring, keeping the two skins joined.
  const skin=metal(new BoxGeometry(width,.048,depth,8,1,8),(x,y,z)=>{
    const end=Math.abs(x)>.99*h;
    const split=end?(.055+.049*Math.cos(34*z+5*x))*(x<0?1:-1):0;
    x+=split;
    return [x,y+seam(x,z)+.42*split,z+.022*Math.sin(6*x)];
  });
  const parts=[skin];
  for(const x of [-h*.58,h*.46]){
    const angle=Math.atan((seam(x+.03,0)-seam(x-.03,0))/.06);
    const rail=new BoxGeometry(.076,.063,depth*.91).rotateZ(angle).translate(x,seam(x,0)+.034,0);
    parts.push(rail);
    for(const z of [-.28,0,.28]){
      const bolt=new CylinderGeometry(.021,.026,.035,6).translate(x,seam(x,0)+.073,z*depth);
      parts.push(bolt);
    }
  }
  return mergeGeometries(parts);
}

function duct(){
  // Roll one strip around the split pipe. Keep the inner wall and two
  // exposed lips so its broken end is visible even when seen from behind.
  const g=metal(new BoxGeometry(1,.03,1,8,1,18),(u,v,w)=>{
    const a=w*5.74-.62, end=Math.abs(u)>.49;
    const kink=Math.max(0,u-.06);
    const r=.167+v+.025*Math.sin(a*3+u*4);
    return [u*1.12+(end?.055*Math.sin(7*a):0),
      Math.sin(a)*r-.63*kink+.23*u,Math.cos(a)*r+.18*u*u];
  });
  const collar=new CylinderGeometry(.212,.212,.067,16,1,true)
    .rotateZ(Math.PI/2).rotateZ(.22).translate(-.31,-.07,.018);
  return mergeGeometries([g,collar]);
}

function spar(){
  const parts=[];
  for(const y of [-.134,.134])parts.push(new BoxGeometry(1.08,.042,.34,7,1,4).translate(0,y,0));
  parts.push(new BoxGeometry(1.04,.268,.05,7,3,1));
  return metal(mergeGeometries(parts),(x,y,z)=>{
    const crush=Math.max(0,x-.08);
    return [x+Math.abs(x)*.092*Math.cos(24*z+12*y),y+.61*crush,.84*z-.39*crush+.06*Math.sin(x*9)];
  });
}

export function salvageParts(){
  const bent=sheet(1.13,.69);
  const pipe=duct(), rail=spar();
  // A crushed stack retains a tall contact surface for pieces on top.
  const pile=mergeGeometries([
    sheet(.97,.84,-1).rotateY(-.22).translate(0,-.29,.01),
    rail.clone().rotateY(1.12).translate(.09,-.063,0),
    pipe.clone().rotateY(.18).translate(0,.14,.05),
    sheet(1.04,.74).rotateY(.4).translate(0,.254,0)
  ]);
  return [bent,pipe,rail,pile];
}
