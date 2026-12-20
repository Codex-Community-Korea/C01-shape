import * as THREE from 'three';
import { bakeModel } from './bake.js';
import { curveObject } from './curve.js';

// A slewing davit on the first habitat. Keep all moving parts above the
// doorway and parent them to the shell so dismantling removes the rig.
export function cargoDavit(hab) {
  const base=new THREE.Group(), boom=new THREE.Group(), pallet=new THREE.Group();
  const metal=color=>new THREE.MeshStandardMaterial({color,roughness:.48,metalness:.32});
  const dark=metal(0x263347), white=metal(0xe8e4dc), orange=metal(0xf28b33);
  const light=new THREE.MeshBasicMaterial({color:0x73faff});
  function tube(parent,mat,r,a,b) {
    const p=new THREE.Vector3(...a), q=new THREE.Vector3(...b);
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r,r,p.distanceTo(q),16),mat);
    mesh.position.lerpVectors(p,q,.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),q.sub(p).normalize());
    mesh.castShadow=mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }
  const ring=(node,mat,r,y,h,x=0,z=0)=>tube(node,mat,r,[x,y,z],[x,y+h,z]);
  ring(base,dark,.76,3.35,.64);
  ring(base,white,.63,3.96,.3);
  ring(base,light,.57,4.26,.06);
  base.add(boom);
  ring(boom,dark,.37,4.32,.8);
  for(const z of [-.19,.19]) {
    tube(boom,orange,.14,[0,4.84,z],[1.36,6.86,z]);
    tube(boom,white,.105,[1.36,6.86,z],[4.3,6.14,z]);
    tube(boom,dark,.057,[.36,4.65,z],[2.06,6.68,z]);
    tube(boom,orange,.067,[1.32,6.38,z],[4.3,6.14,z]);
  }
  for(const [x,y] of [[0,4.84],[1.36,6.86],[4.3,6.14]]) {
    tube(boom,dark,.255,[x,y,-.36],[x,y,.36]);
    tube(boom,orange,.164,[x,y,-.39],[x,y,.39]);
  }
  ring(boom,light,.09,7.07,.15,1.36);
  const line=ring(boom,dark,.032,0,1,4.3);
  pallet.position.x=4.3;
  boom.add(pallet);
  for(const x of [-.5,.5]) {
    tube(pallet,dark,.03,[0,0,0],[x,-.42,0]);
    ring(pallet,white,.45,-1.47,1.06,x);
    ring(pallet,orange,.46,-1.28,.21,x);
    ring(pallet,dark,.47,-.55,.14,x);
    ring(pallet,dark,.47,-1.5,.12,x);
    ring(pallet,light,.46,-.72,.06,x);
  }
  bakeModel(base,{line},'davit');
  curveObject(base);
  hab.model.group.add(base);
  return t=>{
    const length=1.52+.86*Math.sin(t*1.35);
    boom.rotation.y=-.46+.6*Math.sin(t*.65);
    pallet.position.y=6.14-length;
    line.position.y=6.14-length/2;
    line.scale.y=length;
  };
}
