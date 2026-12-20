import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {createFieldLumi} from '../render/lumi-shell.js'
import {drawEscapeGuide,updateEscapeGuide} from './escape-guide.js'

const {smoothstep,damp,clamp}=T.MathUtils
const {sin,cos,exp,min,max}=Math
const carbon=0x17232e,steel=0x98acb9,orange=0xf97721

// A recessed socket on top of the starboard panel. Batch by moving joint.
function cradle(root){
  const finish=new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.39})
  function assemble(parts){
    const shapes=parts.map(([geo,color,x,y,z])=>{
      geo.translate(x,y,z)
      const rgb=new T.Color(color),attr=new T.Float32BufferAttribute(new Float32Array(geo.attributes.position.count*3),3)
      for(let i=0;i<attr.count;i++)attr.setXYZ(i,rgb.r,rgb.g,rgb.b)
      return geo.setAttribute('color',attr)
    })
    const mesh=new T.Mesh(mergeGeometries(shapes),finish)
    root.add(mesh)
    return mesh
  }
  assemble([
    [new T.CylinderGeometry(.061,.081,.025,24),carbon,0,-.008,0],
    [new T.CylinderGeometry(.065,.066,.005,24),steel,0,.004,0],
    [new T.CylinderGeometry(.059,.061,.013,24),carbon,0,.012,0],
    [new T.TorusGeometry(.052,.003,6,24).rotateX(Math.PI/2),orange,0,.018,0],
    [new T.BoxGeometry(.037,.018,.028),carbon,.073,0,.014],
    [new T.TorusGeometry(.009,.0035,6,12),steel,.081,.013,.018],
    [new T.BoxGeometry(.046,.018,.013),carbon,0,.002,.066]
  ])
  const jaws=[-1,1].map(side=>assemble([
    [new T.BoxGeometry(.012,.029,.037),steel,0,.019,0],
    [new T.BoxGeometry(.017,.012,.039),orange,-side*.004,.033,0],
    [new T.BoxGeometry(.007,.009,.031),carbon,-side*.014,.033,0]
  ]))
  const lamp=new T.MeshBasicMaterial()
  const indicator=new T.Mesh(new T.BoxGeometry(.031,.006,.002),lamp)
  indicator.position.set(0,.003,.073)
  root.add(indicator)
  return (lock,alert)=>{
    const x=.082-lock*.035
    jaws[0].position.x=-x
    jaws[1].position.x=x
    lamp.color.setHex(alert?0xff4932:lock>.98?0x70ffe0:0xff9c2b)
  }
}

// Flat rescue webbing. Both ends stay pinned while the slack comes out.
function tether(root,body){
  const n=16,geo=new T.BufferGeometry(),indices=[]
  const position=new T.BufferAttribute(new Float32Array((n+1)*6),3).setUsage(T.DynamicDrawUsage)
  for(let i=0;i<2*n;i+=2)indices.push(i,i+1,i+2,i+2,i+1,i+3)
  geo.setIndex(indices)
  geo.setAttribute('position',position)
  const belt=new T.Mesh(geo,new T.MeshBasicMaterial({color:orange,side:T.DoubleSide}))
  belt.name='LUMI tether'
  belt.frustumCulled=false
  root.add(belt)
  const end=new T.Vector3()
  return tension=>{
    belt.visible=body.visible
    end.set(.104,-.143,.082).multiplyScalar(body.scale.x).applyQuaternion(body.quaternion).add(body.position)
    const dx=end.x-.081,dy=end.y-.013,bow=.041*(1-tension)
    for(let i=0;i<=n;i++){
      const t=i/n,s=sin(t*Math.PI),slope=bow*Math.PI*cos(t*Math.PI)
      const x=.081+dx*t+bow*s,y=.013+dy*t+.55*bow*s,z=.018+(end.z-.018)*t+.019*(1-tension)*s
      const vx=dx+slope,vy=dy+.55*slope,r=.0034/max(.001,Math.hypot(vx,vy))
      position.setXYZ(i*2,x-vy*r,y+vx*r,z)
      position.setXYZ(i*2+1,x+vy*r,y-vx*r,z)
    }
    position.needsUpdate=true
  }
}

export function makeLumi(scene,g,pilot){
  const root=new T.Group()
  root.name='LUMI flight seat'
  pilot.add(root)
  const {group:body,anim}=createFieldLumi()
  body.name='LUMI copilot'
  body.scale.setScalar(.235)
  root.add(body)
  // Field geometry is cached across scenes. Only the materials are per drone.
  const shared=new Set(),eyes=[]
  body.traverse(o=>{
    if(!o.isMesh)return
    shared.add(o.geometry)
    o.castShadow=o.receiveShadow=false
    if(o.geometry.type==='CapsuleGeometry'&&o.position.y>0)eyes.push(o)
  })
  const latch=cradle(root),strap=tether(root,body)
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  let clock,reply,gaze,lean,signals,alarmed,requested
  function reset(){
    clock=reply=gaze=lean=0
    alarmed=requested=false
    signals=g.signalCount||0
    anim(3,{t:0})
    update(0)
  }
  function call(){
    if(root.visible&&!g.impact&&!g.result){
      reply=1.35
      requested=true
    }
  }
  function update(dt){
    root.visible=!!g.mission&&!g.hideLumi&&!g.lesson
    updateEscapeGuide(g,requested)
    requested=false
    if(!root.visible)return
    const still=reduced?.matches
    clock+=dt
    reply=max(0,reply-dt)
    if(g.signalCount>signals)reply=1.05
    signals=g.signalCount||0
    const camera=pilot.parent,aspect=camera?.aspect||16/9
    // Keep the head above the right LCD even when the field of view widens.
    const x=min(.645,.352*aspect)
    root.position.set(x,-.233,-.86)
    root.rotation.y=-Math.atan2(x,.86)
    root.scale.setScalar(min(1,aspect*1.19))

    const age=g.impact?.elapsed,won=g.result?.win,home=g.reentry||0
    const launch=g.sortie?.active?g.sortie.elapsed||0:Infinity
    const dock=still?1:smoothstep(launch,1.85,2.26)
    const hit=clamp((g.hit||0)/.7,0,1)
    const alert=g.mission==='escape'&&(g.threat?.m||g.lumiTalking&&g.surveyGuide?.rank>=3)
    const scared=age!=null?age<1.25:!won&&(hit>.42||!!g.zoneWarning||!!alert)
    if(alarmed&&!scared)reply=1.17
    alarmed=scared
    const talk=g.lumiTalking??(g.lumiReturn&&home>.83)
    const nod=reply>0||won
    // The reel catches the initial throw, then damps the rebound.
    const jump=age==null?0:smoothstep(age,0,.22)*(1-smoothstep(age,.30,1.32))
    const tug=still||!jump?0:jump*(.83+.17*cos((age-.22)*13))
    const lock=smoothstep(launch,2.18,2.35)*(1-jump)
    const returnRise=g.lumiReturn&&!still?1-smoothstep(home,.34,.81):0
    const turn=clamp(g.steer||0,-1,1)
    const look=g.zoneWarning?.side||turn
    const scan=g.surveyStarted&&g.time>1&&sin(g.time*1.18)>.53
    const target=nod||talk||age!=null?0:look*.76-(scan?.76:.19)
    gaze=damp(gaze,target,7,dt)
    lean=damp(lean,-turn*.13,6,dt)
    const bob=still?0:.003*sin(3.4*clock)+.008*hit
    body.visible=returnRise<1
    body.position.set(.26*tug-.017*(1-dock),.069+.083*(1-dock)+bob+.178*tug-.19*returnRise,
      .053*tug+.014*(g.boost?1:0))
    body.rotation.set(-.16-(still?0:.09*tug)+(!still&&nod?.14*sin(clock*12):0),
      gaze,still?0:lean-.79*tug+.10*(nod?1:0)+.04*sin(clock*2),'YXZ')
    anim(dt,{t:clock,talking:talk,alert:scared,blink:age!=null&&age<.19||clock%3.86>3.71})
    if(!scared&&won&&home>.12&&home<.42)for(const eye of eyes)eye.scale.y=.28
    if(reply>.74&&reply<1.06&&!scared)for(const eye of eyes)if(eye.position.x>0)eye.scale.y=.1
    latch(g.lumiReturn?1-returnRise:lock,scared)
    strap(tug)
  }
  function dispose(){
    if(!root.parent)return
    root.removeFromParent()
    const owned=new Set()
    root.traverse(o=>{
      if(!o.isMesh)return
      if(!shared.has(o.geometry))owned.add(o.geometry)
      owned.add(o.material)
    })
    for(const resource of owned)resource.dispose()
  }
  reset()
  return {update,reset,call,dispose,drawGuide:(ctx,w,h)=>drawEscapeGuide(g,ctx,w,h)}
}
