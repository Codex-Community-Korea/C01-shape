import * as T from 'three'
import {random} from '../planet/terrain.mjs'

// Split a band wherever it traverses a terrain grid edge. The diagonal is
// important on the north slope, where a chord can float above a hollow.
function cut(poly,axis,k,sign) {
  const out=[]
  let a=poly.at(-1)
  for(const b of poly) {
    const da=(axis(a)-k)*sign, db=(axis(b)-k)*sign
    if(da*db<0) {
      const t=da/(da-db)
      out.push(a.map((v,i)=>v+(b[i]-v)*t))
    }
    if(db>=0)out.push(b)
    a=b
  }
  return out
}

const axes=[p=>p[0],p=>p[1],p=>p[0]+p[1]]
const shale=[0x733b39,0x974939,0x542e39,0xb05937,0x603a40]
const silica=[0x92d8d2,0xfbe3b3,0xcaeee0,0x78bac4]
const {sin,cos,PI}=Math

export function createSurfaceDetail(parent,ground,home) {
  const rng=random(ground.seed+0x5069)
  const terrain=parent.getObjectByName('mars-surface-0')?.geometry.parameters
  const step=terrain?terrain.width/terrain.widthSegments:2
  const sample=(x,z)=>ground.height(home.x+x,home.z+z)
  // Use the same triangle and lattice spacing as the flight ribbon.
  function floor(x,z) {
    const a=step*Math.floor(x/step), b=step*Math.floor(z/step)
    const u=(x-a)/step, v=(z-b)/step
    const h=sample(a+step,b), k=sample(a,b+step)
    return u+v<=1 ? sample(a,b)*(1-u-v)+h*u+k*v :
      sample(a+step,b+step)*(u+v-1)+h*(1-v)+k*(1-u)
  }
  const material=new T.MeshLambertMaterial({flatShading:true,vertexColors:true,
    side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
  const color=new T.Color(), sections=[]
  const choose=palette=>palette[Math.floor(rng()*palette.length)]
  for(let n=0;n<6;n++) {
    const near=30+55*n
    const verts=[],colors=[],indices=[]
    function face(poly,tone) {
      const first=verts.length/3
      color.setHex(tone)
      for(const [x,z,h] of poly) {
        verts.push(x,floor(x,z)+h,z)
        colors.push(color.r,color.g,color.b)
      }
      // Near a grid corner two clipped points may round to one GPU vertex.
      const [x,z]=poly[0]
      for(let i=2;i<poly.length;i++) {
        const [ax,az]=poly[i-1], [bx,bz]=poly[i]
        if(Math.abs((ax-x)*(bz-z)-(az-z)*(bx-x))>1e-6)indices.push(first,first+i-1,first+i)
      }
    }
    function band(poly,tone,level=0) {
      if(level===axes.length)return face(poly,tone)
      const axis=axes[level], coords=poly.map(axis)
      const limit=Math.max(...coords)-1e-7
      for(let k=step*(Math.floor(Math.min(...coords)/step)+1);k<limit;k+=step) {
        const part=cut(poly,axis,k,-1)
        if(part.length>=3)band(part,tone,level+1)
        poly=cut(poly,axis,k,1)
      }
      if(poly.length>=3)band(poly,tone,level+1)
    }
    // A buried, asymmetric slab. Small chips trail towards the foot of
    // the slope, leaving the high side dark and the broken rim sunlit.
    function chip(x,z,r,angle,ore=false) {
      if(Math.abs(x)+r>18||z> -30-r||z< -360+r)return
      const dx=cos(angle), dz=sin(angle), h=r*(.35+.42*rng())
      const peak=[x+.22*r*dx,z+.22*r*dz,h]
      const base=[],rim=[]
      const tint=choose(ore?silica:shale)
      for(let i=0;i<5;i++) {
        const a=i*2*PI/5, u=r*cos(a)*(.7+.3*rng()), v=r*sin(a)*.58
        const px=u*dx-v*dz, pz=u*dz+v*dx
        base.push([x+px,z+pz,-.12])
        rim.push([x+px*.71,z+pz*.71,h*(.31+.36*rng())])
      }
      for(let i=0;i<5;i++) {
        const j=(i+1)%5
        face([base[i],base[j],rim[j],rim[i]],i===2?0x492d35:tint)
        face([rim[i],rim[j],peak],i===3?(ore?0xfff7dc:0xe5945d):tint)
      }
    }
    function fracture(x,z,angle,count,r,vein,branch=false) {
      const dx=cos(angle),dz=sin(angle)
      let last
      const ridge=branch ? .016 : .035
      for(let i=0;i<=count;i++) {
        const width=r*(.11+.89*sin(PI*i/count))*(.65+.64*rng())
        const edge=(u,h)=>[x+dz*width*u,z-dx*width*u,h]
        const row=[edge(-1,.008),edge(-.53,ridge),edge(.38,ridge),edge(1,.008)]
        if(last) {
          const seam=vein&&i%7!==0?choose(silica):0x49232a
          const tones=[0x8c4334,seam,vein?0x69444a:0xe8995a]
          for(let j=0;j<3;j++)band([last[j],last[j+1],row[j+1],row[j]],tones[j])
        }
        if(!branch&&i%5===2) {
          const side=rng()<.5?-1:1
          fracture(x,z,angle+side*(.6+.75*rng()),4+Math.floor(4*rng()),r*.39,false,true)
          chip(x+side*dz*width,z-side*dx*width,.24+.42*rng(),angle,vein)
        }
        last=row
        const advance=.68+.66*rng(), shift=(rng()-.5)*(branch ? .76 : 1.2)
        x+=dx*advance+dz*shift
        z+=dz*advance-dx*shift
        if(Math.abs(x)>17.4||z> -31||z< -359)break
      }
    }
    for(let i=0;i<4;i++) {
      const x=(rng()-.5)*19, z=-near-6-11*i-6*rng()
      const angle=(rng()<.5?-.72:.72)+(rng()-.5)*1.1
      const count=10+Math.floor(10*rng())
      fracture(x-cos(angle)*count*.48,z-sin(angle)*count*.48,angle,count,.24+.35*rng(),i===n%4)
    }
    const coarse=indices.length
    for(let i=0;i<14;i++) {
      const x=(rng()-.5)*33,z=-near-2-rng()*51
      const dx=sample(x-1,z)-sample(x+1,z), dz=sample(x,z-1)-sample(x,z+1)
      const angle=Math.atan2(dz,dx), size=.34+.31*rng()+Math.min(.14,Math.hypot(dx,dz)*.2)
      for(let j=0;j<7;j++) {
        const a=angle+(rng()-.5)*1.72, d=j*(.38+.57*rng())
        chip(x+cos(a)*d,z+sin(a)*d,size/(1+.49*j),angle+rng()*1.6)
      }
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(verts,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    const mesh=new T.Mesh(geo,material)
    mesh.name='mars-bedrock-'+n
    parent.add(mesh)
    sections.push({mesh,near,coarse,count:indices.length})
  }
  return function update(distance,low) {
    for(const {mesh,near,coarse,count} of sections) {
      const ahead=near-distance
      mesh.visible=ahead> -95 && ahead<(low?104:155)
      mesh.geometry.setDrawRange(0,ahead>(low?32:85)?coarse:count)
    }
  }
}
