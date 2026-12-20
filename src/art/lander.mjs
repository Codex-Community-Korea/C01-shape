// KITE 01 — a field-built twin-jet scout. Measurements in metres, nose towards -Z.
import * as T from 'three'

const porcelain=0xebe9dd, white=0xfffcf1, hull=0xb7bfc1, orange=0xff5216, flame=0xff8020
const carbon=0x182332, rubber=0x0c141e, slate=0x374657, steel=0x748793, ice=0x70ffff
const tau=2*Math.PI, v=(...a)=>new T.Vector3(...a), clip=n=>Math.max(0,Math.min(1,n))

// Static hard-surface details are packed into one vertex-colour batch per moving part.
function builder(parent,material,name){
  const points=[], colours=[], tint=new T.Color()
  function tri(a,b,c,color){
    tint.setHex(color)
    points.push(...a,...b,...c)
    for(let k=0;k<3;k++)colours.push(tint.r,tint.g,tint.b)
  }
  function append(geometry,color,matrix){
    geometry.applyMatrix4(matrix)
    const pos=geometry.attributes.position,index=geometry.index
    const point=i=>{
      const j=index?index.getX(i):i
      return [pos.getX(j),pos.getY(j),pos.getZ(j)]
    }
    for(let i=0;i<(index?.count??pos.count);i+=3)tri(point(i),point(i+1),point(i+2),color)
    geometry.dispose()
  }
  function box(color,xyz,size,angles=[0,0,0]){
    const q=new T.Quaternion().setFromEuler(new T.Euler(...angles))
    append(new T.BoxGeometry(...size),color,new T.Matrix4().makeRotationFromQuaternion(q).setPosition(...xyz))
  }
  function rod(color,a,b,r,s=r,n=10){
    const d=v(...b).sub(v(...a)), len=d.length()
    const q=new T.Quaternion().setFromUnitVectors(v(0,1,0),d.normalize())
    append(new T.CylinderGeometry(s,r,len,n),color,new T.Matrix4().makeRotationFromQuaternion(q).setPosition(v(...a).lerp(v(...b),.5)))
  }
  // A section is [z, centre X, centre Y, radius X, radius Y].
  function shell(color,sections,n=10){
    let prev
    for(const [z,x,y,w,h] of sections){
      const ring=Array.from({length:n},(_,i)=>{
        const a=(i+.5)*tau/n
        return [x+w*Math.cos(a),y+h*Math.sin(a),z]
      })
      for(let i=0;i<n;i++){
        const j=(i+1)%n
        if(!prev)tri([x,y,z],ring[j],ring[i],color)
        else {
          tri(prev[i],prev[j],ring[j],color)
          tri(prev[i],ring[j],ring[i],color)
        }
        if(z===sections.at(-1)[0])tri([x,y,z],ring[i],ring[j],color)
      }
      prev=ring
    }
  }
  // Map the 2D wing plan into XZ, or move it into a canted vertical tail.
  function plate(color,outline,y,depth,bevel=.012,transform){
    const shape=new T.Shape(outline.map(([x,z])=>new T.Vector2(x,z)))
    const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:bevel>0,bevelSegments:1,bevelSize:bevel,bevelThickness:bevel})
    const m=new T.Matrix4().makeRotationX(Math.PI/2).setPosition(0,y,0)
    if(transform)m.premultiply(transform)
    append(g,color,m)
  }
  function finish(){
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(colours,3))
    geometry.computeVertexNormals()
    const object=new T.Mesh(geometry,material)
    object.name=name
    object.receiveShadow=object.castShadow=material.isMeshStandardMaterial===true
    parent.add(object)
    return object
  }
  return {box,rod,shell,plate,finish}
}

function airframe(frame,lamps){
  const {box,rod,shell,plate}=frame
  shell(carbon,[[-4.15,0,1.14,.17,.1],[-3.25,0,1.16,.58,.29],[-1.3,0,1.23,.97,.54],[.82,0,1.2,1.08,.67],[2.77,0,1.24,.91,.55],[3.38,0,1.26,.55,.26]],12)
  shell(porcelain,[[-4.07,0,1.2,.22,.107],[-3.35,0,1.25,.59,.25],[-2.15,0,1.34,.82,.34],[-.26,0,1.32,1.025,.52],[1.03,0,1.33,.94,.49],[2.55,0,1.28,.84,.38]],12)
  shell(orange,[[-4.12,0,1.19,.205,.112],[-3.78,0,1.225,.405,.19]],12)
  shell(slate,[[-3.76,0,1.22,.413,.208],[-3.69,0,1.22,.452,.212]],12)
  // Recessed cockpit coaming, roll bar and dorsal service bay.
  shell(rubber,[[-3.22,0,1.47,.25,.07],[-2.03,0,1.62,.72,.37],[-.96,0,1.7,.758,.49],[-.31,0,1.68,.65,.45],[.48,0,1.61,.47,.31]],12)
  shell(orange,[[-.51,0,1.69,.691,.496],[-.24,0,1.69,.694,.5],[.49,0,1.655,.64,.431]],12)
  shell(porcelain,[[.46,0,1.66,.64,.444],[.88,0,1.58,.58,.43],[2.36,0,1.47,.49,.31],[3.05,0,1.4,.38,.18]],12)
  box(slate,[0,1.215,3.26],[.88,.35,.32])
  for(let i=0;i<7;i++){
    box(carbon,[0,1.95-i*.023,1.2+i*.141],[.71,.055,.095],[.15,0,0])
    box(steel,[0,1.983-i*.023,1.21+i*.141],[.61,.019,.023],[.15,0,0])
  }
  for(const s of [-1,1]){
    const x=s*1.17
    const mirror=outline=>outline.map(([u,z])=>[s*u,z])
    const wing=(mat,outline,top,depth=.02,b=.008)=>plate(mat,mirror(outline),top,depth,b)
    // Composite wing spars, sweep and leading edge.
    wing(carbon,[[.59,-1.99],[1.11,-1.13],[3.47,1.96],[3.49,2.96],[2.67,2.68],[1.15,2.55],[.56,2.66]],1.27,.17,.035)
    wing(hull,[[.73,-1.65],[1.49,-.47],[3.43,1.98],[3.44,2.86],[2.65,2.55],[.75,2.44]],1.346,.089,.026)
    wing(porcelain,[[1.36,-.57],[3.22,1.86],[3.22,2.3],[1.38,1.98]],1.387,.043,.013)
    wing(orange,[[2.62,1.02],[3.44,2.07],[3.43,2.85],[2.61,2.54]],1.409,.053)
    wing(carbon,[[2.38,.73],[2.54,.935],[2.54,2.51],[2.38,2.45]],1.414)
    wing(s===1?orange:porcelain,[[1.59,2.06],[2.34,2.2],[2.34,2.43],[1.59,2.4]],1.376,.093)
    wing(slate,[[1.23,2.65],[1.79,2.53],[2.59,2.66],[2.61,2.94],[1.42,2.99]],1.19,.08)
    rod(rubber,[s*3.42,1.327,1.85],[s*3.42,1.327,3.03],.042,.086)
    lamps.rod(s<0?0xff3125:ice,[s*3.42,1.327,1.75],[s*3.42,1.327,1.99],.048,.05)
    // Fuselage waist rails and inspection stripe.
    rod(orange,[s*.57,1.225,-3.33],[s*.92,1.34,-1.42],.044,.118,6)
    rod(steel,[s*.62,1.02,-2.96],[s*.945,1.08,-1.23],.041,.081,6)
    lamps.box(0xc8ffff,[s*.439,1.237,-3.64],[.043,.054,.23],[0,s*.45,0])
    for(let k=0;k<3;k++)box(carbon,[s*(.694+k*.027),1.38,-2.76+k*.142],[.031,.134,.062],[-.31,s*.193,0])
    // Twin nacelles, dark inlet masks, diverters and rear exhaust rings.
    shell(carbon,[[-1.22,x*.94,1.34,.35,.335],[-.41,x,1.36,.55,.511],[1.46,x,1.352,.641,.634],[3.36,x,1.37,.535,.536]],12)
    shell(orange,[[-1.07,x*.95,1.35,.407,.405],[-.64,x,1.36,.55,.487]],12)
    shell(porcelain,[[-.619,x,1.36,.556,.5],[.31,x,1.394,.637,.615],[1.41,x,1.4,.667,.637],[2.234,x,1.4,.616,.608]],12)
    shell(slate,[[2.24,x,1.4,.616,.616],[2.33,x,1.4,.621,.62]],12)
    shell(s===1?orange:hull,[[2.34,x,1.4,.624,.62],[2.962,x,1.39,.582,.557]],12)
    rod(rubber,[x*.94,1.34,-1.24],[x*.94,1.34,-1.2],.323,.335,12)
    for(let j=-2;j<=2;j++)box(steel,[x*.94,1.34+.101*j,-1.248],[.59-.054*Math.abs(j),.029,.034])
    for(let j=0;j<5;j++)box(carbon,[x+s*.637,1.476,.48+j*.163],[.037,.217,.082],[-.44,0,0])
    box(orange,[x,2.012,.98],[.172,.025,1.14])
    for(const u of [-.131,.131])box(steel,[x+u,2.016,.987],[.022,.022,1.11])
    // Cooling grille and safety bars on the outer flanks.
    for(let j=0;j<4;j++)box(carbon,[x+s*.57,1.467,2.421+j*.101],[.063,.15,.047],[-.3,0,0])
    for(let j=0;j<3;j++)box(white,[x+s*.41,1.795,2.481+j*.131],[.158,.021,.056],[0,0,-s*.76])
    rod(steel,[x,1.37,3.0],[x,1.37,3.18],.53,.567,16)
    rod(carbon,[x,1.37,3.18],[x,1.37,3.73],.57,.51,16)
    for(let j=0;j<16;j++){
      const a=j*tau/16, c=Math.cos(a),d=Math.sin(a)
      box(j%2?slate:steel,[x+.528*c,1.37+.528*d,3.454],[.077,.155,.448],[0,0,a])
    }
    rod(rubber,[x,1.37,3.7],[x,1.37,3.89],.519,.494,24)
    lamps.rod(ice,[x,1.37,3.89],[x,1.37,3.905],.431,.438,24)
    rod(slate,[x,1.37,3.905],[x,1.37,3.918],.358,.352,24)
    rod(rubber,[x,1.37,3.918],[x,1.37,3.921],.298,.295,24)
    lamps.rod(0x38d9fa,[x,1.37,3.922],[x,1.37,3.933],.204,.207,16)
    // Canted stabilisers with staggered, high visibility tips.
    const fin=new T.Matrix4().makeRotationZ(s*1.21).setPosition(s*1.652,1.425,1.473)
    const vane=(mat,pts,t)=>plate(mat,mirror(pts),t*.5,t,.012,fin)
    vane(carbon,[[0,-.84],[1.21,.93],[1.26,1.53],[.09,1.82]],.123)
    vane(porcelain,[[.08,-.59],[.902,.69],[.91,1.532],[.12,1.701]],.155)
    vane(orange,[[.922,.609],[1.202,1.009],[1.22,1.466],[.939,1.546]],.158)
    // Stencil marks are baked into the canted surface, so no fonts are needed.
    const ink=(height,along,dh,dz,colour=carbon)=>{
      const z=1.125-s*(along-1.125)
      plate(colour,mirror([[height-dh,z-dz],[height+dh,z-dz],[height+dh,z+dz],[height-dh,z+dz]]),-.094,.004,0,fin)
    }
    for(const side of [-1,1]){
      ink(.559+side*.17,.984,.035,.132)
      ink(.559,.984+side*.1,.151,.032)
    }
    ink(.559,1.295,.205,.036)
    ink(.722,1.239,.032,.068)
    ink(.328,1.09,.016,.263,orange)
    for(let j=0;j<3;j++)box(steel,[s*.246,1.23+j*.061,3.445],[.315,.036,.048])
    for(let i=0;i<3;i++){
      const p=1.52+i*.128
      box(slate,[s*2.098,1.408,p],[.427,.014,.067],[0,-s*.158,0])
    }
    for(let i=0;i<4;i++)box(steel,[s*2.435,1.432,1.424+.286*i],[.036,.02,.047])
  }
  // Boarding threshold and fairing under the cockpit.
  box(carbon,[.805,.975,-1.675],[.325,.144,.909])
  box(orange,[.966,1.018,-1.675],[.032,.049,.824])
  for(const z of [-2.033,-1.325])lamps.box(ice,[.987,1.023,z],[.023,.041,.114])
  for(let i=0;i<3;i++){
    const z=1.895+.197*i
    plate(white,[[2.752,z+.111],[3.003,z-.035],[3.255,z+.111],[3.255,z+.188],[3.003,z+.04],[2.752,z+.188]],1.429,.01,.002)
  }
  // Port wing registration "01". Painted strips follow the top skin.
  for(const z of [2.022,2.302])box(white,[-3.04,1.43,z],[.19,.022,.046])
  for(const x of [-3.13,-2.95,-2.793])box(white,[x,1.43,2.162],[.045,.022,.314])
  box(white,[-2.83,1.43,2.039],[.092,.022,.054])
}

function cockpit(root,frame){
  const glass=new T.SphereGeometry(1,32,18)
  const pos=glass.attributes.position
  for(let i=0;i<pos.count;i++) {
    const u=pos.getZ(i)
    pos.setXYZ(i,pos.getX(i)*(.728+.19*u),1.538+.183*u+pos.getY(i)*(.82+.24*u),-1.717+u*1.488)
  }
  glass.computeVertexNormals()
  // A reflective sky gradient keeps the blue visor readable even without an HDR probe.
  const gloss=new T.ShaderMaterial({
    vertexShader:`
      varying vec3 ray;
      varying vec3 normalW;
      void main() {
        vec4 p=modelMatrix*vec4(position,1.);
        normalW=mat3(modelMatrix)*normal;
        ray=p.xyz-cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 ray;
      varying vec3 normalW;
      void main() {
        vec3 eye=normalize(ray), n=normalize(normalW), r=reflect(eye,n);
        float rim=pow(1.-clamp(dot(-eye,n),0.,1.),3.);
        vec3 col=mix(vec3(.004,.013,.025),vec3(.012,.144,.258),smoothstep(-.21,.45,r.y));
        col=mix(col,vec3(.006,.028,.105),smoothstep(.5,.99,r.y));
        col+=vec3(.075,.208,.313)*exp(-abs(r.y-.07)*23.);
        col+=vec3(.15,.42,.61)*rim;
        float flare=max(dot(r,normalize(vec3(-.43,.76,-.48))),0.);
        col+=vec3(.64,.86,1.)*(pow(flare,18.)*.35+pow(flare,240.)*1.8);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  })
  const shield=new T.Mesh(glass,gloss)
  shield.name='KITE · optical shield'
  root.add(shield)
  for(const s of [-1,1]){
    frame.rod(slate,[s*.41,1.575,-2.87],[s*.745,1.705,-1.33],.046,.059,8)
    frame.rod(porcelain,[s*.746,1.705,-1.33],[s*.642,1.816,-.537],.058,.082,8)
  }
}

function undercarriage(root,alloy){
  const stands=builder(root,alloy,'KITE · dampers')
  for(const [x,z] of [[0,-2.437],[-1.47,1.56],[1.47,1.56]]){
    const foot=[[x-.21,z-.46],[x+.21,z-.46],[x+.29,z-.33],[x+.29,z+.38],[x+.193,z+.46],[x-.24,z+.46],[x-.29,z+.33],[x-.29,z-.31]]
    stands.plate(rubber,foot,.098,.08,.018)
    stands.box(steel,[x,.14,z],[.476,.094,.723])
    for(const s of [-1,1])stands.box(orange,[x+s*.206,.191,z],[.056,.043,.639])
    stands.rod(carbon,[x-.226,.252,z],[x+.226,.252,z],.109,.109,10)
    stands.rod(steel,[x,.24,z],[x*.893,.87,z+.114],.089,.086)
    stands.rod(hull,[x*.971,.438,z+.036],[x*.895,.929,z+.122],.115,.14)
    stands.rod(slate,[x,.19,z-.26],[x*.898,.734,z-.21],.045)
    stands.rod(orange,[x*.968,.4,z+.033],[x*.947,.453,z+.046],.117)
  }
  const feet=stands.finish()
  const ladder=builder(root,alloy,'KITE · boarding ramp')
  for(let j=0;j<4;j++){
    const x=j*.299+.138, y=-.12-j*.22
    ladder.box(slate,[x,y,0],[.318,.088,.82])
    ladder.box(orange,[x+.143,y+.045,0],[.026,.022,.824])
    for(let k=0;k<3;k++)ladder.box(steel,[x+k*.074-.097,y+.043,0],[.03,.016,.698])
  }
  for(const s of [-1,1]){
    ladder.rod(carbon,[.012,-.104,s*.407],[1.118,-.847,s*.407],.053)
    ladder.rod(steel,[0,.034,s*.394],[.767,-.324,s*.394],.024)
  }
  const ramp=ladder.finish()
  ramp.position.set(.832,.947,-1.676)
  return gear=>{
    const g=gear*gear*(3-2*gear)
    feet.visible=g>.012
    feet.scale.y=.1+.9*g
    feet.position.y=.835*(1-g)
    ramp.visible=g>.07
    ramp.rotation.z=(1-g)*1.942
    ramp.scale.setScalar(.36+.64*g)
  }
}

function rupture(root,alloy){
  const injury=new T.Group()
  root.add(injury)
  const char=builder(injury,alloy,'KITE · breach')
  char.shell(rubber,[[.21,1.19,1.9,.175,.125],[.63,1.18,1.834,.548,.211],[1.03,1.147,1.836,.574,.263],[1.57,1.18,1.9,.28,.16]],9)
  for(let j=0;j<11;j++){
    const a=j*tau/11
    char.box(j%2?slate:carbon,[1.17+.414*Math.cos(a),2.042+.033*Math.sin(j*1.7),.885+.459*Math.sin(a)],[.18,.067,.13+.16*(j%3)],[.05+.256*Math.cos(a),-a,.372*Math.sin(a)])
  }
  char.box(slate,[1.864,1.54,.83],[.125,.48,1.16],[.31,0,-.37])
  char.rod(carbon,[1.75,1.64,.399],[1.952,1.127,.664],.045)
  char.rod(orange,[1.952,1.127,.664],[1.81,.822,.589],.029)
  char.finish()
  const emberMat=new T.MeshBasicMaterial({vertexColors:true})
  const embers=builder(injury,emberMat,'KITE · hot fracture')
  for(let j=0;j<5;j++){
    embers.box(j%2?0xff4310:0xffb229,[1.181+.078*(j-2),2.084+.006*j,.938],[.049,.046,.151+.05*Math.sin(j*2)],[0,-.34+j*.131,0])
  }
  const core=embers.finish()
  const a=new T.BufferAttribute(new Float32Array(16*6),3).setUsage(T.DynamicDrawUsage)
  const strands=new T.BufferGeometry().setAttribute('position',a)
  const sparks=new T.LineSegments(strands,new T.LineBasicMaterial({color:0xffcc5d,transparent:true,opacity:.83,depthWrite:false,blending:T.AdditiveBlending}))
  sparks.frustumCulled=false
  injury.add(sparks)
  // Soft ash billboards move along one local wind field. No external textures.
  const haze=new T.ShaderMaterial({
    transparent:true, depthWrite:false, uniforms:{t:{value:0}},
    vertexShader:`
      varying vec2 coord;
      varying float age;
      varying float twist;
      uniform float t;
      void main(){
        float k=float(gl_InstanceID);
        age=fract(k/14.+t*.346);
        twist=k*8.98+t*.52;
        coord=uv*2.-1.;
        vec3 source=vec3(.68*age+.202*sin(twist*1.39),2.92*age,.18*cos(twist)+.43*age)*(.55+.45*age);
        vec4 p=modelViewMatrix*vec4(source,1.);
        p.xy+=position.xy*(.31+age*1.41);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 coord;
      varying float age;
      varying float twist;
      void main(){
        vec2 p=coord+.125*vec2(sin(twist+coord.y*5.),cos(twist*1.43+coord.x*5.));
        float alpha=(1.-smoothstep(.06,1.,length(p)))*(1.-age)*.297;
        gl_FragColor=vec4(mix(vec3(.012,.018,.029),vec3(.125,.122,.152),age),alpha);
        #include <colorspace_fragment>
      }`
  })
  const smoke=new T.InstancedMesh(new T.PlaneGeometry(),haze,14)
  smoke.name='KITE · ash'
  smoke.position.set(1.17,2.13,.912)
  smoke.frustumCulled=false
  injury.add(smoke)
  return (time,repaired)=>{
    injury.visible=!repaired
    if(repaired)return
    haze.uniforms.t.value=time
    core.material.color.setScalar(.825+.171*Math.sin(time*24))
    for(let j=0;j<16;j++){
      const p=(time*1.327+j/16)%1
      const speed=1.32+.726*Math.sin(j*2)
      const dx=speed*Math.sin(j*37), dz=speed*Math.cos(j*37)
      for(let n=0;n<2;n++){
        const u=Math.min(.48,p+n*.042)
        a.setXYZ(j*2+n,1.17+dx*u,2.137+3.5*u-9.621*u*u,.918+dz*u)
      }
    }
    a.needsUpdate=true
  }
}

function jets(root){
  const plume=new T.ShaderMaterial({
    transparent:true,side:T.DoubleSide,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{t:{value:0},power:{value:0}},
    vertexShader:`
      varying vec2 coord;
      void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 coord;
      uniform float t;
      uniform float power;
      void main(){
        float age=coord.y;
        float filaments=.8+.2*sin(age*25.-t*17.+.48*cos(coord.x*31.416));
        float q=(1.-age)*(1.-age)*filaments;
        vec3 c=mix(vec3(.007,.323,.98),vec3(.534,.984,1.),q);
        gl_FragColor=vec4(c,(1.-age)*power*.834);
        #include <colorspace_fragment>
      }`
  })
  plume.forceSinglePass=true
  const cones=new T.Group()
  const geo=new T.CylinderGeometry(.021,.413,1,20,1,true).translate(0,.5,0).rotateX(Math.PI/2)
  for(const s of [-1,1]){
    const cone=new T.Mesh(geo,plume)
    cone.position.x=s*1.17
    cones.add(cone)
  }
  cones.position.set(0,1.37,3.924)
  root.add(cones)
  return (time,thrust)=>{
    cones.visible=thrust>.002
    cones.scale.z=(.39+thrust*3.42)*(1+.045*Math.sin(time*47))
    plume.uniforms.power.value=Math.sqrt(thrust)
    plume.uniforms.t.value=time
  }
}

export function createLander(){
  const root=new T.Group()
  root.name='KITE 01'
  const alloy=new T.MeshStandardMaterial({vertexColors:true,roughness:.455,metalness:.247})
  const lenses=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  const frame=builder(root,alloy,'KITE · airframe'), lamps=builder(root,lenses,'KITE · beacons')
  airframe(frame,lamps)
  cockpit(root,frame)
  frame.finish()
  lamps.finish()
  const deploy=undercarriage(root,alloy), burn=jets(root), fault=rupture(root,alloy)
  function update({time=0,repaired=false,thrust=0,gear=1}={}){
    deploy(clip(gear))
    burn(time,clip(thrust))
    fault(time,repaired)
    lenses.color.setScalar(.895+clip(thrust)*.314+.075*Math.sin(time*7))
  }
  function dispose(){
    const assets=new Set()
    root.traverse(o=>{
      if(o.isInstancedMesh)o.dispose()
      if(o.geometry)assets.add(o.geometry)
      if(o.material)assets.add(o.material)
    })
    for(const item of assets)item.dispose()
    root.removeFromParent()
    root.clear()
  }
  update()
  return {root,update,dispose}
}
