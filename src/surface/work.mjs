import {costs,labels,resources,collect,repair,upgrade,createEconomy} from './economy.mjs'
import {distance,delta} from '../planet/terrain.mjs'

const colours={scrap:'#f6b66c',dust:'#f68665',iron:'#dcc4a4',quartz:'#adabfd',ice:'#86e9ff'}
const modules=['engine','gyro','shield']
export const reach=2.85
export const affordable=(e,id)=>Object.entries(costs[id]).every(([k,n])=>e.bag[k]>=n)
export const bill=id=>Object.entries(costs[id]).map(([k,n])=>labels[k]+' '+n).join(' · ')
const available=(e,item)=>!e.depleted.includes(item.id)
export function chooseTarget(e,p,ramp,tracking){
  const nearRamp=distance(p,ramp)<=reach
  const canFix=affordable(e,'repair')
  if(!e.repaired&&canFix)return {...ramp,id:'repair',label:'기체 수리',near:nearRamp}
  const next=tracking&&costs[tracking]?tracking:!e.repaired?'repair':null
  if(tracking&&!modules.includes(tracking)&&affordable(e,tracking))return {...ramp,id:'construct',label:labels[tracking]+' 건설',near:true}
  if(tracking&&affordable(e,tracking))return {...ramp,id:'install',label:labels[tracking]+' 장착',near:nearRamp}
  const needed=next&&Object.keys(costs[next]).filter(key=>e.bag[key]<costs[next][key])
  const nodes=resources.filter(r=>available(e,r)).map(r=>({...r,d:distance(p,r)})).sort((a,b)=>a.d-b.d)
  const node=nodes.find(r=>needed?.includes(r.kind))??nodes[0]
  const focus=node
  if(!focus)return {...ramp,id:'dock',label:'기체 탑승',near:nearRamp}
  return {...focus,near:focus.d<=reach,label:labels[focus.kind]}
}
export function cargo(e){
  return Object.entries(e.bag).filter(([key,n])=>n||(!e.repaired&&key in costs.repair)).map(([key,n])=>
    '<span><i style="--tint:'+colours[key]+'"></i>'+labels[key]+' <b>'+n+'</b></span>').join('')
}
export function checklist(e,id){
  return Object.entries(costs[id]).map(([key,n])=>
    '<span class="'+(e.bag[key]>=n?'done':'')+'">'+labels[key]+' <b>'+e.bag[key]+'/'+n+'</b></span>').join('')
}
export function createWork({radio,toast}){
  let economy,target,job,tracking
  function reset(saved){
    economy=saved??createEconomy()
    job=target=tracking=null
  }
  function focus(board){
    target=chooseTarget(economy,board.pilot,board.ramp.end,tracking)
  }
  function result(res,sound){
    radio.play(res.ok?sound:'error')
    toast(res.message)
    if(res.ok&&sound!=='mine')tracking=null
    return res.ok
  }
  function install(id){
    if(!modules.includes(id))return false
    const res=upgrade(economy,id)
    if(!res.ok&&!economy.upgrades[id])tracking=id
    return result(res,'build')
  }
  function step(board,input,dt){
    if(board.phase!=='walking'){job=null;return false}
    const p=board.pilot
    focus(board)
    if(job&&(!p.grounded||p.speed>.05||!target.near||target.id!==job.id))job=null
    if(target.id==='construct'){job=null;return false}
    if(target.id==='install'){
      job=null
      if(input.pressed.has('KeyE')){
        if(target.near)return install(tracking)
        toast('기체 발판에서 장착할 수 있습니다.')
      }
      return false
    }
    if(!job&&(input.pressed.has('KeyE')||input.held.has('KeyE'))){
      if(p.grounded&&target.near&&target.id!=='dock'&&p.speed<.05){
        job={id:target.id,progress:0,repairing:target.id==='repair'}
        radio.play('scan')
      }else if(input.pressed.has('KeyE')){
        toast(!target.near?'표시된 지점에서 2.8 m 안으로 접근하세요.':'발을 땅에 붙이고 멈춰 주세요.')
      }
    }
    if(!job)return false
    p.heading=Math.atan2(delta(target.x-p.x),delta(p.z-target.z))
    job.progress+=dt/(job.repairing?1.45:.66)
    if(job.progress<1)return false
    const done=job.repairing?result(repair(economy),'repair'):result(collect(economy,job.id),'mine')
    job=null
    focus(board)
    return done
  }
  reset()
  return {reset,focus,step,install,cancel(){job=null},track(id){tracking=id},
    get economy(){return economy},get target(){return target},get job(){return job},get tracking(){return tracking}}
}
