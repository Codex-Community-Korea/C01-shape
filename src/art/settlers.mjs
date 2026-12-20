import * as T from 'three'

// Leave the north road and the tidal habitat's eastern approach unobstructed.
const site=(kind,x,z,radius)=>Object.freeze({kind,x,z,radius})
const antenna=site('station',163,156.6,1.18)
const dock=site('dock',156.25,161.5,2.75)
const homes=[site('home1',164.7,162.1,2.16),site('home2',164.7,169,2.16)]
const lab=site('lab',157.3,173.4,1.85)
const factory=site('factory',164.8,175.85,1.93)
const layouts=new Map()

// Reuse the same immutable footprints for the rover, walking and construction.
export function settlementSites(t){
  const count=t?.homes>=2?2:t?.homes>=1?1:0
  const id=count+(t?.station?4:0)+(t?.lab?8:0)+(t?.factory?16:0)
  if(!layouts.has(id)){
    const lots=homes.slice(0,count)
    if(t?.station)lots.push(antenna,dock)
    if(t?.lab)lots.push(lab)
    if(t?.factory)lots.push(factory)
    layouts.set(id,Object.freeze(lots))
  }
  return layouts.get(id)
}

const {sin,cos,PI}=Math,turn=2*PI
const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
const altitude=seconds=>1-smooth(0,3.68,seconds)+smooth(10.45,14,seconds)
const shipAt=new T.Vector3()

// Shared by the film camera and the shuttle's suspension. The optional third
// argument is the terrain-aligned deck height for non-campaign test planets.
export function shuttlePosition(seconds,out,deckHeight=4.54){
  const a=altitude(seconds)
  return out.set(dock.x-6*a*a,deckHeight+a*(5+14*a),dock.z+6*a*a)
}
const shell=0xeae5d8,metal=0x97a7ad,slate=0x445265,dark=0x16273b,glass=0x196888
const ember=0xf26d34,teal=0x129994,mint=0x7affe1,amber=0xffc778,ice=0xaff3ff
const badges=[ember,teal,0xd45576,0x648ce9,0xe6ab37,0x5ab967,0x996acb]

// Cut a small sight line through opaque walls when the pilot passes behind them.
function keepInView(material,subject,climate){
  material.onBeforeCompile=shader=>{
    shader.uniforms.citySubject=subject
    shader.uniforms.cityClimate=climate
    const header='varying vec3 cityPos; varying vec3 cityAxis; varying vec3 panel; uniform vec4 cityClimate;\n'
    shader.vertexShader=header+'uniform vec4 citySubject;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`#include <project_vertex>
        cityPos = mvPosition.xyz;
        panel=vec3(uv,step(.85,length(instanceMatrix[0].xyz))*step(.5,length(instanceMatrix[1].xyz)));
        cityAxis = (viewMatrix * vec4(citySubject.xyz,1.)).xyz * citySubject.w;`)
    shader.fragmentShader=header+shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
        float along = dot(cityPos,cityAxis)/max(dot(cityAxis,cityAxis),.01);
        if(along>0. && along<1.02){
          float r = length(cityPos-cityAxis*along);
          float grain = fract(dot(floor(gl_FragCoord.xy),vec2(.618,.24371)));
          if(r < mix(1.9,.72,along)+grain*.36) discard;
        }`)
    const finish=material.isMeshStandardMaterial?`
      float nearField=1.-smoothstep(9.,26.,-cityPos.z);
      vec2 border=min(panel.xy,1.-panel.xy);
      float bevel=smoothstep(.0,.037,min(border.x,border.y));
      vec2 grainCell=floor(panel.xy*vec2(204.,79.));
      float dust=fract(52.982*fract(dot(grainCell,vec2(.06711,.00584))));
      diffuseColor.rgb*=1.+nearField*(.067*(dust-.5)-.137*(1.-bevel)-cityClimate.y*.16);
      diffuseColor.rgb*=.82+.18*smoothstep(.01,.35,panel.y);
    `:`
      if(panel.z>.5){
        vec2 uvRoom=panel.xy;
        vec2 d=(uvRoom-vec2(.47,.68))*vec2(1.44,1.);
        float pool=max(.0,1.-dot(d,d));
        float shade=smoothstep(.0,.26,uvRoom.y)*smoothstep(.0,.22,min(uvRoom.x,1.-uvRoom.x));
        vec3 interior=vec3(.14,.042,.021)+vec3(1.,.49,.147)*shade*pool*pool;
        vec3 pane=vec3(.027,.067,.156)*(.58+uvRoom.y*.93);
        float heat=cityClimate.w*(.07+.91*cityClimate.x)*(.49+.51*cityClimate.z);
        diffuseColor.rgb=mix(pane,interior,heat)+.023*max(0.,1.-abs(uvRoom.y-.57)*5.);
      }
    `
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n'+finish)
  }
}

// One transparent pass for soft contact shadows, jet wash and lamp spill.
// No scene lights are added or removed when the shuttle lands.
function atmosphere(root){
  const limit=96,geometry=new T.PlaneGeometry()
  const style=new T.InstancedBufferAttribute(new Float32Array(limit*2),2)
  geometry.setAttribute('wash',style)
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec2 wash;
      varying vec2 disk;
      varying vec4 paint;
      varying float kind;
      void main(){
        disk=position.xy*2.;
        kind=wash.x;
        mat4 pose=modelViewMatrix*instanceMatrix;
        vec4 eye=pose[3];
        if(kind<1.5)eye.xy+=position.xy*vec2(length(pose[0].xyz),length(pose[1].xyz));
        else eye=pose*vec4(position,1.);
        paint=vec4(instanceColor,wash.y*smoothstep(.18,1.,-eye.z));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 disk;
      varying vec4 paint;
      varying float kind;
      void main(){
        float r=dot(disk,disk);
        float falloff=max(0.,1.-r);
        float alpha=falloff*falloff;
        if(kind<.5)alpha/=1.+6.*r;
        else if(kind<1.5)alpha*=.83+.17*sin(disk.x*11.+disk.y*7.);
        gl_FragColor=vec4(paint.rgb,paint.a*alpha);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.InstancedMesh(geometry,material,limit)
  mesh.name='이주선 역추진과 기지 조명'
  mesh.boundingSphere=new T.Sphere(new T.Vector3(158,14,163),26)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const pose=new T.Object3D(),color=new T.Color()
  root.add(mesh)
  function add(mode,x,y,z,w,h,c,a){
    if(a<.008)return
    const i=mesh.count++
    pose.position.set(x,y,z)
    pose.scale.set(w,h,1)
    pose.rotation.x=mode===2?-PI/2:0
    pose.updateMatrix()
    mesh.setMatrixAt(i,pose.matrix)
    mesh.setColorAt(i,color.setHex(c))
    style.setXY(i,mode,a)
  }
  return {
    begin(){mesh.count=0},
    glow:(x,y,z,w,h,c,a)=>add(0,x,y,z,w,h,c,a),
    dust:(x,y,z,w,h,a)=>add(1,x,y,z,w,h,0xeaad7e,a),
    pool:(x,y,z,w,c,a)=>add(2,x,y,z,w,w,c,a),
    shadow:(x,y,z,w,a)=>add(2,x,y,z,w,w*.83,0x21172a,a),
    finish(){
      mesh.visible=mesh.count>0
      if(!mesh.visible)return
      mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=style.needsUpdate=true
    },
    dispose(){
      mesh.removeFromParent()
      mesh.dispose()
      material.dispose()
      geometry.dispose()
    }
  }
}

// All static pieces precede the animated tail in each of four instance buffers.
function workshop(root){
  const subject={value:new T.Vector4()}
  const climate={value:new T.Vector4()}
  const paint=new T.MeshStandardMaterial({roughness:.62,metalness:.18})
  const windows=new T.MeshBasicMaterial({toneMapped:false})
  for(const mat of [paint,windows])keepInView(mat,subject,climate)
  const batches=[],pivot=new T.Object3D(),part=new T.Object3D(),ink=new T.Color()
  pivot.rotation.order=part.rotation.order='YXZ'
  function origin(x,y,z,yaw=0,tilt=0){
    pivot.position.set(x,y,z)
    pivot.rotation.set(tilt,yaw,0)
    pivot.updateMatrix()
  }
  function batch(name,shape,limit,material=paint){
    const mesh=new T.InstancedMesh(shape,material,limit)
    mesh.name='이주 기지 · '+name
    mesh.count=0
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.receiveShadow=material===paint
    // The same batch includes the full shuttle approach and its ascent.
    mesh.boundingSphere=new T.Sphere(new T.Vector3(158,14,163),24)
    root.add(mesh)
    const b={mesh,fixed:0,colors:[],dirty:false}
    batches.push(b)
    return (color,x,y,z,w,h,d,yaw=0,pitch=0,roll=0)=>{
      part.position.set(x,y,z)
      part.scale.set(w,h,d)
      part.rotation.set(pitch,yaw,roll)
      part.updateMatrix()
      const i=mesh.count++
      mesh.setMatrixAt(i,part.matrix.premultiply(pivot.matrix))
      if(b.colors[i]!==color){
        mesh.setColorAt(i,ink.setHex(color))
        b.colors[i]=color
        b.dirty=true
      }
    }
  }
  const box=batch('외장',new T.BoxGeometry(),896)
  const light=batch('등화',new T.BoxGeometry(),240,windows)
  const oval=batch('곡면',new T.SphereGeometry(1,12,8),112)
  const tube=batch('원통',new T.CylinderGeometry(1,1,1,16),112)
  function drum(c,x,y,z,r,h){
    tube(c,x,y,z,r,h,r)
  }
  function start(rebuild){
    for(const b of batches)b.mesh.count=rebuild?0:b.fixed
  }
  function lock(){
    for(const b of batches)b.fixed=b.mesh.count
  }
  function flush(rebuild){
    for(const b of batches){
      const mesh=b.mesh
      const attr=mesh.instanceMatrix
      // A culled frame may still have an unconsumed layout upload.
      const start=rebuild||attr.updateRanges[0]?.start===0?0:b.fixed
      mesh.visible=mesh.count>0
      if(b.dirty){
        mesh.instanceColor.needsUpdate=true
        b.dirty=false
      }
      if(mesh.count===start)continue
      attr.clearUpdateRanges()
      attr.addUpdateRange(16*start,16*(mesh.count-start))
      attr.needsUpdate=true
    }
  }
  function lighting(hour,t,low,context){
    const p=context.pilot
    if(p&&!context.director&&context.phase==='walking')subject.value.set(p.x,p.y+1,p.z,1)
    else subject.value.w=0
    const night=1-smooth(-.17,.38,sin((hour-6)*PI/12))
    climate.value.set(night,t.rain||0,t.settlers?1:smooth(.34,.54,t.arrival??0),t.powered?1:0)
    windows.color.setScalar(t.powered ? .62+.43*night : .126)
    for(const {mesh} of batches)mesh.castShadow=!low&&mesh.material===paint
    return t.powered?night:0
  }
  function dispose(){
    for(const {mesh} of batches){
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.dispose()
    }
    paint.dispose()
    windows.dispose()
  }
  return {origin,box,light,oval,tube,drum,start,lock,flush,lighting,dispose}
}

function foundation(k,lot,ground,color){
  const {x,z,radius:r}=lot
  k.origin(x,ground.height(x,z),z)
  k.drum(slate,0,-.09,0,r*.95,.86)
  k.drum(dark,0,.31,0,r,.1)
  k.drum(color,0,.385,0,r*.97,.055)
  k.drum(shell,0,.45,0,r*.945,.08)
}

// Deep sills, offsets and solid props give the room its parallax without a
// second scene. Only the recessed back wall changes from blue to honey at dusk.
function cabin(k,plan,detail){
  const {box,light}=k
  box(dark,0,1.542,1.764,1.249,.793,.321)
  light(amber,0,1.541,1.927,1.074,.629,.022)
  box(slate,0,1.92,1.892,1.286,.078,.273)
  if(!detail)return
  box(dark,0,1.228,1.996,1.224,.114,.208)
  for(const side of [-1,1])box(dark,side*.581,1.561,1.988,.103,.657,.159)
  light(0xffde98,0,1.812,1.964,.463,.032,.029)
  if(plan%2){
    box(0x7b462c,-.19,1.341,1.979,.158,.172,.095)
    for(let j=-2;j<=2;j++){
      const a=-j*.502
      box(j%2?0x4f9c51:0x2f6a43,-.19+.121*sin(a),1.391+.133*cos(a),1.988,
        .046,.261,.032,.23*j,0,-a)
    }
    box(dark,.348,1.466,1.993,.318,.035,.11)
    for(let j=0;j<3;j++)box([slate,ember,dark][j],.235+j*.073,1.557,1.989,.048,.164,.063,0,0,j===2?.274:0)
    box(dark,.096,1.544,2.047,.035,.621,.045)
  }else{
    box(0x4d2930,.153,1.445,1.962,.301,.327,.039)
    box(0xb15a39,.153,1.465,1.987,.246,.232,.037)
    box(slate,-.055,1.337,2.009,.84,.069,.098)
    box(dark,.017,1.439,2.027,.231,.157,.035,0,.14)
    box(0x853e24,-.295,1.428,2.005,.081,.108,.075)
    box(metal,-.296,1.493,2.003,.093,.017,.079)
  }
}

function habitat(k,ground,lot,detail){
  const {drum,oval,box,light}=k
  const trim=lot===homes[0]?teal:ember
  foundation(k,lot,ground,trim)
  drum(shell,0,1.26,0,1.798,1.58)
  drum(trim,0,1.022,0,1.82,.117)
  drum(slate,0,.541,0,1.843,.133)
  drum(slate,0,2.042,0,1.847,.097)
  oval(shell,0,2.07,0,1.8,1.32,1.8)
  const y=ground.height(lot.x,lot.z)
  for(let i=0;i<8;i++){
    k.origin(lot.x,y,lot.z,i*PI/4)
    if(i!==6)k.box(slate,0,.783,1.812,.64,.252,.039)
    if(i!==6&&detail)for(let j=0;j<3;j++)box(metal,0,.718+j*.066,1.835,.571,.023,.018)
    if(i!==6)cabin(k,i+(lot===homes[0]?0:1),detail)
    const a=(i+.5)*PI/4,x=sin(a),z=cos(a)
    k.origin(lot.x,y,lot.z)
    box(metal,1.813*x,1.33,1.813*z,.065,1.414,.063,a)
    if(!detail&&i%2)continue
    for(let j=0;j<5;j++){
      const b=(j+.5)*PI/10,r=1.803*cos(b)
      const length=.325*Math.hypot(1.81*sin(b),1.32*cos(b))
      box(j===2?slate:metal,x*r,2.07+1.32*sin(b),z*r,.067,length,.067,a,-Math.atan2(1.81*sin(b),1.32*cos(b)))
    }
  }
  drum(trim,0,3.292,0,.734,.133)
  drum(slate,0,3.391,0,.443,.098)
  drum(shell,0,3.457,0,.331,.081)
  if(detail){
    drum(dark,.415,3.594,.114,.031,.487)
    light(ember,.415,3.867,.114,.077,.095,.077)
  }
  // Both airlocks face the promenade.
  box(trim,-1.727,1.37,0,.584,1.956,1.297)
  box(slate,-1.774,1.36,0,.619,1.86,1.19)
  box(dark,-2.08,1.34,0,.07,1.69,.91)
  for(const side of [-1,1]){
    box(metal,-2.112,1.29,.208*side,.038,1.55,.384)
    box(dark,-2.144,1.591,.207*side,.037,.349,.297)
    box(glass,-2.17,1.591,.207*side,.024,.271,.239)
    light(mint,-2.19,1.669,.207*side,.016,.021,.182)
    if(detail)for(let j=0;j<3;j++)box(slate,-2.14,.729+j*.055,.219*side,.031,.021,.274)
  }
  light(amber,-2.086,2.246,0,.047,.079,1.04)
  for(let j=0;j<3;j++)box(slate,-2.12-.16*j,.335-.142*j,0,.216,.264,1.13)
  for(const side of [-1,1]){
    const z=side*1.065
    box(slate,-1.597,.583,z,.468,.33,.749)
    box(metal,-1.597,.765,z,.508,.079,.791)
    for(let j=-1;j<=1;j++){
      oval(j?0x378e64:0x89b852,-1.657,.896,z+j*.199,.18,j ? .178 : .26,.157)
      light(j?amber:mint,-1.771,j ? .987 : 1.053,z+j*.199,.052,.061,.077)
    }
    if(lot===homes[1]||side===1)light(ice,-2.148,1.037,lot===homes[1]?side*.079:0,.022,.188,.069)
  }
}

function terminal(k,ground){
  const {box,drum,light}=k
  foundation(k,antenna,ground,teal)
  drum(slate,0,1.04,0,.64,1.12)
  drum(shell,0,1.61,0,.77,.29)
  drum(dark,0,2.79,0,.248,2.22)
  for(let i=0;i<4;i++){
    const a=i*PI/2,x=sin(a),z=cos(a)
    box(shell,.61*x,1.89,.61*z,.161,2.89,.182,a,-.21)
    light(mint,.678*x,1.09,.678*z,.291,.219,.052,a)
  }
  for(const y of [2.36,3.38,3.86])drum(ember,0,y,0,.46,.147)
  const {x,z}=dock
  k.origin(x,ground.height(x,z),z)
  drum(slate,0,-.19,0,2.68,.92)
  drum(metal,0,.281,0,2.75,.094)
  drum(dark,0,.342,0,2.59,.047)
  drum(amber,0,.366,0,1.94,.018)
  drum(slate,0,.377,0,1.82,.014)
  for(let i=0;i<24;i++){
    const a=i*turn/24
    box(i%2?metal:ember,2.341*sin(a),.371,2.341*cos(a),.396,.016,.192,a)
    if(i%2===0)light(i%6?mint:amber,2.65*sin(a),.344,2.65*cos(a),.31,.055,.09,a)
  }
  for(const s of [-1,1])box(shell,.636*s,.391,0,.248,.018,1.89)
  box(shell,0,.391,0,1.23,.018,.237)
  for(let j=0;j<4;j++){
    const rise=.292-j*.085
    box(slate,0,rise,-2.676-.156*j,1.246,.158,.195)
    for(const sign of [-1,1])light(mint,sign*.541,rise+.08,-2.73-.156*j,.102,.016,.044)
  }
  for(const sign of [-1,1]){
    box(dark,sign*.754,.238,-2.751,.23,.65,.252)
    box(ember,sign*.754,.426,-2.751,.251,.107,.265)
    light(amber,sign*.754,.563,-2.751,.187,.092,.209)
  }
}

function observatory(k,ground){
  const {drum,oval,box,light}=k
  foundation(k,lab,ground,glass)
  drum(shell,0,1.39,0,1.59,1.84)
  drum(dark,0,1.64,0,1.637,.715)
  drum(glass,0,2.32,0,1.722,.21)
  for(let i=0;i<12;i++){
    const a=i*turn/12
    box(metal,1.623*sin(a),1.346,1.623*cos(a),.108,1.708,.186,a)
    const b=a+PI/12
    light(ice,1.626*sin(b),1.68,1.626*cos(b),.539,.28,.044,b)
  }
  oval(shell,0,2.38,0,1.53,.945,1.53)
  drum(slate,0,3.244,0,.666,.27)
  box(dark,.04,1.24,-1.583,.89,1.74,.297)
  box(amber,.04,2.122,-1.698,1.22,.144,.323)
  box(glass,.04,1.381,-1.732,.688,1.24,.071)
  light(mint,.04,1.587,-1.775,.433,.146,.019)
  for(let j=0;j<3;j++)box(metal,.04,.335-.142*j,-1.784-.164*j,1.02,.264,.217)
}

function mill(k,ground){
  const {box,drum,light}=k
  foundation(k,factory,ground,ember)
  box(slate,0,1.41,0,2.66,1.86,2.2)
  box(ember,0,2.38,0,2.729,.223,2.261)
  box(shell,0,2.54,0,2.796,.13,2.31)
  for(const s of [-1,1]){
    const x=s*.77,h=s===1?1.61:.93
    drum(dark,x,2.57+h*.5,.39,.326,h)
    drum(metal,x,2.72,.39,.463,.234)
    drum(ember,x,2.52+h,.39,.376,.23)
    drum(dark,x,2.682+h,.39,.34,.139)
    box(shell,1.24*s,1.41,-1.1,.213,1.791,.24)
    light(amber,.893*s,2.099,-1.119,.521,.131,.094)
    for(let i=0;i<5;i++)box(metal,1.35*s,1.03+.197*i,.107,.083,.076,1.22)
  }
  box(dark,0,1.195,-1.16,1.979,1.36,.198)
  box(metal,0,.566,-1.35,2.25,.145,.57)
}

const lanterns=[[159.21,159.66],[162.32,163.86],[159.19,166.25],[162.3,171.48]]
function streets(k,ground,end,detail){
  // The shuttle apron meets the main street at the northern roundabout.
  for(let j=0;j<8;j++){
    const x=156.335+.424*j,z=157.647+1.04*smooth(1,8,j)
    const angle=-.326*sin(j*PI/7)
    k.origin(x,ground.height(x,z),z,angle)
    k.box(j%2?metal:0x7f888d,0,-.047,0,.408,.138,1.123)
    for(const s of [-1,1])k.light(amber,0,.033,s*.448,.218,.022,.052)
  }
  for(const [x,z] of lanterns){
    if(z>end+.92)continue
    const side=x<laneX?1:-1
    k.origin(x,ground.height(x,z),z)
    k.box(slate,0,.165,0,.221,.409,.246)
    k.box(ember,0,.312,0,.243,.084,.272)
    k.box(dark,0,1.224,0,.078,1.752,.084)
    k.box(metal,.183*side,2.037,0,.58,.136,.221,0,0,.08*side)
    k.light(amber,.316*side,1.973,0,.267,.079,.177)
  }
  if(!detail)return
  // Ground-level planters leave the path and the corals to its west clear.
  for(let i=0;i<18;i++){
    const side=i%2?-1:1
    const x=laneX+side*(1.772+.18*sin(i*27)),z=159.324+i*.89
    if(z>end||side===1&&homes.some(h=>Math.abs(h.z-z)<1.33))continue
    k.origin(x,ground.height(x,z),z,i*2.4)
    for(let n=0;n<6;n++){
      const a=n*turn/6
      k.box(n%2?0x517738:0x95ae47,.082*sin(a),.116,.082*cos(a),.089,.327,.035,a,.534+.433*sin(i*22+n))
    }
    if(i%3===2)continue
    k.box(0x457745,0,.191,0,.029,.426,.031)
    for(let n=0;n<5;n++){
      const a=n*turn/5
      k.box(i%2?0xe5565c:0xf4b944,.059*sin(a),.415,.059*cos(a),.092,.158,.047,a,.884)
    }
  }
}

function lamplight(fx,ground,lots,night){
  if(!night)return
  for(const lot of homes){
    if(!lots.includes(lot))continue
    const y=ground.height(lot.x,lot.z)
    fx.glow(lot.x-2.16,y+2.236,lot.z,1.74,.892,amber,.43*night)
    fx.pool(lot.x-2.76,y-.133,lot.z,1.47,amber,.36*night)
  }
  const end=streetEnd(lots)
  for(const [x,z] of lanterns){
    if(z>end+.92)continue
    const u=x+(x<laneX ? .316 : -.316)
    fx.glow(u,ground.height(x,z)+1.954,z,1.17,.987,amber,.68*night)
    fx.pool(u,ground.height(u,z)+.084,z,2.17,amber,.369*night)
  }
}
const streetEnd=lots=>lots.includes(factory)?175:lots.includes(lab)?173:lots.includes(homes[1])?169:163

function district(k,ground,lots,detail){
  for(const lot of lots){
    if(lot===antenna)terminal(k,ground)
    else if(lot===lab)observatory(k,ground)
    else if(lot===factory)mill(k,ground)
    else if(lot!==dock)habitat(k,ground,lot,detail)
  }
  if(!lots.includes(antenna))return
  const end=streetEnd(lots)
  streets(k,ground,end,detail)
  for(let z=158;z<=end;z++){
    // Fit the two banks independently where the avenue bends over the slope.
    for(const side of [-1,1]){
      const x=laneX+side*.731
      const pitch=-Math.atan(ground.height(x,z+.5)-ground.height(x,z-.5))
      const roll=Math.atan((ground.height(x+.633,z)-ground.height(x-.633,z))/1.266)
      k.origin(x,ground.height(x,z),z)
      k.box(z%4?0x6f7478:0x879094,0,-.053,0,1.285,.154,.965,0,pitch,roll)
      if(z%2===0)k.light(amber,.55*side,.034+.55*side*sin(roll),0,.061,.021,.303,0,pitch,roll)
    }
    const pitch=-Math.atan(ground.height(laneX,z+.5)-ground.height(laneX,z-.5))
    k.origin(laneX,ground.height(laneX,z),z)
    k.box(slate,0,.019,0,.224,.062,.954,0,pitch)
    k.light(z%5?mint:amber,0,.057,0,.071,.023,.652,0,pitch)
  }
}

function machinery(k,ground,t,clock){
  const {origin,drum,box,light,oval}=k
  if(t.station){
    origin(antenna.x,ground.height(antenna.x,antenna.z)+4.08,antenna.z,
      -2.08+sin(clock*.34)*.72,.85+sin(clock*.28)*.15)
    drum(dark,0,0,0,.44,.38)
    oval(metal,0,.096,0,1.03,.286,1.03)
    drum(shell,0,.343,0,1.022,.103)
    drum(slate,0,.392,0,.929,.052)
    drum(glass,0,.42,0,.726,.04)
    drum(metal,0,.756,0,.068,.87)
    for(const side of [-1,1])box(shell,.367*side,.797,0,.056,1.134,.059,0,0,.703*side)
    light(mint,0,1.218,0,.18,.166,.18)
  }
  if(t.lab){
    origin(lab.x,ground.height(lab.x,lab.z)+3.48,lab.z,clock*.148,1.01+.148*sin(clock*.41))
    drum(glass,0,.45,0,.495,1.69)
    drum(shell,0,.833,0,.513,.616)
    drum(dark,0,1.37,0,.575,.244)
    drum(teal,0,1.5,0,.461,.025)
    light(ice,0,1.519,0,.498,.026,.145)
  }
  if(t.factory){
    origin(factory.x,ground.height(factory.x,factory.z),factory.z)
    const sweep=sin(clock*1.71)*.706
    box(metal,sweep,1.494,-1.392,.153,.648,.143)
    box(ember,sweep,1.217,-1.392,.364,.244,.281)
    light(mint,sweep,1.054,-1.392,.192,.073,.177)
    for(let i=0;i<3;i++){
      const x=(clock*.364+.673*i)%2.019-1.009
      box(ember,x,.813,-1.377,.32,.337,.278)
      box(metal,x,.814,-1.377,.088,.366,.283)
    }
  }
}

// 14-second shuttle schedule. The cabin locks onto the pad before the
// sliding hatches open, then stays put until the last walker clears the deck.
function transport(k,ground,seconds,fx,low){
  const {box,oval,drum,light}=k
  const air=altitude(seconds),sign=seconds<7?1:-1
  const open=smooth(3.82,4.65,seconds)-smooth(9.47,10.25,seconds)
  const ramp=smooth(3.71,4.53,seconds)-smooth(9.58,10.36,seconds)
  const h=ground.height(dock.x,dock.z)+.397
  const pos=shuttlePosition(seconds,shipAt,h)
  const yaw=PI/2+sign*air*.53
  const shock=seconds>3.68?Math.sin((seconds-3.68)*15)*Math.exp((3.68-seconds)*6):0
  k.origin(pos.x,pos.y,pos.z,yaw,sign*air*.065)
  oval(slate,-.243,1.031,0,1.512,.845,1.21)
  oval(shell,-.204,1.554,0,1.572,1.219,1.26)
  oval(dark,-.716,1.958,0,1.295,.673,1.176)
  oval(glass,-.774,1.981,0,1.26,.589,1.125)
  drum(ember,-.183,2.686,0,.52,.166)
  drum(dark,-.183,2.821,0,.337,.135)
  box(ember,.97,1.329,0,.761,2.071,1.721)
  box(dark,1.156,1.268,0,.53,1.813,1.373)
  box(slate,1.359,2.307,0,.237,.195,1.6)
  light(amber,1.49,2.312,0,.022,.068,.944)
  if(fx){
    fx.shadow(pos.x,h+.022,pos.z,3.88,.51*(1-smooth(0,5,pos.y-h)))
    fx.glow(pos.x,pos.y+2.31,pos.z-1.57,.92,.38,amber,.44)
  }
  for(const side of [-1,1]){
    const z=side*(.344+.598*open)
    box(slate,1.455,1.238,z,.118,1.731,.685)
    box(shell,1.482,1.238,z,.084,1.607,.623)
    box(ember,1.529,.816,z,.018,.135,.611)
    box(dark,1.529,1.632,z,.054,.432,.439)
    box(glass,1.559,1.632,z,.027,.307,.341)
    light(mint,1.574,1.704,z,.012,.032,.236)
    box(dark,1.538,1.117,z-.193*side,.059,.187,.047)
    light(amber,1.43,.537,.624*side,.026,.071,.093)
    for(let j=0;j<3;j++)box(slate,1.54,.6-.051*j,z,.027,.023,.29)
    box(ember,-.173,1.012,1.38*side,1.542,.377,1.13)
    drum(slate,-.183,1.329,1.676*side,.444,1.262)
    drum(shell,-.183,1.526,1.676*side,.478,.821)
    drum(ember,-.183,1.254,1.676*side,.483,.126)
    drum(slate,-.183,1.876,1.676*side,.482,.077)
    oval(ember,-.183,1.918,1.676*side,.448,.298,.448)
    drum(dark,-.183,.635,1.676*side,.448,.282)
    drum(metal,-.183,.548,1.676*side,.462,.061)
    drum(ember,-.183,.766,1.676*side,.428,.057)
    box(slate,.286,1.547,1.676*side,.055,.528,.299)
    for(let i=0;i<4;i++)box(metal,.322,1.399+i*.087,1.676*side,.048,.039,.216)
    light(side>0?mint:amber,-.183,1.57,2.134*side,.344,.089,.037)
    for(const x of [-.58,0,.58])light(ice,x,1.777,side*(1.238-.16*Math.abs(x+.2)),.209,.162,.094)
    for(const x of [-.93,.924]){
      const length=.919+.112*shock-.25*smooth(.01,.35,air)
      box(slate,x,.895-.5*length,1.004*side,.177,length,.162,0,.322*side)
      drum(dark,x,.996-length,1.123*side,.292,.145)
      drum(metal,x,1.09-length,1.123*side,.194,.071)
    }
    const jet=1-smooth(3.34,3.95,seconds)+smooth(10.09,10.68,seconds)
    if(jet>0){
      const length=Math.min(2.41,.498+pos.y-h)*jet*(.944+.053*sin(52*seconds+side))
      light(ice,-.183,.496-length*.425,1.676*side,.221*jet,length*.82,.224*jet)
      if(fx){
        const x=pos.x-.183*cos(yaw)+1.676*side*sin(yaw)
        const z=pos.z+.183*sin(yaw)+1.676*side*cos(yaw)
        fx.glow(x,pos.y+.52,z,1.68,1.19,ice,.95*jet)
        fx.glow(x,pos.y+.49-.5*length,z,1.17,length*1.47,mint,.8*jet)
        fx.pool(x,h+.039,z,2.45,ice,jet*.86*(1-smooth(0,3,pos.y-h)))
      }
    }
  }
  if(ramp>0){
    for(let i=0;i<5;i++){
      const x=1.41+(.114+.227*i)*ramp,y=.329-.081*i*ramp
      box(slate,x,y,0,.256*ramp,.106,1.081)
      box(metal,x,y+.063,0,.212*ramp,.023,.84)
      for(const s of [-1,1])light(amber,x+.08*ramp,y+.06,.477*s,.048*ramp,.021,.083)
    }
    for(const s of [-1,1])box(ember,1.941-.53*(1-ramp),.157+.192*(1-ramp),s*.549,
      1.217*ramp,.091,.057,0,0,-.343)
  }
  k.origin(dock.x,h,dock.z)
  const pulse=Math.floor(seconds*9)%12
  for(let i=0;i<12;i++){
    const a=i*PI/6
    light(i===pulse||i===(pulse+6)%12?ice:ember,2.5*sin(a),.009,2.5*cos(a),.306,.025,.079,a)
  }
  if(!fx)return
  const start=seconds<7?2.26:10.06
  const dust=smooth(start,start+.61,seconds)-smooth(start+1.13,start+2.52,seconds)
  if(dust>0){
    const count=low?10:24
    for(let i=0;i<count;i++){
      const age=((seconds-start)*.789+i*.38196)%1
      const angle=i*2.4+.14*age,r=1.63+age*2.74
      const x=dock.x+r*sin(angle),z=dock.z+r*cos(angle)
      const y=.081+age*(.49+.197*sin(22*i))
      fx.dust(x,Math.max(h-.19,ground.height(x,z))+y,z,1.34+1.29*age,.38+.97*age,
        dust*sin(age*PI)*(low?.64:.44))
    }
  }
}

// Each wave has its own lane. This prevents a later group joining right on
// top of the first if the two requests happen exactly one lap apart.
const laneX=160.75,north=160.04,south=172.32,straight=south-north
const stride=1.32,spacing=.917,firstOut=4.75
const aisle=3.17-1.39,corner=.82,arc=corner*PI/2
function walk(k,ground,index,joined,time,player,fx){
  const {box,oval,light}=k
  const laneR=index<4 ? .55 : 1.25,bend=PI*laneR,circuit=2*(straight+bend)
  // Spread the file out smoothly into four patrol positions. The final phase
  // depends only on saved simulation time and the resident's permanent ID.
  const order=index%4
  let d=9+(3-order)*circuit/4+time*stride
  if(joined!==undefined){
    const age=(time-joined)*stride,lead=age+order*spacing*stride
    const gap=circuit/4-spacing*stride
    const laps=Math.round((d-age+(order-1.5)*gap)/circuit)
    d=age+(d-age-laps*circuit)*smooth(7,63,lead)
  }
  // The open hatch faces north. Turn east onto the planted avenue before
  // joining the appropriate lane, with enough room for a second wave.
  const left=laneX-laneR,gate=dock.x+corner
  const enter=aisle+arc+(index<4?4.21:3.87)
  let x,z,yaw,rest=0
  if(d<aisle){
    x=dock.x
    z=dock.z-1.39-d
    yaw=PI
  }else if(d<aisle+arc){
    const a=(d-aisle)/corner
    x=gate-corner*cos(a)
    z=dock.z-3.17-corner*sin(a)
    yaw=PI-a
  }else if(d<enter){
    const u=(d-aisle-arc)/(enter-aisle-arc)
    const v=dock.z-3.17-corner
    x=gate+(laneX-gate)*u
    z=v+(north-laneR-v)*smooth(0,1,u)
    yaw=Math.atan2(laneX-gate,(north-laneR-v)*6*u*(1-u))
  }else{
    // Four short work stops per circuit. Blend them in only after the file
    // has spread out, keeping a clear lane for arriving crew.
    let s=(d-enter+circuit-bend*.5)%circuit
    const shift=(s-2.06)*4/circuit,u=shift-Math.floor(shift)
    const stop=joined===undefined?1:smooth(43,63,(time-joined+order*spacing)*stride)
    const q=Math.max(0,.8-u)
    const eased=u<.12?u*u/.1632:u<.68?(u-.06)/.68:1-q*q/.1632
    s=(s+(eased-u)*circuit*.25*stop+circuit)%circuit
    rest=(smooth(.68,.82,u)-smooth(.965,1,u))*stop
    if(s<straight){
      x=laneX+laneR;z=north+s;yaw=0
    }else if(s<straight+bend){
      const a=(s-straight)/laneR
      x=laneX+laneR*cos(a);z=south+laneR*sin(a);yaw=-a
    }else if(s<2*straight+bend){
      x=left;z=south-(s-straight-bend);yaw=PI
    }else{
      const a=(s-2*straight-bend)/laneR
      x=laneX-laneR*cos(a);z=north-laneR*sin(a);yaw=PI-a
    }
    const face=(x>laneX?PI/2:-PI/2)-yaw
    yaw+=Math.atan2(sin(face),cos(face))*rest
  }
  const floor=ground.height(x,z)
  const onDeck=d<aisle
  const y=onDeck?T.MathUtils.lerp(ground.height(dock.x,dock.z)+.399,floor,smooth(1.24,aisle,d))
    +.395*(1-smooth(0,1.05,d)):floor+.024
  if(fx)fx.shadow(x,y+.031,z,.796,.48)
  const phase=d*turn*Math.round(circuit)/circuit,step=sin(phase)*(1-rest),hip=.606+.029*Math.abs(step)
  const trim=badges[index],wave=player&&Math.hypot(player.x-x,player.z-z)<2.96?1:0
  k.origin(x,y,z,yaw)
  box(slate,0,hip,0,.299,.162,.252)
  oval(shell,0,hip+.209,0,.212,.265,.172)
  box(trim,0,hip+.202,.127,.293,.233,.09)
  box(slate,0,hip+.185,.179,.194,.126,.021)
  light(mint,0,hip+.211,.193,.152,.028,.019)
  box(slate,0,hip+.235,-.165,.298,.393,.137)
  box(trim,0,hip+.282,-.24,.251,.172,.045)
  oval(shell,0,hip+.61,0,.23,.237,.227)
  oval(dark,0,hip+.613,.089,.211,.173,.173)
  oval(glass,0,hip+.609,.115,.202,.142,.159)
  light(ice,.069,hip+.662,.262,.068,.029,.019)
  for(const side of [-1,1]){
    const leg=step*side,toe=leg*.192,lift=Math.max(0,side*cos(phase))*.103*(1-rest)
    const knee=.356+lift*.65,reach=toe*.5+.05+lift*.6
    const contact=onDeck?0:ground.height(x+side*.093*cos(yaw)+toe*sin(yaw),
      z-side*.093*sin(yaw)+toe*cos(yaw))-floor
    const ankle=.09+lift+contact
    box(slate,side*.093,(hip+knee)*.5,reach*.5,.131,Math.hypot(hip-knee,reach),.137,0,-Math.atan2(reach,hip-knee))
    box(shell,side*.093,(knee+ankle)*.5,(reach+toe)*.5,.143,Math.hypot(knee-ankle,reach-toe),.151,0,Math.atan2(reach-toe,knee-ankle))
    box(trim,side*.093,knee,reach,.144,.113,.161)
    box(dark,side*.093,ankle,toe+.031,.158,.167,.22)
    oval(trim,side*.217,hip+.338,0,.095,.099,.111)
    const liftArm=side===1&&wave
    const pitch=liftArm?-2.56-.213*sin(time*8):leg*.442-.127-.83*rest
    const armY=hip+.307,armZ=-.034
    box(shell,side*.251,armY-.196*cos(pitch),armZ-.196*sin(pitch),.119,.415,.137,0,pitch)
    oval(slate,side*.251,armY-.422*cos(pitch),armZ-.422*sin(pitch),.078,.098,.082)
    box(trim,side*.223,hip+.631,0,.035,.131,.097)
  }
  if(rest>.85&&!wave){
    box(dark,0,hip+.115,.338,.458,.203,.029,0,-.5)
    light(mint,0,hip+.115,.32,.37,.128,.026,0,-.5)
  }
}

export function createSettlers(scene,ground){
  const root=new T.Group()
  root.name='남동쪽 이주 기지'
  root.visible=false
  scene.add(root)
  const joined=[]
  const clip=new T.Matrix4(),view=new T.Frustum()
  const town=new T.Box3(new T.Vector3(153,3,155),new T.Vector3(168,11,179))
  const approach=new T.Box3(new T.Vector3(143,4,150),new T.Vector3(159,28,172))
  let kit,fx,layout,last,drive,flight,roster,detail
  function reset(){
    root.visible=false
    layout=null
    joined.length=0
    last=-Infinity
    drive=0
    detail=false
    flight=null
    roster=0
  }
  reset()
  function render(e,t,time,hour,low=false,context={}){
    const lots=settlementSites(t)
    if(!lots.length){
      if(layout)reset()
      return
    }
    const arrival=t.station&&Number.isFinite(t.arrival)?t.arrival:null
    const n=Math.min(7,t.settlers||0)
    const clock=Number.isFinite(t.elapsed)?t.elapsed:time
    const seconds=14*arrival
    let count=n
    if(arrival!==null)for(let j=0;j<t.incoming&&n+j<7;j++){
      const walking=seconds-firstOut-j*spacing
      if(walking<0)break
      joined[n+j]=clock-walking
      count++
    }
    const camera=context.camera
    if(camera?.isCamera){
      camera.updateMatrixWorld()
      view.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      if(!view.intersectsBox(town)&&!(arrival!==null&&view.intersectsBox(approach))){
        root.visible=false
        return
      }
    }
    kit??=workshop(root)
    fx??=atmosphere(root)
    root.visible=true
    const night=kit.lighting(hour,t,low,context)
    const dist=camera?.position ? (camera.position.x-laneX)**2+(camera.position.z-165)**2 : 0
    const close=dist<((low?17:26)+(detail?3:0))**2
    const rebuild=layout!==lots||close!==detail
    if(!rebuild&&low&&flight===arrival&&roster===n&&time>=last&&time-last<1/24)return
    if(t.powered&&Number.isFinite(last))drive+=Math.max(0,time-last)
    last=time
    flight=arrival
    roster=n
    kit.start(rebuild)
    if(rebuild){
      detail=close
      district(kit,ground,lots,detail)
      kit.lock()
      layout=lots
    }
    machinery(kit,ground,t,drive)
    fx.begin()
    if(detail)lamplight(fx,ground,lots,night)
    if(arrival!==null)transport(kit,ground,seconds,fx,low)
    if(dist<(low?1600:3600)||arrival!==null){
      for(let i=0;i<count;i++)walk(kit,ground,i,joined[i],clock,context.pilot,detail?fx:null)
    }
    fx.finish()
    kit.flush(rebuild)
  }
  function dispose(){
    reset()
    kit?.dispose()
    fx?.dispose()
    root.removeFromParent()
  }
  return {render,reset,dispose}
}
