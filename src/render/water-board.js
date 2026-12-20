import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, Color } from 'three';
import { curveObject } from './curve.js';

// Cross sections run from the twin jet outlets to a raised, tapered bow.
// Bake the rail, grip pads and running lights into one vertex-coloured mesh.
export function makeBoard() {
  const positions = [], colors = [];
  function quad(a,b,c,d,hex) {
    const color = new Color(hex);
    for (const v of [a,b,c,a,c,d]) {
      positions.push(...v);
      colors.push(color.r,color.g,color.b);
    }
  }
  const graphite = 0x172635, shell = 0xe5edf1, orange = 0xff6121, light = 0x54faff;
  function hull(rows, offset, paint) {
    let prev;
    for (const [z,w,y,h] of rows) {
      const ring = [[-.78,0],[.78,0],[1,-.28],[.86,-.77],[.46,-1],[-.46,-1],[-.86,-.77],[-1,-.28]]
        .map(([x,v])=>[offset+x*w,y+v*h,z]);
      for (let i=0;i<8;i++) {
        const j=(i+1)%8;
        if (prev) quad(prev[i],ring[i],ring[j],prev[j],paint[i]);
        else quad(ring[i],ring[j],[offset,y-h*.5,z],[offset,y-h*.5,z],graphite);
      }
      prev = ring;
    }
  }
  hull([[-1.22,.33,-.03,.15],[-.8,.46,-.012,.20],[.55,.45,-.012,.20],
    [1,.36,.026,.16],[1.31,.19,.12,.09],[1.42,0,.16,0]],0,
    [shell,orange,graphite,graphite,graphite,graphite,graphite,orange]);
  for (const side of [-1,1]) {
    const x=side*.35;
    hull([[-1.32,.105,-.008,.17],[-1.14,.13,.038,.24],[-.76,.13,.05,.23],[-.47,0,-.04,0]],
      x,[orange,graphite,shell,graphite,graphite,graphite,shell,graphite]);
    const strip = (a,b,y,z,w,color) => quad([a,y,z],[a,y,z+w],[b,y,z+w],[b,y,z],color);
    strip(x-.04,x+.04,.055,-1.02,.23,light);
    quad([x-.075,-.045,-1.325],[x+.075,-.045,-1.325],[x+.075,-.116,-1.325],[x-.075,-.116,-1.325],light);
    const a=side*.018,b=side*.21;
    for (const z of [-.72,-.55,.28]) {
      quad([a,0,z+.12],[a,0,z+.2],[b,0,z+.08],[b,0,z],side>0 ? orange : graphite);
    }
  }
  quad([-.28,0,-.36],[-.28,0,.26],[.28,0,.26],[.28,0,-.36],graphite);
  const geo = new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return curveObject(new Mesh(geo,new MeshStandardMaterial({vertexColors:true, roughness:.43, metalness:.22})));
}

export function poseBoard(p,t) {
  const group=p.model.group;
  if (!p.boardMesh) {
    p.boardMesh=makeBoard();
    group.add(p.boardMesh);
  }
  const glide=Math.min(1,p.speed/15);
  p.boardMesh.visible=true;
  group.position.y+=.014*Math.sin(t*4.3);
  const {torso,armL,armR}=p.model.parts;
  torso.rotation.x=.08+.18*glide;
  torso.rotation.z=p.boardLean;
  armL.rotation.z=.48+.38*glide-p.boardLean;
  armR.rotation.z=-.48-.38*glide-p.boardLean;
}
