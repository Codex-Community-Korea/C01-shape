// Ship colours, tank arrangement and radiator layout follow orbit/yard.py
// and orbit/coachwork.js. The stock rover drives every suspension joint.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { curveMaterial, curveObject } from '../render/curve.js';
import { pbr } from '../render/pbr.js';

const templates=new Map();
const light=color=>new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(2.7)});
const sides=[-1,1];
function coachwork(ship){
  const kite=ship===0;
  const root=new T.Group();
  root.name=kite?'KITE 01':'OFFSET 61';
  const ceramic=pbr('#e7e7df'),graphite=pbr('#202833','dark'),brass=pbr('#d5a052','metal');
  const steel=pbr('#9eacb6','metal'),orange=pbr(kite?'#e8590f':'#ea6218','gloss');
  const skin=kite?ceramic:pbr('#bdce08','gloss');
  const plasma=light(kite?'#779fff':'#ac6dff');
  const paint={
    hull:skin,amber:kite?orange:skin,dark:graphite,glass:pbr(kite?'#234260':'#25203b','glass'),
    cyan:plasma,white:light(kite?'#e4f4ff':'#eee3ff')
  };
  for(const m of Object.values(paint))curveMaterial(m);
  const batches=new Map();
  function add(mat,shape,x,y,z){
    const geo=shape.index?shape.toNonIndexed():shape;
    if(geo!==shape)shape.dispose();
    if(!batches.has(mat))batches.set(mat,[]);
    batches.get(mat).push(geo.translate(x,y,z));
  }
  const panel=(mat,x,y,z,w,h,d,r=.018,angle=0)=>
    add(mat,new RoundedBoxGeometry(w,h,d,1,r).rotateX(angle),x,y,z);
  const ring=(mat,x,y,z,r,t)=>add(mat,new T.TorusGeometry(r,t,6,26),x,y,z);
  const tube=(mat,x,y,z,r,d)=>add(mat,new T.CylinderGeometry(r,r,d,22).rotateX(Math.PI/2),x,y,z);
  function bar(mat,a,b,r){
    const p=new T.Vector3(...a),q=new T.Vector3(...b);
    const delta=q.clone().sub(p),length=delta.length(),mid=p.lerp(q,.5);
    const rotation=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
    add(mat,new T.CylinderGeometry(r,r,length,8).applyQuaternion(rotation),...mid.toArray());
  }
  // Solid stencil bars stay legible from the driving camera without a font
  // texture. Local +Z is the rear; roof marks read with the nose at the top.
  function registry(x,y,z,scale,roof){
    const strokes=[[-1,1,0],[-1,-1,0],[1,1,0],[1,-1,0],[0,2,1],[0,0,1],[0,-2,1]];
    for(const [digit,segments] of [(kite?'012346':'013456'),'23'].entries()){
      for(const n of segments){
        const [dx,dy,across]=strokes[n];
        const px=x+(dx+(digit?1:-1)*1.54)*scale;
        const w=scale*(across?1.75:.56),h=scale*(across?.56:1.81);
        if(roof)panel(graphite,px,y,z-dy*scale,w,.012,h,.002);
        else panel(graphite,px,y+dy*scale,z,w,h,.012,.002);
      }
    }
  }

  // Side guards and front bumper sit above the entire rolling tread.
  for(const side of sides){
    panel(graphite,side*1.043,1.115,.26,.262,.095,2.42);
    panel(kite?ceramic:orange,side*1.172,1.122,.26,.039,.075,2.29);
    panel(skin,side*.613,.813,-1.595,.358,.072,.132);
    panel(plasma,side*.6,.849,-1.665,.303,.025,.023,.006);
  }
  panel(skin,0,.848,1.573,.54,.246,.038);
  registry(-.027,.844,1.598,.042,false);

  if(kite){
    // Two strapped vessels inside matching ceramic saddles; the three rear
    // survey lenses use the same triangular arrangement as KITE's engines.
    for(const side of sides){
      const x=side*1.012;
      add(brass,new T.CapsuleGeometry(.166,1.39,6,18).rotateX(Math.PI/2),x,1.351,.527);
      for(const z of [-.102,.206,.837,1.153]){
        ring(steel,x,1.351,z,.169,.023);
        panel(graphite,x,1.205,z,.294,.116,.066);
      }
      panel(ceramic,x,1.476,.535,.315,.111,1.20,.046);
      panel(orange,x,1.538,.534,.097,.022,1.06);
      for(let n=0;n<5;n++)panel(graphite,side*1.17,1.465,.158+n*.101,.028,.054,.044,.006);
      bar(steel,[side*.783,1.166,-.72],[x,1.363,-.295],.037);
      bar(orange,[side*.755,1.825,.015],[x,1.513,.312],.039);
      tube(graphite,x,1.351,1.36,.117,.129);
      ring(steel,x,1.351,1.422,.101,.014);
      tube(plasma,x,1.351,1.428,.076,.021);
      // Raised rails frame the original solar cells and roof floodlight.
      bar(orange,[side*.698,1.931,-.963],[side*.698,2.052,-.82],.031);
      bar(orange,[side*.698,2.052,-.82],[side*.698,2.052,.036],.031);
      bar(orange,[side*.698,2.052,.036],[side*.698,1.925,.145],.031);
      panel(ceramic,side*.581,1.973,-1.003,.264,.163,.178);
      tube(paint.white,side*.581,1.972,-1.093,.06,.025);
    }
    panel(ceramic,0,2.052,-.41,.544,.071,.805,.032);
    registry(-.025,2.093,-.41,.084,true);
    for(const [x,y] of [[-.155,1.07],[.155,1.07],[0,1.256]]){
      tube(graphite,x,y,1.527,.103,.145);
      ring(steel,x,y,1.597,.083,.015);
      tube(plasma,x,y,1.598,.062,.015);
    }
  }else{
    // OFFSET carries the crew pod to port and a single large drive to
    // starboard. Both stay clear of the three removable sample canisters.
    panel(skin,-.317,2.053,-.436,.813,.185,1.089,.088);
    panel(graphite,-.317,2.055,-.974,.579,.076,.063,.019);
    registry(-.36,2.15,-.398,.101,true);
    for(let n=0;n<8;n++){
      panel(n===7?plasma:orange,.418,2.094,-.838+n*.117,.554,.131,.041,.008,-.37);
    }
    for(const z of [-.018,.467,.952]){
      add(ceramic,new T.SphereGeometry(.193,16,10),-.995,1.423,z);
      ring(steel,-.995,1.423,z,.193,.019);
      panel(graphite,-.995,1.242,z,.267,.159,.263);
    }
    panel(graphite,-1.168,1.408,.496,.047,.178,1.649);
    for(let i=0;i<10;i++)panel(orange,-1.198,1.441,-.204+i*.151,.062,.235,.061,.011,-.39);
    bar(skin,[-.802,1.168,-.702],[-1.037,1.63,-.176],.046);
    bar(skin,[-1.037,1.63,-.176],[-1.037,1.63,1.162],.046);
    bar(skin,[-1.037,1.63,1.162],[-.83,1.28,1.408],.046);
    const x=.986,y=1.486;
    tube(graphite,x,y,.81,.241,1.395);
    tube(skin,x,y,.776,.254,.994);
    for(const z of [.196,.34,1.199,1.341,1.479])ring(z===1.341?orange:steel,x,y,z,.254,.023);
    for(let n=0;n<6;n++)panel(graphite,1.227,y,.514+n*.103,.052,.154,.046,.01,-.35);
    panel(graphite,x,1.214,.793,.339,.147,1.195);
    panel(plasma,x,1.738,.756,.075,.029,.73);
    bar(steel,[.734,1.848,-.283],[x,1.676,.35],.042);
    tube(graphite,x,y,1.491,.245,.076);
    ring(plasma,x,y,1.532,.207,.023);
    tube(plasma,x,y,1.548,.068,.041);
    const blades=[];
    for(let i=0;i<9;i++)blades.push(new T.BoxGeometry(.041,.118,.037)
      .rotateY(.49).translate(0,.126,0).rotateZ(i*Math.PI*2/9));
    const rotor=new T.Mesh(mergeGeometries(blades),steel);
    blades.forEach(b=>b.dispose());
    rotor.name='impeller';rotor.position.set(x,y,1.544);root.add(rotor);
    panel(graphite,-.489,1.352,1.494,.548,.066,.076);
    panel(plasma,-.489,1.353,1.538,.483,.034,.018,.006);
  }
  for(const [material,pieces] of batches){
    const mesh=new T.Mesh(mergeGeometries(pieces),material);
    pieces.forEach(p=>p.dispose());
    mesh.castShadow=mesh.receiveShadow=!material.isMeshBasicMaterial;
    root.add(mesh);
  }
  // ContactGrid inspects individual meshes, including nested children.
  root.traverse(o=>{if(o.isMesh)o.userData.noContact=true;});
  curveObject(root);
  return {root,paint,beam:kite?0xdbeaff:0xeaddff};
}

export function fitRover(model,stock){
  if(globalThis.__sfLab?.demo!==true)return model;
  const parts=[],sets=new Map(),beam=model.beam.color.clone();
  for(const group of [model.body,...model.wheels.map(w=>w.roll)]){
    for(const mesh of group.children){
      const key=Object.keys(stock).find(k=>mesh.material===stock[k]);
      if(mesh.isMesh&&key)parts.push([mesh,key]);
    }
  }
  let current=-1,active;
  model.demoPose=(rover,dt)=>{
    const lab=globalThis.__sfLab;
    const ship=lab?.demo===true?0:-1;
    if(ship!==current){
      current=ship;
      active?.root.removeFromParent();
      if(ship!==-1&&!sets.has(ship)){
        if(!templates.has(ship))templates.set(ship,coachwork(ship));
        const template=templates.get(ship),root=template.root.clone();
        sets.set(ship,{...template,root,rotor:root.getObjectByName('impeller')});
      }
      active=sets.get(ship);
      for(const [mesh,key] of parts)mesh.material=active?.paint[key]??stock[key];
      model.beam.color.copy(beam);
      if(active){
        model.body.add(active.root);
        model.beam.color.setHex(active.beam);
      }
    }
    if(active?.rotor&&rover?.riding)active.rotor.rotation.z-=Math.abs(rover.speed)*dt*.86;
  };
  model.demoPose();
  return model;
}
