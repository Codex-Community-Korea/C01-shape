import {Vector3} from 'three'
import {delta} from '../planet/terrain.mjs'
import {el,show} from './ui.mjs'
const point=new Vector3()

export function pinpoint(camera,ground,player,item,label,heading){
  show('pin',!!item)
  if(!item)return
  const dx=delta(item.x-player.x),dz=delta(item.z-player.z)
  const x=player.x+dx,z=player.z+dz
  camera.updateMatrixWorld()
  point.set(x,ground.height(x,z)+.92,z).project(camera)
  const angle=Math.atan2(dx,-dz)-heading
  const behind=point.z>1||Math.cos(angle)<-.35
  let nx=point.x,ny=point.y
  if(behind){
    nx=Math.sin(angle)*.78
    ny=-.41
    if(Math.abs(nx)<.20)nx=.29
  }
  const pin=el('pin')
  const right=Math.max(82,innerWidth-82)
  const bottom=innerHeight*(document.body.classList.contains('touch')?.61:.72)
  pin.style.left=Math.max(82,Math.min(right,(1+nx)*innerWidth*.5))+'px'
  pin.style.top=Math.max(Math.min(138,innerHeight*.32),Math.min(bottom,(1-ny)*innerHeight*.5))+'px'
  const metric=Math.hypot(dx,dz)
  pin.querySelector('b').textContent=(behind?'↶ ':'')+label+'  '+metric.toFixed(metric<10?1:0)+' m'
}
