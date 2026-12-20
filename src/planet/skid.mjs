// Work directly on the landing decal before its first upload. No extra draw
// calls or second set of wreckage. The decal uses the terrain's metre grid.
function pressSoil(root, ground, stain, banks, sheets) {
  const map = stain.material.map
  const {data, width, height} = map.image
  const grid = stain.geometry
  grid.computeBoundingBox()
  const {min, max} = grid.boundingBox
  const sx = width / (max.x - min.x), sz = height / (max.z - min.z)
  const floor = (x,z) => ground.height(root.position.x+x, root.position.z+z) - root.position.y

  // Paint a narrow compressed core and a broken, sunlit lip. Blend in the
  // original soot and scratches even where several pebbles touch.
  function press(x,z,dx,dz,length,radius,pressure) {
    const u = (x-min.x)*sx, v = (max.z-z)*sz
    const w = sx*(Math.abs(dx)*length + Math.abs(dz)*radius)*1.25
    const h = sz*(Math.abs(dz)*length + Math.abs(dx)*radius)*1.25
    const right = Math.min(width, Math.ceil(u+w)), end = Math.min(height, Math.ceil(v+h))
    for (let j=Math.max(0,Math.floor(v-h)); j<end; j++) {
      for (let i=Math.max(0,Math.floor(u-w)); i<right; i++) {
        const a = (i+.5-u)/sx, b = (v-j-.5)/sz
        const along = (a*dx+b*dz)/length, across = (b*dx-a*dz)/radius
        const k = (j*width+i)*4
        const grain = ((Math.imul(i,374761393)^Math.imul(j,668265263))>>>24)/255
        const r = along*along + across*across + .32*(grain-.5)
        if (r>=1) continue
        const rim = Math.max(0,1-Math.abs(r-.76)*5)
        const shade = pressure * ((1-r)**2*.73 + rim*.22*grain)
        const underneath = (1-shade)*data[k+3]/255
        const opacity = shade+underneath
        const sun = rim*grain
        data[k]   = (underneath*data[k]   + shade*(57+178*sun))/opacity
        data[k+1] = (underneath*data[k+1] + shade*(31+109*sun))/opacity
        data[k+2] = (underneath*data[k+2] + shade*(29+43*sun))/opacity
        data[k+3] = Math.round(255*opacity)
      }
    }
  }

  // Each bent panel is four triangles. The first one spans the raised tip,
  // fold and embedded tail. Shift its footprint towards the buried end.
  const panel = sheets.geometry.attributes.position
  for (let i=0; i+11<panel.count; i+=12) {
    let tail = i+1
    const distance = j => Math.hypot(panel.getX(i)-panel.getX(j),panel.getZ(i)-panel.getZ(j))
    if (distance(i+2)>distance(tail)) tail = i+2
    const span = distance(tail)
    if (!span) continue
    const dx = (panel.getX(i)-panel.getX(tail))/span, dz = (panel.getZ(i)-panel.getZ(tail))/span
    const x = panel.getX(tail)+dx*span*.39, z = panel.getZ(tail)+dz*span*.39
    press(x,z,dx,dz,span*.69+.05,span*.34+.04,1)
  }

  // A ridge vertex is shared by several faces in the unindexed batches.
  // Stamp once at each raised crest. The ruptured engine's bank digs deeper.
  const rock = banks.geometry.attributes.position
  const seen = new Set()
  for (let i=0; i<rock.count; i++) {
    const x = rock.getX(i), z = rock.getZ(i)
    const key = Math.round(x*1000)+Math.round(z*1000)*32768
    if (seen.has(key)) continue
    seen.add(key)
    const rise = rock.getY(i)-floor(x,z)
    if (rise<.018) continue
    const radius = Math.min(.26,.043+1.36*rise)
    const slope = .34*Math.sin(z*.13)
    const dz = 1/Math.hypot(1,slope)
    press(x,z,slope*dz,dz,1.48*radius,radius,x>0&&z<8 ? .84 : .62)
  }
  map.needsUpdate = true
}

export function createSkid(scene, ground, impact) {
  const root = impact.root ?? scene.getObjectByName('KITE · impact')
  const stain = root.getObjectByName('KITE · skid and exhaust stains')
  const banks = root.getObjectByName('KITE · displaced regolith')
  const sheets = root.getObjectByName('KITE · torn fairing')
  const smoke = root.getObjectByName('KITE · ground smoke')
  pressSoil(root,ground,stain,banks,sheets)
  const center = stain.geometry.boundingBox.getCenter(root.position.clone()).add(root.position)

  // The old stains and cold fragments stay after the repair. Leave the heat
  // and smoke timeline, including reloading a damaged ship, to the hull art.
  function update(height,time,repaired,low=false) {
    const d2 = impact.camera?.position.distanceToSquared(center) ?? 0
    if (height>0 || d2>(low ? 56*56 : 88*88)) {
      root.visible = false
      return
    }
    impact.update(height,time,repaired)
    banks.castShadow = !low && d2<32*32
    if (low || d2>38*38) smoke.visible = false
  }
  function dispose() {
    impact.dispose()
  }
  return {update,dispose}
}
