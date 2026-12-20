import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {hasImpactDial} from './mission-hud.js'
const {sin,cos,min,max,abs,round,PI}=Math
const V=(...v)=>new T.Vector3(...v)
const metal=(color,metalness=.51,roughness=.37)=>new T.MeshStandardMaterial({color,metalness,roughness})
const led=(color,k=1)=>new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(k)})
function at(root,item,x=0,y=0,z=0){root.add(item);item.position.set(x,y,z);return item}
function batch(root){
 const sets=new Map()
 function put(m,geo){
  if(!sets.has(m))sets.set(m,[])
  sets.get(m).push(geo)
 }
 function box(m,x,y,z,w,h,d,a=0){
  put(m,new T.BoxGeometry(w,h,d).rotateZ(a).translate(x,y,z))
 }
 function oval(m,x,y,z,w,h,d,a=0,b=0){
  put(m,new T.SphereGeometry(1,22,13).scale(w,h,d).rotateZ(a).rotateY(b).translate(x,y,z))
 }
 function finish(){
  for(const [m,gs] of sets){
   at(root,new T.Mesh(mergeGeometries(gs),m))
   gs.forEach(o=>o.dispose())
  }
 }
 return {put,box,oval,finish}
}
// Twin rails sit outside the LCD glass. Their inner lip catches the cabin
// light while the dark reveal between them stays readable in sunlight.
function bezel(set,trim,steel,y,z,w,h){
 for(const s of [-1,1]){
  set.box(trim,0,y+s*(h+.007),z,w*2+.011,.009,.009)
  set.box(trim,s*(w+.007),y,z,.009,h*2+.01,.009)
  set.box(steel,0,y+s*(h+.003),z+.004,w*2-.012,.0014,.002)
  set.box(steel,s*(w+.003),y,z+.004,.0014,h*2-.012,.002)
  for(const k of [-1,1]){
   set.box(steel,s*(w+.006),y+k*(h+.006),z+.005,.009,.002,.002,s*k*PI/4)
  }
 }
}
// Five indexed bars share one draw. Only the range and colour change.
function annunciator(pilot,x){
 const parts=[]
 for(let i=0;i<5;i++){
  parts.push(new T.BoxGeometry(.023,.009,.003).translate(0,.027*i,0))
 }
 const geometry=mergeGeometries(parts)
 parts.forEach(part=>part.dispose())
 const display=at(pilot,new T.Mesh(geometry,led(0x6dfaff)),x,-.42,-.794)
 let bars=-1,tint=-1
 return (level,warning,active)=>{
  const count=warning?5:Math.ceil(T.MathUtils.clamp(level,0,1)*5)
  const shade=warning?0xff4931:active?0xffa136:0x60e7ff
  if(bars!==count){
   geometry.setDrawRange(0,count*geometry.index.count/5)
   bars=count
  }
  if(tint!==shade){
   display.material.color.set(shade).multiplyScalar(1.34)
   tint=shade
  }
 }
}
function glass(pilot,g,raster){
 // Three impact sites printed in independent channels. Keep the optical axis clear.
 const mask=raster(2048,1024,c=>{
  let seed=7
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  c.fillStyle='#000';c.fillRect(0,0,2048,1024)
  c.globalCompositeOperation='lighter'
  for(const [x,y,col] of [[1470,393,'#ff0000'],[660,318,'#00ff00'],[626,663,'#0000ff']]){
   c.strokeStyle=col
   function branch(x,y,angle,count,width){
    for(let i=0;i<count;i++){
     const a=angle+(random()-.5)*.75,r=4+random()*18
     const u=x+cos(a)*r,v=y+sin(a)*r
     c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.globalAlpha=.9-i/count*.7;c.lineWidth=width*(1-.55*i/count);c.stroke()
     if(random()<.23&&width>1)branch(u,v,angle+(random()<.5?-1:1)*.91,3+random()*3,width*.47)
     x=u;y=v
    }
   }
   for(let i=0;i<13;i++)branch(x,y,i*.483+random()*.24,random()**2*22+4,1+random()*2)
   for(let j=0;j<24;j++){
    c.beginPath();c.arc(x,y,random()*36,random()*3,3+random()*3);c.lineWidth=.6;c.globalAlpha=.37;c.stroke()
   }
  }
 })
 mask.colorSpace=T.NoColorSpace
 const uniforms={crack:{value:mask},reflected:{value:g.dial},breakage:{value:0},flux:{value:0},
  transmission:{value:1},offset:{value:new T.Vector2()}}
 const mat=new T.ShaderMaterial({
  uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`varying vec2 pos;void main(){pos=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
  varying vec2 pos;uniform sampler2D crack,reflected;uniform float breakage,flux,transmission;uniform vec2 offset;
  void main(){
   vec2 q=pos-.5;
   float edge=smoothstep(.21,.42,length(q));
   vec2 uv=q+offset;
   uv.y+=.26*uv.x*uv.x;
   vec2 st=vec2(fract(uv.x*3.6+.5),-(uv.y+.156)*6.+.5);
   float mask=step(0.,st.y)*step(st.y,1.);
   vec3 mirror=texture2D(reflected,st).rgb*mask;
   vec3 glass=mirror*(.008+.041*edge)+vec3(.16,.43,.7)*edge*edge*(.031+.047*flux);
   vec3 grain=texture2D(crack,pos).rgb;
   vec3 strength=smoothstep(vec3(.17,.42,.68),vec3(.35,.61,.93),vec3(breakage));
   float fissure=dot(grain,strength);
   glass+=vec3(.39,.75,1.)*fissure*(.52+.6*flux);
   // Feather the physical perimeter, including reflections and fractures.
   vec2 rim=min(pos,1.-pos)*vec2(2.,1.);
   float coverage=smoothstep(0.,.1,min(rim.x,rim.y));
   gl_FragColor=vec4(glass*(coverage*transmission),1.);
  }`
 })
 mat.addEventListener('dispose',()=>mask.dispose())
 const canopy=at(pilot,new T.Mesh(new T.PlaneGeometry(3.8,1.9),mat),0,0,-1.18)
 canopy.renderOrder=80
 return uniforms
}
export function cockpitFit(g,pilot,raster,ix){
 const rubber=metal(0x101523,.13,.68),hide=metal([0xff7a24,0xbd2435,0x7e41bd,0x546676,0xb88748,0x219a9c][ix],.19,.53)
 const steel=metal(0xb2becd,.69,.29),carbon=metal(0x202b39,.38,.44),plate=metal(0x999b95,.36,.47)
 const cyan=led(0x62e8ff,1.28),gold=led(0xff8d39,1.35),trim=metal(0x415469)
 const fabric=raster(256,256,c=>{
  c.fillStyle='#f9f9f9';c.fillRect(0,0,256,256)
  c.fillStyle='#929292'
  for(let x=0;x<256;x+=6)for(let y=0;y<256;y+=6)c.fillRect(x+(y%12?0:3),y,3,3)
 })
 fabric.wrapS=fabric.wrapT=T.RepeatWrapping;fabric.repeat.set(3,3)
 for(const m of [rubber,hide]){m.map=fabric;m.bumpMap=fabric;m.bumpScale=.00048}
 const hands=[]
 const frame=batch(pilot)
 const pods=pilot.children.filter(o=>o.isGroup&&Math.abs(o.position.x)>.5)
 // Keep the point-light count constant so entering the cockpit doesn't
 // change every environment material's shader. The lamp follows the camera
 // and emits no light in the external views.
 const lamp=at(pilot.parent,new T.PointLight(0x96cfff,0,1.44,1.8),0,.09,-.39)
 const visor=glass(pilot,g,raster)
 const engineLamps=annunciator(pilot,-.277),boostLamps=annunciator(pilot,.277)
 for(const pod of pods){
  pod.position.y+=.033
  const set=batch(pod),s=Math.sign(pod.position.x)
  bezel(set,trim,steel,0,.091,.145,.0885)
  set.box(carbon,0,.123,.081,.486,.03,.012)
  for(let k=0;k<32;k++)set.box(trim,-.231+.0149*k,.123,.088,.007,.024,.005,.28)
  for(let j=0;j<4;j++){
   const x=(j%2?1:-1)*.253,y=j<2?-.106:.102
   set.put(steel,new T.CylinderGeometry(.008,.008,.006,6).rotateX(PI/2).translate(x,y,.074))
   set.box(rubber,x,y,.078,.009,.002,.002,.4)
  }
  for(let j=0;j<8;j++)set.box(j%2?carbon:trim,-.131+j*.037,-.121,.086,.031,.022,.016)
  set.box(s===1?gold:cyan,.127,-.12,.097,.016,.004,.001)
  set.finish()
 }
 // Recess the centre screen under its glare shield.
 for(const o of pilot.children){
  if(o.isMesh&&o.position.x===0&&o.position.z<-.77&&o.position.y<-.38)o.position.y+=.062
 }
 bezel(frame,trim,steel,-.383,-.782,.235,.0845)
 for(const side of [-1,1]){
  const curve=new T.CatmullRomCurve3([[.91,-.52,-.91],[.92,.04,-1.03],[.69,.44,-1.05],[.37,.745,-1.05]].map(([x,y,z])=>V(side*x,y,z)))
  for(let j=0;j<39;j++){
   const v=curve.getPointAt(j/39),a=curve.getTangentAt(j/39)
   const angle=Math.atan2(-a.x,a.y)
   frame.box(carbon,v.x-side*.011,v.y,v.z+.05,.043,.038,.012,angle)
   if(j%3===1)frame.oval(steel,v.x-side*.012,v.y,v.z+.059,.005,.005,.003)
   if(j%13<6)frame.box(j%13<1?gold:cyan,v.x-side*.026,v.y,v.z+.057,.002,.033,.001,angle)
  }
  for(let i=0;i<12;i++){
   const x=side*(.131+i*.019)
   frame.box(carbon,x,-.262,-.913,.012,.033,.06)
   frame.box(trim,x,-.245,-.915,.012,.002,.055)
  }
  frame.box(carbon,side*.277,-.367,-.808,.042,.141,.022)
  for(let k=0;k<5;k++){
   const y=-.312-k*.027
   frame.box(rubber,side*.277,y,-.796,.031,.015,.004)
   frame.box(trim,side*.277,y-.006,-.793,.026,.0015,.001)
   frame.box(steel,side*.295,y,-.795,.003,.002,.002)
  }
  const hand=at(g.wheel,new T.Group(),.24*side,.04,.018)
  hand.scale.x=side
  const palm=batch(hand)
  palm.oval(rubber,.045,-.016,.025,.063,.082,.055,.35)
  palm.oval(hide,.059,-.014,.039,.058,.075,.049,.35)
  palm.oval(carbon,.073,-.024,.077,.036,.045,.012,.53)
  for(let j=0;j<4;j++)palm.box(j===2?plate:trim,.064+j*.006,-.006-j*.01,.09,.042,.005,.005,.52)
  // Raised metacarpal pads and a perforated welt over the palm seam.
  for(let i=0;i<7;i++){
   const a=.153*i
   palm.box(plate,.091+.017*sin(a),.029-i*.009,.068-.004*i,.005,.0016,.003,.2)
   palm.oval(carbon,.047-i*.0025,.026-i*.004,.083,.002,.0015,.002)
  }
  for(let i=0;i<3;i++)palm.oval(rubber,.073+i*.009,.038-i*.008,.061,.008,.011,.005,.68)
  palm.oval(hide,.026,-.026,.078,.026,.064,.013,.64)
  palm.finish()
  const digits=[]
  for(let j=0;j<4;j++){
   const joint=at(hand,new T.Group(),.064-j*.003,.039-j*.029,.02)
   const digit=batch(joint)
   digit.oval(rubber,-.004,0,-.015,.019,.015,.045,.08,.53)
   digit.oval(hide,.008,.002,.006,.018,.014,.026,.08,.48)
   digit.oval(plate,.015,.003,.018,.015,.011,.014,.08,.45)
   digit.oval(rubber,-.042,0,-.049,.044,.014,.019,0,-.18)
   digit.oval(rubber,-.079,0,-.034,.018,.014,.029,0,-.32)
   digit.finish();digits.push(joint)
  }
  const thumb=at(hand,new T.Group(),.041,-.031,.062)
  const t=batch(thumb)
  t.oval(hide,-.016,.018,.003,.024,.04,.024,.69)
  t.oval(rubber,-.047,.044,-.002,.022,.033,.022,.91)
  t.oval(trim,-.053,.051,.013,.015,.018,.008,.9)
  for(let i=0;i<4;i++)t.box(rubber,-.048-.004*i,.044+.004*i,.021,.021,.002,.003,.8)
  for(let i=0;i<4;i++)t.box(carbon,-.012-.004*i,.022+.004*i,.027,.029,.003,.004,.79)
  t.finish()
  const wrist=at(hand,new T.Group(),.078,-.055,.05)
  const cuff=batch(wrist)
  cuff.oval(hide,.062,-.068,.027,.067,.153,.061,.73,.26)
  for(let j=0;j<6;j++)cuff.oval([rubber,steel,carbon,hide,carbon,rubber][j],.01*j,-.011*j,.004*j,.071,.014,.065,.73,.26)
  cuff.box(cyan,.03,-.018,.07,.03,.005,.004,.73)
  for(let j=0;j<6;j++)cuff.box(j===3?plate:rubber,.043+.005*j,-.032-.005*j,.081,.044,.004,.008,.73)
  cuff.finish()
  hands.push({digits,thumb,wrist,side})
 }
 frame.finish()
 // Set the crossbar below the instrument line and sink the thumb switches into their guards.
 for(const piece of [...g.wheel.children]){
  if(piece.isMesh&&abs(piece.position.x)===.15)piece.position.y-=.048
  if(piece.isMesh&&abs(piece.position.x)===.207){
   piece.scale.setScalar(.53)
   piece.position.z+=.002
   const rim=at(g.wheel,new T.Mesh(new T.TorusGeometry(.015,.0045,8,24),trim),piece.position.x,.039,.049)
   rim.scale.set(1,1,.8)
  }
 }
 const yoke=batch(g.wheel)
 for(const side of [-1,1]){
  yoke.oval(steel,.231*side,.104,.035,.024,.011,.005)
  yoke.box(carbon,.225*side,.086,.043,.051,.046,.013,.12*side)
  for(let i=0;i<3;i++)yoke.box(trim,.225*side,.077+i*.01,.05,.034,.004,.003,.12*side)
  yoke.box(side<0?gold:cyan,.225*side,.112,.043,.016,.003,.002)
 }
 yoke.finish()
 g.wheel.scale.set(.96,1,1)
 g.wheel.position.y=-.355
 g.animate.push(()=>{if(!g.cockpit)lamp.intensity=0})
 const dialFace=pilot.children.find(o=>o.material?.map===g.dial)
 g.panel={hands,visor,lamp,ix,dialFace,engineLamps,boostLamps}
}

const cyan='#70e3ff',amber='#ffaa51',red='#ff5537',white='#f1f9ff'
const pct=v=>round(100*v),colour=x=>x>=.75?red:x>.1?amber:cyan
// A CanvasTexture uploads the entire LCD each time needsUpdate is set. Retain
// a screen until one of its readings changes, or another overlay writes to it.
const displays=new WeakMap()
function canvas(texture,force,...readings){
 const previous=displays.get(texture)
 if(!force&&previous&&previous.version===texture.version&&
    previous.readings.length===readings.length&&readings.every((v,i)=>v===previous.readings[i]))return null
 const c=texture.image.getContext('2d')
 function box(x,y,w,h,col){c.fillStyle=col;c.fillRect(x,y,w,h)}
 function text(str,x,y,sz,col=white,align='left',type='grid',maxWidth=texture.image.width){
  c.fillStyle=col;c.font=(type==='grid'?'':'bold ')+sz+'px '+type;c.textAlign=align;c.fillText(str,x,y,maxWidth)
 }
 function gauge(x,y,w,h,value,col,n=15){
  const on=Math.ceil(n*value)
  box(x-2,y-2,w+3,h+4,'#020a12')
  for(let i=0;i<n;i++){
   const left=x+round(w*i/n),width=x+round(w*(i+1)/n)-left-2
   box(left,y,width,h,i<on?col:'#203b50')
   if(i<on){
    box(left,y,width,2,'#ffffff75')
    box(left,y+h-3,width,3,'#0310204f')
   }
  }
 }
 const width=texture.image.width
 box(0,0,width,192,'#040d18')
 box(0,0,width,36,'#12324a')
 box(0,0,width,2,'#43677a')
 box(0,35,width,2,'#327491')
 for(let i=0;i<width;i+=24)box(i,38,1,154,'#0c1c29')
 for(let i=48;i<192;i+=24)box(0,i,width,1,'#0c1c29')
 for(const edge of [3,width-7])box(edge,7,4,22,'#66deff')
 texture.needsUpdate=true
 displays.set(texture,{version:texture.version,readings})
 return {text,gauge,box}
}
function sensor(g){
 if(g.wreck)return ['SYSTEM','EJECT',red]
 if(g.mission&&g.impact)return ['SIGNAL',(g.signalCount||0)+'/3',cyan]
 if(g.repair)return ['REPAIR',pct(g.repair)+'%',cyan]
 if(g.threat)return ['IMPACT',(Math.ceil(g.threat.eta*10)/10).toFixed(1)+' S',red]
 if(g.mission)return ['RANGE',g.missionTarget?round(g.missionTarget.distanceTo(g.p))+' M':'—',cyan]
 if(g.pursuit?.active)return ['LEAD',round(g.pursuit.range)+' M',cyan]
 if(g.free)return ['PORT 07',round(g.gates[0].position.distanceTo(g.p))+' M',cyan]
 if(g.route===8)return ['GUST',pct(g.turbulence)+'%',g.turbulence>.5?amber:cyan]
 if(g.route===9)return ['GRAVITY',round(g.gravity)+' M/S²',g.gravity>55?amber:cyan]
 if(g.route===3)return ['HEAT',round(g.heat)+'%',g.overheat?red:amber]
 if(g.eruptionWarning)return ['VENT','ALERT',amber]
 if([2,4,5,7].includes(g.route)){
  const top=g.route===5&&g.ceiling<g.alt,v=top?g.ceiling:g.alt
  return [top?'CEILING':'ALT',Number.isFinite(v)?round(v)+' M':'—',v<20?amber:cyan]
 }
 return ['RANGE',round(g.gates[min(g.next,19)].position.distanceTo(g.p))+' M',cyan]
}
// The yoke and gloves cover the lower inner corners of the two side LCDs.
// Put the primary values above them, with the smaller readings outboard.
function missionPanel(g,side,texture,force,d,name,value,signal){
 // During a strike the HUD owns the four damage rates. Whichever side
 // survives keeps the signal count and boost state, never inverse health.
 if(side===-1&&!g.impact){
  const screen=canvas(texture,force,'airframe',pct(d.engine),pct(d.hull),d.left,d.right)
  if(!screen)return
  const {text,gauge}=screen
  text('AIRFRAME',13,28,28,white)
  text('ENG',14,77,38,white)
  gauge(86,53,91,20,1-d.engine,colour(d.engine),10)
  text(pct(1-d.engine)+'%',301,81,51,colour(d.engine),'right')
  for(const [i,[label,v]] of [['HULL',d.hull],['L',d.left],['R',d.right]].entries()){
   const y=114+i*33,wing=i>0,lost=wing&&v>=.75,tone=colour(v)
   text(label,14,y,27,white)
   gauge(wing?40:83,y-17,wing?60:89,13,lost?0:1-v,tone,wing?7:10)
   text(lost?'LOST':pct(1-v)+'%',wing?167:248,y,29,tone,'right')
  }
  return
 }
 const locked=g.impact||d.engine>=.75||g.overheat||g.repair>0
 const state=locked?'OFFLINE':g.boostLock?'RELEASE':g.boost?'ACTIVE':
  g.boostCooldown>0?'COOLING':g.fuel<1?'CHARGING':'READY'
 const tone=locked?red:g.boost||g.boostLock?amber:cyan
 const keyboard=!locked&&!globalThis.matchMedia?.('(pointer:coarse)').matches
 const screen=canvas(texture,force,'boost',state,keyboard,pct(g.fuel),name,value,signal)
 if(!screen)return
 const {text,gauge,box}=screen
 // The copilot's socket overlaps the upper right of this screen.
 box(0,36,320,6,'#153047')
 text('BOOST',15,34,29,white);text(state,101,34,26,tone)
 if(keyboard){
  const pressed=state==='ACTIVE'
  box(46,51,106,41,state==='COOLING'?'#58768b':tone)
  if(!pressed)box(49,54,100,35,'#081a2c')
  text('SHIFT',99,84,36,pressed?'#081a2c':white,'center')
  gauge(46,101,255,13,g.fuel,tone,18)
 }else gauge(30,62,135,22,locked?0:g.fuel,tone,14)
 text(locked?'OFF':pct(g.fuel)+'%',301,91,52,tone,'right')
 text(name,side===-1?14:103,150,29,white)
 text(value,side===-1?181:303,151,35,signal,'right')
}
export function instrument(g){
 const {hands,lamp,visor,ix}=g.panel
 const d=g.damage||{left:0,right:0,hull:0,engine:0}
 const k=g.engineOutput??1
 const power=(g.reverse?.66:g.power)*k*(g.precision?.1:1)
 const t=g.time,brake=+g.brake,roll=g.rates.z
 const movement=sin(t*2.75)*.0027
 g.wheel.position.y=-.355+movement+g.rates.x*.009
 g.wheel.rotation.x=.095*g.rates.x-.085*brake
 g.wheel.rotation.z=-.101*g.steer+.042*roll
 g.wheel.position.z=-.57-.015*g.power+.012*brake
 for(const {thumb,digits,side,wrist} of hands){
  const press=side<0?brake:+g.boost
  wrist.rotation.x=g.rates.x*.21+brake*.22+movement*9
  wrist.rotation.z=-side*g.wheel.rotation.z*.65
  thumb.rotation.x=-.31*press-.09*g.power
  thumb.rotation.z=.24*press+.05*sin(t*2)
  for(const [i,digit] of digits.entries()){
   digit.rotation.x=.07*g.power+.26*press/(i+1)+.055*side*roll
   digit.rotation.y=.13*g.steer*side+.2*brake+.05*sin(3*t+i)
  }
 }
 visor.breakage.value=max(d.hull,d.left*.42,d.right*.42)
 // Leave the damage intact as the eye clears the glass during entry.
 const retreat=g.mission==='survey'&&g.impact&&!g.impact.exterior
 visor.transmission.value=retreat?1-T.MathUtils.smoothstep(g.impact.elapsed,2.38,2.60):1
 visor.flux.value=(g.lightning||0)+g.hit
 visor.offset.value.set(g.steer*.012,.005*g.rates.x+movement)
 const engineFault=d.engine>=.75||g.overheat||g.wreck
 const warning=engineFault||g.hit>.15
 const boostBusy=g.boost||g.boostLock||g.boostCooldown>0
 g.panel.engineLamps(power,engineFault,g.brake||g.reverse||g.boost)
 g.panel.boostLamps(g.fuel,engineFault||g.impact,boostBusy)
 lamp.color.set(warning?0xff7835:g.boost?0xffb560:0x94dfff)
 lamp.intensity=.045+g.hit*.112+(g.boost?.025:.011*power)
 // A mission checkpoint can move the ship while the clock is paused.
 // Cache the actual LCD readings in that case, never just the timestamp.
 const stamp=Math.floor(t*40)
 if(!g.mission&&g.panel.stamp===stamp&&g.panel.damage===d)return
 const force=g.panel.stamp==null
 g.panel.damage=d;g.panel.stamp=stamp
 const [name,value,signal]=sensor(g)
 const hit=g.mission&&g.impact
 for(const [side,texture] of g.screens){
  // The panel on the struck side loses its feed. The centre display
  // remains on the emergency bus through the last seconds in the cabin.
  if(hit&&side===(hit.report.direction[0]<0?-1:1)){
   const screen=canvas(texture,force,'offline')
   if(screen){
    const c=texture.image.getContext('2d')
    c.fillStyle='#060909';c.fillRect(0,0,320,192)
    c.fillStyle='#854430';c.fillRect(12,20,25,3)
   }
   continue
  }
  if(g.mission){
   missionPanel(g,side,texture,force,d,name,value,signal)
   continue
  }
  if(side===-1){
   const screen=canvas(texture,force,g.spares,d.hull,d.engine,d.left,d.right)
   if(!screen)continue
   const {text,gauge}=screen
   text('AIRFRAME',12,28,28,cyan);text('KIT  '+(g.spares??1),306,28,26,white,'right')
   for(const [i,[label,v]] of [['HULL',d.hull],['ENG',d.engine],['L',d.left],['R',d.right]].entries()){
    const y=65+i*36,col=colour(v)
    text(label,16,y,29,col)
    gauge(i>=2?42:81,y-18,i>=2?54:90,14,v>=.75&&i>=2?0:1-v,col,i>=2?7:11)
    text(v>=.75&&i>=2?'LOST':pct(1-v)+'%',i>=2?166:242,y,28,col,'right')
   }
  }else{
   const locked=d.engine>=.75||g.overheat||g.repair>0
   const screen=canvas(texture,force,ix,name,value,signal,locked,g.boost,g.fuel)
   if(!screen)continue
   const {text,gauge}=screen
   text('SYSTEMS',12,28,28,cyan);text(['KITE','VECTOR','PHASE','TALON','AURELIA','OFFSET'][ix],306,28,26,white,'right')
   text(name,46,81,31,signal);text(value,301,82,45,signal,'right')
   gauge(43,99,252,12,g.fuel,locked?red:g.boost?amber:cyan,29)
   text('BOOST',116,148,31);text(locked?'OFF':pct(g.fuel)+'%',302,149,39,locked?red:cyan,'right')
  }
 }
 const speed=g.mission?round(g.v.length()):g.speed
 if(hit){
  if(!g.dial)return
  const output=hasImpactDial(g)?pct(k)+'%':null
  const screen=canvas(g.dial,force,'impact',speed,output)
  if(!screen)return
  const {text,gauge}=screen
  text('M/S',24,28,28,cyan)
  text(String(speed).padStart(3,'0'),22,119,89)
  gauge(23,137,199,12,speed/350,cyan,18)
  if(output){
   const tone=k>.25?amber:red
   text('ENG OUTPUT',490,28,28,tone,'right')
   text(output,487,119,output.length>3?68:89,tone,'right')
   gauge(291,137,199,12,k,tone,18)
  }
  return
 }
 const survey=g.mission==='survey'
 const target=survey?'SIGNAL':g.mission?'ALT M':g.pursuit?.active?'LOCK':g.free?'PORT':'GATE'
 const mode=g.brake?'BRAKE':g.reverse?'REV':g.boost?'BOOST':'THRUST'
 const readout=survey?(g.signalCount||0)+'/3':g.mission?String(round(max(0,-g.p.z))):
  g.pursuit?.active?String(min(100,round(g.pursuit.tracked*50))):g.free?'07':String(min(g.next+1,20)).padStart(2,'0')
 const level=brake||power
 const screen=canvas(g.dial,force,target,mode,readout,speed,g.mission?pct(level):level)
 if(!screen)return
 const {text,gauge,box}=screen
 const tone=g.brake||g.reverse||g.boost?amber:cyan
 for(const x of [172,339])box(x,43,2,81,'#28516a')
 text('M/S',24,28,28,cyan);text(target,490,28,28,cyan,'right')
 text(mode,256,28,26,tone,'center')
 text(String(round(speed)).padStart(3,'0'),22,119,89,white,'left','grid',144)
 text(readout,487,119,g.mission&&readout.length>3?68:89,white,'right','grid',141)
 text(pct(level)+'%',256,95,50,tone,'center','grid',149)
 gauge(182,108,148,12,level,tone)
 gauge(23,137,467,12,speed/350,cyan,42)
 for(let i=0;i<=14;i++){
  const x=23+round(467*i/14)
  box(x,151,2,i%2?4:8,i%2?'#5289a0':'#a1e6f6')
  if(!(i%2))text(String(i*25),x,180,18,'#92bdcf','center')
 }
}
