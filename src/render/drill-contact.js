import * as T from 'three';
import { Cuttings } from './cuttings.js';
import { curveMaterial } from './curve.js';
import { mulberry32 } from '../core/noise.js';

// Branches are drawn once in the local plane of the struck metal face.
// Scale the fracture about the contact point, not the whole selected voxel.
function fractureMap(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=384;
  const c=canvas.getContext('2d'),rng=mulberry32(753);
  c.translate(192,192);
  c.lineJoin=c.lineCap='round';
  const glow=c.createRadialGradient(0,0,4,0,0,143);
  glow.addColorStop(0,'#ffcd69');glow.addColorStop(.42,'#7c2c14c2');glow.addColorStop(1,'#1f0c0400');
  c.fillStyle=glow;c.fillRect(-192,-192,384,384);
  for(let i=0;i<9;i++){
    const a=(i+rng()*.54)*2*Math.PI/9;
    const length=113+70*rng();
    c.save();c.rotate(a);
    c.beginPath();c.moveTo(0,0);
    for(let n=1;n<=7;n++){
      const x=length*n/7,y=(rng()-.5)*29;
      c.lineTo(x,y);
      if(n===3||n===5){
        c.lineTo(x+12,y+15);c.lineTo(x+34,y+23);c.lineTo(x+41,y+40);c.moveTo(x,y);
      }
    }
    for(const [width,tint] of [[12,'#1d0e09'],[6,'#cf4011'],[2.8,'#ffd58a']]){
      c.lineWidth=width;c.strokeStyle=tint;c.stroke();
    }
    c.restore();
  }
  const core=c.createRadialGradient(0,0,8,0,0,72);
  core.addColorStop(0,'#fffde2');core.addColorStop(.46,'#ffbe45');core.addColorStop(1,'#ff541000');
  c.fillStyle=core;c.fillRect(-72,-72,144,144);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  return map;
}

export class DrillContact {
  constructor(scene,face){
    this.chips=new Cuttings(scene,72);
    this.normal=new T.Vector3();
    this.decal=new T.Mesh(new T.PlaneGeometry(),curveMaterial(new T.MeshBasicMaterial({
      map:fractureMap(),transparent:true,depthWrite:false,toneMapped:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
    })));
    this.decal.position.z=.008;
    this.decal.renderOrder=16;
    this.decal.visible=false;
    face.add(this.decal);
  }
  press(target,point,progress,pulse,wide){
    const pressure=Math.min(1,progress);
    this.normal.set(target.nx,target.ny,target.nz);
    this.decal.visible=progress<1;
    this.decal.scale.setScalar((.25+.77*Math.sqrt(pressure))/(wide?3:1));
    this.decal.material.color.setRGB(1.4+pressure,1.15+.61*pressure,1.05);
    if(pulse||pressure===1)this.chips.spray(point,this.normal,pressure===1?24:7,2.6+pressure*3.9);
  }
}
