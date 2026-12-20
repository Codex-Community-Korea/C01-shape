import {createFieldwork} from '../planet/fieldwork.mjs'
import {SIZE} from '../planet/terrain.mjs'
import {signal} from '../planet/districts.mjs'

// K is a surface-only action. The world owns the drill, rover recorder and HUD.
export function createFieldSurvey(ground,resources){
  const job=createFieldwork(ground,resources)
  const size=ground.size??SIZE
  const outer=size===1536
  const delta=v=>v-size*Math.round(v/size)
  const distance=(a,b)=>Math.hypot(delta(a.x-b.x),delta(a.z-b.z))
  // Targets are only the currently visible and unfinished districts.
  const siteCount=Object.keys(job.save().progress).length
  let revision=0,records=[],state

  function describe(player,riding,t,out){
    const range=t?distance(player,t):Infinity
    const driving=t?.id==='red'
    const onRoute=driving&&riding&&t.step>1
    const inZone=range<=5&&Math.abs(player.y-t.y)<4
    // Avoid prompting a newly landed pilot to board a rover across the pad.
    const near=(outer&&t)||onRoute?range<64:driving===riding?range<=12:inZone
    const showKey=near&&!out.needSpace&&driving===riding&&(inZone||onRoute)&&
      t.action!=='mine'&&t.action!=='drive'
    let hint=''
    if(near){
      const ready=!out.advanced&&out.window&&out.meter>=out.window.min&&out.meter<=out.window.max
      const message=ready?'지금 누르세요':out.advanced?t.hint:out.hint
      hint=t.name+' '+t.step+'/'+t.total+' · '+(showKey?'K ':'')+message
    }
    state={target:t,action:t?.action??null,range,near,showKey,hint,needSpace:!!out.needSpace,
      signal:out.advanced?null:out.signal,
      bearing:out.advanced?undefined:out.bearing,
      heightDelta:out.advanced?undefined:out.heightDelta,
      waterDelta:out.advanced?undefined:out.waterDelta,
      meter:out.advanced?0:out.meter,window:out.advanced?null:out.window,
      turn:out.advanced?undefined:out.turn,records,archive:records.length===siteCount}
  }

  function reset(saved){
    job.reset(saved)
    const {progress,discovered=[]}=job.save()
    // Keep the player's journal order, using only validated completion text.
    const completed=new Map(job.records().map(r=>[r.id,r]))
    records=[]
    if(Array.isArray(saved?.records)){
      for(const entry of saved.records){
        const record=completed.get(entry?.id)
        if(!record)continue
        records.push(record)
        completed.delete(record.id)
      }
    }
    records.push(...completed.values())
    revision=Object.values(progress).reduce((sum,n)=>sum+n,discovered.length)
    describe(null,false,null,{meter:0,window:null})
  }

  function step(player,input,dt,{riding=false,heading,survey,minedIce,recoveredIce,siteId}={}){
    const discovered=outer&&Number.isFinite(dt)&&dt>0?job.visit(player):null
    if(discovered)revision++
    // A successful foot drill hit can be closer to another habitat than to
    // the marked ice vein. The field module validates both hit distances.
    if(!riding&&minedIce)siteId=job.targets().find(t=>t.action==='mine')?.id??siteId
    const out=job.update({
      x:player.x,y:player.y,z:player.z,speed:player.speed,grounded:player.grounded,
      yaw:heading,riding,survey,minedIce,recoveredIce,siteId,
      pressed:input.pressed?.has('KeyK'),held:input.held?.has('KeyK')
    },dt)
    out.discovered=discovered
    if(discovered)out.discovery=ground.districts?.find(site=>site.name===discovered)?.id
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
  return {reset,step,save,targets:job.targets,seen:job.seen,interrupt:job.interrupt,steps:job.steps,
    signal:player=>outer?signal(player,job.seen):'',
    get state(){return state},get revision(){return revision}}
}
