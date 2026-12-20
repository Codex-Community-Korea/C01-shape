import * as T from 'three'

const {sin,cos,PI}=Math
const ring=(n,fn)=>Array.from({length:n},(_,i)=>fn(i*2*PI/n,i))

// Build continuous profiles. Each adjacent pair of rings shares the same seam,
// including the narrow ribbons of exposed magma along the volcano's flank.
export function desert({key,group,y,rng}){
  const faces=new Map()
  function band(a,b,color,hot=false){
    const id=hot?-color:color
    if(!faces.has(id))faces.set(id,[])
    const p=faces.get(id)
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length
      p.push(...a[i],...b[i],...a[j])
      if(b[i]!==b[j])p.push(...a[j],...b[i],...b[j])
    }
  }
  function cap(a,p,c,hot=false){band(a,a.map(()=>p),c,hot)}
  function bluff(x,z,w,h,d,layers){
    const phase=rng()*2, base=y(x,z)
    const outline=ring(9,a=>{
      const r=.84+.16*rng()
      return [cos(a+phase)*r,sin(a+phase)*r]
    })
    let prev
    for(const [level,radius,color] of layers){
      const next=outline.map(([u,v])=>[
        x+w*(u*radius+.1*level),base+level*h+u*h*.044+v*.042,z+v*d*radius
      ])
      if(prev)band(prev,next,color)
      prev=next
    }
    cap(prev,[x+.1*w,base+h*layers.at(-1)[0],z],layers.at(-1)[2])
  }
  function chip(x,z,r,c){
    bluff(x,z,r,r*.72,r*.84,[[-.9,1],[.53,.89,c],[.9,.53,c]])
  }
  if(key==='red'){
    const beds=[[-.33,1],[.23,.82,0x762938],[.27,.77,0xe67842],
      [.52,.73,0xbb3e29],[.56,.79,0x963226],[.62,.76,0xf58c52],
      [.83,.67,0xb03c31],[.87,.71,0x7d2928],[.94,.72,0xd65333],[1,.61,0xff9965]]
    bluff(3.52,-6.1,2.7,3.85,1.55,beds)
    bluff(.88,-5.22,1.52,2.31,1.16,beds)
    bluff(5.84,-4.21,1.32,1.1,1.04,beds)
    bluff(2.22,-4.08,1.1,.73,.68,beds)
    bluff(-5.76,-3.6,1.23,1.49,1.12,beds)
    // Succulent rosettes rooted along cracks between shelves.
    for(const [x,z,h] of [[.08,-3.41,.6],[4.11,-3.13,.82],[4.65,-2.81,.4],
      [2.82,-1.65,.44],[-4.92,-2.77,.66],[-5.54,-2.24,.47]]){
      const base=y(x,z)-.05
      for(let i=0;i<10;i++){
        const a=i*2.4, u=cos(a), v=sin(a), height=h*(1.24-i*.078), lean=h*(.11+i*.068)
        const cross=(f,w)=>ring(5,t=>[x+u*lean*f+v*w*cos(t),base+height*f-w*sin(t)*.46,
          z+v*lean*f-u*w*cos(t)])
        const stalk=cross(.64,h*.17)
        band(cross(0,h*.054),stalk,i%2?0x086668:0x127268)
        cap(stalk,[x+u*lean,base+height,z+v*lean],i%2?0x49cda7:0x75e9bc)
      }
    }
  }else if(key==='sand'){
    // Loft a fluted, wind-carved bridge around an open passage.
    const x=-2.44,z=-5.2
    let prior
    for(let j=0;j<=22;j++){
      const t=j*PI/22
      const next=ring(12,a=>{
        const k=(.63+.14*cos(4*t)+.08*sin(7*t))*(1+.09*cos(3*a+t))
        return [x-(2.52+k*cos(a))*cos(t)+.32*sin(2*t),
          -.39+(3.93+k*cos(a))*sin(t),z+.73*cos(t)-sin(a)*k*1.38]
      })
      if(prior)band(prior,next,[0xc77437,0xefab58,0xe59a4b,0xffc977,0xd98b47][Math.floor(Math.abs(j-11.5)*.6)%5])
      prior=next
    }
    for(const [u,v,r,h] of [[-5,-4.47,1.1,1.48],[.1,-5.9,1.23,1.31],[-6.15,-5.82,.88,2.48]]){
      bluff(u,v,r,h,r*.9,[[-.6,1],[.42,.84,0xad5e37],[.55,.78,0xf8bf67],
        [.89,.64,0xdd8748],[1,.58,0xf4b567]])
    }
    for(const [u,v,w,h] of [[-4.97,-3.83,2.38,.65],[-3.17,-4.61,2.26,.42],[-.21,-4.94,1.56,.63],[-5.75,-2.23,1.68,.39]]){
      const center=y(u,v)
      const skirt=ring(18,t=>[u+cos(t)*w,center-.21,v+sin(t)*.93])
      const crest=ring(18,t=>[u+cos(t)*w*.72,center+h*(.42+.51*Math.abs(sin(t))),v-.21+sin(t)*.23+.23*cos(t*2)])
      band(skirt,crest,0xe29743)
      cap(crest,[u,center+h*1.06,v-.44],0xffd681)
    }
  }else if(key==='coal'){
    const x=-1.89,z=-5.73,base=y(x,z)
    const profile=ring(32,(t,i)=>[t,.85+.15*rng(),.21*rng(),[2,5,6,11,15,21,26,30].includes(i)])
    let prior
    for(const [height,radius,color,hot] of [[-.38,1,0],[.61,.84,0x281e31],[1.56,.57,0x40304a],
      [2.12,.47,0x302333],[3.04,.39,0x5b3040],[3.28,.43,0x8a3634],
      [3.49,.4,0xff5314,true],[3.41,.32,0xffcf53,true],[3.16,.28,0xf93a0c,true]]){
      const next=profile.map(([a,r,k])=>{
        const t=a+.095*sin(height*2+a*3)
        return [x+3.24*r*radius*cos(t),base+height+k,z+2.39*r*radius*sin(t)]
      })
      if(prior){
        for(let j=0;j<profile.length;j++){
          const m=(j+1)%profile.length
          const lava=profile[j][3]&&!hot
          const id=hot?-color:lava?-(j%2?0xff4911:0xff9a18):color
          if(!faces.has(id))faces.set(id,[])
          faces.get(id).push(...prior[j],...next[j],...prior[m],...prior[m],...next[j],...next[m])
        }
      }
      prior=next
    }
    cap(prior,[x,base+3.2,z],0xffb023,true)
    for(const [u,v,r,h] of [[-4.45,-4.4,1.09,1.23],[-5.12,-3.77,.85,.84],[.64,-4.16,.7,1.47],[-3.25,-3.47,.86,.8]]){
      bluff(u,v,r,h,r*.83,[[-.35,1],[.45,.77,0x2b2537],[.92,.65,0x4c2633],[1,.58,0xa53826]])
    }
  }
  for(let i=0;i<55;i++){
    const x=rng()*12-6,z=-rng()*5.5
    if(Math.hypot(x,z)<2.86||(key==='red'?x>-4.4&&x<-.7:x>1.22&&x<5.3))continue
    const colors=key==='red'?[0x903221,0xde603c]:key==='sand'?[0xe7904a,0xf9c461]:[0x342437,0x96302b]
    chip(x,z,.08+rng()**2*.26,colors[i%2])
  }
  for(const [id,points] of faces){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
    geo.computeVertexNormals()
    const mat=id<0?new T.MeshBasicMaterial({color:-id}):new T.MeshStandardMaterial({color:id,flatShading:true})
    group.add(new T.Mesh(geo,mat))
  }
}
