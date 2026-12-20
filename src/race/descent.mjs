import * as T from 'three'
import {approachWater} from './homecoming.mjs'

const smooth=T.MathUtils.smoothstep
const radius=440
const tau=2*Math.PI

// A small longitude/latitude mask drawn here for the orbital shot. Coastline
// perturbation, weather and illumination are evaluated on the sphere.
function continents() {
  const outlines=[
    [[-17,15],[-12,28],[-6,36],[12,37],[20,31],[32,31],[43,12],[52,12],[42,-1],[40,-14],[34,-23],[26,-34],[18,-34],[11,-17],[8,1],[1,6],[-14,5]],
    [[-9,36],[-10,43],[-4,44],[-4,49],[9,55],[5,61],[22,71],[44,67],[69,73],[110,75],[141,72],[170,62],[145,52],[133,40],[120,29],[104,20],[105,9],[92,24],[77,7],[67,24],[56,27],[51,14],[43,13],[34,31],[24,38],[15,45],[14,37],[5,43],[0,37]],
    [[-82,10],[-72,13],[-57,6],[-49,0],[-34,-6],[-41,-20],[-56,-36],[-68,-55],[-74,-48],[-72,-21],[-81,-6]],
    [[-168,66],[-140,70],[-80,73],[-54,52],[-78,35],[-81,24],[-85,30],[-96,27],[-88,17],[-77,8],[-86,10],[-106,22],[-125,46],[-132,56],[-164,57]],
    [[-73,78],[-45,60],[-23,72],[-15,82],[-52,84]],
    [[-8,50],[-5,58],[1,51]],[[44,-24],[47,-14],[51,-15],[48,-25]],
    [[113,-22],[129,-13],[141,-17],[144,-11],[154,-26],[147,-38],[130,-31],[116,-35]],
    [[-180,-72],[-115,-76],[-66,-67],[-21,-74],[62,-67],[138,-72],[180,-73],[180,-90],[-180,-90]]
  ]
  const pixels=new Uint8Array(720*360)
  for(const outline of outlines)for(let row=0;row<360;row++) {
    const lat=(row+.5)/2-90, crossings=[]
    let [px,py]=outline.at(-1)
    for(const [x,y] of outline) {
      if((py>lat)!==(y>lat))crossings.push(360+Math.round(2*(px+(x-px)*(lat-py)/(y-py))))
      px=x; py=y
    }
    crossings.sort((a,b)=>a-b)
    for(let i=0;i<crossings.length;i+=2)pixels.fill(255,row*720+crossings[i],row*720+crossings[i+1])
  }
  return texture(pixels,720,360,T.RedFormat)
}

function texture(pixels,w,h,format) {
  const map=new T.DataTexture(pixels,w,h,format)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.needsUpdate=true
  return map
}

const vertex=`
  varying vec2 vUv;
  varying vec3 normalV,eye;
  void main() {
    vUv=uv;
    vec4 v=modelViewMatrix*vec4(position,1.);
    normalV=normalMatrix*normal;
    eye=-v.xyz;
    gl_Position=projectionMatrix*v;
  }`
const header=`
  varying vec2 vUv;
  varying vec3 normalV,eye;
  uniform float clock,heat,air;
  uniform sampler2D grain,land;
  vec4 field(vec2 p) {
    return texture2D(grain,p/128.)*.52+texture2D(grain,p/62.)*.27+
      texture2D(grain,p/29.)*.14+texture2D(grain,p/13.)*.07;
  }
  void main() {
    vec3 n=normalize(normalV), v=normalize(eye);
    float face=abs(dot(n,v));
`
const output=`
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

const surface=`
    vec2 q=vUv+vec2(.25,0.);
    vec4 terrain=field(q*vec2(116.,58.));
    float soil=texture2D(land,q+(terrain.rg-.5)*vec2(.033,.055)).r;
    vec3 sea=mix(vec3(.005,.035,.15),vec3(.014,.25,.45),terrain.a*terrain.a);
    float desert=1.-smoothstep(.018,.081,abs(q.y-.63+(terrain.b-.5)*.12));
    vec3 ground=mix(vec3(.055,.18,.095),vec3(.55,.35,.16),desert);
    ground*=.54+terrain.a;
    vec2 p=q*vec2(48.,29.)+vec2(clock*.037,0.);
    vec4 wind=field(p*.43);
    vec2 eddy=p-vec2(18.8,18.7);
    float twist=3.7*exp(-dot(eddy,eddy)*.14);
    p+=mat2(cos(twist)-1.,sin(twist),-sin(twist),cos(twist)-1.)*eddy;
    p+=(wind.rb-.5)*3.8;
    float weather=field(p*vec2(1.25,2.25)).g+.17*(terrain.a-.5);
    float cloud=smoothstep(.475,.74,weather);
    vec3 light=normalize(vec3(-.74,.48,.42));
    float sun=dot(n,light);
    float shine=pow(max(0.,dot(n,normalize(light+v))),60.);
    vec3 base=mix(sea+vec3(.47,.67,.78)*shine,ground,soil);
    base=mix(base,vec3(.86,.92,.96),max(cloud,smoothstep(.365,.45,abs(q.y-.5))));
    base*=.048+1.24*smoothstep(-.26,.72,sun);
    float night=1.-smoothstep(-.26,.07,sun);
    float urban=smoothstep(.57,.74,terrain.r)*texture2D(grain,q*vec2(9.,4.)).b;
    base+=vec3(1.32,.6,.13)*night*soil*(1.-cloud)*smoothstep(.32,.84,urban);
    base+=vec3(.024,.28,.82)*pow(1.-face,2.7);
    base+=vec3(.28,.84,1.45)*pow(1.-face,10.);
    gl_FragColor=vec4(mix(base,vec3(.28,.60,.95),air*.52),1.);
`
const rim=`
    gl_FragColor=vec4(.09,.47,1.,.78*exp(-8.5*face));
`
const skyColor=`
    vec3 d=normalize((vec4(-v,0.)*viewMatrix).xyz);
    vec3 sun=normalize(vec3(-.92,.116,-.31));
    float spot=length(d-sun);
    vec4 dust=field(vec2(d.x+d.z*1.57,d.y)*14.);
    float band=abs(d.y+.23*d.z-.08+(dust.r-.5)*.3);
    vec3 gas=vec3(.033,.046,.105)*exp(-band*8.)*dust.g*dust.g;
    vec3 glow=vec3(1.,.73,.49)*(.0018/(.001+spot*spot)+3.*(1.-smoothstep(.019,.022,spot)));
    gl_FragColor=vec4(gas+glow+vec3(.001,.002,.007),1.);
`
const shock=`
    vec2 p=vec2(vUv.x*19.,vUv.y*4.-clock*5.);
    float f=field(p).g;
    float strand=smoothstep(.46,.73,f);
    float leading=pow(1.-face,2.)*(.3+strand);
    float fade=(1.-smoothstep(.31,.99,vUv.y))*(.7+.3*sin(clock*43.+p.x));
    vec3 fire=mix(vec3(1.,.078,.008),vec3(2.4,1.2,.38),strand);
    gl_FragColor=vec4(fire,heat*fade*min(.87,leading+.29*strand));
`

function bowShock() {
  const geometry=new T.PlaneGeometry(1,1,56,20)
  const {position,uv}=geometry.attributes
  for(let i=0;i<position.count;i++) {
    const a=uv.getX(i)*tau, t=uv.getY(i)
    const span=Math.sqrt(t)*5.85, height=.12+Math.sqrt(t)*2.27
    position.setXYZ(i,Math.cos(a)*span,Math.sin(a)*height,-4.02+13*t)
  }
  geometry.computeVertexNormals()
  return geometry
}

export function createDescent(scene,race) {
  let seed=20261220
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const noise=texture(Uint8Array.from({length:128*128*4},()=>random()*256),128,128,T.RGBAFormat)
  const atlas=continents()
  const uniforms={grain:{value:noise},land:{value:atlas},clock:{value:0},heat:{value:0},air:{value:0}}
  function shader(source,options={}) {
    return new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:header+source+output,...options})
  }
  const group=new T.Group()
  group.name='descent'
  group.position.copy(race.ship)
  group.visible=false
  scene.add(group)
  function add(name,object) {
    object.name=name
    group.add(object)
    return object
  }
  const space=add('deep-space',new T.Mesh(new T.SphereGeometry(3900,36,18),
    shader(skyColor,{side:T.BackSide})))
  const earth=add('earth',new T.Mesh(new T.SphereGeometry(radius,112,64),shader(surface)))
  const halo=add('atmosphere',new T.Mesh(new T.SphereGeometry(radius*1.019,112,64),
    shader(rim,{side:T.BackSide,transparent:true,blending:T.AdditiveBlending,depthWrite:false})))
  const plasma=add('plasma',new T.Mesh(bowShock(),shader(shock,{side:T.DoubleSide,transparent:true,
    blending:T.AdditiveBlending,depthWrite:false,forceSinglePass:true})))
  const positions=[],colors=[]
  for(let i=0;i<4600;i++) {
    const a=tau*random(), h=2*random()-1, r=Math.sqrt(1-h*h)
    positions.push(3200*r*Math.cos(a),3200*h,3200*r*Math.sin(a))
    const light=.085+random()**6*1.7
    colors.push(light*(.46+random()*.63),light*.88,light)
  }
  const sky=new T.BufferGeometry()
  sky.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  sky.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const stars=add('starfield',new T.Points(sky,new T.PointsMaterial({
    size:1.5,sizeAttenuation:false,vertexColors:true,transparent:true,depthWrite:false,fog:false
  })))
  stars.renderOrder=-3

  // Follow the air stream past the whole wing span. Each filament burns off
  // before it cycles back to the nose, keeping the entry shot seekable.
  const threads=new T.BufferGeometry()
  const trail=new T.BufferAttribute(new Float32Array(6*72),3).setUsage(T.DynamicDrawUsage)
  threads.setAttribute('position',trail)
  const flow=add('entry-filaments',new T.LineSegments(threads,new T.LineBasicMaterial({
    color:0xffbe7c,transparent:true,depthWrite:false,fog:false,blending:T.AdditiveBlending
  })))
  flow.frustumCulled=false
  const lanes=Array.from({length:trail.count/2},()=>({
    angle:random()*tau,size:1+random()*.52,offset:random(),rate:1.2+random()*1.7
  }))

  // The cloud bank has real depth. Keep the puffs in back-to-front order.
  const cloudMaterial=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 tex;
      varying float depth;
      void main(){
        tex=uv;
        vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
        depth=-p.z;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 tex;
      varying float depth;
      uniform sampler2D grain;
      uniform float air;
      void main(){
        float d=length(tex-.5);
        vec2 f=texture2D(grain,tex*.083).rg;
        float edge=d+.15*(f.x-.5)+.06*(texture2D(grain,tex*.27).b-.5);
        float mask=(1.-smoothstep(.13,.45,edge))*smoothstep(1.,8.,depth);
        vec3 tint=mix(vec3(.44,.68,.92),vec3(1.3,1.32,1.34),tex.y+.23*f.y);
        gl_FragColor=vec4(tint,mask*air*.84);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const clouds=add('cloud-bank',new T.InstancedMesh(new T.PlaneGeometry(),cloudMaterial,60))
  clouds.frustumCulled=false
  clouds.renderOrder=4
  const puff=new T.Object3D()
  for(let i=0;i<clouds.count;i++) {
    const j=i%5, layer=Math.floor(i/5), scale=14+random()*15
    puff.position.set((j-2)*10+(random()-.5)*8,random()*22-11,-108+layer*9+random()*3)
    puff.rotation.z=(random()-.5)*.81
    puff.scale.set(scale*1.53,scale,1)
    puff.updateMatrix()
    clouds.setMatrixAt(i,puff.matrix)
  }
  clouds.instanceMatrix.needsUpdate=true
  const target=new T.Vector3()
  let disposed=false
  function update(time,craft,camera) {
    if(disposed)return
    const t=T.MathUtils.clamp(time,0,10)
    // Cut inside the bright cloud bank. The final fraction of the water shot
    // is already in progress when the result controls become available.
    if(t>=8.68 && approachWater(race,t-9.66,craft,camera)) {
      group.visible=false
      return
    }
    group.visible=true
    const entry=smooth(t,3.7,9.9), air=smooth(t,7.31,9.58)
    const heat=smooth(t,5.35,6.87)*(1-smooth(t,7.93,8.66))
    uniforms.clock.value=t
    uniforms.heat.value=heat
    uniforms.air.value=air
    const altitude=11+1570*Math.pow(1-t/10,2.16)
    const distance=radius+altitude
    const elevation=.107+.61*entry-Math.asin(radius/distance)
    const azimuth=-.22+.29*entry
    earth.position.setFromSphericalCoords(distance,Math.PI/2-elevation,Math.PI-azimuth)
    earth.rotation.set(elevation+.21,.57+t*.031,-.17,'ZXY')
    halo.position.copy(earth.position)
    stars.material.opacity=1-smooth(t,5.2,7.83)
    stars.visible=stars.material.opacity>0
    space.visible=t<7.83
    clouds.visible=air>0
    clouds.position.z=(t-7.88)*47
    const bank=.18*Math.sin(t*1.78)+heat*.07*Math.sin(t*7)
    const pitch=-.095*entry+.025*Math.sin(t*2.2)
    const {root}=craft
    root.position.copy(group.position)
    root.rotation.set(pitch,0,0)
    craft.update({bank,speed:275-186*air,boosting:false})
    plasma.rotation.set(pitch,0,bank)
    plasma.visible=heat>0
    flow.visible=heat>0
    if(flow.visible) {
      flow.rotation.copy(plasma.rotation)
      flow.material.opacity=heat*.63
      for(let i=0;i<lanes.length;i++) {
        const {angle,size,offset,rate}=lanes[i]
        const fraction=(offset+t*rate)%1
        const wake=Math.sin(fraction*Math.PI)*.17
        const side=Math.cos(angle)*size,up=Math.sin(angle)*size
        for(let j=0;j<2;j++) {
          const u=fraction+wake*j
          const width=Math.sqrt(.03+u)
          trail.setXYZ(i*2+j,side*width*5.5,up*width*2.39+.12*Math.sin(i+t*11+u*3),-3.45+u*13)
        }
      }
      trail.needsUpdate=true
    }
    const fit=Math.max(1,1.03/camera.aspect)
    target.copy(group.position)
    if(t<3.7) {
      const pass=smooth(t,0,3.7), angle=1.98*pass
      const reach=(11.9-5.30*pass)*Math.max(fit,(1.03+.49*pass)/camera.aspect)
      camera.position.set(reach*Math.sin(angle),3.08-.92*pass,reach*Math.cos(angle)-.68*pass)
      target.y+=.36*pass
      target.z-=.76*pass
    } else {
      const zoom=smooth(t,3.7,8.94)
      camera.position.set(1.86*(1-zoom)+heat*.035*Math.sin(t*39),
        3.15-.84*zoom+heat*.045*Math.sin(t*49),(15.6-4.85*zoom)*fit)
      target.y+=.79-.6*zoom
      target.z-=.58
    }
    camera.position.add(group.position)
    camera.lookAt(target)
    camera.rotateZ(-bank*.18)
  }
  function dispose() {
    if(disposed)return
    disposed=true
    group.removeFromParent()
    for(const obj of group.children) {
      obj.geometry.dispose()
      obj.material.dispose()
      if(obj.isInstancedMesh)obj.dispose()
    }
    noise.dispose()
    atlas.dispose()
  }
  return {update,dispose}
}
