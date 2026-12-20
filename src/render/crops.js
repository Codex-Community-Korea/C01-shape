// A single instanced batch for all the pressure trays, plants and water jets.
import * as T from 'three';
import { G } from '../core/state.js';
import { near, clamp, MIN_POWER } from '../core/constants.js';
import { curveObject } from './curve.js';
import { uploadParticleRange } from './particle-upload.js';

export class CropBeds {
  constructor(scene,capacity) {
    const material=new T.MeshStandardMaterial({roughness:.75});
    // Per tray: 3 base, 14 plant, 7 supply and 8 sprinkler boxes. One shared cursor.
    this.mesh=new T.InstancedMesh(new T.BoxGeometry(),material,capacity*32+4);
    this.mesh.count=0;
    this.pose=new T.Object3D();
    this.tint=new T.Color();
    scene.add(curveObject(this.mesh));
  }
  box(x,y,z,w,h,d,color,tilt=0) {
    const p=this.pose, i=this.mesh.count++;
    p.position.set(this.x+x,this.y+y,this.z+z);
    p.scale.set(w,h,d);
    p.rotation.z=tilt;
    p.updateMatrix();
    this.mesh.setMatrixAt(i,p.matrix);
    this.mesh.setColorAt(i,this.tint.set(color));
  }
  draw(plots,target,player,time) {
    this.mesh.count=0;
    for(const b of plots) {
      this.x=near(b.x+.5,player.x);
      this.y=b.y+1;
      this.z=near(b.z+.5,player.z);
      if(Math.hypot(this.x-player.x,this.z-player.z)>60) continue;
      const g=b.progress;
      this.box(0,.1,0,.98,.2,.98,0xe4ded4);
      this.box(0,.2,0,.89,.07,.89,b.wet?0x563528:0xa66439);
      this.box(0,.12,.495,.76,.064,.04,b.auto?0x12f9f2:g===1?0xffdf42:0xf87031);
      for(const side of [-1,1]) {
        const x=side*.21, z=side*.12;
        const size=.08+g*.92;
        const corn=b.crop==='corn', potato=b.crop==='potato';
        const h=(corn?1.42:potato ? .49:.94)*size;
        this.box(x,.23+h/2,z,.072,h,.072,0x559331);
        for(let j=0;j<4;j++) {
          const sign=j%2?1:-1;
          this.box(x+sign*.105*size,.23+h*(.38+j*.15),z+sign*.06,
            size*(corn ? .36:.26),.085*size,.19*size,j%2?0x97df34:0x44ac45,sign*.52);
        }
        const fruit=clamp((g-.38)*1.85,0,1);
        if(fruit>0) for(const sign of [-1,1]) {
          const y=potato ? .28:.23+h*(.64+sign*.11);
          this.box(x+sign*.095,y,z+.095,.16*fruit,(corn ? .32:.15)*fruit,.17*fruit,
            corn?0xffcc24:potato?0xf5b057:g>.72?0xff3520:0xff9e22,corn?sign*.3:0);
        }
      }
      // A blue inlet and amber bus are visible along both edges of a row.
      // Dark hoses and a red breaker remain when power or water is lost.
      if(b.linked) {
        this.box(-.435,.275,0,.085,.08,1,b.auto?0x16dffc:0x344754);
        this.box(.435,.275,0,.085,.08,1,b.power?0xffb226:0x573733);
        this.box(-.37,.48,-.36,.18,.48,.18,0x174667);
        this.box(-.37,.49,-.255,.11,b.auto ? .39 : .06,.045,b.auto?0x47deff:0x79838e);
        this.box(.37,.48,-.36,.18,.48,.18,0x344354);
        this.box(.37,.69,-.36,.2,.085,.2,b.power?0xffcb27:0xff3016);
        if(b.power) this.box(.435,.34,(time*1.8%1)-.5,.1,.08,.18,0xffed72);
      }
      if(b.auto) {
        this.box(0,.76,-.43,.055,1.5,.055,0x2a5360);
        const sweep=Math.sin(time*2+b.z)*.34;
        this.box(0,1.53,-.43,.88,.08,.12,0xbfe9f7);
        this.box(sweep,1.48,-.4,.2,.09,.2,0x04dfef);
        for(let k=0;k<5;k++) {
          const t=(time*1.5+k/5)%1;
          this.box(sweep*(1-t),1.4-t*1.12,-.37+.73*t,.045,.078,.045,0x72ecff);
        }
      }
    }
    if(target) {
      this.x=near(target.x+.5,player.x);
      this.z=near(target.z+.5,player.z);
      this.y=target.y+1.08;
      for(const s of [-.5,.5]) {
        this.box(s,0,0,.065,.065,1.06,0x52ff9a);
        this.box(0,0,s,1,.065,.065,0x52ff9a);
      }
    }
    this.mesh.visible=this.mesh.count>0;
    uploadParticleRange(this.mesh.instanceMatrix,this.mesh.count);
    uploadParticleRange(this.mesh.instanceColor,this.mesh.count);
  }

  // Diagnostic overlay only while farming. Follow one bed so a whole field
  // shares two supply lines instead of drawing overlapping arcs per plant.
  flow(b,greenhouse,buildings,player,time) {
    if(this.lines) this.lines.visible=false;
    if(!greenhouse || !b || !b.power) return;
    if(!this.lines) {
      this.lines=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),210);
      buildings.scene.add(curveObject(this.lines));
    }
    const lines=this.lines;
    lines.count=0;
    const source=buildings.list.filter(g=>!g.damaged && !g.hidden && g.build>=1);
    const pump=source.find(g=>g.type==='extractor' && g.eff>=MIN_POWER);
    const generator=source.find(g=>g.type==='reactor') ||
      source.find(g=>g.type==='solar' && G.sky.sunDir.y>0) ||
      source.find(g=>g.type==='battery' && buildings.power.stored>0) || source.find(g=>g.type==='hab');
    const end={cx:b.x+.5,cz:b.z+.5,y:b.y+2,def:{h:.5}};
    const arc=(from,to,blue)=>{
      if(!from) return;
      const x=near(from.cx,player.x),z=near(from.cz,player.z);
      const dx=near(to.cx,x)-x,dz=near(to.cz,z)-z;
      const length=Math.hypot(dx,dz);
      if(length>70) return;
      const n=Math.min(50,Math.ceil(length*2.2));
      const y0=from.y+from.def.h+.25,y1=to.y+to.def.h+.25;
      const lift=Math.min(6,length*.22)+(blue?0:1);
      for(let i=0;i<n;i++) {
        const u=(i+(time*2%1))/n;
        const r=i%5===0 ? .19 : .09;
        this.pose.position.set(x+dx*u,y0+(y1-y0)*u+4*u*(1-u)*lift,z+dz*u);
        this.pose.scale.setScalar(r);
        this.pose.rotation.z=.785;
        this.pose.updateMatrix();
        lines.setMatrixAt(lines.count,this.pose.matrix);
        this.tint.set(blue?0x10cffe:0xffaa16).multiplyScalar(i%5===0?2:1);
        lines.setColorAt(lines.count++,this.tint);
      }
    };
    arc(generator,greenhouse,false);
    arc(greenhouse,end,false);
    if(b.auto) {arc(pump,greenhouse,true);arc(greenhouse,end,true);}
    lines.visible=lines.count>0;
    uploadParticleRange(lines.instanceMatrix,lines.count);
    uploadParticleRange(lines.instanceColor,lines.count);
  }
}
