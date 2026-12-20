import * as T from 'three'

const TAU = 2 * Math.PI
const clamp = x => Math.max(0, Math.min(1, x))
const color = hex => new T.Color(hex)
const polar = (r, a, z = 0) => new T.Vector3(r * Math.cos(a), r * Math.sin(a), z)
const lerp = (a, b, f) => a.clone().lerp(b, f)

// Local, deterministic variation. No effect on enemy or gameplay RNG.
function randomSequence(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// Bake face colours and depth into a single draw per layer. This keeps the
// silhouettes and hotter fissures readable under different scene lighting.
function surface() {
  const vertices = [], colors = [], displaced = []
  let offset = null
  function point(p, c) {
    vertices.push(p.x, p.y, p.z)
    colors.push(c.r, c.g, c.b)
    if (offset) displaced.push(p.x + offset.x, p.y + offset.y, p.z + offset.z)
  }
  function tri(a, b, c, ca, cb = ca, cc = ca) {
    point(a, ca)
    point(b, cb)
    point(c, cc)
  }
  function quad(a, b, c, d, ca, cb = ca, cc = ca, cd = ca) {
    tri(a, b, c, ca, cb, cc)
    tri(a, c, d, ca, cc, cd)
  }
  function strip(inner, outer, from, arc, z, inside, outside = inside, count = 72) {
    const steps = Math.max(1, Math.ceil(count * arc / TAU))
    for (let i = 0; i < steps; i++) {
      const a = from + arc * i / steps, b = from + arc * (i + 1) / steps
      quad(polar(inner,a,z), polar(outer,a,z), polar(outer,b,z), polar(inner,b,z),
        inside, outside, outside, inside)
    }
  }
  function mesh(parent, name, additive = false) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    if (displaced.length) geo.morphAttributes.position = [new T.Float32BufferAttribute(displaced, 3)]
    const mat = new T.MeshBasicMaterial({
      side: T.DoubleSide, vertexColors: true, toneMapped: false,
      depthWrite: !additive, transparent: additive, forceSinglePass: true,
      blending: additive ? T.AdditiveBlending : T.NormalBlending
    })
    const object = new T.Mesh(geo, mat)
    object.name = name
    parent.add(object)
    return object
  }
  return { tri, quad, strip, mesh, scatter: v => { offset = v } }
}

function group(parent, name) {
  const child = new T.Group()
  child.name = name
  parent.add(child)
  return child
}

function halo(parent, radius, tint, z) {
  const light = surface()
  light.strip(.46, .93, 0, TAU, 0, color(0), color(tint))
  light.strip(.93, 1.6, 0, TAU, 0, color(tint), color(0))
  const ring = light.mesh(parent, 'corona', true)
  ring.scale.setScalar(radius)
  ring.position.z = z
  return ring
}

// Cut the same crooked glowing fault across adjacent triangular faces.
function fault(surface,a,b,c,normal) {
  const side = p => p.y + .48*p.x + .26*Math.sin(4*p.z + 3*p.x)
  const edges = []
  for (const [p,q] of [[a,b],[b,c],[c,a]]) {
    const u = side(p), v = side(q)
    if ((u >= 0) !== (v >= 0)) edges.push(lerp(p,q,u/(u-v)).addScaledVector(normal,.005))
  }
  if (edges.length !== 2) return
  const [left,right] = edges
  const delta = right.clone().sub(left)
  const width = Math.min(.026,delta.length()*.15)
  const offset = delta.cross(normal).setLength(width)
  const middle = lerp(left,right,.57).addScaledVector(offset,1.75)
  const p = middle.clone().sub(offset), q = middle.clone().add(offset)
  const orange = color(0xff5013), bright = color(0xffda56)
  surface.tri(left.clone().sub(offset),p,q,orange,orange,bright)
  surface.tri(left.clone().sub(offset),left.clone().add(offset),q,orange,bright,bright)
  surface.quad(p,q,right.clone().add(offset),right.clone().sub(offset),orange,bright,bright,orange)
}

// A shared continuous displacement at the vertices keeps neighbouring facets
// joined. Only the mineral plates along the fault separate from their base.
function mineral(parent, molten) {
  const rnd = randomSequence(molten ? 2147 : 686)
  const source = new T.IcosahedronGeometry(1, molten ? 3 : 1)
  const pos = source.getAttribute('position')
  const crust = surface()
  const sun = new T.Vector3(-.56, .74, .36).normalize()
  function vertex(i) {
    const v = new T.Vector3().fromBufferAttribute(pos, i)
    const detail = Math.sin(7*v.x + 4*v.y) * Math.cos(5*v.z - 3*v.y)
    return v.multiplyScalar(molten ? .97 + .028 * detail : .90 + .10 * detail)
  }
  for (let i = 0; i < pos.count; i += 3) {
    const a = vertex(i), b = vertex(i+1), c = vertex(i+2)
    const middle = a.clone().add(b).add(c).multiplyScalar(1/3)
    const normal = T.Triangle.getNormal(a,b,c,new T.Vector3())
    const light = clamp(normal.dot(sun) * .78 + .28)
    const base = molten ? color(0xff430c).lerp(color(0xfff09d), rnd() * .88) : color(0x281e32)
    const face = molten ? color(0xf0410c).lerp(color(0xffdf56), rnd() * .82) :
      color(0x322e43).lerp(color(0xbc8565), light * light * (.45 + rnd()*.48) + rnd()*.08)
    if (molten) face.multiplyScalar(.42 + .68*clamp(middle.z*1.2 + .13))
    const inset = molten ? .14 + rnd() * .18 : .019
    const p = lerp(a,middle,inset), q = lerp(b,middle,inset), r = lerp(c,middle,inset)
    const edge = face.clone().multiplyScalar(molten ? 1.15 : 1.46)
    crust.tri(p,q,r,face)
    crust.quad(a,b,q,p,base,base,edge,edge)
    crust.quad(b,c,r,q,base,base,face,face)
    crust.quad(c,a,p,r,base,base,face,face)
    if (!molten) fault(crust,a,b,c,normal)
  }
  source.dispose()
  return crust.mesh(parent, molten ? 'magma' : 'basalt')
}

function rock(root) {
  const stone = mineral(root, false)
  stone.scale.set(1.08,.95,.92)
  return (time, health, flash) => {
    stone.rotation.set(time * .61, time * .82, time * .33)
    const f = 1-health
    stone.material.color.setRGB(1 + .6*f + 5*flash, 1 + 3*flash, 1 + 2*flash)
  }
}

function comet(root) {
  const ice = surface(), vapour = surface()
  const rnd = randomSequence(3183)
  for (let i=0; i<8; i++) {
    const a = TAU * i/7, size = i ? .23 + rnd()*.19 : .64
    const centre = i ? polar(.55,a,-.24*rnd()) : new T.Vector3()
    const tip = centre.clone().multiplyScalar(1.32)
    tip.z += size * (i ? 1.66 : 2.08)
    const base = centre.clone()
    base.z -= size * 1.56
    const rim = j => polar(size, a+j*TAU/5, .12*Math.sin(j*TAU/5)).add(centre)
    for (let j=0; j<5; j++) {
      const facet = color(0x247de4).lerp(color(0xdeffff), rnd()*.8)
      const b = rim(j), c = rim(j+1)
      ice.tri(tip,b,c,color(0xf1ffff),facet,facet)
      ice.tri(b,c,base,facet,facet,color(0x1553a3))
    }
  }
  for (let i=0; i<22; i++) {
    const a = TAU*i/22
    const radius = .27 + rnd()*.56
    const length = 2.4 + rnd()*4
    const emitter = polar(radius,a,-.3)
    const tail = polar(radius*1.94,a+.31,-length)
    const col = color(i % 2 ? 0x65faff : 0x3882ff)
    const dim = color(0x01040b)
    vapour.tri(emitter, polar(radius,a+.28,-.26), tail, col, col, dim)
    vapour.tri(lerp(emitter,tail,.25),polar(radius*1.06,a-.08,-length*.38),
      polar(radius*1.73,a-.22,-length*.78),color(0x9fffff),col,dim)
  }
  const body = ice.mesh(root, 'ice-prisms')
  const trail = vapour.mesh(root, 'ion-tail', true)
  const aura = halo(root,.76,0x2da4cb,.03)
  return (t, health, flash) => {
    body.rotation.set(.16*Math.sin(t*1.9), .16*Math.cos(t*2.1), t*1.35)
    body.material.color.setRGB(1+flash*4,1+flash,1)
    trail.scale.z = .94 + .1*Math.sin(12*t)
    trail.rotation.z = -.6*t
    trail.material.opacity = .58 + .2*health
    aura.material.opacity = .51 + .13*Math.cos(t*7)
  }
}

// Build circles in normalized coordinates then stretch their parent, so
// animated dashes never rotate the actual opening out of its collision ellipse.
function beacon(root, exit) {
  const frame = group(root,'aperture')
  frame.scale.set(exit ? 5 : 4.4, exit ? 3.6 : 3.2, 1)
  frame.position.z = exit ? .68 : 0
  const inner = surface(), moving = surface(), bloom = surface()
  const mint = color(0x4fffb1), white = color(0xe0fff0), lime = color(0xaaff55)
  const dark = color(0x0c5553), black = color(0)
  inner.strip(1,1.055,0,TAU,.02,white,mint,96)
  inner.strip(1.055,1.081,0,TAU,0,dark)
  bloom.strip(.84,1,0,TAU,.04,black,color(0x1bb766))
  bloom.strip(1.04,1.33,0,TAU,.04,color(0x00d681),black)
  for (let i=0; i<32; i++) {
    const a = TAU*i/32
    if (i%8 === 0) {
      inner.tri(polar(1.065,a,.06),polar(1.24,a-.09,.06),polar(1.24,a+.09,.06),white,mint,mint)
      inner.strip(1.26,1.284,a-.078,.156,.06,lime)
    } else {
      inner.strip(1.09,i%2 ? 1.11 : 1.135,a-.055,.11,0,mint)
    }
    if (i%8 === 0) {
      moving.strip(1.165,1.202,a,.49,.035,dark,mint)
      moving.strip(1.158,1.214,a+.49,.11,.035,white)
    }
  }
  const aperture = inner.mesh(frame,'current')
  const sweep = moving.mesh(frame,'chase')
  const light = bloom.mesh(frame,'green-corona',true)
  return (time, health, flash) => {
    sweep.rotation.z = time * (exit ? -1.17 : .93)
    light.material.opacity = .45 + .17*Math.sin(time*5) + .38*flash
    aperture.material.color.setRGB(.95 + .3*flash,1, .92 + .08*Math.sin(time*6))
  }
}

// Each wedge is a closed faceted chunk, with a hot inner wall and cooler
// outer crust. A single morph moves the individual fragments apart on damage.
function belt(parent, { seed, count, inner, outer, depth, heat, open }) {
  const rnd = randomSequence(seed)
  const layer = surface()
  const step = TAU/count
  for (let i=0; i<count; i++) {
    const a = (i+.21*Math.sin(i*2.3))*step + .11, span = step * (.37 + .24*rnd())
    const r = inner * (1 + .11*rnd())
    const size = outer * (.73 + .28*rnd())
    const front = depth * (.27 + .32*rnd())
    const back = -depth * (.52 + .46*rnd())
    const shift = (rnd()-.5) * step * 1.16
    const ridge = polar((r + size)*.5, a + shift*.4, front + depth*(.16+.24*rnd()))
    const vertices = [
      polar(r,a-span,front*.52), polar(size*(.82+.18*rnd()),a-span+shift,front*.75),
      polar(size,a+shift,front*(.45+.68*rnd())), polar(size*.96,a+span+shift,front*.62),
      polar(r*1.01,a+span,front*.45), polar(r,a,front*(.26+.24*rnd()))
    ]
    const lower = vertices.map(v => new T.Vector3(v.x,v.y,back*(.64+.34*rnd())))
    const warm = color(heat ? 0xff4510 : 0x13736c)
    const ore = color(heat ? 0xffaf38 : 0x4ef2b1)
    const shadow = color(heat ? 0x281e30 : 0x182336)
    const side = shadow.clone().lerp(color(0x81586a), .04+rnd()*.23)
    const face = color(heat ? 0x825044 : 0x4c6070).lerp(shadow,rnd()*.74)
    if (!open) layer.scatter(polar(1.1 + rnd()*3.2, a + shift*2, (rnd()-.5)*3.4))
    for (let k=0; k<6; k++) {
      const j = (k+1)%6
      const p = vertices[k], q = vertices[j]
      const glaze = k>=4 ? .09 + .27*rnd() : .012*rnd()
      const light = face.clone().lerp(warm,glaze)
      light.multiplyScalar(.56 + .82*rnd())
      const seam = k>=4 ? ore : k%3===0 ? warm : side
      const edge = k>=4 ? .1 : .038
      const m = lerp(p,ridge,edge), n = lerp(q,ridge,edge)
      layer.tri(m,n,ridge,light,light,light.clone().multiplyScalar(.76))
      layer.quad(p,q,n,m,seam,seam,light,light)
      layer.quad(p,q,lower[j],lower[k],seam,seam,shadow,side)
      layer.tri(lower[k],lower[j],polar((r+size)*.5,a,back),shadow)
    }
    // Tapered fissures travel along the upper faces from the inner edge.
    const p = vertices[5], q = vertices[4]
    const end = lerp(lerp(p,q,.48),ridge,.44 + .48*rnd())
    end.z += .012
    const left = lerp(p,q,.29), right = lerp(p,q,.56)
    left.z += .012
    right.z += .012
    layer.tri(left,right,end,ore,warm,warm)
  }
  return layer.mesh(parent,open ? 'breach-wall' : 'fault-plates')
}

// Broken ejecta in the gaps split the radial silhouette into irregular masses.
// Unlike the core plates, these shards travel sideways and forward as well.
function ejecta(parent, exit) {
  const rng = randomSequence(exit ? 7361 : 684)
  const layer = surface()
  const light = color(exit ? 0x759098 : 0xd77a44)
  const dark = color(exit ? 0x1c2c42 : 0x3c2032)
  const hot = color(exit ? 0x379586 : 0xff7921)
  for (let i=0;i<94;i++) {
    const angle = TAU*(i + rng())/94
    const size = .13 + 1.18*rng()**2
    const radius = exit ? 7.8 + rng()*6 : 8.4 + rng()*2.4
    const center = polar(radius,angle,rng()*4 - 2)
    center.x *= exit ? 1.22 : 1.16
    if (!exit) center.y *= .9
    const corners = []
    for (let j=0;j<5;j++) {
      corners.push(polar((.73+rng()*.41)*size, angle+j*TAU/5, -.45*size*rng()).add(center))
    }
    const crest = center.clone().add(polar(.31*size,angle+.8,size))
    if (!exit) layer.scatter(polar(rng()*3.8 + 1,angle+.43,2*rng()))
    for (let j=0;j<5;j++) {
      const c = dark.clone().lerp(light,.05+.38*rng())
      layer.tri(corners[j],corners[(j+1)%5],crest,c,c,j===2 ? hot : c.clone().multiplyScalar(1.34))
    }
  }
  return layer.mesh(parent,'ejecta')
}

function breach(root) {
  const wall = belt(root,{seed:5,count:25,inner:1.165,outer:3.85,depth:3.7,heat:false,open:true})
  wall.scale.set(5,3.6,1)
  wall.position.z = -2.1
  const rubble = ejecta(root,true)
  const drawLight = beacon(root,true)
  return (t,h,f) => {
    wall.rotation.z = .018*Math.sin(t*.42)
    rubble.rotation.z = .058*Math.sin(t*.93)
    drawLight(t,h,f)
  }
}

function heart(root) {
  const center = group(root, 'reactor')
  const orb = mineral(center, true)
  orb.scale.setScalar(3.8)
  const fire = halo(center,3.78,0xff5008,1.6)
  const mantle = belt(root,{seed:943,count:19,inner:4.23,outer:8.6,depth:3.36,heat:true})
  const debris = belt(root,{seed:581,count:26,inner:7.06,outer:13.2,depth:3.96,heat:true})
  debris.scale.set(1.41,.94,1)
  const rubble = ejecta(root,false)
  const filaments = surface()
  for (let i=0; i<6; i++) {
    const a = i*TAU/6
    filaments.strip(3.94,4.07,a,.82,.8,color(0xff971b),color(0xffef80))
    filaments.strip(4.09,4.14,a+.4,.54,.81,color(0xff7315))
  }
  const rim = filaments.mesh(center,'eruption',true)
  const burning = surface()
  const rnd = randomSequence(1980)
  for (let i=0; i<65; i++) {
    const a = rnd()*TAU, r = 4.2+rnd()*6, z = 1.4+rnd()*2.6
    burning.tri(polar(r,a,z),polar(r+.26,a-.019,z),polar(r+.55+rnd(),a+.05,z),
      color(0xffef82),color(0xff8b1e),color(0x370900))
  }
  const sparks = burning.mesh(root,'sparks',true)
  return (time, health, flash) => {
    const damage = 1 - health
    const pulse = .5 + .5*Math.sin(time*6)
    orb.rotation.set(time*.37,time*.48,-time*.29)
    orb.material.color.setRGB(1, .95 + flash*2, 1+flash*10)
    center.scale.setScalar(.986 + .014*pulse)
    center.visible = health > 0
    fire.material.opacity = .52 + .27*pulse + .2*damage
    rim.rotation.z = time*.48
    mantle.rotation.z = -time*.103
    debris.rotation.z = .075*Math.sin(time*.53)
    rubble.rotation.z = .23*Math.sin(time*.46)
    rubble.morphTargetInfluences[0] = damage
    mantle.morphTargetInfluences[0] = damage**1.36
    debris.morphTargetInfluences[0] = damage**1.74
    mantle.material.color.setRGB(1+.61*damage+.65*flash,1+.2*flash,1)
    debris.material.color.setRGB(.87+.52*damage,.93,.99)
    sparks.rotation.z = time * .23
    sparks.scale.setScalar(.91 + .23*damage + .04*pulse)
    sparks.material.opacity = .28 + .5*damage + .18*flash
  }
}

const kinds = { rock, ice:comet, gate:beacon, heart, exit:breach }

export function createObstacle(kind) {
  if (!Object.hasOwn(kinds,kind)) throw new RangeError('Unknown obstacle: '+kind)
  const root = new T.Group()
  root.name = kind
  const animate = kinds[kind](root)
  let disposed = false
  function update(time, health = 1, flash = 0) {
    if (!disposed) animate(time,clamp(health),clamp(flash))
  }
  function dispose() {
    if (disposed) return
    disposed = true
    root.removeFromParent()
    root.traverse(item => {
      if (!item.isMesh) return
      item.geometry.dispose()
      item.material.dispose()
    })
  }
  update(0)
  return { root, update, dispose }
}
