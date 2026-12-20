import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

const {PI,sin,cos}=Math;
const ink=0x162637, seam=0x33465a, steel=0x627986, ivory=0xe4e5d8, shell=0xabbec3;
const gold=0xffad2f, red=0xeb5428, cyan=0x64edff, warm=0xffe4ab, glass=0x21425d;
const sides=[-1,1];

// The approach and the hangar share one continuous datum, with the sea
// below the breakwater. All positions are metres in the landing scene.
export function makeEarthPort(scene) {
  const root=new T.Group();
  root.name='Earth • coastal port 01';
  scene.add(root);
  let seed=2783;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const box=new T.BoxGeometry(), soft=new RoundedBoxGeometry(1,1,1,2,.145);
  const tube=new T.CylinderGeometry(.5,.5,1,16), orb=new T.SphereGeometry(.5,12,8);
  const peak=new T.DodecahedronGeometry(.5,0);
  const paint=new T.MeshStandardMaterial({roughness:.69,metalness:.13});
  const lamp=new T.MeshBasicMaterial({toneMapped:false});
  const blink=lamp.clone(), batches=new Map(), pose=new T.Object3D();
  const waving=[],moving=new Set();
  function piece(geo,color,x,y,z,w,h,d,rz=0,mat=paint,rx=0,ry=0) {
    const id=geo.id+'-'+mat.id;
    if(!batches.has(id)) batches.set(id,{geo,mat,items:[]});
    pose.position.set(x,y,z);
    pose.scale.set(w,h,d);
    pose.rotation.set(rx,ry,rz);
    pose.updateMatrix();
    const item={matrix:pose.matrix.clone(),color};
    batches.get(id).items.push(item);
    return item;
  }
  const block=(...args)=>piece(box,...args);
  const pad=(...args)=>piece(soft,...args);
  const oval=(...args)=>piece(orb,...args);
  const light=(color,x,y,z,w,h,d,mat=lamp)=>block(color,x,y,z,w,h,d,0,mat);
  const post=(color,x,y,z,r,h)=>piece(tube,color,x,y,z,r,h,r);
  function mesh(geo,material,x,y,z,rx=0) {
    const model=new T.Mesh(geo,material);
    model.position.set(x,y,z);
    model.rotation.x=rx;
    root.add(model);
    return model;
  }
  function raster(w,h,draw) {
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    draw(canvas.getContext('2d'));
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    return map;
  }

  // A soft pool grounds each illuminated strip without another light pass.
  const pool=new T.MeshBasicMaterial({
    transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending,
    map:raster(128,128,c=>{
      const fade=c.createRadialGradient(64,64,0,64,64,64);
      fade.addColorStop(0,'rgba(255,255,255,.30)');
      fade.addColorStop(.34,'rgba(255,255,255,.095)');
      fade.addColorStop(1,'rgba(255,255,255,0)');
      c.fillStyle=fade;c.fillRect(0,0,128,128);
    })
  });
  const plane=new T.PlaneGeometry();
  const spill=(color,x,z,w,d)=>piece(plane,color,x,.048,z,w,d,1,0,pool,-PI/2);

  // Wind streaks and a broken amber reflection out on the water.
  const water=new T.MeshStandardMaterial({color:0x317e91,roughness:.46,metalness:.16});
  const tide={value:0};
  water.onBeforeCompile=shader=>{
    shader.uniforms.portTime=tide;
    shader.fragmentShader='uniform float portTime;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 sea=vec2(vPortUV.x,vPortUV.y)*3100.;
      float a=sin(sea.y*1.6+sin(sea.x*.32+portTime*.75)+portTime*.95);
      float b=sin(sea.y*.61+sin(sea.x*.08-portTime*.66)+portTime*.72);
      float path=exp(-abs(sea.x-140.+sea.y*.21)*.009);
      float shine=smoothstep(1.03,1.98,a+b);
      diffuseColor.rgb*=.95+.085*a+.12*b;
      diffuseColor.rgb+=vec3(.14,.26,.27)*shine+vec3(1.,.61,.28)*path*(.19+1.9*shine);
    `);
    shader.vertexShader='varying vec2 vPortUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPortUV=uv-vec2(.5);');
    shader.fragmentShader='varying vec2 vPortUV;\n'+shader.fragmentShader;
  };
  mesh(new T.PlaneGeometry(3100,3100),water,0,-4,440,-PI/2);
  for(let i=0;i<65;i++) {
    const a=(i-32)*.067, r=360+180*random(), h=35+random()*140;
    piece(peak,i%2?0x678496:0x597a87,sin(a)*r,-h*.23,70-cos(a)*r,188,h*1.4,176,.24*random());
  }
  for(let i=0;i<48;i++){
    const x=(random()-.5)*475;
    piece(peak,i%3?0x386b67:0x4a7771,x,-7,-117-random()*47,56+random()*70,21+random()*45,76);
  }
  block(steel,0,-3,-28,178,5.96,153);
  block(steel,0,-3,126.5,52,5.96,157);
  for(const s of sides) {
    for(let i=0;i<38;i++) {
      const z=50+4.14*i;
      piece(peak,i%2?steel:seam,s*(26+random()*2),-3.7,z,4+random()*3,4+random()*3,6,.6*random());
      block(shell,25.4*s,-1.82,z,1.4,3.55,3.96);
    }
    for(let i=0;i<8;i++) {
      const z=214+i*8, h=i%3===0?1.5:.65;
      post(ink,s*8,-2,z,.33,4);
      block(red,s*8,0,z,h,.25,.58);
      light(warm,s*8,.21,z,h,.18,.43);
    }
  }
  for(let i=-6;i<=6;i++) {
    block(i%2?ivory:red,i*3.94,-1.83,205,3.92,3.55,.39);
    light(cyan,i*3.94,.05,204.64,1.45,.14,.34);
  }

  // Keep the painted runway and tyre wear in one mipmapped surface.
  const asphalt=raster(1024,4096,c=>{
    c.fillStyle='#45505a';c.fillRect(0,0,1024,4096);
    for(let i=0;i<27000;i++){
      c.fillStyle=i%2?'#ffffff0b':'#050e1815';
      c.fillRect(random()*1024,random()*4096,1+random()*7,random()*8);
    }
    for(let i=0;i<4096;i+=128){
      c.fillStyle='#27334188';c.fillRect(0,i,1024,2);
    }
    for(const s of sides) {
      const x=512+s*356;
      c.fillStyle='#b7c1bd';
      c.fillRect(x,0,7,4096);
      for(let i=0;i<7;i++) c.fillRect(503+s*(45+43*i),3750,21,248);
      for(let i=0;i<3;i++) c.fillRect(499+s*(190+33*i),2520,25,240);
      c.fillRect(480+s*212,1730,64,268);
      for(let i=0;i<58;i++){
        c.fillStyle='#0d0f1720';
        c.fillRect(512+s*(36+random()*46),1880+random()*800,1+random()*7,170+random()*495);
      }
    }
    c.fillStyle='#fffbe9';
    c.textAlign='center';c.font='bold 344px Arial, sans-serif';
    c.fillText('01',512,3560);
    for(let i=0;i<3150;i+=183)c.fillRect(502,i,20,95);
    c.fillStyle='#ffbf35';c.fillRect(507,0,10,3120);
    for(let i=0;i<7;i++){
      c.fillStyle=i%2?'#162331':'#ffad32';c.fillRect(0,4040+i*8,1024,8);
    }
  });
  const runway=mesh(new T.PlaneGeometry(51,205),new T.MeshStandardMaterial({map:asphalt,roughness:.85}),0,0,102.5,-PI/2);
  runway.receiveShadow=true;
  for(const s of sides) for(let z=4;z<204;z+=7) {
    block(ink,18.9*s,.06,z,.58,.13,.78);
    light(z>177?gold:cyan,18.9*s,.19,z,.37,.19,.56);
    light(z>45?warm:cyan,4.5*s,.013,z,.13,.019,1.3);
    spill(z>177?gold:cyan,s*18.9,z,3.65,6.14);
    spill(z>45?warm:cyan,s*4.5,z,.72,4.14);
  }

  // Elevated tower, wraparound windows, radar and neighbouring terminals.
  const tx=-38,tz=22;
  post(shell,tx,11,tz,6.2,22);
  for(const [y,d,h,col] of [[2,10,4,ink],[19,8,1,red],[22,12,2,steel],[23,14,.44,ivory],
    [25,12.8,3.7,glass],[27,14,.6,ivory],[27.6,11,.55,seam],[31, .25,7,ivory]]) post(col,tx,y,tz,d,h);
  for(let i=0;i<16;i++) {
    const a=i*PI/8;
    post(shell,tx+6.42*cos(a),25,tz+6.42*sin(a),.21,3.9);
    block(i%4?cyan:warm,tx+6.28*cos(a+PI/16),24,tz+6.28*sin(a+PI/16),.18,.16,2.21,0,lamp,0,-a-PI/16);
  }
  oval(ivory,tx+2,29,tz,3.6,3.5,3.6);
  oval(red,tx,34.6,tz,.7,.7,.7,0,blink);
  for(const s of sides) for(let i=0;i<5;i++) {
    const x=s*(35+i*10),z=-16-i*6,h=7+11*random();
    pad(shell,x,h/2,z,12,h,36);
    pad(steel,x,h-.73,z,12.1,.8,35.8);
    for(let k=0;k<4;k++) {
      block(glass,x,2+k*1.38,z+18,10,.94,.14);
      for(let j=-2;j<=2;j++) light((i+j+k)%3?warm:cyan,x+j*1.9,2+k*1.38,z+18.09,1.63,.37,.07);
    }
  }
  // The entire bay remains open between its columns and up to the roof.
  const floor=mesh(new T.PlaneGeometry(42,46),new T.MeshStandardMaterial({
    color:0x596a76,roughness:.39,metalness:.25
  }),0,0,-23,-PI/2);
  floor.receiveShadow=true;
  block(ink,0,19,-23,45,2,48);
  pad(shell,0,20,-23,45.8,2.8,48.6);
  block(seam,0,9,-46.4,42,18,.8);
  block(gold,0,.013,-10,.23,.023,20);
  block(gold,0,.014,-20,6.3,.024,.22);
  for(let i=0;i<48;i++){
    const a=i*PI/24;
    block(i%4?ivory:gold,5.2*cos(a),.017,-20+5.2*sin(a),.13,.025,.58,0,paint,0,-a);
  }
  for(let i=-4;i<=4;i++) {
    block(seam,i*4.65,.005,-23,.038,.009,46);
    block(i%2?steel:shell,i*4.56,8.8,-45.85,4.44,17.4,.31);
    block(ink,i*4.56,11.7,-45.5,4.52,3.52,.51);
    light(i%3?warm:cyan,i*4.56,11.72,-45.2,4.13,2.7,.15);
    block(seam,i*4.56,11.72,-45.06,.15,2.7,.16);
    block(seam,i*4.56,4.4,-45.37,4.47,8.3,.49);
    for(let k=0;k<4;k++)block(steel,i*4.56,1.1+k*1.64,-45.04,4.25,1.48,.24);
    light(cyan,i*4.56,8.09,-45.02,3.92,.21,.29);
  }
  for(let z=-1;z>=-45;z-=7.25) {
    block(ink,0,15.9,z,42,.43,.54);
    block(steel,0,17.65,z,42,.32,.42);
    for(let j=0;j<20;j++)block(steel,-19.95+j*2.1,16.79,z,2.72,.17,.25,(j%2?1:-1)*.692);
    block(seam,0,.004,z,42,.008,.04);
    for(const s of sides) {
      block(ink,s*20,8,z,1,16,.9);
      block(steel,s*18,14.2,z,5.6,.64,.72,s*.85);
      light(warm,s*10.3,15.61,z,8,.14,.43);
      light(cyan,s*19.45,7.7,z,.14,7,.42);
      spill(warm,s*8.32,z,11.5,2.25);
      spill(cyan,s*6.11,z,2.2,10);
      block(ink,s*11.9,.012,z,1,.023,6.9);
      for(let j=0;j<12;j++)block(gold,s*11.9,.028,z+j*.55-3,.98,.02,.22,0,paint,0,s*.39);
    }
  }
  for(const s of sides) {
    block(seam,s*21.5,9,-23,1,18,46);
    block(ink,s*19.8,5.2,-23,2.4,.46,44.8);
    for(const y of [5.81,6.26])block(gold,s*18.7,y,-23,.085,.095,44.7);
    for(let i=0;i<22;i++) {
      const z=-2-i*2;
      post(gold,s*18.7,5.89,z,.09,.91);
      block(glass,s*20.92,11,z,.39,5.9,1.93);
      light(i%5?0x69bacf:warm,s*20.67,11,z,.17,5.3,1.67);
      block(seam,s*20.48,11,z,.14,.15,1.94);
      block(i%3?steel:shell,s*20.75,2.39,z,.51,4.65,1.95);
      light(cyan,s*6,.016,z,.09,.02,1.36);
    }
    // Sliding doors parked outside the opening, with recessed amber tracks.
    pad(shell,s*25,9,-.32,8.1,18.7,2.86);
    block(ink,s*24.63,9,1.09,6.45,17.25,.17);
    for(let i=0;i<12;i++){
      block(i<2?red:steel,s*24.71,.98+i*1.45,1.27,6,1.31,.25);
      block(gold,s*21.14,.75+i*1.46,1.58,.67,1.09,.18,s*.45);
    }
    light(cyan,s*20.45,8.4,1.34,.24,16.64,.31);
    light(warm,s*11.38,17.27,1.24,16.21,.25,.32);
    pad(shell,s*20.27,19.54,1.2,3.1,2.27,1.37);
    oval(red,s*20.27,20.94,1.29,.64,.69,.64,0,blink);
    for(let i=0;i<10;i++) {
      pad(steel,s*14.5,18,-3-i*4.45,.92,1.46,4.25);
      light(cyan,s*14.5,17.2,-3-i*4.45,.32,.17,3.76);
    }
    for(let k=0;k<10;k++) {
      const z=-4.25-k*4.07;
      block(ivory,s*8,.019,z,.21,.022,3.8);
      if(k%2)light(gold,s*8.31,.026,z,.18,.038,.81);
    }
  }
  // Back-wall gantry, inspection rail, a suspended crane and safety barriers.
  block(ink,0,9.2,-43.96,41,.42,3.17);
  for(const y of [9.82,10.28])block(gold,0,y,-42.42,41,.076,.082);
  for(let i=-10;i<=10;i++)post(gold,i*2,9.84,-42.42,.079,.9);
  block(gold,0,14.75,-35,38,1,1.16);
  block(ink,0,14.67,-34.36,37,.45,.17);
  for(let j=-14;j<=14;j++)block(gold,j*1.26,14.67,-34.25,.2,.5,.1,-.55);
  pad(red,13,13.87,-35,3,1.15,1.86);
  for(const x of [12.56,13.44])post(ink,x,11.2,-35,.094,5.32);
  pad(gold,13,8.61,-35,1.82,1.1,1.13);
  light(cyan,13,8.48,-34.37,1.25,.32,.21);

  const signMap=raster(1024,256,c=>{
    c.fillStyle='#132737';c.fillRect(0,0,1024,256);
    c.fillStyle='#66f8ff';c.fillRect(15,16,13,224);
    c.fillStyle='#ffb443';c.fillRect(715,0,310,256);
    c.font='bold 123px Arial, sans-serif';c.fillStyle='#f9f6e9';
    c.fillText('EARTH',65,138);
    c.fillStyle='#73efff';c.font='bold 46px Arial, sans-serif';
    c.fillText('C O A S T A L    P O R T',70,209);
    c.fillStyle='#142636';c.font='bold 225px Arial, sans-serif';c.fillText('01',739,208);
    c.strokeStyle='#ffb443';c.lineWidth=13;c.beginPath();c.arc(599,99,57,0,2*PI);c.stroke();
    c.strokeStyle='#affbff';c.beginPath();c.ellipse(599,99,88,21,-.43,0,2*PI);c.stroke();
  });
  const signMat=new T.MeshBasicMaterial({map:signMap,toneMapped:false});
  const signPlane=new T.PlaneGeometry();
  for(const [y,z,w] of [[19.66,1.52,15],[5.11,-44.69,15.4]]) {
    pad(ink,0,y,z-.43,w+.84,w*.25+.73,.78);
    mesh(signPlane,signMat,0,y,z).scale.set(w,w*.25,1);
  }

  // Tool carts and compact service tractors face the cleared centre aisle.
  function cart(x,z,s,tractor) {
    pad(ink,x,.44,z,2.28,.44,3.5);
    for(const a of sides) for(const b of sides){
      piece(tube,ink,x+a*1.06,.35,z+b*1.12,.66,.32,.66,PI/2);
      piece(tube,steel,x+a*1.24,.35,z+b*1.12,.32,.09,.32,PI/2);
    }
    pad(tractor?gold:red,x,1,z,2.31,1.05,3.4);
    if(tractor) {
      pad(shell,x,1.86,z-.27,1.99,1.82,1.91);
      pad(glass,x,2.03,z-.27,2.04,.89,1.94);
      pad(ink,x,2.71,z-.27,2.11,.27,2);
      oval(gold,x,2.97,z-.27,.27,.34,.27,0,blink);
      for(const a of sides)light(warm,x+a*.72,1.08,z+1.7,.45,.21,.14);
      for(let k=-2;k<=2;k++)block(ink,x+k*.14,1.09,z+1.71,.069,.48,.09);
    } else {
      pad(ink,x,1.58,z,2.41,.25,3.52);
      for(let i=0;i<4;i++) {
        block(seam,x-1.16*s,.79+i*.19,z,.071,.127,2.9);
        block(shell,x-1.2*s,.8+i*.19,z,.051,.05,1.51);
      }
      for(let i=0;i<3;i++){
        post(i===2?red:steel,x-.4*s,2.12,z-.85+i*.45,.34,.92);
        post(gold,x-.4*s,2.66,z-.85+i*.45,.12,.17);
      }
      pad(seam,x+.51*s,2.11,z+.68,.88,.85,1.54);
      light(cyan,x+.04*s,2.12,z+.68,.08,.47,1.13);
    }
  }
  for(const s of sides){
    cart(s*14.36,-9,s,s>0);
    cart(s*14.42,-27,s,s<0);
    cart(s*15.1,13,s,true);
    for(let i=0;i<4;i++) {
      const x=s*(11+i*2.34),z=-39+i%2;
      for(let k=0;k<=i%3;k++) {
        pad(k%2?gold:shell,x,.81+1.66*k,z,2.17,1.58,2.32);
        for(const a of sides)block(ink,x+a*.66,.8+1.66*k,z+1.16,.17,1.44,.055);
        light(cyan,x,.76+1.66*k,z+1.17,.46,.14,.05);
      }
    }
    for(let j=0;j<7;j++){
      const z=-33+j*4.32;
      block(ink,s*9.94,.07,z,.6,.14,.6);
      post(red,s*9.94,.47,z,.18,.86);
      post(ivory,s*9.94,.73,z,.19,.17);
      light(gold,s*9.94,.98,z,.16,.14,.16);
    }
  }

  // Two lines of ground crew. Waving arms pivot at the shoulder rather
  // than moving the character or changing the timing of the flight.
  function crew(x,z,s,i) {
    const suit=i%2?0xe96a32:0x28788e;
    for(const a of sides) {
      pad(ink,x+a*.137,.43,z,.225,.75,.29,-a*.11);
      pad(seam,x+a*.18,.115,z+.037,.279,.207,.4);
    }
    pad(suit,x,1.043,z,.61,.75,.41);
    block(gold,x,1.19,z,.614,.113,.425);
    oval(ink,x,1.4,z,.42,.29,.36);
    oval(ivory,x,1.66,z,.624,.644,.629);
    oval(glass,x-.112*s,1.673,z+.132,.538,.375,.472);
    oval(cyan,x-.21*s,1.726,z+.285,.184,.075,.109,0,lamp);
    pad(suit,x+.353*s,1.03,z,.194,.668,.243,s*.22);
    oval(ivory,x+.43*s,.71,z,.195,.232,.196);
    const arm=pad(suit,x,1.2,z,.193,.62,.196);
    const glove=oval(ivory,x,1.2,z,.21,.234,.21);
    moving.add(arm);moving.add(glove);
    waving.push({x:x-.28*s,z:z+.027,s,arm,glove,i});
  }
  for(const s of sides)for(let i=0;i<6;i++)crew(s*(9.36+.19*sin(i)), -14-i*2.19, s, i);

  const motionBatches=[];
  for(const {geo,mat,items} of batches.values()) {
    const batch=new T.InstancedMesh(geo,mat,items.length);
    let start=items.length,end=0;
    items.forEach((item,index)=>{
      batch.setMatrixAt(index,item.matrix);
      batch.setColorAt(index,new T.Color(item.color));
      if(moving.has(item)){
        item.batch=batch;item.index=index;
        start=Math.min(start,index);end=index+1;
      }
    });
    if(end){
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
      motionBatches.push({attr:batch.instanceMatrix,offset:start*16,count:(end-start)*16});
    }
    root.add(batch);
  }
  function update(t) {
    tide.value=t;
    blink.color.setScalar(.42+.58*Math.max(0,cos(t*6.2))**3);
    for(const {x,z,s,arm,glove,i} of waving) {
      const a=s*(.88+.47*sin(t*5.6+i*1.23));
      for(const item of [arm,glove]){
        const r=item===arm ? .285 : .63;
        pose.position.set(x-r*sin(a),1.23+r*cos(a),z);
        pose.rotation.set(0,0,a);
        if(item===arm)pose.scale.set(.193,.62,.196);
        else pose.scale.set(.21,.234,.21);
        pose.updateMatrix();
        item.batch.setMatrixAt(item.index,pose.matrix);
      }
    }
    for(const {attr,offset,count} of motionBatches){
      attr.clearUpdateRanges();
      attr.addUpdateRange(offset,count);
      attr.needsUpdate=true;
    }
  }
  function dispose() {
    root.removeFromParent();
    const geometries=new Set(),materials=new Set();
    root.traverse(node=>{
      if(node.isInstancedMesh)node.dispose();
      if(node.isMesh){geometries.add(node.geometry);materials.add(node.material);}
    });
    for(const geometry of geometries)geometry.dispose();
    for(const material of materials){material.map?.dispose();material.dispose();}
  }
  update(0);
  return {update,dispose};
}
