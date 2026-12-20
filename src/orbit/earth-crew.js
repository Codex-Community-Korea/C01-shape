import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

const {PI,sin,cos,acos,hypot,atan2,min,max}=Math;
const sides=[-1,1], smooth=T.MathUtils.smoothstep, mix=T.MathUtils.lerp;
const ink=0x142334, sole=0x19232f, ivory=0xf1f1de, flash=0xffd770, ice=0x8fe3ef;
// Skin, hair, uniform, vest, trousers, headset.
const uniforms=[
  [0xbc7149,0x281d24,0x164c68,0xff7730,0x21364c,0xffae32],
  [0xebad7c,0x422e28,0x204669,0x245880,0x1a324e,0x30425c],
  [0x83472e,0x201a24,0x216575,0x4db5ad,0x18364b,0xf8bd35],
  [0xf0b995,0x793b2e,0x4a5e7a,0xffbc3e,0x2c3c54,0x263751],
  [0xd19468,0x3a3036,0x244555,0xd85832,0x182f43,0x5fd2cc],
  [0xa66742,0x3e2621,0x2c5e6a,0x238996,0x19344b,0xffad40]
];

// Local +Z faces the pilot. Bones are transform nodes only, never scene meshes.
// All the rigid details on a moving bone share its single world transform.
export function makeEarthCrew(root) {
  const group=new T.Group();
  group.name='Coastal port • reception detail';
  root.add(group);
  const cloth=new T.MeshStandardMaterial({roughness:.78,metalness:.015});
  const ball=new T.SphereGeometry(.5,12,8);
  const glass=new T.SphereGeometry(.5,18,12);
  const visor=new T.MeshStandardMaterial({roughness:.2,metalness:.48});
  const box=new RoundedBoxGeometry(1,1,1,1,.21);
  const tube=new T.CylinderGeometry(.5,.43,1,12);
  const cap=new T.CapsuleGeometry(.5,.64,3,10);
  cap.scale(1,1/1.64,1);
  const sign=new T.PlaneGeometry();
  const rgba=new Uint8Array(64*64*4);
  for(let i=0;i<4096;i++) {
    const r=hypot(i%64-31.5,(i>>6)-31.5)/32;
    rgba.set([255,255,255,roundAlpha(r)],4*i);
  }
  function roundAlpha(r){return Math.round(168*(1-smooth(r,.1,1))**1.6);}
  const fade=new T.DataTexture(rgba,64,64);
  fade.magFilter=T.LinearFilter;
  fade.needsUpdate=true;
  const shadow=new T.MeshBasicMaterial({map:fade,transparent:true,depthWrite:false,toneMapped:false});
  const batches=new Map(), pose=new T.Object3D(), matrix=new T.Matrix4();
  function joint(parent,x=0,y=0,z=0) {
    const bone=new T.Object3D();
    bone.position.set(x,y,z);
    parent?.add(bone);
    return bone;
  }
  function part(bone,geo,color,x=0,y=0,z=0,w=1,h=1,d=1,rz=0,rx=0,ry=0) {
    pose.position.set(x,y,z);
    pose.scale.set(w,h,d);
    pose.rotation.set(rx,ry,rz);
    pose.updateMatrix();
    if(!batches.has(geo))batches.set(geo,{items:[]});
    batches.get(geo).items.push({bone,color,local:pose.matrix.clone()});
  }
  const oval=(bone,...args)=>part(bone,ball,...args);
  const pad=(bone,...args)=>part(bone,box,...args);
  const rod=(bone,...args)=>part(bone,cap,...args);

  function helmet(head,u) {
    const accent=u[5];
    part(head,tube,ink,0,-.12,0,.235,.09,.23);
    oval(head,ivory,0,.016,-.014,.304,.336,.31);
    oval(head,ink,0,.009,.037,.297,.272,.267);
    part(head,glass,0x234460,0,.012,.047,.284,.245,.266);
    oval(head,ice,-.045,.076,.142,.092,.009,.01,-.19);
    for(const side of sides) {
      oval(head,ink,side*.143,.002,0,.05,.135,.112);
      pad(head,accent,side*.16,.003,0,.031,.09,.084);
      pad(head,ice,side*.177,.008,.006,.005,.013,.046);
    }
  }

  function arm(chest,s,u,close) {
    const [skin,,suit,vest]=u;
    const shoulder=joint(chest,s*.206,.495), elbow=joint(shoulder,0,-.308), wrist=joint(elbow,0,-.275);
    oval(shoulder,suit,0,-.028,0,.148,.16,.169);
    part(shoulder,tube,suit,0,-.154,0,.143,.267,.15);
    part(shoulder,tube,vest,0,-.117,0,.153,.056,.16);
    part(shoulder,tube,ivory,0,-.152,0,.149,.014,.154);
    oval(elbow,suit,0,0,0,.126,.139,.136);
    part(elbow,tube,suit,0,-.123,0,.126,.242,.129);
    pad(elbow,ink,0,-.244,0,.108,.062,.106);
    pad(elbow,ice,s*.034,-.246,.046,.031,.022,.01);
    rod(wrist,skin,0,-.048,0,.089,.116,.044);
    // Spread the index and little finger, and oppose the thumb.
    for(let f=0;f<4;f++) {
      const n=f-1.5, len=[.069,.083,.086,.077][f];
      rod(wrist,skin,n*.022,-.09-len/2,0,.019,len+.014,.021,n*.09,-.07);
    }
    rod(wrist,skin,s*.047,-.064,.013,.028,.079,.029,s*.59,-.19);
    if(close)oval(wrist,skin,s*.028,-.048,.017,.032,.061,.022,s*.32);
    return {shoulder,elbow,wrist,s};
  }
  function leg(base,pelvis,s,u) {
    const pants=u[4];
    const hip=joint(pelvis,s*.104),knee=joint(hip,0,-.414),ankle=joint(knee,0,-.414);
    part(hip,tube,pants,0,-.192,0,.188,.407,.217);
    pad(hip,pants,s*.081,-.218,0,.045,.14,.139);
    pad(hip,ink,s*.092,-.178,.005,.036,.04,.145);
    oval(knee,pants,0,0,0,.158,.172,.177);
    pad(knee,ink,0,-.008,.06,.117,.13,.062);
    part(knee,tube,pants,0,-.181,0,.153,.35,.163);
    part(knee,tube,ivory,0,-.29,0,.157,.031,.163);
    pad(knee,sole,0,-.358,0,.152,.118,.171);
    pad(ankle,sole,0,-.043,.05,.16,.116,.277);
    pad(ankle,0x384957,0,-.087,.052,.168,.039,.288);
    oval(ankle,0x334253,0,-.04,.127,.15,.094,.141);
    const contact=joint(base,s*.104,.036,.035);
    part(contact,sign,0x0c1825,0,0,0,.42,.62,1,0,-PI/2);
    return {hip,knee,ankle,contact,s};
  }

  function person(x,z,style,height,gesture,delay,travel,close=false) {
    const u=uniforms[style], [skin,,suit,vest,pants]=u;
    const base=joint(),pelvis=joint(base),chest=joint(pelvis),head=joint(chest,0,.729,.012);
    const scale=height/1.81, side=Math.sign(x), phase=delay*11+style*.93;
    const salute=gesture==='salute',cheer=gesture==='cheer';
    const look=close?-1.066:atan2(-x,-18-z);
    const heading=side*(-PI/2+.16);
    const finish=19.35+delay, duration=travel/1.23+.4;
    base.scale.setScalar(scale);
    part(base,sign,0x182139,.07,.035,-.112,.99,1.19,1,0,-PI/2);
    pad(pelvis,pants,0,.02,0,.37,.191,.246);
    pad(chest,suit,0,.276,0,.347,.491,.227);
    pad(chest,vest,0,.35,0,.389,.368,.246);
    pad(chest,ink,0,.112,0,.37,.061,.249);
    pad(chest,0xa2b6be,0,.112,.13,.066,.044,.019);
    pad(chest,ink,.178,.115,-.018,.09,.114,.131);
    part(chest,tube,skin,0,.592,.001,.13,.157,.127);
    part(chest,tube,ink,0,.555,0,.202,.067,.198);
    pad(chest,ink,0,.347,.124,.022,.37,.008);
    pad(chest,ivory,0,.477,.129,.023,.027,.008);
    for(const s of sides) {
      pad(chest,suit,s*.109,.516,0,.161,.06,.224,s*.025);
      pad(chest,salute?flash:ivory,s*.123,.539,0,.092,.015,.135);
      pad(chest,salute?ink:ivory,s*.093,.229,.124,.16,.037,.013);
      pad(chest,salute?flash:0xfbe39c,s*.128,.395,.125,.033,.242,.011,s*.035);
      pad(chest,vest,s*.062,.328,.129,.082,.083,.015);
      pad(chest,ink,s*.062,.361,.14,.082,.011,.004);
    }
    pad(chest,ink,-.068,.422,.13,.085,.047,.014);
    pad(chest,ice,-.068,.431,.138,.056,.009,.005);
    for(let i=0;i<3;i++)pad(chest,flash,.04+i*.022,.416,.132,.014,.03,.01,.12);
    helmet(head,u);
    const arms=sides.map(s=>arm(chest,s,u,close));
    const legs=sides.map(s=>leg(base,pelvis,s,u));
    const fore=new T.Quaternion(), rotation=new T.Euler();
    return function animate(t) {
      // Ramp into and out of a constant walking speed. Travel, phase and
      // shadows are functions of the shot time, so scrubbing is reversible.
      const elapsed=max(0,min(duration,t-finish+duration)), ramp=.36;
      const integral=elapsed<ramp?elapsed**2/(2*ramp):
        elapsed>duration-ramp?duration-ramp-(duration-elapsed)**2/(2*ramp):elapsed-ramp*.5;
      const left=travel*(1-integral/(duration-ramp));
      const walk=smooth(elapsed,0,ramp)*(1-smooth(elapsed,duration-ramp,duration));
      const turn=smooth(t,finish-.38,finish+.14);
      const lift=smooth(t,finish-(salute?.05:.62),finish+(salute?.68:.18));
      const beat=(t-19)*6.2+phase, wave=sin(beat), sway=sin(t*2.36+phase);
      const stride=.538, cycle=(travel-left)/(scale*stride*2)+phase;
      const gait=sin(2*PI*cycle), jumping=cheer?lift*(.5+.5*wave):0;
      base.position.set(x-sin(heading)*left,0,z-cos(heading)*left);
      base.rotation.y=mix(heading,look,turn);
      pelvis.position.set(walk*.026*gait+.013*sway*lift,
        .902+.009*walk*cos(4*PI*cycle)+.017*jumping+.004*sway,0);
      chest.rotation.set(.053*walk-.026*lift,walk*.117*gait+.039*sway,
        -.025*sway-.026*jumping);
      // Converge on the pilot at the hatch while preserving the head bob.
      const glance=close ? turn*(atan2(2.27-x,-18.63-z)-look)*.88 : 0;
      head.rotation.set(-.023-.047*sin(t*3.16+phase),glance+.079*sin(t*1.65+phase)-.07*walk*gait,
        .042*sway*(salute?.32:1));


      for(const {hip,knee,ankle,contact,s} of legs) {
        // One foot stays planted while its partner swings through.
        const f=(cycle+(s>0?.5:0))%1, swing=max(0,2*f-1);
        const forward=walk*stride*(f<.5?.5-2*f:smooth(swing,0,1)-.5)+s*.044*turn;
        const up=.105*walk*sin(PI*swing);
        const drop=pelvis.position.y-.108-up;
        const bend=acos(min(1,hypot(drop,forward)/.828));
        hip.rotation.x=atan2(-forward,drop)-bend;
        knee.rotation.x=2*bend;
        ankle.rotation.set(-hip.rotation.x-2*bend+.14*walk*sin(swing*PI*2),s*.1,0);
        contact.position.z=forward+.045;
        contact.scale.setScalar(1-up*3.2);
      }

      for(const {shoulder,elbow,wrist,s} of arms) {
        const active=cheer || s===(gesture==='waveLeft'?1:-1);
        const reach=active?lift:0;
        const sweep=sin(beat+s*.4), bounce=sin(beat+.8+s*.4);
        const stridePitch=-s*walk*.39*cos(cycle*PI*2);
        const upper=mix(.146+.026*sway,salute?1.53:cheer?2.36+.14*sweep:1.84+.12*sweep,reach);
        const upperPitch=mix(stridePitch-.07,salute?.405:.255+.068*bounce,reach);
        const lower=mix(.073,salute?4.046:cheer?2.94+.27*bounce:2.93+.334*bounce,reach);
        const lowerPitch=mix(.27+stridePitch,salute?.073:.036+.09*sweep,reach);
        shoulder.rotation.set(-upperPitch,0,s*upper,'ZXY');
        // Desired forearm direction is chest-relative. Move it into elbow
        // space to keep the wrist attached through the full salute arc.
        fore.setFromEuler(rotation.set(-lowerPitch,0,s*lower,'ZXY'));
        elbow.quaternion.copy(shoulder.quaternion).invert().multiply(fore);
        wrist.rotation.set(.035+reach*(salute?-.018:.1*sweep),
          s*mix(1.13,salute?.18:.098*sweep,reach),
          s*reach*(salute?.164:.17*sin(beat+1.96)));
      }
      base.updateMatrixWorld(true);
    };
  }

  const people=[
    person(4.81,-21.48,0,1.77,'wave',.02,3.82,true),
    person(5.37,-20.34,1,1.89,'salute',.16,3.59,true),
    person(5.96,-19.16,2,1.81,'cheer',.31,3.45,true)
  ];
  for(const s of sides)for(let j=0;j<6;j++) {
    const style=(j+(s>0?3:0))%6;
    const x=s*(7.41+.65*cos(1.6*j+s)), z=-14.1-2.4*j+.34*s-(s>0&&j===3?.47:0);
    const travel=min(1.82,9.13-Math.abs(x));
    people.push(person(x,z,style,1.72+.031*style,
      ['waveLeft','salute','cheer','wave'][j%4],.14+j*.116,travel));
  }
  for(const [geo,batch] of batches) {
    const material=geo===glass?visor:geo===sign?shadow:cloth;
    const mesh=batch.mesh=new T.InstancedMesh(geo,material,batch.items.length);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled=false;
    batch.items.forEach(({color},i)=>mesh.setColorAt(i,new T.Color(color)));
    group.add(mesh);
  }
  const key=new T.PointLight(0xffe2bb,0,7.8,2);
  key.position.set(2.86,3.33,-18.55);
  // Keep the shader light count stable as the reception detail comes into view.
  root.add(key);
  // Port-local bounds include both walking lanes, raised arms and foot shadows.
  const bounds=new T.Box3(new T.Vector3(-12,-1,-30),new T.Vector3(12,4,-11));
  const frustum=new T.Frustum();
  let poseTime;
  return function update(t,camera) {
    key.intensity=23*smooth(t,16.2,19.53);
    group.visible=t>11;
    if(group.visible && camera) {
      group.updateWorldMatrix(true,false);
      matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(group.matrixWorld);
      group.visible=frustum.setFromProjectionMatrix(matrix).intersectsBox(bounds);
    }
    // The ending holds its final pose while the camera can still resize.
    if(!group.visible || poseTime===t)return;
    poseTime=t;
    for(const animate of people)animate(t);
    for(const {mesh,items} of batches.values()) {
      for(let i=0;i<items.length;i++) {
        const {bone,local}=items[i];
        matrix.multiplyMatrices(bone.matrixWorld,local);
        mesh.setMatrixAt(i,matrix);

      }
      mesh.instanceMatrix.needsUpdate=true;
    }
  };
}
