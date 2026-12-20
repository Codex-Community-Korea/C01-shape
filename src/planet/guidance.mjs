import {SIZE, wrap, distance} from './terrain.mjs'
import {surveyPointLimit,segmentLimit} from './survey.mjs'

const valid=p=>Number.isFinite(p?.x)&&Number.isFinite(p.z)
const coord=n=>wrap(n)%SIZE
// Wrapping through delta() can round 4.1 down by a few ulps.
const crossingLimit=4.1-Number.EPSILON*SIZE

// A stroke starts over after boarding, a pause or a discontinuity. Isolated
// samples do not establish a passable trail. Older saves store x,z only.
function strokes(ground,trail){
  const result=[]
  let line=[],takeoff
  const count=Math.min(trail.length,surveyPointLimit)
  for(let i=0;i<count;i++){
    const raw=trail[i]
    if(!valid(raw)||raw.air||raw.grounded===false){
      if(line.length>1)takeoff=line
      line=[]
      continue
    }
    const x=coord(raw.x),z=coord(raw.z)
    const y=raw.y??ground.height(x,z)
    if(!Number.isFinite(y)){line=[];continue}
    const point={x,z,y,rover:!!raw.rover}
    const tail=line.at(-1)
    if(tail&&(raw.start||tail.rover!==point.rover||distance(tail,point)>segmentLimit||Math.abs(tail.y-y)>4))line=[]
    line.push(point)
    if(line.length===2){
      result.push({line,takeoff})
      takeoff=null
    }
  }
  return result
}

// Index only completed strokes: no shortcut between bends on a single road.
// A 6 m cell and its eight neighbours cover every possible 4.1 m crossing.
function build(ground,trail){
  const cells=new Map(),nodes=[]
  const cell=(x,z)=>Math.floor(coord(x)/6)+Math.floor(coord(z)/6)*(SIZE/6)
  function connect(a,b){
    const length=distance(a.point,b.point)
    a.links.push([b,length])
    b.links.push([a,length])
  }
  for(const {line,takeoff} of strokes(ground,trail)){
    const first=nodes.length
    for(const point of line){
      const node={point,line,links:[],cost:Infinity}
      if(nodes.length>first)connect(node,nodes.at(-1))
      // A short jump can be narrower than the crossing radius. Do not
      // reconnect its two lips as though they were a road junction.
      const landing=takeoff&&distance(point,line[0])<crossingLimit
      let match,range=crossingLimit
      for(let dx=-6;dx<=6&&range>0;dx+=6)for(let dz=-6;dz<=6&&range>0;dz+=6){
        const group=cells.get(cell(point.x+dx,point.z+dz))
        if(!group)continue
        for(const other of group){
          if(Math.abs(point.y-other.point.y)>2)continue
          if(landing&&other.line===takeoff&&distance(other.point,takeoff.at(-1))<crossingLimit)continue
          const gap=distance(point,other.point)
          if(gap<range){match=other;range=gap}
          if(!range)break
        }
      }
      if(match)connect(node,match)
      nodes.push(node)
    }
    for(let i=first;i<nodes.length;i++){
      const key=cell(nodes[i].point.x,nodes[i].point.z)
      if(!cells.has(key))cells.set(key,[])
      cells.get(key).push(nodes[i])
    }
  }
  return nodes
}

function nearest(nodes,position){
  let best,range=18
  for(const node of nodes){
    if(Number.isFinite(position.y)&&Math.abs(position.y-node.point.y)>=6)continue
    const gap=distance(node.point,position)
    if(gap<range){best=node;range=gap}
  }
  return best
}

// Work backwards from the pin, so moving the rover only needs a new entry
// point. Each successful relaxation records the next link towards the pin.
function directions(ground,trail,pin){
  const nodes=build(ground,trail)
  const end=nearest(nodes,pin)
  if(!end)return []
  end.cost=distance(end.point,pin)
  const queue=[end]
  while(queue.length){
    const node=queue.pop()
    for(const [other,length] of node.links){
      const cost=node.cost+length
      if(cost>=other.cost)continue
      if(Number.isFinite(other.cost))queue.splice(queue.indexOf(other),1)
      other.cost=cost
      other.next=node
      let lo=0,hi=queue.length
      while(lo<hi){
        const mid=(lo+hi)>>1
        if(queue[mid].cost>cost)lo=mid+1
        else hi=mid
      }
      queue.splice(lo,0,other)
    }
  }
  return nodes
}

// Free pins are transient. Call clear() on a new session or another manual
// destination. Only the rover HUD needs the intermediate waypoint.
export function createGuidance(ground){
  const state={pin:null}
  let cache
  function clear(){
    state.pin=null
    cache=null
  }
  function pin(p){
    if(!valid(p))return null
    clear()
    const siteId=typeof p.siteId==='string'&&p.siteId
    const postId=typeof p.postId==='string'&&p.postId
    if(!siteId&&!postId&&!p.home){
      state.pin={x:coord(Math.floor(p.x)),z:coord(Math.floor(p.z)),name:'탐사 핀'}
    }else{
      const x=coord(p.x),z=coord(p.z)
      const id=siteId?{siteId}:postId?{postId}:{home:true}
      const y=Number.isFinite(p.y)?p.y:ground.height(x,z)
      state.pin={...id,x,y,z,name:p.name||'탐사 핀'}
    }
    return state.pin
  }
  function guide(player,trail=[],destinations={}){
    const target=state.pin
    if(!target||!valid(player))return null
    let accessible=true
    const {posts,targets,records}=destinations
    // Resolve the selected object every time. A recovered station no longer
    // exists, while a field task may have moved to its next measurement site.
    if(target.postId||target.siteId){
      const next=target.postId?posts?.find(s=>s.id===target.postId)
        :targets?.find(t=>t.id===target.siteId)
      const done=target.siteId&&records?.some(r=>r.id===target.siteId)
      if(!next&&!done&&(target.postId?posts:targets)){
        clear()
        return {mode:'cancelled',target,next:null,meters:0,path:[]}
      }
      if(valid(next)){
        const x=coord(next.x),z=coord(next.z),y=next.y??ground.height(x,z)
        if(target.x!==x||target.z!==z||target.y!==y){
          Object.assign(target,{x,y,z})
          cache=null
        }
        if(next.name)target.name=next.name
      }
      accessible=target.siteId?!!done:next?.active===true&&!player.submerged
    }
    const meters=distance(player,target)
    const sameLevel=target.y==null||Math.abs(player.y-target.y)<5
    if(meters<7&&sameLevel&&accessible){
      clear()
      return {mode:'arrived',target,next:null,meters,path:[]}
    }
    const direct={mode:'direct',target,next:target,meters,path:[]}
    if(meters<17||!Array.isArray(trail)||trail.length<2)return direct
    // Ignore excess samples in malformed data just as survey restoration does.
    const count=Math.min(trail.length,surveyPointLimit),first=trail[0],last=trail[count-1]
    if(!cache||cache.trail!==trail||cache.count!==count||cache.first!==first||cache.last!==last){
      cache={trail,count,first,last,nodes:directions(ground,trail,target)}
    }
    const start=nearest(cache.nodes,player)
    if(!start?.next)return direct
    const path=[]
    for(let node=start;node;node=node.next)path.push(node.point)
    const turn=path.find(p=>distance(p,player)>=12)
    if(!turn)return direct
    return {mode:'trail',target,next:{...turn,name:'탐사로'},meters:distance(player,start.point)+start.cost,path}
  }
  return {state,pin,clear,guide}
}
