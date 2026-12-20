import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const {clamp,smoothstep,damp}=T.MathUtils
const pearl=0xf4efdf, rim=0x758fa7, seal=0x182735, orange=0xf78436, mint=0x62fff0

// Bake cabin lighting into each rigid section. Distant sunlight and the
// re-entry fog must not wash out the face or darken the instrument lights.
function section(parent,paint,build) {
  const parts=[]
  function add(shape,color,x,y,z) {
    const g=shape.index?shape.toNonIndexed():shape
    if(g!==shape)shape.dispose()
    g.translate(x,y,z)
    const n=g.attributes.normal, tint=new T.Color(color)
    const rgb=new Float32Array(n.count*3)
    for(let i=0;i<n.count;i++){
      const light=clamp(.62+.42*n.getY(i)+.18*n.getZ(i)-.17*n.getX(i),.21,1.06)
      rgb[3*i]=light*tint.r
      rgb[3*i+1]=light*tint.g
      rgb[3*i+2]=light*tint.b
    }
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    parts.push(g)
  }
  build((c,x,y,z,w,h,d,r)=>add(new RoundedBoxGeometry(w,h,d,1,r),c,x,y,z),
    (c,x,y,z,top,bottom,h)=>add(new T.CylinderGeometry(top,bottom,h,16),c,x,y,z))
  const mesh=new T.Mesh(mergeGeometries(parts),paint)
  for(const g of parts)g.dispose()
  parent.add(mesh)
  return mesh
}

function bearing(state) {
  const {zoneWarning,ship,threat}=state
  if(zoneWarning)return zoneWarning.side || state.incoming?.side || 0
  const rock=threat?.rock
  if(!rock || rock.destroyed || rock.hit || !(threat.seconds>0))return null
  const heading=ship.bearing || 0
  return Math.sign((rock.x-ship.x)*Math.cos(heading)+(rock.z-ship.z)*Math.sin(heading))
}

export function createLumiFlight(scene,camera) {
  const seat=new T.Group()
  seat.name='lumi-flight'
  seat.visible=false
  camera.add(seat)
  const paint=new T.MeshBasicMaterial({vertexColors:true,fog:false,toneMapped:false})
  const light=new T.MeshBasicMaterial({color:mint,fog:false,toneMapped:false})
  function lamp(parent,shape,x,y,z) {
    const bulb=new T.Mesh(shape,light)
    bulb.position.set(x,y,z)
    parent.add(bulb)
    return bulb
  }
  section(seat,paint,(box,ring)=>{
    box(seal,0,-.15,0,1.83,.31,.89,.11)
    ring(rim,0,.02,0,.64,.72,.15)
    ring(seal,0,.13,0,.61,.64,.1)
    for(const side of [-1,1])box(orange,side*.72,.035,.27,.18,.25,.22,.04)
  })
  const lock=lamp(seat,new RoundedBoxGeometry(.66,.05,.05,1,.02),0,.027,.682)
  const line=new T.Mesh(new T.CylinderGeometry(.041,.041,1,8),paint.clone())
  line.material.vertexColors=false
  line.material.color.setHex(orange)
  seat.add(line)
  const head=section(seat,paint,(box,ring)=>{
    box(pearl,0,0,0,1.52,1.12,1.26,.43)
    ring(seal,0,-.32,0,.65,.56,.18)
    box(rim,0,0,.514,1.36,.73,.36,.17)
    box(0x071927,0,0,.556,1.30,.67,.35,.16)
    box(0x344e62,-.11,.233,.736,.75,.026,.012,.006)
    for(const side of [-1,1]){
      box(seal,side*.78,0,0,.35,.26,.31,.065)
      box(orange,side*.52,-.204,.728,.097,.041,.02,.009)
    }
  })
  const aerial=section(head,paint,(_,ring)=>ring(rim,0,.158,0,.033,.047,.4))
  aerial.position.set(-.26,.5,0)
  lamp(aerial,new T.SphereGeometry(.09,10,8),0,.39,0)
  const voice=lamp(head,new T.SphereGeometry(.052,12,8),0,-.142,.747)
  const sides=[-1,1].map(sign=>{
    const eye=lamp(head,new T.CapsuleGeometry(.064,.126,4,10),sign*.249,.026,.75)
    const pod=section(head,paint,(_,ring)=>{
      ring(pearl,0,.16,0,.181,.264,.137)
      ring(orange,0,0,0,.269,.236,.21)
      ring(seal,0,-.16,0,.224,.179,.127)
    })
    pod.position.set(sign*1.044,-.07,0)
    const jet=lamp(pod,new T.CylinderGeometry(.134,.049,.25,12),0,-.315,0)
    return {sign,eye,pod,jet}
  })
  const reduce=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const up=new T.Vector3(0,1,0), forward=new T.Vector3(0,0,1), direction=new T.Vector3()
  let current,previous=0,signals=0,hits=0,replyUntil=0,alarm=false,canCall=false,disposed=false
  let struckAt=-Infinity,impactAt=-Infinity
  function call(event) {
    if(!canCall || event.code!=='KeyU' || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
      event.target?.closest?.('input,textarea,select,[contenteditable]'))return
    replyUntil=previous+1.35
  }
  globalThis.addEventListener?.('keydown',call)

  function update(state,time=state?.elapsed??0,firstPerson=false) {
    if(disposed)return
    const ship=state?.ship
    const count=state?.count??state?.signalCount??0
    if(ship!==current || time<previous){
      current=ship
      previous=time
      signals=count
      hits=state?.hits??0
      replyUntil=time
      struckAt=impactAt=-Infinity
      alarm=false
      head.rotation.set(0,0,0,'YXZ')
    }
    const dt=Math.min(.15,time-previous)
    previous=time
    seat.visible=!!(firstPerson && ship && !state.lesson && !state.hideLumi)
    canCall=seat.visible && !state.impact && !state.result && !state.paused && state.started!==false
    if(!ship)return
    if(count>signals)replyUntil=time+1.05
    signals=count
    if(state.hits>hits)struckAt=time
    hits=state.hits??0
    if(!state.impact)impactAt=-Infinity
    else if(!Number.isFinite(impactAt))impactAt=time
    if(!seat.visible)return

    // The bottom of the mounting shoe tucks behind the right console even
    // as the panel compresses in portrait mode or boost changes the FOV.
    const p=camera.projectionMatrix.elements, aspect=p[5]/p[0]
    const scale=clamp(aspect/1.32,.5,1)
    const depth=Math.max(.58,camera.near*2)
    seat.position.set(.56*depth/p[0],(-.82+.395*scale)*depth/p[5],-depth)
    seat.scale.setScalar(.128*depth/p[5]*Math.min(1,aspect*.95))
    seat.quaternion.setFromUnitVectors(forward,direction.copy(seat.position).normalize().negate())

    const side=bearing(state), won=state.result?.outcome==='success'
    const age=state.impact?.elapsed??time-impactAt
    const scared=state.impact ? age<1.25 : !won && (side!==null || time-struckAt<.42)
    if(alarm && !scared)replyUntil=time+1.17
    alarm=scared
    const still=reduce?.matches, t=still?0:time
    const reply=replyUntil-time, nod=reply>0 || won
    const talking=state.lumiTalking??(state.lumiReturn && state.reentry>.83)
    const syllable=talking ? .5+.5*Math.cos(19*t) : 0
    const bank=clamp(ship.bank || 0,-.7,.7)
    const survey=state.started && state.elapsed>1 && Math.sin(t*1.2)>.54
    const gaze=nod || talking || state.impact ? 0 : side!==null ? side*.63 : -bank*.7-(survey ? .48:.13)
    const lift=still || !state.impact ? 0 : smoothstep(age,0,.23)*(1-smoothstep(age,.31,1.32))
    const home=state.lumiReturn?state.reentry??0:Infinity
    const rise=still?1:smoothstep(home,.34,.81)
    const dock=still?1:smoothstep(state.sortie?.active?state.sortie.elapsed??0:Infinity,1.85,2.26)
    const swing=lift ? lift*(1+.15*Math.sin(14*age)) : 0
    head.visible=rise>0
    head.position.set(1.43*swing,.854+.033*Math.sin(t*3.5)+1.38*swing+.67*(1-dock)-1.42*(1-rise),ship.boosting ? .132:0)
    head.rotation.y=still?0:damp(head.rotation.y,gaze,9,dt)
    head.rotation.z=still?0:damp(head.rotation.z,bank*.2-.76*swing+.04*Math.cos(t*2),10,dt)
    head.rotation.x=still?0:(nod ? .14*Math.sin(t*12):.044*Math.sin(t*2))-.1*swing+.08*syllable
    aerial.rotation.z=scared ? .04:.46-.21*syllable+.05*Math.sin(t*3)
    voice.scale.set(1.23+syllable,.49+1.72*syllable,1)
    light.color.setHex(scared?0xff485b:talking?0xb5ffed:mint)
    const blink=age<.19 || t%3.85>3.7 || (home>.12 && home<.42)
    for(const {sign,eye,pod,jet} of sides) {
      const wink=!scared && sign>0 && reply>.74 && reply<1.06
      eye.scale.y=blink || wink ? .12:scared?1.22:1-.16*syllable
      eye.rotation.z=sign*(scared?-.22:.055)
      pod.rotation.z=sign*(scared ? .21:.09+.036*Math.sin(t*3+sign))
      jet.scale.y=(scared?1.1:.75)+.15*Math.sin(t*16+sign)
    }
    lock.scale.x=.24+.76*rise*dock*(1-lift)
    line.visible=lift>0 || dock<1
    if(line.visible) {
      direction.copy(head.position)
      line.position.copy(direction).multiplyScalar(.5)
      line.scale.y=direction.length()
      line.quaternion.setFromUnitVectors(up,direction.normalize())
    }
  }
  function dispose() {
    if(disposed)return
    disposed=true
    globalThis.removeEventListener?.('keydown',call)
    seat.removeFromParent()
    seat.traverse(node=>node.geometry?.dispose())
    paint.dispose()
    light.dispose()
    line.material.dispose()
  }
  return {update,dispose}
}
