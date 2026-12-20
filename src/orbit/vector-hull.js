import * as T from 'three'

// Stations in the VECTOR hull frame, nose towards -Z. Each row gives the
// span, height, leading/trailing stations, half thickness and cant in radians.
// The root enters below the side intake. The last panels roll into the fin.
const stations = [
  [2.68, -.154, -1.06, 2.05, .094, 0],
  [3.04, -.161,  -.63, 2.23, .085, 0],
  [3.17, -.157,  -.47, 2.27, .078, .04],
  [3.47, -.138,  -.06, 2.30, .070, .07],
  [3.92, -.104,   .64, 2.35, .058, .09],
  [4.28, -.062,  1.21, 2.43, .048, .17],
  [4.36, -.040,  1.34, 2.46, .046, .39],
  [4.43,  .001,  1.46, 2.50, .044, .70],
  [4.48,  .065,  1.57, 2.54, .043, .96],
  [4.53,  .171,  1.73, 2.60, .041, 1.18],
  [4.70,  .642,  2.30, 2.87, .031, 1.23],
  [4.73,  .727,  2.40, 2.92, .029, 1.23],
  [4.78,  .870,  2.57, 3.00, .024, 1.23],
]

// Chord fraction, section height, top and bottom paint. The small recess
// at 72% separates the graphite trailing control surface from its hinge.
const red = 0xb20d1b, pearl = 0xf2eee4, carbon = 0x151e2b, alloy = 0x78828b
const section = [
  [0, 0, alloy, alloy], [.012, .31, carbon, carbon], [.045, .59, red, red],
  [.13, .86, pearl, red], [.19, .95, red, red], [.32, 1, red, carbon],
  [.51, .87, red, carbon], [.69, .59, alloy, carbon], [.702, .55, carbon, carbon],
  [.716, .35, carbon, carbon], [.731, .51, carbon, carbon],
  [.88, .31, red, red], [.955, .18, carbon, carbon], [1, .08],
]

export function fitHull(hull) {
  const group = new T.Group()
  group.name = 'VECTOR 27 swept stabilizers'
  const vertices = [], colours = [], uv = [], lights = []
  const ink = new T.Color()
  let base
  hull.traverse(o => { if (o.material?.name === 'VECTOR') base = o.material })

  for (const side of [-1, 1]) {
    function point(row, fraction, height) {
      const [x, y, front, rear, , cant] = row
      return [side * (x - height * Math.sin(cant)), y + height * Math.cos(cant),
        front + fraction * (rear - front)]
    }
    function quad(paint, a, b, c, d, reverse = false) {
      const flip = (side < 0) !== reverse
      const corners = flip ? [a,c,b] : [a,b,c]
      // The cambered skins meet at a common nose, so its end cap is triangular.
      if (d) corners.push(a, flip ? d : c, flip ? c : d)
      if (paint === null) {
        for (const p of corners) lights.push(...p)
        return
      }
      ink.setHex(paint)
      for (const [x,y,z] of corners) {
        vertices.push(x,y,z)
        colours.push(ink.r, ink.g, ink.b)
        uv.push((x + .76 * y + .05 * z) / 3.1, (z + .48 * y) / 3.65)
      }
    }
    const skin = (row, i, top) => point(row, section[i][0], row[4] * section[i][1] * (top ? 1 : -.72))
    const last = section.length - 1
    for (let j = 1; j < stations.length; j++) {
      const a = stations[j - 1], b = stations[j]
      for (let i = 0; i < last; i++) {
        for (const top of [true, false]) {
          let paint = section[i][top ? 2 : 3]
          if (j === 2 || j === 8) paint = i === 4 ? alloy : carbon
          if (j >= 9 && i > 1) paint = j === 11 ? pearl : i < 10 ? red : carbon
          if (j === 11 && i >= 10) paint = null
          quad(paint, skin(a,i,top), skin(a,i+1,top), skin(b,i+1,top), skin(b,i,top), !top)
        }
        if (j === 1 || j === stations.length - 1) {
          const end = j === 1 ? a : b
          quad(carbon, skin(end,i,true), skin(end,i+1,true),
            skin(end,i+1,false), i ? skin(end,i,false) : null, j === 1)
        }
      }
      quad(j === 11 ? null : carbon, skin(a,last,true), skin(a,last,false),
        skin(b,last,false), skin(b,last,true))
    }

    // Two faired hinge brackets bridge the trailing seam. Their feet follow
    // the local taper, with the smaller outboard fairing set farther aft.
    for (const j of [3, 4]) {
      const row = stations[j], width = j === 3 ? .054 : .042
      const profiles = [[.52,.75,.25],[.615,1.29,1],[.83,.97,.84],[.94,.12,.24]]
      const ribs = profiles.map(([chord, h, w]) => {
        const [x,y,z] = point(row, chord, h * row[4])
        return [[x-side*w*width,row[1],z], [x-side*w*width*.56,y,z],
          [x+side*w*width*.56,y,z], [x+side*w*width,row[1],z]]
      })
      for (let k = 1; k < ribs.length; k++) {
        const a = ribs[k-1], b = ribs[k]
        for (let n = 0; n < 3; n++)
          quad(n === 1 ? alloy : carbon, a[n], b[n], b[n+1], a[n+1])
      }
    }
  }

  const sheet = new T.BufferGeometry()
  sheet.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  sheet.setAttribute('color', new T.Float32BufferAttribute(colours, 3))
  sheet.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  sheet.computeVertexNormals()
  const skin = new T.MeshStandardMaterial({
    vertexColors:true, metalness:.54, roughness:.35,
    map:base?.map ?? null, roughnessMap:base?.roughnessMap ?? null,
    bumpMap:base?.bumpMap ?? null, bumpScale:.008,
  })
  const wing = new T.Mesh(sheet, skin)
  wing.castShadow = wing.receiveShadow = true
  group.add(wing)
  const lenses = new T.BufferGeometry()
  lenses.setAttribute('position', new T.Float32BufferAttribute(lights, 3))
  lenses.computeVertexNormals()
  group.add(new T.Mesh(lenses, new T.MeshBasicMaterial({ color:new T.Color(0xff3924).multiplyScalar(4) })))
  hull.add(group)
  return group
}
