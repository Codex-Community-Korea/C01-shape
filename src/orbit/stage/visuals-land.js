import * as T from 'three'

const {sin, cos, PI, floor} = Math
const length = 240
const color = hex => new T.Color(hex)
const smooth = T.MathUtils.smoothstep

// Terrain repeats in rail space. Match both end rings so crossing a tile
// boundary never opens a seam under the ship or across the skyline.
function surface(parent, cols, rows, point) {
  const positions = [], colors = [], faces = []
  const geometry = new T.BufferGeometry()
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const [x, y, tint] = point(i, j % rows, (j % rows) * 2 * PI / rows)
      positions.push(x, y, -j * length / rows)
      colors.push(tint.r, tint.g, tint.b)
      if (i === cols || j === rows) continue
      const k = j * (cols + 1) + i
      faces.push(k, k+1, k+cols+1, k+1, k+cols+2, k+cols+1)
    }
  }
  geometry.setIndex(faces)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const plain = geometry.toNonIndexed()
  plain.computeVertexNormals()
  geometry.dispose()
  const mesh = new T.Mesh(plain, new T.MeshLambertMaterial({vertexColors:true, side:T.DoubleSide}))
  parent.add(mesh)
  return mesh
}

// The structures are scenery. All silhouettes stay beyond the flight lane.
function outpost(parent, random) {
  const blocks = [], tanks = [], beacons = []
  for (const side of [-1,1]) {
    for (let i=0; i<6; i++) {
      const x = side * (23 + random()*7), z = -i*40 - 20
      const h = 8 + random()*8
      // Painted hangars and observation decks
      blocks.push([x,2,z, 12,5,15, 0x574852], [x,4.8,z, 13,1,16, 0xc9b19f],
        [x,6,z, 11,2,12, 0x8e4937], [x,7.2,z, 12,.5,13, 0xf2d9c2],
        [x-3*side,8.5,z, 3,2,4, 0x60494a])
      for (let k=-2; k<=2; k++) {
        blocks.push([x-side*6.05,2,z+2.8*k, .3,4,.45, 0xc2b2a3])
        beacons.push([x-side*6.2,3.4,z+2.8*k, .24,.27,1.6, 0x8fe6fc])
      }
      const mast = x-6*side
      blocks.push([mast,h*.5,z-10, .45,h,.45, 0x584448],
        [mast,h-.9,z-10, 2,.28,.55, 0xefe5d8])
      beacons.push([mast,h,z-10, .55,.75,.55, 0xff521e])
      for (let k=0; k<3; k++) {
        const offset = x+k*4*side
        tanks.push([offset,3,z+12, 1.75,6,1.75, 0xaa9288],
          [offset,5.3,z+12, 1.79,.8,1.79, 0xc45326],
          [offset,6.1,z+12, 1.51,.33,1.51, 0xd7b6a1])
      }
    }
    for (let i=0; i<40; i++) {
      const z = -i*6-3
      blocks.push([side*11,.46,z, .42,.23,5.9, 0xbba39b],
        [side*10,.46,z, .18,.24,3.2, 0xfab564])
      beacons.push([side*11,.86,z, .36,.45,.6, 0xc1faff])
    }
  }
  blocks.push([0,.25,-length/2, 22,.5,length, 0x675555])
  for (let i=0; i<12; i++) blocks.push([0,.55,-i*20-8, .42,.04,7, 0xdabaa0])
  instances(parent, blocks, new T.BoxGeometry())
  instances(parent, beacons, new T.BoxGeometry(), new T.MeshBasicMaterial())
  instances(parent, tanks, new T.CylinderGeometry(1,1,1,10))
}

function instances(parent, specs, geometry, material = new T.MeshLambertMaterial()) {
  const group = new T.InstancedMesh(geometry, material, specs.length)
  const item = new T.Object3D()
  specs.forEach(([x,y,z,w,h,d,tint,tilt=0], i) => {
    item.position.set(x,y,z)
    item.scale.set(w,h,d)
    item.rotation.set(tilt*.6, tilt, tilt*.3)
    item.updateMatrix()
    group.setMatrixAt(i,item.matrix)
    group.setColorAt(i,color(tint))
  })
  parent.add(group)
  return group
}

function canyon(group, random) {
  const floorMesh = surface(group, 38, 68, (i,j,a) => {
    const x = (i-19)*4
    const ridge = Math.max(0, Math.abs(x)-22)
    const y = .22*sin(3*a + x*.6) - .07 + ridge*(.36+.15*sin(x*2-4*a)+.11*cos(a*7))
    return [x,y, color(0xcda182).multiplyScalar(.82+.12*cos(4*a-.7*x)+.11*sin(x*j*31))]
  })
  const cliffs = new T.Group()
  cliffs.name='cliffs'
  group.add(cliffs)
  for (const side of [-1,1]) {
    surface(cliffs, 20, 80, (i,j,a) => {
      const s = side * 2
      const bank = 20 + 2.3*sin(a*4+s) + 1.3*cos(a*9) + .6*sin(51*j)
      const top = 25 + 6*cos(a*5+s) + 3*sin(floor(j/3)*7) + 1.7*sin(j*28)
      const f = i/20
      const x = side*(bank + 3*f + .91*sin(i*.81) + .58*cos(j*63+i*14) + Math.max(0,i-17)*6)
      const y = -3 + f*top + Math.min(i,20-i)*.12*cos(a*4+s)
      const shade = color([0x9c6b55,0xb78160,0xd99b73,0x996b59,0xa6745e][i%5])
      return [x,y, shade.multiplyScalar((.83+.16*cos(j*29)) * (.48+f*.72))]
    })
  }
  const rocks = []
  for (let i=0; i<320; i++) {
    const side = i%2 ? -1 : 1
    const r = random(), x = (17+random()*37)*side
    rocks.push([x,0,-random()*length, .4+r*3.8,r*r*7,.5+r*3,
      [0x9d7866,0x82594d,0xd49570][i%3], random()])
  }
  const loose = instances(group, rocks, new T.DodecahedronGeometry())
  const base = new T.Group()
  base.name='base'
  group.add(base)
  outpost(base, random)
  // Clones below share these materials. A cold tint gives the airless
  // canyon its own palette without another set of terrain buffers.
  const surfaces = [floorMesh.material, loose.material, ...cliffs.children.map(m => m.material)]
  return surfaces
}

export function makeLandscape(scene, random) {
  const land = new T.Group(), tile = new T.Group()
  const surfaces = canyon(tile, random)
  const tiles = [tile.clone(), tile, tile.clone()]
  const cliffs = tiles.map(t => t.getObjectByName('cliffs'))
  const base = tiles.map(t => t.getObjectByName('base'))
  land.add(...tiles)
  scene.add(land)

  // The non-interactive belt recedes behind the playfield. Visible boulders
  // inside the central lane belong to the hazard simulation only.
  const belt = new T.Group(), stones = []
  for (let i=0; i<450; i++) {
    const angle = random()*PI*2, r = 23+random()*85
    const scale = .65 + Math.pow(random(),3)*6.5
    stones.push([r*cos(angle), .78*r*sin(angle), -random()*length,
      scale,scale*(.45+.39*random()),scale*(.56+.73*random()),
      [0x8a8390,0x988a78,0x877769,0x68687b][i%4],angle])
  }
  const stone = instances(belt, stones, new T.IcosahedronGeometry(1,0))
  const layers = [stone,stone.clone(),stone.clone()]
  belt.add(layers[1],layers[2])
  scene.add(belt)
  let wasBelt
  return (stage,t,show) => {
    const ice = stage === 2
    const ground = ice ? smooth(t,118,125)*(1-smooth(t,165,172)) : 1-smooth(t,99,118)
    const walls = ice ? ground : smooth(t,29,40)*(1-smooth(t,100,108))
    if (ice !== wasBelt) {
      wasBelt = ice
      for (const m of surfaces) m.color.set(ice ? 0x8bc4ee : 0xffd2ba)
    }
    land.visible = show && ground > 0
    belt.visible = show && ice && ground < 1
    if (land.visible) {
      land.position.y = -9 - (1-ground)*85
      for (let i=0; i<tiles.length; i++) {
        tiles[i].position.z = (t*23+40) % length - 40 + (1-i)*length
        base[i].visible = !ice && t<39
        base[i].position.y = -17*smooth(t,29,39)
        cliffs[i].visible = walls>0
        cliffs[i].position.y = -40*(1-walls)
      }
    }
    if (belt.visible) {
      for (let i=0; i<layers.length; i++) {
        layers[i].position.z = (t*12)%length - i*length
        layers[i].rotation.z = t*.012
      }
    }
    return ground
  }
}
