import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Profiles run from the service hatch to the visor. Rounded shoulders leave a
// broad forehead and a narrower chin without a seam across the ceramic shell.
function cowl(sections) {
  const xyz=[],tri=[],n=32;
  const round=v=>Math.sign(v)*Math.abs(v)**.72;
  for(const [z,w,h,cy] of sections){
    const first=xyz.length/3;
    for(let i=0;i<n;i++){
      const a=i*2*Math.PI/n,s=round(Math.sin(a));
      xyz.push(w*round(Math.cos(a))*(1+.065*s),cy+h*s,z);
      const p=first+i,q=first+(i+1)%n;
      if(first)tri.push(p-n,q-n,p,q-n,q,p);
    }
  }
  const last=xyz.length/3-n;
  for(let i=1;i<n-1;i++)tri.push(0,i+1,i,last,last+i,last+i+1);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setIndex(tri);
  geometry.computeVertexNormals();
  return geometry;
}

// Batch painted pieces on the same moving joint, never the whole character.
function paint(parts) {
  // Each piece is built for this joint. Keep its indices and hard edges
  // through the merge so adjacent triangles can reuse painted vertices.
  return mergeGeometries(parts.map(([geo,color,x=0,y=0,z=0,tilt=0])=>{
    geo.deleteAttribute('uv');
    geo.rotateZ(tilt).translate(x,y,z);
    const rgb=new Float32Array(geo.attributes.position.count*3),c=new T.Color(color);
    for(let i=0;i<rgb.length;i+=3)c.toArray(rgb,i);
    geo.setAttribute('color',new T.BufferAttribute(rgb,3));
    return geo;
  }));
}
const ceramic=0xf5f5eb,orange=0xff7420,graphite=0x253444,rubber=0x111b29;
const lathe=points=>new T.LatheGeometry(points.map(([x,y])=>new T.Vector2(x,y)),16);
function buildParts(){
  const hull=paint([
    [cowl([[-.224,.078,.067,.005],[-.207,.14,.12,.01],[-.154,.201,.171,.012],
      [-.064,.241,.198,.011],[.032,.25,.203,.01],[.108,.239,.187,.008],
      [.145,.222,.168,.005],[.155,.197,.143,.004]]),ceramic],
    [cowl([[.148,.22,.162,.006],[.166,.219,.161,.006],[.182,.203,.146,.006]]),graphite],
    [cowl([[-.232,.082,.074,.007],[-.217,.106,.093,.007]]),graphite],
    [cowl([[-.235,.048,.043,.007],[-.231,.049,.044,.007]]),orange],
    [new T.CylinderGeometry(.044,.052,.044,12),graphite,-.076,.194,-.035],
    [new T.CylinderGeometry(.03,.032,.019,12),orange,-.076,.22,-.035],
    [new T.BoxGeometry(.095,.026,.038),orange,0,-.153,.143],
    ...[-1,1].map(side=>[new T.BoxGeometry(.11,.09,.105),graphite,side*.236,-.018,-.05])
  ]);
  const mask=cowl([[.172,.206,.152,.007],[.19,.202,.148,.007],
    [.214,.18,.13,.007],[.23,.137,.1,.008],[.24,.072,.054,.008],[.243,.017,.014,.008]]);
  const pod=paint([
    [lathe([[.045,-.165],[.062,-.153],[.067,-.12],[.072,-.091]]),rubber],
    [lathe([[.066,-.125],[.07,-.122],[.072,-.1],[.075,-.097]]),orange],
    [lathe([[.072,-.101],[.081,-.074],[.086,.021],[.078,.054],[.067,.069]]),ceramic],
    [lathe([[.067,.068],[.066,.085],[.047,.108],[0,.119]]),orange],
    [new T.CylinderGeometry(.025,.025,.007,12).rotateX(Math.PI/2),graphite,0,.002,.085],
    [new T.BoxGeometry(.043,.013,.01),orange,0,-.051,.079]
  ]);
  const mast=paint([
    [new T.CylinderGeometry(.012,.016,.117,10),graphite,0,.052],
    [new T.CylinderGeometry(.023,.017,.037,10),ceramic,0,.109],
    [new T.CapsuleGeometry(.019,.04,3,10),orange,.013,.14,0,-.85]
  ]);
  return {hull,mask,pod,mast,eye:new T.CapsuleGeometry(.024,.053,4,12),
    lamp:new T.SphereGeometry(.015,12,8),jet:lathe([[0,-.063],[.022,-.051],[.041,-.016],[.043,0]]),
    voice:new T.CapsuleGeometry(.006,.035,3,8).rotateZ(Math.PI/2)};
}
let parts;
export function createFieldLumi(){
  const group=new T.Group(),head=new T.Group();
  group.add(head);
  const model=parts??=buildParts();
  const enamel=new T.MeshStandardMaterial({vertexColors:true,metalness:.12,roughness:.32});
  const glass=new T.MeshPhysicalMaterial({color:0x061525,roughness:.19,clearcoat:1,clearcoatRoughness:.12});
  const signal=new T.MeshStandardMaterial({color:0x102831,emissive:0x40ffe8,emissiveIntensity:2.1});
  const exhaust=new T.MeshBasicMaterial({color:0x78f8ff});
  function add(parent,shape,mat,x=0,y=0,z=0){
    const mesh=new T.Mesh(shape,mat);
    mesh.position.set(x,y,z);
    mesh.castShadow=mesh.receiveShadow=mat===enamel||mat===glass;
    parent.add(mesh);
    return mesh;
  }
  const hull=add(head,model.hull,enamel);
  const mask=add(head,model.mask,glass);
  const antenna=add(head,model.mast,enamel,-.076,.227,-.035);
  const lamp=add(antenna,model.lamp,signal,.033,.158,0);
  // These local transforms stay fixed as the head and antenna move.
  for(const mesh of [hull,mask,lamp]){
    mesh.updateMatrix();
    mesh.matrixAutoUpdate=false;
  }
  const voice=add(head,model.voice,signal,0,-.063,.241);
  const sides=[-1,1].map(side=>{
    const pod=add(head,model.pod,enamel,side*.287,-.015,-.05);
    const plume=add(pod,model.jet,exhaust,0,-.161,0);
    const eye=add(head,model.eye,signal,side*.084,.023,.235);
    eye.rotation.y=side*.17;
    eye.scale.z=.52;
    return {side,pod,plume,eye};
  });
  let attention=0,speech=0;
  function anim(dt,{t=0,talking=false,alert=false,blink}={}){
    const blend=1-Math.exp(-dt*13);
    attention+=((alert?1:0)-attention)*blend;
    speech+=((talking?1:0)-speech)*blend;
    const syllable=(.5+.5*Math.sin(t*20))*speech;
    const shut=blink??(Math.sin(t*.9)>.985);
    signal.emissive.setHex(alert?0xff3248:talking?0x9effea:0x40ffe8);
    signal.emissiveIntensity=1.85+.9*syllable+.36*attention;
    head.rotation.x=.045*Math.sin(t*2.2)-.08*attention+.074*syllable;
    antenna.rotation.x=-.45+.39*attention+.08*Math.sin(t*2.8);
    antenna.rotation.z=.48-.39*attention-.2*speech+.04*Math.sin(t*4);
    voice.scale.set(.72+syllable,.6+2.2*syllable,1);
    for(const {side,pod,plume,eye} of sides){
      pod.rotation.z=side*(.072+.115*attention+.035*Math.sin(t*3+side));
      plume.scale.y=.66+.18*Math.sin(t*17+side)+.24*attention;
      eye.scale.y=shut ? .11 : 1+.18*attention-.11*syllable;
      eye.rotation.z=side*(.06-.27*attention);
    }
  }
  anim(0);
  return {group,anim};
}
