import * as T from 'three'

const {sin,cos,PI}=Math
function joint(parent,x=0,y=0,z=0){
  const o=new T.Object3D()
  parent.add(o)
  o.position.set(x,y,z)
  return o
}

// Local +X is the direction of growth. A double keel catches light on the
// outer chitin and a twisted elliptical section gives the arms soft valleys.
function sweep(style){
  const points=[],index=[],n=24,m=16
  for(let i=0;i<=n;i++){
    const t=i/n
    const blade=style==='blade', fang=style==='fang', limb=style==='limb'
    const r=blade?(.51+.78*sin(PI*t**.74))*(1-.96*t*t):
      fang?(1-t)**.72+.015:limb?(.92+.08*cos(4*PI*t))*(1-.28*t):.85+.15*sin(t*PI)
    const y=blade?.86*t*t-.12*sin(t*PI):fang?-.55*t*t:limb?.31*sin(t*PI):.24*t*t
    const z=blade?.62*sin(t*PI)-.43*t:fang?.54*t*t:0
    for(let j=0;j<m;j++){
      const a=j*2*PI/m
      const flutes=blade?1+.17*cos(4*a+.38*t):1
      points.push(t,y+cos(a)*r*flutes,z+sin(a)*r*flutes)
      if(i){
        const k=(i-1)*m+j,l=(i-1)*m+(j+1)%m
        index.push(k,l,k+m,l,l+m,k+m)
      }
    }
  }
  const last=n*m
  for(let i=1;i<m-1;i++)index.push(0,i+1,i,last,last+i,last+i+1)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
const blade=sweep('blade'),fang=sweep('fang'),limb=sweep('limb')
const torus=new T.TorusGeometry(1,.053,10,72)
const dark=0x1b0b36,plum=0x48216e,violet=0x8c49c4,lilac=0xce8aee
const gold=0xffbc45,lemon=0xffee96,pink=0xff379c,rose=0xff76c9

export function space(rig){
  const {body,oval,ring,part}=rig
  const core=joint(body), fan=joint(body,0,0,-.09)
  const plates=[],arms=[],jaws=[],orbits=[]
  oval(core,dark,0,0,-.025,.46,.424,.385)
  oval(core,plum,0,.035,-.135,.41,.407,.38)
  // The tilted accretion disc crosses the back of the body. Satellites
  // carry their own molten kernels and travel on two independent planes.
  for(let i=0;i<2;i++){
    const tilt=joint(body,0,0,-.17+i*.06)
    tilt.rotation.x=i?-.95:1.16
    tilt.rotation.z=i?-.27:.18
    tilt.rotation.order='ZXY'
    const spin=joint(tilt), radius=i?.72:.904
    const hoop=ring(spin,i?rose:gold,radius)
    hoop.scale.z*=.68
    if(!i)ring(spin,0xa051ad,radius-.037)
    for(let j=0;j<5;j++){
      const a=j*2*PI/5, r=.028+.014*((j+i)%3)
      const satellite=joint(spin,radius*cos(a),radius*sin(a),0)
      oval(satellite,plum,0,0,0,r*1.2,r*1.1,r)
      oval(satellite,i?pink:lemon,0,0,0,r*1.27,r*.43,r*1.1,true)
    }
    orbits.push({tilt,spin})
  }

  // Eight segmented feeding limbs, with thick fleshy joints, dark plates
  // over the proximal muscle, and rows of fluorescent photophores.
  for(const s of [-1,1])for(let j=0;j<4;j++){
    const spread=[.74,.19,-.3,-.88][j]
    const base=joint(fan,s*.255,spread*.237,-.034)
    if(s<0)base.rotation.y=PI
    const length=[.157,.179,.17,.152][j], chain=[]
    let parent=base
    for(let k=0;k<4;k++){
      const link=joint(parent,k?length:0,0,0)
      const r=[.103,.078,.053,.032][k]
      part(link,limb,k%2?0x652483:0x511468,0,0,0,length,r,r)
      oval(link,k<2?plum:violet,0,0,0,r*1.1,r*1.05,r*1.08)
      oval(link,k===2?gold:pink,.041,-r*.46,s*r*.82,r*.38,r*.23,r*.31,true)
      if(k<2)part(link,blade,k?0xa552b8:violet,-.024,r*.3,s*r*.69,length*1.45,r*.73,r*.5)
      parent=link
      chain.push(link)
    }
    part(parent,fang,lemon,length*.81,0,0,.102,.029,.039,true).rotation.z=.08
    arms.push({s,j,spread,chain})
  }

  // Two counter-rotating layers. Their root gap opens like an iris.
  for(let tier=0;tier<2;tier++){
    const crown=joint(core,0,0,.048+tier*.107)
    const count=tier?10:12
    for(let i=0;i<count;i++){
      const a=2*PI*(i+.5*tier)/count
      const rim=joint(crown)
      rim.rotation.z=a
      const lobe=joint(rim,.266,0,0)
      const len=tier?.226:.295+.075*Math.abs(sin(3*a))
      part(lobe,blade,tier?0x702a93:0x4b236f,0,0,0,len,.137,.139)
      part(lobe,blade,tier?lilac:violet,.018,.026,.088,len*.89,.065,.060)
      part(lobe,blade,tier?pink:gold,.037,.019,.144,len*.71,.012,.011,true)
      if(!tier)oval(lobe,rose,.079,-.067,.106,.027,.018,.021,true)
      plates.push({crown,lobe,a,tier})
    }
  }

  // Swept mandibles on both sides of the lens, with an ivory inner bite.
  for(const s of [-1,1]){
    const jaw=joint(core,s*.228,-.147,.261)
    const hinge=joint(jaw)
    hinge.rotation.z=-PI/2
    if(s<0)hinge.rotation.x=PI
    part(hinge,blade,plum,0,0,0,.366,.092,.101)
    part(hinge,blade,violet,-.012,.032,s*.077,.282,.074,.048)
    part(hinge,fang,gold,.176,.015,s*.074,.246,.054,.064,true).rotation.z=-.18
    for(let k=0;k<3;k++){
      const tooth=part(hinge,fang,0xffd7ac,.092+k*.06,-.03,s*.081,.078+.014*k,.025,.032)
      tooth.rotation.z=-.94
    }
    jaws.push({jaw,s})
  }

  // Central gravitational lens, sunfire iris and vertical eclipse pupil.
  oval(core,0x10081d,0,.028,.292,.323,.305,.139)
  const lens=joint(core,0,.028,.359)
  part(lens,torus,0x290b48,0,0,0,.283,.274,.42)
  ring(lens,pink,.266)
  oval(lens,0xca2266,0,0,.032,.247,.24,.101,true)
  oval(lens,gold,0,0,.067,.194,.207,.091,true)
  const corona=joint(lens,0,0,.115)
  for(let k=0;k<18;k++){
    const a=2*PI*k/18
    oval(corona,k%2?lemon:rose,.183*cos(a),.19*sin(a),0,.043,.009,.012,true).rotation.z=a+.21
  }
  const pupil=oval(lens,0x080516,0,0,.134,.071,.194,.068)
  oval(lens,0xfffbe1,-.058,.086,.198,.026,.035,.012,true)
  oval(lens,0xffbfd6,.047,-.107,.186,.012,.021,.012,true)
  return (t,attack=0)=>{
    const breath=sin(t*1.16)
    core.rotation.z=.035*sin(.61*t)
    core.position.z=.009*breath+attack*.033
    lens.scale.setScalar(1+.027*breath+attack*.086)
    pupil.scale.x=.073-.043*attack+.003*sin(2*t)
    corona.rotation.z=t*.19+attack*.73
    for(const {lobe,crown,a,tier} of plates){
      crown.rotation.z=(tier?-1:1)*(.094*t+.18*attack)
      lobe.rotation.z=(tier?-.32:.22)+.074*sin(t*.92+2*a)
      lobe.rotation.y=.11+.114*sin(t*1.24+a)-attack*(tier?.59:.41)
    }
    for(const {s,j,spread,chain} of arms)for(let k=0;k<chain.length;k++){
      const phase=t*1.32+j*1.58-k*.81+s*.36
      chain[k].rotation.z=(k===0?spread:.055*cos(j*PI))+
        (.15+.093*k)*sin(phase)+attack*(k?.09:.22)*cos(j*PI)
      chain[k].rotation.y=s*(.14*cos(phase*.8)-attack*(.24+.031*k))
    }
    jaws.forEach(({jaw,s})=>jaw.rotation.z=s*(-.23+.047*breath+attack*.55))
    orbits.forEach(({tilt,spin},i)=>{
      tilt.rotation.z=(i?-.28:.18)+.094*sin(.74*t+i)
      spin.rotation.z=(i?-1:1)*(t*(.33+i*.18)+attack*.61)
    })
  }
}
