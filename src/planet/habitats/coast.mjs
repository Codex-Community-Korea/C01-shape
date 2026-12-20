import * as T from 'three'

const {cos,sin,PI}=Math
const v=(...p)=>new T.Vector3(...p)

// Geometry lives in anchor-local coordinates. The field renderer batches the
// static parts after placement. Keep the eastern approach and rover lane open.
export function coast({key,group,y,rng}){
  const paints=new Map()
  const pebble=new T.IcosahedronGeometry(1)
  function mesh(geometry,color,x,h,z,w=1,t=1,d=1,glow=false){
    const id=color+(glow?'g':'s')
    if(!paints.has(id))paints.set(id,glow
      ?new T.MeshBasicMaterial({color})
      :new T.MeshStandardMaterial({color,flatShading:true}))
    const p=new T.Mesh(geometry,paints.get(id))
    p.position.set(x,h,z)
    p.scale.set(w,t,d)
    group.add(p)
    return p
  }
  if(key==='frost'){
    // Each slab is cut from one skewed prism. The ice, vein and snowcap share
    // a fracture plane so the strata line up along all six sides.
    function slab(x,z,w,h,lean){
      const base=y(x,z),dz=(rng()-.5)*.34
      const cut=(rng()-.5)*.54
      const phase=rng()*PI
      function band(a,b,color,glow=false){
        const geo=new T.CylinderGeometry(1,1,1,6)
        const pos=geo.attributes.position
        for(let i=0;i<pos.count;i++){
          const f=pos.getY(i)>0?b:a
          const r=(1-.36*f)*w
          const X=pos.getX(i),Z=pos.getZ(i)
          const u=r*(X*cos(phase)-Z*sin(phase))
          const q=r*(X*sin(phase)+Z*cos(phase))
          pos.setXYZ(i,u+lean*f,(h+cut*u-.16*q)*f,q*.82+dz*f)
        }
        geo.computeVertexNormals()
        mesh(geo,color,x,base,z,1,1,1,glow)
      }
      band(-.23,.57,0x26789d)
      band(.57,.596,0x7ef3f9,true)
      band(.596,.94,0x55cbe9)
      band(.94,1,0xe3fbff)
    }
    for(const p of [[-3,-5.7,.92,3.1,-.48],[-1.75,-6.35,1.15,4.04,-.53],
      [-.3,-5.8,.94,2.83,.23],[.65,-5.16,.55,1.34,.2],
      [-1.1,-4.95,.87,2.1,.25],[-2.32,-4.52,.76,1.4,-.38],
      [-3.35,-3.86,.55,1.72,-.26],[-3.22,-2.4,.43,.97,-.29]])slab(...p)
    for(let i=0;i<18;i++){
      const x=-3.62+rng()*4.54,z=-4.3+rng()*.96
      const w=.22+rng()*.49
      mesh(pebble,i%3?0xd3f5fd:0x87d3ea,x,y(x,z),z,w,w*.49,w*.81)
    }
    for(const [x,z] of [[-3,-1.1],[-3.52,.28],[.38,-3.36],[.56,-7.46]]){
      slab(x,z,.24,.58,-.14)
      slab(x+.22,z-.12,.18,.35,.13)
      slab(x+.15,z+.15,.12,.22,-.05)
    }
    return
  }

  const up=v(0,1,0)
  const twig=new T.CylinderGeometry(.68,1,1,5,1,true)
  function fan(x,z,height,tilt,stem,mid,tips){
    const origin=y(x,z)+height*.1
    const point=(a,b,c)=>v(x+height*(a*cos(tilt)+c*sin(tilt)),origin+b*height,
      z+height*(c*cos(tilt)-a*sin(tilt)))
    mesh(pebble,0x226173,x,y(x,z),z,height*.36,height*.18,height*.31)
    function branch(base,angle,length,radius,depth){
      const bend=angle+(rng()-.5)*.21
      const end=base.clone().add(v(sin(bend)*length,cos(bend)*length,(rng()-.5)*length*.48))
      const a=point(...base),b=point(...end)
      const c=a.clone().lerp(b,.5)
      const r=height*radius
      mesh(twig,depth>2?stem:mid,...c,r,a.distanceTo(b)*1.12,r)
        .quaternion.setFromUnitVectors(up,b.sub(a).normalize())
      mesh(pebble,depth?mid:tips,...point(...end),r,r*1.3,r,!depth)
      if(!depth)return
      for(const side of [-1,1]){
        const newAngle=bend*.63+side*(.45+rng()*.35)
        branch(end,newAngle,length*(.67+rng()*.12),radius*.73,depth-1)
      }
    }
    branch(v(0,-.09,0),0,.32,.052,4)
  }
  fan(-2.42,-5.5,2.85,-.12,0xb23055,0xff6367,0xffca80)
  fan(-.58,-6.35,2.24,.38,0xcb5e30,0xff9b47,0xffedac)
  fan(-3.38,-2.84,1.36,.56,0x753686,0xd964bb,0xffb3d9)
  fan(.38,-4.08,1.14,-.61,0x116479,0x23beb9,0x9bfff1)
  // Porous sponge colonies. Recessed dark openings sit below a luminous lip.
  const barrel=new T.CylinderGeometry(.93,1,1,8)
  const rim=new T.TorusGeometry(1,.16,4,8)
  for(const [x,z] of [[-1.55,-4.4],[-3.28,-1.78],[.15,-5.06],[-3.4,-6.37]]){
    for(let i=0;i<4;i++){
      const a=i*2.4,u=x+.23*cos(a),q=z+.22*sin(a)
      const h=.28+.6*rng(),r=.105+.08*rng(),base=y(u,q)
      mesh(barrel,0x2c91ae,u,base+h*.41,q,r,h,r)
      mesh(barrel,0x103756,u,base+h*.91,q,r*.77,.012,r*.77)
      mesh(rim,0x85fbde,u,base+h*.93,q,r*.91,r*.91,r*.91,true).rotation.x=-PI/2
    }
  }
  // Scallop shells are fans of overlapping ribs with a common hinge.
  for(const [x,z] of [[-2.94,-.64],[-3.38,.23],[-1.52,-2.98],[.78,-3.11]]){
    const angle=rng()*PI
    for(let i=-3;i<=3;i++){
      const a=angle+i*.27
      mesh(pebble,i%2?0xffc897:0xffeee1,x+.17*sin(a),y(x,z)+.043,z+.17*cos(a),
        .082,.087,.25-.009*Math.abs(i)).rotation.y=a
    }
  }
}
