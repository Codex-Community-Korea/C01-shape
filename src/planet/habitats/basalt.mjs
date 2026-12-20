import * as T from 'three'

// Local +Z faces the survey approach. Keep the road west of each formation
// and the footpath east of it clear, including at the narrow end of the arch.
export function basalt({key,group,y,rng}){
  const rock=new T.DodecahedronGeometry(1)
  const prism=new T.CylinderGeometry(1,1,1,6)
  const bevel=new T.CylinderGeometry(.81,1,1,6)
  const quartz=new T.CylinderGeometry(.83,1,1,5)
  const tip=new T.ConeGeometry(.84,1,5)
  const paints=new Map()
  function piece(shape,color,x,h,z,w,height,depth,light=false){
    const k=color+(light?'*':'')
    if(!paints.has(k))paints.set(k,light?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,flatShading:true}))
    const mesh=new T.Mesh(shape,paints.get(k))
    mesh.position.set(x,h,z)
    mesh.scale.set(w,height,depth)
    group.add(mesh)
    return mesh
  }
  function drift(x,z,r,h,color){
    const m=piece(rock,color,x,y(x,z)+h*.21,z,r,h,.85*r)
    m.rotation.set(.08*rng(),rng()*6,.13*rng())
  }
  if(key==='horn'){
    const faces=[0x384058,0x495367,0x35384b,0x474f68,0x303448]
    const tops=[0x8a89a1,0x79778c,0x666c85]
    // The bevelled cap exposes a lighter fracture plane on each hexagon.
    function column(x,z,height,r){
      const top=y(x,z)+height
      const body=faces[Math.floor(rng()*faces.length)]
      const rim=tops[Math.floor(rng()*tops.length)]
      const angle=.045*rng()
      function layer(g,col,at,len,radius,light=false){
        piece(g,col,x,top-at-len*.5,z,radius,len,radius,light).rotation.y=angle
      }
      layer(prism,body,.08,height+.25,r)
      layer(bevel,rim,0,.09,r)
      if(height>.84){
        const ledge=.28+rng()*.32
        layer(prism,0x222639,ledge,.08,r*1.016)
        layer(prism,rim,ledge+.076,.028,r*1.025)
        if(rng()<.36)layer(prism,0xffbd59,ledge+.038,.023,r*1.028,true)
      }
    }
    // The rover travels 4.45 m west of this habitat. Split the column
    // field across the first lava echo at (0,-6), leaving a western entry.
    const rows=[-9.75,-9.11,-8.47,-4.11,-3.47]
    for(let j=0;j<rows.length;j++)for(let i=0;i<5;i++){
      const x=-1.72+.74*i+(j%2)*.37,z=rows[j]
      const wave=.62+.27*Math.cos(1.76*i+.55*j)+.26*rng()
      const height=.15+(.5+3.08*(1-j/4))*wave
      column(x,z,height,.414+.022*rng())
    }
    for(let j=0;j<6;j++){
      const x=2.08+.12*Math.sin(j),z=-7.61+j*.62
      column(x,z,.36+rng()*.94,.32+rng()*.12)
      drift(x-.42,z,.22,.17,0x565267)
    }
    for(let i=0;i<17;i++){
      const x=rng()*3.45-1.75,z=-2.94-rng()*.53
      column(x,z,.07+rng()*.23,.1+rng()*.17)
    }
    return
  }

  // Two offset ribs form a deep entrance. Shorter keystones break up the
  // skyline while leaving the animal silhouetted in the indigo recess.
  const wall=[0x211c37,0x282344,0x353058,0x3e315f,0x413264]
  const center=-1.45
  for(let i=0;i<2;i++){
    const z=-4.09-i*1.62
    for(const side of [-1,1]){
      for(let j=0;j<3;j++){
        const x=center+side*(1.97+.05*rng())
        const m=piece(rock,wall[i+j],x,y(x,z)+j*.78+.31,z,.73,.97,1.33)
        m.rotation.z=side*(.1*j-.12)
      }
    }
    for(let j=1;j<=9;j++){
      const a=j*Math.PI/10
      const x=center+1.95*Math.cos(a)
      const h=y(x,z)+1.96+1.55*Math.sin(a)+.18*rng()-.32*i
      const m=piece(rock,wall[(i+j)%5],x,h,z,.69,.68+.25*rng(),1.43)
      m.rotation.z=a-Math.PI/2
      if(j>2&&j<8){
        const len=.22+.68*rng()
        piece(tip,wall[i],x,h-.48-len*.5,z+.65,.25,len,.32).rotation.x=Math.PI
      }
    }
  }
  for(let i=0;i<6;i++){
    const x=-3.45+i*.80,z=-6.97+.37*rng()
    piece(rock,0x18132f,x,y(x,z)+1.4,z,.89,2.47,1.34)
  }

  function crystal(x,z,h,angle,blue){
    const base=y(x,z)-.045
    const width=.04+.105*h
    function section(g,c,from,to,r,lit){
      const t=h*(from+to)*.5
      const m=piece(g,c,x-Math.sin(angle)*t,base+Math.cos(angle)*t,z,r,h*(to-from),r,lit)
      m.rotation.z=angle
    }
    section(quartz,blue?0x399bbc:0x8858cc,0,.78,width,false)
    section(quartz,blue?0x72ffff:0xcf8dff,.58,.608,width*.92,true)
    section(tip,blue?0x72e9ff:0xc486ff,.77,1,width,true)
  }
  for(const [x,z,h] of [[-3.45,-2.99,1.83],[.57,-3.14,1.58],[-2.53,-5.24,1.32],[-.08,-5.68,1.78],[-3.32,-1.2,.76]]){
    drift(x,z,.48,.26,0x4e3b71)
    crystal(x,z,h,.055,true)
    for(const side of [-1,1]){
      crystal(x+side*.18,z+.15,h*(.54+.26*rng()),-side*.26,false)
      crystal(x+side*.13,z+.26,h*.38,-side*.51,side<0)
    }
  }
  for(let i=0;i<24;i++){
    const x=-3.62+rng()*4.58,z=-2.79-rng()*.75
    drift(x,z,.065+.13*rng(),.06+.09*rng(),wall[i%5])
  }
}
