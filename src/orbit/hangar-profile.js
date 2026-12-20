import { PREFIX } from '../campaign/slots.mjs'

const fleetKey=PREFIX+'hangar.v1', lessonKey=PREFIX+'pilot'
const fresh=()=>({cash:125000,owned:[0],pick:0,best:{},trained:false})

function read(ships){
 const profile=fresh()
 try{profile.trained=localStorage.getItem(lessonKey)==='1'}catch{}
 try{
  const data=JSON.parse(localStorage.getItem(fleetKey)||'{}')
  if(Number.isSafeInteger(data.cash)&&data.cash>=0)profile.cash=data.cash
  if(Array.isArray(data.owned))profile.owned=[...new Set([0,...data.owned.filter(i=>Number.isInteger(i)&&ships[i])])]
  if(profile.owned.includes(data.pick))profile.pick=data.pick
  for(const [k,v] of Object.entries(data.best||{}))if(Number.isFinite(v)&&v>0)profile.best[k]=v
 }catch{}
 return profile
}

// The hangar also opens from a chapter's pause menu. Keep its temporary
// purchases across training runs, without sharing mutable data with the pilot.
export function hangarProfiles(G,ships){
 let campaign,preview
 const isolated=()=>G.noSave||G.testMode
 return {
  select(){
   if(!isolated()){
    preview=null
    return campaign??=read(ships)
   }
   if(!preview){
    const source=G.testMode||!campaign ? fresh() : campaign
    preview={...source,owned:[...source.owned],best:{...source.best}}
   }
   return preview
  },
  save(profile){
   if(isolated()||profile!==campaign)return
   const {cash,owned,pick,best}=profile
   try{localStorage.setItem(fleetKey,JSON.stringify({cash,owned,pick,best}))}catch{}
  },
  completeLesson(profile){
   profile.trained=true
   if(isolated()||profile!==campaign)return
   try{localStorage.setItem(lessonKey,'1')}catch{}
  }
 }
}
