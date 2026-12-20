import {distance,wrap,SIZE} from './terrain.mjs'

const dock={x:134.55,z:142.4}
const capacity=8, minGap=4, reach=19, radius=10, epsilon=1e-8
const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z)
const normalize=n=>wrap(n)===SIZE?0:wrap(n)
const point=({x,z})=>({x:normalize(x),z:normalize(z)})

// Separate from the three survey kits. The host handles the dock supply,
// inventory and X input. Only a live relay can extend the oxygen line.
export function createRelays(ground){
  const relays=[]
  const state={relays}
  function reconnect(){
    for(const r of relays)r.connected=false
    const queue=[dock]
    for(let i=0;i<queue.length;i++){
      for(const r of relays){
        if(r.connected||distance(queue[i],r)>reach+epsilon)continue
        r.connected=true
        queue.push(r)
      }
    }
  }
  function fits(p){
    return relays.length<capacity&&distance(dock,p)>=minGap-epsilon&&
      relays.every(r=>distance(p,r)>=minGap-epsilon)
  }
  function place(p){
    if(!valid(p)||p.grounded===false)return false
    const next=point(p)
    if(!fits(next))return false
    if(distance(dock,next)>reach+epsilon&&
      !relays.some(r=>r.connected&&distance(next,r)<=reach+epsilon))return false
    relays.push(next)
    reconnect()
    return true
  }
  function remove(p){
    if(!valid(p))return false
    let index=-1,nearest=3
    for(const [i,r] of relays.entries()){
      const d=distance(p,r)
      if(d<nearest){nearest=d;index=i}
    }
    if(index<0)return false
    relays.splice(index,1)
    reconnect()
    return true
  }
  function active(p){
    return !!valid(p)&&relays.some(r=>r.connected&&distance(p,r)<=radius+epsilon&&
      (p.y==null||Math.abs(p.y-ground.height(r.x,r.z))<10))
  }
  function save(){
    return {v:1,seed:ground.seed,relays:relays.map(point)}
  }
  function reset(saved){
    relays.length=0
    if(saved?.v!==1||saved.seed!==ground.seed||!Array.isArray(saved.relays))return
    // Restore isolated stations too. Their power depends on the entire graph.
    for(const p of saved.relays){
      if(!valid(p))continue
      const next=point(p)
      if(fits(next))relays.push(next)
      if(relays.length===capacity)break
    }
    reconnect()
  }
  return {state,place,remove,active,save,reset}
}
