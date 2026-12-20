import * as T from 'three';

const {sin,cos,PI,hypot}=Math, sides=[-1,1];
const stone=0x75828b, white=0xe3dfcf, sand=0xccbe9f, road=0x394557, dark=0x24384b;
const warm=0xffc675, ice=0x94eeff, signal=0xff6532, orange=0xdf5c30;
const V=(...p)=>new T.Vector3(...p);

// Window modules use metres rather than per-building UVs. Fade to the
// average room light before a pane gets smaller than a pixel.
function curtainWall() {
  const mat=new T.MeshStandardMaterial({roughness:.36,metalness:.27});
  mat.onBeforeCompile=shader=>{
    const common='varying vec3 vRoom,vFacade; varying float vBlock;\n';
    shader.vertexShader=common+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vRoom=position*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vFacade=normal;
      vBlock=dot(instanceMatrix[3].xz,vec2(.142,.271));
    `);
    shader.fragmentShader=common+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 bay=vec2(abs(vFacade.x)>abs(vFacade.z)?vRoom.z:vRoom.x,vRoom.y)/vec2(2.08,3.17);
      vec2 unit=fract(bay);
      float hash=fract(52.982*fract(dot(floor(bay),vec2(.06711,.00584))+vBlock));
      float side=1.-smoothstep(.45,.89,abs(vFacade.y));
      float lit=step(.796,hash);
      float detail=1.-smoothstep(.19,.76,max(fwidth(bay.x),fwidth(bay.y)));
      float pane=smoothstep(.055,.105,unit.x)*smoothstep(.13,.24,unit.y)*(1.-smoothstep(.86,.95,unit.y));
      float glass=mix(.64,pane,detail);
      float sunset=pow(max(0.,1.-abs(sin(vBlock*.47+.022*vRoom.x+.007*vRoom.y))),3.);
      diffuseColor.rgb*=mix(1.,mix(.62,1.1,glass),side);
      totalEmissiveRadiance+=side*glass*(vec3(.83,.37,.10)*mix(.084,lit,detail)
        +vec3(.74,.36,.16)*sunset*(.45+.24*hash)+vec3(.031,.075,.132));
    `);
  };
  return mat;
}

// One rippled, translucent strip per reflection. The sea itself belongs
// to earth-port, so its tide, runway edge and water level stay continuous.
function glints(time) {
  const mat=new T.MeshBasicMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.56
  });
  mat.onBeforeCompile=shader=>{
    shader.uniforms.harborTime=time;
    shader.vertexShader='varying vec2 vWater;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nvWater=uv;');
    shader.fragmentShader='varying vec2 vWater;uniform float harborTime;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
        #include <color_fragment>
        float y=vWater.y;
        float wave=sin(93.*y+sin(50.*y+harborTime)+harborTime*1.2);
        float edge=1.-smoothstep(.03,.45,abs(vWater.x-.5+wave*.09));
        diffuseColor.a*=edge*(.27+.73*smoothstep(-.45,.6,wave))*smoothstep(0.,.86,y);
      `);
  };
  return mat;
}

export function createEarthCity(root) {
  const city=new T.Group();
  city.name='Yeongjong • outer harbour';
  root.add(city);
  const clock={value:0}, groups=new Map(), temp=new T.Object3D();
  let seed=3472;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const box=new T.BoxGeometry(), round=new T.CylinderGeometry(.5,.5,1,12);
  const stoneGeo=new T.DodecahedronGeometry(.5);
  const slip=new T.PlaneGeometry().rotateX(-PI/2);
  const steel=new T.MeshStandardMaterial({roughness:.74,metalness:.09});
  const light=new T.MeshBasicMaterial({toneMapped:false});
  const pulse=light.clone(), windows=curtainWall(), water=glints(clock);
  function push(geo,mat,color) {
    const key=geo.id+':'+mat.id;
    if(!groups.has(key))groups.set(key,{geo,mat,parts:[]});
    temp.updateMatrix();
    groups.get(key).parts.push([temp.matrix.clone(),color]);
  }
  function place(geo,mat,color,x,y,z,w,h,d,angle=0) {
    temp.position.set(x,y,z);
    temp.scale.set(w,h,d);
    temp.rotation.set(0,angle,0);
    push(geo,mat,color);
  }
  const slab=(...args)=>place(box,steel,...args);
  const glow=(...args)=>place(box,light,...args);
  const reflect=(x,z,w,d,color=warm)=>place(slip,water,color,x,-3.91,z+d/2,w,1,d);
  function span(color,x,y,z,X,Y,Z,w,h=w,mat=steel,extra=0) {
    temp.position.set((x+X)/2,(y+Y)/2,(z+Z)/2);
    temp.scale.set(w,h,hypot(X-x,Y-y,Z-z)+extra);
    temp.lookAt(X,Y,Z);
    push(box,mat,color);
  }

  // A layered ridge behind the existing rocky islands. The profile
  // carries around the flight path without a flat horizon-facing card.
  const ridge=[],faces=[],hues=[],tone=new T.Color();
  for(let row=0;row<3;row++) for(let i=0;i<=128;i++) {
    const u=i*PI/128, a=(u-PI*.5)*1.53, r=765+row*267+rand()*67;
    const h=65+row*54+48*sin(5*u+.7*row)+34*sin(19*u)+rand()*46;
    const k=ridge.length/3;
    for(let j=0;j<3;j++) {
      const dist=r-(2-j)*95;
      ridge.push(sin(a)*dist,[-19,h*.48+rand()*22,h][j],132-cos(a)*dist);
      tone.set([0x486365,0x596e80,0x7a8496][row]).multiplyScalar(.68+.08*j+.16*rand());
      hues.push(tone.r,tone.g,tone.b);
      if(i&&j)faces.push(k+j-4,k+j-1,k+j,k+j-4,k+j,k+j-3);
    }
  }
  const land=new T.BufferGeometry();
  land.setAttribute('position',new T.Float32BufferAttribute(ridge,3));
  land.setAttribute('color',new T.Float32BufferAttribute(hues,3));
  land.setIndex(faces);land.computeVertexNormals();
  city.add(new T.Mesh(land,new T.MeshStandardMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide})));

  // A low coastal ribbon bends round both reclaimed districts. The
  // central span is straight, level and clear of the approach lights.
  const deck=13.5, crossing=460, routes=[];
  function viaduct(path,count) {
    const pts=path.getSpacedPoints(count);
    routes.push({path,length:path.getLength()});
    for(let i=0;i<pts.length;i++) {
      const a=pts[i],b=pts[i+1];
      if(i%2===0&&Math.abs(a.x)>165) {
        const h=a.y+3.9;
        place(round,steel,stone,a.x,h/2-4.8,a.z,3.42,h,3.42);
        place(round,steel,white,a.x,a.y-1.56,a.z,5.46,1.21,5.46);
      }
      if(!b)continue;
      const len=a.distanceTo(b), nx=(b.z-a.z)/len, nz=(a.x-b.x)/len;
      span(road,a.x,a.y,a.z,b.x,b.y,b.z,12.4,1.28,steel,.95);
      span(sand,a.x,a.y+.69,a.z,b.x,b.y+.69,b.z,.42,.2,steel,.1);
      for(const s of sides) {
        const x=nx*s*5.92,z=nz*s*5.92;
        span(white,a.x+x,a.y+.63,a.z+z,b.x+x,b.y+.63,b.z+z,.42,.84,steel,.27);
        span(s===1?ice:warm,a.x+x*1.046,a.y+.42,a.z+z*1.046,b.x+x*1.046,b.y+.42,b.z+z*1.046,.19,.23,light,.2);
        if(i%2===0){
          slab(dark,a.x+x,a.y+2.03,a.z+z,.19,3.17,.19);
          glow(warm,a.x+x,a.y+3.76,a.z+z,.68,.29,.69);
        }
      }
    }
  }
  viaduct(new T.LineCurve3(V(-175,deck,crossing),V(175,deck,crossing)),24);
  for(const s of sides) {
    const arc=[[175,deck,460],[247,deck,446],[312,12,390],[334,10,304],[336,9,167],
      [321,8,88],[265,6,35],[150,3,22],[78,-.58,22]];
    viaduct(new T.CatmullRomCurve3(arc.map(([x,y,z])=>V(s*x,y,z))),46);
    const x=s*87.5;
    place(round,steel,stone,x,-2,crossing,16,5,27);
    for(const edge of sides) {
      const z=crossing+edge*7.35;
      span(white,x,-1,z-edge*3.6,x,deck,z,3.36,3.22);
      span(white,x,deck,z,x,57,z+edge*3,3.23,3.11);
      span(white,x,57,z+edge*3,x,92,crossing,2.55,2.57);
      span(ice,x+.05,deck,z+edge*1.65,x+.05,57,z+edge*4.64,.42,.31,light);
      for(let j=1;j<=10;j++){
        const h=58+j*3.1, topZ=crossing+edge*(92-h)*.292;
        for(const dir of sides){
          span(j%3?white:warm,x,h,topZ,x+dir*(j*7.97+3.3),deck+.61,
            crossing+edge*6,.24,.24,j%3?steel:light);
        }
      }
    }
    slab(white,x,45,crossing,3.05,2.24,19);
    slab(dark,x,92,crossing,2.71,1.29,3.02);
    place(round,pulse,signal,x,93,crossing,1.31,1.37,1.31);
    reflect(x,crossing+13,17,66);
  }
  for(let x=-160;x<=160;x+=16)reflect(x,crossing+7,6,19+rand()*13,x%32?ice:warm);

  // An octagonal glass core and a twisting, sloping crown give the
  // waterfront landmark a distinct outline against the apartment slabs.
  const oct=new T.CylinderGeometry(.5,.5,1,8).rotateY(PI/8);
  const sail=new T.CylinderGeometry(.285,.55,1,6,12);
  const attr=sail.attributes.position;
  for(let i=0;i<attr.count;i++){
    const u=attr.getY(i)+.5, x=attr.getX(i), z=attr.getZ(i), a=u*.86;
    attr.setXYZ(i,x*cos(a)+z*sin(a)+.17*u*u,u-.5+u**6*x*.32,z*cos(a)-x*sin(a));
  }
  sail.computeVertexNormals();
  function park(x,z,w,d) {
    slab(0x48675c,x,.44,z,w,.33,d);
    for(let j=0;j<12;j++){
      const r=3+3*rand();
      place(stoneGeo,steel,j%3?0x3f6657:0x627b56,x+(rand()-.5)*(w-4),1.21,z+(rand()-.5)*(d-4),r,r*1.09,r);
    }
  }
  function tower(x,z,w,h,d,shape,color,angle=0) {
    place(shape,windows,color,x,.6+h/2,z,w,h,d,angle);
    place(shape,steel,stone,x,.85+h,z,w*1.04,.58,d*1.04,angle);
    slab(white,x-w*.14,h+1.82,z,w*.48,1.8,d*.49);
    slab(road,x+w*.17,h+1.41,z+d*.16,w*.2,1.1,d*.29);
    if(h>52){
      slab(white,x,h+4.32,z,.39,5.32,.39);
      place(round,pulse,signal,x,h+7.12,z,.75,.64,.75);
    }
  }
  for(const s of sides){
    const x=s*212, z=s<0?215:182;
    slab(stone,x,-2.52,z,186,5.92,249);
    slab(0x657171,x,.51,z,184,.15,247);
    for(let i=-3;i<=3;i++){
      const k=z+34*i;
      slab(road,x,.66,k,183,.115,5.67);
      for(let j=-3;j<=3;j++)glow(warm,x+j*28,.91,k+2.76,.74,.59,.74);
    }
    for(let j=-2;j<=2;j++) {
      const u=x+j*36;
      if(j>-2)slab(road,u-18,.68,z,5.64,.11,246);
      for(let i=-3;i<3;i++) {
        const v=z+34*i+17;
        if(s<0&&j>=1&&i>=0&&i<=1)continue;
        if(s>0&&j===-2&&i>=-1){
          // Leave working space for the crane counterweights and cargo.
          for(let a=0;a<3;a++)for(let b=-1;b<=1;b++){
            const color=[0xce6043,0x357992,0xe2b568][Math.floor(rand()*3)];
            slab(color,u+2+a*3.5,1.97,v+b*6.75,3.12,2.64,6.16);
          }
          continue;
        }
        if(rand()<.13){park(u,v,23,23);continue;}
        const h=18+rand()**1.4*(s<0?64:32);
        if(s<0){
          tower(u,v,15+rand()*4,h,15+rand()*6,i%2?oct:round,i%3?0x496981:0x7893a0,rand()*.44);
        }else{
          const tint=(i+j)%3?0xc9c5b9:0x9aaeb1;
          for(const a of sides){
            tower(u,v+a*6.4,18.45,h+(a+1)*2,8.6,box,tint);
            slab(j%2?0x797d80:stone,u-4,h*.5,v+a*6.4+4.41,2.2,h,.85);
          }
        }
      }
    }
    const quayside=x-s*92;
    slab(sand,quayside,.61,z,4.28,.62,248);
    for(let i=-8;i<=8;i++) {
      const k=z+i*14.9;
      glow(i%2?warm:ice,quayside-s*2.26,1,k,.57,.85,1.31);
      if(i%2===0)reflect(x+i*11,z+125,11,24+19*rand(),i%4?warm:ice);
    }
  }
  const landmark=-162;
  place(oct,steel,white,landmark,3.85,247,58,6.45,53);
  place(sail,windows,0x7292a4,landmark,77,247,48,142,44);
  place(round,steel,sand,landmark+7.8,151,247,.82,17,.82);
  place(round,pulse,signal,landmark+7.8,159.85,247,1.28,1.42,1.28);
  for(let i=0;i<6;i++){
    const a=i*PI/3;
    function corner(u) {
      const x=(.55-.265*u)*sin(a),z=(.55-.265*u)*cos(a);
      return [landmark+48*(x*cos(u*.86)+z*sin(u*.86)+.17*u*u),
        77+142*(u-.5+u**6*x*.32),247+44*(z*cos(u*.86)-x*sin(u*.86))];
    }
    for(let j=0;j<12;j++)span(i%2?warm:ice,...corner(j/12),...corner((j+1)/12),.38,.38,light,.22);
  }

  // The orange container gantries straddle a rail track. Each cantilever
  // reaches over a berth; the hanging spreaders stay above the stacks.
  function gantry(s,z,hook) {
    const u=s*117, jib=20.2;
    for(const j of sides){
      const Z=z+j*3.1;
      for(const a of sides){
        const x=u+a*6.1;
        slab(dark,x,1.34,Z,1.7,1.26,4.2);
        span(orange,x,1.56,Z,u+a*3.1,jib,Z,1.12);
      }
      span(orange,u-6,3,Z,u+3.1,19,Z,.39);
      span(orange,u+6,3,Z,u-3.1,19,Z,.39);
      span(orange,s*84,jib,Z,s*134,jib,Z,.99,1.28);
      span(orange,u-3.1,jib,Z,u,31,Z,.76);
      span(orange,u+3.1,jib,Z,u,31,Z,.76);
      for(const k of [85,96,133])span(dark,u,31,Z,s*k,jib,Z,.2);
      glow(warm,s*84,jib,Z,.62,.77,.65);
      span(dark,s*97,jib,Z,s*97,hook,Z,.17);
    }
    slab(orange,s*97,hook,z,2.92,.8,7.74);
    slab(white,s*126,22.37,z,7.51,3.24,5.84);
    slab(orange,u,31,z,1.32,1.14,7.1);
    glow(signal,u,31.72,z,.66,.58,.61);
  }
  const cargo=[0x318096,0xba513c,0xe1ab4c,0xb0b5a4,0x465773];
  function container(x,y,z,c){
    slab(c,x,y,z,2.47,2.26,5.75);
    slab(white,x-.85,y,z+2.91,.15,2.13,.08);
  }
  function ship(x,z,size,loaded) {
    const w=13*size,d=57*size;
    // Bevelled waterline, a raised stern bridge, signal mast and running lights.
    for(const [color,level,width,length,h] of [[orange,-3.2,1,1,1.8],[dark,-1.35,1.04,1,2.41],[stone,-.07,1.01,.98,.29]]){
      place(oct,steel,color,x,level,z,w*width,h,d*length);
    }
    const stern=z-d*.24;
    slab(white,x,2.19,stern,w*.7,4.35,6.7);
    slab(dark,x,4.82,stern,w*.84,1.41,6);
    glow(warm,x,4.92,stern+3.04,w*.78,.47,.12);
    slab(white,x,5.63,stern,w*.89,.44,6.26);
    slab(stone,x,7.2,stern,.31,3.2,.31);
    glow(signal,x,9,stern,.56,.57,.52);
    for(const side of sides)glow(side<0?signal:ice,x+side*w*.31,.65,z+d*.25,.47,.53,.81);
    if(loaded){
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        const levels=1+Math.floor(rand()*2);
        for(let k=0;k<levels;k++)container(x+i*2.63,1.27+k*2.38,z+d*.068+j*6,
          cargo[Math.floor(rand()*cargo.length)]);
      }
    }else{
      slab(white,x,1.48,z+d*.05,w*.67,3.15,d*.28);
      glow(ice,x,2.07,z+d*.19+.05,w*.51,.48,.13);
    }
    reflect(x,z+d*.49,5,11);
  }
  for(const s of sides){
    const z=s>0?213:135;
    slab(stone,s*112,-2,z,16,5.2,88);
    for(let j=-3;j<=3;j++){
      slab(dark,s*103.91,-1.64,z+j*12,1.35,4.9,1.8);
      glow(warm,s*103.91,1.05,z+j*12,.62,.71,.62);
    }
    for(const x of [110.9,123.1])slab(dark,x*s,.71,z,1,.26,86);
    for(let i=-1;i<=1;i++)gantry(s,z+i*26,10+rand()*5);
    ship(95*s,z,1.12,true);
    slab(road,s*100,.14,33,26,.36,7);
    slab(stone,s*100,-2,33,24,4,6.8);
    slab(road,s*112,.13,(z+33)/2,7,.32,z-33);
    for(let k=37;k<z-41;k+=13)place(round,steel,stone,s*112,-2.36,k,2.16,5,2.16);
  }
  ship(-64,292,.73,false);
  ship(60,127,.64,false);
  ship(106,356,.93,true);

  // Continue the double approach light line over water, leaving the
  // physical runway numbers and the existing first eight pairs untouched.
  for(const s of sides) {
    slab(stone,s*8,-.39,342,.28,.29,135);
    for(let i=0;i<17;i++) {
      const z=278+8*i;
      place(round,steel,dark,s*8,-2.15,z,.32,4.38,.32);
      glow(warm,s*8,.17,z,i%4?.75:1.91,.21,.52);
      if(!(i%4))reflect(s*8,z,2,4);
    }
  }

  for(const {geo,mat,parts} of groups.values()){
    const batch=new T.InstancedMesh(geo,mat,parts.length);
    parts.forEach(([matrix,color],i)=>{
      batch.setMatrixAt(i,matrix);
      batch.setColorAt(i,tone.set(color));
    });
    city.add(batch);
  }
  // Sparse paired headlights follow the same curves as the deck. Compute
  // their route from film time, including when seeking or replaying.
  // The left curve was built from the main span outwards, so cars
  // traverse it backwards before crossing onto the straight segment.
  const [middle,left,right]=routes, length=left.length+middle.length+right.length;
  const traffic=new T.InstancedMesh(box,light,78);
  traffic.instanceMatrix.setUsage(T.DynamicDrawUsage);
  traffic.frustumCulled=false;
  city.add(traffic);
  const pos=V(),next=V(),cars=[];
  for(let i=0;i<traffic.count;i++){
    const dir=i%2===0?1:-1;
    traffic.setColorAt(cars.length,tone.set(dir===1?0xffedca:signal));
    cars.push({start:(i+rand()*.58)/traffic.count,dir,speed:dir*11/length});
  }
  function onDeck(distance,out) {
    if(distance<left.length)return left.path.getPointAt(1-distance/left.length,out);
    const x=distance-left.length;
    if(x<middle.length)return middle.path.getPointAt(x/middle.length,out);
    return right.path.getPointAt(Math.min(1,(x-middle.length)/right.length),out);
  }
  function update(t) {
    clock.value=t;
    pulse.color.setScalar(.37+.63*Math.max(0,cos(t*5.8))**3);
    for(let i=0;i<cars.length;i++) {
      const {start,dir,speed}=cars[i];
      const dist=((start+speed*t+2)%1)*length;
      onDeck(dist,pos);
      onDeck(dist+.64,next);
      const angle=Math.atan2(next.x-pos.x,next.z-pos.z);
      temp.position.set(pos.x+dir*2.85*cos(angle),pos.y+1.19,pos.z-dir*2.85*sin(angle));
      temp.scale.set(1.14,.53,2.78);
      temp.rotation.set(0,angle,0);
      temp.updateMatrix();
      traffic.setMatrixAt(i,temp.matrix);
    }
    traffic.instanceMatrix.needsUpdate=true;
  }
  function dispose() {
    city.removeFromParent();
    const geometry=new Set(),materials=new Set();
    for(const node of city.children) {
      if(node.isInstancedMesh)node.dispose();
      geometry.add(node.geometry);materials.add(node.material);
    }
    for(const geo of geometry)geo.dispose();
    for(const mat of materials)mat.dispose();
    city.clear();
  }
  update(0);
  return {update,dispose};
}
