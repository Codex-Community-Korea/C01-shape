// Chapter six only. The waterfront projection replays the planet's history
// without rewinding the actual air, water, population or player's edits.
import * as THREE from 'three';
import { G } from '../core/state.js';
import { near, clamp, smooth, wdelta } from '../core/constants.js';
import { B } from '../data/blocks.js';
import { dockHeight } from './blue-mars.js';
import { curveObject } from '../render/curve.js';

const paving = new Set([B.GRASS,B.SAND,B.REGOLITH,B.DARKSAND,B.BASALT]);
// One cross-section per metre travelled. Replace only the surface underfoot,
// leaving cliffs, trees, ore, buildings and the open water intact.
export function pave(world,buildings,x,y,z,acrossX) {
  let tiles=0,lit=false;
  for(let lane=-1;lane<=1;lane++) {
    const a=x+(acrossX?lane:0), b=z+(acrossX?0:lane);
    const id=world.get(a,y,b);
    if(!paving.has(id) && !(id===B.BRICK && dockHeight(a,b)===y)) continue;
    if(buildings.some(f=>Math.abs(wdelta(a+.5,f.cx))<f.w/2 && Math.abs(wdelta(b+.5,f.cz))<f.d/2)) continue;
    if(G.buildings?.farm?.occupies(a,y,b)) continue;
    const above=world.get(a,y+1,b);
    if(above!==B.AIR && above!==B.TALLGRASS) continue;
    if(above===B.TALLGRASS) world.set(a,y+1,b,B.AIR,{noLight:true});
    const lamp=lane!==0 && (acrossX?z:x)%3===0;
    world.set(a,y,b,lamp ? B.CRYSTAL_LAMP : B.PANEL,{noLight:true});
    lit ||= lamp;
    tiles++;
  }
  if(lit) world.relightArea(x-1,z-1,x+1,z+1);
  return tiles;
}

// Each triangular facet has a fixed elevation. Ocean fills the basins first,
// followed by green land and polar ice. The surface remains legible at dusk.
function planet() {
  const geo=new THREE.IcosahedronGeometry(2.35,8);
  const p=geo.attributes.position;
  const colors=new THREE.BufferAttribute(new Float32Array(p.count*3),3);
  geo.setAttribute('color',colors);
  const point=new THREE.Vector3(), face=new THREE.Vector3();
  const facets=[];
  for(let i=0;i<p.count;i+=3) {
    face.set(0,0,0);
    for(let j=i;j<i+3;j++) face.add(point.fromBufferAttribute(p,j));
    const {x,y,z}=face.normalize();
    const h=Math.sin(x*7+z*4)+Math.cos(y*8+x*2)+.65*Math.cos(11*z-5*y);
    const shade=.83+.28*y+.12*x;
    const wet=h<.35, ice=Math.abs(y)>.91;
    const tint=ice?0xd6ffff:wet?(h<-.6?0x126dce:0x16cbea):h>1.4?0xb6e755:0x30d78a;
    facets.push({i,at:wet ? .2+.07*h:.38+.1*h,
      from:new THREE.Color(h<0?0xb43418:0xff8839).multiplyScalar(shade),
      to:new THREE.Color(tint).multiplyScalar(shade*1.35)});
  }
  const globe=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true}));
  const color=new THREE.Color();
  function paint(t) {
    for(const f of facets) {
      color.copy(f.from).lerp(f.to,smooth(clamp((t-f.at)*3,0,1)));
      for(let k=f.i;k<f.i+3;k++) colors.setXYZ(k,color.r,color.g,color.b);
    }
    colors.needsUpdate=true;
  }
  paint(1);
  return {globe,paint};
}

// Plant the bare grass at the rim once. Leave cleared beds, trees and all
// later construction alone, even when replaying the projection.
export function bloom(world) {
  let count=0;
  for(let x=110;x<=138;x++) for(let z=58;z<=86;z++) {
    const d=Math.hypot(x-124,z-72);
    if(d<13 || d>14.7 || world.get(x,27,z)!==B.GRASS || world.get(x,28,z)!==B.AIR) continue;
    if(G.buildings?.farm?.occupies(x,27,z)) continue;
    if(world.edits.get(world.idx(x,28,z))===B.AIR) continue;
    world.set(x,28,z,(x+z)%3 ? B.FLOWER : B.ROSE,{noLight:true});
    count++;
  }
  if(count) world.relightArea(110,58,138,86);
  return count;
}

export class ClimateEngine {
  constructor(scene) {
    this.root=new THREE.Group();
    const {globe,paint}=planet();
    this.globe=globe;
    this.paint=paint;
    this.root.add(globe);
    this.rings=[0x47fbff,0xffc258].map((color,i)=>{
      const ring=new THREE.Mesh(new THREE.TorusGeometry(3+i*.55,.073,6,64),
        new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(2)}));
      this.root.add(ring);
      return ring;
    });
    // One instanced draw call for eight parabolic streams of water.
    const drops=this.drops=new THREE.InstancedMesh(new THREE.BoxGeometry(.13,.18,.13),
      new THREE.MeshBasicMaterial(),8*24);
    const cyan=new THREE.Color(.12,1.6,2.7), gold=new THREE.Color(3,1.65,.28);
    for(let i=0;i<drops.count;i++) drops.setColorAt(i,i%7 ? cyan : gold);
    this.matrix=new THREE.Matrix4();
    this.root.add(drops);
    scene.add(curveObject(this.root));
    this.time=0;
    this.elapsed=Infinity;
    this.paving=false;
    this.meters=0;
    this.quiet=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }
  update(dt) {
    const {input,player:p,world,buildings}=G;
    const canUse=input.fieldKeys && !buildings.ghost && !G.menu && !G.expedition?.riding;
    if(canUse && (input.hit('Enter') || input.hit('NumpadEnter'))) {
      this.elapsed=0;
      G.audio.play('build');
      G.ui.toast('기후 코어 가동 · 붉은 대지에서 푸른 바다로');
    }
    if(canUse && input.hit('Period')) {
      this.paving=!this.paving;
      this.last=null;
      G.ui.toast(this.paving?'자동 포장 켜짐 · 부두나 평지를 걸어 길을 놓으세요':'자동 포장 꺼짐 · 누적 '+this.meters+' m');
    }
    if(this.paving && canUse && !p.swimming && !p.boarding && p.p.y>G.water.level) {
      const x=Math.floor(p.p.x), z=Math.floor(p.p.z);
      // Descending the dock carries the pilot over the next tread in midair.
      const dock=dockHeight(x,z);
      const onDock=dock!==null && p.p.y>=dock+.95 && p.p.y<=dock+2.5;
      const y=onDock ? dock : Math.floor(p.p.y-.5);
      if((onDock || p.body.grounded) && (!this.last || this.last.x!==x || this.last.z!==z || this.last.y!==y)) {
        const across=this.last ? Math.abs(z-this.last.z)>=Math.abs(x-this.last.x) : Math.abs(Math.cos(p.yaw))>=.707;
        this.last={x,y,z};
        if(pave(world,buildings.list,x,y,z,across)) {
          this.meters++;
          G.fx.burst(p.p.x,p.p.y+.12,p.p.z,{n:8,speed:1.8,life:.38,spread:1,size:.14,size1:.02,color:[.3,2,3],up:true});
        }
      }
    }
    const t=this.time+=dt;
    const elapsed=this.elapsed+=dt;
    const x=near(124.5,p.p.x), z=near(71.5,p.p.z);
    this.root.visible=Math.hypot(x-p.p.x,z-p.p.z)<105;
    if(elapsed<5+dt) this.paint(clamp((elapsed-1)/4,0,1));
    if(elapsed>=5 && elapsed-dt<5) {
      if(!this.bloomed) {
        bloom(world);
        this.bloomed=true;
      }
      G.ui.toast('테라포밍 100% · 푸른 화성','ok');
      G.audio.play('chapter_complete');
    }
    if(!this.root.visible) return;
    const pulse=this.quiet?0:Math.sin(Math.PI*Math.min(1,elapsed/6));
    this.root.position.set(x,34.4+pulse*1.4,z);
    this.globe.rotation.y=t*(this.quiet ? .05 : .32);
    for(let i=0;i<2;i++) {
      const ring=this.rings[i];
      ring.rotation.set(1.22,0,i?-0.42:.42,'ZYX');
      ring.scale.setScalar(1+pulse*(i ? .55 : .25));
    }
    for(let i=0;i<this.drops.count;i++) {
      const stream=Math.floor(i/24),side=stream<4?-1:1;
      const a=(stream%4)*Math.PI/2+.45, u=(i%24/24+t*.56)%1;
      const height=3+2*(stream%2)+pulse*4;
      this.matrix.makeTranslation(side*5+Math.cos(a)*3*u,25-this.root.position.y+4*height*u*(1-u),Math.sin(a)*3*u);
      this.drops.setMatrixAt(i,this.matrix);
    }
    this.drops.instanceMatrix.needsUpdate=true;
    if(!this.quiet && elapsed>=5 && elapsed<8 && Math.floor((elapsed-5)*3)!==Math.floor((elapsed-dt-5)*3)) {
      const n=Math.floor((elapsed-5)*3);
      G.fx.burst(x+(n%2?-1:1)*(6+n),36+n%3*2,z-4,{n:40,speed:6,life:1.4,size:.28,size1:.02,
        color:n%2?[.3,2.5,3]:[3,1.6,.35],gravity:4});
    }
  }
}
