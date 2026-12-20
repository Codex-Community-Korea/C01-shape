import * as T from 'three'
import {section} from './circuits.mjs'

// A repeatable field of broken cells and two frequencies of turbulence.
// Packed once for all courses. Mips keep fissures quiet at grazing angles.
let strata
function fields(){
 if(strata)return strata
 const n=512,pixels=new Uint8Array(n*n*4)
 const wrap=(a,n)=>(a+n)%n
 const hash=(i,j,n)=>{
  let x=Math.imul(wrap(i,n),1597334677)^Math.imul(wrap(j,n),3812015801)
  x=Math.imul(x^(x>>>16),2246822519)
  return ((x^(x>>>13))>>>0)/4294967296
 }
 const curve=x=>x*x*(3-2*x)
 const noise=(x,y,n)=>{
  const i=Math.floor(x),j=Math.floor(y),u=curve(x-i),v=curve(y-j)
  return (hash(i,j,n)*(1-u)+hash(i+1,j,n)*u)*(1-v)+(hash(i,j+1,n)*(1-u)+hash(i+1,j+1,n)*u)*v
 }
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const index=(y*n+x)*4,u=x/n,v=y/n
  let a=0,b=0
  for(let f=4;f<=256;f*=2){
   a+=noise(u*f,v*f,f)*2/f
   b+=noise(v*f+6,u*f+2,f)*Math.sqrt(4/f)*.32
  }
  const px=u*11+.82*b,py=v*11+.68*a
  let first=10,second=10
  for(let j=Math.floor(py)-1;j<=Math.floor(py)+1;j++)for(let i=Math.floor(px)-1;i<=Math.floor(px)+1;i++){
   const dx=px-i-.14-hash(i,j,11)*.72,dy=py-j-.14-hash(j+8,i+3,11)*.72,d=dx*dx+dy*dy
   if(d<first){second=first;first=d}else if(d<second)second=d
  }
  pixels[index]=a*255;pixels[index+1]=b*255
  pixels[index+2]=Math.min(255,255*(Math.sqrt(second)-Math.sqrt(first)))
  pixels[index+3]=Math.min(255,255*Math.sqrt(first))
 }
 strata=new T.DataTexture(pixels,n,n)
 strata.wrapS=strata.wrapT=T.RepeatWrapping;strata.magFilter=T.LinearFilter
 strata.minFilter=T.LinearMipMapLinearFilter;strata.generateMipmaps=true;strata.needsUpdate=true
 return strata
}
const common=`
 vec2 rockUV=vMapUv;
 vec4 large=texture2D(rockField,rockUV*vec2(.39,.5));
 vec4 detail=texture2D(rockField,rockUV*vec2(1.35,1.3333333)+large.rg*.097);
 float vein=1.-smoothstep(.0,.061,large.b+.021*detail.g);
 float fissure=1.-smoothstep(.004,.046,detail.b);
`
const glacier=`
 float blue=smoothstep(.12,.84,large.g*.74+detail.r*.41);
 float stress=vein*(.28+.86*detail.r)+.37*fissure*large.r;
 float inclusion=pow(detail.a,6.)*.23;
 vec3 tint=mix(vec3(.004,.024,.087),vec3(.146,.58,.68),blue*blue);
 diffuseColor.rgb=tint*(.72+detail.g*.55)+stress*vec3(.18,.48,.62)+inclusion;
 float run=sin(stratum.z*.016+stratum.x*.012+large.r*2.);
 float skylight=smoothstep(.25,1.,run)*smoothstep(.12,.8,large.r);
 totalEmissiveRadiance=vec3(.007,.28,.49)*(.08+skylight*1.8+stress*.55)*(.34+blue);
`
const sediment=`
 float layer=stratum.y+stratum.z*.037+sin(stratum.x*.041+stratum.z*.015)*5.+large.g*8.+detail.g*1.89;
 float strataBand=.47+.3*sin(layer*.43)+.16*sin(layer*1.48)+.07*sin(layer*4.1);
 float steppe=smoothstep(.36,.63,strataBand);
 vec3 stone=mix(vec3(.36,.103,.047),vec3(1.33,.59,.252),steppe*.39+large.r*.61);
 diffuseColor.rgb=texture2D(map,rockUV*1.78).rgb*stone*(.84+detail.g*.48)*(1.-vein*.48);
 diffuseColor.rgb+=vec3(.021,.009,.005)*strataBand;
 totalEmissiveRadiance=diffuseColor.rgb*.085;
`
const basalt=`
 float seam=vein*pow(large.g,3.)+.19*fissure*detail.g;
 diffuseColor.rgb*=vec3(.32,.36,.44)*(.32+1.52*large.r);
 totalEmissiveRadiance=vec3(1.,.067,.004)*seam*1.6+vec3(.007,.002,.003);
`
const molten=`
 vec2 drift=vec2(.0017,-.0043)*geoTime;
 vec4 flow=texture2D(rockField,rockUV*1.41+drift+large.rg*.08);
 float lava=1.-smoothstep(.025,.173,large.b+.33*(flow.g-.5)+.24*(detail.r-.43));
 lava=max(lava,.52*(1.-smoothstep(.0,.14,flow.b)));
 lava*=.58+flow.g*.74+.26*sin(large.r*18.+geoTime*.7);
 float hot=smoothstep(.49,1.,lava);
 diffuseColor.rgb=vec3(.029,.017,.019)*detail.r;
 totalEmissiveRadiance=vec3(3.4,.135,.004)*lava*lava+vec3(3.7,1.24,.089)*hot*hot;
`
const sand=`
 float ripple=sin(stratum.z*2.17+large.r*15.+detail.r*4.);
 float dune=smoothstep(.21,.61,large.g+detail.g*.12);
 diffuseColor.rgb=mix(diffuseColor.rgb*.46,vec3(.39,.143,.057)*(.84+detail.g*.36+ripple*.065),dune);
 totalEmissiveRadiance=diffuseColor.rgb*.078;
`
export function geological(material,g,type){
 const clock={value:0}
 g.animate.push(()=>clock.value=g.time)
 material.customProgramCacheKey=()=>type
 material.onBeforeCompile=shader=>{
  shader.uniforms.rockField={value:fields()}
  shader.uniforms.geoTime=clock
  shader.vertexShader='varying vec3 stratum;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstratum=position;')
  shader.fragmentShader='varying vec3 stratum;uniform sampler2D rockField;uniform float geoTime;\n'+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n'+common+({glacier,sediment,basalt,molten,sand})[type])
 }
 return material
}

// Thin strata outcrops and talus sit against the existing curved collider.
// This random stream must never shift a hazard, traffic or gate seed.
export function outcrops(scene,g,tex,wall){
 const fire=g.route===7
 let seed=g.route*811
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const rock=new T.DodecahedronGeometry(1,0)
 const m=new T.MeshStandardMaterial({map:tex('diff.jpg'),roughness:.93,flatShading:true})
 const count=fire?2200:3600,inst=new T.InstancedMesh(rock,m,count),o=new T.Object3D()
 for(let i=0;i<count;i++){
  const z=rand()*5720,p=section(g,z),side=i%2?1:-1
  const floor=i%3===0,span=2+rand()**2*10
  if(floor){
   const offset=(rand()-.5)*1.97*p.w
   o.position.set(p.x+offset,p.y-p.h-.65+1.1*Math.sin(z*.092+(.5+offset/2200)*92),-z)
   o.scale.set(span*.51,span*.2,span*.43)
  }else{
   // Anchor at exact wall vertices, including recessed high ledges.
   const snap=Math.round((z+280)*730/6000)*6000/730-280
   const point=wall(side,snap,(2+Math.floor(rand()*56))/68)
   o.position.fromArray(point);o.position.x+=side*span*.47
   o.scale.set(span*.86,fire?span*1.94:span*.36,span*(fire?1:1.64))
  }
  o.rotation.set(rand()*.24,rand()*.68,rand()*.25)
  o.updateMatrix();inst.setMatrixAt(i,o.matrix)
  inst.setColorAt(i,new T.Color(fire?0x4b3845:0xc57951).multiplyScalar(.48+rand()*.7))
 }
 scene.add(inst)
}
