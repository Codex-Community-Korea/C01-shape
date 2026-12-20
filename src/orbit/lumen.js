// Lumen | modular nighttime city. All tower dimensions are in flight metres.
import * as T from 'three'
import {section} from './circuits.mjs'
const {sin,cos,PI,abs,max,min}=Math, tau=2*PI
const colour=(hex,gain=1)=>new T.Color(hex).multiplyScalar(gain)
const steel=colour(0x364058),shadow=colour(0x13172a),titanium=colour(0x627387)
const warm=colour(0xff8b32,3.5),blue=colour(0x53dcff,4),rose=colour(0xff316f,4),white=colour(0xc8edff,4),red=colour(0xff391c,8)
const districts=[[blue,white,warm],[rose,blue,rose],[warm,white,warm],[blue,white,blue]]

// A repeating sheet of individually furnished rooms, addressed at a constant
// scale on the sides of rectangular, chamfered and curved buildings.
function windows(raster,rand){
 const map=raster(1024,2048,c=>{
  c.fillStyle='#121a30';c.fillRect(0,0,1024,2048)
  for(let j=0;j<128;j++){
   const y=j*16
   c.fillStyle=j%7?'#283444':'#020914';c.fillRect(0,y,1024,2)
   if(j%7===0)continue
   const on=rand(),warm=rand()<.35
   for(let i=0;i<64;i++){
    const x=i*16,lit=rand()<(on>.82?.8:on>.35?.28:.04)
    c.fillStyle=lit?(warm?'#ffca87':'#b6defa'):'#435674'
    c.globalAlpha=lit?.34+rand()*.66:rand()*.61
    c.fillRect(x+1,y+3,14,10)
    c.globalAlpha*=.65;c.fillStyle=lit?'#fffcf2':'#92afd1';c.fillRect(x+1,y+3,14,2)
    c.fillStyle='#081125';c.fillRect(x+1,y+9,14,4);c.fillRect(x+8,y+3,1,10)
    if(lit)c.fillRect(x+2,y+5,rand()*10,8)
    c.globalAlpha=1
   }
  }
 })
 map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4
 const mat=new T.MeshBasicMaterial({map,vertexColors:true})
 mat.onBeforeCompile=s=>{
  s.vertexShader='varying vec3 vp,vn;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvp=position;vn=normal;')
  s.fragmentShader='varying vec3 vp,vn;\n'+s.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   vec3 ray=normalize(vp-cameraPosition);
   vec3 r=reflect(ray,vn);
   vec2 st=vec2(atan(r.z,r.x)*.97,r.y*.48);
   vec3 mirror=texture2D(map,st).rgb;
   float fres=pow(max(0.,1.-abs(dot(ray,vn))),3.);
   ${roomShader}
   float base=smoothstep(-200.,115.,vp.y);
   diffuseColor.rgb=diffuseColor.rgb*(.96+.59*base)+(.13+.48*fres)*mirror;
   diffuseColor.rgb+=vec3(.028,.074,.15)*(fres+max(0.,r.y))*base;
   diffuseColor.rgb+=vec3(.19,.045,.12)*(1.-smoothstep(-217.,-38.,vp.y));
  `)
 }
 return mat
}
function skin(scene,mat){
 const vertices=[],uv=[],colors=[],indices=[],normals=[]
 return {
  wall(x,y,z,w,h,d,type,tint,offset){
   const ring=[]
   if(type===1)for(let i=0;i<18;i++)ring.push([w*.5*cos(tau*i/18),d*.5*sin(tau*i/18)])
   else{
    const a=type===2?.20:.406
    for(const s of [-1,1])ring.push([a*w*s,.5*d*s],[-a*w*s,.5*d*s],[-.5*w*s,a*d*s],[-.5*w*s,-a*d*s])
   }
   let u=offset
   for(let j=0;j<ring.length;j++){
    const [ax,az]=ring[j],[bx,bz]=ring[(j+1)%ring.length],i=vertices.length/3
    const len=Math.hypot(bx-ax,bz-az),du=len/195
    vertices.push(x+ax,y,z+az,x+ax,y+h,z+az,x+bx,y+h,z+bz,x+bx,y,z+bz)
    uv.push(u,0,u,h/467,u+du,h/467,u+du,0);u+=du
    for(let n=0;n<4;n++){
     normals.push((bz-az)/len,0,(ax-bx)/len)
     colors.push(tint.r,tint.g,tint.b)
    }
    indices.push(i,i+1,i+2,i,i+2,i+3)
   }
  },
  finish(){
   const geo=new T.BufferGeometry()
   for(const [k,a,n] of [['position',vertices,3],['normal',normals,3],['uv',uv,2],['color',colors,3]])geo.setAttribute(k,new T.Float32BufferAttribute(a,n))
   geo.setIndex(indices);scene.add(new T.Mesh(geo,mat))
  }
 }
}
function parts(scene,geo,mat){
 const obj=new T.Object3D(),items=[]
 return {
  put(c,x,y,z,w,h,d,angle=0){
   obj.position.set(x,y,z);obj.scale.set(w,h,d);obj.rotation.z=angle;obj.updateMatrix()
   items.push([obj.matrix.clone(),c])
  },
  finish(){
   if(!items.length)return
   const mesh=new T.InstancedMesh(geo,mat,items.length)
   items.forEach(([mx,c],i)=>{mesh.setMatrixAt(i,mx);mesh.setColorAt(i,c)})
   scene.add(mesh)
  }
 }
}
function posters(scene,raster){
 const titles=['LUMEN','AETHER','NOVA','ORBIT']
 const mat=titles.map((name,i)=>{
  const map=raster(384,768,c=>{
   c.fillStyle='#080f22';c.fillRect(0,0,384,768)
   const color=['#69e1ff','#ff3270','#ff9a51','#68ffce'][i]
   const polar=c.createLinearGradient(-140,-140,140,140)
   polar.addColorStop(0,'#191841');polar.addColorStop(.55,color);polar.addColorStop(1,'#170f39')
   c.save();c.translate(192,345)
   for(let n=0;n<50;n++){
    c.strokeStyle=polar;c.lineWidth=4;c.rotate(.085+i*.015)
    c.beginPath()
    if(i===1){
     const r=204-n*2.6
     c.moveTo(0,-r);c.lineTo(r*.86,r*.5);c.lineTo(-r*.86,r*.5);c.closePath()
    }else if(i===2){
     const r=160-n*1.8;c.rect(-r,-r,2*r,2*r)
    }else c.ellipse(i===3?94:0,0,211-n*1.2,38+n*2,0,0,tau)
    c.stroke()
   }
   c.restore()
   c.fillStyle='#fcfaff';c.textAlign='center';c.font='bold italic 68px sans-serif'
   c.fillText(name,192,633)
   c.fillStyle=color;c.font='bold 24px monospace';c.fillText('S E C T O R   0'+(i+1),192,82)
   c.fillRect(44,672,296,4)
   for(let y=0;y<768;y+=4){c.fillStyle='#04082065';c.fillRect(0,y,384,1)}
  })
  map.anisotropy=4
  return parts(scene,new T.BoxGeometry(),new T.MeshBasicMaterial({map,color:colour(0xffffff,2.65)}))
 })
 return mat
}
export function city(scene,g,rand,raster,glow){
 airLanes(scene,g)
 const facade=windows(raster,rand),metal=new T.MeshBasicMaterial(),panels=posters(scene,raster)
 const cube=new T.BoxGeometry(),round=new T.CylinderGeometry(.5,.5,1,18)
 const bounds=(x,y,z,w,h,d)=>g.blocks.push({x,y,z,w:w*.5,h:h*.5,d:d*.5})
 const cars=[]
 let lastPoster=-5
 for(let chunk=-1;chunk<7;chunk++){
  const wall=skin(scene,facade),boxes=parts(scene,cube,metal),drums=parts(scene,round,metal)
  const box=boxes.put,disk=drums.put
  for(let i=max(chunk*10,-4);i<(chunk+1)*10;i++)for(const side of [-1,1])for(let row=0;row<4;row++){
   const k=min(3,Math.floor(max(0,i)/16))
   const z=i*86+rand()*8,p=section(g,z)
   let type=Math.floor(rand()*5)
   if(!row&&i%12===8&&side===1)type=0
   const slab=type===1?disk:box
   const w=40+rand()*41,d=46+rand()*30
   const x=p.x+side*(p.w+w/2+row*125+rand()*(row?44:18))
   const l=-(z+side*8)
   const base=p.y-p.h-72
   const h=max(!row&&type===0?310:0,164+rand()*282+row*46)
   const roomTint=colour([0xf4f7ff,0xffd6ed,0xffdaaa,0xbbfff5][k])
   const accent=districts[k][Math.floor(rand()*3)]
   const tint=colour([0xbad8ff,0xffc185,0x8dbfe1,0xf2edff,0xb4adee][type],.76+rand()*.78)
   tint.multiply(roomTint)
   const levels=type===3?4:type===2?2:1
   let y=base,width=w,depth=d
   for(let level=0;level<levels;level++){
    const height=level===0?(levels===1?h:h*.62):h*.38/(levels-1)
    wall.wall(x,y,l,width,height,depth,type,tint,rand())
    bounds(x,y+height*.5,l,width,height,depth)
    y+=height
    slab(steel,x,y-1,l,width+1.7,2.2,depth+1.7)
    slab(accent,x,y+.2,l,width+1,.62,depth+1)
    slab(shadow,x,y+.69,l,width+1.4,.44,depth+1.4)
    if(level<levels-1){width*=.8;depth*=.84}
   }
   slab(shadow,x,y+4,l,width*.69,8,depth*.74)
   if(!row&&type===2){
    // A tiered crown with radial outriggers, visible above the neighbouring roofs.
    disk(steel,x,y+26,l,11,50,11)
    for(let s=0;s<3;s++){
     const size=(1-s*.24)*width
     disk(titanium,x,y+13+s*13,l,size,4,size)
     disk(accent,x,y+15.5+s*13,l,size*1.02,1,size*1.02)
     disk(shadow,x,y+17.5+s*13,l,size*.94,3,size*.94)
    }
    bounds(x,y+26,l,width*.8,50,width*.8)
   }
   if(row>1)continue
   if(type===1){
    for(let a=0;a<7;a++){
     disk(steel,x,base+h*(a+.5)/7,l,w+3,3.6,d+3)
     disk(a%2?accent:white,x,base+h*(a+.5)/7+2,l,w+4,.64,d+4)
    }
    disk(shadow,x,y+12,l,w*.48,17,d*.48)
    disk(accent,x,y+19,l,w*.52,1.7,d*.52)
    disk(steel,x,y+20,l,w*.52,1.3,d*.52)
   }else if(type===4){
    for(let a=0;a<5;a++)for(const s of [-1,1]){
     const height=h/5,angle=Math.atan2(.82*w,height)
     box(titanium,x,base+height*(a+.5),l+d*.5,1.4,Math.hypot(w*.82,height),2,s*angle)
     box(steel,x-side*w*.5,base+height*(a+.5),l+s*d*.34,3.25,height,3.2)
    }
   }else if(type===0){
    for(let a=-3;a<=3;a++){
     box(steel,x+a*w*.12,y-h*.49,l+.5*d,1.34,h*1.02,2)
     box(a===0?accent:steel,x-.5*w*side,y-h*.49,l+a*d*.12,3,h*1.02,1.2)
    }
    if(row===0&&i-lastPoster>=6){
     lastPoster=i
     const center=min(p.y+10,y-w*.72)
     box(shadow,x,center,l+d*.5+2,w*.685,w*1.346,4)
     panels[k].put(colour(0xffffff),x,center,l+d*.5+4.2,w*.651,w*1.302,.25)
     box(accent,x-side*w*.342,center,l+d*.5+4.3,.67,w*1.346,.28)
     glow(scene,x,center,l+d*.5+5,[0x52c4ff,0xff3656,0xff9c39,0x45e5fa][k],w*2,.29)
    }
   }
   for(let a=0;a<4;a++)box(steel,x+width*(rand()-.5)*.53,y+9,l+depth*(rand()-.5)*.55,3+rand()*6,4+rand()*9,4+rand()*7)
   if(i%2===0){
    const tip=28+rand()*51
    box(steel,x,y+tip*.5,l,1.5,tip,1.5)
    box(red,x,y+tip,l,1.8,1.4,1.8)
    if(!row)glow(scene,x,y+tip,l,0xff3b12,22,2.4)
   }
  }
  for(let i=max(0,chunk*4);i<min(26,(chunk+1)*4);i++){
   const z=277+i*210,p=section(g,z)
   if(g.free&&z<960)continue
   const a=districts[Math.floor(i/7)][i%3],h=p.y+(i%3===1?-86:86+12*sin(i*3.87))
   box(steel,p.x,h,-z,422,6,22)
   box(titanium,p.x,h+3.6,-z,422,1.4,7)
   bounds(p.x,h+1,-z,422,11,24)
   for(const s of [-1,1]){
    box(shadow,p.x,h,-z+s*10,422,8,3)
    box(a,p.x,h-2.8,-z+s*11.6,326,.61,.7)
    for(let j=-12;j<=12;j++){
     if(s===1)box(titanium,p.x+j*10,h-4,-z,1,2,21)
     box(white,p.x+j*10,h+1,-z+s*11.7,4,.46,.74)
    }
   }
   if(i%3===0){
    for(const s of [-1,1]){
     const x=p.x+s*76
     box(steel,x,h+45,-z+7,6,95,6)
     bounds(x,h+45,-z+7,6,95,6)
     box(a,x,h+45,-z+10.1,1,92,.4)
     for(let n=0;n<9;n++){
      const dx=n*8+4,dy=80-n*4
      box(titanium,x-s*dx/2,h+dy*.5,-z+7,.84,Math.hypot(dx,dy),.84,-s*Math.atan2(dx,dy))
     }
    }
   }
   if(i%6===2){
    // Transfer hub with two flared pylons and observation decks.
    for(const s of [-1,1]){
     const hub=p.x+88*s
     disk(steel,hub,h+9,-z,35,33,35)
     for(let n=0;n<5;n++){
      disk(shadow,hub,h+8*n,-z,27+n*4,4.4,27+n*4)
      disk(n===4?white:n%2?a:steel,hub,h+8*n+2.4,-z,28+n*4,.7,28+n*4)
     }
     disk(shadow,hub,h+35,-z,45,5,45)
     disk(a,hub,h+38,-z,42,1,42)
     disk(steel,hub,h+42,-z,28,8,28)
     bounds(hub,h+21,-z,37,49,37)
     for(let n=0;n<8;n++){
      const angle=tau*n/8
      box(titanium,hub+18*sin(angle),h+13,-z+18*cos(angle),1.8,39,1.8)
     }
    }
   }
   cars.push({x:p.x,y:h+7,z:-z,speed:i%2?59:-52})
  }
  wall.finish();boxes.finish();drums.finish()
 }
 panels.forEach(p=>p.finish())
 // Electric express shuttles and alternating head/tail lights on the viaducts.
 const car=new T.InstancedMesh(cube,metal,cars.length*12),shape=new T.Matrix4()
 car.frustumCulled=false;scene.add(car)
 // Only the X translation (matrix component 12) changes along each viaduct.
 for(const [id,{y,z}] of cars.entries())for(let j=0;j<4;j++){
  const i=(id*4+j)*3
  car.setMatrixAt(i,shape.makeScale(18,5,6).setPosition(0,y,z))
  car.setMatrixAt(i+1,shape.makeScale(16,1.5,.28).setPosition(0,y+.4,z+3.1))
  car.setMatrixAt(i+2,shape.makeScale(1,.9,6).setPosition(0,y-1,z))
  car.setColorAt(i,steel);car.setColorAt(i+1,white);car.setColorAt(i+2,rose)
 }
 g.animate.push(()=>{
  let n=0
  for(let id=0;id<cars.length;id++){
   const {x,speed}=cars[id],dir=Math.sign(speed)
   const phase=g.time*abs(speed)+id*71
   for(let j=0;j<4;j++){
    const u=x+(((phase+19*j)%412)-206)*dir
    car.instanceMatrix.setComponent(n++,12,u)
    car.instanceMatrix.setComponent(n++,12,u)
    car.instanceMatrix.setComponent(n++,12,u-9*dir)
   }
  }
  car.instanceMatrix.needsUpdate=true
 })
}

// Windows in the city have a second skin. The rear wall, the ceiling strips
// and the piers show relative motion when skimming the building at an angle.
const roomShader=`
 vec2 rooms=vMapUv*vec2(64.,128.);
 vec2 room=fract(rooms);
 vec2 nearWall=min(room,1.-room);
 vec3 along=vec3(vn.z,0.,-vn.x);
 vec2 lateral=vec2(dot(ray,along),ray.y)/max(.19,abs(dot(ray,vn)));
 vec2 rear=room+lateral*.42;
 vec2 frame=min(rear,1.-rear);
 float trim=smoothstep(.027,.08,min(nearWall.x,nearWall.y));
 float glimpse=smoothstep(-.045,.045,min(frame.x,frame.y));
 float nearView=1.-smoothstep(105.,389.,length(cameraPosition-vp));
 float shade=.56+.53*glimpse+.22*smoothstep(.8,.96,room.y);
 float mullion=1.-smoothstep(.008,.036,abs(room.x-.52));
 float strip=smoothstep(.83,.89,rear.y)*(1.-smoothstep(.91,.95,rear.y))*glimpse;
 vec3 interior=diffuseColor.rgb*(trim*shade*(1.-.49*mullion)+.066+strip*.67);
 float wet=pow(fres,.65);
 vec3 sheen=mirror*(.07+.22*wet);
 diffuseColor.rgb=mix(diffuseColor.rgb,interior+sheen,nearView);
`

// High-altitude traffic remains beyond the racing line. Each vehicle and its
// navigation lights are submitted as instances in two draw calls.
export function airLanes(scene,g){
 const count=124,craft=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x496080,metalness:.68,roughness:.27}),count)
 const lamps=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial(),count*3)
 const obj=new T.Object3D()
 craft.frustumCulled=lamps.frustumCulled=false
 scene.add(craft,lamps)
 const lines=[]
 for(let i=0;i<count;i++){
  const id=i%2?1:-1,offset=5+i%7*3
  lines.push({id,offset,phase:(i*439)%5780,pace:32+7*(i%8)})
  for(let j=0;j<3;j++)lamps.setColorAt(i*3+j,j===0?white:j===1?rose:blue)
 }
 g.animate.push(()=>{
  for(let i=0;i<count;i++){
   const {id,offset,phase,pace}=lines[i]
   const z=((phase+g.time*id*pace)%5780+5780)%5780-100
   const p=section(g,z)
   const x=p.x+id*(29+offset),y=p.y+(i%3?1:-1)*(i%3?178+offset*2:104+offset)+(g.free&&z<850?220:0)
   const dx=section(g,z+2).x-p.x
   obj.rotation.y=-Math.atan2(dx,2)
   obj.position.set(x,y,-z);obj.scale.set(3.9,1.5,11);obj.updateMatrix();craft.setMatrixAt(i,obj.matrix)
   for(let k=0;k<3;k++){
    const s=k===0?1:-1
    obj.position.set(x+s*id*dx*2.62,y+(k===2?.82:0),-z-s*id*5.56)
    obj.scale.set(k===2?.67:3.6,k===2?.68:.75,k===2?3.4:1.1);obj.updateMatrix()
    lamps.setMatrixAt(i*3+k,obj.matrix)
   }
  }
  craft.instanceMatrix.needsUpdate=lamps.instanceMatrix.needsUpdate=true
 })
}
