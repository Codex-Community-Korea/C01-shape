import {SIZE} from './terrain.mjs'

// Only the western meltwater basin has a surface. Keep it local to each
// running world and derive it from the garden clock after a save is loaded.
const basin={x:116,z:134}
const levels=new WeakMap()
function smooth(value,low){
  const t=Math.max(0,Math.min(1,(value-low)/(1-low)))
  return t*t*(3-2*t)
}

export function setWaterline(ground,t){
  if(t?.comet!==1){
    levels.delete(ground)
    return
  }
  // Match the mean plane in art/biosphere.mjs. Ripples affect light only.
  const fill=smooth(t.impact??0,.05)
  const drop=.31*fill+.095*(1-fill)*(1-smooth(t.water??.65,.65))
  levels.set(ground,ground.height(basin.x,basin.z)+.28-drop)
}

// With no point, return the basin level for changes that may affect a
// previously rejected relocation candidate. Callers compare ground Y in m.
export function waterAt(ground,p,water=-Infinity){
  const lake=levels.get(ground)
  if(lake===undefined)return water
  if(p===undefined)return Math.max(water,lake)
  const size=ground.size??SIZE
  const dx=p.x-basin.x,dz=p.z-basin.z
  if(Math.abs(dx-size*Math.round(dx/size))>12||Math.abs(dz-size*Math.round(dz/size))>11)return water
  return Math.max(water,lake)
}
