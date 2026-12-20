import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Pressure suit coordinates in metres. Each bell sits behind an oxygen tank,
// clear of the centre number plate and the shoulder's backswing.
const offset=.176, back=.338, outlet=.096
const white=0xf4f2e8, steel=0x91aab8, slate=0x495466, graphite=0x162132
const orange=0xff5913, ice=0x67e8ff

function hardware() {
  const parts=[],tint=new T.Color()
  function add(g,color,x,y,z){
    const colors=new Float32Array(3*g.attributes.position.count)
    tint.setHex(color)
    for(let i=0;i<colors.length;i+=3)tint.toArray(colors,i)
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    g.translate(x,y,z)
    parts.push(g)
  }
  for(const side of [-1,1]){
    const x=side*offset
    const band=(color,y,h,top,bottom=top,open=false)=>
      add(new T.CylinderGeometry(top,bottom,h,12,1,open),color,x,y,back)
    for(const y of [.2,.362]){
      add(new T.BoxGeometry(.099,.034,.07),slate,side*.15,y,.29)
      band(graphite,y,.034,.052)
    }
    band(white,.282,.138,.048,.048,true)
    band(orange,.325,.033,.049)
    band(steel,.39,.025,.032,.048,true)
    band(graphite,.406,.012,.03)
    add(new T.BoxGeometry(.038,.069,.009),slate,x,.269,back+.047)
    for(let i=0;i<3;i++)add(new T.BoxGeometry(.026,.009,.005),i===2?ice:graphite,x,.25+i*.019,back+.053)
    // Stepped heat shield, ceramic throat and open, flared skirt.
    band(steel,.179,.016,.05,.041,true)
    band(orange,.162,.019,.042)
    band(graphite,.143,.02,.038,.034,true)
    band(ice,.13,.009,.036)
    band(slate,.114,.024,.036,.053,true)
    band(steel,outlet+.003,.006,.054,.054,true)
    band(graphite,outlet+.005,.01,.05)
    band(ice,outlet-.001,.003,.033)
  }
  const geometry=mergeGeometries(parts)
  for(const part of parts)part.dispose()
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({
    vertexColors:true,metalness:.24,roughness:.48
  }))
  mesh.name='Pilot · twin thrusters'
  mesh.receiveShadow=true
  return mesh
}

// Two current jets and a small history of cooling streaks share one draw.
// Extend the ends in view space so a jet seen end-on still has a soft core.
function exhaust(capacity) {
  const g=new T.InstancedBufferGeometry()
  const plane=new T.PlaneGeometry(2,2)
  g.setIndex(plane.index)
  g.setAttribute('position',plane.attributes.position)
  function stream(name) {
    const attr=new T.InstancedBufferAttribute(new Float32Array(4*capacity),4)
    g.setAttribute(name,attr.setUsage(T.DynamicDrawUsage))
    return attr
  }
  const start=stream('startRadius'),end=stream('endPower')
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      attribute vec4 startRadius, endPower;
      varying vec4 beam;
      void main(){
        vec4 a=modelViewMatrix*vec4(startRadius.xyz,1.);
        vec4 b=modelViewMatrix*vec4(endPower.xyz,1.);
        vec2 axis=b.xy+a.xy*(b.z/max(.001,-a.z));
        float len=length(axis);
        vec2 dir=len>.00001?axis/len:vec2(0.,1.);
        float t=position.y*.5+.5;
        vec4 p=mix(a,b,t);
        p.xy+=startRadius.w*(position.x*vec2(dir.y,-dir.x)+position.y*dir);
        float extent=len/startRadius.w;
        beam=vec4(position.x,t*extent+position.y,extent,endPower.w);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec4 beam;
      void main(){
        float along=clamp(beam.y/max(.01,beam.z),0.,1.);
        float rim=length(vec2(beam.x,beam.y-clamp(beam.y,0.,beam.z)));
        float width=1.-.64*along+.075*sin(24.*along);
        float d=rim/width;
        float core=1.-smoothstep(.03,.43,d);
        float haze=1.-smoothstep(.13,1.,d);
        vec3 blue=mix(vec3(.004,.046,1.),vec3(.014,.49,1.),core);
        float heat=core*core*beam.w*beam.w*(1.-smoothstep(0.,.72,along));
        vec3 light=mix(blue,vec3(.52,.97,1.),heat);
        float alpha=beam.w*(.46*haze+.54*core)*(1.-smoothstep(.42,1.,along));
        gl_FragColor=vec4(light,alpha);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(g,material)
  mesh.name='Pilot · ion wash'
  mesh.frustumCulled=false
  mesh.renderOrder=1
  function push(a,b,r,power) {
    const i=g.instanceCount++
    start.setXYZW(i,a.x,a.y,a.z,r)
    end.setXYZW(i,b.x,b.y,b.z,power)
  }
  function flush() {
    mesh.visible=g.instanceCount>0
    if(mesh.visible)start.needsUpdate=end.needsUpdate=true
  }
  return {mesh,push,flush}
}

export function createJetpack(scene,pilot) {
  const suit=pilot.getObjectByName('Pressure suit')??pilot
  const pack=hardware()
  if(suit===pilot)pack.position.y=.736
  suit.add(pack)
  const trail=Array.from({length:14},()=>({
    born:-Infinity,origin:new T.Vector3(),direction:new T.Vector3()
  }))
  const {mesh,push,flush}=exhaust(trail.length+2)
  scene.add(mesh)
  const pose=new T.Matrix4(), previous=new T.Vector3(), position=new T.Vector3()
  const a=new T.Vector3(), b=new T.Vector3()
  let last, emission, cursor

  function reset() {
    last=emission=-Infinity
    cursor=0
    for(const p of trail)p.born=-Infinity
    mesh.geometry.instanceCount=0
    flush()
  }
  reset()

  function update(time,thrusting,low) {
    if(!pilot.visible||!suit.visible){
      if(mesh.visible)reset()
      return
    }
    if(!thrusting&&!mesh.visible)return
    // The joints are animated before rendering. Sample their current transform
    // now, and leave spent gas in scene space when the pilot turns or banks.
    pack.updateWorldMatrix(true,false)
    pose.copy(scene.matrixWorld).invert().multiply(pack.matrixWorld)
    position.setFromMatrixPosition(pose)
    if(time<last||time-last>.25||position.distanceToSquared(previous)>9)reset()
    previous.copy(position)
    last=time
    mesh.geometry.instanceCount=0
    const lifetime=low?.11:.19
    for(const p of trail){
      const age=(time-p.born)/lifetime
      if(age<=0||age>=1)continue
      a.copy(p.origin).addScaledVector(p.direction,.26+age*.35)
      b.copy(a).addScaledVector(p.direction,.16-.08*age)
      push(a,b,.067+.055*age,.56*(1-age)**2)
    }
    if(thrusting){
      const sample=time-emission>=(low?.055:.03)
      for(let side=-1;side<=1;side+=2){
        a.set(side*offset,outlet-.003,back).applyMatrix4(pose)
        const length=.395+.037*Math.sin(time*35+side)+.018*Math.sin(time*57)
        b.set(side*(offset+.23*length),outlet-length,back+.21*length).applyMatrix4(pose)
        push(a,b,.105,.99)
        if(sample){
          const p=trail[cursor]
          cursor=(cursor+1)%trail.length
          p.born=time
          p.origin.copy(a)
          p.direction.subVectors(b,a).normalize()
        }
      }
      if(sample)emission=time
    }
    flush()
  }

  function dispose() {
    reset()
    for(const item of [pack,mesh]){
      item.removeFromParent()
      item.geometry.dispose()
      item.material.dispose()
    }
  }
  return {update,reset,dispose}
}
