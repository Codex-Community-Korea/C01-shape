import * as T from 'three'

const {sin,cos,abs,max,min}=Math
const {smoothstep}=T.MathUtils

// Cross sections follow the two staggered ribs of the basalt habitat. Each
// section closes beneath the overhang, where reflected light falls away.
function bridge(ground,home,flightAt,d,lean) {
  const floor=(x,z)=>ground.height(home.x+x,home.z+z-d)
  let crown=-Infinity
  for(let z=-12;z<=12;z+=2){
    crown=max(crown,flightAt(d-z)+15)
    for(let x=-18;x<=18;x+=2)crown=max(crown,floor(x,z)+27)
  }
  const positions=[],colors=[],indices=[]
  const tint=new T.Color()
  // Recessed mudstone between two harder sandstone shelves.
  const beds=[
    [0,.57,0x713737],[.095,.88,0x9c4430],[.25,1,0xc56843],
    [.298,1.02,0xf0a669],[.32,.92,0x854036],[.47,.88,0xa44a34],
    [.57,.95,0xcc6842],[.61,.97,0xeba15c],[.645,.86,0x904434],
    [.72,1.03,0xb15332],[.92,.96,0xd37a48],[1,.68,0xe39656]
  ]
  const stride=beds.length*2+2
  const sections=[-38,-34,-30,-27,-24,-22,-20,-18.5,-16,-13,-11,-8,-5,-2,1,4,7,11,14,16,18.5,20,22,24,27,30,34,38]
  function vertex(x,y,z,hex,shade){
    positions.push(x,y,z)
    tint.setHex(hex).multiplyScalar(shade)
    colors.push(tint.r,tint.g,tint.b)
  }
  // Paired cuts at irregular intervals pinch the erosion channels along
  // the front and back independently. Keep every section strictly ordered.
  function rib(x,i,cut) {
    const start=positions.length/3
    const flank=smoothstep(abs(x),18.5,28)
    const z0=lean*(.155*x+1.25*sin(x*.24))
    const joint=sin(73*i+d)
    const width=5.8+1.24*sin(.45*x+d)+.72*joint+3*flank
    const curve=1-abs(x/18.5)**2
    const lip=crown+max(0,curve)*(4.1+lean*1.3)+.56*joint
    const foot=min(floor(x,z0),floor(x,z0+width),floor(x,z0-width))-6
    const bottom=T.MathUtils.lerp(lip,foot,flank)
    const mesa=sin(x*.17+d)+.52*cos(x*.41)
    const top=crown+12+mesa*1.9+joint*1.4+lean*x*.11+
      smoothstep(abs(x),13,31)*(7+5*sin(x*.31+d))
    const fracture=cut?.67:1
    for(const side of [1,-1]){
      for(let j=0;j<beds.length;j++){
        const [u,r,hex]=beds[side===1?j:beds.length-1-j]
        const ripple=.57*sin(x*.5+side+u*6)+.36*cos(i*7+u*11)
        const y=T.MathUtils.lerp(bottom,top,u)+ripple*sin(Math.PI*u)
        const face=width*(r-.22*cut*(side===lean?1:.38))+.64*sin(u*16+x*.46+side)
        vertex(x,y,z0+side*face,hex,fracture*(.77+.13*joint+.09*sin(j*6+i)+u*.16))
      }
      if(side===1)vertex(x,top+.72+.44*joint,z0,0xe89c62,1)
      else vertex(x,bottom-.8-.51*joint,z0-.72,0x5e3034,.64)
    }
    if(start===0)return
    for(let j=0;j<stride;j++){
      const a=start-stride+j,b=start-stride+(j+1)%stride
      indices.push(a,a+stride,b,b,a+stride,b+stride)
    }
  }
  sections.forEach((x,i)=>{
    if(i>0 && i<sections.length-1 && (i+d)%3!==0){
      rib(x-.48,i-.1,0)
      rib(x-.21,i,.96)
    }
    rib(x,i+.14,0)
  })
  // Close the buried outer walls so the shoulders survive low-detail terrain.
  const end=positions.length/3-stride
  for(let j=0;j<beds.length-1;j++){
    const k=stride-2-j
    indices.push(j,j+1,k,k,j+1,k-1,end+j,end+k,end+j+1,end+k,end+k-1,end+j+1)
  }
  const top=beds.length,base=stride-1
  indices.push(top-1,top,top+1,base-1,base,0,
    end+top-1,end+top+1,end+top,end+base-1,end,end+base)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// Fit the shadow directly to the two-metre landing grid. The off-axis
// penumbra fades into the ground without using a shadow map.
function shadow(ground,home,d,lean) {
  const geometry=new T.PlaneGeometry(84,52,42,26)
  const p=geometry.attributes.position, colors=[]
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=-p.getY(i)+1
    const h=ground.height(home.x+x,home.z+z-d)
    const axis=lean*(.155*x+1.25*sin(x*.24))
    const delta=abs(z-axis+3)
    const alpha=(1-smoothstep(delta,3,13))*(1-smoothstep(abs(x),31,42))
    p.setXYZ(i,x,h+.035,z)
    colors.push(.068,.018,.045,alpha*(.35+.19*smoothstep(abs(x),12,23)))
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,4))
  return geometry
}

export function createRockArches(parent,ground,home,flightAt) {
  const rock=new T.MeshLambertMaterial({vertexColors:true,flatShading:true})
  const shade=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  const spans=[103,245].map((d,i)=>{
    const lean=i===0?1:-1
    const span=new T.Mesh(bridge(ground,home,flightAt,d,lean),rock)
    span.name='mars-arch-'+d
    span.position.z=-d
    span.add(new T.Mesh(shadow(ground,home,d,lean),shade))
    parent.add(span)
    return span
  })
  return function update(distance,low){
    for(const span of spans){
      const ahead=-span.position.z-distance
      span.visible=ahead> -46&&ahead<(low?208:280)
    }
  }
}
