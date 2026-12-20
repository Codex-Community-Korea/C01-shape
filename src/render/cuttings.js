import * as T from 'three';
import { curveMaterial } from './curve.js';
import { shardGeometry } from './wreckage.js';
import { hash2 } from '../core/noise.js';
import { near } from '../core/constants.js';

const forward=new T.Vector3(0,0,1);
// A bounded visual pool shared by the two metal-on-rock effects. The local
// seed keeps cosmetic emissions independent of ore drops and collision RNG.
export class Cuttings {
  constructor(scene,capacity){
    this.serial=0;
    this.capacity=capacity;
    this.fragments=[];
    this.dummy=new T.Object3D();
    this.color=new T.Color();
    this.velocity=new T.Vector3();
    this.flakes=new T.InstancedMesh(shardGeometry(),curveMaterial(
      new T.MeshStandardMaterial({vertexColors:true,metalness:.48,roughness:.37})),capacity);
    this.hot=new T.InstancedMesh(new T.OctahedronGeometry(1),curveMaterial(
      new T.MeshBasicMaterial({toneMapped:false})),capacity);
    this.batches=[this.flakes,this.hot];
    for(const mesh of this.batches){
      mesh.count=0;
      mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.setColorAt(0,this.color);
      scene.add(mesh);
    }
  }
  spray(origin,normal,count,power,skid=false){
    for(let i=0;i<count&&this.fragments.length<this.capacity;i++){
      const seed=++this.serial,r=k=>hash2(seed,k,341);
      const hot=i%3!==0;
      const v=new T.Vector3(r(1)-.5,r(2)*.55+.09,r(3)-.5);
      v.addScaledVector(normal,.45+r(4)*.7).normalize().multiplyScalar(power*(.46+r(5))*(hot?1:.56));
      this.fragments.push({origin:origin.clone(),v,hot,age:0,
        life:(hot?.14:.38)+r(6)*(hot?.22:.37),
        size:(skid?2.7:1)*(.084+r(7)*.144),spin:r(8)*17+7,
        tint:skid&&r(9)<.63?0xa55736:r(9)<.8?0xe0803c:0xc6d6dc});
    }
  }
  // Reuse the skid pool in flight without shifting the later ground spray.
  eject(origin,normal,velocity,count){
    const start=this.fragments.length,serial=this.serial;
    this.spray(origin,normal,count,18,true);
    for(let i=start;i<this.fragments.length;i++){
      const part=this.fragments[i];
      part.v.add(velocity);
      if(!part.hot){part.tint=i%2?0x8494a2:0xd6d9db;part.size*=1.35;}
    }
    this.serial=serial;
  }
  update(dt,ref){
    if(!this.fragments.length)return;
    const o=this.dummy;
    for(const m of this.batches)m.count=0;
    let live=0;
    for(const f of this.fragments){
      const t=f.age+=dt;
      if(t>=f.life)continue;
      const u=t/f.life,dy=f.hot?6:8;
      o.position.copy(f.origin).addScaledVector(f.v,t);
      o.position.y-=dy*t*t;
      o.position.x=near(o.position.x,ref.x);o.position.z=near(o.position.z,ref.z);
      const m=f.hot?this.hot:this.flakes;
      if(f.hot){
        this.velocity.copy(f.v);this.velocity.y-=2*dy*t;
        const width=f.size*.068*(1-u*.72);
        o.scale.set(width,width,this.velocity.length()*.026*(1-u*.7));
        o.quaternion.setFromUnitVectors(forward,this.velocity.normalize());
        this.color.setRGB(4.5*(1-u),2.85*(1-u)**2,.72*(1-u)**3);
      }else{
        o.rotation.set(t*f.spin,f.spin+t*8,f.spin*t*.61);
        const s=f.size*(1-u**3);
        o.scale.set(s,s*2.2,s*.78);
        this.color.setHex(f.tint);
      }
      o.updateMatrix();m.setMatrixAt(m.count,o.matrix);m.setColorAt(m.count++,this.color);
      this.fragments[live++]=f;
    }
    this.fragments.length=live;
    for(const m of this.batches)m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;
  }
  dispose(){
    for(const m of this.batches){m.removeFromParent();m.dispose();m.geometry.dispose();m.material.dispose();}
  }
}
