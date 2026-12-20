import {flightTick,chargeBoost} from '../pilot/flight.mjs'
import {createPursuit} from './pursuit.mjs'

const origin={x:433,y:62,z:-125}
const entry=330, exit=1580, min=12, max=65, required=2

// One description supplies the contact volumes and visible pressure hull.
export function keplerHull(){
  const metal=[],lamps=[],hard=[]
  function part(x,y,d,w,h,l,color,solid=false,light=false) {
    const list=light?lamps:metal
    list.push({x,y,d,w,h,l,color})
    if(solid)hard.push({x,y,d,w:w/2,h:h/2,l:l/2})
  }
  for(const side of [-1,1]) {
    part(side*82,0,955,90,136,1250,0x23394b,true)
    part(side*140,0,955,26,94,1210,0x526379,true)
    for(let i=0;i<25;i++) {
      const d=entry+25+i*50
      part(side*36,0,d,2,108,48,i%3===0?0x7a8791:0x42596e,true)
      part(side*110,73,d,66,10,42,0x52677e,true)
      part(side*155,-8,d,6,72,30,0x30465e,true)
      part(side*33.5,0,d-20,3,116,5,0x83929e,true)
      for(const sign of [-1,1]) {
        part(side*34.7,sign*21,d,1,3,32,0x172635)
        part(side*34,sign*21,d,.65,.8,20,0x73ebff,false,true)
        part(side*34,sign*41,d,.8,11,20,0x293948)
        part(side*34,sign*45,d,.9,1.5,14,0xffb164,false,true)
        part(side*32,sign*6,d-20,.5,3,1.2,0x99f7ff,false,true)
      }
      if(i%3===0) {
        part(0,side*65,d,104,10,12,0x536477,true)
        part(0,side*59.7,d,26,.7,3,0xacf5ff,false,true)
      }
    }
    for(const edge of [entry,exit]) {
      part(side*81,0,edge,87,126,4,0x527085,true)
      part(side*42,0,edge,5,110,7,0xffbb6e,false,true)
      for(let i=0;i<6;i++)part(side*(57+i*10),0,edge,5,80,7,0x233542)
    }
  }
  function contact(ship) {
    const x=ship.x-origin.x,y=ship.y-origin.y,d=origin.z-ship.z
    const pad=ship.hitRadius??1.4
    if(d<entry-6 || d>exit+6 || (Math.abs(x)<32-pad && Math.abs(y)<60-pad)) return false
    for(const box of hard) {
      const dx=x-box.x,dy=y-box.y,dz=box.d-d
      const a=box.w+pad-Math.abs(dx),b=box.h+pad-Math.abs(dy),c=box.l+pad-Math.abs(dz)
      if(Math.min(a,b,c)<=0)continue
      if(a<=b && a<=c)ship.x+=Math.sign(dx||1)*(a+.02)
      else if(b<=c)ship.y+=Math.sign(dy||1)*(b+.02)
      else ship.z+=Math.sign(dz||1)*(c+.02)
      ship.speed=ship.vy=0
      return true
    }
    return false
  }
  return {metal,lamps,contact,origin}
}

function lead(d) {
  const wave=d/113, swing=d/61
  return {x:origin.x+9*Math.sin(wave)+3*Math.sin(swing),
    y:origin.y+7*Math.sin(d/132)+2*Math.cos(d/49),z:origin.z-d,
    bearing:Math.atan(9*Math.cos(wave)/113+3*Math.cos(swing)/61),
    min,max,required}
}


// This is always a simulator pilot. Never load the campaign frame, consumables
// or armament, and never issue a return ticket from a free-flight event.
export function createKepler({index=0,modules={},event='pursuit'}={}){
  const pilot=createPursuit({index,modules})
  const chase=event==='pursuit'
  const {contact}=keplerHull()
  let run,target,result,carry
  function restart(){
    const s=pilot.restart()
    Object.assign(s,origin)
    target=null
    result=null
    carry=0
    run={event,entry,exit,running:false,elapsed:0,travel:chase?20:0,
      range:0,tracked:0,lock:false,contacts:0,score:0,entered:false,
      impact:0,offset:0,leadSpeed:0}
    if(chase)measure(s)
    return s
  }
  function measure(s){
    target=lead(run.travel)
    const x=target.x-s.x,y=target.y-s.y,d=s.z-target.z
    run.range=Math.hypot(x,y,d)
    run.ahead=d*Math.cos(target.bearing)+x*Math.sin(target.bearing)
    const aim=(d*Math.cos(s.bearing)+x*Math.sin(s.bearing))/Math.max(.001,run.range)
    run.lock=run.range>=min&&run.range<=max&&run.ahead>7&&aim>.979
    Object.assign(target,{distance:run.range,inRange:run.lock,held:run.tracked,speed:run.leadSpeed})
  }
  function finish(outcome,reason){
    result??={mode:event,outcome,reason,elapsed:run.elapsed,score:run.score,index,practice:true}
    return result
  }
  function tick(input){
    const s=pilot.ship
    const guide=chase?target:{x:origin.x,y:origin.y,z:s.z-95}
    if(input.z>0||input.boost||input.rise||s.speed>.1)run.running=true
    const controls={...input,fire:false,guide}
    if(chase&&run.running){
      run.leadSpeed=Math.min(s.maxSpeed*.76,run.leadSpeed+(.72*s.acceleration+23)*flightTick)
      // G follows the lead. Releasing the throttle, steering or braking still
      // takes priority, and a pilot can always race manually without G.
      if(input.align&&input.z>0&&!input.x&&!input.boost){
        const wanted=run.leadSpeed+Math.max(-48,Math.min(75,(run.ahead-30)*2))
        controls.z=s.speed>wanted+6?-.55:s.speed>wanted?0:1
      }
    }
    pilot.step(controls,flightTick)
    if(!input.boost)chargeBoost(s,flightTick*12)
    if(!run.running)return
    run.elapsed+=flightTick
    run.impact=Math.max(0,run.impact-flightTick)
    let struck=contact(s)
    run.offset=Math.hypot(s.x-origin.x,s.y-origin.y)
    const depth=origin.z-s.z
    if(!chase){
      const inside=Math.abs(s.x-origin.x)<32&&Math.abs(s.y-origin.y)<60
      if(run.travel<entry&&depth>=entry)run.entered=inside
      if(depth<entry||!inside)run.entered=false
      run.travel=depth
      if(depth>=exit)finish(run.entered?'success':'failure',run.entered?'through':'bypass')
      else if(depth>=entry+65&&!run.entered)finish('failure','bypass')
    }else{
      run.travel+=run.leadSpeed*flightTick
      measure(s)
      if(run.range<6){
        const gap=Math.max(.001,run.range),separation=6.01-gap
        s.x+=(s.x-target.x)/gap*separation
        s.y+=(s.y-target.y)/gap*separation
        s.z+=(s.z-target.z)/gap*separation
        s.speed=Math.min(s.speed,run.leadSpeed*.82)
        struck=true
      }
      if(run.lock&&run.travel>entry&&run.travel<exit)run.tracked+=flightTick
      run.score=Math.round(Math.min(required,run.tracked)*100)
      if(run.travel>exit||run.range>230||run.elapsed>22){
        const tracked=run.travel>exit&&run.range<=max&&run.ahead>0&&run.tracked+1e-9>=required
        finish(tracked?'success':'failure',tracked?'tracked':'lost')
      }
    }
    if(struck){
      if(!run.impact)run.contacts++
      run.impact=.55
    }
  }
  restart()
  return {
    restart,abort:()=>finish('abort','abort'),
    step(input={},dt=1/60){
      if(!Number.isFinite(dt)||dt<=0)return result
      carry+=Math.min(.25,dt)
      while(!result&&carry+1e-9>=flightTick){tick(input);carry-=flightTick}
      return result
    },
    get event(){return run},get mode(){return event},
    get ship(){return pilot.ship},get target(){return target},
    get score(){return run.score},get elapsed(){return run.elapsed},
    get roll(){return pilot.roll},get result(){return result},get hits(){return run.contacts}
  }
}
