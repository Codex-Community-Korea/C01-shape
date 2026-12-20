import * as T from 'three'
import {delta, random, wrap} from '../planet/terrain.mjs'

// Camera-facing ellipses only need a centre, two radii and opacity.
function dustMaterial() {
  return new T.ShaderMaterial({
    transparent:true, depthWrite:false, fog:true,
    uniforms:T.UniformsUtils.clone(T.UniformsLib.fog),
    vertexShader:`
      #include <fog_pars_vertex>
      varying vec3 puff;
      attribute vec3 centre;
      attribute vec3 radiiAlpha;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(centre,1.);
        mvPosition.xy += position.xy * radiiAlpha.xy;
        puff = vec3(position.xy, radiiAlpha.z);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      varying vec3 puff;
      void main() {
        float f = max(0., 1. - dot(puff.xy, puff.xy));
        vec3 sand = mix(vec3(.72,.18,.045), vec3(1.,.47,.16), f);
        gl_FragColor = vec4(sand, puff.z * f * f);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  })
}

function sole() {
  const bars = []
  for (const [lo,hi,w] of [[-.15,-.065,.079],[-.032,.01,.084],[.023,.074,.096],[.087,.16,.09]]) {
    const s = new T.Shape()
    s.moveTo(-w,lo)
    s.lineTo(w,lo)
    s.lineTo(w,hi-.02)
    s.lineTo(w-.02,hi)
    s.lineTo(.02-w,hi)
    s.lineTo(-w,hi-.02)
    bars.push(s)
  }
  return new T.ShapeGeometry(bars).rotateX(-Math.PI/2)
}

export function createDust(scene,ground) {
  const pool = Array.from({length:96},()=>({}))
  const quads = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
  const puffs = new T.InstancedInterleavedBuffer(new Float32Array(pool.length*6),6)
  puffs.setUsage(T.DynamicDrawUsage)
  quads.setAttribute('centre',new T.InterleavedBufferAttribute(puffs,3,0))
  quads.setAttribute('radiiAlpha',new T.InterleavedBufferAttribute(puffs,3,3))
  const dust = new T.Mesh(quads,dustMaterial())
  const tracks = new T.InstancedMesh(sole(),new T.MeshBasicMaterial({
    color:0x552621, transparent:true, opacity:.56, depthWrite:false,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1
  }),64)
  tracks.instanceMatrix.setUsage(T.DynamicDrawUsage)
  tracks.frustumCulled = dust.frustumCulled = false
  scene.add(dust,tracks)
  dust.renderOrder = 1
  const matrix = new T.Matrix4()
  const floor = (x,z) => ground.height(wrap(x),wrap(z))
  let rng, last, altitude, next, live, slot, side, prevX, prevZ, stride

  function reset() {
    rng = random(1404)
    last = altitude = prevX = prevZ = undefined
    live = slot = quads.instanceCount = tracks.count = 0
    tracks.instanceMatrix.clearUpdateRanges()
    dust.visible = tracks.visible = false
    side = -1
  }

  function emit(time,x,z,angle,size,travel,life,alpha) {
    if (live === pool.length) return
    const p = pool[live++]
    p.start = time
    p.life = life
    p.x = x
    p.z = z
    p.dx = Math.cos(angle)*travel
    p.dz = Math.sin(angle)*travel
    p.size = size
    p.alpha = alpha
  }

  function wash(time,power,angle) {
    const r = .75 + rng()*1.45
    emit(time,144+r*Math.cos(angle),144+r*Math.sin(angle),angle,
      .8+rng()*.85, 2+power*1.6+rng()*2, .65+rng()*.4, .48*power)
  }

  function step(time,x,z,heading) {
    const c = Math.cos(heading), s = Math.sin(heading)
    const fx = x+side*.12*c, fz = z+side*.12*s
    const y = floor(fx,fz)
    if (Math.abs(y-floor(x,z))>.16) return
    // Fit the sole to the terrain along both boot axes. Forward is -Z at yaw zero.
    const across = (floor(fx+.09*c,fz+.09*s)-floor(fx-.09*c,fz-.09*s))/.18
    const back = (floor(fx-.15*s,fz+.15*c)-floor(fx+.15*s,fz-.15*c))/.3
    matrix.set(c,0,-s,fx, across,1,back,y+.012, s,0,c,fz, 0,0,0,1)
    tracks.setMatrixAt(slot,matrix)
    // A new footprint usually changes just one of the 64 stored transforms.
    tracks.instanceMatrix.addUpdateRange(slot*16,16)
    slot = (slot+1)%tracks.instanceMatrix.count
    tracks.count = Math.min(tracks.count+1,tracks.instanceMatrix.count)
    tracks.visible = true
    tracks.instanceMatrix.needsUpdate = true
    for (let i=0;i<5;i++) {
      emit(time,fx,fz,heading+Math.PI/2+(rng()-.5)*2.6,
        .13+rng()*.18, .16+rng()*.46, .32+rng()*.29, .62)
    }
    side = -side
  }

  function walk(time,p) {
    // The boarding ramp also sets grounded, but the soles are above the soil.
    if (!p?.grounded || !(p.speed>0) || !(Math.abs(p.y-floor(p.x,p.z))<.01)) {
      prevX = prevZ = undefined
      return
    }
    const {x,z,heading} = p
    const dx = delta(x-(prevX ?? x)), dz = delta(z-(prevZ ?? z))
    const d = Math.hypot(dx,dz)
    if (prevX===undefined || d>2) {
      step(time,x,z,heading)
      stride = .82
    } else {
      for (;stride<=d;stride+=.82) {
        const f = 1-stride/d
        step(time,x-f*dx,z-f*dz,heading)
      }
      stride -= d
    }
    prevX = x
    prevZ = z
    // Keep old prints on the nearest copy of the terrain when coordinates wrap.
    const a = tracks.instanceMatrix.array
    for (let i=12;i<tracks.count*16;i+=16) {
      if (Math.abs(a[i]-x)>144 || Math.abs(a[i+2]-z)>144) {
        a[i] = x+delta(a[i]-x)
        a[i+2] = z+delta(a[i+2]-z)
        tracks.instanceMatrix.addUpdateRange(i,3)
        tracks.instanceMatrix.needsUpdate = true
      }
    }
  }

  function update({time,height,player,walking,recording=false}) {
    if (time===last) return
    if (time<last) reset()
    if (height>0 && height<6) {
      if (!(altitude>0 && altitude<6)) next = time
      next = Math.max(next,time-.15)
      for (;next<=time;next+=1/56) wash(next,1-height/6,rng()*Math.PI*2)
    } else if (height===0 && altitude>0) {
      for (let i=0;i<32;i++) wash(time,1,(i+rng())*Math.PI/16)
    }
    last = time
    altitude = height
    walk(time,walking ? player : undefined)
    // The survey layer paints the permanent soles. Keep the moving sand.
    if(recording){tracks.visible=false;tracks.count=slot=0}

    const x = player?.x ?? 144, z = player?.z ?? 144
    for (let i=0;i<live;) {
      const p = pool[i], t = (time-p.start)/p.life
      if (t>=1) {
        pool[i] = pool[--live]
        pool[live] = p
        continue
      }
      const u = t*(2-t), size = p.size*(.32+.86*u)
      const px = x+delta(p.x+p.dx*u-x), pz = z+delta(p.z+p.dz*u-z)
      const k=i++*6, a=puffs.array
      a[k]=px
      a[k+1]=floor(px,pz)+size*(.19+.28*t)
      a[k+2]=pz
      a[k+3]=size
      a[k+4]=size*.56
      a[k+5]=p.alpha*(1-t*t)
    }
    quads.instanceCount = live
    dust.visible = live>0
    if (live) {
      puffs.clearUpdateRanges()
      puffs.addUpdateRange(0,live*6)
      puffs.needsUpdate = true
    }
  }

  reset()
  return {update,reset}
}
