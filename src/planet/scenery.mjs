import * as T from 'three'
import {applyStrata} from './strata.mjs'
import {addTerrain} from './terrain-chunks.mjs'
import {createSurfaceTiles} from './surface-tiles.mjs'
import {createFieldScenes} from './field-scenes.mjs'
import {createGeology} from './geology.mjs'
import {crystalMaterial} from './minerals.mjs'
import {createTracks} from './tracks.mjs'
import {createHabitats} from './habitats/index.mjs'
import {random} from './terrain.mjs'

const skyVertex = `
varying vec3 ray;
void main(){
  ray=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const skyFragment = `
varying vec3 ray;
uniform vec3 sun;
uniform vec3 haze;
uniform vec3 zenith;
uniform float day;
float hash(vec2 p){return fract(sin(dot(p,vec2(71.31,41.17)))*4192.42);}
float noise(vec2 p){
  vec2 a=floor(p), b=fract(p); b=b*b*(3.-2.*b);
  return mix(mix(hash(a),hash(a+vec2(1.,0.)),b.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),b.x),b.y);
}
void main(){
  vec3 dir=normalize(ray);
  float h=max(dir.y,0.);
  float d=length(dir-sun);
  vec3 col=mix(haze,zenith,1.-exp(-h*4.8));
  vec2 uv=dir.xz/(h+.035)*vec2(1.7,6.);
  float n=noise(uv)*.6+noise(uv*2.3)*.28+noise(uv*6.)*.12;
  col+=vec3(1.,.72,.54)*smoothstep(.54,.84,n)*.43*day*smoothstep(.05,.32,h);
  col+=day*vec3(1.,.58,.23)*(.7*exp(-5.*d)+.9*exp(-17.*d));
  col=mix(col,vec3(1.,.94,.72),1.-smoothstep(.055,.058,d));
  vec2 stars=dir.xz/(1.+h)*550.;
  col+=smoothstep(.996,1.,hash(floor(stars)))*(1.-smoothstep(.05,.42,length(fract(stars)-.5)))*(1.-day)*smoothstep(.05,.26,h);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`

export function createScenery(scene, ground) {
  const SIZE=ground.size
  const delta=v=>v-SIZE*Math.floor((v+SIZE/2)/SIZE)
  const root = new T.Group()
  const rng = random(ground.seed + 83)
  const horizon = new T.Color()
  const uniforms = {sun:{value:new T.Vector3()},haze:{value:horizon},zenith:{value:new T.Color()},day:{value:1}}
  const sky = new T.Mesh(new T.SphereGeometry(116,40,24),
    new T.ShaderMaterial({uniforms,vertexShader:skyVertex,fragmentShader:skyFragment,side:T.BackSide,depthWrite:false}))
  sky.renderOrder = -10
  const key = new T.DirectionalLight()
  key.castShadow=true
  key.shadow.mapSize.set(1024,1024)
  Object.assign(key.shadow.camera,{near:.5,far:105,left:-24,right:24,top:24,bottom:-24})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias=.028
  key.shadow.bias=-.00035

  // The sun barely moves during four idle frames. Reuse its last full-resolution
  // depth map between changes. A null revision keeps live actors and filming exact.
  const shadowCenter=new T.Vector3()
  let shadowTime=-Infinity, shadowHour=0, shadowRevision, wasLit=false
  function updateShadow(time,hour,revision){
    const lit=key.intensity>0
    const shadow=key.shadow
    shadow.autoUpdate=false
    if(!shadow.map || (lit && (
      !wasLit || revision==null || shadowRevision!==revision ||
      time<shadowTime || time-shadowTime>=1/15-1e-6 ||
      Math.abs(hour-shadowHour)>.01 || shadowCenter.distanceToSquared(key.target.position)>.0025
    ))){
      shadow.needsUpdate=true
      shadowTime=time
      shadowHour=hour
      shadowRevision=revision
      shadowCenter.copy(key.target.position)
    }
    wasLit=lit
  }
  const fill = new T.HemisphereLight(0xffefe5,0xcf745a)
  const fog = new T.FogExp2(0xffffff,.016)
  const previousFog = scene.fog
  scene.fog = fog
  scene.add(root,sky,key,key.target,fill)
  const geology=createGeology(ground)
  const color=new T.Color()
  function createLandingMesh(){
    const land = new T.PlaneGeometry(SIZE,SIZE,SIZE,SIZE).rotateX(-Math.PI/2)
    const pos=land.attributes.position
    const shades=new T.BufferAttribute(new Float32Array(pos.count*3),3)
    const dark=new T.Color('#763735'), sand=new T.Color('#ef995b')
    for(let k=0;k<pos.count;k++) {
      const x=pos.getX(k)+SIZE/2, z=pos.getZ(k)+SIZE/2
      const y=ground.height(x,z), s=ground.slope(x,z)
      pos.setXYZ(k,x,y,z)
      color.copy(sand).lerp(dark,Math.min(.9,s*.52+Math.max(0,y-5)*.016))
      geology.tint(color,x,z,y,s)
      const layer = Math.sin(y*4.5+.5*Math.sin(z*.26))
      color.multiplyScalar(.86+.11*Math.sin(x*.21+z*.17)+.14*layer+.12*rng())
      shades.setXYZ(k,color.r,color.g,color.b)
    }
    // Re-use the opposite edge's colour without changing the seed sequence.
    for(let k=0;k<=SIZE;k++){
      shades.copyAt(k*(SIZE+1)+SIZE,shades,k*(SIZE+1))
      shades.copyAt(SIZE*(SIZE+1)+k,shades,k)
    }
    land.setAttribute('color',shades)
    land.computeVertexNormals()
    return land
  }
  // Blend into the downward sky before the lens or the streamed ring ends.
  // Use the same fade on debris to prevent dots suspended in distant haze.
  const aerial={value:0}
  function skyFade(shader){
    shader.uniforms.aerialFar=aerial
    shader.uniforms.aerialHaze=uniforms.haze
    shader.fragmentShader = 'uniform float aerialFar; uniform vec3 aerialHaze;\n' + shader.fragmentShader
      .replace('#include <fog_fragment>',`
        #include <fog_fragment>
        if(aerialFar>0.){
          float edge=max(smoothstep(.76,.995,vViewPosition.z/aerialFar),
            smoothstep(174.,238.,length(vViewPosition)));
          gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(aerialHaze,1.)).rgb,edge);
        }
      `)
  }
  const surface = new T.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:1})
  surface.onBeforeCompile = shader => {
    skyFade(shader)
    shader.vertexShader = 'varying vec3 rock;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nrock=position;')
    shader.fragmentShader = 'varying vec3 rock;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      // Whole cycles in 96 metres close on both map sizes. Wrap the warped
      // grit cells as well, including negative offsets at the tile edge.
      const float k=6.28318530718/96.;
      vec2 p=mod(rock.xz,96.);
      float speck=fract(sin(dot(floor(p*95.),vec2(12.913,37.719)))*4131.);
      vec2 drift=p+sin(p.yx*(11.*k))*.33;
      float bed=sin(rock.y*18.+drift.y*(9.*k)+sin(drift.x*(14.*k)));
      vec2 cell=mod(floor(drift*14.),96.*14.);
      float grit=fract(sin(dot(cell,vec2(44.19,75.23)))*19133.);
      diffuseColor.rgb*=1.+.09*bed+.14*sin(dot(drift,vec2(29.,17.)*k))
        -.34*step(.935,grit)*(1.-smoothstep(2.,16.,length(vViewPosition)));
      float ripple=sin(dot(p,vec2(61.,290.)*k)+2.*sin(dot(p,vec2(31.,12.)*k)));
      diffuseColor.rgb*=1.+(.18*(speck-.5)+.045*ripple)*(1.-smoothstep(3.,16.,length(vViewPosition)));
    `)
  }
  applyStrata(surface,ground)
  const rubbleMat=new T.MeshStandardMaterial({flatShading:true})
  rubbleMat.onBeforeCompile=skyFade
  const tile=new T.Group()
  const extended=ground.size>288
  const stream=extended?createSurfaceTiles(root,ground,surface,geology,rubbleMat):null
  const formations=createFieldScenes(scene,ground)
  if(extended){
    // Preserve the original central rock and crystal distribution.
    for(let i=0;i<289*289;i++)rng()
  }else addTerrain(tile,createLandingMesh(),surface)
  const matrix = new T.Object3D()
  const up=new T.Vector3(0,1,0), normal=new T.Vector3()
  function scatter(geometry, material, poses) {
    const mesh = new T.InstancedMesh(geometry,material,poses.length)
    poses.forEach(([x,y,z,w,h,d,angle,tint,dx,dz],i) => {
      matrix.position.set(x,y,z)
      matrix.scale.set(w,h,d)
      if(dx===undefined)matrix.rotation.set(.04*Math.sin(x),angle,.1*Math.sin(z))
      else{
        matrix.quaternion.setFromUnitVectors(up,normal.set(-dx,1,-dz).normalize())
        matrix.rotateY(angle)
      }
      matrix.updateMatrix()
      mesh.setMatrixAt(i,matrix.matrix)
      mesh.setColorAt(i,color.set(tint))
    })
    return mesh
  }
  const rocks=[], crystals=[]
  for(let i=0;i<7900;i++) {
    const x=rng()*288, z=rng()*288, y=ground.height(x,z)
    const nearPad=(x-144)**2+(z-144)**2<15**2
    const size=(.05+rng()**5*.78)*(nearPad?.1:Math.abs(x-144)<4?.15:1)
    rocks.push([x,y-.1*size,z,size,size*(rng()*.65+.3),size*.82,rng()*6,['#a95636','#813b33','#bb6848','#804137'][i%4]])
  }
  for(let i=0;i<125;i++) {
    const x=i===0?147:rng()*288, z=i===0?139:rng()*288
    if(Math.abs(x-144)<3 || (x<145 && x>139 && z>129 && z<145)) continue
    for(let j=0;j<8;j++) {
      const u=x+rng()*1.9, v=z+rng(), h=.16+rng()**2*1.25
      crystals.push([u,ground.height(u,v)+h*.34,v,h*.23,h,h*.23,rng()*6,['#a590ee','#7575cf','#efc7ff'][j%3]])
    }
  }
  // One wrapped rock batch across all tiles. Keep the original seed, pad sizes
  // and silhouettes nearby, and skip subpixel stones well beyond the player.
  const originalCount=rocks.length
  geology.deposit(rocks)
  const rubble=scatter(new T.DodecahedronGeometry(1),rubbleMat,rocks)
  rubble.name='nearby-rocks'
  rubble.castShadow=rubble.receiveShadow=true
  rubble.frustumCulled=false
  const poses=rubble.instanceMatrix.array.slice(),colors=rubble.instanceColor.array.slice()
  let lastX=Infinity,lastZ=Infinity,lastLayout
  function updateRocks(x,z){
    if(lastLayout===stream?.layout&&(x-lastX)**2+(z-lastZ)**2<16)return
    lastX=x;lastZ=z
    // Outside the 288 m landing square, streamed tiles carry their own rocks.
    // Include the 110 m view range and a margin for deposits across the edge.
    if(extended && (Math.abs(delta(x-144))>262 || Math.abs(delta(z-144))>262)){
      rubble.count=0
      return
    }
    if(stream&&lastLayout!==stream.layout){
      lastLayout=stream.layout
      const m=facetsMesh.instanceMatrix
      for(let i=0;i<crystals.length;i++){
        const [u,y,v]=crystals[i]
        m.array[16*i+13]=y+stream.offset(u,v)
      }
      m.needsUpdate=true
    }
    const dst=rubble.instanceMatrix.array,rgb=rubble.instanceColor.array
    let count=0
    for(let i=0;i<rocks.length;i++){
      const dx=delta(rocks[i][0]-x),dz=delta(rocks[i][2]-z)
      const reach=i<originalCount?Math.min(110,43+rocks[i][3]*111):Math.min(64,22+rocks[i][3]*70)
      if(dx*dx+dz*dz>reach*reach)continue
      for(let j=0;j<16;j++)dst[count*16+j]=poses[i*16+j]
      dst[count*16+12]=x+dx
      if(stream)dst[count*16+13]+=stream.offset(rocks[i][0],rocks[i][2])
      dst[count*16+14]=z+dz
      for(let j=0;j<3;j++)rgb[count*3+j]=colors[i*3+j]
      count++
    }
    rubble.count=count
    for(const a of [rubble.instanceMatrix,rubble.instanceColor]){
      a.clearUpdateRanges()
      a.addUpdateRange(0,count*a.itemSize)
      a.needsUpdate=true
    }
  }
  const facets=crystalMaterial(), refract=facets.onBeforeCompile
  facets.onBeforeCompile=shader=>{refract(shader);skyFade(shader)}
  const facetsMesh=scatter(new T.ConeGeometry(1,1,5),facets,crystals)
  tile.add(facetsMesh)
  tile.children.forEach(m=>{m.castShadow=true;m.receiveShadow=true})
  const tiles=[tile,tile.clone(),tile.clone(),tile.clone()]
  if(extended){
    // Wrapped crystal copies differ only by the group translation.
    // Pad the shared bounds for small vertical changes at a distant LOD.
    facetsMesh.computeBoundingSphere()
    facetsMesh.boundingSphere.radius+=8
    for(const copy of tiles.slice(1)){
      copy.children[0].instanceMatrix=facetsMesh.instanceMatrix
      copy.children[0].boundingSphere=facetsMesh.boundingSphere
    }
  }
  const copies=[[0,0],[1,0],[0,1],[1,1],[-1,0],[-1,1],[0,-1],[1,-1],[-1,-1]]
  root.add(...tiles,rubble)
  const tint = (out,a,b,t)=>out.set(a).lerp(color.set(b),t)
  const habitats=createHabitats(scene,ground)
  const tracks=createTracks(scene,ground)
  function update(camera,hour,density=.016,player,time=hour*60,anchor,trail,low=false) {
    const {x,z}=camera.position
    const wide=density<.016
    aerial.value=wide?camera.far:0
    stream?.update(x,z,low,wide?camera:null)
    // At high altitude the full landing square can fit inside the frame.
    // Reuse its existing buffers for any farther edges, without new props.
    if(wide&&!extended&&tiles.length===4){
      while(tiles.length<copies.length){
        const sheet=new T.Group()
        for(const mesh of tile.children)if(!mesh.isInstancedMesh)sheet.add(mesh.clone())
        root.add(sheet)
        tiles.push(sheet)
      }
    }
    formations.update(player??camera.position,time)
    updateRocks(x,z)
    if(player&&trail)tracks.update(player,trail)
    const cx=x+delta(SIZE/2-x)-SIZE/2, cz=z+delta(SIZE/2-z)-SIZE/2
    const dx=x-cx<SIZE/2?-SIZE:SIZE, dz=z-cz<SIZE/2?-SIZE:SIZE
    tiles.forEach((t,k)=>{
      t.position.set(cx+copies[k][0]*dx,0,cz+copies[k][1]*dz)
      t.visible = Math.hypot(Math.max(0,Math.abs(x-t.position.x-SIZE/2)-SIZE/2),Math.max(0,Math.abs(z-t.position.z-SIZE/2)-SIZE/2)) < (wide?252:115)
    })
    sky.position.copy(camera.position)
    const angle=(hour-6)*Math.PI/12, altitude=Math.sin(angle)
    const day=T.MathUtils.smoothstep(altitude,-.2,.22)
    uniforms.day.value=day
    uniforms.sun.value.set(-.32,altitude,-Math.cos(angle)).normalize()
    key.target.position.set(x,ground.height(x,z),z)
    key.position.copy(key.target.position).addScaledVector(uniforms.sun.value,50)
    key.intensity=day*(1.7+Math.max(0,altitude)*.85)
    tint(key.color,0xffaa72,0xfff2dd,Math.max(0,altitude))
    fill.intensity=.58+day*1.12
    tint(fill.color,0x7798e5,0xffecff,day)
    tint(fill.groundColor,0x493666,0xd67869,day)
    tint(horizon,0x373064,0xffc09b,day)
    tint(uniforms.zenith.value,0x080e2a,0x486397,day)
    fog.color.copy(horizon).lerp(color.set(0x925187),.27*day)
    fog.density=density
    habitats.update(camera,player,time,{day,horizon,zenith:uniforms.zenith.value,fill,fog},anchor)
  }
  return {update, updateShadow, resetShadow(){wasLit=false}, dispose(){
    formations.dispose()
    habitats.dispose()
    tracks.dispose()
    scene.remove(root,sky,key,key.target,fill)
    key.shadow.dispose()
    if(scene.fog===fog) scene.fog=previousFog
    const resources=new Set([sky.geometry,sky.material,surface])
    root.traverse(o=>{if(o.isMesh){resources.add(o.geometry);resources.add(o.material);if(o.isInstancedMesh)o.dispose()}})
    resources.forEach(r=>r.dispose())
  }}
}
