import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Fixed trim for VECTOR 27. Egress reparents the glazing to its own hinge.
export function fitCanopy(hull){
 const frame=new T.Group()
 frame.name='VECTOR 27 · sill and roll hoop'
 const graphite=0x222d3b, steel=0x91a3b3, ivory=0xf1f1e6, gold=0xe9a253
 const pieces=[]
 function add(geometry,paint){
  const color=new T.Color(paint),colors=[]
  for(let i=0;i<geometry.attributes.position.count;i++)colors.push(color.r,color.g,color.b)
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.deleteAttribute('uv')
  pieces.push(geometry)
 }

 // Sections run forward to aft, in hull metres [z, x, y, half-width, half-height].
 // Split the bevels so the studio reflection stays crisp along the whole sill.
 function rail(paint,sections){
  const bevel=[[1,-.56],[1,.56],[.55,1],[-.55,1],[-1,.56],[-1,-.56],[-.55,-1],[.55,-1]]
  const rings=sections.map(([z,x,y,w,h])=>bevel.map(([u,v])=>[x+w*u,y+h*v,z]))
  const points=[],index=[]
  for(let j=0;j<8;j++){
   const k=(j+1)%8
   for(const [i,ring] of rings.entries()){
    const p=points.length/3
    points.push(...ring[j],...ring[k])
    if(i)index.push(p-2,p-1,p+1,p-2,p+1,p)
   }
  }
  const cap=points.length/3
  points.push(...rings[0].flat(),...rings.at(-1).flat())
  for(let j=1;j<7;j++)index.push(cap,cap+j+1,cap+j,cap+8,cap+8+j,cap+9+j)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  add(geo,paint)
 }

 // Recessed pressure channel, ceramic lip and the brushed reveal beneath it.
 const sill=[
  [-1.787,.117,.448,.029,.031],[-1.53,.359,.467,.056,.059],
  [-.87,.596,.495,.078,.078],[-.38,.704,.517,.081,.082],
  [-.09,.757,.535,.085,.085],[.24,.79,.558,.089,.096],
  [.45,.799,.577,.097,.107],[.71,.797,.603,.081,.083],[1.04,.746,.618,.044,.037],
 ]
 rail(graphite,sill)
 // Set the inlays back from both end faces of the black channel.
 const lip=sill.slice(1,6).map(([z,x,y,w,h])=>[z,x+.24*w,y+.51*h,w*.84,h*.46])
 rail(ivory,[[-1.728,.189,.478,.022,.009],...lip])
 const reveal=sill.slice(1,-1).map(([z,x,y,w,h])=>[z,x+.83*w,y-.39*h,w*.22,h*.14])
 rail(steel,[[-1.712,.225,.441,.009,.005],...reveal,[1.012,.793,.604,.01,.005]])

 // A flared shoe joins each sill to the existing hoop at z = .451.
 rail(steel,[
  [.237,.798,.564,.087,.074],[.326,.811,.602,.091,.118],
  [.451,.812,.631,.095,.151],[.56,.81,.62,.093,.12],
  [.674,.8,.602,.078,.076],[.93,.764,.617,.05,.041],
 ])
 function stud(paint,x,r,depth,sides){
  add(new T.CylinderGeometry(r,r,depth,sides).rotateZ(Math.PI/2)
   .translate(x,.634,.451),paint)
 }
 stud(graphite,.905,.108,.036,16)
 stud(gold,.925,.084,.02,16)
 stud(graphite,.937,.056,.012,16)
 stud(steel,.945,.036,.014,6)

 // Follow the non-circular roll hoop from outfit.js. Leave the centre and
 // forward opening clear of the lifting canopy and the pilot's exit path.
 function shoulder(paint,from,to,depth,radius){
  const steps=Math.ceil((to-from)*24)
  const points=Array.from({length:steps+1},(_,i)=>{
   const a=from+(to-from)*i/steps
   return new T.Vector3(.828*Math.cos(a)**.85,.442+.855*Math.sin(a)**.85,.451+depth)
  })
  add(new T.TubeGeometry(new T.CatmullRomCurve3(points),steps,radius,8),paint)
 }
 shoulder(ivory,.22,1.02,0,.031)
 shoulder(gold,1.065,1.136,0,.032)
 shoulder(steel,.21,1.44,-.045,.016)

 const metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.59,roughness:.29})
 const trim=new T.Mesh(mergeGeometries(pieces),metal)
 for(const piece of pieces)piece.dispose()
 const opposite=trim.clone()
 opposite.scale.x=-1
 frame.add(trim,opposite)
 hull.add(frame)
 return frame
}
