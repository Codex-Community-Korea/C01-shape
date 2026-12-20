import * as T from 'three'
import {delta,random} from '../planet/terrain.mjs'

export const glasshouseSite=Object.freeze({kind:'glasshouse',x:131.7,z:139.45,radius:2.4})
const {PI,sin,cos}=Math
const vec=(...p)=>new T.Vector3(...p)
const ink=0x172638,steel=0x596e7a,silver=0xb9ccce,ivory=0xe3e4d9
const copper=0xe26929,sea=0x128790,green=0x539849
const clamp=v=>Math.min(1,Math.max(0,v))

// Bake the plinth, ribs, irrigation fittings and lighting into one opaque draw.
// The detail attribute marks grow lights, status diodes, soil and leafy stems.
function chassis(){
  const pos=[],normal=[],rgb=[],detail=[],indices=[]
  const block=new T.BoxGeometry(),tube=new T.CylinderGeometry(1,1,1,8)
  const round=new T.SphereGeometry(1,8,5),pellet=new T.SphereGeometry(1,5,3),axis=vec(0,1,0)
  const m=new T.Matrix4(),norm=new T.Matrix3(),q=new T.Quaternion()
  const point=vec(),n=vec(),pigment=new T.Color()
  function part(shape,color,p,size,kind=0,rotation){
    const src=shape.attributes,off=pos.length/3
    m.compose(p,rotation||q.identity(),size)
    norm.getNormalMatrix(m)
    pigment.set(color)
    for(let i=0;i<src.position.count;i++){
      point.fromBufferAttribute(src.position,i).applyMatrix4(m)
      n.fromBufferAttribute(src.normal,i).applyNormalMatrix(norm)
      pos.push(point.x,point.y,point.z)
      normal.push(n.x,n.y,n.z)
      rgb.push(pigment.r,pigment.g,pigment.b)
      detail.push(kind)
    }
    for(const i of shape.index.array)indices.push(off+i)
  }
  function box(c,x,y,z,w,h,d,kind=0){
    part(block,c,vec(x,y,z),vec(w,h,d),kind)
  }
  function pipe(c,a,b,r,kind=0){
    const dir=b.clone().sub(a)
    const size=vec(r,dir.length(),r)
    part(tube,c,a.clone().lerp(b,.5),size,kind,q.setFromUnitVectors(axis,dir.normalize()))
  }
  function cap(c,x,y,z,w,h,d,kind=0){
    part(round,c,vec(x,y,z),vec(w,h,d),kind)
  }

  box(ink,0,.084,0,4.31,.32,2.08)
  box(steel,0,.255,0,4.26,.064,2.035)
  box(ink,0,.39,0,4.21,.235,1.9)
  // Paired supply and return lines. The cylinders turn up behind each tray.
  for(const side of [-1,1]){
    const z=side*.88
    pipe(steel,vec(-2.06,.68,z),vec(2.06,.68,z),.032)
    box(ink,0,.589,z,4.19,.07,.083)
    box(steel,0,.607,z,4.19,.035,.091)
    for(const j of [-1,0,1]){
      const x=j*1.05
      box(copper,x,.28,side*1.023,.37,.05,.03)
    }
    pipe(ink,vec(-2.02,2.128,.394*side),vec(2.02,2.128,.394*side),.053)
    box(ivory,0,2.074,.394*side,4.03,.062,.083)
    box(0xffb754,0,2.034,.394*side,3.99,.035,.068,1)
  }
  box(ink,0,2.331,0,4.24,.063,.167)
  box(silver,0,2.372,0,4.24,.023,.11)
  for(let i=0;i<4;i++){
    const x=(i-1.5)*1.05
    box(ivory,x,.407,0,.993,.276,1.97)
    box(ink,x,.547,0,.971,.044,1.791)
    box(0x523126,x,.582,0,.936,.058,1.72,3)
    box(steel,x,.62,0,.036,.014,1.77)
    for(const k of [-1,1]){
      box(silver,x+k*.49,.567,0,.028,.125,1.77)
      pipe(sea,vec(x+k*.318,.638,-.84),vec(x+k*.318,.638,.84),.011)
      pipe(copper,vec(x+k*.318,.63,.844),vec(x+k*.318,.674,.88),.021)
      box(ink,x,.438,k*.988,.81,.051,.016)
      box(sea,x-.06,.439,k*1.003,.655,.024,.016)
      for(let j=0;j<=i;j++)box(0x67ffe7,x+.23+j*.043,.439,k*1.014,.024,.024,.012,2)
    }
    // Speckled porous clay granules, with an occlusion pool around the roots.
    cap(0x35201d,x,.608,-.13,.354,.014,.45,3)
    for(let k=0;k<12;k++){
      const angle=k*2.4,r=.09+k*.029
      part(pellet,k%2?0xb88a52:0x97663d,vec(x+r*cos(angle),.613,.029+1.79*r*sin(angle)),vec(.025,.017,.03),3)
    }
    // Recessed collection bin between the drip connectors and the front rail.
    box(ink,x,.634,.707,.752,.049,.22)
    for(const side of [-1,1]){
      box(steel,x,.666,.707+side*.108,.764,.084,.019)
      box(copper,x,.711,.707+side*.108,.766,.018,.021)
      box(steel,x+side*.374,.668,.707,.019,.082,.216)
    }
    box(ink,x,.669,.82,.17,.044,.015)
    box(0x67ffe7,x,.669,.83,.108,.012,.005,2)
    plant(x,i,pipe,cap)
  }

  // The barrel vault has a separate dark gasket below its aluminium skin.
  for(let j=-2;j<=2;j++){
    const x=j*1.05,end=Math.abs(j)===2
    for(const side of [-1,1]){
      const z=side*.964
      box(ink,x,.856,z,.094,1.03,.093)
      box(silver,x,1.069,side*.987,.056,.688,.063)
      box(ink,x,.503,z,.115,.467,.144)
      box(end?copper:sea,x,.687,z,.126,.083,.153)
      box(ivory,x,.756,z,.121,.045,.151)
      for(const h of [.397,.61])box(0x68e0d0,x,h,side*1.038,.029,.029,.012,2)
    }
    for(let i=0;i<20;i++){
      const a=i*PI/20,b=(i+1)*PI/20
      const rib=(r,angle)=>vec(x,1.363+r*sin(angle),r*cos(angle))
      pipe(ink,rib(.952,a),rib(.952,b),.047)
      pipe(i===9||i===10?copper:silver,rib(.993,a),rib(.993,b),.034)
    }
  }

  // Narrow water accumulators behind each end bay. Horizontal flanges, fill
  // windows and a pressure hose tie these back to the two delivery rails.
  for(const side of [-1,1]){
    const x=side*1.921,z=-.554
    const run=(c,y0,y1,r)=>pipe(c,vec(x,y0,z),vec(x,y1,z),r)
    run(steel,.635,1.57,.142)
    run(sea,.752,1.462,.149)
    cap(silver,x,1.567,z,.142,.09,.142)
    for(const h of [.7,.913,1.29,1.495])run(h<1?ink:ivory,h,h+.042,.16)
    box(ink,x,1.115,z+.15,.084,.304,.031)
    box(0x84e5ec,x,1.081,z+.169,.04,.199,.012,2)
    pipe(steel,vec(x,1.637,z),vec(x,1.71,z),.029)
    pipe(copper,vec(x,1.71,z),vec(x,1.71,-.876),.029)
    pipe(copper,vec(x,1.71,-.876),vec(x,.689,-.876),.029)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('normal',new T.Float32BufferAttribute(normal,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setAttribute('detail',new T.Float32BufferAttribute(detail,1))
  geo.setIndex(indices)
  block.dispose()
  tube.dispose()
  round.dispose()
  pellet.dispose()
  return geo
}

function fruitPosition(x,j){
  if(j===0)return vec(x-.025,1.39,.34)
  const stagger=.094*sin(7.7*x)
  return j===1?vec(x-.288,1.17+stagger,.18):vec(x+.289,1.56-stagger,.147)
}
function plant(x,i,pipe,cap){
  const base=vec(x,.608,-.15),top=vec(x+.048*sin(i*8),1.758+.044*cos(i*5),-.151)
  pipe(green,base,top,.023,4)
  for(const side of [-1,1]){
    const branch=vec(x+side*.217,1.26,-.39)
    pipe(0x518c3b,base,branch,.014,4)
  }
  for(let j=0;j<3;j++){
    const p=fruitPosition(x,j)
    const point=vec(p.x,p.y+.176,p.z-.04)
    pipe(0x6eb24e,vec(x,p.y+.04,-.15),point,.012,4)
    pipe(green,point,vec(p.x,p.y+.092,p.z),.009,4)
  }
  const flower=top.clone().add(vec(-.036,.068,.023))
  pipe(green,top,flower,.012,4)
  for(let j=0;j<6;j++){
    const a=j*PI/3
    cap(0xffefd4,flower.x+.055*cos(a),flower.y+.055*sin(a),flower.z-.012,.033,.032,.017,4)
  }
  cap(0xffba38,flower.x,flower.y,flower.z,.036,.036,.028,4)
}

// The centre seam stays raised along the blade. UVs carry the botanical
// pattern so a close camera sees veins without textures or extra strips.
function foliage(){
  const rng=random(24681),positions=[],colors=[],uv=[],indices=[]
  const c=new T.Color()
  function leaf(x,y,z,a,length,width,lift,tint){
    const start=positions.length/3
    const curl=(rng()-.5)*width*.85,twist=rng()-.5
    for(let i=0;i<=9;i++){
      const t=i/9,reach=length*t
      const spread=Math.max(.002,sin(t*PI)**.78*width*(i%2?.906:1))
      const h=lift*t+length*(.27*sin(PI*t)-.117*t*t*t)
      for(let j=-1;j<=1;j++){
        const w=spread*j+curl*t*t
        const fold=-Math.abs(j)*spread*.34+j*spread*twist*(.25+1.37*t)
        positions.push(x+cos(a)*reach-sin(a)*w,y+h+fold,z+sin(a)*reach+cos(a)*w)
        uv.push(j,t)
        c.set(tint).multiplyScalar(.59+t*.59+(1-Math.abs(j))*.126)
        colors.push(c.r,c.g,c.b)
        if(i&&j>-1){
          const k=start+i*3+j+1
          indices.push(k-4,k-3,k-1,k-1,k-3,k)
        }
      }
    }
  }
  const leafTints=[0x4e9b57,0x559d38,0x78b840,0x389969,0x68ab58,0x499673]
  for(let i=0;i<4;i++){
    const x=(i-1.5)*1.05
    const tint=()=>leafTints[Math.floor(rng()*leafTints.length)]
    for(let j=0;j<13;j++){
      const k=j/13
      leaf(x,.754+j*.083,-.15,j*2.4+i*.43,.414-.205*k+.04*rng(),.138-.048*k,.115+.117*rng(),tint())
    }
    for(const side of [-1,1]){
      // Paired leaflets on the front truss frame the fruit above the collar.
      leaf(x-.014,1.505,.119,side<0?2.94:.32,.287,.09,.097+side*.046,tint())
      leaf(x-.017,1.532,.218,side<0?3.61:-.47,.185,.065,.137-side*.035,tint())
      for(let j=0;j<6;j++){
        const t=.25+.127*j
        leaf(x+side*.217*t,.608+t*.652,-.15-.24*t,side*(j*2.35+.21),.232,.071,.102+.128*rng(),tint())
      }
      for(let j=0;j<8;j++)leaf(x+side*.219,.611,.476,j*2.4+i*.47,.084+j*.019,.05,.334-.024*j+.037*rng(),tint())
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function finish(kind,weather){
  const leaves=kind==='leaves',frame=kind==='frame'
  const mat=new T.MeshStandardMaterial({vertexColors:kind!=='fruit',metalness:frame?.27:.02,
    roughness:frame?.55:leaves?.68:.33,side:frame?T.FrontSide:T.DoubleSide})
  mat.customProgramCacheKey=()=>'glasshouse-'+kind
  mat.onBeforeCompile=shader=>{
    shader.uniforms.nursery=weather
    const common='varying vec3 bedPoint; varying vec2 blade; varying float surface;\nuniform vec4 nursery;\n'
    shader.vertexShader=common+(leaves?'':'attribute float detail;\n')+
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n'+
      (leaves?`surface=5.;
        float flutter=sin(nursery.w*1.63+position.y*7.4+position.x*4.1);
        transformed.y+=.009*flutter*uv.y*uv.y;
        transformed.x+=.004*flutter*uv.y;`:'surface=detail;')+`
      blade=uv;
      bedPoint=transformed;
      #ifdef USE_INSTANCING
        bedPoint=(instanceMatrix*vec4(transformed,1.)).xyz;
      #endif
    `)
    shader.fragmentShader=common+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if(surface<.5){
        float band=abs(fract((bedPoint.x+.525)/1.05)-.5);
        diffuseColor.rgb*=.72+.28*smoothstep(.015,.13,.5-band);
      }else if(abs(surface-3.)<.5){
        float grain=fract(sin(dot(floor(bedPoint.xz*90.),vec2(43.2,8.39)))*18921.);
        diffuseColor.rgb*=.57+grain*.67;
      }else if(abs(surface-5.)<.5){
        float d=abs(blade.x);
        float vein=abs(fract(blade.y*5.35-.77*d+.18*d*d)-.5);
        float v=max(1.-smoothstep(.008,.043,d),(.62-.34*d)*(1.-smoothstep(.009,.049,vein)));
        float fade=1.-smoothstep(.006,.04,fwidth(blade.y));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.92,.32),v*.67*fade);
        float fine=sin((blade.y*5.35-.77*d+.18*d*d)*31.416);
        diffuseColor.rgb*=(.68+.32*smoothstep(.58,1.52,bedPoint.y))*(1.+.061*fine*fade);
        diffuseColor.rgb+=vec3(.074,.121,.011)*smoothstep(.65,1.,d);
      }else if(abs(surface-6.)<.5){
        // The six ribs pick up warmer highlights and a faint mottled skin.
        float a=blade.x*6.2831853,h=blade.y;
        float rib=.5+.5*cos(a*6.+.52);
        vec3 skin=vec3(sin(a),cos(a),h*2.)*34.;
        float fleck=sin(skin.x+sin(skin.z*2.7))*cos(skin.y+skin.z);
        float pore=sin(skin.x*3.4+skin.z*3.)*cos(skin.y*4.6+skin.z*5.1);
        float fade=1.-smoothstep(.002,.018,fwidth(h));
        diffuseColor.rgb*=(.61+.49*h)*(.83+.22*rib+.066*fleck*fade);
        diffuseColor.rgb+=vec3(.115,.051,.007)*fade*smoothstep(.67,.98,pore+fleck*.18);
        diffuseColor.rgb*=1.-.49*smoothstep(.71,.915,h);
      }else if(abs(surface-7.)<.5){
        float rib=1.-smoothstep(.0,.19,abs(blade.x-.5));
        diffuseColor.rgb=mix(vec3(.042,.157,.009),vec3(.217,.456,.041),.6*blade.y+.4*rib);
      }else if(surface>7.5){
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.66,.94,.98),.21);
      }
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      if(surface>7.5)roughnessFactor=.115;
      else if(surface>6.5)roughnessFactor=.64;
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float lamp=nursery.x*(.075+.925*nursery.y);
      float reach=smoothstep(.55,1.8,bedPoint.y);
      if(surface>.5 && surface<2.5){
        totalEmissiveRadiance+=diffuseColor.rgb*nursery.x*(.74+2.74*nursery.y);
      }else{
        vec3 warm=vec3(1.,.731,.401);
        totalEmissiveRadiance+=diffuseColor.rgb*warm*lamp*
          (surface>3.5?.32+.81*reach:.065+.21*reach);
        if(abs(surface-6.)<.5)
          totalEmissiveRadiance+=lamp*vec3(.125,.027,.007);
        if(surface>7.5){
          float glint=smoothstep(.87,.998,dot(normal,vec3(-.41,.54,.735)));
          float rim=pow(1.-clamp(normal.z,0.,1.),2.);
          totalEmissiveRadiance+=vec3(.8,.94,1.)*(glint*1.7+rim*.36+.08);
        }
      }
    `)
  }
  return mat
}

function enclosure(weather){
  // One continuous sheet, with separate seam normals for the two end panes.
  const pos=[],uv=[],indices=[]
  const section=[[-.939,.57]],h=1.36,r=.938
  for(let j=0;j<=28;j++){
    const a=j*PI/28
    section.push([-cos(a)*r,h+sin(a)*r])
  }
  section.push([.939,.57])
  for(let j=0;j<section.length;j++){
    const [z,y]=section[j]
    for(const side of [-1,1]){
      pos.push(2.1*side,y,z)
      uv.push(2.1*side,j===0?0:j===30?4.53:.79+(j-1)*PI*r/28)
    }
    const i=2*j
    if(i)indices.push(i-2,i,i-1,i-1,i,i+1)
  }
  for(const side of [-1,1]){
    const begin=pos.length/3
    for(const [z,y] of section){
      pos.push(2.1*side,y,z)
      uv.push(z,y)
    }
    for(let k=1;k<section.length-1;k++){
      const a=begin+k,b=a+1
      indices.push(begin,side>0?a:b,side>0?b:a)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const material=new T.ShaderMaterial({
    uniforms:{nursery:weather},transparent:true,depthWrite:false,
    vertexShader:`
      varying vec3 P,N; varying vec2 coord;
      void main(){
        P=(modelMatrix*vec4(position,1.)).xyz;
        N=mat3(modelMatrix)*normal;
        coord=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader:`
      varying vec3 P,N; varying vec2 coord;
      uniform vec4 nursery;
      void main(){
        vec3 v=normalize(cameraPosition-P);
        vec3 n=normalize(N);
        float rim=pow(max(0.,1.-abs(dot(n,v))),3.);
        float sunlight=smoothstep(.74,1.,reflect(-v,n).y);
        float glow=(1.-smoothstep(.03,.28,abs(abs(coord.y-2.26)-.57)))*nursery.x*nursery.y;
        vec3 pane=mix(vec3(.14,.43,.57),vec3(.91,.96,1.),sunlight);
        float alpha=.054+.22*rim+.1*sunlight;
        float wet=nursery.z;
        if(wet>.001){
          vec2 g=coord*vec2(47.,39.);
          vec2 cell=floor(g);
          float noise=fract(sin(dot(cell,vec2(12.632,7.89)))*3267.16);
          vec2 dotPos=fract(g)-vec2(.18+.61*fract(noise*2.19),.18+.59*fract(noise*7.21));
          dotPos.y+=.07*sin(nursery.w+noise*6.);
          float blob=(1.-smoothstep(.077,.15,length(dotPos)))*step(.54,noise)*wet;
          pane+=vec3(.87,.94,1.)*blob*smoothstep(-.13,.11,dotPos.y);
          alpha+=blob*.32;
        }
        gl_FragColor=vec4(mix(pane,vec3(1.,.48,.11),glow),alpha+.29*glow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  return new T.Mesh(geo,material)
}

// All twelve fruit share the same mesh, including the folded calyx and dew.
// Weld normals across periodic UV seams so the front lobe has no hard edge.
function tomato(){
  const points=[],indices=[],uv=[],detail=[],seams=[]
  function grid(cols,rows,kind,closed,sample){
    for(let j=0;j<=rows;j++){
      const start=detail.length
      for(let i=0;i<=cols;i++){
        const u=i/cols,v=j/rows,k=detail.length
        points.push(...sample(u,v,j))
        uv.push(u,v)
        detail.push(kind)
        if(i&&j)indices.push(k-cols-2,k-cols-1,k-1,k-1,k-cols-1,k)
      }
      if(closed)seams.push([start,start+cols])
    }
  }
  function skin(u,v){
    const a=u*2*PI,b=(v-.5)*PI,h=sin(b)
    const cleft=((1-cos(a*6+.52))*.5)**2
    const r=cos(b)*(1.034-(.077+.15*h*h)*cleft)
    const y=.935*h-.237*Math.max(0,h)**14+.113*Math.max(0,-h)**12
      +.097*sin(b*2)*(.74-cleft)
    return [r*sin(a),y,r*cos(a)]
  }
  grid(30,12,6,true,skin)
  grid(8,2,7,true,(u,v)=>{
    const r=.078+.132*(1-v)**3
    return [r*sin(2*PI*u),.699+.327*v,r*cos(2*PI*u)-.056*v]
  })
  for(let j=0;j<6;j++){
    const a=j*PI/3+.217,s=sin(a),c=cos(a)
    const path=[[.034,.737,.064],[.212,.93,.141],[.423,.934,.119],
      [.625,.81,.094],[.829,.672,.059],[.99,j%2?.76:.461,.003]]
    grid(2,path.length-1,7,false,(u,v,i)=>{
      const [r,h,w]=path[i],side=(1-2*u)*w+.121*sin(5*j+3*v)*v
      return [r*s+side*c,h-Math.abs(1-2*u)*w*.46,r*c-side*s]
    })
  }
  for(const [u,v,r] of [[.065,.62,.058],[.08,.59,.029],[.903,.496,.049],[.978,.37,.034],[.413,.57,.052]]){
    const [x,y,z]=skin(u,v)
    grid(7,4,8,true,(a,b)=>{
      const ring=r*sin(b*PI)
      return [x*1.018+ring*sin(a*PI*2),y*1.018-r*cos(b*PI),z*1.018+ring*cos(a*PI*2)]
    })
  }
  // At a distance only the fruit silhouette survives. Share both index
  // ranges in the same instance buffer to keep the original four draws.
  const closeIndices=indices.length
  grid(12,7,6,true,skin)
  const shape=new T.BufferGeometry()
  shape.setAttribute('position',new T.Float32BufferAttribute(points,3))
  shape.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  shape.setAttribute('detail',new T.Float32BufferAttribute(detail,1))
  shape.setIndex(indices)
  shape.computeVertexNormals()
  const normals=shape.attributes.normal
  for(const [a,b] of seams){
    const n=vec().fromBufferAttribute(normals,a).add(vec().fromBufferAttribute(normals,b)).normalize()
    normals.setXYZ(a,n.x,n.y,n.z)
    normals.setXYZ(b,n.x,n.y,n.z)
  }
  shape.setDrawRange(0,closeIndices)
  return {shape,closeIndices}
}

function crops(weather,still){
  const {shape,closeIndices}=tomato()
  const mesh=new T.InstancedMesh(shape,finish('fruit',weather),12)
  const pose=new T.Object3D(),tint=new T.Color(),ripe=new T.Color(0xf34226)
  const gold=new T.Color(0xffba38),green=new T.Color(0x8aca3c)
  const centers=Array.from({length:12},(_,k)=>fruitPosition((Math.floor(k/3)-1.5)*1.05,k%3))
  mesh.boundingSphere=new T.Sphere(vec(0,1.4,0),2.2)
  let previous=-1,pickedAt=null
  function reset(){
    previous=-1
    pickedAt=null
  }
  function update(amount,time,close){
    if(close)shape.setDrawRange(0,closeIndices)
    else shape.setDrawRange(closeIndices,shape.index.count-closeIndices)
    const step=Math.round(amount*90)
    // Only a full crop wrapping to the next cycle starts a harvest. A save
    // restore, moving out of range and reduced motion all skip the effect.
    if(!still&&previous-step>60)pickedAt=time
    if(step===previous&&pickedAt===null)return
    previous=step
    const elapsed=pickedAt===null?Infinity:time-pickedAt
    if(elapsed>=1.04||elapsed<0)pickedAt=null
    for(let k=0;k<12;k++){
      const order=(k+6)*7%12
      const drop=pickedAt===null?1:clamp((elapsed-order*.027)/.51)
      const age=drop<1?1:clamp((amount-order*.033)*1.63)
      const scale=pickedAt===null?1:drop<1?1-clamp((drop-.71)/.29):clamp((elapsed-order*.027-.51)/.22)
      const radius=(k%3?.088:.118)*(.27+.73*age)*Math.max(.001,scale)
      pose.position.copy(centers[k])
      pose.position.y+=.094-.735*radius
      if(drop<1){
        pose.position.y+=(.637-pose.position.y)*drop**2
        pose.position.z+=(.707-pose.position.z)*drop
        pose.position.x+=.069*sin(PI*drop)*cos(k*3)
      }
      pose.rotation.set(drop<1?drop*2:0,.28*sin(k*8),0)
      pose.scale.setScalar(radius)
      pose.updateMatrix()
      mesh.setMatrixAt(k,pose.matrix)
      tint.copy(green).lerp(gold,clamp((age-.24)*2.45)).lerp(ripe,clamp((age-.68)*3.3))
      mesh.setColorAt(k,tint)
    }
    mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
  }
  return {mesh,update,reset}
}

export function createGlasshouse(scene,ground){
  const {x,z}=glasshouseSite
  const weather={value:new T.Vector4()}
  const still=!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  let root,fruit,leaves,glazing,lastTime=0,wet=0
  function assemble(){
    root=new T.Group()
    root.name='Western nursery'
    root.position.set(x,ground.height(x,z),z)
    const frame=new T.Mesh(chassis(),finish('frame',weather))
    leaves=new T.Mesh(foliage(),finish('leaves',weather))
    fruit=crops(weather,still)
    glazing=enclosure(weather)
    root.add(frame,leaves,fruit.mesh,glazing)
    scene.add(root)
  }
  function reset(){
    lastTime=wet=0
    fruit?.reset()
    if(root)root.visible=false
  }
  function render(e,t,time,hour,low=false,context={}){
    if(!t)return reset()
    const eye=context.camera?.position??context.pilot??glasshouseSite
    const dx=delta(x-eye.x),dz=delta(z-eye.z)
    const range=Math.hypot(dx,dz)
    if(range>(low?54:88)&&t.shotTime==null){
      fruit?.reset()
      if(root)root.visible=false
      return
    }
    if(!root)assemble()
    root.visible=true
    root.position.x=eye.x+dx
    root.position.z=eye.z+dz
    const night=clamp((Math.abs(hour-12)-4.65)*.61)
    wet=Math.max(t.rain||0,wet-.067*Math.max(0,time-lastTime))
    lastTime=time
    weather.value.set(t.powered?1:0,night,wet,still?0:time)
    const near=range<(low?23:39)||t.shotTime!=null
    glazing.visible=near
    fruit.mesh.visible=near
    if(near)fruit.update(t.crop??0,time,range<(low?6:12))
    else fruit.reset()
  }
  function dispose(){
    if(!root)return
    root.removeFromParent()
    for(const part of root.children){
      part.geometry.dispose()
      part.material.dispose()
      if(part.isInstancedMesh)part.dispose()
    }
    root=fruit=leaves=glazing=null
  }
  return {reset,render,dispose}
}
