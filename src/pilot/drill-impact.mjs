import * as T from 'three'

const minerals = {
  scrap: 0xe9a257, dust: 0xcd6944, iron: 0xc6a38b, quartz: 0xa5a1fc,
  ice: 0x8ee6ff, titanium: 0xb3d8ef, aurorite: 0x58edbc, iridium: 0xec80ea
}

// Soft edges without an image request or canvas. Each puff uses the same mask.
function dustMask() {
  const size = 32, data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const x = (i % size + .5) / size * 2 - 1
    const y = (Math.floor(i / size) + .5) / size * 2 - 1
    const density = Math.max(0, 1 - x*x - y*y)
    data.set([255, 255, 255, Math.round(255 * density * density)], i * 4)
  }
  const mask = new T.DataTexture(data, size, size)
  mask.magFilter = mask.minFilter = T.LinearFilter
  mask.needsUpdate = true
  return mask
}

export function createDrillImpact({scene, camera, boarding, work, trip, ground}) {
  const contact = new T.Group()
  contact.name = 'DrillImpact'
  contact.visible = false
  scene.add(contact)

  const pool = Array.from({length: 64}, () => ({
    velocity: new T.Vector3(), tint: new T.Color(), born: -Infinity, lifetime: 0
  }))
  function makeBatch(geometry, material) {
    const mesh = new T.InstancedMesh(geometry, material, pool.length)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.raycast = () => {}
    mesh.count = 0
    contact.add(mesh)
    return mesh
  }
  // The extractor owns the continuous beam. Only brief incandescent slivers
  // share this batch with the broken ore, leaving the target readable.
  const pieces = makeBatch(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({toneMapped:false}))
  const mask = dustMask()
  const dust = makeBatch(new T.PlaneGeometry(), new T.MeshBasicMaterial({
    map: mask, transparent:true, depthWrite:false, opacity:.31
  }))
  const ore = new T.Color(), sand = new T.Color(0xe5a780)
  const pose = new T.Object3D()
  const up = new T.Vector3(0, 1, 0), tangent = new T.Vector3()
  let seed, slot = 0, current = null, pulse = -1, previous = -Infinity
  function random() {
    seed = (Math.imul(22695477, seed) + 1) >>> 0
    return seed / 4294967296
  }
  function clear() {
    for (const p of pool) p.born = -Infinity
    current = null
    slot = 0
    contact.visible = false
  }
  function burst(time, low, pressure, finish) {
    const count = finish ? (low ? 10 : 22) : (low ? 4 : 9)
    for (let i = 0; i < count; i++) {
      const p = pool[slot++ % pool.length]
      p.born = time
      p.dust = i % 4 === 0
      p.hot = i % 4 === 1
      p.spin = random() * 6.28
      const angle = i * 2.4 + random() + pulse
      const speed = (.65 + random() + pressure * .68) * (p.hot ? 1.9 : p.dust ? .51 : 1)
      p.velocity.set(Math.cos(angle) * speed, .85 + random() * 1.4 + pressure, Math.sin(angle) * speed)
      if (p.dust) {
        p.velocity.y *= .29
        p.tint.copy(ore).lerp(sand, .58)
        p.size = .38 + random() * .39
        p.lifetime = .32 + random() * .21
      } else if (p.hot) {
        p.tint.setRGB(1, .46 + random() * .48, .14)
        p.size = .012 + random() * .008
        p.lifetime = .075 + random() * .071
      } else {
        p.tint.copy(ore).multiplyScalar(.48 + random() * .87)
        p.size = .025 + random() * .035
        p.lifetime = .25 + random() * .16
      }
    }
  }
  function update(time, low, point) {
    const job = work.job, target = work.target
    if (contact.visible && (time < previous || time - previous > .6)) clear()
    previous = time
    if (boarding.phase !== 'walking' || trip?.riding || job?.repairing) {
      if (contact.visible) clear()
      return
    }
    if (job) {
      if (!target || job.id !== target.id || !Object.hasOwn(minerals, target.kind) || target.near === false) {
        clear()
        return
      }
      if (current !== job) {
        clear()
        const x = point?.x ?? target.x, z = point?.z ?? target.z
        const y = point?.y ?? (ground?.height(x, z) + .38)
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return
        contact.position.set(x, y, z)
        ore.setHex(minerals[target.kind])
        current = job
        seed = (Math.round(x * 4096) ^ Math.round(z * 131)) >>> 0
        pulse = -1
      }
      // Progress tracks the actual mining rate, including depth and region.
      const step = Math.floor(job.progress * (5 + (target.depth ?? 0)))
      if (step !== pulse) {
        pulse = step
        burst(time, low, job.progress, false)
      }
    } else if (current) {
      // work.step refocuses before render. Keep the last point, and only
      // fracture when this exact vein entered the depleted list.
      if (!work.economy.depleted.includes(current.id)) {
        clear()
        return
      }
      burst(time, low, 1, true)
      current = null
    } else if (!contact.visible) return

    pieces.count = dust.count = 0
    for (const p of pool) {
      const age = time - p.born
      if (age >= p.lifetime) continue
      const t = age / p.lifetime
      pose.position.copy(p.velocity).multiplyScalar(age)
      const batch = p.dust ? dust : pieces
      if (p.dust) {
        pose.quaternion.copy(camera.quaternion)
        pose.rotateZ(p.spin)
        const size = p.size * (.24 + 2.7 * t) * (1 - t)
        pose.scale.set(size * 1.38, size, 1)
      } else {
        pose.position.y -= 5.8 * age * age
        const size = p.size * (1 - t * t)
        if (p.hot) {
          tangent.copy(p.velocity).y -= 11.6 * age
          pose.quaternion.setFromUnitVectors(up, tangent.normalize())
          pose.scale.set(size, size * 6, size)
        } else {
          pose.rotation.set(age * 11, p.spin + age * 13, p.spin - age * 17)
          pose.scale.set(size * .77, size * 1.47, size)
        }
      }
      pose.updateMatrix()
      batch.setMatrixAt(batch.count, pose.matrix)
      batch.setColorAt(batch.count++, p.tint)
    }
    for (const batch of contact.children) {
      batch.visible = batch.count > 0
      if (batch.visible) batch.instanceMatrix.needsUpdate = batch.instanceColor.needsUpdate = true
    }
    contact.visible = !!current || pieces.visible || dust.visible
  }
  function dispose() {
    contact.removeFromParent()
    for (const batch of contact.children) {
      batch.dispose()
      batch.geometry.dispose()
      batch.material.dispose()
    }
    mask.dispose()
  }
  return {update, dispose}
}
