import * as T from 'three'

const tau = Math.PI * 2
const dark = 0x122432, rib = 0x354958, steel = 0x72909f, pearl = 0xd7dedb
const ochre = 0xd07a2b, amber = 0xff9026, aqua = 0x63ebff, white = 0xe5ffff

// One hull and one light mesh per independently moving section. Each section
// is built around the same open Z axis. No lights are added to the host scene.
function section(parent, name, build) {
  const group = new T.Group()
  group.name = name
  parent.add(group)
  const paint = new T.Color(), point = new T.Vector3(), pose = new T.Object3D()
  const bins = [{xyz:[],rgb:[]},{xyz:[],rgb:[]}]
  function fit(g,c,x,y,z,angle=0,light=false) {
    const {xyz,rgb}=bins[light ? 1 : 0]
    pose.position.set(x,y,z)
    pose.rotation.z=angle
    pose.updateMatrix()
    paint.setHex(c)
    const pos=g.attributes.position
    for (let i=0;i<(g.index?.count??pos.count);i++) {
      point.fromBufferAttribute(pos,g.index ? g.index.getX(i) : i).applyMatrix4(pose.matrix)
      xyz.push(point.x,point.y,point.z)
      rgb.push(paint.r,paint.g,paint.b)
    }
    g.dispose()
  }
  function box(c,x,y,z,w,h,d,angle=0,light=false) {
    fit(new T.BoxGeometry(w,h,d),c,x,y,z,angle,light)
  }
  // Along the radius first, along the tangent second.
  function radial(c,a,r,z,w,h,d,light=false,offset=0,skew=0) {
    const u=Math.cos(a), v=Math.sin(a)
    box(c,r*u-offset*v,r*v+offset*u,z,w,h,d,a+skew,light)
  }
  function tube(c,r,z,thickness,light=false,angle=0,arc=tau) {
    const slices=Math.max(4,Math.ceil(arc*16))
    fit(new T.TorusGeometry(r,thickness,6,slices,arc),c,0,0,z,angle,light)
  }
  build({box,radial,tube})
  for (const [index,{xyz,rgb}] of bins.entries()) {
    if (!xyz.length) continue
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    geometry.computeVertexNormals()
    const material=index ? new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}) :
      new T.MeshStandardMaterial({vertexColors:true,roughness:.61,metalness:.32,emissive:0x0b1118})
    group.add(new T.Mesh(geometry,material))
  }
  return group
}

function collar({radial,tube,box}) {
  // The forward contact plane is z=0. Keep the centre open even at the
  // wing bars: 6 m lateral tolerance plus the KITE's 2.91 m half span.
  for (const z of [-2.8,-7,-12.5]) tube(steel,15.2,z,1.55)
  tube(dark,12.48,-.7,.61)
  tube(pearl,19.05,-1.4,.54)
  for (let i=0;i<32;i++) {
    const a=i*tau/32
    radial(rib,a,15.62,-6.3,6.6,3.07,10.5)
    radial(i%4===0 ? ochre : i%2 ? steel : pearl,a,15.55,-.82,6.2,2.74,1.15)
    radial(dark,a,15.95,-.19,3.15,1.76,.17)
    for (const offset of [-.48,0,.48]) radial(steel,a,15.95,-.07,2.59,.13,.14,false,offset)
    radial(i%4 ? aqua : white,a,12.35,-.04,.38,i%4 ? 1.32 : 2.05,.18,true)
    if (i%4===0) {
      radial(dark,a,18.75,-1.17,2.52,2.74,2.8)
      radial(amber,a,19.05,.29,.41,2.24,.13,true)
    }
  }
  for (const side of [-1,1]) {
    box(dark,side*14.4,0,.41,9.34,1.56,.62)
    box(amber,side*14.38,0,.79,9.6,.59,.17,0,true)
    for (const s of [-1,1]) box(amber,side*10.39,s*.59,.81,1.91,.31,.17,side*s*.69,true)
    box(white,side*18.65,0,.92,.34,.88,.14,0,true)
    for (let i=1;i<=3;i++) box(aqua,side*(20+1.2*i),0,-.55,.55,1.32,.42,0,true)
  }
  // Distinguish upright from inverted even when the approach is edge-lit.
  for (let i=0;i<3;i++) box(white,0,10.46+i*.69,.47,1.16+i*.84,.34,.28,0,true)
  box(dark,0,15.86,.18,6.32,4.36,.64)
  for (const x of [-2.11,-.44,2.08]) box(white,x,15.86,.56,.34,2.96,.17,0,true)
  for (const y of [14.47,17.25]) box(white,-1.275,y,.56,1.94,.34,.17,0,true)
  box(white,1.29,17.25,.56,1.92,.34,.17,0,true)
  box(amber,0,-11.23,.29,.55,1.52,.16,0,true)
}

function backbone({radial,tube,box}) {
  // Ribbed pressure sleeve, ventral tanks and separate photovoltaic wings.
  for (let i=0;i<24;i++) {
    const a=i*tau/24
    radial(i%2 ? dark : rib,a,16.3,-35,7.76,4.22,43)
    radial(i%3 ? steel : ochre,a,20.1,-35,1.55,2.87,40)
    radial(aqua,a,12.31,-34,.23,.2,37,true)
  }
  for (const z of [-14,-25,-43,-54]) {
    tube(steel,20.3,z,1.28)
    tube(aqua,12.23,z,.14,true)
  }
  for (const side of [-1,1]) {
    box(rib,side*111,0,-52,186,4.3,5)
    box(ochre,side*111,0,-49.31,186,.74,.65)
    for (let j=0;j<4;j++) {
      const x=side*(111+27*j)
      box(steel,x,0,-52,25.2,46,1.78)
      for (let m=0;m<4;m++) for (let n=0;n<6;n++) {
        const shade=[0x203c75,0x395d9d,0x29477b,0x334e91][(m+3*n+j)%4]
        box(shade,x+(m-1.5)*6.11,(n-2.5)*7.44,-51.05,5.77,7.09,.26)
      }
      for (const edge of [-1,1]) box(ochre,x,edge*22.87,-50.7,25.4,.64,.7)
    }
    box(white,side*204,0,-51,1.7,1.66,6,0,true)
    box(rib,0,side*83,-49,3.3,128,3.6)
    for (let j=0;j<4;j++) {
      const y=side*(105+8*j)
      box(steel,0,y,-49,28-4*j,1.78,2)
      box(amber,0,y,-47.85,3.1,.69,.48,0,true)
    }
  }
}

function habitation({radial,tube}) {
  tube(dark,78,-33,5.4)
  tube(steel,72.3,-32,1.5)
  tube(ochre,84.1,-33,1.23)
  for (let i=0;i<48;i++) {
    const a=i*tau/48
    radial(i%6===0 ? ochre : i%2 ? pearl : steel,a,78,-32,12,9.75,12)
    radial(dark,a,78,-25.72,5.5,9.22,.86)
    for (let j=-1;j<=1;j++) radial((i+j)%5 ? aqua : 0xffcb83,a,78,-25.13,2.2,1.79,.5,true,2.75*j)
    if (i%6) continue
    // Each spoke carries a pair of lines and alternating diagonal braces.
    for (const s of [-1,1]) radial(steel,a,45.5,-33,54,1.91,5.2,false,4.2*s)
    for (let j=0;j<6;j++) radial(rib,a,24+8.6*j,-32,12.24,1.3,2.9,false,0,j%2 ? -.77 : .77)
    radial(ochre,a,46,-29.6,52,.8,1.35)
    radial(dark,a,84.8,-32,6.8,6.5,10)
    radial(amber,a,86.5,-26.75,1.55,4.14,.72,true)
  }
}

export function createDockStation(scene) {
  const port={x:0,y:0,z:-550,roll:.48}
  const station=new T.Group()
  station.name='Meridian • Port 07'
  station.position.copy(port)
  scene.add(station)
  section(station,'Power and communications',backbone)
  const wheel=section(station,'Habitat wheel',habitation)
  const rotor=section(station,'Port 07 coupling',collar)
  const cues=section(rotor,'Approach sequencer',({tube})=>{
    for (let i=0;i<8;i++) tube(aqua,11.86,0,.21,true,i*tau/8-.13,.26)
  })
  let disposed=false
  function update(time) {
    if (disposed) return
    port.roll=.48+.235*time
    rotor.rotation.z=port.roll
    wheel.rotation.z=-.042*time+.22
    // Follow the approach direction, never sweep across the pilot's sightline.
    const phase=(time*1.14)%1
    cues.position.z=12*(1-phase)
    cues.children[0].material.color.setScalar(.26+.74*Math.sin(Math.PI*phase))
  }
  function dispose() {
    if (disposed) return
    disposed=true
    station.removeFromParent()
    station.traverse(node=>{
      node.geometry?.dispose()
      node.material?.dispose()
    })
  }
  update(0)
  return {update,dispose,port}
}
