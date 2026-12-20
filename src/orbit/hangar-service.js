import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const bearing=.81
const black=0x0d131b,iron=0x263340,plate=0x384954,alloy=0x85939e
const paint=0xc16f28,amber=0xff9c44,ice=0xbfe9ff
const V=(...p)=>new T.Vector3(...p)

// Assemble each wall as a removable section so a reverse inspection view
// never has to look through a crane, a bulkhead or the adjacent workbench.
function section(bay){
 const group=new T.Group(),body=[],lamps=[],pipes=[]
 bay.add(group)
 const o=new T.Object3D()
 function bar(x,y,z,w,h,d,color,roll=0,gain=0){
  o.position.set(x,y,z);o.scale.set(w,h,d);o.rotation.z=roll;o.updateMatrix()
  const list=gain?lamps:body
  list.push([o.matrix.clone(),new T.Color(color).multiplyScalar(gain||1)])
 }
 function line(color,radius,points){
  const path=new T.CatmullRomCurve3(points.map(p=>V(...p)))
  const tube=new T.TubeGeometry(path,points.length*5,radius,8)
  const colors=[],c=new T.Color(color)
  for(let i=0;i<tube.attributes.position.count;i++)colors.push(c.r,c.g,c.b)
  tube.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  pipes.push(tube)
 }
 function finish(){
  for(const list of [body,lamps]){
   if(!list.length)continue
   const mat=list===body?new T.MeshStandardMaterial({metalness:.56,roughness:.59}):new T.MeshBasicMaterial()
   const m=new T.InstancedMesh(new T.BoxGeometry(),mat,list.length)
   list.forEach(([matrix,tint],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,tint)})
   group.add(m)
  }
  if(pipes.length){
   group.add(new T.Mesh(mergeGeometries(pipes),new T.MeshStandardMaterial({vertexColors:true,metalness:.48,roughness:.48})))
   for(const tube of pipes)tube.dispose()
  }
 }
 return {group,bar,line,finish}
}

function outside(bay,tex){
 const stars=new T.Mesh(new T.SphereGeometry(1800,64,36),new T.MeshBasicMaterial({
  map:tex('8k_stars_milky_way.jpg'),side:T.BackSide,fog:false,depthWrite:false,color:0xc6d5ef
 }))
 stars.rotation.set(.15,.81,.68);stars.renderOrder=-10;bay.add(stars)
 // Use the same Mars albedo as the flight scene, in the light of the bay.
 const mars=new T.Mesh(new T.SphereGeometry(25,112,72),new T.ShaderMaterial({
  uniforms:{surface:{value:tex('2k_mars.jpg')}},
  vertexShader:`varying vec2 st; varying vec3 n,v;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    n=normalMatrix*normal; v=-p.xyz; st=uv;
    gl_Position=projectionMatrix*p;
   }`,
  fragmentShader:`uniform sampler2D surface; varying vec2 st; varying vec3 n,v;
   void main(){
    vec3 N=normalize(n);
    float f=clamp(1.-dot(N,normalize(v)),0.,1.);
    float sun=smoothstep(-.34,.67,dot(N,normalize(vec3(-.56,.74,.33))));
    vec3 soil=texture2D(surface,st).rgb*vec3(1.32,.91,.78);
    vec3 edge=mix(vec3(1.,.31,.12),vec3(.6,.8,1.),f*f);
    gl_FragColor=vec4(soil*(.065+1.36*sun)+edge*pow(f,4.)*(.07+sun),1.);
   }`
 }))
 mars.position.set(8.6,-37,93);mars.rotation.set(.23,1.9,.38)
 bay.add(mars)
}

function platform(bay,raster,accent){
 const {bar,finish}=section(bay)
 const deck=-1.84
 const map=raster(1024,1024,c=>{
  c.fillStyle='#10161d';c.fillRect(0,0,1024,1024)
  for(let i=0;i<8;i++)for(let j=0;j<10;j++){
   const x=128*i,z=j*102
   c.fillStyle=['#253039','#202934','#25313b','#222d35'][(i*3+j*j)%4]
   c.fillRect(x+1,z+1,126,100)
   c.strokeStyle='#414c55';c.strokeRect(x+4,z+4,120,94)
   c.fillStyle='#10171d'
   for(const dx of [9,116])for(const dy of [9,90])c.fillRect(x+dx,z+dy,3,3)
   if((i+3*j)%5===0)for(let k=0;k<6;k++)c.fillRect(x+25+k*14,z+73,8,13)
  }
 })
 map.anisotropy=8
 const apron=new T.Mesh(new T.PlaneGeometry(24,25),new T.MeshStandardMaterial({map,metalness:.38,roughness:.71}))
 apron.rotation.x=-Math.PI/2;apron.position.set(0,deck,-2.6);bay.add(apron)
 // A single recessed turntable with four alignment shoes. Keep the area
 // under the nose quiet so the six very different silhouettes stay intact.
 for(const [r,w,y,color] of [[5.12,.033,-1.788,0x34414b],[5.33,.046,-1.778,0x080e15],[5.44,.026,-1.788,0x5e6770]]){
  const rim=new T.Mesh(new T.TorusGeometry(r,w,8,144),new T.MeshStandardMaterial({color,metalness:.6,roughness:.52}))
  rim.rotation.x=-Math.PI/2;rim.position.y=y;bay.add(rim)
 }
 for(const s of [-1,1]){
  for(const n of [-1,1]){
   bar(s*3.88,-1.788,n*3.94,1.28,.083,.56,black)
   bar(s*3.88,-1.738,n*3.94,.97,.03,.24,plate)
   bar(s*3.88,-1.714,n*3.94,.81,.012,.048,accent,0,1.95)
  }
  bar(s*5.87,-1.815,0,.045,.021,19,paint)
  for(let i=0;i<12;i++){
   const z=8.86-i*1.62
   bar(s*6.16,-1.804,z,.28,.046,1.57,black)
   bar(s*6.16,-1.77,z,.07,.028,1.12,i%3===0?ice:plate,0,i%3===0?1.3:0)
  }
  for(let i=0;i<4;i++){
   bar(s*2.82,-1.81,5.65+i*1.11,.19,.036,.88,black)
   bar(s*2.82,-1.784,5.65+i*1.11,.078,.02,.61,amber,0,1.75)
  }
 }
 finish()
}

function airlock(bay,code,raster){
 const {group,bar,line,finish}=section(bay)
 for(const s of [-1,1]){
  bar(s*9.54,2.6,10.1,5.8,10,1.03,black)
  bar(s*8.91,2.1,9.46,3.78,8.1,.74,iron)
  bar(s*6.89,1.37,9.27,.52,6.84,1.38,plate)
  bar(s*6.56,1.33,8.95,.16,6.43,.52,black)
  bar(s*6.56,.06,8.63,.068,2.62,.054,ice,0,2.1)
  bar(s*5.76,2.13,9.11,3.1,1.13,1.02,iron,-s*.76)
  bar(s*5.63,1.88,8.55,2.32,.092,.17,amber,-s*.76,1.85)
  for(let i=0;i<7;i++)bar(s*6.99,-1.31+i*.36,8.54,.62,.13,.068,paint,-s*.48)
  for(let i=0;i<3;i++){
   const x=s*(9.58+.31*i)
   line(i===1?paint:alloy,.096,[[x,-1.67,8.63],[x,1.45,8.63],[x,2.18+i*.28,8.63],[x+s,2.39+i*.28,8.63],[s*12,2.39+i*.28,8.63]])
  }
 }
 bar(0,5.95,9.6,22,5.5,1.5,iron)
 bar(0,2.99,8.65,10.3,.72,1.47,black)
 for(let i=-3;i<=3;i++){
  bar(i*1.49,2.65,8.06,1.4,.23,.36,plate)
  bar(i*1.49,2.61,7.86,1.16,.088,.098,ice,0,2.1)
 }
 bar(0,-1.82,9.21,13,.26,.54,plate)
 bar(0,-1.67,9.12,13,.038,.068,amber,0,1.33)
 // Number the berth with the selected ship's registry, including leading zeroes.
 const sign=raster(512,512,c=>{
  c.fillStyle='#12202c';c.fillRect(0,0,512,512)
  c.textAlign='center';c.fillStyle='#f2aa53';c.font='bold 70px monospace';c.fillText('DOCK',256,98)
  c.fillStyle='#d3e3e8';c.font='353px grid';c.fillText(code.slice(-2),256,418,445)
  c.fillStyle='#f2aa53';c.fillRect(55,454,402,14)
 })
 const plaque=new T.Mesh(new T.PlaneGeometry(2.13,2.44),new T.MeshBasicMaterial({map:sign}))
 plaque.position.set(8.35,.53,8.96);plaque.rotation.y=Math.PI;group.add(plaque)
 finish();return group
}

function serviceWall(bay,s){
 const {group,bar,line,finish}=section(bay)
 const x=(n)=>n*s
 bar(x(11.74),2,-2.2,.52,10.2,25,black)
 for(let j=0;j<6;j++){
  const z=7.44-j*4
  bar(x(11.3),2.6,z,.71,8.5,3.75,iron)
  bar(x(10.86),1.31,z,.38,5.34,3.28,black)
  bar(x(10.44),.01,z,.49,.15,3.26,plate)
  bar(x(10.21),1.65,z+1.63,.81,7.47,.48,plate)
  bar(x(9.82),1.57,z+1.63,.17,4.75,.18,black)
  bar(x(9.71),1.55,z+1.63,.06,1.58,.096,ice,0,2.35)
  bar(x(9.52),3.88,z,4.6,.48,.8,iron,-s*.35)
  bar(x(8.23),4.02,z,.18,.18,2.97,ice,0,2.75)
 }
 for(let k=0;k<3;k++){
  const y=.72+.36*k
  line(k===0?paint:plate,.122,[[x(10.06),-1.75,7-k*.34],[x(10.06),y,6-k*.34],[x(10.06),y,4],[x(10.06),y,-11.6]])
 }
 // Low rolling lift with a grated top, guard rail and an articulated jack.
 const a=s>0?2.9:5.23
 bar(x(7.62),-1.65,a,2.18,.26,3.6,black)
 bar(x(7.62),-.84,a,2.19,.19,3.71,paint)
 for(let k=0;k<14;k++)bar(x(7.62),-.72,a-1.67+k*.255,2.1,.074,.19,k%3?iron:plate)
 for(let k=0;k<7;k++)bar(x(6.77+.27*k),-.84,a-1.86,.115,.189,.015,black,-.48)
 for(const z of [a-1.61,a+1.61]){
  bar(x(6.51),-.838,z,.04,.074,.31,ice,0,1.75)
  bar(x(7.59),-.675,z,.2,.021,.086,alloy)
 }
 for(const end of [-1,1]){
  const z=a+1.42*end
  for(const tilt of [-1,1])bar(x(7.62),-1.22,z,1.74,.156,.15,plate,tilt*.389)
  bar(x(8.53),-.31,z,.071,.96,.071,paint)
 }
 bar(x(8.53),.17,a,.084,.076,2.91,paint)
 bar(x(8.53),-.24,a,.055,.052,2.9,alloy)
 // A stocked trolley, recessed drawers, task screen and looped umbilicals.
 const b=s>0?-1.3:-.68
 bar(x(7.48),-1.26,b,1.11,1.1,1.88,iron)
 bar(x(7.48),-.665,b,1.21,.115,2.03,alloy)
 bar(x(7.92),-.31,b,.09,.66,1.87,black)
 bar(x(7.83),-.25,b-.22,.043,.4,.81,0x184360,0,1.12)
 for(let i=0;i<7;i++){
  const h=.076+.102*(1+Math.sin(i*3.82))
  bar(x(7.799),-.41+h*.5,b-.51+i*.094,.024,h,.047,ice,0,.82)
 }
 bar(x(7.36),-.576,b-.47,.52,.066,.62,black)
 for(let k=0;k<4;k++)bar(x(7.18+.12*k),-.537,b-.47,.07,.019,.48,k===3?paint:plate)
 bar(x(7.33),-.51,b+.46,.6,.21,.61,iron)
 bar(x(7.27),-.37,b+.46,.45,.083,.35,paint)
 bar(x(9.45),-1.43,b-2.17,1.08,.8,1.54,plate)
 for(let k=0;k<4;k++){
  bar(x(6.91),-1.56+k*.221,b,.074,.19,1.68,k===3?paint:plate)
  bar(x(6.855),-1.53+k*.221,b,.039,.029,.71,alloy)
 }
 for(let k=0;k<2;k++){
  line(k?paint:black,k?.034:.059,[[x(7.17),-.52,b+.3+k*.18],[x(6.65),-.7,b+.61+k*.18],[x(6.49),-1.58,b+.84],
   [x(6.01),-1.73,b+.54-k*.29],[x(5.25),-1.72,b-.14-k*.31],[x(4.94-k*.23),-1.71,b-1.4],[x(6.52),-1.72,b-2.13-k*.28],[x(9.2),-1.37,b-2.17]])
  line(black,.079,[[x(8.89),3.97,a+k],[x(8.72),1.35,a+k],[x(9.06),.69,a+1.44+k],[x(9.1),2.75,a+2+k]])
 }
 finish();return group
}

export function serviceHangar(scene,accent,raster,code,tex){
 const bay=new T.Group();bay.rotation.y=bearing;scene.add(bay)
 outside(bay,tex)
 platform(bay,raster,accent)
 const gate=airlock(bay,code,raster)
 const port=serviceWall(bay,1),starboard=serviceWall(bay,-1)
 const back=section(bay)
 back.bar(0,2.5,-14.2,24,11,.9,black)
 for(let j=-4;j<=4;j++){
  back.bar(j*2.61,1.6,-13.62,2.46,6.18,.25,iron)
  back.bar(j*2.61,1.1,-13.42,2.12,4.18,.24,black)
  back.bar(j*2.61,.01,-13.27,1.76,.11,.064,j%3?plate:amber,0,j%3?0:1.72)
  back.bar(j*2.61,3.49,-13.21,1.99,.2,.12,ice,0,2.1)
 }
 back.finish()
 // The turntable camera and hovering ship are separate from this fixed set.
 // Only section visibility changes, even in the reflection pass.
 bay.updateWorldMatrix(true,true)
 bay.traverse(o=>{o.matrixAutoUpdate=false;o.matrixWorldAutoUpdate=false})
 const local=V()
 scene.onBeforeRender=(_renderer,_scene,camera)=>{
  bay.worldToLocal(local.copy(camera.position))
  gate.visible=local.z<8.3
  port.visible=local.x<6.2
  starboard.visible=local.x>-6.2
  back.group.visible=local.z>-13
 }
 scene.fog=new T.FogExp2(0x060e19,.023)
}
