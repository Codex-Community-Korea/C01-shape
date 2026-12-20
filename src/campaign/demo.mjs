import {testCheckpoint} from './teststate.mjs'
import {costs} from '../surface/economy.mjs'

// The seeding code is shared, never the developer session or its permissions.
const field=Object.freeze({x:138.35,z:143.15,radius:24})
export const demoField=field

export function demoStart(id='repair'){
  if(id!=='repair'&&id!=='launch')return null
  const repair=id==='repair'
  const {test,...saved}=testCheckpoint({id:repair?'ground':'escape',ship:0})
  saved.demo=id
  saved.player.yaw=.84
  if(repair){
    // Two salvaged parts leave one nearby scoop of dust before the first repair.
    saved.economy.bag.scrap=costs.repair.scrap
    saved.economy.depleted.push('scrap-1','scrap-2')
  }
  return saved
}

export function demoLimit(p){
  const dx=p.x-field.x,dz=p.z-field.z,r=Math.hypot(dx,dz)
  if(!Number.isFinite(r))return {x:field.x,z:field.z,outside:true}
  if(r<=field.radius)return {x:p.x,z:p.z,outside:false}
  const factor=field.radius/r
  return {x:field.x+dx*factor,z:field.z+dz*factor,outside:true}
}

const commands=new Set(['KeyE','KeyF','KeyQ','Space','Enter'])
export function demoInput(input){
  input.story=false
  for(const keys of [input.pressed,input.held]){
    if(!keys)continue
    if(keys.has('KeyX'))keys.add('KeyE')
    for(const code of keys)if(!commands.has(code))keys.delete(code)
  }
  return input
}
