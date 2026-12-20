import * as T from 'three'

// Both species face local +Z. Their toe targets follow the ground independently
// of the torso so the standing foot stays planted during each weight transfer.
export function makeWild(id){
  const bird=id==='frost'
  const root=new T.Group(), paints=new Map()
  const oval=new T.IcosahedronGeometry(1,1)
  const point=new T.OctahedronGeometry()
  const cone=new T.ConeGeometry(1,1,6)
  const sin=Math.sin, cos=Math.cos
  const V=(x,y,z)=>new T.Vector3(x,y,z)
  function attach(p,o,x,y,z){p.add(o);o.position.set(x,y,z);return o}
  const pivot=(p,...args)=>attach(p,new T.Group(),...args)
  function stone(p,c,x,y,z,w,h,d,g=oval,light=0){
    const key=c+'-'+light
    if(!paints.has(key))paints.set(key,new T.MeshStandardMaterial({
      color:c,emissive:c,emissiveIntensity:light,flatShading:true,
      roughness:.54,metalness:.08
    }))
    const o=attach(p,new T.Mesh(g,paints.get(key)),x,y,z)
    o.scale.set(w,h,d)
    o.castShadow=true
    return o
  }
  const up=V(0,1,0), dir=V(), knee=V(), ankle=V()
  function span(o,a,b){
    o.position.lerpVectors(a,b,.5)
    o.scale.y=a.distanceTo(b)*(o.geometry===cone?1:.55)
    o.quaternion.setFromUnitVectors(up,dir.subVectors(b,a).normalize())
    return o
  }
  function limb(p,c,a,b,w,g=oval,glow=0,d=w){
    return span(stone(p,c,0,0,0,w,1,d,g,glow),V(...a),V(...b))
  }
  const ink=0x102439
  const hide=bird?0x207394:0x363245
  const mid=bird?0x48c5cf:0x9e392c
  const gleam=bird?0xa4faff:0xff691e
  const bill=bird?0xfaf6d9:0xffb725
  const body=pivot(root,0,0,0)
  const face=pivot(body,0,bird?.48:.16,bird?.32:.68)
  const wings=[], feet=[], crests=[]
  const base=bird?.775:.505
  stone(body,hide,0,0,0,bird?.47:.58,bird?.55:.37,bird?.58:.92)
  stone(face,hide,0,0,0,bird?.395:.51,bird?.34:.29,bird?.385:.43)
  for(const s of [-1,1]){
    const x=bird?.21:.31
    const y=.045
    stone(face,ink,x*s,y,.287,.135,.132,.098)
    stone(face,gleam,x*s,y,.35,.087,.085,.051,oval,.68)
    stone(face,ink,x*s,y,.385,.028,.063,.021)
    stone(face,0xffffff,x*s-.023,y+.04,.408,.017,.018,.013,oval,.6)
    limb(face,mid,[x*s*.54,y+.08,.376],[x*s*1.78,y+.18,.20],.068,point,.12)
    const wing=pivot(body,(bird?.32:.38)*s,bird?.19:.16,0)
    wings.push([wing,s])
    if(bird){
      stone(wing,0x135275,s*.19,-.12,0,.27,.36,.37)
      for(let i=0;i<6;i++){
        const a=i/5
        limb(wing,[0x256387,0x227e9b,0x37adc0,0x60d9ee,0x84e5ee,0xdbffff][i],
          [s*.06,0,.08],[s*(.52+.39*a),-.62+.62*a,-.61+.8*a],.165,point,.13,.088)
      }
      limb(wing,0xe7faff,[s*.014,.14,.15],[s*.59,.074,.26],.115,point,.14)
      if(s===1)stone(body,0xd6e8dc,0,-.094,.31,.361,.402,.30)
      limb(body,0x19637c,[s*.13,.09,-.25],[s*.4,.21,-1.12],.163,point)
      for(let j=0;j<2;j++){
        const crest=pivot(face,s*(.07+j*.105),.19,-.053)
        limb(crest,j?0x34c0da:gleam,[0,0,0],[s*(.12+j*.17),.47-j*.097,-.187],.107,point,.24)
        crests.push([crest,s])
      }
    }else{
      // A folding fan of volcanic scales behind each cheek.
      for(let i=0;i<6;i++){
        const a=i*.326-.49
        limb(wing,i%2?0x8c292a:0xd14621,[0,0,.29],[s*.82*cos(a),.83*sin(a),.17],.176,point,.09,.065)
        limb(wing,i%2?0xfeab40:gleam,[0,0,.34],[s*.9*cos(a),.88*sin(a),.21],.055,point,.41)
      }
      limb(face,0x392735,[s*.18,.11,.14],[s*.52,.42,-.24],.128,cone)
    }
    for(let k=0;k<(bird?1:2);k++){
      const z=bird?.06:k===0?.45:-.52
      const x=bird?.21:.68
      const foot=pivot(root,s*x,0,z)
      stone(foot,ink,0,.081,0,.142,.079,.184)
      for(let i=-1;i<=1;i++){
        limb(foot,bird?0x91c7cb:0xd49e73,[i*.056,.077,.07],[i*.112,.022,.29],.045,cone)
      }
      const hip=V(s*x*.66,0,z)
      const leg=()=>stone(root,hide,0,0,0,bird?.098:.144,1,bird?.098:.153)
      feet.push({foot,hip,z,s,k,upper:leg(),lower:leg()})
    }
  }
  let throat
  if(bird){
    limb(face,0xc0a574,[0,-.116,.246],[0,-.21,.67],.122,cone)
    limb(face,bill,[0,-.05,.26],[0,-.184,.754],.158,cone)
    for(let i=-1;i<=1;i++)limb(body,mid,[.142*i,.24,.486],[.172*i,-.205+.115*Math.abs(i),.618],.102,point,.14)
  }else{
    throat=stone(face,0xff5616,0,-.236,.132,.367,.282,.283,oval,.46)
    stone(face,0x49343b,0,-.09,.293,.324,.129,.224)
    for(let s of [-1,1])stone(face,ink,s*.116,-.052,.494,.043,.029,.026)
    for(let i=0;i<7;i++){
      const z=.4-i*.19,h=.99-.084*i
      limb(body,0x9e3429,[0,.15,z],[0,h,z-.21],.134,cone,.15)
      limb(body,gleam,[0,h-.245,z-.15],[0,h+.116,z-.27],.079,cone,.56)
    }
    limb(body,hide,[0,0,-.56],[.708,-.24,-1.63],.343,cone)
  }
  // Cosine-shaped taps give the beak a stationary contact at each peak.
  const tap=(u,peak)=>Math.abs(u-peak)<.176?cos((u-peak)*Math.PI/.352)**2:0
  function animate(time,mode='idle',amount=0,reply=0){
    const tired=mode==='alert', attack=mode==='attack', reveal=mode==='reveal'
    const run=mode==='flee'||attack, move=mode==='walk'||run
    const open=reveal?T.MathUtils.clamp(amount,0,1):0
    const t=time*(run?13:7), breathe=sin(time*2.8)
    const peck=bird?tap(reply,.30)+tap(reply,.67):0
    const puff=bird?0:T.MathUtils.smoothstep(reply,0,.45)*(1-T.MathUtils.smoothstep(reply,.56,.97))
    body.position.y=base+(move?.026*cos(2*t):.018*breathe)+(open*.056)-(tired?.04:0)
    body.position.y=T.MathUtils.lerp(body.position.y,.698,peck)+(tired?.12:.064)*puff
    body.rotation.x=.75*peck
    body.position.z=attack?.23*Math.max(0,sin(t)):0
    face.position.z=bird?.32+.08*peck:.68
    face.rotation.y=.136*sin(time*1.67)*(1-peck)
    face.rotation.x=tired?.27:attack?-.23:open*-.168+.076*sin(time*2)
    face.rotation.x=T.MathUtils.lerp(face.rotation.x,.635,peck)-.12*puff
    if(throat){
      throat.position.y=-.236-.11*puff
      throat.scale.set(.367+.061*open+.19*puff,.282+.022*breathe+.07*open+.076*puff,.283+.057*open+.072*puff)
      throat.material.emissiveIntensity=.46+1.55*puff
    }
    for(const [o,s] of crests)o.rotation.z=-s*(open*.46+.071*sin(time*3))
    for(const [o,s] of wings){
      const rest=bird?-.56:0
      o.rotation.z=s*(rest+.064*breathe+open*(bird?.89:.23)+(move?.17*sin(t):0)+.38*peck+.17*puff)
      o.rotation.y=s*(tired?1:bird?.47*(1-open):.93*(1-open)*(attack?0:1))
    }
    for(const {hip,z,s,k,foot,upper,lower} of feet){
      const phase=t+Math.PI*((s<0?1:0)+k)
      foot.position.y=move?.134*Math.max(0,sin(phase)):0
      foot.position.z=z+(move?.182*cos(phase):0)+body.position.z*.54
      hip.y=body.position.y-.11
      hip.z=z+body.position.z
      knee.set(s*(bird?.235:.756),hip.y*.58+foot.position.y*.5,z+(bird?-.131:k===0?-.161:.16))
      span(upper,hip,knee)
      ankle.copy(foot.position)
      ankle.y+=.094
      span(lower,knee,ankle)
    }
  }
  animate(0)
  return {root,animate}
}
