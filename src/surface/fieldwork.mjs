import {createFieldwork} from '../planet/fieldwork.mjs'
import {distance} from '../planet/terrain.mjs'

// K is a surface-only action. The world owns the drill, rover recorder and HUD.
export function createFieldSurvey(ground){
  const job=createFieldwork(ground)
  const sites=new Map(job.targets().map(t=>[t.id,t]))
  let revision=0,records=[],state

  function describe(player,riding,t,out){
    const range=t?distance(player,t):Infinity
    const driving=t?.id==='red'
    const onRoute=driving&&riding&&t.step>1
    const inZone=range<=5&&Math.abs(player.y-t.y)<4
    // Avoid prompting a newly landed pilot to board a rover across the pad.
    const near=onRoute?range<64:driving===riding?range<=12:inZone
    const showKey=near&&driving===riding&&(inZone||onRoute)&&
      t.action!=='mine'&&t.action!=='drive'
    let hint=''
    if(near){
      const ready=!out.advanced&&out.window&&out.meter>=out.window.min&&out.meter<=out.window.max
      const message=ready?'지금 누르세요':out.advanced?t.hint:out.hint
      hint=t.name+' '+t.step+'/'+t.total+' · '+(showKey?'K ':'')+message
    }
    state={target:t,action:t?.action??null,range,near,showKey,hint,
      meter:out.advanced?0:out.meter,window:out.advanced?null:out.window,
      turn:out.advanced?undefined:out.turn,records,archive:records.length===sites.size}
  }

  function reset(saved){
    job.reset(saved)
    const {progress}=job.save()
    // Only restore text for a completed site on this world and seed.
    const restored=new Map()
    if(Array.isArray(saved?.records)){
      for(const entry of saved.records){
        const site=sites.get(entry?.id)
        if(!site||progress[site.id]!==site.total||restored.has(site.id))continue
        const {record}=entry
        if(typeof record==='string'&&record.length>0&&record.length<=200&&!/[<>]/.test(record)){
          restored.set(site.id,{id:site.id,name:site.name,record})
        }
      }
    }
    records=[...restored.values()]
    revision=Object.values(progress).reduce((sum,n)=>sum+n,0)
    describe(null,false,null,{meter:0,window:null})
  }

  function step(player,input,dt,{riding=false,heading,survey,minedIce,siteId}={}){
    // A successful foot drill hit can be closer to another habitat than to
    // the marked ice vein. The field module validates both hit distances.
    if(!riding&&minedIce)siteId=job.targets().find(t=>t.action==='mine')?.id??siteId
    const out=job.update({
      x:player.x,y:player.y,z:player.z,speed:player.speed,grounded:player.grounded,
      yaw:heading,riding,survey,minedIce,siteId,
      pressed:input.pressed?.has('KeyK'),held:input.held?.has('KeyK')
    },dt)
    let target=out.target
    if(out.advanced){
      revision++
      if(out.reward)records=[...records,{...out.reward,name:target.name}]
      // The event refers to the step just taken. The HUD and map follow the next one.
      target=job.targets().find(t=>t.id===target.id)??null
    }
    describe(player,riding,target,out)
    return out
  }
  function save(){
    return {...job.save(),records:records.map(r=>({...r})),archive:state.archive}
  }
  reset()
  return {reset,step,save,targets:job.targets,get state(){return state},get revision(){return revision}}
}
