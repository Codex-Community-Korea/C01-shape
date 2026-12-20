// The economy owns the permanent record. Rebuild the small set of disturbed
// metre vertices from its deposit IDs, never from player or pointer positions.
const pigments={
  ice:[.028,.12,.19],quartz:[.24,.105,.28],iron:[.235,.058,.026],
  titanium:[.095,.14,.19],aurorite:[.115,.033,.22],iridium:[.09,.033,.065],
  dust:[.16,.055,.031]
}
const radius=2.5

export function createExcavation(base,deposits,protectedPoints=[]){
  const span=base.size
  if(span!==1536)return {ground:base,update:()=>false}
  const wrap=v=>v-span*Math.floor(v/span)
  const delta=v=>v-span*Math.round(v/span)
  const key=(x,z)=>wrap(x)+span*wrap(z)
  // Leave a metre outside the old square for its slope samples. Instrument
  // stations stay level. A mine step itself must still expose the cut ice.
  const stations=[...(base.districts??[]),...protectedPoints.filter(p=>p.action!=='mine')]
  function reserved(x,z){
    if(Math.max(Math.abs(delta(x-144)),Math.abs(delta(z-144)))<=145)return true
    return stations.some(p=>delta(x-p.x)**2+delta(z-p.z)**2<=6**2)
  }
  const sites=[]
  for(const ore of deposits){
    const {id,x,z,kind}=ore
    if(!Object.hasOwn(pigments,kind)||!Number.isFinite(x)||!Number.isFinite(z)||
      x<0||z<0||x>=span||z>=span||reserved(x,z))continue
    sites.push({id,x,z,pigment:pigments[kind],mined:false,revision:0})
  }

  const vertices=new Map(),cells=new Map()
  let revision=0
  function cut(site){
    for(let z=Math.ceil(site.z-radius);z<=site.z+radius;z++){
      for(let x=Math.ceil(site.x-radius);x<=site.x+radius;x++){
        const r2=((x-site.x)**2+(z-site.z)**2)/(radius*radius)
        if(r2>=1||reserved(x,z))continue
        const index=key(x,z),weight=(1-r2)**2
        // Overlapping drill strokes share a floor. A 19 cm maximum cut
        // stays within the pilot's normal step and ground contact limits.
        if((vertices.get(index)?.weight??0)>=weight)continue
        const y=Math.fround(base.height(x,z)-.19*weight)
        vertices.set(index,{x,z,y,weight,pigment:site.pigment})
      }
    }
  }

  const vertex=(x,z)=>vertices.get(key(x,z))?.y??base.height(x,z)
  function rebuild(){
    vertices.clear()
    cells.clear()
    for(const site of sites)if(site.mined)cut(site)
    // Cache only triangles which share a modified corner. Neighbouring
    // pages and the opposite edge both see the same canonical vertex.
    for(const {x,z} of vertices.values()){
      for(let j=z-1;j<=z;j++)for(let i=x-1;i<=x;i++){
        const index=key(i,j)
        if(cells.has(index))continue
        cells.set(index,[vertex(i,j),vertex(i+1,j),vertex(i,j+1),vertex(i+1,j+1)])
      }
    }
  }

  function height(x,z){
    if(!cells.size)return base.height(x,z)
    const i=Math.floor(x),j=Math.floor(z)
    const c=cells.get(key(i,j))
    if(!c)return base.height(x,z)
    const u=x-i,v=z-j
    return u+v<=1?c[0]*(1-u-v)+c[1]*u+c[2]*v:c[3]*(u+v-1)+c[1]*(1-v)+c[2]*(1-u)
  }
  function slope(x,z){
    if(!cells.size)return base.slope(x,z)
    return Math.hypot(height(x+.5,z)-height(x-.5,z),height(x,z+.5)-height(x,z-.5))
  }
  // Apply after the regional colours so polar snow does not cover fresh ice.
  function tint(color,x,z){
    if(!vertices.size)return color
    const v=vertices.get(key(x,z))
    if(!v)return color
    const amount=.9*Math.sqrt(v.weight)
    color.r+=(v.pigment[0]-color.r)*amount
    color.g+=(v.pigment[1]-color.g)*amount
    color.b+=(v.pigment[2]-color.b)*amount
    return color
  }
  // The margin includes slope probes and the cliff sampler for loose rocks.
  // Keep removal revisions so a reset repaints already resident tiles too.
  function tileRevision(x,z,width){
    let latest=0
    const limit=width/2+9
    for(const site of sites){
      if(site.revision>latest&&Math.abs(delta(x+width/2-site.x))<=limit&&
        Math.abs(delta(z+width/2-site.z))<=limit)latest=site.revision
    }
    return latest
  }
  function update(depleted=[]){
    if(!Array.isArray(depleted))return false
    let changed=false
    for(const site of sites){
      const mined=depleted.includes(site.id)
      if(site.mined===mined)continue
      site.mined=mined
      site.revision=revision+1
      changed=true
    }
    if(!changed)return false
    rebuild()
    revision++
    return true
  }
  const excavation={tint,tileRevision,get revision(){return revision}}
  return {ground:{...base,height,slope,excavation},update}
}
