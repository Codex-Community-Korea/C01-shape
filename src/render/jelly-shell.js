import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The floor stays at local y=0. The crest trails the face (+Z) as the gel rises.
function droplet(){
  const g=new T.SphereGeometry(1,28,18),v=g.attributes.position;
  const colors=[],tint=new T.Color();
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),y=v.getY(i),z=v.getZ(i);
    const radius=1-.22*y-.09*y*y;
    v.setXYZ(i,.425*x*radius,.295+y*(y<0 ? .295 : .375),.401*z*radius-.064*y*y);
    const rim=.42+.58*(y+1)*.5;
    tint.setRGB(rim,Math.min(1,rim+.08),1).toArray(colors,3*i);
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  return g;
}

// One continuous web with a narrow ankle and three soft lobes along its lip.
function web(){
  const g=new T.SphereGeometry(1,20,10),v=g.attributes.position;
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),y=v.getY(i),z=v.getZ(i);
    const edge=Math.max(0,z),toes=Math.cos(3*Math.PI*x);
    v.setXYZ(i,.162*x*(1+.36*z),.055*y*(1-.42*z)+.009*edge*toes,
      .17*z+.029*edge*toes);
  }
  g.computeVertexNormals();
  return g;
}

// The iris and both catchlights close as one lid. Bake their colour so the
// glints remain visible in the shadow of the astronaut.
function lens(){
  const hull=new T.SphereGeometry(1,16,12);
  const rgb=[],v=hull.attributes.position,color=new T.Color();
  for(let i=0;i<v.count;i++){
    const band=T.MathUtils.smoothstep(-v.getY(i),.24,.84);
    color.setRGB(.003+.012*band,.007+.108*band,.021+.14*band).toArray(rgb,i*3);
  }
  hull.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  hull.scale(.079,.099,.058);
  function shine(r,x,y,z){
    const g=new T.SphereGeometry(r,10,6).scale(1,1,.52).translate(x,y,z);
    g.setAttribute('color',new T.BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(1),3));
    return g;
  }
  return mergeGeometries([hull,shine(.023,-.021,.034,.052),shine(.01,.022,-.017,.056)]);
}

function crystal(){
  const g=new T.OctahedronGeometry(1),v=g.attributes.position;
  for(let i=0;i<v.count;i++){
    const y=v.getY(i);
    v.setXYZ(i,.087*v.getX(i),.103+y*(y<0 ? .103 : .186),.067*v.getZ(i)-.054*y);
  }
  g.computeVertexNormals();
  return g;
}
let shapes;
function buildShapes(){
  const smile=new T.CatmullRomCurve3([
    new T.Vector3(-.045,.006,-.003),new T.Vector3(0,-.012,0),new T.Vector3(.045,.006,-.003)
  ]);
  return {shell:droplet(),foot:web(),eye:lens(),ear:crystal(),
    core:new T.IcosahedronGeometry(.074,1),smile:new T.TubeGeometry(smile,8,.008,6,false)};
}

// The movement controller leaves the surface at .15 and touches down at .80.
const poses=[[0,1,1],[.15,.75,1.15],[.32,1.2,.9],[.8,1.2,.9],[.92,.7,1.2],[1,1,1]];
const {lerp,smoothstep}=T.MathUtils;
export function createFieldJelly(hue){
  const group=new T.Group(),body=new T.Group();
  group.add(body);
  const model=shapes??=buildShapes();
  const gel=new T.Color().setHSL(hue,.76,.52);
  const frost=new T.Color().setHSL(hue,.68,.78);
  const skin=new T.MeshPhysicalMaterial({color:gel,vertexColors:true,emissive:gel,emissiveIntensity:.2,
    roughness:.16,clearcoat:.75,clearcoatRoughness:.17,transparent:true,opacity:.71,depthWrite:false});
  const gem=new T.MeshStandardMaterial({color:frost,emissive:gel,emissiveIntensity:.36,roughness:.22,flatShading:true});
  const fin=new T.MeshStandardMaterial({color:gel.clone().lerp(frost,.33),emissive:gel,emissiveIntensity:.24,roughness:.3});
  const ink=new T.MeshBasicMaterial({vertexColors:true});
  function add(shape,mat,x,y,z){
    const mesh=new T.Mesh(shape,mat);
    mesh.position.set(x,y,z);
    body.add(mesh);
    return mesh;
  }
  const shell=add(model.shell,skin,0,0,0);
  shell.castShadow=true;
  shell.renderOrder=1;
  const core=add(model.core,new T.MeshStandardMaterial({
    color:frost,emissive:gel,emissiveIntensity:1.4,flatShading:true,roughness:.23
  }),0,.147,.185);
  const mouth=add(model.smile,new T.MeshBasicMaterial({color:0x132033}),0,.285,.407);
  const sides=[-1,1].map(side=>{
    const eye=add(model.eye,ink,side*.148,.357,.346);
    eye.rotation.y=side*.31;
    const ear=add(model.ear,gem,side*.173,.512,-.059);
    const foot=add(model.foot,fin,side*.233,.061,.176);
    foot.rotation.y=side*.47;
    return {side,eye,ear,foot};
  });
  function update({t=0,hop=-1,joy=0,speed=0,alert=0,night=0,blink=false}={}){
    const breath=Math.sin(t*2.1),idle=1+.04*breath;
    let sy=idle,sxz=1/idle;
    if(hop>=0&&hop<=1){
      let i=1;
      while(hop>poses[i][0])i++;
      const [a,h0,w0]=poses[i-1],[b,h1,w1]=poses[i],u=smoothstep(hop,a,b);
      sy=lerp(a===0?idle:h0,b===1?idle:h1,u);
      sxz=lerp(a===0?1/idle:w0,b===1?1/idle:w1,u);
    }
    const bounce=Math.sin(joy*26)*joy*.35;
    body.scale.set(sxz*(1-.5*bounce),sy*(1+bounce),sxz*(1-.5*bounce));
    core.scale.setScalar(1+.055*breath+joy*.4);
    core.material.emissiveIntensity=1.4+.15*breath+.7*alert+1.6*joy+night*1.2;
    skin.emissiveIntensity=.2+night*.35+joy*.5;
    mouth.scale.set(1+.25*joy,1+joy-.55*alert,1);
    const air=Math.sin(Math.PI*T.MathUtils.clamp((hop-.15)/.65,0,1));
    const lift=.42*air+.095*joy*(1+Math.sin(t*17));
    const wide=1+.14*alert;
    for(const {side,eye,ear,foot} of sides){
      eye.scale.set(wide,blink ? .095 : wide-.26*joy,wide);
      ear.rotation.z=-side*(.51-.27*alert+.17*air+.08*Math.sin(t*3.1+side)*(.5+speed)+.38*bounce);
      ear.rotation.x=-.1-.25*air;
      foot.rotation.x=-lift;
      foot.position.y=.061+.08*lift;
    }
  }
  update();
  return {group,body,update};
}
