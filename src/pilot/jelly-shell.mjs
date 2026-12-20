import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const clamp01=v=>T.MathUtils.clamp(v,0,1)
const palette=[0x28dedc,0xf15cbb,0xffbb47,0x48aeff,0x63de78,0xb780fa]

function tint(g,colour){
  const p=g.attributes.position, rgb=new Float32Array(p.count*3)
  for(let i=0;i<p.count;i++)colour(p.getY(i)).toArray(rgb,3*i)
  g.setAttribute('color',new T.BufferAttribute(rgb,3))
  return g
}

// A broad, soft belly with the crown pulled back from the face.
function bell(){
  const arc=new T.SplineCurve([
    [0,0],[.211,.016],[.365,.102],[.429,.243],[.399,.385],
    [.312,.525],[.169,.62],[.066,.657],[0,.664]
  ].map(([x,y])=>new T.Vector2(x,y)))
  const g=new T.LatheGeometry(arc.getPoints(22),32)
  const p=g.attributes.position
  for(let i=0;i<p.count;i++){
    const h=p.getY(i)/.664
    p.setZ(i,p.getZ(i)*.953-.081*h**3)
  }
  g.computeVertexNormals()
  const top=new T.Color(0xfaffff), bottom=new T.Color(0x97c7ff), c=new T.Color()
  return tint(g,y=>c.lerpColors(bottom,top,T.MathUtils.smoothstep(y,0,.58)))
}

// A single padded foot. The three forward scallops share the same membrane.
function paddle(){
  const shape=new T.Shape()
  shape.moveTo(0,-.16)
  shape.bezierCurveTo(.087,-.16,.15,-.021,.15,.064)
  shape.bezierCurveTo(.15,.142,.103,.177,.058,.133)
  shape.bezierCurveTo(.036,.206,-.036,.206,-.058,.133)
  shape.bezierCurveTo(-.103,.177,-.15,.142,-.15,.064)
  shape.bezierCurveTo(-.15,-.021,-.087,-.16,0,-.16)
  const g=new T.ExtrudeGeometry(shape,{
    depth:.032,bevelThickness:.019,bevelSize:.012,bevelSegments:3,curveSegments:6
  }).translate(0,0,-.016).rotateX(Math.PI/2)
  const p=g.attributes.position
  for(let i=0;i<p.count;i++){
    const front=clamp01((p.getZ(i)+.16)/.35)
    p.setY(i,p.getY(i)*(1.48-.62*front)+.015*front**3)
  }
  g.computeVertexNormals()
  return g
}

function prong(){
  const g=new T.ConeGeometry(.081,.288,5,2).translate(0,.144,0)
  const p=g.attributes.position
  for(let i=0;i<p.count;i++){
    const t=p.getY(i)/.288, width=t<.1 ? .56 : 1.98
    p.setXYZ(i,p.getX(i)*width,p.getY(i),p.getZ(i)*width*.84-.061*t*t)
  }
  return g
}

function iris(){
  const navy=new T.Color(0x06112a), aqua=new T.Color(0x176780), white=new T.Color(0xfffefa)
  const c=new T.Color()
  const eye=tint(new T.SphereGeometry(1,20,14),y=>c.lerpColors(navy,aqua,T.MathUtils.smoothstep(-y,.06,.93)))
  eye.scale(.077,.098,.058)
  const glint=(r,x,y,z)=>tint(new T.SphereGeometry(r,10,7),()=>white).scale(1,1,.46).translate(x,y,z)
  const pieces=[eye,glint(.021,-.02,.033,.052),glint(.009,.024,-.018,.055)]
  const result=mergeGeometries(pieces)
  for(const g of pieces)g.dispose()
  return result
}

// Metres, facing +Z. The controller owns world translation (including lift),
// heading and visibility. Hop is phase, pet is the remaining joy from 1 to 0.
export function createJellyShell(scene,variant=0){
  const root=new T.Group(), body=new T.Group()
  root.name='Jelly'
  body.name='Gel'
  root.add(body)
  const dye=new T.Color(palette[variant%palette.length]??palette[0])
  const pearl=dye.clone().lerp(new T.Color(0xffffff),.48)
  const skin=new T.MeshPhysicalMaterial({
    color:dye,vertexColors:true,roughness:.21,clearcoat:.9,clearcoatRoughness:.13,
    transparent:true,opacity:.69,depthWrite:false,emissive:dye,emissiveIntensity:.18
  })
  const facets=new T.MeshStandardMaterial({color:pearl,roughness:.25,emissive:dye,emissiveIntensity:.32,flatShading:true})
  const web=new T.MeshStandardMaterial({color:dye.clone().lerp(pearl,.45),roughness:.27,emissive:dye,emissiveIntensity:.21})
  const heart=new T.MeshStandardMaterial({color:pearl,flatShading:true,emissive:dye,emissiveIntensity:1.25})
  const lens=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  const ink=new T.MeshBasicMaterial({color:0x0d1b35})
  const shapes=new Set()
  function part(name,geometry,material,x,y,z){
    const mesh=new T.Mesh(geometry,material)
    mesh.name=name
    mesh.position.set(x,y,z)
    shapes.add(geometry)
    body.add(mesh)
    return mesh
  }
  const dome=part('Mantle',bell(),skin,0,0,0)
  dome.renderOrder=1
  const core=part('Pulse',new T.DodecahedronGeometry(.078),heart,0,.145,.168)
  const arc=new T.QuadraticBezierCurve3(
    new T.Vector3(-.047,.009,-.004),new T.Vector3(0,-.028,.004),new T.Vector3(.047,.009,-.004))
  const mouth=part('Smile',new T.TubeGeometry(arc,10,.007,6),ink,0,.267,.405)
  const eyeShape=iris(), finShape=paddle(), earShape=prong()
  const pair=[-1,1].map(side=>{
    const eye=part('Eye '+side,eyeShape,lens,side*.144,.35,.354)
    eye.rotation.y=side*.36
    const ear=part('Crystal '+side,earShape,facets,side*.16,.531,-.058)
    const fin=part('Web '+side,finShape,web,side*.216,.05,.164)
    fin.rotation.y=side*.49
    return {side,eye,ear,fin}
  })
  let disposed=false
  function update(time=0,{speed=0,pet=0,hop=0,low=false}={}){
    if(disposed)return
    const phase=clamp01(hop), joy=clamp01(pet), moving=clamp01(speed)
    const curve=(from,to)=>T.MathUtils.smoothstep(phase,from,to)
    const launch=curve(0,.15)-curve(.15,.31)
    const landing=curve(.8,.915)-curve(.915,1)
    const flight=curve(.15,.31)-curve(.8,.915)
    const air=Math.sin(Math.PI*clamp01((phase-.15)/.65))
    const breath=Math.sin(time*2.25+variant)
    const jiggle=Math.sin((1-joy)*Math.PI*8)*joy
    const stretch=1+.034*breath*(1-flight)+.2*flight-.24*launch-.29*landing+.22*jiggle
    const width=1/Math.sqrt(stretch)
    body.scale.set(width,stretch,width)
    core.scale.setScalar(1+.064*breath+.39*joy)
    heart.emissiveIntensity=1.25+.15*breath+1.45*joy
    skin.emissiveIntensity=.18+.46*joy
    dome.castShadow=!low
    mouth.scale.set(1+.32*joy,1+1.15*joy,1)
    const blink=T.MathUtils.smoothstep(Math.abs((time+variant*.91)%3.95-3.45),.022,.095)
    for(const {side,eye,ear,fin} of pair){
      eye.scale.y=(.09+.91*blink)*(1-.32*joy)
      eye.rotation.z=side*joy*.13
      ear.rotation.set(-.12-.24*air,0,-side*(.5+.19*air+.13*jiggle+(.037+.066*moving)*Math.sin(time*3.4+side)))
      const lift=.43*air+.09*joy*(1+Math.sin(time*16+side))
      fin.rotation.x=-lift
      fin.position.y=.05+.122*lift
    }
  }
  function dispose(){
    if(disposed)return
    disposed=true
    root.removeFromParent()
    for(const g of shapes)g.dispose()
    for(const mat of [skin,facets,web,heart,lens,ink])mat.dispose()
  }
  update()
  scene.add(root)
  return {root,update,dispose}
}
