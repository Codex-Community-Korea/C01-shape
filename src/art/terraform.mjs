import * as T from 'three'
import {random} from '../planet/terrain.mjs'
import {deposits} from '../surface/economy.mjs'
import {campSites} from './camp.mjs'

// Stable IDs survive harvests and reloads. Leave the northbound road, the hatch,
// the two greenhouse camera tracks and all the ore seams open.
export const treeOffsets=Object.freeze([
  [-5.95,-3.95],[.32,-3.82],[4.6,-3.66],[-9.34,-3.38],[-9,-8.44],[-12.7,-7.5],
  [-.52,-11.98],[-5.9,-13.8],[-10.5,-12.5],[2.61,-12.25],[-15,-4.66],[.16,-16]
].map(Object.freeze))
export const treeCount=life=>life>.45?Math.min(treeOffsets.length,Math.ceil((life-.45)*24)):0
const tau=Math.PI*2
const clamp=x=>Math.min(1,Math.max(0,x))
const dark=0x23384c,ivory=0xe4e6d6,copper=0xf89549,mint=0x67ffce
const box=new T.BoxGeometry(),stem=new T.CylinderGeometry(.72,1,1,6)
const pod=new T.IcosahedronGeometry(1),leaf=new T.OctahedronGeometry(1)
const drum=new T.CylinderGeometry(1,1,1,18),band=new T.CylinderGeometry(1,1,1,30,1,true)
const nozzleZ=-1.43

// Bake each prototype once. The second channel of detail is the flexibility
// of a part, so the stem stays put while the tips stir in the breeze.
function model(draw){
  const points=[],colors=[],detail=[],pattern=[],indices=[]
  const rot=new T.Euler(),p=new T.Vector3(),c=new T.Color()
  function vertex(x,y,z,tint,light,flex,u=0,v=0,kind=0){
    c.set(tint)
    points.push(x,y,z)
    colors.push(c.r,c.g,c.b)
    detail.push(light,flex)
    pattern.push(u,v,kind)
    return points.length/3-1
  }
  function part(shape,tint,x,y,z,w,h,d,yaw=0,pitch=0,roll=0,light=0,flex=0){
    const pos=shape.attributes.position,offset=points.length/3
    rot.set(pitch,yaw,roll,'YXZ')
    for(let i=0;i<pos.count;i++){
      p.set(pos.getX(i)*w,pos.getY(i)*h,pos.getZ(i)*d).applyEuler(rot)
      vertex(x+p.x,y+p.y,z+p.z,tint,light,flex)
    }
    const index=shape.index
    for(let i=0;i<(index?.count??pos.count);i++)indices.push(offset+(index?index.getX(i):i))
  }
  // Six triangles make a broad folded blade. Store longitudinal and lateral
  // distances for the midrib, fine veins and a flexible tip.
  part.blade=(x,y,z,a,length,width,rise,arch,color,kind=3,flex=1)=>{
    const s=Math.sin(a),b=Math.cos(a)
    const tip=(v,u,h)=>vertex(x+s*length*v+b*width*u,y+rise*v+arch*h,
      z+b*length*v-s*width*u,color,.09,flex*v,u,v,kind)
    const r=tip(0,0,0),l=tip(.38,-1,.54),m=tip(.43,0,1),w=tip(.38,1,.54)
    const l2=tip(.74,-.66,.47),w2=tip(.74,.66,.47),end=tip(1,0,0)
    indices.push(r,m,l,l,m,l2,l2,m,end,r,w,m,w,w2,m,w2,end,m)
  }
  // Open branches are jointed at their tapered ends. Only the stump needs a cap.
  part.bough=(from,to,r1,r2,n=5,stump=false)=>{
    const axis=new T.Vector3(...to).sub(new T.Vector3(...from)).normalize()
    const u=new T.Vector3(1,0,0).cross(axis).normalize(),v=axis.clone().cross(u)
    const start=points.length/3
    for(let i=0;i<=n;i++){
      const a=i*tau/n,r=1+.092*Math.sin(a*3)
      const q=u.clone().multiplyScalar(Math.cos(a)*r).addScaledVector(v,Math.sin(a)*r)
      for(const [o,radius] of [[from,r1],[to,r2]]){
        vertex(o[0]+q.x*radius,o[1]+q.y*radius,o[2]+q.z*radius,i%2?0xa65939:0x723825,
          .012,0,i/n,o[1],stump?-1:1)
      }
      const id=start+i*2
      if(i<n)indices.push(id,id+2,id+1,id+1,id+2,id+3)
      if(stump&&i>0&&i<n-1)indices.push(start+1,id+1,id+3)
    }
  }
  part.point=vertex
  part.faces=(...ids)=>indices.push(...ids)
  draw(part)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setAttribute('detail',new T.Float32BufferAttribute(detail,2))
  geo.setAttribute('botany',new T.Float32BufferAttribute(pattern,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function surface(weather,focus,power,sowing){
  const material=new T.MeshStandardMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide})
  material.onBeforeCompile=shader=>{
    shader.uniforms.season=weather
    shader.uniforms.pilotFocus=focus
    shader.uniforms.nurseryPower=power
    shader.uniforms.sowing=sowing
    const vars='uniform vec4 season; varying float glow; varying vec3 pilotView; varying vec4 grain;\n'
    shader.vertexShader=vars+'uniform vec4 pilotFocus; attribute vec2 detail; attribute vec3 botany;\n#ifdef USE_INSTANCING\nuniform float sowing; attribute float birth;\n#endif\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        glow=detail.x;
        grain=vec4(botany,.0);
        pilotView=vec3(0.);
        #ifdef USE_INSTANCING
          if (pilotFocus.w>0. && birth>=0.) pilotView=-(viewMatrix*vec4(pilotFocus.xyz,1.)).xyz;
          float phase=instanceMatrix[3].x*.86+instanceMatrix[3].z*.52;
          float variety=fract(dot(instanceMatrix[3].xz,vec2(.613,.271)));
          grain.w=variety;
          if(abs(botany.z)>.5 && position.y>.48){
            float rise=max(0.,position.y-.48);
            transformed.xz+=rise*vec2(.23*(variety-.5),.085*sin(phase));
            transformed.y+=dot(position.xz,vec2(.18*cos(phase),.17*sin(phase)))*min(1.,rise);
          }
          float wind=sin(season.x*1.83+phase)+.34*sin(season.x*3.1-phase);
          transformed.xz+=vec2(.043,.018)*detail.y*wind*(1.+season.y);
          if (birth>1.) {
            if(botany.z>-.5) transformed=vec3(0.);
          } else if (birth>=0.) {
            transformed*=smoothstep(birth-.022,birth+.069,season.w);
          } else if (birth<-1.) {
            // The first shoots are timed to individual seed landings. The
            // calyx stays closed until the stem has cleared its two leaves.
            float age=sowing+birth+2.;
            float bud=smoothstep(.39,.94,age);
            if(position.y>.355){
              transformed.xz*=.12+.88*bud;
              transformed.y=.355+(transformed.y-.355)*bud;
            }
            transformed.xz*=smoothstep(.04,.57,age);
            transformed.y*=smoothstep(.0,.46,age);
            glow+=.54*(1.-smoothstep(.28,1.16,age));
          }
        #endif`)
    // Dissolve the foreground leaves in a narrow cone when a pilot passes
    // behind a tree. The camera and the rover still have a clear route.
    shader.fragmentShader=vars+'uniform float nurseryPower;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
      #include <clipping_planes_fragment>
      float ray=dot(vViewPosition,pilotView);
      float depth=dot(pilotView,pilotView);
      if(ray>0. && ray<depth){
        float s=ray/depth;
        float r=length(vViewPosition-s*pilotView);
        float noise=fract(dot(floor(gl_FragCoord.xy),vec2(.38,.71)));
        if(r<mix(1.44,.62,s)+.31*noise) discard;
      }`).replace('#include <color_fragment>',`
      #include <color_fragment>
      if(abs(grain.z)>.5 && abs(grain.z)<1.5){
        float groove=grain.x*143.+sin(grain.y*13.+grain.x*44.)*.94;
        float crack=smoothstep(.84,.995,sin(groove*.48));
        diffuseColor.rgb*=.99+.21*cos(groove)+.14*sin(groove*2.7)-.41*crack;
      }else if(grain.z>1.5){
        float v=grain.y,u=abs(grain.x);
        if(grain.z<2.5){
          vec3 sap=grain.w>.48?vec3(.29,.044,.024):vec3(.012,.118,.087);
          vec3 edge=grain.w>.48?vec3(1.,.47,.139):vec3(.178,.79,.516);
          diffuseColor.rgb*=mix(sap,edge,smoothstep(.01,1.,v));
        }
        float vein=abs(fract(v*6.-u*1.67+.5)-.5);
        float ridge=1.-smoothstep(.012,.03+min(.09,fwidth(u)),u);
        float veins=1.-smoothstep(.015,.048+min(.056,fwidth(vein)),vein);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.86,.495),
          (.32*ridge+.16*veins)*(1.-smoothstep(3.,11.,length(vViewPosition))));
      }`).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      if(grain.z>1.5) roughnessFactor=mix(.58,.19,season.y);`).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float lightFactor=glow<0.?-glow*nurseryPower:glow;
      totalEmissiveRadiance+=diffuseColor.rgb*lightFactor*(.28+season.z*1.58);`)
  }
  return material
}

// The existing dome holds the tall central foliage. Four hydroponic trays
// run along its inside rim, with the fruit hanging from fixed flower stems.
function trays(add){
  // The steel skirt follows the dome's existing glass and meridian spacing.
  for(const [c,y,r,h] of [[dark,.203,1.325,.104],[ivory,.265,1.334,.038],
    [dark,.36,1.318,.031],[dark,.641,1.334,.065],[0xff993b,.691,1.323,.027]]){
    add(band,c,0,y,0,r,h,r)
  }
  for(let i=0;i<10;i++){
    const a=i*tau/10,s=Math.sin(a),c=Math.cos(a)
    function clip(tint,r,y,w,h,d,light=0){add(box,tint,s*r,y,c*r,w,h,d,a,0,0,light)}
    clip(dark,1.317,.46,.104,.49,.08)
    clip(ivory,1.342,.477,.08,.344,.054)
    clip(copper,1.345,.675,.119,.061,.072)
    const b=a+tau/20,u=Math.sin(b),v=Math.cos(b)
    if(i%2===0){
      add(box,dark,1.316*u,.492,1.316*v,.339,.143,.035,b)
      for(let j=-1;j<2;j++)add(box,0x7692a1,1.339*u,.492+j*.032,1.339*v,.29,.013,.012,b)
    }else{
      add(box,0xe8e6d8,1.318*u,.493,1.318*v,.315,.166,.042,b)
      add(box,dark,1.345*u,.493,1.345*v,.214,.078,.025,b)
      add(box,mint,1.361*u,.493,1.361*v,.127,.027,.012,b,0,0,-1)
    }
    // A row of warm grow lamps tucked beneath the upper crossbar.
    add(box,dark,.637*u,1.761,.637*v,.336,.059,.067,b)
    add(box,0xffbb59,.646*u,1.738,.646*v,.303,.041,.064,b,0,0,-1.68)
  }
  for(let i=0;i<4;i++){
    const a=i*tau/4-.65,s=Math.sin(a),c=Math.cos(a)
    function rail(tint,r,y,w,h,d,light=0){add(box,tint,s*r,y,c*r,w,h,d,a,0,0,light)}
    rail(dark,.99,.793,.86,.11,.24)
    rail(ivory,1.108,.797,.88,.081,.046)
    rail(0x51e6cd,1.133,.804,.73,.021,.01,-.8)
    rail(0x287569,.99,.858,.83,.038,.19)
    for(let j=-1;j<=1;j++){
      const b=a+j*.285,x=Math.sin(b),z=Math.cos(b),top=1.255-.06*Math.abs(j)
      add(stem,0x82ce58,x*.945,(top+.865)/2,z*.945,.015,top-.85,.015,b,.19)
      add.blade(x*.976,top-.025,z*.976,b-1.29,.19,.065,.023,.064,0x4baa53)
      add.blade(x*.976,top,z*.976,b+.93,.152,.062,.045,.048,0xb7e04d)
    }
  }
}
function fruit(add){
  add(pod,0xff5325,0,-.109,0,.105,.112,.105,0,0,0,.58)
  add(pod,0xffab21,0,-.141,0,.097,.087,.097,0,0,0,.51)
  add(leaf,0xffef9b,.026,-.078,.092,.016,.028,.009,0,0,-.36,.82)
  for(let i=0;i<5;i++){
    const a=tau*i/5
    add(leaf,0xaadd39,.048*Math.sin(a),-.024,.048*Math.cos(a),.034,.021,.07,a,.36)
  }
}
function seeder(add){
  // A young plant is protected by a compact seed vault on the north flange.
  for(const [color,y,r,h,light=0] of [
    [dark,.094,.34,.29],[ivory,.303,.316,.181],[0xe7552d,.398,.334,.047],
    [dark,.454,.34,.078],[0xffc145,.503,.304,.035,-1.7],[0x65462f,.518,.273,.026],
    [dark,1.79,.229,.085],[0xffbd52,1.847,.171,.048,-2],[ivory,1.899,.185,.066],
    [dark,1.949,.118,.046],[mint,1.981,.069,.024,-1.3]
  ])add(drum,color,0,y,nozzleZ,r,h,r,0,0,0,light)
  for(const a of [0,1.62,-1.62]){
    const s=Math.sin(a),c=Math.cos(a)
    add(box,dark,.319*s,1,.319*c+nozzleZ,.04,1.05,.04,a)
    add(box,ivory,.338*s,1,.338*c+nozzleZ,.025,1.05,.017,a)
    add(box,dark,.339*s,.297,.339*c+nozzleZ,.098,.38,.078,a)
    add(box,copper,.339*s,.416,.339*c+nozzleZ,.102,.047,.084,a)
    for(let j=0;j<3;j++){
      const b=(j+.5)*Math.PI/6,r=.166+.153*Math.cos(b)
      add(box,dark,r*s,1.516+.274*Math.sin(b),r*c+nozzleZ,.036,.154,.038,a,-Math.atan2(.153*Math.sin(b),.274*Math.cos(b)))
    }
  }
  for(const a of [2.38,Math.PI,-2.38]){
    for(let j=-1;j<=1;j++){
      add(box,dark,.316*Math.sin(a),.301+j*.032,.316*Math.cos(a)+nozzleZ,.118,.014,.008,a)
    }
  }
  add(stem,0x559b3e,0,1.038,nozzleZ,.025,1.04,.025)
  for(let i=0;i<11;i++){
    const a=i*2.4,r=.24-.012*(i%4)
    add.blade(0,.641+.086*i,nozzleZ,a,r,.074,.07+i*.009,.102,i%2?0x69be49:0x2d9e69)
  }
  for(let i=0;i<5;i++)add.blade(0,1.521,nozzleZ,i*tau/5,.098,.046,.119,.036,0xffbc51)
  for(const x of [-.14,.14]){
    add(stem,0x68bd48,x,.664,nozzleZ-.098,.011,.29,.011)
    for(let j=0;j<3;j++)add.blade(x,.676+.044*j,nozzleZ-.098,j*2.4,.111,.034,.092,.034,0x8fd452)
  }
}

// Rim reflections without a second scene render or a refraction target.
function shield(group){
  const glass=new T.MeshStandardMaterial({color:0xa7edea,transparent:true,opacity:.083,
    roughness:.13,depthWrite:false})
  glass.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float reflection=1.-abs(dot(normalize(vViewPosition),normal));
      diffuseColor.a+=.46*reflection*reflection;
      outgoingLight+=vec3(.19,.39,.55)*reflection;
      #include <opaque_fragment>`)
  }
  const mesh=new T.Mesh(new T.CylinderGeometry(.274,.31,1.248,18,1,true),glass)
  mesh.position.set(0,1.123,nozzleZ)
  mesh.name='Seed vault'
  group.add(mesh)
}

function star(add,x,y,z,a,r,flex){
  const center=add.point(x,y,z,0xffba4b,.8,flex)
  for(let i=0;i<5;i++){
    const b=a+i*tau/5,u=Math.sin(b),v=Math.cos(b)
    const petal=(d,s,h,c)=>add.point(x+r*(u*d+v*s),y+r*h,z+r*(v*d-u*s),c,.49,flex)
    const l=petal(.58,-.371,.35,0xffb091),m=petal(.63,0,.66,0xffedde)
    const w=petal(.58,.371,.35,0xffd3a5),p=petal(1.12,0,.53,0xfff9cf)
    add.faces(center,l,m,l,p,m,center,m,w,w,m,p)
  }
  add(leaf,0xffaf30,x,y+.63*r,z,.34*r,.55*r,.34*r,a,0,0,.94,flex)
}

function tree(add){
  const base=[0,.216,0],fork=[.077,1.077,-.035],upper=[-.055,1.752,.043]
  add.bough([0,-.073,0],base,.249,.192,9,true)
  for(let i=0;i<6;i++){
    const a=i*tau/6
    add.bough([.384*Math.sin(a),-.032,.384*Math.cos(a)],[0,.212,0],.059,.121,4,true)
  }
  add.bough(base,fork,.186,.134,8)
  add.bough(fork,upper,.134,.081,7)
  function crown([x,y,z],a,size,bloom){
    for(let i=0;i<7;i++){
      const b=a+i*2.4,d=size*(.457+.061*Math.sin(i*13+a))
      const h=i<5?-.092:.154
      add.blade(x,y,z,b,d,d*.39,h,.131*size,i%2?0xfffff3:0xecd8d8,2)
    }
    if(bloom)star(add,x,y+.119,z,a,.136,.11)
  }
  for(let i=0;i<6;i++){
    const a=i*2.4,r=1.08-.072*i,h=1.621+.175*i,u=Math.sin(a),v=Math.cos(a)
    const node=[u*r*.7,h-.34,v*r*.7],end=[u*r,h,v*r]
    add.bough(i<3?fork:upper,node,.079,.053)
    add.bough(node,end,.055,.027)
    crown(end,a,1+.14*Math.sin(i*11),i%2===0)
    if(i%2)continue
    const b=a+.71,tip=[Math.sin(b)*r*.74,h+.277,Math.cos(b)*r*.74]
    add.bough(node,tip,.044,.02)
    crown(tip,b,.853,false)
  }
  const leader=[.081,2.78,-.05]
  add.bough(upper,leader,.078,.031)
  crown(leader,1.27,1.12,true)
}
function herbs(add){
  for(let j=0;j<6;j++){
    const a=j*2.4,s=Math.sin(a),c=Math.cos(a),h=.23+.19*Math.sin(j*2.48)**2
    const root=add.point(.031*s,0,.031*c,0x356c2b,.02,0)
    const tip=add.point(s*.184,h,c*.184,0xdafa7a,.11,1)
    const left=add.point(.059*s+.022*c,h*.57,.059*c-.022*s,0x8db742,.04,.36)
    const right=add.point(.059*s-.022*c,h*.57,.059*c+.022*s,0x5d982f,.04,.36)
    add.faces(root,left,tip,root,tip,right)
  }
}
function flower(add){
  add(stem,0x609c3b,0,.174,0,.012,.38,.012,0,0,0,.01,.33)
  for(let i=0;i<3;i++)add.blade(0,.069+i*.045,0,2.41*i,.129,.035,.123,.03,0x81c74d,3,.54)
  star(add,0,.358,0,.21,.097,.65)
}

function batch(group,material,draw,n){
  const geo=model(draw)
  if(n)geo.setAttribute('birth',new T.InstancedBufferAttribute(new Float32Array(n).fill(-1),1))
  const mesh=n?new T.InstancedMesh(geo,material,n):new T.Mesh(geo,material)
  mesh.name=draw.name
  mesh.receiveShadow=true
  group.add(mesh)
  return mesh
}

// Six hinged vanes on the cap. The long edge pivots about the brass pin,
// keeping the blue guide lights visible from both the high and low camera.
function vane(add){
  add(drum,copper,0,0,0,.038,.164,.038,0,0,Math.PI/2)
  add(box,dark,0,.135,0,.134,.263,.055)
  add(box,ivory,0,.16,.031,.113,.219,.015)
  add(box,copper,0,.278,0,.143,.045,.066)
  add(box,mint,0,.158,.043,.035,.167,.011,0,0,0,1.6)
  add(box,mint,0,.296,0,.083,.014,.069,0,0,0,1.2)
  for(const x of [-.052,.052])add(box,0x67dfe1,x,.16,-.03,.013,.223,.008,0,0,0,.87)
}

function kernel(add){
  add(pod,0xffbe49,0,0,0,.034,.055,.034,0,0,0,1.4)
  add(leaf,0xfff5b6,0,.031,0,.028,.044,.028,0,0,0,2)
  for(const side of [-1,1]){
    add(leaf,0xfeffef,.021*side,-.059,0,.012,.067,.023,0,0,.34*side,.68)
  }
  add(leaf,0x64fbd8,0,-.105,0,.01,.095,.01,0,0,0,1.16)
}

function shoot(add){
  herbs(add)
  add(stem,0x42934a,0,.175,0,.013,.38,.013,0,0,0,.08,.23)
  for(const a of [.3,Math.PI+.3]){
    add.blade(0,.094,0,a,.226,.079,.137,.084,0x53c578,3,.38)
    add.blade(0,.181,0,a+1.15,.144,.063,.124,.054,0xb3ec57,3,.29)
  }
  star(add,0,.36,0,.4,.104,.23)
}

function firstGarden(group,material,height,sowing,rng){
  const count=38,pose=new T.Object3D(),up=new T.Vector3(0,1,0),velocity=new T.Vector3()
  const arms=batch(group,material,vane,6),seeds=batch(group,material,kernel,count)
  const bed=batch(group,material,shoot,count)
  arms.boundingSphere=new T.Sphere(new T.Vector3(0,1.8,nozzleZ),.68)
  seeds.boundingSphere=new T.Sphere(new T.Vector3(0,1.5,nozzleZ),4.7)
  for(const mesh of [arms,seeds])mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const palette=[0xffed97,0xff97b6,0xb4ffff,0xfff2dc],color=new T.Color(),white=new T.Color()
  const paths=[]
  // Interleave the rows so low quality retains the whole arc. Keep the
  // nursery on the north side, clear of the glass dome and its service path.
  for(let i=0;i<count;i++){
    const row=i%4,rank=Math.floor(i/4)
    const a=-1.41+2.82*((rank*7%10)+.22+.49*(row%2)+.17*rng())/10
    const r=.61+row*.55+.18*rng(),x=Math.sin(a)*r,z=nozzleZ-Math.cos(a)*r
    const y=height(x,z),time=.8+.176*r+.16*rng(),launch=.39+.17*row+.81*rng()
    const size=(.77+.61*rng())*(row===0?1.23:1)
    paths.push({x,y,z:z-nozzleZ,time,launch,bend:(rng()-.5)*.39})
    pose.position.set(x,y-.017,z)
    pose.rotation.set(0,tau*rng(),0)
    pose.scale.setScalar(size)
    pose.updateMatrix()
    bed.setMatrixAt(i,pose.matrix)
    bed.geometry.attributes.birth.setX(i,-2-launch-time)
    bed.setColorAt(i,color.setHex(palette[i%4]).lerp(white,.3))
  }
  bed.computeBoundingSphere()
  const smooth=T.MathUtils.smoothstep
  let last=-1
  return (range,low,still)=>{
    const clock=sowing.value
    arms.visible=bed.visible=range<26
    seeds.visible=!still&&range<26&&clock<3.27
    if(!arms.visible)return
    bed.count=low?20:count
    if(last!==clock){
      const lift=smooth(clock,0,.62),settle=smooth(clock,.62,.98)
      const spread=.13+lift*1.53-.21*settle-.28*smooth(clock,3.31,4.92)
      pose.scale.setScalar(1)
      for(let i=0;i<6;i++){
        const a=tau*i/6+.36*lift+.44*smooth(clock,.48,3.31)
        pose.position.set(.205*Math.sin(a),1.798,nozzleZ+.205*Math.cos(a))
        pose.rotation.set(spread,a,0,'YXZ')
        pose.updateMatrix()
        arms.setMatrixAt(i,pose.matrix)
      }
      arms.instanceMatrix.needsUpdate=true
      last=clock
    }
    if(!seeds.visible)return
    seeds.count=0
    for(let i=0;i<bed.count;i++){
      const {x,y,z,time,launch,bend}=paths[i],u=(clock-launch)/time
      if(u<0||u>=1)continue
      // Constant downward acceleration, with a small crosswind. Orient
      // each winged seed along its own tangent, including the descent.
      const lift=4.6*time*time,wind=bend*Math.sin(u*Math.PI),dy=y-2
      pose.position.set(x*u+wind,2+u*(dy+lift*(1-u)),nozzleZ+z*u)
      velocity.set(x+bend*Math.PI*Math.cos(u*Math.PI),dy+lift*(1-2*u),z).normalize()
      pose.quaternion.setFromUnitVectors(up,velocity)
      pose.scale.setScalar(.32+.68*smooth(u,0,.085))
      pose.updateMatrix()
      seeds.setMatrixAt(seeds.count++,pose.matrix)
    }
    seeds.instanceMatrix.needsUpdate=true
  }
}

// Match the diagonal of every metre of terrain. One shader reveals the wet
// speckled front, avoiding a second per-frame mesh and overlapping decals.
function carpet(group,weather,height,arrival,shade,sowing){
  const xyz=[],colors=[],indices=[],ages=[],roots=[]
  const tint=new T.Color()
  for(let z=-19;z<=7;z++)for(let x=-19;x<=14;x++){
    const i=ages.length
    xyz.push(x,height(x,z)+.012,z)
    ages.push(arrival(x,z))
    let nearest=0,weight=0
    for(let k=0;k<treeOffsets.length;k++){
      const [dx,dz]=treeOffsets[k]
      const cover=1-((x-dx)**2+(z-dz)**2)/3.4
      if(cover>weight){nearest=k;weight=cover}
    }
    roots.push(nearest,weight*weight)
    const patch=Math.sin(x*.54+Math.cos(z*.91))*Math.cos(z*.69-x*.12)
    tint.setHSL(.308+.083*patch,.61,.253+.061*Math.sin(z*1.8+x*.83)-patch*.043)
    colors.push(tint.r,tint.g,tint.b)
    if(x<14&&z<7)indices.push(i,i+34,i+1,i+1,i+34,i+35)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setAttribute('arrival',new T.Float32BufferAttribute(ages,1))
  geo.setAttribute('roots',new T.Float32BufferAttribute(roots,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const material=new T.MeshStandardMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  material.onBeforeCompile=shader=>{
    shader.uniforms.season=weather
    shader.uniforms.canopy=shade
    shader.uniforms.sowing=sowing
    shader.vertexShader=`attribute float arrival; attribute vec2 roots;
      uniform float canopy[${treeOffsets.length}]; varying vec4 patchInfo;\n`+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\npatchInfo=vec4(position.xz,arrival,roots.y*canopy[int(roots.x)]);')
    shader.fragmentShader='uniform vec4 season; uniform float sowing; varying vec4 patchInfo;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=patchInfo.xy;
      float grain=fract(sin(dot(floor(p*71.),vec2(31.97,7.31)))*3821.);
      float frond=sin(6.4*p.x+cos(8.1*p.y))+cos(4.2*p.y-3.7*p.x);
      float fiber=sin(52.*p.y+4.*sin(p.x*24.))*cos(37.*p.x-11.*p.y);
      float edge=season.w-patchInfo.z+.061*frond+.096*(grain-.5);
      // Water follows shallow branching furrows on the actual terrain.
      // Let the original moss front take over once the seedlings emerge.
      float stream=0.,foam=0.;
      if(sowing<5.){
        vec2 d=p-vec2(0.,${nozzleZ});
        float r=length(d);
        float bed=(1.-smoothstep(2.57,3.63,r))*smoothstep(.73,1.61,-p.y);
        float fade=bed*(1.-smoothstep(3.71,5.,sowing));
        float age=sowing-.59-r*.52-.077*frond-.052*(grain-.5);
        float branch=sin(5.6*d.x+1.63*sin(d.y*2.64)+2.2*d.y)+.29*frond;
        float vein=1.-smoothstep(.035,.33,abs(branch+.065*fiber));
        float wave=1.-smoothstep(.032,.28,abs(age));
        stream=fade*smoothstep(-.14,.06,age)*(1.-smoothstep(.18,1.43,age))*(.35+.65*vein);
        foam=fade*(wave*(.19+.45*vein+.35*grain)+vein*.46*(1.-smoothstep(0.,.18,abs(age-.49))));
        edge=mix(edge,min(edge,age+.1),bed*(1.-smoothstep(-.21,.1,age)));
        if(stream+foam>.035)edge=max(edge,.18);
      }
      float cover=smoothstep(.0,.21,edge);
      if(edge<0. || grain<.007+.13*(1.-cover)) discard;
      diffuseColor.rgb*=(.69+.55*grain+.14*frond+.12*fiber-.25*season.y)*(1.-patchInfo.w);
      diffuseColor.rgb+=vec3(.139,.094,.005)*(1.-cover);
      diffuseColor.rgb+=vec3(.062,.068,.013)*smoothstep(.48,1.1,fiber+.4*grain);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.014,.33,.37),stream);
      totalEmissiveRadiance+=vec3(.33,.92,.78)*foam*(.67+.32*season.z);`)
  }
  const mesh=new T.Mesh(geo,material)
  mesh.name='Moss'
  mesh.receiveShadow=true
  group.add(mesh)
  return material
}

// Both showers and airborne seeds live in local space. Endpoint heights are
// sampled a single time, including slopes behind the dome.
function weatherEffects(group,weather,height,rng){
  function particles(lines,n){
    const positions=[],data=[]
    for(let i=0;i<n;i++){
      const x=lines?rng()*36-20:rng()*21-12
      const z=lines?rng()*34-19:rng()*18-13
      const y=height(x,z),phase=rng(),speed=rng()
      positions.push(x,y,z)
      data.push(phase,speed,0)
      if(lines){
        positions.push(x,y,z)
        data.push(phase,speed,.17+rng()*.26)
      }
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geo.setAttribute('drift',new T.Float32BufferAttribute(data,3))
    geo.boundingSphere=new T.Sphere(new T.Vector3(0,5,0),34)
    return geo
  }
  const drops=1120
  const water=new T.LineBasicMaterial({color:0xceeafe,transparent:true,depthWrite:false})
  water.onBeforeCompile=shader=>{
    shader.uniforms.season=weather
    shader.vertexShader='uniform vec4 season; attribute vec3 drift;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
      #include <begin_vertex>
      float h=fract(drift.x-season.x*(.83+drift.y*.42))*11.+drift.z;
      transformed+=vec3(-.193,1.,.036)*h;`)
  }
  const shower=new T.LineSegments(particles(true,drops),water)
  shower.name='Rain'
  const dust=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{season:weather,power:{value:1}},
    vertexShader:`
      attribute vec3 drift;
      uniform vec4 season;
      uniform float power;
      varying vec4 tint;
      void main(){
        float t=season.x, p=fract(drift.x+t*(.22+.25*drift.y));
        vec3 v=position;
        if(drift.y<.66){
          float release=smoothstep(.0,.81,p);
          v=mix(vec3(0.,2.0,${nozzleZ}),position,release);
          v.y+=(7.3+2.55*drift.y)*p*(1.-p);
          tint=vec4(1.,.85+.15*drift.y,.36+drift.y,power*(1.-smoothstep(.29,.88,p)));
        } else {
          v+=vec3(.7*cos(p*6.283),.78+.38*sin(p*6.283),.4*sin(p*6.283));
          tint=vec4(1.,.79,.19,season.z*smoothstep(.24,.7,season.w)*(.3+.7*sin(p*3.1416)));
        }
        gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
        tint.a*=1.-smoothstep(29.,52.,gl_Position.w);
        gl_PointSize=clamp((29.+21.*season.z)/gl_Position.w,1.,13.);
      }`,
    fragmentShader:`
      varying vec4 tint;
      void main(){
        float radius=length(gl_PointCoord-.5);
        float shine=.73*(1.-smoothstep(.08,.19,radius))+.27*(1.-smoothstep(.0,.5,radius));
        gl_FragColor=vec4(tint.rgb,tint.a*shine);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const seeds=new T.Points(particles(false,124),dust)
  seeds.name='Seeds'
  group.add(shower,seeds)
  return (t,low,still)=>{
    const rain=still?0:clamp(t.rain||0)
    shower.visible=rain>0
    water.opacity=.23+.28*rain
    shower.geometry.setDrawRange(0,2*Math.round(drops*rain*(low?.45:1)))
    seeds.visible=!still&&(t.powered||weather.value.z>0)
    dust.uniforms.power.value=t.powered?clamp(((t.elapsed??5)-2.67)/1.75):0
    seeds.geometry.setDrawRange(0,low?62:124)
  }
}

function grove(group,material,weather,height,e,rng,sowing){
  const dome=e.buildings[2]
  const protectedSites=[
    ...deposits.map(p=>[p,1.15]),...campSites('escape').map(p=>[p,p.radius+.38]),
    [e.buildings[0],2],[e.buildings[1],1.92],[dome,1.34],
    [{x:144,z:144},5.32],[{x:138.35,z:143.15},3.48],[{x:134.55,z:142.4},3.1]
  ]
  function arrival(x,z){
    const radius=Math.hypot(x,z*(z>0?1.68:.94))
    const ripple=.043*Math.sin(.72*x-z*.85)+.037*Math.cos(x*.85+z*1.47)
    if(protectedSites.some(([p,r])=>(p.x-dome.x-x)**2+(p.z-dome.z-z)**2<r*r))return 1.6
    return Math.max((radius-3.8)/15+ripple,(z-3.7)*.4,(-z-16)*.42,(-x-16)*.43,(x-11)*.46)
  }
  const shade={value:new Float32Array(treeOffsets.length)}
  const soil=carpet(group,weather,height,arrival,shade,sowing)
  const pose=new T.Object3D(),color=new T.Color()
  function plant(mesh,i,x,z,size,age){
    pose.position.set(x,height(x,z)-.015,z)
    pose.scale.setScalar(size)
    pose.rotation.y=rng()*tau
    pose.updateMatrix()
    mesh.setMatrixAt(i,pose.matrix)
    mesh.geometry.attributes.birth.setX(i,age)
  }
  const layers=[]
  for(const [form,n] of [[herbs,710],[flower,185]]){
    const plants=batch(group,material,form,n)
    let i=0
    for(let tryNo=0;tryNo<6*n&&i<n;tryNo++){
      const x=rng()*28-16,z=rng()*20-16
      const age=arrival(x,z)
      const density=.65+.29*Math.sin(x*1.3)*Math.cos(z*.95)
      if(age>.897||Math.hypot(x,z)<3.15||rng()>density)continue
      plant(plants,i,x,z,.46+.72*rng(),Math.max(0,age)+.025)
      color.set(form===flower?[0xffa4cc,0xffdc86,0xd4ffff,0xffeec4][i%4]:0xffffff)
      plants.setColorAt(i++,color.multiplyScalar(.68+.5*rng()))
    }
    plants.count=i
    plants.computeBoundingSphere()
    layers.push([plants,i])
  }
  const trees=batch(group,material,tree,treeOffsets.length)
  treeOffsets.forEach(([x,z],i)=>plant(trees,i,x,z,.83+rng()*.34,.45+i/24))
  trees.computeBoundingSphere()
  const birth=trees.geometry.attributes.birth
  const effects=weatherEffects(group,weather,height,rng)
  return (t,low,still)=>{
    soil.roughness=.95-weather.value.y*.68
    for(const [plants,n] of layers)plants.count=t.life<=.025?0:low?Math.round(n*.38):n
    trees.count=treeCount(t.life)
    for(let i=0;i<treeOffsets.length;i++){
      const cut=t.cut?.includes(i)
      const age=cut?2:Math.fround(.45+i/24)
      shade.value[i]=i>=trees.count?0:cut?.12:.56*clamp((t.life-age)*12)
      if(birth.getX(i)===age)continue
      birth.setX(i,age)
      birth.needsUpdate=true
    }
    effects(t,low,still)
  }
}

export function createTerraformView(scene,ground){
  const still=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  const weather={value:new T.Vector4()}
  const focus={value:new T.Vector4(0,0,0,0)}
  const power={value:0}
  const sowing={value:5}
  const material=surface(weather,focus,power,sowing)
  const root=new T.Group(),wild=new T.Group()
  root.name='Terraforming'
  root.add(wild)
  scene.add(root)
  const pose=new T.Object3D(),tint=new T.Color()
  let crop,update,nursery,previous,lastTime,wet
  function reset(){
    root.visible=wild.visible=false
    lastTime=wet=0
  }
  function clear(){
    root.traverse(item=>{
      item.geometry?.dispose()
      if(item.material&&item.material!==material)item.material.dispose()
      if(item.isInstancedMesh)item.dispose()
    })
    wild.clear()
    root.clear().add(wild)
    crop=update=nursery=previous=null
  }
  function render(e,t,time,hour,low=false,context={}){
    const site=e.buildings[2]
    if(!t||site?.kind!=='greenhouse')return reset()
    const {x,z}=site
    const {pilot,camera,shot}=context
    const range=camera?Math.hypot(camera.position.x-x,camera.position.z-z):0
    if(range>94){root.visible=false;return}
    if(pilot&&!context.director&&!shot)focus.value.set(pilot.x,pilot.y+.94,pilot.z,1)
    else focus.value.w=0
    if(!crop||root.position.x!==x||root.position.z!==z){
      if(crop)clear()
      root.position.set(x,ground.height(x,z),z)
      batch(root,material,trays)
      crop=batch(root,material,fruit,12)
      crop.boundingSphere=new T.Sphere(new T.Vector3(0,1.1,0),1.5)
    }
    root.visible=true
    power.value=t.powered?1:0
    const night=clamp((Math.abs(hour-12)-5)*.65)
    wet=Math.max(t.rain||0,wet-Math.max(0,time-lastTime)*.082)
    lastTime=time
    weather.value.set(still?0:time,wet,night,t.life||0)
    material.roughness=.8-weather.value.y*.52
    const stage=Math.round(clamp(t.crop)*120)
    if(previous!==stage){
      previous=stage
      for(let i=0;i<12;i++){
        const j=i%3-1,a=Math.floor(i/3)*tau/4-.65+j*.285
        const age=clamp((stage/120-(i*7%12)*.034)*1.65)
        pose.position.set(Math.sin(a)*1.03,1.255-.06*Math.abs(j),Math.cos(a)*1.03)
        pose.scale.setScalar(.16+.84*age)
        pose.rotation.y=a
        pose.updateMatrix()
        crop.setMatrixAt(i,pose.matrix)
        crop.setColorAt(i,tint.setRGB(.23+.77*age,1.84-age*.97,.55+age*.36))
      }
      crop.instanceMatrix.needsUpdate=crop.instanceColor.needsUpdate=true
    }
    wild.visible=t.seeded
    if(!wild.visible)return
    if(!update){
      batch(wild,material,seeder)
      shield(wild)
      const height=(dx,dz)=>ground.height(x+dx,z+dz)-root.position.y
      update=grove(wild,material,weather,height,e,random(ground.seed+972),sowing)
      nursery=firstGarden(wild,material,height,sowing,random(ground.seed+1563))
    }
    sowing.value=still?5:Math.min(5,t.elapsed??5)
    nursery(range,low,still)
    update(t,low||range>33,still)
  }
  reset()
  return {reset,render,dispose(){clear();material.dispose();root.removeFromParent()}}
}
