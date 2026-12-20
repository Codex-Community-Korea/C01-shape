import * as T from 'three'
import { makeRed } from '../planet/species/red.mjs'
import { makeWild } from '../planet/species/wild.mjs'

// Hostile airborne variants of the field-guide animals. The observation rigs
// stay unmodified. Scales are in metres, inside the original encounter radii.
const variants = {
  drone:  { id: 'red',   center: .84, scale: .866, radius: 1.45 },
  sentry: { id: 'coal',  center: .77, scale: 1.43, radius: 2.15 },
  ace:    { id: 'frost', center: .97, scale: 1.36, radius: 2 }
}
const pool = new Map()
const flip = new T.Matrix4().makeScale(-1,1,1)

// Sample the existing skeleton into each actor's own instance buffers. Keep
// one private rig per species even when two waves overlap on the runway.
function prepare(id) {
  const rig = id === 'red' ? makeRed() : makeWild(id)
  const resources = new Set(), batches = new Map()
  rig.root.updateMatrixWorld(true)
  rig.root.traverse(node => {
    if (!node.isMesh) return
    resources.add(node.geometry)
    resources.add(node.material)
    const mirrored = node.matrixWorld.determinant() < 0
    const key = node.geometry.id + (mirrored ? '-' : '+')
    if (!batches.has(key)) {
      let geometry = node.geometry
      // Red's left shell and markings use reflected parents. Bake the
      // reflection once so instance matrices keep positive determinants.
      if (mirrored) {
        geometry = geometry.clone().scale(-1,1,1)
        const index = geometry.index.array
        for (let i=0; i<index.length; i+=3) {
          const a = index[i]
          index[i] = index[i+2]
          index[i+2] = a
        }
        resources.add(geometry)
      }
      batches.set(key,{ geometry, mirrored, nodes: [] })
    }
    batches.get(key).nodes.push(node)
  })
  const shard = new T.OctahedronGeometry()
  resources.add(shard)
  return { rig, resources, batches: [...batches.values()], shard, users: 0 }
}

function pigment(material, id) {
  const c = material.color.clone()
  // Preserve the species markings but separate the ice feathers and luminous
  // lenses from the friendly cyan flight cues.
  if (c.g > c.r * 1.5 && c.b > c.r * 1.5) {
    if (id === 'red') c.setHex(0xff213e)
    else c.setRGB(c.g * .85, c.r * .42, c.b * .87)
  }
  return c.multiplyScalar(1 + material.emissiveIntensity * .32)
}

export function createMartian(kind, armored = false) {
  if (!Object.hasOwn(variants, kind)) return null
  const { id, center, scale, radius } = variants[kind]
  if (!pool.has(id)) pool.set(id, prepare(id))
  const source = pool.get(id)
  source.users++
  const root = new T.Group(), roll = new T.Group(), body = new T.Group()
  root.name = kind
  root.userData.species = id
  root.userData.armored = Boolean(armored)
  root.add(roll)
  roll.add(body)
  body.scale.setScalar(scale)
  body.position.y = -center * scale
  const hide = new T.MeshStandardMaterial({ roughness:.57, metalness:.12 })
  const shell = new T.MeshStandardMaterial({ vertexColors:true, roughness:.39, side:T.DoubleSide })
  const light = new T.MeshBasicMaterial({ color:0xff5d28, toneMapped:false })
  const metal = new T.MeshStandardMaterial({ color:armored ? 0xffa32f : 0x572340, metalness:.43, roughness:.32 })
  const layers = source.batches.map(({ geometry, nodes, mirrored }) => {
    const mesh = new T.InstancedMesh(geometry, geometry.attributes.color ? shell : hide, nodes.length)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled = false
    nodes.forEach((node,i) => mesh.setColorAt(i,pigment(node.material,id)))
    body.add(mesh)
    return { mesh, nodes, mirrored }
  })
  // Paired lift vanes and glowing vents frame the animal's face, leaving the
  // throat sac, folding carapace and wing tips visible during charge-up.
  const vents = []
  function mount(material,x,y,z,w,h,d,tilt) {
    const part = new T.Mesh(source.shard,material)
    part.position.set(x*radius,y*radius,z*radius)
    part.scale.set(w*radius,h*radius,d*radius)
    part.rotation.z = tilt
    roll.add(part)
    return part
  }
  for (const side of [-1,1]) {
    mount(metal,side*.69,-.12,.25,.14,.36,.53,side*.32)
    vents.push(mount(light,side*.69,-.13,.77,.081,.19,.12,side*.32))
    if (armored) {
      mount(metal,side*.44,.22,.55,.16,.41,.26,-side*.87)
      mount(light,side*.45,.26,.81,.04,.31,.052,-side*.87)
    }
  }
  const matrix = new T.Matrix4()
  let disposed = false
  function update(t,charge=0,phase=0,flash=0) {
    const { rig } = source
    const flap = .5+.5*Math.sin(t*(id==='frost' ? 11 : 9))
    if (id === 'red') {
      const mode = t < .68 ? 'flee' : t > 3.56 ? 'attack' : 'reveal'
      const open = T.MathUtils.smoothstep(t,.68,1.07)*(1-T.MathUtils.smoothstep(t,3.18,3.56))
      rig.animate(t,mode,open*(.37+.63*flap))
      roll.rotation.x = -.17*Math.max(0,1-t/.9)
      roll.rotation.z = -.12*Math.cos(2*t)
    } else if (id === 'coal') {
      rig.animate(t,'attack',0,charge*.48)
      roll.rotation.x = .055*Math.cos(t*3.8)-charge*.12
      roll.rotation.z = .045*Math.sin(t*2.9)
    } else {
      rig.animate(t,'reveal',.15+.85*flap)
      roll.rotation.z = -.32*Math.cos(t*2.15)
      roll.rotation.x = .09*Math.sin(t*3.45)-charge*.085
    }
    rig.root.updateMatrixWorld(true)
    for (const {mesh,nodes,mirrored} of layers) {
      for (let i=0;i<nodes.length;i++) {
        const pose = nodes[i].matrixWorld
        mesh.setMatrixAt(i,mirrored ? matrix.multiplyMatrices(pose,flip) : pose)
      }
      mesh.instanceMatrix.needsUpdate = true
    }
    hide.emissive.setRGB(.06+.34*charge+flash, .012+.63*flash, .03+.48*flash)
    shell.emissive.copy(hide.emissive)
    metal.emissive.copy(hide.emissive)
    light.color.setRGB(1,.075+.68*charge+flash,.027+.11*charge+flash)
    for (const vent of vents) vent.scale.y = radius*(.16+.045*flap+.085*charge)
  }
  function dispose() {
    if (disposed) return
    disposed=true
    root.removeFromParent()
    root.clear()
    for (const {mesh} of layers) mesh.dispose()
    for (const material of [hide,shell,light,metal]) material.dispose()
    if (--source.users === 0) {
      for (const item of source.resources) item.dispose()
      pool.delete(id)
    }
  }
  update(0)
  return {root,update,dispose}
}
