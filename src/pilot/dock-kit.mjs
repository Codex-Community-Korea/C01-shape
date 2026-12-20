import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const steel=0x617581, iron=0x263946, inset=0x101c24, rubber=0x0a121b
const orange=0xd27731, copper=0xa95932, paint=0xc39956, nickel=0x91a3a6
const amber=0xffac57, running=0x7ae2cd

// The two utility bays stay fixed to the bulkhead. The lift rotates freely
// inside r=4.64 m and the launch corridor runs along +Z between the posts.
export function createDockKit(scene) {
  const hard=[],lamps=[]
  function attach(g,tint,lit=false) {
    const c=new T.Color(tint)
    const data=new Float32Array(3*g.attributes.position.count)
    for(let i=0;i<data.length;i+=3)c.toArray(data,i)
    g.setAttribute('color',new T.BufferAttribute(data,3))
    ;(lit?lamps:hard).push(g)
  }
  function box(tint,x,y,z,w,h,d,lit=false) {
    attach(new T.BoxGeometry(w,h,d).translate(x,y,z),tint,lit)
  }
  function hose(tint,r,points,steps) {
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    attach(new T.TubeGeometry(path,steps,r,6),tint)
  }
  function socket(tint,x,y,z,r,h) {
    attach(new T.CylinderGeometry(r,r,h,8,1,true).translate(x,y,z),tint)
  }

  for(const s of [-1,1]) {
    // Staggered supply/return elbows enter the grating behind the upper brace.
    for(const n of [0,1]) {
      const x=s*(5.53+n*.32),r=n?.06:.091,h=1.76+n*.28
      hose(n?copper:steel,r,[[x,.88,4.2],[x,1.01,3.94],[x,1.22,3.91],
        [x,h-.16,3.91],[x+s*.06,h,3.91],[x+s*.29,h+.06,3.91],[s*6.54,h+.06,4.2]],11)
      for(const y of [1.16,1.44])socket(n?steel:iron,x,y,3.91,r+.023,.084)
    }
    box(iron,s*5.7,1.44,4.045,.72,.107,.23)
    for(const y of [2.23,2.81])box(steel,s*5.67,y,4.078,2.55,.064,.15)
    for(let j=0;j<5;j++) {
      const x=s*(4.67+.5*j)
      const slant=s*(j%2?1:-1)*Math.atan2(.55,.5)
      attach(new T.BoxGeometry(.745,.061,.086).rotateZ(slant).translate(x,2.52,4.06),iron)
    }

    // Live bus cabinet with a recessed meter, two fuses and a cable gland.
    box(inset,s*4.93,1.53,4.01,.79,1.08,.32)
    box(steel,s*4.93,1.53,3.832,.717,1.01,.052)
    box(iron,s*4.93,1.745,3.795,.535,.36,.039)
    box(running,s*4.93,1.81,3.771,.38,.051,.012,true)
    for(let j=0;j<3;j++)box(j===1?amber:running,s*(4.8+j*.13),1.676,3.773,.067,.046,.013,true)
    for(const x of [4.8,5.06]) {
      box(inset,s*x,1.29,3.789,.183,.259,.07)
      box(x===4.8?orange:nickel,s*x,1.32,3.738,.099,.157,.059)
    }
    socket(steel,s*4.9,.954,3.943,.083,.146)

    // Flush service-lane paint follows the deck level (-0.175 m).
    box(paint,s*4.971,-.171,1.84,.044,.005,3.55)
    for(let j=0;j<4;j++) {
      const z=.24+j*.271
      attach(new T.BoxGeometry(.203,.005,.071).rotateY(s*.55).translate(s*4.814,-.171,z),paint)
    }
  }

  // The diagnostic lead hangs from its socket to the clamp on the rail.
  hose(rubber,.039,[[-4.9,.91,3.943],[-4.82,.48,3.74],[-4.77,.36,3.18],
    [-4.88,.89,2.61],[-5.12,1.01,2.45],[-5.34,.96,2.45]],14)
  box(orange,-5.31,.978,2.45,.15,.084,.179)

  // One wheeled tool chest. The two trays and handle face the turntable.
  for(const x of [4.361,4.851])for(const z of [2.105,2.911]) {
    attach(new T.CylinderGeometry(.109,.109,.081,8)
      .rotateZ(Math.PI/2).translate(x,-.066,z),rubber)
  }
  box(inset,4.606,.062,2.51,.623,.111,1.057)
  box(orange,4.606,.456,2.51,.569,.711,.988)
  for(const y of [.285,.557]) {
    box(iron,4.31,y,2.51,.045,.236,.888)
    box(nickel,4.274,y+.055,2.51,.041,.034,.55)
  }
  box(iron,4.606,.823,2.51,.65,.083,1.09)
  for(const x of [4.381,4.831])box(steel,x,.892,2.998,.04,.403,.04)
  box(rubber,4.606,1.099,2.998,.501,.065,.067)
  box(inset,4.626,.902,2.343,.364,.093,.373)
  box(amber,4.636,.954,2.343,.188,.013,.047,true)
  hose(rubber,.032,[[4.9,.91,3.943],[4.77,.446,3.756],[4.57,.526,3.336],
    [4.53,1.185,3.032],[4.59,1.092,2.63],[4.626,.91,2.478]],14)

  const root=new T.Group()
  root.name='dock-utilities'
  const metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.36,roughness:.58})
  const status=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  for(const [parts,material] of [[hard,metal],[lamps,status]]) {
    const mesh=new T.Mesh(mergeGeometries(parts),material)
    for(const g of parts)g.dispose()
    mesh.receiveShadow=material===metal
    root.add(mesh)
  }
  scene.add(root)
  let disposed=false
  return {
    update(time=0) {
      if(!disposed)status.color.setScalar(.83+.13*Math.sin(time*2.35))
    },
    dispose() {
      if(disposed)return
      disposed=true
      root.removeFromParent()
      for(const mesh of root.children) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    }
  }
}
