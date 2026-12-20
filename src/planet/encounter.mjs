import { distance,wrap } from './terrain.mjs'
import {species} from './fieldguide.mjs'

// The host owns flight equipment. An observation never modifies ship statistics.
export function createEncounter(ground, home={x:144,z:134}, saved, animal=species[0], occupied=[]) {
  const id=(animal.key==='red'?'shell':animal.key)+':'+ground.seed+':'+wrap(home.x)+':'+wrap(home.z)
  let observed=saved?.id===id && saved.observed===true
  let anchor={...home}, lastWater
  let calm=0, pose='forage'
  function relocate(water) {
    lastWater=water
    anchor=null
    for(let r=0;r<=36;r+=2) {
      const count=Math.max(1,Math.ceil(r*Math.PI))
      for(let i=0;i<count;i++){
        const a=2*Math.PI*i/count
        const x=wrap(home.x+Math.cos(a)*r),z=wrap(home.z+Math.sin(a)*r)
        if(ground.height(x,z)>water+.12 && ground.slope(x,z)<.4 && !occupied.some(p=>distance(p,{x,z})<p.clearance)) {
          anchor={x,z}
          return
        }
      }
    }
  }
  function update(p,speed,dt,water=-Infinity) {
    if(lastWater!==water) {
      const prior=anchor
      relocate(water)
      if(!anchor || !prior || distance(prior,anchor)>.001) calm=0
    }
    const range=anchor?distance(anchor,p):Infinity
    if(!anchor) pose='submerged'
    else if(range>7) pose='forage'
    else if(range<1.65 || Math.abs(speed)>.1) pose='shelter'
    else if(range>5.5) pose='watch'
    else pose='listen'
    calm=pose==='listen'?Math.min(.8,calm+dt):0
    if(calm>=.8-1e-9) {calm=.8;pose='reveal'}
    return {anchor,pose,range,calm,observed}
  }
  function examine() {
    if(pose!=='reveal'||observed) return null
    observed=true
    return {id,type:animal.key==='red'?'shell-observed':'species-observed',clue:animal.clue,source:animal.source,detail:animal.detail}
  }
  return {update,examine,save:()=>({id,observed})}
}
