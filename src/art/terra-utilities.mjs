import * as T from 'three'
import {delta,random} from '../planet/terrain.mjs'

// Leave the rover's west exit clear. Even the intake is on the dry shelf above
// the full lake, and the harvest camera approaches from the south.
const site=(kind,x,z,radius)=>Object.freeze({kind,x,z,radius})
export const utilityPlots=Object.freeze({
  water:site('water',126.1,134.2,1.08),
  oxygen:site('oxygen',131,134.64,1),
  refinery:site('refinery',128.5,129.4,1.15)
})
const pads=Object.values(utilityPlots)
const layouts=Array.from({length:8},(_,mask)=>Object.freeze(pads.filter((_,i)=>mask&(1<<i))))
const layout=u=>(u?.water===true?1:0)|(u?.oxygen===true?2:0)|(u?.refinery===true?4:0)
export const utilitySites=u=>layouts[layout(u)]
const tau=Math.PI*2,{sin,cos}=Math
const enamel=0xe6e8dc,steel=0x748794,ink=0x192837,amber=0xff802c
const mint=0x53f6cf,blue=0x158bd1,brass=0xc58145,ice=0xffe2ac
const indicator=1,lamp=2,gauge=3,rotor=4,piston=5,liquid=6,hot=7,stripe=8,feed=9
const clamp=x=>Math.min(1,Math.max(0,x||0))

// All the housings and moving parts share one surface. A build changes the
// active index ranges, while the machinery only changes three small uniforms.
function plant(ground,floors,uniforms){
  const block=new T.BoxGeometry(),column=new T.CylinderGeometry(1,1,1,14)
  const pipe=new T.CylinderGeometry(1,1,1,7),cap=new T.SphereGeometry(1,12,6)
  const rim=new T.TorusGeometry(1,.066,5,18)
  const position=[],color=[],control=[],sections=[]
  const q=new T.Quaternion(),rot=new T.Euler(),v=new T.Vector3(),up=new T.Vector3(0,1,0)
  const tint=new T.Color()
  let id,origin,indices
  function section(k,mask=1<<k){
    id=k
    origin=pads[k]
    indices=[]
    sections.push({mask,indices})
  }
  function part(shape,c,x,y,z,w,h,d,tag=0,data=0){
    const first=position.length/3,p=shape.attributes.position
    tint.set(c)
    for(let i=0;i<p.count;i++){
      v.set(p.getX(i)*w,p.getY(i)*h,p.getZ(i)*d).applyQuaternion(q)
      position.push(x+v.x+origin.x,y+v.y+floors[id],z+v.z+origin.z)
      color.push(tint.r,tint.g,tint.b)
      control.push(id,tag,data)
    }
    for(const index of shape.index.array)indices.push(first+index)
    q.identity()
  }
  function box(c,x,y,z,w,h,d,tag=0,data=0,yaw=0,roll=0){
    q.setFromEuler(rot.set(0,yaw,roll,'YXZ'))
    part(block,c,x,y,z,w,h,d,tag,data)
  }
  function tank(c,x,y,z,r,h,tag=0,data=0){
    part(column,c,x,y,z,r,h,r,tag,data)
  }
  function oval(c,x,y,z,r,h){
    part(cap,c,x,y,z,r,h,r)
  }
  function tube(c,a,b,r,tag=0,data=0){
    v.set(b[0]-a[0],b[1]-a[1],b[2]-a[2])
    const h=v.length()
    q.setFromUnitVectors(up,v.normalize())
    part(pipe,c,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,h,r,tag,data)
  }
  function plinth(k,r){
    section(k)
    tank(ink,0,.015,0,r,.31)
    tank(steel,0,.184,0,r*.97,.056)
    tank(enamel,0,.268,0,r*.93,.126)
    tank(amber,0,.328,0,r*.94,.046,stripe)
    for(let j=0;j<8;j++){
      const a=tau*j/8
      box(ink,r*.935*sin(a),.175,r*.935*cos(a),.164,.315,.097,0,0,a)
      box(ice,r*.986*sin(a),.261,r*.986*cos(a),.098,.048,.012,lamp,0,a)
    }
    const z=r*.84
    box(ink,0,.536,z,.72,.39,.186)
    box(steel,0,.524,z+.102,.655,.328,.042)
    box(ink,0,.537,z+.129,.593,.245,.025)
    box(mint,0,.586,z+.147,.482,.053,.018,indicator)
    for(let j=0;j<6;j++)box(mint,(j-2.5)*.083,.485,z+.147,.067,.056,.018,gauge,(j+.6)/6)
  }

  // Ice intake, inspection glass and positive-displacement water pump.
  plinth(0,.958)
  const wx=-.193,wz=-.048
  tank(ink,wx,.457,wz,.516,.218)
  tank(blue,wx,.565,wz,.472,.057)
  tank(0x14bbdc,wx,1.128,wz,.401,1.09,liquid,floors[0]+.583)
  for(let i=0;i<5;i++){
    const a=i*tau/5+Math.PI,s=sin(a),c=cos(a)
    box(ink,wx+.455*s,1.15,wz+.455*c,.057,1.16,.06,0,0,a)
    box(enamel,wx+.488*s,1.15,wz+.488*c,.034,1.116,.018,0,0,a)
  }
  tank(ink,wx,1.758,wz,.502,.118)
  tank(enamel,wx,1.855,wz,.491,.114)
  oval(steel,wx,1.915,wz,.435,.135)
  tank(ink,wx,2.032,wz,.22,.112)
  tank(mint,wx,2.103,wz,.142,.047,indicator)
  for(let i=0;i<7;i++)box(ice,wx-.191,.71+i*.138,wz+.403,i%2?.05:.099,.021,.015,lamp,0,-.476)
  tank(steel,.562,.642,0,.189,.612)
  tank(ink,.562,.961,0,.221,.113)
  tank(enamel,.562,1.22,0,.093,.596,piston)
  tank(amber,.562,1.44,0,.174,.124,piston)
  tank(ink,.562,1.763,0,.201,.209)
  tube(brass,[.562,1.819,0],[.162,1.819,0],.055)
  tube(steel,[.562,.644,0],[.562,.644,-.537],.066)
  tube(brass,[.562,.644,-.537],[.562,-.153,-.537],.067)

  // Two pressure bottles and a caged air circulator facing the glasshouse.
  plinth(1,.907)
  for(const side of [-1,1]){
    const x=side*.325
    tank(ink,x,.461,-.2,.312,.22)
    tank(enamel,x,1.167,-.2,.279,1.247)
    oval(enamel,x,1.785,-.2,.277,.213)
    for(const h of [.731,1.49,1.64])tank(h===1.64?blue:steel,x,h,-.2,.287,.071,stripe)
    tank(ink,x,2.009,-.2,.128,.143)
    tank(mint,x,2.101,-.2,.099,.053,indicator)
    tube(steel,[x,2,-.2],[side*.714,2,-.2],.039)
    tube(steel,[side*.714,2,-.2],[side*.714,.49,-.2],.039)
    box(ink,side*.574,1.161,.26,.192,.788,.283)
    for(let j=0;j<8;j++)box(steel,side*.574,.874+j*.082,.417,.164,.033,.049)
  }
  box(ink,0,1.152,.213,.956,.934,.334)
  tube(0x0c1e2a,[0,1.152,.32],[0,1.152,.448],.46)
  for(let j=0;j<7;j++){
    const a=j*tau/7
    box(j%2?enamel:steel,.267*sin(a),1.152+.267*cos(a),.479,.102,.308,.023,rotor,0,0,-a+.28)
  }
  part(rim,enamel,0,1.152,.493,.45,.45,.45)
  part(rim,mint,0,1.152,.539,.357,.357,.357,indicator)
  tube(amber,[0,1.152,.454],[0,1.152,.58],.105,stripe)
  for(let i=-2;i<=2;i++)box(ink,0,1.152+.141*i,.562,.888-.087*i*i,.023,.02)

  // An insulated cracking column, two feed drums and cooling fins.
  plinth(2,1.034)
  tank(ink,0,.514,-.291,.393,.357)
  tank(steel,0,1.438,-.291,.316,1.578)
  tank(enamel,0,2.269,-.291,.363,.276)
  for(let i=0;i<7;i++){
    tank(ink,0,1.261+i*.122,-.291,.39,.053)
    tank(0xff802f,0,1.322+i*.122,-.291,.331,.039,hot,i)
  }
  oval(ink,0,2.398,-.291,.333,.125)
  tank(steel,0,2.58,-.291,.178,.239)
  tank(ink,0,2.732,-.291,.226,.083)
  tank(amber,0,2.803,-.291,.11,.065,indicator)
  for(const side of [-1,1]){
    const x=side*.463
    tank(ink,x,.522,.218,.306,.327)
    tank(0xf58639,x,.952,.218,.263,.761,stripe)
    oval(enamel,x,1.334,.218,.265,.148)
    tank(ink,x,1.47,.218,.13,.086)
    for(let j=0;j<3;j++)tank(j===1?enamel:ink,x,.643+.286*j,.218,.277,.086)
    tube(brass,[x,1.47,.218],[x,1.836,.218],.039)
    tube(brass,[x,1.836,.218],[0,1.836,-.088],.039)
    tube(steel,[x,2.256,-.291],[x,.318,-.291],.068)
    tube(steel,[x,2.256,-.291],[0,2.256,-.291],.068)
    box(ice,x,1.692,.227,.175,.041,.103,lamp)
  }
  box(ink,0,1.121,.462,.236,.713,.179)
  for(let j=0;j<8;j++)box(amber,0,.86+j*.071,.561,.171,.043,.014,gauge,-(j===0?1/99:j/8))

  // Flush supply and return lines leave the rover route open. The glasshouse
  // has its own trunk. Other pipes require both endpoints to be built.
  function connect(k,to,mask){
    section(k,mask)
    const dx=to.x-origin.x,dz=to.z-origin.z
    const n=Math.ceil(Math.hypot(dx,dz)/.615),a=Math.atan2(dx,dz)
    for(let j=0;j<n;j++){
      const sample=(i,side)=>{
        const x=dx*i/n+side*.063*cos(a),z=dz*i/n-side*.063*sin(a)
        return [x,ground.height(origin.x+x,origin.z+z)+.036-floors[k],z]
      }
      for(const s of [-1,1])tube(s===1?steel:brass,sample(j,s),sample(j+1,s),.042)
      const [x,y,z]=sample(j+.5,0)
      box(ink,x,y,z,.264,.091,.098,0,0,a)
      box(mint,x,y+.051,z,.146,.013,.059,feed,j/n,a)
    }
  }
  connect(0,pads[1],3)
  connect(0,pads[2],5)
  connect(1,pads[2],6)
  connect(1,{x:131.7,z:139.45},2)
  for(const geo of [block,column,pipe,cap,rim])geo.dispose()
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(color,3))
  geometry.setAttribute('control',new T.Float32BufferAttribute(control,3))
  const buffer=new T.Uint16BufferAttribute(sections.flatMap(s=>s.indices),1)
  geometry.setIndex(buffer)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  const mesh=new T.Mesh(geometry,casing(uniforms))
  mesh.name='Life support · generators and service lines'
  mesh.receiveShadow=true
  function select(mask){
    let offset=0
    for(const s of sections)if((s.mask&mask)===s.mask){
      buffer.array.set(s.indices,offset)
      offset+=s.indices.length
    }
    buffer.needsUpdate=true
    geometry.setDrawRange(0,offset)
  }
  return {mesh,select}
}

// One clock per machine keeps the fan and piston still while another machine
// is using the shared 1 kW supply. A broken unit has its own warning circuit.
function casing(uniforms){
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.545,metalness:.19})
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    const header='varying vec3 workLight; varying vec3 pilotRay;\n'
    shader.vertexShader=header+`
      attribute vec3 control;
      uniform vec4 machines[3],shiftClock,utilityPilot;
      uniform vec2 impeller;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec4 unit=machines[int(control.x)];
      float type=control.y,drive=unit.x,mode=unit.z;
      float blink=.59+.36*sin(shiftClock.x*5.);
      float glow=0.;
      bool broken=mode<0.;
      bool spinning=mode>.9;
      pilotRay=-(viewMatrix*vec4(utilityPilot.xyz,1.)).xyz*utilityPilot.w;
      if(type==1.){
        vColor.rgb=broken?vec3(1.,.022,.008):mode>.45?vec3(.052,1.,.68):
          mode>.0?vec3(.18,.47,.69):vec3(.148,.081,.028);
        glow=broken?blink*2.:spinning?1.38:mode>.0?.49:.04;
      }else if(type==2.){
        glow=shiftClock.y*shiftClock.z*(broken?.1:1.65);
      }else if(type==3.){
        bool full=control.z<0.?unit.w>=-control.z:unit.y>=control.z;
        if(!full||broken)vColor.rgb=vec3(.014,.04,.07);
        else glow=1.;
      }else if(type==4.){
        float a=drive*8.2;
        transformed.xy=impeller+mat2(cos(a),sin(a),-sin(a),cos(a))*(position.xy-impeller);
      }else if(type==5.){
        transformed.y+=.148*sin(6.28*drive);
      }else if(type==6.){
        float level=max(.01,unit.w);
        transformed.y=control.z+(position.y-control.z)*level;
        if(spinning)transformed.y+=.009*sin(position.x*8.+position.z*12.+drive*5.);
        glow=.27+.08*sin(7.*position.y+drive*2.);
      }else if(type==7.){
        if(spinning)glow=.64+.39*cos(drive*7.+control.z);
        else vColor.rgb*=.095;
      }else if(type==8.&&broken){
        vColor.rgb=vec3(.93,.025,.008);
        glow=blink;
      }else if(type==9.){
        float pass=fract(control.z-drive*.66);
        glow=spinning?1.34*smoothstep(.58,.98,pass):0.;
        vColor.rgb*=spinning?1.:.093;
      }
      if(broken&&type==0.)vColor.rgb*=vec3(.6,.44,.39);
      workLight=vColor.rgb*glow;`)
    shader.fragmentShader=header+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
      #include <clipping_planes_fragment>
      float projection=dot(vViewPosition,pilotRay),distance2=dot(pilotRay,pilotRay);
      if(projection>0.&&projection<distance2){
        float f=projection/distance2;
        float grain=fract(dot(floor(gl_FragCoord.xy),vec2(.61,.29)));
        if(length(vViewPosition-f*pilotRay)<mix(1.41,.62,f)+.31*grain)discard;
      }`).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=workLight;`)
  }
  return material
}

function glass(floor){
  const clear=new T.MeshStandardMaterial({color:0x87cfe8,transparent:true,opacity:.123,depthWrite:false,roughness:.136})
  clear.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float frost=pow(1.-clamp(abs(dot(normalize(vViewPosition),normal)),0.,1.),2.);
      diffuseColor.a+=.54*frost;
      outgoingLight+=vec3(.25,.44,.56)*frost;
      #include <opaque_fragment>`)
  }
  const tank=new T.Mesh(new T.CylinderGeometry(.437,.437,1.12,24,1,true),clear)
  tank.name='Life support · inspection glass'
  tank.position.set(pads[0].x-.193,floor+1.14,pads[0].z-.048)
  return tank
}

// Interleave three circuits so reducing the particle budget never removes
// an entire effect. Smoke emerges from the damaged unit's own relief valve.
function flow(floors,uniforms,seed){
  const points=[],parameters=[],rng=random(seed+733)
  const vents=[[-.193,2.14,-.048],[.325,2.15,-.2],[0,2.86,-.291]]
  for(let i=0;i<48;i++)pads.forEach((p,k)=>{
    const [x,y,z]=vents[k]
    points.push(p.x+x,floors[k]+y,p.z+z)
    parameters.push(k,rng(),rng())
  })
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('phase',new T.Float32BufferAttribute(parameters,3))
  g.computeBoundingSphere()
  g.boundingSphere.radius+=2
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      uniform vec4 machines[3],shiftClock;
      attribute vec3 phase;
      varying vec4 tint;
      void main(){
        vec4 unit=machines[int(phase.x)];
        bool steam=unit.z<0.;
        bool reserve=phase.x==1.&&unit.z>.45;
        float age=fract(phase.y+(steam||reserve?shiftClock.x:unit.x)*(.59+.61*phase.z));
        float turn=phase.z*42.+age*4.42;
        vec3 p=position;
        float size=13.;
        if(steam){
          p.xz+=vec2(.28,-.123)*age+vec2(cos(turn),sin(turn))*(.038+.16*age);
          p.y+=age*1.62;
          size=121.+201.*age;
          tint=vec4(.79,.817,.86,.32*(1.-age));
        }else if(phase.x==0.){
          p.xz+=vec2(sin(turn),cos(turn))*(.406+.012*phase.z);
          p.y+=-1.53+age*unit.w*1.026;
          tint=vec4(.68,.95,1.,.74);
        }else if(phase.x==1.){
          p.xz+=vec2(sin(turn),cos(turn))*(.09+.31*age);
          p.y+=age*.77;
          tint=vec4(.48,1.,.89,.48*(1.-age));
          size=31.;
        }else{
          p.xz+=vec2(sin(turn),cos(turn))*(.038+.14*age);
          p.y+=age*.58;
          tint=vec4(1.,.526,.155,.75*(1.-age));
        }
        if(!steam&&!reserve&&(unit.z<.9||unit.w<.02&&phase.x==0.))tint.a=0.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp(size/max(.1,gl_Position.w),1.,65.);
      }`,
    fragmentShader:`
      varying vec4 tint;
      void main(){
        float alpha=1.-smoothstep(.015,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(tint.rgb,tint.a*alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const particles=new T.Points(g,material)
  particles.name='Life support · pressure and vents'
  return particles
}

export function createUtilityView(scene,ground){
  const still=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  const floors=pads.map(p=>ground.height(p.x,p.z))
  const machines=pads.map(()=>new T.Vector4())
  const uniforms={machines:{value:machines},shiftClock:{value:new T.Vector4()},
    impeller:{value:new T.Vector2(pads[1].x,floors[1]+1.152)},utilityPilot:{value:new T.Vector4()}}
  const group=new T.Group()
  group.name='Life support'
  scene.add(group)
  let assembly,shell,particles,mask,last
  function reset(){
    mask=0
    last=null
    group.visible=false
    for(const state of machines)state.set(0,0,0,0)
  }
  function render(e,t,time,hour,low=false,context={}){
    const u=t?.utilities,next=layout(u)
    if(!next){if(mask)reset();return}
    const p=context.pilot,eye=context.camera?.position??p??pads[1]
    const dx=delta(pads[1].x-eye.x),dz=delta(pads[1].z-eye.z)
    const range=Math.hypot(dx,dz)
    if(range>(low?53:86)){group.visible=false;last=null;return}
    if(!assembly){
      assembly=plant(ground,floors,uniforms)
      shell=glass(floors[0])
      particles=flow(floors,uniforms,ground.seed)
      group.add(assembly.mesh,shell,particles)
    }
    if(mask!==next){mask=next;assembly.select(mask)}
    group.visible=true
    group.position.x=eye.x+dx-pads[1].x
    group.position.z=eye.z+dz-pads[1].z
    const dt=still||last===null?0:Math.min(.25,Math.max(0,time-last))
    last=time
    let animated=false
    for(let k=0;k<pads.length;k++){
      const id=pads[k].kind,state=machines[k]
      if(!u[id]){state.set(0,0,0,0);continue}
      const broken=u.damaged===id,working=u.running?.[id]&&!broken
      const offline=u.paused?.[id]||!u.powered
      const mode=broken ? -1 : working ? 1 : k===1&&u.supplying ? .6 : offline ? 0 : .2
      const progress=clamp(u.progress?.[id])
      const amount=k===1?progress:clamp((k===0?u.stockWater:u.fuel)/99)
      const level=k===0?Math.sqrt(clamp(amount+progress/99)):amount
      state.set(state.x+(working?dt:0),progress,mode,level)
      if(broken||mode>.45)animated=true
    }
    const night=clamp((Math.abs(hour-12)-4.88)*.67)
    uniforms.shiftClock.value.set(still?0:time,night,u.powered?1:0,0)
    if(p&&!context.director)uniforms.utilityPilot.value.set(p.x,p.y+.98,p.z,1)
    else uniforms.utilityPilot.value.w=0
    assembly.mesh.material.roughness=.545-.24*clamp(t.rain)
    shell.visible=u.water&&range<(low?26:53)
    particles.visible=animated&&!still&&range<(low?23:48)
    particles.geometry.setDrawRange(0,low?57:144)
  }
  reset()
  return {reset,render}
}
