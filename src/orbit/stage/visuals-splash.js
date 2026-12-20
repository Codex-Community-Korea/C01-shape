import * as T from 'three'

const {sin, cos, PI, exp, max} = Math
const smooth = T.MathUtils.smoothstep

// One continuous unpiloted shot. The ring and spray use the same touchdown
// position and clock, even if a frame crosses the impact instant.
export function makeSplashdown(art,random) {
  const water = new T.Mesh(new T.PlaneGeometry(840,840,116,116).rotateX(-PI/2),
    new T.ShaderMaterial({
      uniforms:{ clock:{value:0} },
      vertexShader:`
        uniform float clock;
        varying vec3 p;
        void main(){
          p=position;
          p.y=.27*sin(p.x*.31+clock)*cos(p.z*.24+clock*.63);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        varying vec3 p;
        uniform float clock;
        void main(){
          vec3 view=normalize(cameraPosition-p);
          float phase=p.x*.53+sin(p.z*.29+clock);
          float wind=sin(p.z*.66+clock*2.3)*sin(phase)*.085;
          float wave=cos(p.z*2.31+.94*phase+clock*3.51)*.043;
          vec3 n=normalize(vec3(-wind,1.,wave+.07*cos(p.x*.14+p.z*.31+clock)));
          float edge=1.-clamp(dot(view,n),0.,1.);
          vec3 r=reflect(-view,n);
          float glint=pow(max(0.,dot(r,normalize(vec3(-.34,.075,-1.)))),160.);
          vec3 ocean=mix(vec3(.007,.094,.136),vec3(.22,.53,.58),edge*edge);
          vec3 daylight=vec3(1.,.71,.38);
          ocean+=daylight*glint;
          float impact=max(clock-4.,0.);
          float crest=abs(length(p.xz)-impact*9.-1.);
          ocean+=vec3(.64,.94,1.)*exp(-crest*1.8-impact*.46)*step(4.,clock);
          gl_FragColor=vec4(mix(ocean,daylight,smoothstep(40.,240.,length(cameraPosition-p))),1.);
          #include <colorspace_fragment>
        }`,
    }))
  art.add(water)
  const count=480
  const drops=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
    new T.MeshBasicMaterial({color:0xe8ffff,transparent:true,opacity:.84,depthWrite:false}),count)
  drops.frustumCulled=false
  art.add(drops)
  const splash=Array.from({length:count},() => {
    const a=random()*PI*2
    return {x:cos(a),z:sin(a),velocity:2+random()*10,up:3+random()*10,
      size:.035+random()*.14,delay:random()*.3}
  })
  const item=new T.Object3D()
  return function update(t,rig,camera) {
    water.material.uniforms.clock.value=t
    const age=max(t-4,0)
    drops.visible=age>0 && age<3.1
    if (drops.visible) {
      let index=0
      for (const p of splash) {
        const d=age-p.delay, y=p.up*d-4.9*d*d
        if (y<0) continue
        const radius=1.8+p.velocity*d
        item.position.set(radius*p.x,y,radius*p.z-2*d)
        item.scale.set(p.size,p.size*2,p.size)
        item.updateMatrix()
        drops.setMatrixAt(index++,item.matrix)
      }
      drops.count=index
      drops.instanceMatrix.needsUpdate=true
    }
    const descent=max(4-t,0)
    rig.position.set(0,.63+descent*3.8-.58*sin(age*6)*exp(-age*1.3),
      descent*19-9*(1-exp(-age*2.1)))
    rig.rotation.set(-.18+.26*smooth(t,2.6,4)-.08*smooth(t,4,5),0,
      .19*sin(t*1.6)*descent*.25+.065*sin(age*2.4))
    const heading=.06+1.18*smooth(t,2.7,8)
    const distance=(23-6*smooth(t,1,4)+9*smooth(t,4.5,8))*max(1,1.45/camera.aspect)
    camera.position.copy(rig.position).add(new T.Vector3(
      distance*sin(heading),5+descent*.6-2.2*smooth(t,4,6),distance*cos(heading)))
    camera.lookAt(0,rig.position.y+1.2,rig.position.z)
    camera.updateMatrixWorld()
    return 1-smooth(t,2.9,4)
  }
}
