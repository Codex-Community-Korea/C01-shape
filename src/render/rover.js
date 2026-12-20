import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { curveObject } from './curve.js';
import { contactShadow } from './contact-shadow.js';
import { pbr } from './pbr.js';

const iron=pbr('#676764','metal');
const dark=pbr('#30383e','dark'), tire=pbr('#ffffff','rubber',{vertexColors:true}), steel=pbr('#a9adb0','metal');
const hull=pbr('#ede8d9','paint',{vertexColors:true}), amber=pbr('#d96126','paint');
const glass=pbr('#ffffff','glass',{vertexColors:true,roughness:.17,metalness:.56});
const enamel=pbr('#ffffff','paint',{vertexColors:true,metalness:.24});
const alloy=pbr('#ffffff','metal',{vertexColors:true,metalness:.62});
const regolith=new T.Color('#9f734f');
const lamp = color=>new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(2.6)});
const white=lamp('#d2faff'), red=lamp('#f8210d'), cyan=lamp('#5ceeff');

function mesh(parent,g,m,x=0,y=0,z=0) {
  const o=new T.Mesh(g,m);
  o.castShadow=o.receiveShadow=!m.isMeshBasicMaterial;
  o.position.set(x,y,z); parent.add(o); return o;
}
const box=(parent,m,x,y,z,w,h,d,r=0)=>mesh(parent,
  r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),m,x,y,z);
function tube(parent,m,a,b,r,n=10){
  const v=new T.Vector3(...a), w=new T.Vector3(...b), delta=w.clone().sub(v);
  const obj=mesh(parent,new T.CylinderGeometry(r,r,delta.length(),n),m,...v.lerp(w,.5).toArray());
  obj.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize()); return obj;
}

// Batch each moving joint by finish. Vertex colours let the instanced pass
// share three draws across all six rolling wheels and their steering guards.
function batch(group,paint) {
  const batches=new Map();
  // Keep shared rim vertices when a joint has no flat, unindexed pressings.
  const indexed=group.children.every(o=>o.geometry.index);
  for (const child of [...group.children]) {
    child.updateMatrix();
    const m=paint??child.material;
    if(!batches.has(m)) batches.set(m,[]);
    const g=!indexed&&child.geometry.index?child.geometry.toNonIndexed():child.geometry;
    g.deleteAttribute('uv');
    if(paint) {
      const rgb=new Float32Array(g.attributes.position.count*3);
      for(let i=0;i<rgb.length;i+=3)child.material.color.toArray(rgb,i);
      g.setAttribute('color',new T.BufferAttribute(rgb,3));
    }
    batches.get(m).push(g.applyMatrix4(child.matrix));
    group.remove(child);
  }
  for(const [m,list] of batches) mesh(group,mergeGeometries(list),m);
}

function faces(xyz) {
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.computeVertexNormals();
  return g;
}

// Bake wear into the part's own vertices so it follows wheel rotation and
// steering. The shared wheel buffers need no extra pass or texture lookup.
function shade(g,at) {
  const p=g.attributes.position, rgb=new T.BufferAttribute(new Uint8Array(p.count*3),3,true);
  for(let i=0;i<p.count;i++){
    const c=at(p.getX(i),p.getY(i),p.getZ(i),i);
    rgb.setXYZ(i,c.r,c.g,c.b);
  }
  g.setAttribute('color',rgb);
}

// Closed, hard-edged pressing through successive sections. End loops must
// wind outwards at the start, inwards at the end.
function pressing(loops) {
  const xyz=[],n=loops[0].length,a=loops[0],b=loops.at(-1);
  for(let i=1;i<n-1;i++)xyz.push(...a[0],...a[i],...a[i+1],...b[0],...b[i+1],...b[i]);
  for(let k=1;k<loops.length;k++){
    const p=loops[k-1],q=loops[k];
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      xyz.push(...p[i],...q[i],...q[j],...p[i],...q[j],...p[j]);
    }
  }
  return faces(xyz);
}

// Cut corners in plan. Narrower upper sections rake the windscreen and
// expose the steel skid under the nose.
function shell(parent,m,...sections) {
  const loops=sections.map(([y,x,f,b,c])=>[
    [c-x,y,f],[x-c,y,f],[x,y,f+c],[x,y,b-c],
    [x-c,y,b],[c-x,y,b],[-x,y,b-c],[-x,y,f+c]
  ]);
  return mesh(parent,pressing(loops),m);
}

function wheelAssembly(coarse=false){
  const wheel=new T.Group();
  const lathe=profile=>new T.LatheGeometry(profile.map(([r,x])=>new T.Vector2(r,x)),coarse?14:28).rotateZ(-Math.PI/2);
  const axle=(m,r,l)=>mesh(wheel,new T.CylinderGeometry(r,r,l,coarse?10:20).rotateZ(Math.PI/2),m);
  // Forged rim around a recessed drive motor. A single painted vane
  // shows the true rotation between repeating tread blocks.
  axle(dark,.238,.259);
  if(!coarse)axle(iron,.135,.359);
  axle(steel,.117,.386);
  mesh(wheel,lathe(coarse?
    [[.202,-.126],[.232,-.206],[.261,-.206],[.261,.206],[.232,.206],[.202,.126],[.202,-.126]]:
    [[.202,-.126],[.214,-.193],[.232,-.206],[.251,-.206],[.261,-.182],
    [.261,.182],[.251,.206],[.232,.206],[.214,.193],[.202,.126],[.202,-.126]]),steel);
  const pitch=2*Math.PI/5;
  for(const s of [-1,1])for(let i=0;i<5;i++){
    const a=i*pitch;
    box(wheel,i===1?amber:steel,s*.157,.172*Math.cos(a),.172*Math.sin(a),.041,.135,.084)
      .rotateX(a).rotateY(.22).rotateZ(s*.17);
  }
  batch(wheel,alloy);
  // Continue the inspection stripe across the rim itself, inside the yoke.
  const rim=wheel.children[0].geometry, metal=rim.attributes.color, tint=new T.Color();
  const dy=Math.cos(pitch), dz=Math.sin(pitch);
  shade(rim,(x,y,z,i)=>{
    const r=Math.hypot(y,z);
    if(Math.abs(x)>.19 && r>.2 && y*dy+z*dz>.98*r)return amber.color;
    return tint.fromBufferAttribute(metal,i);
  });
  const rubber=lathe(coarse?
    [[.25,-.176],[.269,-.217],[.387,-.215],[.426,-.179],[.426,.179],[.387,.215],[.269,.217],[.25,.176],[.25,-.176]]:
    [[.25,-.176],[.269,-.217],[.303,-.216],[.334,-.199],[.387,-.215],[.426,-.179],
    [.426,.179],[.387,.215],[.334,.199],[.303,.216],[.269,.217],[.25,.176],[.25,-.176]]).toNonIndexed();
  rubber.deleteAttribute('uv');
  // Chevron pitch matches the printed tracks. Keep the outer corners on
  // the .46 m rolling arc sampled by poseSuspension, including at full lock.
  const tread=pressing((coarse?[-.217,0,.217]:[-.217,-.175,0,.175,.217]).map(x=>{
    const a=.09-Math.abs(x)*.84, r=Math.abs(x)>.2?.437:.46;
    const point=(rad,angle)=>[x,rad*Math.cos(angle),rad*Math.sin(angle)];
    return [point(.368,a-.226),point(.368,a+.226),point(r,a+.164),point(r,a),point(r,a-.164)];
  }));
  const lugs=Array.from({length:10},(_,i)=>tread.clone().rotateX(i*Math.PI/5));
  const casing=mergeGeometries([rubber,...lugs]);
  const black=new T.Color('#413b36');
  shade(casing,(x,y,z)=>{
    const r=Math.hypot(y,z), shoulder=Math.abs(x)>.2;
    // Pale regolith packs into the tread shoulders. The grooves and the
    // recessed sidewall stay dark between the bead and scuffed outer lip.
    let grit=r>.31?.02:.15;
    if(r>.43)grit=shoulder?.56:.23;
    else if(r>.38)grit=shoulder?.31:.07;
    return tint.copy(black).lerp(regolith,grit*(.86+.24*y-.17*z));
  });
  mesh(wheel,casing,tire);
  return wheel;
}

// The inboard fork carries a close-fitting mudguard. It travels with the
// steering knuckle and suspension, independent of the spinning wheel.
function wheelGuard(coarse=false){
  const fork=new T.Group();
  const arch=(m,x0,x1,r0,r1)=>{
    const loops=(coarse?[-.88,-.29,.29,.88]:[-.88,-.54,-.2,.2,.54,.88]).map(a=>{
      const point=(x,r)=>[x,r*Math.cos(a),r*Math.sin(a)];
      return [point(x0,r0),point(x0,r1),point(x1,r1),point(x1,r0)];
    });
    mesh(fork,pressing(loops),m);
  };
  arch(dark,-.201,.221,.493,.53);
  arch(hull,-.191,.211,.525,.56);
  arch(amber,.11,.179,.558,.565);
  tube(fork,steel,[-.32,0,0],[-.182,0,0],.09);
  // A pair of lower arms nest inside the keel. The upper piston follows
  // the body separately in RoverRide.
  for(const s of [-1,1])tube(fork,iron,[-.27,.012,0],[-.526,.196,s*.145],.041,8);
  // The yoke straddles the tyre shoulder with a small running clearance.
  for(const s of [-1,1])for(const z of [-1,1]){
    box(fork,iron,s*.230,.238,z*.104,.022,.541,.057).rotateX(z*.412);
    if(!coarse)box(fork,steel,s*.206,.464,z*.199,.067,.078,.091).rotateX(z*.412);
  }
  tube(fork,dark,[.177,0,0],[.235,0,0],.104,coarse?8:16);
  tube(fork,steel,[.232,0,0],[.242,0,0],.081,coarse?8:12);
  if(!coarse)tube(fork,dark,[.239,0,0],[.245,0,0],.038,6);
  batch(fork,enamel);
  const g=fork.children[0].geometry, paint=g.attributes.color, tint=new T.Color();
  shade(g,(x,y,z,i)=>tint.fromBufferAttribute(paint,i).lerp(regolith,Math.max(0,Math.abs(z)-.24)*1.3));
  return fork;
}

// Key by shared geometry, so all six wheels still batch by finish and
// the demo can repaint them. ContactGrid always sees the original meshes.
const wheelParts=new WeakMap();
let lowWheel,lowGuard;
export function roverDetail(part) {
  const finish=wheelParts.get(part.geometry);
  if(!finish)return;
  const joint=finish===enamel ? (lowGuard??=wheelGuard(true)) : (lowWheel??=wheelAssembly(true));
  return joint.children.find(o=>o.material===finish).geometry;
}

// Small fasteners and seals sit outside the original pressings. Keep them
// out of the parked contact grid and in one body-local paint batch.
function attachTrim(parent,kit){
  batch(kit,enamel);
  const trim=kit.children[0];
  trim.userData.noContact=true;
  trim.userData.roverTrim=true;
  parent.add(trim);
}

function fittings(body){
  const kit=new T.Group();
  for(const s of [-1,1]){
    // Parked wipers, split lenses and a fairlead above the skid plate.
    tube(kit,dark,[s*.117,1.168,-1.424],[s*.344,1.253,-1.371],.014,6);
    tube(kit,dark,[s*.102,1.233,-1.381],[s*.528,1.276,-1.354],.013,6);
    box(kit,dark,s*.457,.944,-1.643,.017,.092,.014);
    box(kit,dark,s*.31,1.87,-1.161,.016,.056,.012);
    box(kit,dark,s*.593,1.123,1.563,.017,.089,.012);
    // Quarter light, pressure door sill, flush release and vented rear post.
    tube(kit,iron,[s*.752,1.173,-1.032],[s*.664,1.8,-.698],.02,6);
    box(kit,dark,s*.757,1.192,-.684,.029,.032,1.065);
    box(kit,dark,s*.779,1.132,-.363,.024,.064,.242);
    box(kit,steel,s*.794,1.13,-.368,.02,.022,.162);
    const post=(m,y,offset,h,d)=>box(kit,m,s*(.717+offset-(y-1.49)*.144),y,-.038,.038,h,d).rotateZ(s*.143);
    post(hull,1.49,0,.635,.192);
    post(dark,1.545,.009,.211,.134);
    for(let i=-1;i<=1;i++)post(steel,1.54+i*.055,.018,.017,.114);
    // Raised grip and captive catches on the tool lockers and tailgate.
    tube(kit,steel,[s*.837,1.19,.733],[s*.837,1.19,.977],.017,6);
    for(const z of [.733,.977])box(kit,dark,s*.82,1.189,z,.058,.059,.045);
    for(const z of [.496,1.213])box(kit,iron,s*.806,1.239,z,.032,.099,.056);
    box(kit,dark,s*.245,1.04,1.554,.046,.107,.021);
    box(kit,steel,s*.245,1.025,1.568,.057,.046,.016);
    tube(kit,dark,[s*.366,.776,1.557],[s*.366,.776,1.58],.029,6);
    for(const z of [-.818,.002])box(kit,steel,s*.606,2.014,z,.04,.024,.076);
  }
  box(kit,iron,0,.684,-1.712,.413,.103,.026);
  box(kit,dark,0,.684,-1.727,.292,.046,.016);
  box(kit,steel,0,1.11,1.57,.204,.029,.021);
  // Two opposing bayonet stops leave each empty socket visibly open.
  for(const x of [-.452,0,.452])for(const s of [-1,1]){
    box(kit,s>0?amber:steel,x,1.234,.932+s*.193,.11,.044,.042);
  }
  attachTrim(body,kit);
}

function coachwork() {
  const body=new T.Group();
  // -Z is forward. The keel stays at the suspension solver's .42 m height.
  // The narrower lower tub leaves room for the front wheel to steer.
  shell(body,dark,[.42,.55,-1.28,1.33,.16],[.62,.65,-1.5,1.49,.14],[.95,.656,-1.53,1.48,.14]);
  shell(body,steel,[.425,.43,-1.31,-.58,.07],[.61,.56,-1.54,-.58,.07]);
  shell(body,hull,[.79,.649,-1.51,1.48,.115],[1.035,.731,-1.608,1.48,.16],[1.14,.724,-1.49,1.45,.15]);
  shell(body,amber,[1.08,.762,-1.515,.29,.155],[1.177,.781,-1.457,.27,.155]);
  // The roof cells, camera lens and laminated cabin glass share one draw.
  const pane=shell(body,glass,[1.157,.756,-1.413,.25,.153],[1.824,.66,-.978,.19,.129]);
  const lower=new T.Color('#23374a'), upper=new T.Color('#5d8193'), cell=new T.Color('#385278');
  shade(pane.geometry,(x,y)=>y<1.5?lower:upper);
  shell(body,dark,[1.794,.69,-1.043,.213,.13],[1.865,.774,-1.132,.251,.127]);
  shell(body,hull,[1.845,.765,-1.125,.25,.124],[1.927,.776,-1.102,.26,.133],[1.964,.704,-1.012,.191,.109]);
  // Sloping cooling louvers behind the seats keep the sample tray clear.
  box(body,hull,0,1.313,.258,1.247,.297,.152,.044);
  box(body,dark,0,1.326,.333,.939,.186,.046,.018);
  for(let i=0;i<3;i++)box(body,steel,0,1.266+i*.06,.362,.858,.025,.038).rotateX(-.42);
  tube(body,dark,[0,1.158,-1.421],[0,1.822,-.988],.033);
  // Recessed lights and twin recovery eyes straddle the central skid.
  box(body,dark,0,.683,-1.599,1.27,.195,.224,.044);
  box(body,dark,0,.933,-1.56,1.176,.185,.111,.03);
  box(body,steel,0,.937,-1.621,.303,.092,.024);
  shade(box(body,glass,0,.937,-1.638,.204,.065,.02).geometry,()=>lower);
  box(body,dark,0,1.87,-1.118,.916,.086,.06);
  for(const s of [-1,1]){
    tube(body,hull,[s*.605,1.145,-1.41],[s*.535,1.835,-.97],.054);
    tube(body,hull,[s*.646,1.146,.204],[s*.563,1.846,.159],.079);
    tube(body,dark,[s*.76,1.149,-.166],[s*.66,1.84,-.241],.035);
    box(body,white,s*.398,.944,-1.624,.285,.077,.036);
    box(body,white,s*.233,1.87,-1.152,.387,.042,.018);
    box(body,amber,s*.435,.677,-1.689,.068,.216,.102,.019);
    tube(body,steel,[s*.435,.588,-1.671],[s*.293,.588,-1.671],.027);
    box(body,amber,s*.293,.627,-1.669,.045,.116,.075);
    // Upper bearing blocks sit where RoverRide attaches its active struts.
    for(let i=-1;i<=1;i++){
      const z=i*1.1+.13;
      tube(body,dark,[s*.607,.868,z],[s*.738,.957,z],.071);
      tube(body,steel,[s*.738,.959,z-.075],[s*.738,.959,z+.075],.055);
    }
  }
  // Split photovoltaic cassette in a raised perimeter seal.
  box(body,dark,0,1.98,-.408,1.262,.065,1.015,.026);
  for(let i=-3;i<=3;i++)for(const z of [-.642,-.174]){
    shade(box(body,glass,i*.169,2.0175,z,.151,.02,.438).geometry,()=>cell);
  }
  // Tailgate, captive sample sockets and load rails are in clear view
  // from the chase camera, even before the first sample is collected.
  box(body,dark,0,1.137,.888,1.42,.087,1.184,.032);
  box(body,dark,0,.728,1.455,1.44,.224,.19,.048);
  box(body,amber,0,1.12,1.457,1.492,.301,.126,.033);
  box(body,hull,0,1.038,1.506,.688,.263,.097,.027);
  box(body,dark,0,1.114,1.546,.294,.095,.048,.013);
  for(const s of [-1,1]) {
    box(body,dark,s*.545,1.123,1.514,.33,.138,.058,.024);
    box(body,red,s*.545,1.123,1.546,.248,.071,.032);
    box(body,steel,s*.366,.776,1.527,.168,.096,.082);
    for(const t of [-1,1])box(body,amber,s*.366+t*.063,.675,1.52,.038,.163,.067);
    box(body,amber,s*.366,.592,1.52,.162,.041,.067);
    box(body,hull,s*.731,1.19,.895,.149,.197,1.16,.038);
    tube(body,dark,[s*.741,1.252,.4],[s*.741,1.437,.57],.037);
    tube(body,steel,[s*.741,1.427,.544],[s*.741,1.427,1.22],.035);
    tube(body,dark,[s*.741,1.437,1.193],[s*.741,1.252,1.374],.037);
    box(body,amber,s*.74,1.271,1.37,.174,.099,.114);
  }
  for(const x of [-.452,0,.452]){
    tube(body,steel,[x,1.17,.932],[x,1.225,.932],.213,20);
    tube(body,dark,[x,1.2,.932],[x,1.232,.932],.179,20);
  }
  tube(body,dark,[.67,1.115,.5],[.67,1.483,.5],.064);
  tube(body,steel,[.67,1.43,.5],[.67,2.32,.5],.024);
  tube(body,amber,[.67,2.242,.5],[.67,2.327,.5],.035);
  tube(body,cyan,[.67,2.324,.5],[.67,2.47,.5],.035);
  batch(body);
  const panels=body.children.find(o=>o.material===hull).geometry, tint=new T.Color();
  shade(panels,(x,y)=>tint.setRGB(1,1,1).lerp(regolith,Math.max(0,1.27-y)*.9));
  fittings(body);
  return body;
}

function cartridge(){
  const can=new T.Group(), latch=new T.Group();
  const band=(m,y0,y1,r)=>tube(can,m,[0,y0,.932],[0,y1,.932],r,18);
  band(steel,1.21,1.66,.165);
  band(hull,1.288,1.51,.181);
  band(hull,1.609,1.701,.186);
  band(steel,1.692,1.72,.129);
  batch(can,enamel);
  band(cyan,1.515,1.572,.175);
  // A locking bail and retaining clips interrupt the original status ring.
  box(latch,dark,0,1.722,.932,.264,.034,.085);
  box(latch,amber,0,1.748,.932,.183,.03,.054);
  for(const s of [-1,1]){
    box(latch,dark,s*.177,1.538,.932,.026,.185,.071);
    box(latch,dark,0,1.538,.932+s*.177,.071,.185,.026);
  }
  attachTrim(can,latch);
  can.visible=false;
  return can;
}

export function roverModel() {
  const group=new T.Group(), body=coachwork(), wheels=[], cargo=[];
  const shadow=contactShadow(4.2,5.35,.77);
  group.add(body,shadow);
  const sample=cartridge();
  for(let i=0;i<3;i++) {
    const can=sample.clone();
    can.position.x=(i-1)*.452;
    body.add(can);
    cargo.push(can);
  }
  const wheel=wheelAssembly(), guard=wheelGuard();
  for(const part of [...wheel.children,...guard.children])wheelParts.set(part.geometry,part.material);
  for(const s of [-1,1]) for(let i=-1;i<=1;i++){
    const mount=new T.Group(), roll=wheel.clone(), fork=guard.clone();
    // Each rim is clocked differently on its axle. Keep the tyre, contact
    // probes and odometry at their original phase.
    roll.children.find(o=>o.material===alloy).rotation.x=i*1.95+s*.21;
    if(s<0)fork.rotation.y=Math.PI;
    mount.position.set(s*1.023,.46,i*1.1);
    mount.add(roll,fork);group.add(mount);wheels.push({mount,roll});
  }
  const beam=new T.SpotLight(0xffedd2,0,25,.53,.5);
  beam.position.set(0,1.6,-1.5);beam.target.position.set(0,0,-10);body.add(beam,beam.target);
  curveObject(group);
  return { group,body,wheels,cargo,beam,shadow };
}

// The service lane passes directly between the pilot and the chase camera.
// Mark the return point below knee height like a recessed runway light.
// The taller survey and oxygen masts are still useful over distant dunes.
export function recoveryLight(){
  const g=new T.Group(), illuminated=new T.Group(), casing=new T.Group();
  g.name='rover-return-light';
  box(casing,dark,0,.005,0,.97,.14,.68,.045);
  box(casing,amber,0,.096,0,.84,.083,.56,.025);
  box(casing,dark,0,.144,0,.68,.045,.52,.017);
  box(casing,hull,0,.329,0,.64,.067,.49,.028);
  for(const side of [-1,1]){
    box(casing,steel,side*.34,.22,0,.102,.255,.524,.027);
    box(casing,dark,side*.374,.246,0,.076,.173,.25,.019);
    box(casing,amber,side*.34,.344,0,.095,.04,.49,.014);
  }
  const glow=lamp(0xffaa48);
  box(illuminated,glow,0,.226,0,.577,.123,.425,.023);
  for(const side of [-1,1])box(illuminated,glow,side*.41,.246,0,.012,.066,.171);
  batch(casing,enamel);batch(illuminated);
  g.add(casing,illuminated);curveObject(g);return g;
}

export function expeditionBeacon(color,relay=false) {
  const g=new T.Group(), light=lamp(color);
  const block=(m,y,w,d)=>mesh(g,new RoundedBoxGeometry(w,d,w,2,.04),m,0,y,0);
  const h=relay?1.08:2.15;
  tube(g,pbr('#a0a1a4','metal'),[0,-.35,0],[0,h,0],.052);
  tube(g,pbr('#ff7327','gloss'),[0,0,0],[0,.36,0],.144);
  tube(g,light,[0,h-.32,0],[0,h,0],.088);
  if (!relay) {
    const ceramic=pbr('#f1ede1');
    for(const side of [-1,1]) tube(g,ceramic,[side*.52,0,0],[0,.74,0],.067);
    block(pbr('#32353b','dark'),h-.33,.36,.14);
    block(light,h-.13,.27,.26);
    block(ceramic,h+.04,.36,.09);
  }
  curveObject(g);return g;
}
