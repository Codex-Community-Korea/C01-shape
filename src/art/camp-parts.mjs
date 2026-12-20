// Colours are shared across the three build stages. Service access faces the
// centre of camp; the residential gallery faces south over the greenhouse.
const shell=0xe6e4d8,iron=0x475869,black=0x1c2a3c,fire=0xf57632,
  silver=0xa3b3b9,blue=0x206c91,mint=0x65f8df,gold=0xffc577,red=0xff694a
const {sin,cos,PI}=Math,turn=PI*2

function base({drum,box,bulb},r,accent=fire){
  drum(black,0,-.2,0,r,.8)
  drum(silver,0,.19,0,r*1.018,.084)
  drum(accent,0,.248,0,r,.06)
  drum(iron,0,.303,0,r*.98,.065)
  for(const side of [-1,1]){
    box(black,0,.19,side*.976*r,r*.5,.24,.16)
    bulb(gold,0,.206,side*(.976*r+.084),r*.38,.044,.018)
  }
}
function vessel(k,x,z,r,h,band){
  const {drum,oval,box}=k
  const top=.52+h
  drum(iron,x,.43,z,r*1.06,.24)
  drum(shell,x,.52+h*.5,z,r,h)
  oval(silver,x,top,z,r,r*.45,r)
  drum(black,x,top+r*.42,z,r*.35,.16)
  for(const y of [.61,top-.12])drum(iron,x,y,z,r+.038,.083)
  drum(band,x,top-.42,z,r+.018,.19)
  box(black,x,.48+h*.48,z+r,.105,h*.65,.064)
  box(band,x,.48+h*.48,z+r+.034,.06,h*.52,.025)
}

function shelter(k){
  const {box,bulb,drum}=k
  base(k,1.45,blue)
  drum(shell,0,1.18,0,1.23,1.67)
  drum(blue,0,.68,0,1.28,.18)
  drum(black,0,1.47,0,1.26,.62)
  drum(shell,0,2.04,0,1.34,.21)
  drum(iron,0,2.2,0,1.08,.11)
  for(let i=0;i<12;i++){
    const a=turn*i/12
    const x=sin(a),z=cos(a)
    box(silver,1.24*x,1.26,1.24*z,.086,1.57,.14,0,a)
    if(i===9||i===8)continue
    const b=a+PI/12
    bulb(i%3?gold:mint,1.235*sin(b),1.48,1.235*cos(b),.43,.36,.042,0,b)
  }
  box(black,-1.28,1.16,0,.27,1.78,1.05)
  box(fire,-1.433,1.15,0,.1,1.59,.88)
  box(shell,-1.505,1.13,0,.06,1.42,.73)
  drum(black,-1.55,1.4,0,.18,.07,0,0,PI/2)
  for(let i=0;i<4;i++)box(iron,.18,2.31,i*.18-.27,.85,.14,.072)
  drum(black,.71,2.67,-.34,.035,.93)
  bulb(red,.71,3.17,-.34,.113,.113,.113)
}

function gallery(k){
  const {box,bulb,drum,oval}=k
  base(k,2.45)
  drum(shell,0,.67,0,2.36,.68)
  drum(blue,0,.87,0,2.4,.14)
  drum(black,0,1.68,0,2.28,1.35)
  // Recessed glazing with slatted blinds and a second row of warm lights.
  for(let i=0;i<12;i++){
    const a=i*PI/6,x=sin(a),z=cos(a)
    const wall=(draw,c,s,y,d,w,h,t)=>draw(c,x*d+z*s,y,z*d-x*s,w,h,t,0,a)
    wall(box,iron,0,1.68,2.24,1.22,1.36,.08)
    wall(box,black,0,1.68,2.293,1.115,1.184,.038)
    wall(bulb,i%3===2?0x70b7db:0xef9957,0,1.69,2.326,.985,1.035,.03)
    wall(bulb,i%3===2?0x98e2ff:0xffcd86,0,1.81,2.345,.98,.422,.015)
    wall(box,iron,0,1.335,2.373,.994,.038,.148)
    if(i%3===0){
      // A seedling on the sill and a suspended reading light.
      wall(box,black,.178,1.415,2.39,.179,.136,.088)
      wall(box,fire,.178,1.481,2.393,.206,.033,.099)
      for(let j=-1;j<=1;j++){
        const angle=.251*j
        const s=.179+angle*.38
        box(j===0?0x286747:0x408856,x*2.38+z*s,1.569,z*2.38-x*s,.069,
          j?.184:.232,.045,0,a,-angle*3)
      }
      wall(box,black,-.071,2.033,2.372,.014,.231,.019)
      wall(box,iron,-.071,1.931,2.378,.157,.067,.076)
      wall(bulb,0xffedb5,-.071,1.893,2.379,.104,.027,.064)
    }else if(i%3===1){
      for(let j=0;j<6;j++){
        const h=.131+(j%3)*.042
        wall(box,[blue,fire,shell,iron][j%4],.009+j*.059,1.353+h/2,2.388,.052,h,.072)
      }
      wall(box,iron,.136,1.713,2.369,.572,.028,.091)
      wall(box,black,.313,1.781,2.378,.138,.109,.066)
      wall(bulb,mint,.313,1.785,2.414,.09,.023,.009)
    }else{
      wall(box,iron,.11,1.55,2.387,.042,.33,.064)
      wall(box,black,.115,1.769,2.387,.445,.286,.066)
      for(let j=0;j<4;j++){
        const w=[.32,.16,.246,.181][j]
        wall(bulb,j===2?gold:mint,-.055+w/2,1.839-j*.046,2.423,w,.016,.009)
      }
    }
    wall(box,shell,.586,1.68,2.325,.096,1.58,.23)
    wall(box,black,-.206,1.67,2.424,.043,1.1,.05)
    wall(box,iron,0,1.414,2.423,1.02,.06,.058)
    for(let j=0;j<2+(i%4);j++)wall(box,silver,0,2.16-j*.067,2.444,1,.032,.067)
    wall(box,shell,0,1.067,2.38,1.28,.15,.231)
    wall(box,fire,0,1.04,2.505,1.14,.031,.025)
    wall(box,iron,0,.6,2.31,.63,.184,.11)
    wall(bulb,mint,0,.6,2.373,.31,.056,.024)
  }
  drum(shell,0,2.42,0,2.52,.23)
  drum(fire,0,2.511,0,2.546,.061)
  oval(shell,0,2.48,0,2.42,1.24,2.42)
  drum(iron,0,3.636,0,.94,.16)
  drum(blue,0,3.732,0,.78,.066)
  for(let i=0;i<8;i++){
    const a=turn*i/8
    box(silver,1.53*sin(a),3.419,1.53*cos(a),.105,.081,1.32,.387,a)
  }
  drum(black,0,3.771,0,.48,.083)
  bulb(mint,0,3.839,0,.618,.054,.109)
}

function landing(k){
  const {box,bulb,drum}=k
  drum(black,0,-.07,0,3.76,1.19)
  drum(silver,0,.56,0,3.82,.115)
  drum(fire,0,.635,0,3.65,.064)
  drum(iron,0,.675,0,3.41,.072)
  drum(black,0,.72,0,2.93,.05)
  drum(iron,0,.756,0,2.21,.046)
  for(let i=0;i<24;i++){
    const a=i*PI/12,x=sin(a),z=cos(a)
    box(shell,2.51*x,.753,2.51*z,.52,.017,.108,0,a)
    box(black,3.43*x,.689,3.43*z,.49,.052,.32,0,a)
    bulb(i%6===0?red:mint,3.43*x,.729,3.43*z,.351,.044,.119,0,a)
    if(i%6===0){
      box(iron,x*3.58,.93,z*3.58,.4,.69,.31,0,a)
      bulb(gold,x*3.58,1.299,z*3.58,.37,.093,.28,0,a)
    }
  }
  for(const dx of [-.69,.69])box(shell,dx,.793,0,.375,.024,2.42)
  box(shell,0,.793,0,1.011,.024,.385)
}

function mechanical(k,kind){
  const {drum,box,bulb,oval,motor}=k
  if(kind==='battery'){
    base(k,1.27,blue)
    box(black,0,.96,0,1.98,1.32,1.42)
    for(let i=-1;i<2;i++){
      const dx=i*.612
      box(shell,dx,1,0,.558,1.19,1.58)
      box(blue,dx,1,.799,.357,.841,.06)
      for(let j=0;j<5;j++)bulb(j<4?mint:gold,dx,.683+j*.159,.843,.21,.094,.04)
      for(const side of [-1,1])box(fire,dx,1.65,side*.478,.24,.125,.24)
    }
    for(const side of [-1,1])box(iron,0,1.748,side*.478,1.431,.08,.117)
  }else if(kind==='lamp'){
    drum(iron,0,.04,0,.31,.58)
    drum(black,0,1.847,0,.081,3.08)
    drum(fire,0,1.45,0,.103,.369)
    box(iron,0,3.47,0,1.48,.17,.31)
    for(const s of [-1,1]){
      box(shell,s*.516,3.37,0,.505,.242,.49,-.389,0,-s*.19)
      bulb(0xffe8aa,s*.516,3.301,.112,.438,.233,.35,-.389,0,-s*.19)
    }
    bulb(red,0,3.611,0,.11,.148,.114)
  }else if(kind==='refinery'){
    base(k,1.78)
    vessel(k,.626,-.482,.617,3.538,fire)
    vessel(k,-.66,-.482,.518,2.633,blue)
    box(black,0,1.08,.644,2.27,1.492,.716)
    for(const x of [-.774,0,.774]){
      box(iron,x,1.084,1.018,.711,1.264,.097)
      for(let i=0;i<5;i++)bulb(i%2?fire:gold,x,.694+i*.19,1.08,.54,.085,.04)
      drum(fire,x,2.031,.75,.075,.431)
    }
    for(let i=0;i<5;i++)box(silver,-.98,1.962+i*.184,.228,.4,.069,.081)
    motor(0,2.369,.71,(node,t)=>{node.position.y=node.userData.restY+.183*sin(t*3)},()=>{
      box(shell,0,0,0,1.973,.257,.45)
      for(const x of [-.772,0,.772])drum(iron,x,-.133,0,.114,.531)
    })
  }else if(kind==='works'){
    base(k,2.01)
    box(black,0,1.518,0,2.912,2.347,2.2)
    box(shell,0,2.421,0,3.022,.645,2.35)
    box(fire,0,2.113,0,3.085,.135,2.394)
    box(silver,0,2.784,0,3.13,.139,2.428)
    for(const s of [-1,1]){
      box(shell,s*1.36,1.281,0,.258,1.901,2.423)
      for(let i=0;i<6;i++){
        box(iron,s*1.509,1.169,i*.332-.815,.136,1.669,.132)
        bulb(mint,s*1.515,2.428,i*.332-.815,.034,.248,.256)
      }
      drum(black,s*.869,2.911,-.45,.398,.211)
      motor(s*.869,3.034,-.45,(o,t)=>o.rotation.y=s*3.1*t,()=>{
        for(let i=0;i<3;i++)box(silver,0,0,0,.673,.035,.08,0,i*PI/3)
      })
    }
    for(let i=0;i<6;i++)box(iron,0,.537+i*.226,1.126,1.875,.17,.092)
    bulb(gold,0,1.933,1.138,1.967,.126,.1)
    for(const s of [-1,1])box(fire,s*1.056,1.28,1.149,.14,1.756,.12)
  }else if(kind==='reservoir'||kind==='water'){
    base(k,kind==='water'?1.064:1.193,blue)
    if(kind==='water')vessel(k,0,0,.83,1.726,blue)
    else{
      for(const side of [-1,1])vessel(k,side*.547,0,.445,2.111,fire)
      drum(iron,0,2.913,0,.078,1.156,0,0,PI/2)
    }
  }else if(kind==='storage'){
    base(k,.965)
    for(let i=0;i<2;i++)for(const side of [-1,1]){
      box(i?fire:blue,.313*side,.62+i*.578,0,.573,.548,1.272)
      for(const z of [-.412,.412])box(iron,.313*side,.62+i*.578,z,.606,.57,.091)
      box(shell,.313*side,.65+i*.578,.642,.22,.152,.025)
    }
  }else if(kind==='science'){
    base(k,1.48,blue)
    drum(shell,0,.877,0,1.353,1.089)
    drum(blue,0,1.424,0,1.401,.154)
    oval(shell,0,1.461,0,1.349,1.292,1.349)
    oval(black,.443,2.116,.431,.685,.651,.65)
    drum(iron,.706,2.394,.71,.409,.79,.96,.779)
    drum(blue,.933,2.628,.94,.342,.07,.96,.779)
    for(let i=0;i<12;i++){
      const a=i*PI/6
      bulb(mint,sin(a)*1.328,.935,cos(a)*1.328,.383,.133,.08,0,a)
    }
  }
}

function antenna(k,kind){
  const {drum,box,bulb,motor}=k
  const turbine=kind==='wind',radio=kind==='dish',height=turbine?6.3:radio?2.56:5.11
  base(k,turbine?.77:radio?1.22:.52)
  drum(shell,0,height*.5,0,turbine?.142:radio?.35:.074,height)
  drum(black,0,.711,0,turbine?.29:radio?.53:.217,.867)
  for(const y of [.468,1.123])drum(fire,0,y,0,turbine?.299:radio?.541:.221,.116)
  if(turbine){
    drum(iron,0,height,0,.254,1.039,PI/2)
    motor(0,height,.588,(o,t)=>o.rotation.z=t*1.046,()=>{
      drum(fire,0,0,0,.272,.317,PI/2)
      for(let i=0;i<3;i++){
        const a=turn*i/3
        box(shell,sin(a)*1.207,cos(a)*1.207,0,.233,2.148,.099,0,0,-a)
        box(fire,sin(a)*2.268,cos(a)*2.268,0,.224,.273,.108,0,0,-a)
        bulb(red,sin(a)*2.422,cos(a)*2.422,0,.133,.062,.072,0,0,-a)
      }
    })
  }else if(radio){
    motor(0,height,0,(o,t)=>o.rotation.set(.93+.137*sin(t*.28),t*.2,0,'YXZ'),()=>{
      drum(blue,0,0,0,.728,.152)
      drum(iron,0,.367,0,.046,.824)
      drum(fire,0,.81,0,.127,.275)
      for(let i=0;i<16;i++){
        const a=turn*i/16
        box(shell,.991*sin(a),.189,.991*cos(a),.467,.101,.841,-.374,a)
        box(silver,1.389*sin(a),.357,1.389*cos(a),.547,.118,.105,0,a)
      }
    })
  }else{
    for(let i=0;i<4;i++){
      const a=i*PI/2
      box(silver,.29*sin(a),height-.89,.29*cos(a),.343,1.189,.131,0,a)
      bulb(mint,.29*sin(a),height-.175,.29*cos(a),.265,.067,.131,0,a)
    }
    bulb(red,0,height+.03,0,.148,.142,.142)
  }
}

export function facility(kit,site){
  const {kind}=site
  if(kind==='house')gallery(kit)
  else if(kind==='pad')landing(kit)
  else if(kind==='shelter')shelter(kit)
  else if(['wind','dish','relay'].includes(kind))antenna(kit,kind)
  else mechanical(kit,kind)
}

export function conduit({box,bulb,beginCell},sites,ground){
  const nodes=new Map(sites.map(site=>[site.kind,site]))
  nodes.set('solar',{x:151,z:145})
  for(const [from,to] of [['solar','lamp'],['solar','battery'],['battery','shelter'],
    ['battery','works'],['shelter','refinery'],['shelter','reservoir'],['works','wind'],
    ['reservoir','relay'],['relay','house'],['house','dish'],['reservoir','pad'],
    ['wind','science'],['science','water'],['works','storage']]){
    const a=nodes.get(from),b=nodes.get(to)
    if(!a||!b)continue
    beginCell()
    const dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz),n=Math.ceil(d/.61),yaw=Math.atan2(dx,dz)
    let y=ground.height(a.x,a.z)
    for(let i=0;i<n;i++){
      const t=(i+.5)/n,x=a.x+t*dx,z=a.z+t*dz
      const end=ground.height(a.x+dx*(i+1)/n,a.z+dz*(i+1)/n)
      const h=(end+y)/2,tilt=-Math.atan2(end-y,d/n)
      box(black,x,h+.037,z,.121,.107,Math.hypot(d/n,end-y)+.025,tilt,yaw)
      if(i%3===1)bulb(mint,x,h+.104,z,.14,.047,.183,tilt,yaw)
      y=end
    }
  }
}

export function technician({box,oval,bulb,motor},ground,relay){
  // Keep planted feet at a fixed angle on the relay inspection walk. During
  // swing the next footprint is sampled on terrain, including the cross slope.
  const radius=1.35,cycle=turn/11
  let phase,step,floor
  motor(0,0,0,(o,t)=>{
    phase=t*.733
    step=t*.733/cycle
    const x=relay.x+radius*sin(phase),z=relay.z+radius*cos(phase)
    floor=ground.height(x,z)+.019*sin(2*turn*step)
    o.position.set(x,floor,z)
    o.rotation.y=phase+PI/2
  },()=>{
    oval(shell,0,.895,0,.232,.312,.182)
    box(blue,0,.955,-.211,.334,.468,.191)
    box(black,0,.896,.163,.31,.182,.048)
    bulb(mint,0,.923,.189,.198,.035,.025)
    oval(shell,0,1.32,0,.258,.252,.253)
    oval(black,0,1.312,.102,.249,.176,.194)
    oval(blue,0,1.294,.133,.22,.147,.178)
    bulb(mint,0,1.474,.187,.135,.034,.024)
    for(const s of [-1,1]){
      oval(fire,s*.244,1.313,0,.048,.096,.096)
      oval(fire,s*.258,1.038,0,.09,.112,.119)
      motor(s*.258,1.04,0,o=>o.rotation.x=s*.377*cos(turn*step),()=>{
        box(shell,0,-.157,.033,.126,.316,.142,-.19)
        oval(black,0,-.348,.118,.084,.109,.094)
      })
      const hip=.108*s,reach=radius-hip
      let ankle,forward,knee,bend
      function segment(o,y,z,endY,endZ){
        o.position.set(hip,(y+endY)/2,(z+endZ)/2)
        o.rotation.x=Math.atan2(z-endZ,y-endY)
        o.scale.y=Math.hypot(endY-y,endZ-z)
      }
      motor(0,0,0,o=>{
        const u=(step+(s<0?.5:0))%1
        const swing=Math.max(0,2*u-1)
        const offset=cycle*(.25-u+swing*swing*(3-2*swing))
        const x=relay.x+reach*sin(phase+offset),z=relay.z+reach*cos(phase+offset)
        ankle=ground.height(x,z)-floor+.128+.112*sin(PI*swing)
        forward=reach*sin(offset)
        const length=Math.hypot(.688-ankle,forward)
        const flex=Math.sqrt(Math.max(0,.322**2-length**2/4))/length
        knee=(.688+ankle)/2+forward*flex
        bend=forward/2+(.688-ankle)*flex
        o.position.set(radius-reach*cos(offset),ankle,forward)
        o.rotation.y=offset
      },()=>box(black,0,-.037,.026,.167,.169,.217))
      motor(0,0,0,o=>segment(o,.688,0,knee,bend),()=>box(iron,0,0,0,.156,1.12,.141))
      motor(0,0,0,o=>segment(o,knee,bend,ankle,forward),()=>{
        box(shell,0,0,0,.149,1.01,.133)
        box(blue,0,.384,.04,.146,.267,.093)
      })
    }
  })
}
