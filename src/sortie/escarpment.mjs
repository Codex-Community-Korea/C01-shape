import * as T from 'three'
import { createGeology } from '../planet/geology.mjs'
import { random } from '../planet/terrain.mjs'

// Centre, northing, lateral and longitudinal radii, relief, upper plateau ratio.
// The wide breaks between the formations expose the actual landing terrain.
const sites=[
  [-28, 45, 8, 9, 8,.63], [ 36, 54,12,14,10,.56],
  [-46, 76,12,18,14,.66], [-23, 80, 4, 6,12,.13],
  [ 29, 96,10,15,13,.52], [ 48,106,10,12,17,.22],
  [-33,121,14,16,19,.64], [ 24,137, 5, 8,17,.12],
  [ 44,149,14,18,22,.54], [-41,169,15,18,24,.73],
  [-25,174, 6, 8,20,.18], [ 35,190,15,16,21,.68],
  [ 23,201, 4, 5,15,.08], [-30,223,11,16,25,.48],
  [ 48,238,11,20,27,.61], [ 26,249, 7, 9,22,.15],
  [-44,263,14,15,21,.73], [-23,279, 4, 6,18,.11],
  [ 33,295,14,16,26,.57], [-35,309,15,19,28,.59],
  [ 46,329,13,15,23,.45], [ 25,339, 6, 9,18,.18],
  [-27,343, 8, 7,14,.39]
]
const {sin,cos,abs,min,max,PI}=Math
const {lerp}=T.MathUtils

// A resistant shelf projects past a recessed, darker bedding plane. Vary the
// spacing and throw per formation rather than stacking identical cylinders.
function profile(rng,h,top){
  const rings=[[0,1,0x743939],[.14,.89,0xa65338]]
  if(h<5)return [rings[0],[.56,.77,0xa25b45],[1,top,0xd98b59]]
  const count=h<13?2:h<21?3:4
  for(let j=0;j<count;j++){
    const y=.19+(.52*j+.18*rng())/count+.13
    const w=lerp(.89,top,y*y)
    const inset=.04+.055*rng()
    rings.push([y-.04,w, j%2?0xbd6443:0x98503b,true],
      [y,w-inset,0x64333a],[y+.018,w+.02,0xe39a63],
      [y+.052,w-.035, j%2?0xb35336:0xb86943,true])
  }
  if(top>.3)rings.push([.84,top+.07,0x9c4b38,true],[.88,top-.025,0x713836],
    [.905,top+.032,0xd8834a],[.96,top+.018,0xbc6843,true])
  else rings.push([.81,top+.21,0xa95c43,true],[.9,top+.13,0xc37549])
  rings.push([1,top,0xeaa36d])
  return rings
}

export function createEscarpment(parent,ground,home){
  const geology=createGeology(ground)
  const height=(x,z)=>ground.height(home.x+x,home.z+z)
  const material=new T.MeshLambertMaterial({vertexColors:true,flatShading:true})
  const color=new T.Color()
  const sections=[]
  for(let section=0;section<5;section++){
    const positions=[],colors=[],indices=[],simplified=[]
    const rng=random((ground.seed??1220)+section*829+1197)
    const start=35+section*64
    const group=sites.filter(site=>site[1]>=start&&site[1]<start+64)
    function vertex(x,y,z,hex,shade,slope){
      const i=positions.length/3
      positions.push(x,y,z)
      color.setHex(hex)
      geology.tint(color,home.x+x,home.z+z,y,slope)
      color.multiplyScalar(shade)
      colors.push(color.r,color.g,color.b)
      return i
    }

    function stack(cx,d,rx,rz,h,top){
      // A narrow pair of creases runs up each face. Their neighbouring ribs
      // retain the same outline from bed to bed even where the face retreats.
      const tiny=h<5
      const n=tiny?6:top<.3?10:16
      const phase=rng()*PI*2, tilt=(rng()-.5)*.12
      const lean=(rng()-.5)*(top<.3?.65:.2)
      const base=height(cx,-d)
      const columns=[]
      for(let k=0;k<n;k++){
        const a=phase+(k+.34*rng())*2*PI/n
        const fissure=!tiny&&k%5===1
        const r=fissure?.59+.13*rng():.81+.19*rng()
        columns.push({u:r*cos(a),v:r*sin(a),shade:fissure?.57:.89+.17*rng(),
          rib:(rng()-.5)*.11,peak:(rng()-.5)*(top<.3?.12:.048)})
      }
      // Keep the seam shadows and lips on small devices. The intermediate
      // bevels and loose stones are not needed to identify the formation.
      const outline=columns.map((_,i)=>i)
      const sparse=outline.filter(i=>i%2===0||i%5===1)
      function join(buffer,lower,upper,edge){
        for(let j=0;j<edge.length;j++){
          const k=edge[j],next=edge[(j+1)%edge.length]
          buffer.push(lower+k,upper+k,lower+next,lower+next,upper+k,upper+next)
        }
      }
      let previous=-1,coarseRow=-1
      for(const [t,width,pigment,bevel] of profile(rng,h,top)){
        const row=positions.length/3
        for(const p of columns){
          const radius=width*(1+p.rib*sin(5*t+phase))
          const x=cx+rx*(p.u*radius+t*lean)
          const z=-d+rz*(p.v*radius+.073*sin(phase+3*t)*t)
          const fold=.23*sin(.34*x-.51*z)+.105*sin(1.24*x+.92*z)
          const y=t===0?min(base,height(x,z))-1.8:
            base+h*(t+p.peak*t*t)+tilt*(z+d)+fold
          vertex(x,y,z,pigment,p.shade*(.79+.24*t),t===1?.16:.86)
        }
        if(previous>=0)join(indices,previous,row,outline)
        if(!tiny&&!bevel){
          if(coarseRow>=0)join(simplified,coarseRow,row,sparse)
          coarseRow=row
        }
        previous=row
      }
      const centre=vertex(cx+rx*lean,base+h*1.013,-d,0xe39b60,1,.12)
      for(let k=0;k<n;k++)indices.push(centre,previous+(k+1)%n,previous+k)
      if(!tiny)for(let i=0;i<sparse.length;i++)
        simplified.push(centre,previous+sparse[(i+1)%sparse.length],previous+sparse[i])
    }

    // Include the full footprint in culling. Limit the source radii, including
    // wind lean and rib displacement, so no vertex can enter the firing lane.
    function place(x,d,rx,rz,h,top){
      rx=min(rx,(abs(x)-18.15)/1.15,(60-abs(x))/1.15)
      rz=min(rz,(d-35)/1.13,(350-d)/1.13)
      if(rx>.33&&rz>.33)stack(x,d,rx,rz,h,top)
    }
    for(const site of group){
      place(...site)
      const [x,d,rx,rz,h,top]=site
      const side=Math.sign(x)
      if(top<.3){
        place(x+side*rx*.75,d+rz*.34,rx*.64,rz*.58,h*.75,.17)
      }else{
        const near=side*max(21,abs(x)-rx*.69)
        place(near,d-rz*.43,rx*.48,rz*.64,h*(.38+rng()*.3),.55)
        place(x+side*rx*.31,d+rz*.73,rx*.61,rz*.5,h*.54,.39)
      }
    }
    const coarse=indices.length
    for(const [x,d,rx,rz,h] of group){
      for(let j=0;j<7;j++){
        const size=(.65+rng()*1.68)*min(1,h/12)
        const foot=Math.sign(x)*max(19.4,abs(x)-rx*(.65+.46*rng()))
        place(foot,d+(rng()-.5)*rz*2.5,size,size*1.5,size*(.67+rng()),.46)
      }
    }
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geometry.setIndex(indices.concat(simplified))
    geometry.setDrawRange(0,indices.length)
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    const mesh=new T.Mesh(geometry,material)
    mesh.name='mars-escarpment-'+section
    parent.add(mesh)
    sections.push({mesh,coarse,full:indices.length,reduced:simplified.length,
      near:-geometry.boundingBox.max.z,far:-geometry.boundingBox.min.z})
  }
  return function update(distance,low){
    for(const {mesh,coarse,full,reduced,near,far} of sections){
      const ahead=near-distance
      mesh.visible=far>=distance-24&&ahead<(low?168:212)
      if(mesh.visible)mesh.geometry.setDrawRange(low?full:0,low?reduced:ahead>86?coarse:full)
    }
  }
}
