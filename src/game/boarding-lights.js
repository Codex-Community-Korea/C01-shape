// These fittings only exist on the moving boarding equipment. In particular
// they never become part of the recovered ship or its contact samples.
import * as T from 'three';

const {smoothstep:ease}=T.MathUtils;
const ice=new T.Color(0x52ebff),amber=new T.Color(0xff892f),locked=new T.Color(0x49ffab);

function inlays(parent,boxes){
  if(!boxes.length)return null;
  const strip=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),boxes.length);
  const pose=new T.Object3D();
  boxes.forEach(([x,y,z,w,h,d],i)=>{
    pose.position.set(x,y,z);
    pose.scale.set(w,h,d);
    pose.updateMatrix();
    strip.setMatrixAt(i,pose.matrix);
    strip.setColorAt(i,ice);
  });
  strip.instanceColor.setUsage(T.DynamicDrawUsage);
  parent.add(strip);
  return strip;
}

// Cast across the actual glazing in the hinge's local frame. OFFSET has a
// lateral cockpit and each of the six canopy rims has a different radius.
function interlock({lid,hinge}){
  if(!lid||!hinge)return null;
  hinge.updateWorldMatrix(true,true);
  if(!lid.geometry.boundingBox)lid.geometry.computeBoundingBox();
  const box=lid.geometry.boundingBox.clone().applyMatrix4(lid.matrix);
  const center=box.getCenter(new T.Vector3());
  center.y=T.MathUtils.lerp(box.min.y,box.max.y,.63);
  const cast=new T.Raycaster(),pins=[];
  for(const side of [-1,1]){
    for(let j=-2;j<=2;j++){
      const eye=center.clone();
      eye.x=side<0?box.min.x-.1:box.max.x+.1;
      eye.z+=j*.11;
      cast.ray.origin.copy(eye).applyMatrix4(hinge.matrixWorld);
      cast.ray.direction.set(-side,0,0).transformDirection(hinge.matrixWorld);
      const hit=cast.intersectObject(lid,false)[0];
      if(!hit)continue;
      const p=hinge.worldToLocal(hit.point);
      pins.push([p.x+side*.008,p.y,p.z,.036,.033,.077,Math.abs(j)]);
    }
  }
  const lights=inlays(hinge,pins);
  return lights&&{lights,pins};
}

export function boardingLights(board){
  const {depth,rise,count,run}=board.stairs;
  const strips=[],color=new T.Color(),seal=interlock(board);
  for(const side of [-1,1]){
    // The nosing and the top face are visible from different camera angles.
    for(let i=1;i<count;i++){
      const z=depth+(i-.5)*run;
      strips.push([side*.431,-i*rise-.016,z,.035,.047,run*.67,count-i+2]);
    }
    for(let i=count+2;i<board.path.length;i++){
      const z=board.path[i].z-board.edge.z;
      strips.push([side*.471,.003,z,.046,.026,.244,i]);
    }
    strips.push([side*.344,.467,.055,.038,.015,.265,board.path.length]);
  }
  const rail=inlays(board.step.group,strips);
  return {
    update(t,hot){
      const left=board.duration-t;
      const close=1-ease(left,.18,.61),latch=1-ease(left,.06,.19);
      const boot=board.foot;
      for(let i=0;i<strips.length;i++){
        const step=strips[i][6];
        const start=.07+.76*step/board.path.length;
        const on=ease(t,start,start+.22)*ease(left,.62,.84);
        const lead=1-ease(Math.abs(step-boot-1),0,2.3);
        color.copy(ice).lerp(amber,1-ease(left,.92,1.36));
        color.multiplyScalar(.025+on*(.65+lead*2.2+.65*ease(step,boot-1,boot+1)));
        rail.setColorAt(i,color);
      }
      rail.instanceColor.needsUpdate=true;
      if(seal){
        const {lights,pins}=seal;
        for(let i=0;i<pins.length;i++){
          const pin=pins[i][6],press=ease(close,.3*(2-pin),.3*(2-pin)+.34);
          color.copy(amber).lerp(locked,latch).multiplyScalar(.64+press*2.15);
          lights.setColorAt(i,color);
        }
        lights.instanceColor.needsUpdate=true;
      }
      if(hot){
        hot.color.copy(ice).lerp(amber,1-ease(left,.86,1.62)).lerp(locked,latch);
        hot.position.copy(board.path[Math.min(board.path.length-1,Math.max(0,boot+1))]);
        hot.position.lerp(board.exit,1-ease(left,.88,1.6));
        hot.position.x-=.44;
        hot.position.y+=.53;
        hot.position.z+=.24;
        hot.intensity=ease(t,.12,.58)*(.88+.78*close+1.62*latch);
      }
    },
    dispose(){
      for(const mesh of [rail,seal?.lights]){
        if(!mesh)continue;
        mesh.removeFromParent();
        mesh.dispose();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
  };
}

// Thin filaments on the edge of the existing volumetric plumes. One draw
// for the entire bank, in ship space, with no gameplay particles or RNG.
export function ionTrails(ship,tails,jets,tint){
  const paths=[];
  const color=new T.Color(tint).lerp(ice,.48);
  for(const [index,tail] of tails.entries()){
    const r=jets[index][3];
    for(let i=0;i<12;i++){
      const angle=i*2.4+index*.73;
      paths.push({tail,r,dx:Math.cos(angle)*r,dy:Math.sin(angle)*r,
        speed:1.53+(i*1.38)%1.72,phase:(i*.618+index*.37)%1});
    }
  }
  const coords=new T.BufferAttribute(new Float32Array(paths.length*6),3).setUsage(T.DynamicDrawUsage);
  const rgb=new T.BufferAttribute(new Float32Array(paths.length*6),3);
  for(let i=0;i<paths.length;i++){
    rgb.setXYZ(i*2,color.r*2.8,color.g*2.8,color.b*2.8);
    rgb.setXYZ(i*2+1,0,0,0);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',coords);
  geo.setAttribute('color',rgb);
  const mat=new T.LineBasicMaterial({transparent:true,blending:T.AdditiveBlending,
    depthWrite:false,vertexColors:true});
  const stream=new T.LineSegments(geo,mat);
  stream.frustumCulled=false;
  stream.visible=false;
  ship.add(stream);
  return (t,power)=>{
    stream.visible=power>.06;
    if(!stream.visible)return;
    mat.opacity=.52*ease(power,.06,.4);
    for(let i=0;i<paths.length;i++){
      const {tail,r,dx,dy,speed,phase}=paths[i];
      const {x,y,z}=tail.position;
      const age=(t*speed+phase)%1;
      const travel=age*age*8.4;
      const width=tail.scale.x*(.46+.54*age);
      const length=r*tail.scale.z;
      const head=z+length*(.36+travel);
      coords.setXYZ(i*2,x+dx*width,y+dy*width,head);
      coords.setXYZ(i*2+1,x+dx*width*1.1,y+dy*width*1.1,head+length*(.31+1.29*age));
    }
    coords.needsUpdate=true;
  };
}
