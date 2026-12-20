// KITE's four installed parts and three independent pilot choices.
// The immutable sortie code only describes parts already installed on Mars.
export const partKeys=['engine','gyro','shield','missile']
export const frames=['standard','tank','compact','speed','assault']
export const weapons=['guided','laser','scatter']
export const barriers=['ice','reflect','pulse']
const required=['','shield','gyro','engine','missile']
export function decodeFit(value=''){
  if(typeof value!=='string'||!/^0[0-2]{4}(?:[0-2]{2}[0-4]?)?$/.test(value)) value='00000000'
  const modules=Object.fromEntries(partKeys.map((key,i)=>[key,+value[i+1]]))
  const {gyro,shield,missile}=modules
  const frame=modules[required[value[7]]]?frames[value[7]]:'standard'
  const weapon=missile===2&&value[5]?weapons[value[5]]:'guided'
  const barrier=shield===2&&value[6]==='1'?'reflect':shield&&gyro&&value[6]==='2'?'pulse':'ice'
  const fit=value.slice(0,5)+weapons.indexOf(weapon)+barriers.indexOf(barrier)+frames.indexOf(frame)
  return {modules,weapon,barrier,frame,fit}
}

export function encodeFit(upgrades={},choices={}){
  const selected=typeof choices==='string'?decodeFit(choices):choices
  const parts=partKeys.map(key=>upgrades?.[key]??0)
  if(!parts.every(level=>Number.isInteger(level)&&level>=0&&level<=2))
    throw new RangeError('Invalid installed part level')
  const choice=(options,key)=>Math.max(0,options.indexOf(selected?.[key]))
  return decodeFit('0'+parts.join('')+choice(weapons,'weapon')+
    choice(barriers,'barrier')+choice(frames,'frame')).fit
}

export function matchesFit(fit,modules){
  if(typeof fit!=='string'||!/^0[0-2]{6}[0-4]$/.test(fit))return false
  return decodeFit(fit).fit===fit && partKeys.every((key,i)=>(modules[key]??0)===Number(fit[i+1]))
}

export function applyFrame(ship,frame){
  if(ship.index!==0 || ship.elapsed || ship.kiteFrame)return ship
  if(!ship.modules[required[frames.indexOf(frame)]])frame='standard'
  ship.kiteFrame=frame
  const {engine,gyro}=ship.modules
  ship.maxSpeed=244*(1+.18*engine)
  ship.acceleration=67*(1+.30*engine)
  ship.turn=79*(1+.24*gyro)*Math.PI/180
  ship.stability=98*(1+.4*gyro)
  ship.grip=8.4*ship.stability/98
  ship.hitRadius=frame==='compact'?1.12:1.4
  ship.damageScale=frame==='tank'?.65:1
  if(frame==='tank'){ship.shield+=2;ship.maxSpeed*=.88}
  if(frame==='compact')ship.turn*=1.15
  if(frame==='speed'){ship.maxSpeed*=1.15;ship.acceleration*=1.12}
  if(frame==='assault')ship.ammo+=4
  return ship
}
