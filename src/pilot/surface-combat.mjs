import {
  BoxGeometry, CircleGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial,
  Raycaster, RingGeometry, Vector2, Vector3
} from 'three'
import {createSurfaceArms} from './surface-arms.mjs'

// Profiles belong to the round, so changing tools cannot change a round in flight.
const tools=[
  {name:'레일건',range:90,speed:150,power:36,period:.45,color:0x67ecff,pierce:true},
  {name:'펄스 소총',range:60,speed:50,power:7,period:.09,color:0xff974a,auto:true},
  {name:'산탄총',range:36,speed:30,power:10,period:.58,color:0xd68aff,auto:true,spread:true},
  {name:'충격포',range:24,speed:20,power:42,period:.86,color:0xffdf51,blast:4}
]
const up=new Vector3(0,1,0)
const forward=new Vector3(0,0,1)
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v))

// Distance to first entry on a swept segment, including shots that start inside.
function entry(p,d,c,r) {
  const x=c.x-p.x,y=c.y-p.y,z=c.z-p.z
  const along=x*d.x+y*d.y+z*d.z
  const offset=x*x+y*y+z*z-r*r
  if (offset<=0) return 0
  if (along<=0 || offset>along*along) return Infinity
  return along-Math.sqrt(along*along-offset)
}

export function createSurfaceCombat(ctx) {
  const {scene,camera,ground,boarding,canvas,work}=ctx
  const pilot=boarding.pilot
  const state=ctx.combat={gun:0,aiming:false,shotAt:-Infinity,pitch:0,yaw:0}
  let arms,disposed=false
  const host=document.getElementById('hud'),sheet=document.getElementById('sheet')
  const events=new AbortController()
  const targets=new Set(),range=[],shots=[],flashes=[],cover=[]
  const root=new Group(),ray=new Raycaster(),cursor=new Vector2()
  const line=new BoxGeometry(1,1,1),ring=new RingGeometry(.83,1,32),dot=new CircleGeometry(.34,20)
  const paint=color=>new MeshBasicMaterial({color,side:DoubleSide,toneMapped:false})
  const colors=tools.map(tool=>paint(tool.color)),white=paint(0xe5faff),red=paint(0xff7252)
  const size=ground.size??288
  const nearest=(x,base)=>x-size*Math.round((x-base)/size)
  const local=p=>new Vector3(nearest(p.x,pilot.x),p.y,nearest(p.z,pilot.z))
  const active=()=>!disposed && boarding.phase==='walking' && !ctx.trip.riding && !work.job &&
    !document.hidden && !host?.hidden && (!sheet || sheet.hidden) &&
    ctx.suit.state.health>0 && ctx.isActive()
  let trigger=null,pressed=false,nextShot=0,previousTime,now=0,trainingHits=0
  let lastX=pilot.x,lastZ=pilot.z
  root.name='surface-ballistics'
  scene.add(root)

  // Only local practice discs are ever registered. Nothing in the campaign
  // receives a damage callback or a reward from this practice session.
  function registerTarget(target) {
    if (!target?.center || !(target.radius>0) || typeof target.hit!=='function')
      throw new TypeError('Expected a target center, radius and hit callback')
    targets.add(target)
    return ()=>targets.delete(target)
  }
  function center(target) {
    if (!targets.has(target) || target.protected || target.active===false) return
    if (range.length && !range.includes(target)) return
    const p=typeof target.center==='function'?target.center():target.center
    if (p && Number.isFinite(p.x+p.y+p.z)) return local(p)
  }
  function gatherCover() {
    cover.length=0
    const add=(p,height,radius)=>{
      if (p) cover.push({point:local({x:p.x,y:ground.height(p.x,p.z)+height,z:p.z}),radius})
    }
    const wildlife=ctx.nature?.state
    if (wildlife?.animals) for (const animal of wildlife.animals) add(animal.anchor,.85,1.45)
    else add(wildlife?.anchor,.85,1.45)
    for (const building of work.economy.buildings??[]) add(building,1.2,1.65)
    for (const site of ctx.base?.sites??[]) add(site,1.2,site.radius??1.6)
    for (const site of ctx.camp?.sites??[]) add(site,1.2,site.radius??1.6)
    add(ctx.trip.park,.8,1.55)
    add(boarding.ship,1.75,3.1)
    if(ctx.jelly?.visible)cover.push({point:local(ctx.jelly.position).addScaledVector(up,.4),radius:.58})
    if(ctx.crew.lumi.visible)cover.push({point:local(ctx.crew.lumi.position),radius:.34})
  }
  function obstruction(p,d,length) {
    let end=Infinity
    for (const body of cover) end=Math.min(end,entry(p,d,body.point,body.radius))
    const span=Math.min(length,end),steps=Math.max(1,Math.ceil(span/.28))
    for (let i=1;i<=steps;i++) {
      const t=span*i/steps
      const x=p.x+d.x*t,z=p.z+d.z*t,h=p.y+d.y*t-ground.height(x,z)
      if (h<=0 || (h<2 && ctx.residents?.near?.(x,z,.51))) return t
    }
    return end
  }
  function clearLine(a,b) {
    const d=b.clone().sub(a),length=d.length()
    return obstruction(a,d.normalize(),length)>=length
  }

  // Optional paper targets, local to this practice session. No campaign
  // entities, mining stock or mission progress are created or modified.
  function closeRange() {
    if (range.length) clearShots()
    for (const target of range) {
      targets.delete(target)
      root.remove(target.face)
    }
    range.length=0
    trainingHits=0
  }
  function placeRange() {
    if (!state.aiming || !active()) return
    clear()
    closeRange()
    clearShots()
    const d=camera.getWorldDirection(new Vector3())
    d.y=0
    d.normalize()
    for (const [depth,side] of [[9,-1.6],[12,0],[15,1.6]]) {
      const x=pilot.x+depth*d.x-side*d.z,z=pilot.z+depth*d.z+side*d.x
      const face=new Mesh(ring,white)
      face.add(new Mesh(dot,red))
      face.scale.setScalar(.66)
      face.position.set(x,ground.height(x,z)+1.55,z)
      root.add(face)
      const target={face,center:face.position,radius:.66,health:36,ready:0,
        hit({damage}) {
          trainingHits++
          target.health-=damage
          target.face.material=red
          target.ready=now+(target.health<=0?.95:.09)
          if (target.health<=0) target.active=face.visible=false
        }}
      range.push(target)
      registerTarget(target)
    }
  }

  const hud=document.createElement('div')
  hud.id='surfacePractice'
  hud.style.cssText='position:absolute;right:var(--right,2%);top:34%;display:none;gap:4px;pointer-events:auto;color:#e5faff;font:600 12px system-ui'
  const button=action=>{
    const b=document.createElement('button')
    b.type='button'
    b.style.cssText='padding:7px 10px;background:#0a1a2ddb;color:inherit;border:1px solid #9ddbf86b;border-radius:5px;font:inherit;touch-action:manipulation'
    b.onclick=()=>{action();b.blur()}
    hud.append(b)
    return b
  }
  const select=button(cycle),practice=button(placeRange),drill=button(lower)
  select.setAttribute('aria-keyshortcuts','Shift+Y')
  drill.setAttribute('aria-keyshortcuts','1')
  host?.append(hud)
  function clear() {
    trigger=null
    pressed=false
  }
  function lower() {
    clear()
    if(!state.aiming)return false
    state.aiming=false
    closeRange()
    clearShots()
    ctx.aim?.clear()
    nextShot=0
    return true
  }
  function cycle() {
    if (!active()) return
    arms??=createSurfaceArms(ctx)
    clear()
    ctx.aim?.clear()
    work.aim(null)
    state.gun=state.aiming?(state.gun+1)%tools.length:0
    state.aiming=true
    state.shotAt=-Infinity
    if(!range.length)placeRange()
    const tool=tools[state.gun]
    ctx.toast?.(tool.name+' · '+tool.range+' m · '+(tool.auto?'길게 눌러 연사':'눌러 단발'))
  }
  function command(keys,held) {
    if(!active()){lower();return}
    // Give every interaction back to the original surface controls, including
    // the F priority chain for repair, boarding and the companion.
    if(state.aiming && [...keys].some(k=>/^(Digit[1-6]|Key[BEFGIJKLMPQRVXZC]|TouchExtract|Enter)$/.test(k))){
      lower()
      return
    }
    if (keys.has('KeyY') && (held?.has('ShiftLeft') || held?.has('ShiftRight'))) {
      keys.delete('KeyY')
      cycle()
    }
  }
  function listen(el,event,fn) {
    el?.addEventListener(event,fn,{signal:events.signal})
  }
  function point(e) {
    const rect=canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    cursor.set((e.clientX-rect.left)*2/rect.width-1,1-(e.clientY-rect.top)*2/rect.height)
  }
  // Keep the camera's original drag listener. Release the ore picker only
  // while armed, before the next fixed step can start a mining job.
  listen(canvas,'pointerdown',e=>{
    if (!state.aiming || !active() || e.button!==0 || !e.isPrimary) return
    ctx.aim?.clear()
    work.aim(null)
    point(e)
    trigger=e.pointerId
    pressed=true
  })
  listen(canvas,'pointermove',e=>{
    if (!state.aiming || !active() || !e.isPrimary) return
    point(e)
    ctx.aim?.clear()
    if (!(e.buttons&1)) trigger=null
  })
  listen(window,'pointerup',e=>{if (e.pointerId===trigger) trigger=null})
  for (const event of ['pointercancel','lostpointercapture'])
    listen(canvas,event,e=>{if (e.pointerId===trigger) clear()})
  listen(canvas,'wheel',()=>{if (state.aiming && active()) lower()})
  listen(window,'blur',lower)
  listen(document,'visibilitychange',()=>{if(document.hidden)lower()})

  function clearShots() {
    for (const item of [...shots,...flashes]) root.remove(item.mesh)
    shots.length=flashes.length=0
  }
  function flash(point,index,radius) {
    const mesh=new Mesh(ring,colors[index])
    mesh.position.copy(point)
    mesh.scale.setScalar(.04)
    root.add(mesh)
    flashes.push({mesh,radius,start:now,duration:radius>1?.31:.115})
  }
  function strike(round,target,point,damage) {
    target.hit({damage,point:point.clone(),gun:round.index,direction:round.dir.clone()})
    flash(point,round.index,.33)
  }
  function advance(round,dt) {
    const {index,mesh,dir,seen}=round,tool=tools[index],p=mesh.position
    const step=Math.min(round.left,dt*tool.speed)
    const block=obstruction(p,dir,step),contacts=[]
    for (const target of targets) {
      if (seen.has(target)) continue
      const c=center(target)
      if (!c) continue
      const t=entry(p,dir,c,target.radius)
      if (t<=step && t<block && clearLine(p,c)) contacts.push({target,t})
    }
    contacts.sort((a,b)=>a.t-b.t)
    let travel=Math.min(block,step)
    for (const {target,t} of contacts) {
      if (!center(target)) continue
      seen.add(target)
      if (!tool.blast) strike(round,target,p.clone().addScaledVector(dir,t),tool.power)
      if (!tool.pierce) {travel=t;break}
    }
    p.addScaledVector(dir,travel)
    round.left-=travel
    if (block>step && (tool.pierce || !contacts.length) && round.left>1e-7) return false
    if (tool.blast) {
      const origin=p.clone().addScaledVector(dir,-.03)
      origin.y=Math.max(origin.y,ground.height(origin.x,origin.z)+.05)
      flash(origin,index,tool.blast)
      for (const target of [...targets]) {
        const c=center(target)
        if (!c) continue
        const range=c.distanceTo(origin)/tool.blast
        if (range<=1 && clearLine(origin,c)) strike(round,target,c,Math.round(tool.power*(1-.65*range)))
      }
    } else if (block<=step && (tool.pierce || !contacts.length)) flash(p,index,.19)
    return true
  }
  function aim(tool) {
    camera.updateMatrixWorld()
    ray.setFromCamera(cursor,camera)
    const {origin,direction}=ray.ray
    let distance=tool.range+origin.distanceTo(pilot)
    distance=Math.min(distance,obstruction(origin,direction,distance))
    for (const target of targets) {
      const c=center(target)
      if (c) distance=Math.min(distance,entry(origin,direction,c,target.radius))
    }
    const point=ray.ray.at(distance,new Vector3())
    const x=point.x-pilot.x,z=point.z-pilot.z
    state.yaw=Math.atan2(x,-z)
    state.pitch=Math.atan2(point.y-pilot.y-1.25,Math.hypot(x,z))
    return point
  }
  function fire(point,at) {
    const index=state.gun,tool=tools[index],origin=arms.muzzle(new Vector3())
    const axis=point.clone().sub(origin).normalize()
    for (let i=tool.spread?-2:0;i<=(tool.spread?2:0);i++) {
      const dir=axis.clone().applyAxisAngle(up,i*.06)
      const mesh=new Mesh(line,colors[index])
      mesh.position.copy(origin)
      mesh.quaternion.setFromUnitVectors(forward,dir)
      const width=tool.blast?.16:tool.spread?.045:.068
      mesh.scale.set(width,width,tool.pierce?1.8:tool.blast?.34:.45)
      root.add(mesh)
      shots.push({mesh,index,dir,left:tool.range,seen:new Set(),at})
    }
    state.shotAt=at
    nextShot=at+tool.period
  }

  function update(time,low) {
    if(disposed)return
    ctx.time=time
    ctx.low=low
    now=time
    const dt=clamp(time-(previousTime??time),0,.25)
    previousTime=time
    const ready=active()
    hud.style.display=ready?'grid':'none'
    if (!ready) {
      lower()
      arms?.update(time,low)
      return
    }
    const dx=size*Math.round((pilot.x-lastX)/size),dz=size*Math.round((pilot.z-lastZ)/size)
    lastX=pilot.x
    lastZ=pilot.z
    if (dx || dz) for (const item of root.children) {item.position.x+=dx;item.position.z+=dz}
    for (const target of range) {
      target.face.quaternion.copy(camera.quaternion)
      if (time>=target.ready) {
        target.face.material=white
        if (target.health<=0) target.health=36
        target.active=target.face.visible=true
      }
    }
    const tool=tools[state.gun]
    const touch=document.body.classList.contains('touch')
    const caption=state.aiming?tool.name+' · '+tool.range+' m':'사격 연습'
    const label=(touch?'':'Shift+Y  ')+caption
    if (select.textContent!==label) select.textContent=label
    practice.hidden=drill.hidden=!state.aiming
    if(!state.aiming)return
    const endLabel=touch?'드릴 복귀':'1  드릴 복귀'
    if(drill.textContent!==endLabel)drill.textContent=endLabel
    const practiceLabel='표적 재배치 · 명중 '+trainingHits
    if (practice.textContent!==practiceLabel) practice.textContent=practiceLabel
    if (state.aiming || shots.length) gatherCover()
    if (state.aiming) {
      const point=aim(tool)
      if (pressed || (tool.auto && trigger!==null)) {
        if (pressed && time>=nextShot) fire(point,time)
        else if (tool.auto && trigger!==null && time>=nextShot) {
          let at=Math.max(nextShot,time-dt)
          while (at<=time) { fire(point,at);at=nextShot }
        }
      }
      pressed=false
    }
    arms.update(time,low)
    for (let i=shots.length-1;i>=0;i--) {
      const round=shots[i]
      if (advance(round,Math.min(dt,Math.max(0,time-round.at)))) {
        root.remove(round.mesh)
        shots.splice(i,1)
      }
    }
    for (let i=flashes.length-1;i>=0;i--) {
      const {mesh,radius,start,duration}=flashes[i],t=(time-start)/duration
      if (t>=1) {root.remove(mesh);flashes.splice(i,1);continue}
      mesh.scale.setScalar(radius*(1-(1-t)**2))
      mesh.quaternion.copy(camera.quaternion)
    }
  }

  function dispose() {
    if(disposed)return
    disposed=true
    events.abort()
    hud.remove()
    clearShots()
    closeRange()
    targets.clear()
    root.removeFromParent()
    arms?.dispose()
    for (const resource of [line,ring,dot,white,red,...colors]) resource.dispose()
    if (ctx.combat===state) delete ctx.combat
  }
  return {update,dispose,command,lower,get armed(){return state.aiming},
    snapshot:()=>({armed:state.aiming,weapon:state.aiming?tools[state.gun].name:null,targets:range.length,hits:trainingHits})}
}
