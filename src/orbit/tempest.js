import * as T from 'three'

const {sin,cos,PI}=Math
const sides=[-1,1]
const night=0x0d1646,ink=0x060d2e,deep=0x152c75,azure=0x2764cf,
  cobalt=0x2346ac,steel=0x72aeed,frost=0xd6f8ff,gold=0xffb637,
  amber=0xba621b,light=0x44edff,arc=0xb4ffff
function joint(parent,x=0,y=0,z=0){
  const node=new T.Object3D()
  node.position.set(x,y,z)
  parent.add(node)
  return node
}

// Build closed, chamfered sections. Keep the reflected wing's triangles
// outward-facing without negative instance scales.
function loft(rows,flip=false){
  const p=[],indices=[],n=rows[0].length
  function tri(a,b,c){if(flip)indices.push(a,c,b);else indices.push(a,b,c)}
  for(let i=0;i<rows.length;i++)for(let k=0;k<n;k++){
    p.push(...rows[i][k])
    if(i===0)continue
    const a=(i-1)*n+k,b=(i-1)*n+(k+1)%n
    tri(a,b,b+n);tri(a,b+n,a+n)
  }
  const end=(rows.length-1)*n
  for(let i=1;i<n-1;i++){
    tri(0,i+1,i)
    tri(end,end+i,end+i+1)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setIndex(indices);geo.computeVertexNormals()
  return geo
}
function skull(rows){
  return loft(rows.map(([z,r,top,base])=>{
    const d=top-base
    return [[r,top-.35*d,z],[r*.49,top,z],[-r*.49,top,z],[-r,top-.35*d,z],
      [-.85*r,base+.18*d,z],[-.48*r,base,z],[.48*r,base,z],[.85*r,base+.18*d,z]]
  }))
}
const skullGeo=skull([[-.15,.051,.06,-.03],[-.07,.15,.122,-.044],[.04,.138,.085,-.055],
  [.114,.087,.048,-.052],[.206,.073,.043,-.061],[.231,.047,.009,-.047]])
const mandible=skull([[-.028,.085,.006,-.047],[.104,.083,.002,-.038],
  [.197,.063,.009,-.036],[.232,.036,.029,-.012]])
const spike=new T.ConeGeometry(1,1,6).translate(0,.5,0)
const plate=new T.IcosahedronGeometry(1,0)
const shaft=new T.CylinderGeometry(.82,1,1,6)
const up=new T.Vector3(0,1,0),delta=new T.Vector3()

// A swept knuckle, a concave sail and three hooked trailing vanes. Every wing
// shares the same inlaid lightning path, raised just above its cambered skin.
const profile=[
  [0,.067,-.071],[.16,.145,-.103],[.30,.208,-.127],[.37,.222,-.196],
  [.409,.214,-.087],[.53,.189,-.072],[.614,.188,-.129],[.653,.191,-.026],
  [.752,.209,-.011],[.807,.23,-.044],[.83,.241,.069],[.91,.287,.176],[1,.361,.358]
]
const bolt=[[.044,.021],[.318,.157],[.268,.045],[.57,.14],[.509,.055],[.793,.166],[.764,.096],[.955,.292]]
function blade(s,rows){
  return loft(rows.map(([u,hi,lo,z,depth])=>{
    const mid=.5*(hi+lo),x=s*u
    return [[x,hi,z],[x,mid,z+depth],[x,lo,z],[x,mid,z-depth]]
  }),s<0)
}
const wings=sides.map(s=>({
  hide:blade(s,profile.map(([u,y,b])=>[u,y,b,-.385*u*u,.052*(1-u)+.002])),
  trim:blade(s,profile.map(([u,y])=>[u,y+.012*(1-u),y-.039*(1-u)-.003,-.385*u*u+.012,.036*(1-u)+.004])),
  trace:blade(s,bolt.map(([u,y],i)=>[u,y+.011,y-(i===bolt.length-1?.002:.011),-.385*u*u+.064*(1-u)+.009,.008])),
}))

export function sky(rig){
  const {body,part,oval}=rig
  const mantle=joint(body),neck=joint(mantle,0,.033,.085)
  const head=joint(neck,0,.032,.158),jaw=joint(head,0,-.052,-.005)
  const fans=[],tail=[],eyes=[],talons=[]
  const gem=(p,c,x,y,z,w,h,d,lit=false)=>part(p,plate,c,x,y,z,w,h,d,lit)
  const point=(p,c,x,y,z,r,len,rx,rz,lit=false)=>{
    const o=part(p,spike,c,x,y,z,r,len,r*.85,lit)
    o.rotation.set(rx,0,rz,'ZXY')
    return o
  }
  const rod=(p,c,r,lit=false)=>part(p,shaft,c,0,0,0,r,1,r,lit)
  function span(o,a,b){
    delta.subVectors(b,a)
    o.scale.y=delta.length()
    o.position.lerpVectors(a,b,.5)
    o.quaternion.setFromUnitVectors(up,delta.normalize())
  }

  // Overlapping scales protect the deep chest; the throat lights up before a bite.
  oval(mantle,night,0,-.018,-.072,.165,.177,.318)
  oval(neck,cobalt,0,.006,.083,.118,.113,.18)
  for(let j=0;j<4;j++){
    const z=.118-.11*j
    gem(mantle,j%2?steel:azure,0,-.119+.009*j,z,.135-.012*j,.093,.111).rotation.x=-.32
    point(mantle,j===0?gold:azure,0,.117,z,.046,.145-j*.017,-.81,0)
  }
  gem(mantle,gold,0,-.138,.169,.082,.087,.046)
  const heart=gem(mantle,light,0,-.138,.203,.048,.066,.034,true)
  part(head,skullGeo,cobalt,0,0,0,1,1,1)
  part(jaw,mandible,azure,0,0,0,1,1,1)
  gem(jaw,0x610e41,0,.002,.115,.081,.014,.104)
  gem(head,night,0,-.047,.115,.089,.023,.115)
  gem(head,gold,0,.071,.075,.033,.032,.106).rotation.x=.37
  gem(head,arc,0,.097,.081,.012,.012,.078,true).rotation.x=.37
  point(head,gold,0,.073,-.029,.04,.194,-.83,0)
  const throat=oval(jaw,light,0,.022,.084,.034,.028,.034,true)
  for(const [index,s] of sides.entries()){
    // Recessed angular eye sockets, a separate nose and interlocking ivory teeth.
    const brow=joint(head,.095*s,.029,.081)
    brow.rotation.set(.22,.54*s,.29*s,'YXZ')
    gem(brow,ink,0,0,.007,.081,.041,.029)
    eyes.push(gem(brow,light,0,-.001,.028,.063,.021,.011,true))
    gem(brow,frost,-.012*s,.002,.036,.022,.012,.009,true)
    gem(brow,gold,0,.035,.015,.097,.016,.028).rotation.z=s*.085
    gem(head,ink,s*.046,.018,.206,.014,.01,.027).rotation.x=.62
    for(let j=0;j<5;j++){
      const z=.054+j*.035
      point(head,frost,s*(.089-.008*j),-.043,z,.012,j===3?.061:.029,.11,PI-.075*s)
      if(j!==3)point(jaw,0xb2e1ff,s*(.077-.006*j),0,z+.012,.009,.026,.07,.04*s)
    }
    const horn=joint(head,.096*s,.078,-.053)
    horn.rotation.set(-.93,0,-.55*s,'ZXY')
    point(horn,amber,0,0,0,.048,.246,0,0)
    point(horn,gold,0,.055,0,.039,.196,.13,-.08*s)
    point(horn,arc,.006*s,.176,.015,.015,.108,.31,-.17*s,true)
    for(let j=0;j<3;j++){
      const crest=joint(head,.111*s,.022-.047*j,-.01)
      point(crest,j===1?gold:steel,0,0,0,.037,.165-.018*j,-1.22-j*.36,-.85*s)
      point(crest,light,.018*s,0,0,.01,.129,-1.22-j*.36,-.87*s,true)
    }
    // Hooked forelimbs and curved gold talons below the wing roots.
    const claw=joint(mantle,.114*s,-.058,.079)
    talons.push({claw,s})
    gem(claw,azure,.035*s,-.055,0,.068,.106,.064).rotation.z=s*.44
    gem(claw,deep,.076*s,-.121,.022,.058,.056,.09)
    for(let j=-1;j<=1;j++)point(claw,gold,(.076+.032*j)*s,-.13,.066,.015,.084,2.12,.14*j)

    for(let j=0;j<3;j++){
      const hinge=joint(mantle,s*(.123-.012*j),.037-.068*j,.026-.143*j)
      const wing=joint(hinge)
      wing.scale.set(.9-j*.142,1-j*.145,1-j*.077)
      const {hide,trim,trace}=wings[index]
      part(wing,hide,[azure,cobalt,deep][j],0,0,0,1,1,1)
      part(wing,trim,gold,0,0,0,1,1,1)
      part(wing,trace,j===0?arc:light,0,0,0,1,1,1,true)
      gem(hinge,slateColor(j),.03*s,.021,-.008,.093,.069,.143)
      gem(hinge,gold,.057*s,.041,.074,.063,.045,.079)
      gem(hinge,light,.072*s,.058,.103,.027,.025,.039,true)
      fans.push({s,j,hinge,wing})
    }
  }

  // The segmented tail follows a travelling wave from the hips to the spade.
  for(let i=0;i<13;i++){
    const r=.094*(1-i/16)
    const scale=joint(body)
    const link=rod(body,night,r)
    gem(scale,i%2?azure:cobalt,0,0,0,r*1.18,r*1.11,r+.018)
    point(scale,i%3===0?gold:steel,0,r*.51,0,r*.29,r*1.32,-.73,0)
    gem(scale,light,0,-r*.65,.012,r*.82,r*.34,r*.68,true)
    tail.push({scale,link})
  }
  const end=tail.at(-1).scale
  for(const s of sides){
    point(end,gold,0,0,0,.022,.132,-1.55,-s*.50)
    point(end,light,0,.005,0,.011,.165,-1.58,-s*.32,true)
  }
  const base=new T.Vector3(),tip=new T.Vector3()

  return (t,attack=0)=>{
    const beat=t*3.45, hover=sin(beat-.62), roar=attack*attack
    mantle.position.set(.022*sin(t*1.8),.033*hover-.025*attack,.095*roar)
    mantle.rotation.set(.043*sin(beat)+.142*attack,.047*sin(t*1.45),.048*sin(beat*.5))
    neck.rotation.x=-.115+.053*sin(beat-.8)-.125*attack
    head.rotation.set(.11+.06*sin(beat-1.31)-.21*attack,.115*sin(1.74*t)*(1-attack),-.05*sin(t*2.5))
    jaw.rotation.x=.135+.05*sin(t*3)+.72*attack
    throat.scale.setScalar(.016+.048*roar)
    heart.scale.y=.063+.007*sin(beat)+.021*attack
    for(const eye of eyes)eye.scale.y=.022+.01*attack
    for(const {s,j,hinge,wing} of fans){
      const phase=beat-.43*j
      const sweep=.17-.315*j+.27*sin(phase)+.055*sin(phase*2-.4)
      hinge.rotation.z=s*(sweep+attack*(.16-.081*j))
      hinge.rotation.y=s*(.037+.118*cos(phase)+.238*attack)
      wing.rotation.x=.11*sin(phase-.92)+.065*j-.232*attack
    }
    for(const {claw,s} of talons){
      claw.rotation.x=.53-.33*attack+.07*sin(beat-.2)
      claw.rotation.z=s*(.19+.078*hover+.285*attack)
    }
    base.set(0,-.032,-.232).applyQuaternion(mantle.quaternion).add(mantle.position)
    for(let i=0;i<tail.length;i++){
      const u=(i+1)/tail.length, a=t*2.3-u*3.7
      const {scale,link}=tail[i]
      tip.set(.38*u*sin(a)+.08*u,-.03-.34*sin(u*2.18)+.119*u*cos(a)-.09*u*attack,-.232-.52*u)
      tip.applyQuaternion(mantle.quaternion).add(mantle.position)
      span(link,base,tip)
      scale.position.copy(tip)
      scale.rotation.y=atanTail(base,tip)
      base.copy(tip)
    }
  }
}

function slateColor(j){return [steel,azure,cobalt][j]}
function atanTail(a,b){return Math.atan2(a.x-b.x,a.z-b.z)}
