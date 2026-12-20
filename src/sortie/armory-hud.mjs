const white='#f8fcff', cyan='#65fff3', amber='#ffad50', dim='#b6c9dc', ink='#071424'
const minerals=[
  ['iron','철','#f1aa87'],['quartz','규사','#ffdfad'],['ice','얼음','#80e0ff'],
  ['titanium','티타늄','#bdcdef'],['aurorite','오로라이트','#78ffd2'],['iridium','이리듐','#cca2ff']
]
const percent=value=>Math.round(value*100)+'%'

export function drawArmory(ctx,g,w,h,buttons=[]){
  if(w<=0||h<=0)return
  const compact=w/h<1.04
  const W=compact?520:980,H=compact?830:658
  const scale=Math.min(w/(W+26),h/(H+24),compact?1.5:1.12)
  const margin=compact?18:26, inner=W-margin*2, edge=W-margin
  // Match pointer coordinates to the same transformed rows as the painted menu.
  function area(key,x,y,width,height) {
    buttons.push({key,x:(w-W*scale)/2+x*scale,y:(h-H*scale)/2+y*scale,
      width:width*scale,height:height*scale})
  }
  const levels=g.ship.modules, build=g.build
  function box(x,y,width,height,color){
    ctx.fillStyle=color
    ctx.fillRect(x,y,width,height)
  }
  function label(value,x,y,size,color=white,align='left',maxWidth=inner,weight=700){
    ctx.textAlign=align
    ctx.fillStyle=color
    ctx.font=weight+' '+size+'px Arial,"Malgun Gothic",sans-serif'
    ctx.fillText(value,x,y,maxWidth)
  }
  function key(value,x,y,color){
    box(x,y-15,30,30,color)
    label(value,x+15,y+1,20,ink,'center',26,800)
  }
  function gem(x,y,color){
    ctx.fillStyle=color
    ctx.beginPath()
    ctx.moveTo(x,y-9)
    ctx.lineTo(x+7,y-2)
    ctx.lineTo(x+5,y+6)
    ctx.lineTo(x-3,y+9)
    ctx.lineTo(x-7,y)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle='#08162b62'
    ctx.beginPath()
    ctx.moveTo(x,y-9)
    ctx.lineTo(x+5,y+6)
    ctx.lineTo(x-3,y+9)
    ctx.fill()
  }
  ctx.save()
  box(0,0,w,h,'#02091699')
  ctx.translate((w-W*scale)/2,(h-H*scale)/2)
  ctx.scale(scale,scale)
  ctx.textBaseline='middle'
  ctx.beginPath()
  ctx.moveTo(18,0)
  ctx.lineTo(W,0)
  ctx.lineTo(W,H-18)
  ctx.lineTo(W-18,H)
  ctx.lineTo(0,H)
  ctx.lineTo(0,18)
  ctx.closePath()
  ctx.fillStyle='#071424f5'
  ctx.fill()
  ctx.strokeStyle='#87d2ff70'
  ctx.lineWidth=1.5
  ctx.stroke()
  box(18,0,114,4,amber)
  box(137,0,23,4,amber)
  box(165,0,10,4,amber)
  label('전투 정비',margin,35,29)
  label(g.shipName,margin+142,37,18,cyan,'left',inner-278)
  box(edge-143,10,143,46,'#204455')
  area('Enter',edge-143,0,143,63)
  label(g.touch?'전투 복귀  ↗':'B / Enter   복귀',edge-72,35,17,cyan,'center',131)

  const columns=compact?3:6, cell=inner/columns
  for(let i=0;i<minerals.length;i++){
    const [id,name,tint]=minerals[i]
    const x=margin+i%columns*cell, y=82+Math.floor(i/columns)*42
    box(x,y-19,cell-2,38,'#21374c')
    gem(x+17,y,tint)
    label(name,x+33,y+1,16,dim,'left',cell-79)
    label(g.stock[id]??0,x+cell-13,y+1,20,white,'right',33)
  }

  const stats=[
    ['화력',percent(build.power)],['초당 회복',build.recharge],
    ['확산탄 소모',build.spreadCost],['노바 충전',percent(build.novaGain)],
    ['피해 감소',percent(build.defense)]
  ]
  for(let i=0;i<stats.length;i++){
    const x=margin+(i+.5)*inner/5
    label(stats[i][0],x,compact?165:121,15,dim,'center',inner/5-6)
    label(stats[i][1],x,compact?190:145,21,cyan,'center',inner/5-6)
  }

  const top=compact?217:170, pitch=compact?99:68
  for(const [index,item] of g.offers.entries()){
    const level=levels[item.key]??0, full=level>=2
    const tint=full?dim:item.available?cyan:amber
    const y=top+pitch*index
    area('Digit'+(index+1),margin,y,inner,pitch-4)
    box(margin,y,inner,pitch-6,item.available&&!full?'#12333f':'#15263b')
    box(margin,y,3,pitch-6,tint)
    key(index+1,margin+14,y+(compact?26:31),full?dim:white)
    label(item.name,margin+57,y+(compact?25:21),20,white,'left',153)
    for(let n=0;n<2;n++)box(margin+222+n*23,y+(compact?20:16),19,10,n<level?cyan:'#536480')
    label(level+' / 2',margin+277,y+(compact?25:21),16,dim)
    label(item.detail,margin+57,y+(compact?71:45),16,dim,'left',compact?inner-73:inner-478,500)
    const status=full?'최대 단계':item.available?'설치 가능':'재료 부족'
    label(status,edge-15,y+(compact?24:31),17,tint,'right',100)
    if(!full)label(item.cost,compact?margin+57:edge-130,y+(compact?48:31),16,
      white,compact?'left':'right',compact?inner-73:270)
  }

  const modes=[
    ['ice','빙결','기본'],
    ['reflect','반사','방어막 2'],
    ['pulse','펄스','방어막 1 + 자이로 1']
  ]
  const by=top+pitch*4+19
  area('KeyV',margin,by-21,146,45)
  key('V',margin,by,cyan)
  label('방어 전환',margin+42,by,18)
  const laser=levels.missile>=1
  label((g.touch?'관통 레이저   ':'4번 관통 레이저   ')+(laser?'사용 가능':'무기 1 필요'),edge,by,17,laser?cyan:amber,'right',inner-151)
  for(let i=0;i<modes.length;i++){
    const [id,name,requirement]=modes[i], active=g.barrier===id
    const locked=id==='reflect'?levels.shield<2:id==='pulse'&&(levels.shield<1||levels.gyro<1)
    const x=margin+inner/3*i, width=inner/3-4
    area('barrier-'+id,x,by+22,width,62)
    box(x,by+26,width,54,active?'#12424c':'#122238')
    if(active)box(x,by+26,width,2,cyan)
    label(name+(active?'  •  적용 중':''),x+width/2,by+43,17,active?cyan:locked?dim:white,'center',width-10)
    label(locked?requirement+' 필요':'사용 가능',x+width/2,by+66,15,locked?amber:dim,'center',width-10)
  }

  const info=by+107
  label(g.armoryMessage||'적과 운석을 격파해 광물을 획득하세요.',W/2,info,19,amber,'center',inner)
  box(margin,info+22,inner,1,'#789ab655')
  label(g.touch?'장비를 눌러 강화하고 방어막을 골라 주세요.':'1 ~ 4   장비 한 단계 설치      V   방어 전환      B / Enter   복귀',W/2,info+43,16,white,'center',inner)
  label('기존 장비는 유지되며 추가 강화는 이번 비행에만 적용됩니다.',W/2,info+65,16,dim,'center')
  ctx.restore()
}
