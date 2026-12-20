import * as T from 'three'

// Sections of a scale run from its dorsal hinge to the side of the animal.
// The underside is dark, with a luminous seam exposed by raising the plate.
function scaleGeometry() {
  const g=new T.BufferGeometry(), pts=[], colors=[]
  const rings=[[0,0,.84],[.34,-.045,1],[.72,-.22,.88],[.93,-.48,.65],[1,-.69,.21]]
  const profile=[[0,.07],[.29,.015],[.32,-.055],[.22,-.12],[-.21,-.12],[-.34,-.055],[-.3,.01]]
  const at=(i,j)=>{
    const [x,y,w]=rings[i], [z,h]=profile[j%profile.length]
    return [x,y+h*w,(z*w-.12*x)]
  }
  function tri(a,b,c,tint){
    pts.push(...a,...b,...c)
    for(let i=0;i<3;i++)colors.push(tint,tint,tint)
  }
  for(let j=0;j<profile.length;j++){
    for(let i=0;i<rings.length-1;i++){
      const a=at(i,j),b=at(i+1,j),c=at(i+1,j+1),d=at(i,j+1)
      const tint=[1,.68,.42,.32,.42,.68,.96][j]*(1-.09*i)
      tri(a,c,b,tint)
      tri(a,d,c,tint)
    }
    tri(at(0,j),at(0,j+1),[0,-.02,0],.65)
    tri(at(4,j+1),at(4,j),[1.02,-.72,-.12],.52)
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  return g
}

export function makeHorn() {
  const root=new T.Group()
  const rock=new T.DodecahedronGeometry(1)
  const shell=scaleGeometry()
  const spike=new T.CylinderGeometry(.08,1,1,6)
  const paints=new Map()
  const skin=0x484556, ebony=0x231b29
  const crest=0xd4b694, light=0xff8530
  function joint(parent,x=0,y=0,z=0) {
    const bone=new T.Group()
    parent.add(bone)
    bone.position.set(x,y,z)
    return bone
  }
  function piece(parent,color,x,y,z,w,h,d,g=rock){
    const key=color+ (g===shell?0x1000000:0)
    if(!paints.has(key)){
      paints.set(key,new T.MeshStandardMaterial({
        color,vertexColors:g===shell,roughness:color===crest?.42:.71,
        emissive:color===light?light:0,emissiveIntensity:.78,
        flatShading:true
      }))
    }
    const m=new T.Mesh(g,paints.get(key))
    m.scale.set(w,h,d)
    m.position.set(x,y,z)
    m.castShadow=true
    m.receiveShadow=true
    parent.add(m)
    return m
  }
  const chest=joint(root)
  piece(chest,skin,0,0,-.08,.96,.57,1.21)
  piece(chest,ebony,0,-.17,-.08,.78,.44,1.04)
  piece(chest,crest,0,.14,-.07,.91,.42,1.13)
  const head=joint(chest,0,-.08,.65)
  piece(head,skin,0,0,.29,.57,.38,.52)
  piece(head,0x686570,0,.08,.36,.52,.34,.46)
  piece(head,ebony,0,-.118,.685,.28,.122,.115)
  piece(head,skin,0,-.225,.55,.33,.085,.215)
  const eyes=[], feelers=[],plates=[],legs=[]
  for(const s of [-1,1]){
    const eye=joint(head,.293*s,.042,.691)
    eye.rotation.y=s*.42
    piece(eye,ebony,0,0,0,.146,.116,.059)
    piece(eye,light,0,0,.043,.088,.042,.034)
    eyes.push(eye)
    const brow=piece(head,0x2f3141,.292*s,.192,.605,.252,.102,.17)
    brow.rotation.z=s*.36
    const feeler=joint(head,s*.38,.19,.22)
    piece(feeler,0x393945,0,.145,0,.095,.39,.117,spike)
    feelers.push({s,feeler})
    for(let j=0;j<3;j++){
      piece(chest,light,s*(.59-j*.04),.356,.41-.42*j,.09,.118,.129,spike).rotation.z=-.82*s
    }
    piece(head,crest,s*.32,-.125,.606,.069,.29,.076,spike).rotation.x=1.13
    for(let i=0;i<4;i++){
      const z=.58-.46*i
      const width=[.84,1,.96,.77][i]
      const hinge=joint(chest,0,[.55,.74,.69,.46][i],z)
      const base=[0x484e68,0x34384b,0x56536a,0x393744]
      piece(hinge,crest,.025*s,-.041,.045,width*s,.926,.94,shell)
      piece(hinge,base[i],0,0,0,width*s,.94,1,shell)
      piece(hinge,light,.56*s,-.24,.157,.215,.028,.048).rotation.z=-.43*s
      const spar=piece(hinge,0x393846,.45*s,.026,-.035,.153,.42,.184,spike)
      spar.rotation.set(-.55,0,-.53*s)
      plates.push({s,i,hinge})
    }
    for(let i=0;i<3;i++){
      const linkA=piece(root,skin,0,0,0,.22,.32,.20)
      const linkB=piece(root,ebony,0,0,0,.167,.34,.155)
      const knee=piece(root,0x77788c,0,0,0,.207,.214,.224)
      const foot=joint(root)
      piece(foot,ebony,0,.154,0,.214,.165,.262)
      for(const x of [-.085,.085])piece(foot,crest,x,.082,.178,.066,.069,.133)
      legs.push({s,i,linkA,linkB,knee,foot})
    }
  }
  const tusk=piece(head,crest,0,.47,.694,.169,.812,.194,spike)
  tusk.rotation.x=.18
  piece(head,0x473a3b,0,.193,.641,.221,.144,.188)
  const up=new T.Vector3(0,1,0), v=new T.Vector3()
  const hip=new T.Vector3(), ankle=new T.Vector3()
  function align(link,a,b) {
    link.position.lerpVectors(a,b,.5)
    v.subVectors(b,a)
    link.scale.y=v.length()*.67
    link.quaternion.setFromUnitVectors(up,v.normalize())
  }
  function animate(time=0,mode='idle',amount=0,reply=0){
    const moving=mode==='walk'||mode==='flee'
    const open=mode==='reveal'?T.MathUtils.clamp(amount,0,1):0
    const tuck=mode==='alert'?1:0
    const lunge=mode==='attack'?Math.pow(.5+.5*Math.sin(time*7.8),3):0
    const pace=time*(mode==='flee'?13:7.2)
    const breath=Math.sin(time*2.6)
    const windup=T.MathUtils.smoothstep(reply,0,.23)*(1-T.MathUtils.smoothstep(reply,.23,.42))
    const tap=T.MathUtils.smoothstep(reply,.24,.46)*(1-T.MathUtils.smoothstep(reply,.46,.91))
    chest.position.y=.84+breath*.025-tuck*.16-.117*open+(moving?.034*Math.cos(2*pace):0)
    chest.position.z=lunge*.19
    chest.rotation.z=moving?.049*Math.sin(pace):0
    // Lift the neck as the horn rolls down, so its tip reaches the rock first.
    head.position.y=T.MathUtils.lerp(-.08,.991-chest.position.y,tap)
    head.position.z=.65-.52*tuck+.1*open+.18*tap
    head.rotation.x=T.MathUtils.lerp(.092+.093*Math.sin(time*2.8)-.23*open+.39*lunge-.34*windup,1.85,tap)
    head.rotation.y=Math.sin(time*1.67)*(moving?.05:.148)
    for(const eye of eyes)eye.scale.y=tuck?.21:1-.9*Math.pow(Math.max(0,Math.cos(time*1.46)),150)
    for(const {s,feeler} of feelers){
      feeler.rotation.z=-s*(.65+.8*tuck+.156*Math.sin(time*3+s))
      feeler.rotation.x=-.38+.118*Math.sin(time*2.5)
    }
    for(const {s,i,hinge} of plates){
      const lift=T.MathUtils.smoothstep(open,i*.1,.68+i*.1)
      hinge.rotation.z=s*(.74*lift-.21*tuck+.015*Math.sin(2.6*time-i))
      hinge.rotation.x=(i-1.45)*.083
    }
    for(const {s,i,linkA,linkB,knee,foot} of legs){
      const phase=pace+Math.PI*(i+(s>0?1:0))
      const lift=moving?.195*Math.max(0,Math.sin(phase)):0
      const z=.655*(1-i)
      foot.position.set(s*(i===1?.981:.81),lift,z+(moving?.237*Math.cos(phase):0))
      hip.set(s*.57,chest.position.y-.115,z*.83+chest.position.z)
      ankle.copy(foot.position)
      ankle.y+=.105
      knee.position.set(s*(.974+.3*lift-.081*tuck),.566+lift*.58-.108*tuck,(hip.z+ankle.z)*.5+.045)
      align(linkA,hip,knee.position)
      align(linkB,knee.position,ankle)
    }
  }
  animate()
  return {root,animate}
}
