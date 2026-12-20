import * as T from 'three'

// Centre a fixed world lattice on 48 m boundaries. Both detail levels and
// the 1536 m wrap share those vertices, even on opposite sides of the seam.
const extent=384, cells=96
const vertexShader=`
  uniform float nearPlane;
  uniform vec2 pole;
  varying vec3 relief;
  varying float frost;
  void main(){
    vec3 world=(modelMatrix*vec4(position,1.)).xyz;
    vec2 toIce=mod(world.xz-pole+768.,1536.)-768.;
    frost=1.-smoothstep(112.,245.,length(toIce));
    float range=distance(world.xz,cameraPosition.xz);
    // Bury the inner edge under the detailed tiles. Turn the outer edge
    // down before the grid moves, so no straight boundary reaches the sky.
    world.y-=12.*(1.-smoothstep(80.,140.,range));
    world.y+=.22*max(0.,world.y-11.)*smoothstep(145.,210.,range);
    world.y-=45.*smoothstep(298.,355.,range);
    relief=world-cameraPosition;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    // Leave screen coordinates untouched. Pack distant depth behind the
    // foreground while retaining depth order between overlapping ridges.
    gl_Position.z=gl_Position.w-nearPlane*.16*(1.-gl_Position.w/600.);
  }
`
const fragmentShader=`
  uniform vec3 mist;
  uniform vec3 sun;
  uniform float light;
  varying vec3 relief;
  varying float frost;
  void main(){
    float range=length(relief.xz);
    vec3 normal=normalize(cross(dFdx(relief),dFdy(relief)));
    float direct=max(dot(normal,sun),0.);
    vec3 rock=mix(vec3(.64,.34,.35),vec3(.66,.84,1.18),frost);
    rock*=.72+.48*light*direct;
    float contrast=smoothstep(128.,198.,range)*(1.-smoothstep(200.,342.,range));
    gl_FragColor=vec4(mist*mix(vec3(1.),rock,contrast),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function createHorizon(scene,ground){
  if(ground.size!==1536)return {update(){},dispose(){}}
  const ice=ground.districts.find(d=>d.id==='polar')
  const uniforms={
    pole:{value:new T.Vector2(ice.x,ice.z)},
    mist:{value:new T.Color()},sun:{value:new T.Vector3()},
    light:{value:1},nearPlane:{value:.06}
  }
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader})
  const geometry=new T.PlaneGeometry(extent*2,extent*2,cells,cells).rotateX(-Math.PI/2)
  // Both index ranges use the same buffer, so a quality switch never
  // allocates a second mesh or resamples the terrain.
  const full=geometry.index.count,coarse=full/4
  const indices=new Uint16Array(full+coarse)
  indices.set(geometry.index.array)
  for(let j=0,k=full;j<cells;j+=2)for(let i=0;i<cells;i+=2){
    const a=j*(cells+1)+i,b=a+2*(cells+1)
    indices[k++]=a;indices[k++]=b;indices[k++]=a+2
    indices[k++]=b;indices[k++]=b+2;indices[k++]=a+2
  }
  geometry.setIndex(new T.BufferAttribute(indices,1))
  const positions=geometry.attributes.position.setUsage(T.DynamicDrawUsage)
  const mesh=new T.Mesh(geometry,material)
  mesh.name='frontier-horizon'
  mesh.renderOrder=1
  mesh.frustumCulled=false
  mesh.visible=false
  scene.add(mesh)
  function update(camera,hour,low){
    const x=48*Math.round(camera.position.x/48),z=48*Math.round(camera.position.z/48)
    if(!mesh.visible||mesh.position.x!==x||mesh.position.z!==z){
      mesh.position.set(x,0,z)
      for(let i=0;i<positions.count;i++){
        positions.setY(i,ground.height(x+positions.getX(i),z+positions.getZ(i)))
      }
      positions.needsUpdate=true
      mesh.visible=true
    }
    geometry.setDrawRange(low?full:0,low?coarse:full)
    const angle=(hour-6)*Math.PI/12,altitude=Math.sin(angle)
    uniforms.light.value=T.MathUtils.smoothstep(altitude,-.2,.22)
    uniforms.sun.value.set(-.32,altitude,-Math.cos(angle)).normalize()
    uniforms.mist.value.copy(scene.fog.color)
    uniforms.nearPlane.value=camera.near
  }
  return {update,dispose(){
    scene.remove(mesh)
    geometry.dispose()
    material.dispose()
  }}
}
