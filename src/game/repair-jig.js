import * as T from 'three';
import { G } from '../core/state.js';

const ease=T.MathUtils.smoothstep;
const v=(...args)=>new T.Vector3(...args);
const cyan=0x62edff, amber=0xff993d;
const clamp=x=>T.MathUtils.clamp(x,0,1);
const seam=x=>.055*Math.sin(12*x)+.027*Math.sin(25*x);

// Work in the tangent plane of the sampled skin. The cursor and LUMI use
// the same local coordinates even if the ship is rolled or the view resizes.
export class RepairJig {
  constructor(root,part,label){
    this.root=root;
    this.label=label;
    this.piece=part==='engine'?'노즐 덮개':part==='hull'?'내열판':'날개 단열판';
    this.phase=-1;
    this.progress=0;
    this.cursor=new T.Vector3();
    const mesh=(parent,geo,color,x,y,z,lit=false)=>{
      const mat=lit?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,metalness:.42,roughness:.52});
      const obj=new T.Mesh(geo,mat);
      parent.add(obj);
      obj.position.set(x,y,z);
      return obj;
    };
    const box=(parent,color,x,y,z,w,h,d,lit)=>mesh(parent,new T.BoxGeometry(w,h,d),color,x,y,z,lit);
    const ring=(parent,color,x,y,z,r)=>mesh(parent,new T.RingGeometry(r-.012,r,40).rotateX(-Math.PI/2),color,x,y,z,true);
    box(root,0x222c34,0,0,0,1.27,.09,.78);
    for(const z of [-.36,.36])box(root,0x8599a4,0,.06,z,1.27,.065,.048);
    for(let i=-4;i<=4;i++){
      box(root,0x697987,i*.12,.06,0,.066,.066,.52);
      box(root,cyan,i*.12,.098,0,.018,.012,.37,true);
    }
    this.old=new T.Group();
    this.plate=new T.Group();
    root.add(this.old,this.plate);
    box(this.old,0x583e37,0,.133,0,1.12,.06,.6);
    for(let i=0;i<20;i++){
      const x=(i-10)*.05;
      const dz=seam(x+.05)-seam(x);
      const crack=box(this.old,0xff6324,x+.025,.167,seam(x)+dz/2,Math.hypot(.05,dz)+.004,.008,.015,true);
      crack.rotation.y=-Math.atan2(dz,.05);
    }
    box(this.plate,0x486173,0,0,0,1.12,.068,.6);
    for(const z of [-.235,.235]){
      box(this.plate,0x253849,0,.04,z,1.02,.032,.074);
      if(part==='engine'){
        for(let i=-3;i<=3;i++)box(this.plate,0xd59d60,i*.126,.066,z,.063,.023,.09);
      }else{
        box(this.plate,part==='hull'?0xffb647:cyan,0,.06,z,.82,.006,.017,true);
      }
    }
    this.fasteners=[[-.43,-.19],[.43,-.19],[.43,.19],[-.43,.19]].map(([x,z])=>{
      const bolt=mesh(this.old,new T.CylinderGeometry(.055,.055,.055,6),0xc4cdd1,x,.19,z);
      const mark=ring(this.old,amber,x,.225,z,.088);
      return {bolt,mark,x,z,at:Infinity};
    });
    this.socket=ring(root,cyan,0,.12,0,.24);
    this.handle=ring(this.plate,amber,0,.075,0,.12);
    this.target=ring(root,amber,0,.2,0,.075);
    // Leave a visible weld groove ahead of the torch.
    for(let i=0;i<32;i++){
      const x=i/32-.5,dz=seam(x+1/32)-seam(x);
      const groove=box(this.plate,0x10202a,x+1/64,.036,seam(x)+dz/2,Math.hypot(1/32,dz)+.003,.006,.014,true);
      groove.rotation.y=-Math.atan2(dz,1/32);
    }
    this.bead=Array.from({length:33},(_,i)=>{
      const x=i/32-.5;
      return mesh(root,new T.SphereGeometry(.025,8,5),cyan,x,.184,seam(x),true);
    });
    this.bind();
  }
  bind(){
    if(!globalThis.window?.addEventListener)return;
    this.events=new AbortController();
    const on=(name,fn)=>window.addEventListener(name,fn,{capture:true,signal:this.events.signal});
    const ray=new T.Raycaster(),plane=new T.Plane(),normal=v();
    const sample=e=>{
      if(this.pointer!==e.pointerId||this.phase===4)return;
      ray.setFromCamera({x:e.clientX/innerWidth*2-1,y:1-e.clientY/innerHeight*2},G.camera);
      normal.set(0,1,0).applyQuaternion(this.root.quaternion);
      const height=this.phase===2?.33:.2;
      plane.setFromNormalAndCoplanarPoint(normal,this.root.position.clone().addScaledVector(normal,height));
      if(!ray.ray.intersectPlane(plane,this.cursor))return;
      this.root.worldToLocal(this.cursor);
      const {x,z}=this.cursor;
      if(this.phase===1){
        const bolt=this.fasteners.find(b=>!isFinite(b.at)&&Math.hypot(x-b.x,z-b.z)<.15);
        if(bolt)this.release(bolt);
      }
      if(this.phase===2&&!this.seated){
        if(!this.grip&&Math.abs(x-this.plate.position.x)<.59&&Math.abs(z)<.34)this.grip=true;
        if(this.grip)this.slide=clamp(1-x/.94);
      }
      if(this.phase===3&&Math.abs(z-seam(x))<.16&&Math.abs(x+.5-this.progress)<.21)
        this.trace=Math.max(this.progress,clamp(x+.5));
    };
    on('pointerdown',e=>{
      if(e.button!==0||G.cine.cur?.jigWork!==this||this.phase===4)return;
      this.pointer=e.pointerId;sample(e);
    });
    on('pointermove',sample);
    const end=()=>{this.pointer=null;this.grip=false;};
    for(const type of ['pointerup','pointercancel','blur'])on(type,end);
  }
  release(b){
    b.at=this.time;
    G.audio.play('mine_hit',{volume:.48,pitch:1.35});
    const p=b.bolt.getWorldPosition(v());
    G.fx.sparks(p.x,p.y,p.z,[3,1.4,.4],5,2);
  }
  update(t,dt){
    this.time=t;
    const phase=t<2?0:t<8?1:t<12?2:t<17?3:4;
    if(phase!==this.phase){
      this.phase=phase;
      if(phase===1)G.ui.cineText('고정 볼트 분리','주황색 볼트 네 개를 클릭하세요');
      if(phase===2)G.ui.cineText(this.piece+' 교체','오른쪽 부품을 파란 원으로 끌어오세요');
      if(phase===3)G.ui.cineText('이음새 용접','주황색 원에서 오른쪽으로 드래그하세요');
      if(phase===4)G.ui.cineText(this.label+' 복구 완료','루미가 기체의 응답을 확인합니다');
    }
    const tip=v(-.5+ease(t,0,2),.21,0);
    for(const [i,b] of this.fasteners.entries()){
      if(t>=3.4+i*.87&&!isFinite(b.at))this.release(b);
      const k=ease(t-b.at,0,.43);
      b.bolt.rotation.y=k*8;
      b.bolt.position.y=.19+k*.29;
      b.bolt.scale.setScalar(1-k*k);
      b.mark.visible=phase===1&&!k;
      b.mark.scale.setScalar(1+.12*Math.sin(7*t+i));
      if(phase===1&&t>=2.53+i*.87)tip.set(b.x,.21,b.z);
    }
    const remove=ease(t,6.6,7.95);
    this.old.position.set(-1.9*remove*remove,.56*remove,0);
    this.old.rotation.z=remove*.54;
    this.old.visible=t<8;
    this.plate.visible=t>=8;
    this.socket.visible=this.handle.visible=phase===2&&!this.seated;
    const slide=Math.max(this.slide||0,ease(t,9.7,11.4));
    if(!this.seated&&slide>.94){
      this.seated=t;
      G.audio.play('build',{volume:.68,pitch:.81});
    }
    const seat=this.seated?ease(t-this.seated,0,.26):0;
    this.plate.position.set(.94*(1-slide),.34+.34*(1-ease(t,8,8.6))-.20*seat,0);
    if(phase===2)tip.copy(this.plate.position).y+=.08;
    const auto=ease(t,12.45,16.75);
    this.progress=Math.max(auto,Math.min(this.progress+dt*.72,this.trace||0));
    this.target.visible=phase===3&&this.progress<1;
    if(phase>=3){
      const x=this.progress-.5;
      tip.set(x,.20,seam(x));
      this.target.position.copy(tip);
      this.target.position.y+=.025;
    }
    this.bead.forEach((m,i)=>{
      const age=this.progress-i/32;
      m.visible=phase>=3&&age>=0;
      const heat=(1-ease(age,0,.24))*(1-ease(t,16.6,17.3));
      m.material.color.setRGB(.18+heat*3,.26+heat,.32+heat*.16);
    });
    const heat=phase===0?.38:phase===1&&t<6.5?.32:phase===3&&this.progress<1?1:0;
    return {tip:this.root.localToWorld(tip),heat};
  }
  dispose(){this.events?.abort();}
}
