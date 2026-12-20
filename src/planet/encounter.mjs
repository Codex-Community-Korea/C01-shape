import { distance,wrap } from './terrain.mjs'
import {species} from './fieldguide.mjs'
import {waterAt} from './waterline.mjs'

// The host owns flight equipment. An observation never modifies ship statistics.
export function createEncounter(ground, home={x:144,z:134}, saved, animal=species[0], occupied=[]) {
  const id=(animal.key==='red'?'shell':animal.key)+':'+ground.seed+':'+wrap(home.x)+':'+wrap(home.z)
  let observed=saved?.id===id && saved.observed===true
  let anchor={...home}, lastWater, lastLake
  let calm=0, pose='forage'
  // Only a real departure after being near counts. Loading a save or
  // moving a flooded anchor must not queue a greeting.
  let nearby=false, returned=false, replyTime=0
  const duration=1.2
  function relocate(water) {
    lastWater=water
    anchor=null
    for(let r=0;r<=36;r+=2) {
      const count=Math.max(1,Math.ceil(r*Math.PI))
      for(let i=0;i<count;i++){
        const a=2*Math.PI*i/count
        const x=wrap(home.x+Math.cos(a)*r),z=wrap(home.z+Math.sin(a)*r)
        const point={x,z}
        if(ground.height(x,z)>waterAt(ground,point,water)+.12 && ground.slope(x,z)<.4 && !occupied.some(p=>distance(p,point)<p.clearance)) {
          anchor=point
          return
        }
      }
    }
  }
  function update(p,speed,dt,water=-Infinity) {
    const lake=waterAt(ground)
    if(lastWater!==water || lastLake!==lake) {
      lastLake=lake
      const prior=anchor
      relocate(water)
      if(!anchor || !prior || distance(prior,anchor)>.001){
        calm=replyTime=0
        nearby=returned=false
      }
    }
    const range=anchor?distance(anchor,p):Infinity
    if(!anchor) pose='submerged'
    else if(range>7) pose='forage'
    else if(range<1.65 || Math.abs(speed)>.1) pose='shelter'
    else if(range>5.5) pose='watch'
    else pose='listen'
    calm=pose==='listen'?Math.min(.8,calm+dt):0
    if(calm>=.8-1e-9) {calm=.8;pose='reveal'}
    if(observed&&anchor&&dt>0){
      replyTime=Math.max(0,replyTime-dt)
      if(range<=5.5)nearby=true
      if(nearby&&range>7){
        returned=true
        nearby=false
        replyTime=0
      }
    }
    const canGreet=returned&&pose==='reveal'
    const reply=replyTime>0?1-replyTime/duration:0
    return {anchor,pose,range,calm,observed,canGreet,reply}
  }
  function greet(){
    if(!returned||pose!=='reveal')return false
    returned=false
    replyTime=duration
    return true
  }
  function examine() {
    if(pose!=='reveal'||observed) return null
    nearby=observed=true
    return {id,type:animal.key==='red'?'shell-observed':'species-observed',clue:animal.clue,source:animal.source,detail:animal.detail}
  }
  return {update,examine,greet,save:()=>({id,observed})}
}
