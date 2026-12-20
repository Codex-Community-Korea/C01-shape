// Sample the game meshes once into small, local columns. The anchors stay in
// world coordinates even when rendering switches to the next image of the map.
import { Matrix4, Vector3 } from 'three';
import { wdelta } from '../core/constants.js';

export class ContactGrid {
  constructor(width, depth, resolution=8) {
    this.rate=resolution;
    // Include a centre sample even on the thinnest mast.
    this.w=Math.ceil(width*resolution)|1; this.d=Math.ceil(depth*resolution)|1;
    this.low=new Float32Array(this.w*this.d);
    this.high=new Float32Array(this.low.length);
    this.clear();
  }
  clear() {
    this.low.fill(Infinity); this.high.fill(-Infinity);
    this.bottom=Infinity; this.top=-Infinity;
  }
  triangle(a,b,c,mask) {
    const {rate:r,w,d}=this;
    const x0=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)*r+w/2-.5));
    const x1=Math.min(w-1,Math.floor(Math.max(a.x,b.x,c.x)*r+w/2-.5));
    const z0=Math.max(0,Math.ceil(Math.min(a.z,b.z,c.z)*r+d/2-.5));
    const z1=Math.min(d-1,Math.floor(Math.max(a.z,b.z,c.z)*r+d/2-.5));
    const bx=b.x-a.x, bz=b.z-a.z, cx=c.x-a.x, cz=c.z-a.z;
    const det=bx*cz-bz*cx;
    if (Math.abs(det)<1e-10) return;
    for(let j=z0;j<=z1;j++) for(let i=x0;i<=x1;i++){
      const dx=(i+.5-w/2)/r-a.x, dz=(j+.5-d/2)/r-a.z;
      const u=(dx*cz-dz*cx)/det, v=(dz*bx-dx*bz)/det;
      if (u< -1e-6 || v< -1e-6 || u+v>1.000001) continue;
      const y=a.y+(b.y-a.y)*u+(c.y-a.y)*v, k=j*w+i;
      if(mask && !mask(a.x+dx,y,a.z+dz))continue;
      this.high[k]=Math.max(this.high[k],y);
      this.low[k]=Math.min(this.low[k],y);
      this.top=Math.max(this.top,y); this.bottom=Math.min(this.bottom,y);
    }
  }
  sample(group,clip) {
    this.clear();
    const a=new Vector3(), b=new Vector3(), c=new Vector3(), m=new Matrix4();
    // Preserve rotation but strip the root's translation and construction scale.
    group.updateWorldMatrix(true,true);
    const base=new Matrix4().makeRotationFromQuaternion(group.quaternion).multiply(group.matrixWorld.clone().invert());
    // Shader cuts leave the original triangles in the GLB. Evaluate the cut
    // at each contact sample in the same local frame used by the material.
    let mask;
    if(clip){
      const inverse=base.clone().multiply(clip.frame.matrixWorld).invert(), point=new Vector3();
      mask=(x,y,z)=>clip.contains(point.set(x,y,z).applyMatrix4(inverse));
    }
    group.traverse(o=>{
      if(!o.isMesh || !o.visible || !o.parent.visible || o.userData.noContact || o.name==='plinth' || o.isInstancedMesh) return;
      if (o.material?.transparent && o.material.opacity<.5) return;
      const {index,attributes}=o.geometry, p=attributes.position;
      if (!p) return;
      m.multiplyMatrices(base,o.matrixWorld);
      const vertex=(v,i)=>v.fromBufferAttribute(p,index?index.getX(i):i).applyMatrix4(m);
      for(let i=0;i<(index?.count??p.count);i+=3) this.triangle(vertex(a,i),vertex(b,i+1),vertex(c,i+2),mask);
    });
    return this;
  }
  // Query the part of the grid intersected by a vertical cylinder.
  overlap(x,z,r,base,cap,fromAbove=true) {
    const {w,d,rate:s}=this;
    const none=fromAbove?-Infinity:Infinity;
    if(base>=this.top || cap<=this.bottom || Math.abs(x)>w/(2*s)+r || Math.abs(z)>d/(2*s)+r) return none;
    const u=x*s+w/2,v=z*s+d/2,rs=r*s;
    const x0=Math.max(0,Math.floor(u-rs)), x1=Math.min(w-1,Math.floor(u+rs));
    const z0=Math.max(0,Math.floor(v-rs)), z1=Math.min(d-1,Math.floor(v+rs));
    let value=none;
    for(let j=z0;j<=z1;j++) for(let i=x0;i<=x1;i++){
      const k=j*w+i;
      if(this.high[k]<=base || this.low[k]>=cap) continue;
      const dx=Math.max(0,Math.abs(i+.5-u)-.5), dz=Math.max(0,Math.abs(j+.5-v)-.5);
      if (dx*dx+dz*dz>rs*rs) continue;
      value=fromAbove?Math.max(value,this.high[k]):Math.min(value,this.low[k]);
    }
    return value;
  }
}

export function buildingContact(b,x,z,r,base,cap,above) {
  const s=b.model.group.scale.y;
  const y=b.contact.overlap(wdelta(x,b.cx),wdelta(z,b.cz),r,(base-b.y)/s,(cap-b.y)/s,above);
  return b.y+y*s;
}

// Query actual structure surfaces along the view ray. Coarse construction
// reservations must not block a drill pointed past a wing or under a canopy.
export function traceStructure(world,o,f,length) {
  let found=null, best=length;
  for(const b of world.contacts){
    if(b.hidden || !b.contact) continue;
    const x=wdelta(o.x,b.cx),z=wdelta(o.z,b.cz),y=o.y-b.y;
    const grid=b.contact,s=b.model.group.scale.y;
    if(Math.abs(x)>grid.w/(2*grid.rate)+best || Math.abs(z)>grid.d/(2*grid.rate)+best) continue;
    for(let t=0;t<best;t+=.06){
      const py=(y+f.y*t)/s;
      if(py>grid.top+.04 || py<grid.bottom-.04) continue;
      if(Number.isFinite(grid.overlap(x+f.x*t,z+f.z*t,.03,py-.04,py+.04))){
        found=b;best=t;break;
      }
    }
  }
  return found;
}
