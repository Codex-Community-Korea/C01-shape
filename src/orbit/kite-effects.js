import * as T from 'three';

const frames={standard:'기본',tank:'중장갑',compact:'소형',speed:'고속',assault:'화력'};
const weapons={
  missile:{name:'유도탄',color:'#ebe2ce'},
  laser:{name:'레이저',color:'#d2b9db'},
  scatter:{name:'산탄포',color:'#e4ac7f'}
};
const barriers={
  ice:{name:'빙결막',color:'#94c8cb'},
  reflect:{name:'반사장',color:'#e8c18b'},
  pulse:{name:'펄스장',color:'#b9b3d7'}
};

export function kiteReadout(g){
  const kit=g.trial?.kit;
  if(!kit||g.story||g.shipIndex!==0)return null;
  return {
    frame:frames[kit.frame]??frames.standard,
    weapon:weapons[kit.weapon]??weapons.missile,
    barrier:barriers[kit.barrier]??barriers.ice
  };
}

// An impact below the keel is invisible from inside the cockpit. Keep the
// world-space contact on the chase view and relay it to the canopy edges.
export function barrierContact(scene,g,mode='ice'){
  const pulse=mode==='pulse',reflect=mode==='reflect';
  const mat=new T.MeshBasicMaterial({
    color:(barriers[mode]??barriers.ice).color,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,side:T.DoubleSide,toneMapped:false
  });
  const rim=new T.Mesh(new T.RingGeometry(reflect?.72:.91,1,pulse?48:6),mat);
  rim.name='KITE '+mode+' contact';
  rim.visible=false;scene.add(rim);
  const outward=new T.Vector3(),forward=new T.Vector3(0,0,1);
  let start=-Infinity;
  g.animate.push(()=>{
    const age=(g.time-start)/(pulse?2:reflect?.46:.82);
    rim.visible=!g.cockpit&&age>=0&&age<1&&g.protection>0&&!g.result;
    if(!rim.visible)return;
    const wave=pulse?age*3%1:age;
    const spread=reflect?1+wave*1.5:.6+Math.sqrt(wave)*3.8;
    rim.position.copy(g.p).addScaledVector(outward,reflect?4+wave*7:4.3-wave*1.4);
    rim.scale.setScalar(spread);
    mat.opacity=.85*(1-wave*wave);
  });
  return normal=>{
    start=g.time;outward.copy(normal).negate();
    rim.quaternion.setFromUnitVectors(forward,outward);
  };
}

// Coordinates are local to a narrow 120 × 270 strip on either side of
// the windshield. Draw bright edges first, underneath the existing sights.
const facets=[
  [0,4, 22,62, 13,91, 0,74],
  [0,79, 29,109, 22,151, 0,165],
  [13,91, 48,53, 61,99, 29,109],
  [29,109, 61,99, 79,127, 54,159, 22,151],
  [61,99, 108,91, 79,127],
  [22,151, 54,159, 69,201, 35,185],
  [0,165, 22,151, 35,185, 15,226, 0,202],
  [0,203, 15,226, 0,266]
];
function frost(c,t){
  c.strokeStyle='#cef9ff';c.lineWidth=1.8;
  c.scale(.92+.08*Math.sin(Math.PI*t),1);
  for(const [i,points] of facets.entries()){
    c.beginPath();c.moveTo(points[0],points[1]);
    for(let j=2;j<points.length;j+=2)c.lineTo(points[j],points[j+1]);
    c.closePath();c.stroke();
    c.fillStyle=i%2?'#78e2ff8a':'#3b92b68c';c.fill();
  }
  c.beginPath();
  c.moveTo(29,109);c.lineTo(47,129);c.lineTo(54,159);
  c.moveTo(47,129);c.lineTo(79,127);
  c.moveTo(13,91);c.lineTo(61,99);c.lineTo(48,53);
  c.lineWidth=3;c.stroke();
}
function ricochet(c,t){
  const sweep=22*t;
  for(let i=0;i<3;i++){
    const x=9+17*i+sweep,y=137+11*i-sweep;
    c.beginPath();c.moveTo(116,8+36*i);c.lineTo(x,y);c.lineTo(106,254-21*i);
    c.lineWidth=5-i;c.strokeStyle=i?'#ffb14d':'#fff0ab';c.stroke();
    c.lineWidth=12-i*2;c.strokeStyle='#f5802b6b';c.stroke();
  }
  c.beginPath();
  for(let i=0;i<7;i++){
    const y=137-sweep,dy=(i-3)*.32,x=sweep+12+(i%3)*16+t*18;
    c.moveTo(x,y+dy*x);c.lineTo(x+16,y+dy*(x+16));
  }
  c.lineWidth=2.6;c.strokeStyle='#ffe5a2';c.stroke();
}
function echoes(c,t){
  const wave=Math.sin(4*Math.PI*t);
  for(let i=0;i<3;i++){
    const r=34+i*33+wave*9,dy=48+35*i;
    c.beginPath();c.moveTo(0,135-dy);
    c.quadraticCurveTo(r*2,135,0,135+dy);
    c.quadraticCurveTo((r-12+i*3)*2,135,0,135-dy);
    c.fillStyle=['#f4e6ff','#cbbaff','#a792ff'][i];c.fill();
    c.lineWidth=2;c.strokeStyle='#eee3ff';c.stroke();
  }
}
export function canopyBarrier(c,w,h,mode,age,side,quiet){
  if(age<0||age>=1||h<260||w<240)return;
  const top=Math.max(h*.19,102),bottom=h*.595;
  const paint=mode==='reflect'?ricochet:mode==='pulse'?echoes:frost;
  for(const sign of [-1,1]){
    c.save();
    c.globalCompositeOperation='destination-over';
    c.globalAlpha=Math.min(1,4*(1-age))*(.84+sign*side*.16);
    c.translate(sign<0?0:w,top);
    c.scale(-sign*Math.min(w*.115,h*.19)/120,(bottom-top)/270);
    c.lineJoin='round';c.lineCap='round';
    paint(c,quiet?.25:age);
    c.restore();
  }
}

// The camera looks into the exhaust at launch. A dark four-fin silhouette
// separates its luminous core from sunlit wing panels even without bloom.
// Clones share both meshes' buffers and materials across the missile pool.
export function kiteMissile(){
  const hull=new T.ConeGeometry(.63,2.6,16);
  const p=hull.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i);
    if(Math.min(Math.abs(x),Math.abs(z))<.001)p.setXYZ(i,x*1.64,p.getY(i),z*1.64);
  }
  const rocket=new T.Mesh(hull.rotateX(Math.PI/2),new T.MeshBasicMaterial({color:0x0a384a}));
  rocket.name='KITE missile';
  const tail=new T.ConeGeometry(.46,1,10,3).translate(0,.5,0).rotateX(-Math.PI/2);
  const verts=tail.attributes.position,colors=[];
  for(let i=0;i<verts.count;i++){
    const heat=1+verts.getZ(i);
    colors.push(.36*heat**4,.55+2.4*heat,1+2.3*heat,Math.min(1,heat*1.6));
  }
  tail.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  const jet=new T.Mesh(tail,new T.MeshBasicMaterial({
    transparent:true,vertexColors:true,depthWrite:false,toneMapped:false
  }));
  jet.name='KITE jet';jet.position.z=-1.29;rocket.add(jet);
  return rocket;
}

// The rig moves after the animation callbacks. Rebuild the current muzzle
// from the pilot pose and retain the exact world point hit on the firing tick.
export function kiteBeams(scene,g,rig){
  const escape=g.mission==='escape',scatter=escape&&g.trial.kit.weapon==='scatter';
  // A slight taper keeps the far end visible at the low renderer resolution.
  const geometry=new T.CylinderGeometry(escape?2.6:1,1,1,8,1,true).rotateX(Math.PI/2);
  const border=escape&&geometry.clone().scale(2.1,2.1,1);
  function stroke(shape,color){
    const mat=new T.MeshBasicMaterial({
      color,transparent:true,depthWrite:false,toneMapped:false,
      blending:escape?T.NormalBlending:T.AdditiveBlending
    });
    const o=scatter?new T.InstancedMesh(shape,mat,5):new T.Mesh(shape,mat);
    if(scatter){
      o.frustumCulled=false; // Instance bounds change with every volley.
      o.instanceMatrix.setUsage(T.DynamicDrawUsage);
    }
    return o;
  }
  const rays=Array.from({length:3},()=>{
    const beam=stroke(geometry,scatter?new T.Color(4,1.7,.13):new T.Color(2.3,.82,4.8));
    const edge=escape&&stroke(border,scatter?0xa63708:0x892bff);
    if(edge){
      // Ordinary alpha preserves a coloured edge against bright ice and sand.
      beam.renderOrder=2;edge.renderOrder=1;beam.add(edge);
      if(scatter)edge.instanceMatrix=beam.instanceMatrix;
    }
    beam.visible=false;beam.name='KITE beam';scene.add(beam);
    return {beam,edge,end:new T.Vector3(),at:0,side:1};
  });
  let head=0;
  const from=new T.Vector3(),forward=new T.Vector3(0,0,1),delta=new T.Vector3();
  function segment(o,a,b,radius){
    delta.subVectors(b,a);
    o.position.lerpVectors(a,b,.5);
    o.scale.set(radius,radius,delta.length());
    o.quaternion.setFromUnitVectors(forward,delta.normalize());
  }
  // The centre tracer always connects to a real hit. Only one fan per K
  // press, even if three separate rocks were hit. The four shorter streaks
  // peel apart in front of the muzzle and never create an impact flash.
  const pellets=[[-.153,.017,.84],[-.073,-.014,1.14],[.074,.013,1],[.154,-.008,.9]];
  const right=new T.Vector3(),up=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
  const pellet=new T.Object3D();
  function spread(beam,end,length,age){
    segment(pellet,from,end,g.cockpit?.055:.104);
    pellet.updateMatrix();beam.setMatrixAt(0,pellet.matrix);
    if(beam.count>1){
      right.set(1,0,0).applyQuaternion(g.attitude);
      up.set(0,1,0).applyQuaternion(g.attitude);
      const split=Math.min(10,length*.04),travel=age*age;
      const near=Math.min(length*.22,split+60*travel);
      for(let i=0;i<pellets.length;i++){
        const [x,y,reach]=pellets[i],far=Math.min(length*.84,(72+214*travel)*reach);
        a.lerpVectors(from,end,near/length).addScaledVector(right,x*(near-split)).addScaledVector(up,y*(near-split));
        b.lerpVectors(from,end,far/length).addScaledVector(right,x*(far-split)).addScaledVector(up,y*(far-split));
        segment(pellet,a,b,Math.min((g.cockpit?.07:.105)+.12*age,length*.002));
        pellet.updateMatrix();beam.setMatrixAt(i+1,pellet.matrix);
      }
    }
    beam.instanceMatrix.needsUpdate=true;
  }
  g.onBeam=(target,type)=>{
    const ray=rays[head%rays.length];
    if(scatter){
      const previous=rays[(head+rays.length-1)%rays.length];
      ray.beam.count=ray.edge.count=previous.at===g.time&&previous.rounds===g.shots?1:5;
    }
    ray.rounds=g.shots;ray.at=g.time;ray.end.copy(target.pos);ray.side=++head%2?1:-1;
    if(!escape)ray.beam.material.color.set(weapons[type].color).multiplyScalar(1.25);
    ray.beam.visible=true;
  };
  g.animate.push(()=>{
    for(const ray of rays){
      const {beam,edge,at,end,side}=ray;
      if(!beam.visible)continue;
      const age=(g.time-at)/.16;
      if(age<0||age>=1||g.result||ray.rounds!==g.shots){beam.visible=false;continue;}
      from.set(side*1.64,-.8,-.2).multiply(rig.scale).applyQuaternion(g.attitude).add(g.p);
      const length=from.distanceTo(end);
      if(length<.001){beam.visible=false;continue;}
      if(scatter)spread(beam,end,length,age);
      else{
        // The cockpit eye sits just behind the muzzles, much nearer to
        // the luminous core than the chase camera.
        const radius=escape?(.145-.06*age)*(g.cockpit?.5:1):.035+.07*(1-age);
        segment(beam,from,end,radius);
      }
      beam.material.opacity=1-age*age;
      if(edge)edge.material.opacity=.86*beam.material.opacity;
    }
  });
}
