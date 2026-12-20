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

// A single continuous profile from chin to hairline. Coordinates here are
// millimetres about the line of sight. A smooth bridge and cheek planes pick
// up the same light as the forehead instead of casting separate silhouettes.
const soft=x=>Math.exp(-x*x);
function sculptFace() {
  const rings=[
    [-115, 13,39, 55],[-111,36,29, 77],[-103,51,20, 90],[-90,69,10, 99],
    [-77,83,4,104],[-63,94,1,107],[-52,101,0,109],[-43,106,0,110],
    [-37,109,0,111],[-32,111,0,112],[-27,113,0,112],[-22,114,0,112],
    [-15,115,0,111],[-7,116,0,111],[0,116,0,111],[10,116,0,112],
    [25,116,0,114],[39,115,0,114],[55,112,0,111],[75,104,0,103],
    [92,91,0,90],[113,62,0,61],[135,4,0,4]
  ];
  const geo=new T.BufferGeometry(),pos=[],uv=[],index=[];
  const n=64;
  for(const [j,[y,r,base,front]] of rings.entries()) {
    for(let k=0;k<=n;k++) {
      const a=(k/n-.5)*2*PI, x=r*sin(a), h=cos(a);
      const nose=soft(x/15)*(9*soft((y+27)/12)+8*soft((y+14)/23));
      const cheek=4*soft((Math.abs(x)-62)/27)*soft((y+28)/21);
      const orbit=3*soft((Math.abs(x)-42)/24)*soft((y+1)/14);
      const z=h>0 ? base+(front-base)*h**.84+nose+cheek-orbit : base+h*r;
      pos.push(x/1000,y/1000,z/1000);
      uv.push(.5+max(-.492,min(.492,a/2.64)),.5+y/288);
      const i=j*(n+1)+k;
      if(j&&k)index.push(i-n-2,i-n-1,i-1,i-1,i-n-1,i);
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// One mipmapped atlas. Each uniform has four lid positions, so blinking
// doesn't squash the irises or add separate transparent eye meshes.
function faces() {
  const tile=320, canvas=document.createElement('canvas');
  canvas.width=tile*uniforms.length;
  canvas.height=tile*4;
  const c=canvas.getContext('2d');
  const shape=(path,color)=>{c.fillStyle=color;c.fill(new Path2D(path));};
  function bloom(x,y,w,h,color) {
    c.save();
    c.translate(x,y);c.scale(w,h);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
    c.fillStyle=g;c.fillRect(-1,-1,2,2);
    c.restore();
  }
  for(const [style,[skin,hair]] of uniforms.entries())for(let lid=0;lid<4;lid++) {
    const brush='#'+hair.toString(16).padStart(6,'0');
    const open=[1,.7,.36,0][lid], officer=style===1;
    c.save();
    c.translate((style+.5)*tile,(lid+.5)*tile);
    c.scale(tile/288,tile/288);
    c.fillStyle='#'+skin.toString(16).padStart(6,'0');
    c.fillRect(-144,-144,288,288);
    c.beginPath();c.rect(-144,-144,288,288);c.clip();
    bloom(0,106,121,43,'#4c192954');
    bloom(0,-71,130,45,'#652d2059');
    bloom(0,36,16,6,'#71312736');
    bloom(0,24,9,16,'#ffedd748');
    for(const side of sides) {
      c.save();c.scale(side,1);
      bloom(66,29,36,23,officer?'#f0725535':'#ff705451');
      bloom(41,-7,38,23,'#49242b37');
      bloom(40,14,30,9,'#ffefcd26');
      c.translate(officer?42:41,officer?-2:1);
      c.scale(1,officer?.87:1);
      // The outer end of each brow is thin, relaxed and slightly lifted.
      c.globalAlpha=.84;
      shape('M -21 -25 Q -22 -28 -17 -30 Q 4 -37 25 -24 Q 4 -31 -15 -24 Q -20 -23 -21 -25',brush);
      c.globalAlpha=1;
      const upper=6-32*open;
      const eye='M -22 5 Q -3 '+upper+' 22 1 Q 4 '+(1+18*open)+' -22 5';
      if(lid!==3) {
        c.save();c.clip(new Path2D(eye));
        c.fillStyle=style===2?'#d1bda6':'#ead9c4';c.fillRect(-23,-20,47,40);
        const iris=c.createLinearGradient(0,-8,0,10);
        iris.addColorStop(0,'#10121d');iris.addColorStop(.57,'#31252a');
        iris.addColorStop(1,style===2?'#745037':'#73523c');
        c.fillStyle=iris;c.beginPath();c.arc(-1,1,12.5,0,2*PI);c.fill();
        c.fillStyle='#191623';c.beginPath();c.arc(-1,0,7.8,0,2*PI);c.fill();
        c.fillStyle='#fff9e7';c.beginPath();c.arc(-1-4.5*side,-4,3.2,0,2*PI);c.fill();
        c.restore();
      }
      shape('M -22 5 Q -3 '+(upper-8)+' 24 0 Q 21 3 18 3 Q -4 '+(upper-1)+' -22 5',brush);
      c.restore();
    }
    bloom(0,68,28,10,'#9c453e5e');
    if(officer) {
      shape('M -35 49 Q -1 64 35 47 Q 2 75 -35 49','#733b33');
    } else {
      shape('M -36 47 Q -6 59 36 46 Q 4 87 -36 47','#502229');
      shape('M -30 49 Q -4 58 30 48 Q 0 67 -30 49','#f5e1c7');
    }
    c.restore();
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return map;
}

function faceMaterial(){
  const material=new T.MeshStandardMaterial({roughness:.93});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec2 crewCell;\n'+shader.vertexShader.replace(
      '#include <uv_vertex>','#include <uv_vertex>\nvMapUv = (vMapUv + crewCell) / vec2(6.,4.);');
  };
  return material;
}

function hairSurface(kind) {
  const g=new T.BufferGeometry(),pos=[],tints=[],index=[];
  const n=48, rows=12;
  for(let j=0;j<=rows;j++)for(let k=0;k<=n;k++) {
    const a=(k/n-.5)*PI*2, h=cos(a), u=j/rows;
    const wave=sin(9*a+u*3), part=smooth(h,.32,.86);
    const curl=kind===2 ? .007*cos(11*a+u*3)*cos(u*17) : 0;
    const edge=-.054+.119*part+.004*wave+.008*sin(a*4)*part+curl;
    const theta=acos((edge-.008)/.142)*(1-u);
    const r=sin(theta), bulge=kind===2 ? .01+curl : .0015*wave;
    const radius=(.124+bulge)*r;
    pos.push(radius*sin(a),.008+(.148+bulge)*cos(theta),(.132+bulge)*r*h-.004);
    const shade=.95+.23*wave+.23*u+curl*27;
    tints.push(shade,shade,shade);
    const i=j*(n+1)+k;
    if(j&&k)index.push(i-n-2,i-n-1,i-1,i-1,i-n-1,i);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(tints,3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Local +Z faces the pilot. Bones are transform nodes only, never scene meshes.
// All the rigid details on a moving bone share its single world transform.
export function makeEarthCrew(root) {
  const group=new T.Group();
  group.name='Coastal port • reception detail';
  root.add(group);
  const cloth=new T.MeshStandardMaterial({roughness:.78,metalness:.015});
  const ball=new T.SphereGeometry(.5,12,8);
  const face=sculptFace(), faceMat=faceMaterial();
  const waves=hairSurface(0), curls=hairSurface(2);
  const locks=new T.MeshStandardMaterial({vertexColors:true,roughness:.77});
  const box=new RoundedBoxGeometry(1,1,1,1,.21);
  const tube=new T.CylinderGeometry(.5,.43,1,12);
  const cap=new T.CapsuleGeometry(.5,.64,3,10);
  cap.scale(1,1/1.64,1);
  const line=(p,r)=>new T.TubeGeometry(new T.CatmullRomCurve3(p.map(v=>new T.Vector3(...v))),12,r,6,false);
  const headset=line([[-.128,0,-.008],[-.118,.108,-.021],[0,.171,-.024],[.118,.108,-.021],[.128,0,-.008]],.012);
  const mic=line([[-.14,-.006,.003],[-.126,-.047,.091],[-.085,-.067,.14]],.004);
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

  function portrait(head,u,style) {
    const [skin,hair,,,,accent]=u;
    part(head,face,0xffffff,0,-.009,0,1,style===1?1.025:1,1);
    const eyes=batches.get(face).items.at(-1);
    eyes.style=style;
    eyes.lid=0;
    for(const s of sides)oval(head,skin,s*.113,-.018,-.003,.039,.061,.038);
    part(head,style===2||style===5?curls:waves,hair);
    if(style===0 || style===3) {
      oval(head,hair,0,.059,-.152,.139,.141,.138);
      oval(head,hair,-.044,.095,.077,.164,.065,.073,.4);
      oval(head,hair,.081,.079,.062,.09,.053,.066,-.68);
    }
    if(style===1) {
      // Gold piping and a short visor leave the eyes visible from below.
      part(head,tube,ink,0,.105,-.001,.274,.067,.261);
      part(head,tube,flash,0,.086,-.001,.263,.01,.254);
      oval(head,0x234263,0,.137,-.016,.28,.084,.271);
      oval(head,ink,0,.079,.105,.234,.019,.151,0,.103);
      pad(head,flash,0,.112,.131,.039,.023,.006);
    } else {
      part(head,headset,ink);
      for(const s of sides) {
        oval(head,ink,s*.124,-.001,0,.052,.099,.088);
        pad(head,accent,s*.144,.003,0,.034,.079,.067);
        pad(head,ink,s*.161,.005,.002,.007,.034,.02);
      }
      part(head,mic,ink);
      oval(head,ink,-.08,-.067,.14,.031,.018,.018);
    }
    return eyes;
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
    const eyes=portrait(head,u,style);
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
      eyes.lid=Math.round(3*smooth(cos(t*1.87+phase),.986,.9998));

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
    const material=geo===face?faceMat:geo===sign?shadow:geo===waves||geo===curls?locks:cloth;
    if(geo===face) {
      const cells=batch.cells=new T.InstancedBufferAttribute(new Float32Array(batch.items.length*2),2);
      cells.setUsage(T.DynamicDrawUsage);
      geo.setAttribute('crewCell',cells);
    }
    const mesh=batch.mesh=new T.InstancedMesh(geo,material,batch.items.length);
    // Do not allocate a canvas or upload the portrait sheet in orbit.
    // The first visible hangar draw is the first user of the material.
    if(geo===face)mesh.onBeforeRender=()=>{
      if(faceMat.map)return;
      faceMat.map=faces();
      faceMat.needsUpdate=true;
    };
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
    for(const {mesh,items,cells} of batches.values()) {
      for(let i=0;i<items.length;i++) {
        const {bone,local}=items[i];
        matrix.multiplyMatrices(bone.matrixWorld,local);
        mesh.setMatrixAt(i,matrix);
        if(cells)cells.setXY(i,items[i].style,3-items[i].lid);
      }
      mesh.instanceMatrix.needsUpdate=true;
      if(cells)cells.needsUpdate=true;
    }
  };
}
