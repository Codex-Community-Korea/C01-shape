import {delta,distance} from './terrain.mjs'

// Rover yaw is zero towards -Z and increases with D. A fixed sight line
// across the fault lets the driver line up anywhere in the stopping circle.
function rim(ground,x,z,east,south){
  const dx=delta(east-x),dz=delta(south-z)
  const drop=ground.height(x,z)-ground.height(east,south)
  return {kind:'align',x,z,yaw:Math.atan2(dx,-dz),drop}
}

export function createRoutes(ground){
  const routes=[
    {id:'canyon',name:'협곡 단층',items:{titanium:3,iron:2},points:[
      rim(ground,112,185,119,202),rim(ground,90,235,107,242)
    ]},
    {id:'ice',name:'빙맥 추적',items:{iridium:2,ice:3},points:[
      {kind:'drill',x:96,z:32},{kind:'drill',x:65,z:40}
    ]},
    {id:'meteor',name:'운석 궤적',items:{aurorite:3,quartz:2},points:[
      {kind:'pass',x:156,z:232},{kind:'pass',x:180,z:232},
      {kind:'pass',x:206,z:234},{kind:'pass',x:230,z:238},
      {kind:'collect',x:254,z:244}
    ]}
  ]
  const progress={}
  function reset(saved){
    for(const {id,points} of routes){
      const count=saved?.seed===ground.seed?saved?.[id]:0
      progress[id]=Number.isInteger(count)&&count>=0&&count<=points.length?count:0
    }
  }
  reset()
  function targets(){
    const list=[]
    for(const {id,name,points} of routes){
      const i=progress[id]
      if(i<points.length)list.push({id,name,step:i+1,total:points.length,...points[i]})
    }
    return list
  }
  function update({x,z,yaw,speed,grounded=true,riding=true},qPressed=false){
    let range=Infinity,target=null
    for(const next of targets()){
      const d=distance({x,z},next)
      if(d<range){target=next;range=d}
    }
    const result={target,hint:'',ready:false,advanced:false,reward:null}
    const hint=message=>({...result,hint:message})
    if(!target)return result
    if(!riding)return hint('로버에 탑승하세요.')
    if(range>5)return hint(target.name+' '+target.step+'/'+target.total+' · '+Math.ceil(range)+'m')
    if(!grounded||!Number.isFinite(speed))return hint('지면에 착지하세요.')
    const passing=target.kind==='pass'
    if(passing){
      if(Math.abs(speed)<=1)return hint('W 가속 · 1m/s를 넘겨 신호 통과')
    }else if(Math.abs(speed)>.3){
      return hint('Space 제동 · 정차 후 Q')
    }else if(target.kind==='align'){
      if(!Number.isFinite(yaw))return hint('협곡 방향을 확인하세요.')
      const error=target.yaw-yaw
      const turn=Math.atan2(Math.sin(error),Math.cos(error))
      if(Math.abs(turn)>Math.PI/9+1e-9)
        return hint((turn>0?'D 우회전':'A 좌회전')+' '+Math.round(Math.abs(turn)*180/Math.PI)+'° · 협곡 조준')
      result.hint='Q 단층 측량 · 낙차 '+target.drop.toFixed(1)+'m'
    }else if(target.kind==='drill'){
      // This surface has no voxel depth. Sample the local slope instead,
      // retaining the surveyed core at the center if the terrain seed changes.
      if(range>1.5&&ground.slope(x,z)>.3)return hint('급경사 · 빙맥 중심 1.5m 안으로 이동')
      result.hint='Q 빙맥 시추'
    }else{
      result.hint='Q 운석 회수'
    }
    if(!passing&&!qPressed){
      result.ready=true
      return result
    }
    const {id,name,step,total}=target
    progress[id]=step
    result.advanced=true
    result.hint=name+' '+step+'/'+total+' 완료'
    if(step===total){
      const route=routes.find(r=>r.id===id)
      result.reward={id,items:{...route.items}}
    }
    return result
  }
  return {targets,update,reset,save:()=>({seed:ground.seed,...progress})}
}
