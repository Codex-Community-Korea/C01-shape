import * as T from 'three'

// Project short-range occlusion onto the same metre triangles as the ground.
// Each ellipse fits within 0.5 m of its centre, so four cells always cover it.
export function createContact(scene,ground,pilot,car){
  const boots=pilot.getObjectsByProperty('name','Ankle')
  const wheels=car.getObjectByName('All-terrain wheels')
  const capacity=boots.length+wheels.instanceMatrix.count
  const geometry=new T.BufferGeometry(),indices=[]
  for(let i=0;i<capacity;i++){
    for(const corner of [0,1,3,4]){
      const k=9*i+corner
      indices.push(k,k+3,k+1,k+1,k+3,k+4)
    }
  }
  geometry.setIndex(indices)
  function attribute(name){
    const a=new T.BufferAttribute(new Float32Array(capacity*9*3),3)
    geometry.setAttribute(name,a.setUsage(T.DynamicDrawUsage))
    return a
  }
  const positions=attribute('position'),patches=attribute('patchData')
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`
      attribute vec3 patchData;
      varying vec3 contact;
      void main(){
        contact=patchData;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 contact;
      void main(){
        float r2=dot(contact.xy,contact.xy);
        if(r2>=1.) discard;
        float shade=(1.-r2)*(1.-r2)*(.57+.43*exp(-8.*r2));
        gl_FragColor=vec4(.046,.026,.052,shade*contact.z);
      }`
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.name='Boot and wheel contact'
  mesh.frustumCulled=false
  mesh.visible=false
  scene.add(mesh)

  const sole=new T.Vector3(),hub=new T.Matrix4()
  let count=0
  function place(matrix,width,length,clearance,strength){
    const {x,y,z}=sole
    const gap=y-ground.height(x,z)
    const alpha=strength*(1-T.MathUtils.smoothstep(gap,.016,clearance))
    if(alpha<=.001)return
    const axis=matrix.elements,scale=1/Math.max(1e-6,Math.hypot(axis[0],axis[2]))
    const c=axis[0]*scale,s=axis[2]*scale
    const left=Math.round(x)-1,top=Math.round(z)-1
    // Keep the rendered copy across the seam. Only height lookups wrap.
    let k=count++*9
    for(let j=top;j<=top+2;j++)for(let i=left;i<=left+2;i++){
      positions.setXYZ(k,i,ground.height(i,j),j)
      patches.setXYZ(k++,((i-x)*c+(j-z)*s)/width,((j-z)*c-(i-x)*s)/length,alpha)
    }
  }

  function update({player,walking,riding,hour,low}){
    count=0
    const day=T.MathUtils.smoothstep(Math.sin((hour-6)*Math.PI/12),-.2,.22)
    const strength=.25+day*(low?.26:.16)
    if(walking&&!riding&&player.grounded&&pilot.visible){
      for(const boot of boots){
        boot.updateWorldMatrix(true,false)
        sole.set(0,-.11,-.045).applyMatrix4(boot.matrixWorld)
        place(boot.matrixWorld,.235,.33,.18,strength)
      }
    }
    const range=Math.hypot(car.position.x-player.x,car.position.z-player.z)
    const fade=1-T.MathUtils.smoothstep(range,12,low?20:30)
    if(car.visible&&wheels.visible&&fade>0){
      wheels.updateWorldMatrix(true,false)
      for(let i=0;i<wheels.count;i++){
        wheels.getMatrixAt(i,hub)
        // The axle follows steering. Drop along the chassis up axis so the
        // rolling tread cannot spin the shadow around the hub.
        sole.setFromMatrixPosition(hub)
        sole.y-=.45
        sole.applyMatrix4(wheels.matrixWorld)
        hub.premultiply(wheels.matrixWorld)
        place(hub,.44,.49,.29,strength*fade)
      }
    }
    mesh.visible=count>0
    geometry.setDrawRange(0,count*24)
    if(count)positions.needsUpdate=patches.needsUpdate=true
  }
  return {update,dispose(){
    mesh.removeFromParent()
    geometry.dispose()
    material.dispose()
  }}
}
