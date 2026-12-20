import * as T from 'three'

export function createExtractor(scene) {
  const sparks = Array.from({length:16}, () => ({
    origin:new T.Vector3(), velocity:new T.Vector3(), born:-Infinity, life:0, color:null
  }))
  // One camera-facing quad per streak or glow. Coincident endpoints make a dot.
  const geometry = new T.InstancedBufferGeometry()
  geometry.setIndex([0,1,2,0,2,3])
  geometry.setAttribute('position', new T.Float32BufferAttribute([
    -1,-1,0, 1,-1,0, 1,1,0, -1,1,0
  ],3))
  function attribute(name,size) {
    const data = new Float32Array((3 + sparks.length*2)*size)
    const attr = new T.InstancedBufferAttribute(data,size).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name,attr)
    return attr
  }
  const start = attribute('startPoint',4), end = attribute('endPoint',4), tint = attribute('tint',3)
  const material = new T.ShaderMaterial({
    transparent:true, depthWrite:false, blending:T.AdditiveBlending, toneMapped:false,
    vertexShader:`
      attribute vec4 startPoint, endPoint;
      attribute vec3 tint;
      varying vec4 light;
      varying vec2 offset;
      void main() {
        vec4 a = viewMatrix * vec4(startPoint.xyz, 1.);
        vec4 b = viewMatrix * vec4(endPoint.xyz, 1.);
        vec2 dir = a.xy*b.z - b.xy*a.z;
        offset = position.xy;
        if (dot(dir,dir) > 1e-8) {
          a = mix(a,b,position.x*.5+.5);
          a.xy += normalize(vec2(-dir.y,dir.x)) * position.y * startPoint.w;
          offset.x = 0.;
        } else {
          a.xy += position.xy * startPoint.w;
        }
        light = vec4(tint,endPoint.w);
        gl_Position = projectionMatrix * a;
      }`,
    fragmentShader:`
      varying vec4 light;
      varying vec2 offset;
      void main() {
        float r2 = dot(offset,offset);
        float halo = max(0.,1.-r2);
        float core = exp(-22.*r2);
        gl_FragColor = vec4(mix(light.rgb,vec3(1.),.36*core),light.a*(.28*halo*halo+.72*core));
        #include <colorspace_fragment>
      }`
  })
  const mesh = new T.Mesh(geometry,material)
  mesh.name = 'Extractor'
  mesh.visible = mesh.frustumCulled = false
  geometry.instanceCount = 0
  scene.add(mesh)

  const mint = new T.Color(0x28ffcc), orange = new T.Color(0xff801a)
  const tip = new T.Vector3(), head = new T.Vector3(), tail = new T.Vector3()
  let root, bit, next = null, last = -Infinity, slot = 0, seed = 105
  const random = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296
  function glow(a,b,radius,color,power) {
    const i = geometry.instanceCount++
    start.setXYZW(i,a.x,a.y,a.z,radius)
    end.setXYZW(i,b.x,b.y,b.z,power)
    tint.setXYZ(i,color.r,color.g,color.b)
  }
  function trace(out,s,t) {
    out.copy(s.origin).addScaledVector(s.velocity,t)
    out.y -= 3.8*t*t
  }
  function update({time,pilot,target,progress=0,repairing=false}) {
    if (time < last) {
      for (const s of sparks) s.born = -Infinity
      next = null
      slot = 0
      seed = 105
    }
    last = time
    geometry.instanceCount = 0
    if (target) {
      if (root !== pilot) {
        root = pilot
        bit = pilot.getObjectByName('Bit')
      }
      bit.localToWorld(tip.set(0,-.167,0))
      const color = repairing ? orange : mint
      const pulse = .86 + .12*progress + .07*Math.sin(time*39)
      glow(tip,target,.06+.018*progress,color,pulse)
      glow(tip,tip,.105,color,.8)
      glow(target,target,.18*pulse,color,1)
      if (next === null || next < time-.4) next = time
      while (next <= time) {
        const s = sparks[slot++ % sparks.length]
        const angle = random()*Math.PI*2, speed = .5+random()*1.2
        s.origin.copy(target)
        s.velocity.set(Math.cos(angle)*speed,.7+random()*1.5,Math.sin(angle)*speed)
        s.color = color
        s.born = next
        s.life = .21+random()*.17
        next += 1/36
      }
    } else next = null
    for (const s of sparks) {
      const age = time-s.born
      if (age >= s.life) continue
      const fade = 1-age/s.life
      trace(head,s,age)
      trace(tail,s,Math.max(0,age-.033))
      glow(tail,head,.026,s.color,fade)
      if (age > .033) glow(tail,tail,.036,s.color,.5*fade)
    }
    mesh.visible = geometry.instanceCount > 0
    if (mesh.visible) start.needsUpdate = end.needsUpdate = tint.needsUpdate = true
  }
  return {update}
}
