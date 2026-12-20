import * as T from 'three'
import {random} from '../planet/terrain.mjs'
import {shuttlePosition} from './settlers.mjs'

const {smoothstep,lerp,degToRad,radToDeg}=T.MathUtils
const duration={1:6.5,2:5,3:8,5:14,field:5.4,festival:11,reeds:7.5}
export const shotDuration=index=>duration[index]??0
const returnAt={1:4.62,2:3.54,3:6.08,5:11.9,field:4.22,festival:9,reeds:5.85}
// Height, setback, framing height, lens. The supply drop starts 19 m above
// the ground, while eyes and feet are important for the animals at ground level.
const fieldShots={
  storm:[5.6,18,4.25,49],meteor:[3.4,16,5.7,58],supply:[3.16,11,1.1,46],
  geyser:[3.2,11.6,3.15,49],vortex:[4.35,13.8,4.65,54],herd:[1.19,6.3,.7,40]
}

// The greenhouse sprinklers end east of the lake. Keep this small shower
// around the basin, above its waterline, only for the landing shot.
function lakeShower(scene,ground){
  const rng=random(ground.seed+391),count=544
  const points=new Float32Array(count*6),drops=new Float32Array(count*6)
  const floor=ground.height(116,134)+.28
  for(let i=0;i<count;i++){
    const x=111+17*rng(),z=126+17*rng(),y=Math.max(floor,ground.height(x,z))
    const phase=rng(),speed=9+4*rng()
    for(const j of [0,1]){
      const k=i*6+j*3
      points[k]=x;points[k+1]=y;points[k+2]=z
      drops[k]=phase;drops[k+1]=speed;drops[k+2]=j*(.16+.21*rng())
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(points,3))
  geometry.setAttribute('drop',new T.BufferAttribute(drops,3))
  const material=new T.LineBasicMaterial({transparent:true,depthWrite:false,color:0xc9edff})
  const clock={value:0}
  material.onBeforeCompile=shader=>{
    shader.uniforms.rainClock=clock
    shader.vertexShader='uniform float rainClock; attribute vec3 drop;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
      #include <begin_vertex>
      float h=fract(drop.x-rainClock*drop.y*.1)*10.+drop.z;
      transformed+=h*vec3(-.18,1.,.035);`)
  }
  const lines=new T.LineSegments(geometry,material)
  lines.name='Basin · first rain'
  lines.frustumCulled=false
  scene.add(lines)
  return {lines,show(time,opacity,low){
    clock.value=time
    material.opacity=.42*opacity
    geometry.setDrawRange(0,low?count:count*2)
    lines.visible=true
  }}
}

export function createTerraCamera(scene,ground,{camera,pilot}={}){
  if(!camera?.isPerspectiveCamera)return {reset(){},render(){}}
  const eye=new T.Vector3(),target=new T.Vector3(),temp=new T.Vector3()
  const position=new T.Vector3(),rotation=new T.Quaternion(),skyPosition=new T.Vector3()
  const lightColor=new T.Color(),warm=new T.Color(0xffdfb8),cool=new T.Color(0xc8e4ff)
  const glassY=ground.height(131.7,139.45),basinY=ground.height(116,134)
  const deck=ground.height(156.25,161.5)+.397
  let after,sky,fill,lumi,shower,showPilot,showLumi,lightLevel,fov,zoom

  // A shot borrows the lens for one draw only. Input, picking, snapshots
  // and the next chase tick always see the ordinary player's camera.
  function reset(){
    if(!after)return
    if(scene.onAfterRender===finish)scene.onAfterRender=after
    after=null
    camera.position.copy(position)
    camera.quaternion.copy(rotation)
    camera.fov=fov
    camera.zoom=zoom
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if(pilot)pilot.visible=showPilot
    if(lumi)lumi.visible=showLumi
    if(sky)sky.position.copy(skyPosition)
    if(fill){
      fill.color.copy(lightColor)
      fill.intensity=lightLevel
    }
    if(shower)shower.lines.visible=false
  }
  function finish(renderer,root,view){
    const previous=after
    if(view===camera)reset()
    previous?.call(scene,renderer,root,view)
  }

  function harvest(s){
    // The right-hand fruit sits between the two central steel ribs. Stay
    // on this optical axis through the first picking at 2.8 seconds.
    const close=smoothstep(s,0,1.94),wide=smoothstep(s,3.17,4.92)
    const slide=smoothstep(s,1.75,3.32)
    eye.set(132.75,glassY+1.58,143.72)
      .lerp(temp.set(132.03+.19*slide,glassY+1.46,140.81),close)
      .lerp(temp.set(130.7,glassY+1.54,143.45),wide)
    target.set(131.7,glassY+1.18,139.45)
      .lerp(temp.set(132.2,glassY+1.39,139.79),close*(1-wide))
    return 40-7*close+8*wide
  }

  function sow(e,t,s){
    const dome=e.buildings[2],y=ground.height(dome.x,dome.z)
    const fall=smoothstep(s,0,3.18),arc=smoothstep(s,0,3.8)
    eye.set(dome.x-3.7+1.32*arc,y+7.4-6.22*fall,dome.z-6.7+3.35*arc)
    target.set(dome.x,y+1.17,dome.z-lerp(.3,t.seeded?1.43:.46,fall))
    return 48-(t.seeded?16:8)*fall
  }

  function lake(t,s,low){
    const dive=smoothstep(s,.1,2.92),coast=smoothstep(s,2.61,6.43)
    eye.set(130,basinY+8.25,135)
      .lerp(temp.set(126.5,basinY+5.18,139.5),dive)
      .lerp(temp.set(120.9,basinY+1.69,139.55),coast)
    // Match the nucleus's curved trajectory, keeping the destination in
    // the lower half of frame until the ice breaks up on contact.
    const f=t.comet??1,q=1-f*(.69+.31*f)
    const lead=.56+.37*dive+.41*(1-smoothstep(f,.35,.83))
    target.set(116+42*q*lead,basinY+.66+(29-9*q)*q*lead,134-83*q*lead)
    if(t.rain>0){
      shower??=lakeShower(scene,ground)
      shower.show(s,t.rain*(1-smoothstep(s,6.08,8)),low)
    }
    return 52-10*dive+9*coast
  }

  function migration(t,s){
    const seconds=t.arrival==null?s:t.arrival*14
    const dock=smoothstep(seconds,0,3.72),exit=smoothstep(seconds,3.46,5.64)
    const walk=smoothstep(seconds,6.39,9.17),town=smoothstep(seconds,9.02,11.94)
    shuttlePosition(seconds,target,deck)
    eye.set(145.34+6.12*dock,deck+2.6+(target.y-deck)*.54,155.35)
      .lerp(temp.set(152.9,deck+1.46,156.35),exit)
      .lerp(temp.set(155,deck+1.46,153.25),walk)
      .lerp(temp.set(148.1,deck+8.4,151.95),town)
    target.y+=1.35
    target.lerp(temp.set(156.25,deck+.91,159.52),exit)
      .lerp(temp.set(158,deck+.71,158),walk)
      .lerp(temp.set(160.2,deck+1.1,164.12),town)
    return 36+5*dock-5*exit+5*walk+9*town
  }

  function field(a,s){
    const x=a.groupX??a.x,z=a.groupZ??a.z
    const [height,distance,look,lens]=fieldShots[a.kind]
    const floor=ground.height(x,z),pan=smoothstep(s,0,4.5)
    const h=a.kind==='supply'?Math.max(0,1-a.age/6):0
    const lift=h*(14+5*h)
    const angle=(a.kind==='meteor'?2.75:a.kind==='storm'?-.98:.26)+.48*pan
    const r=distance*(1.18-pan*.22)
    target.set(x+3*h*Math.sin(a.age*1.8),floor+look+lift,z+2*h)
    eye.set(x+r*Math.sin(angle),floor+height+lift*.78,z+r*Math.cos(angle))
    if(a.kind==='herd')target.lerp(temp.set(a.x,ground.height(a.x,a.z)+.58,a.z),.54*pan)
    if(a.kind==='geyser'||a.kind==='vortex')target.y-=2.1*(1-smoothstep(a.age,2,4.5))
    return lens+6*(1-pan)
  }

  function festival(s){
    const rise=smoothstep(s,0,3.24),wide=smoothstep(s,5.4,9.2)
    eye.set(151.7,deck+1.66,156.1)
      .lerp(temp.set(148.18,deck+2.2,156.91),rise)
      .lerp(temp.set(146.9,deck+3.06,153.4),wide)
    target.set(156.25,deck+.76,161.5)
      .lerp(temp.set(157.2,deck+2.02,162),rise)
      .lerp(temp.set(158.2,deck+1.35,162.3),wide)
    return 44-10*rise+10*wide
  }

  function reeds(s){
    const drift=smoothstep(s,0,5.9),rise=smoothstep(s,3.2,6.1)
    eye.set(123-4*drift,basinY+1.28+3.85*rise,138.84+2*drift)
    target.set(119.7-4.15*drift,basinY+.75,136.7-3.38*drift)
    return 43+11*rise
  }

  function render(e,t,time,hour,low=false,context={}){
    reset()
    const n=t?.focusScene??t?.checkpoint,s=t?.shotTime
    if(!duration[n]||!Number.isFinite(s)||s<0||s>=duration[n]||t.firstBreath>0||
      context.director||context.riding||context.busy||context.phase&&context.phase!=='walking'||
      n==='field'&&!fieldShots[t.event?.kind]||
      n===2&&!e?.buildings?.[2])return
    lumi??=scene.getObjectByName('LUMI')
    sky??=scene.children.find(o=>o.material?.uniforms?.zenith?.value?.isColor)
    fill??=scene.children.find(o=>o.isHemisphereLight)
    position.copy(camera.position)
    rotation.copy(camera.quaternion)
    fov=camera.fov
    zoom=camera.zoom
    showPilot=pilot?.visible
    showLumi=lumi?.visible
    after=scene.onAfterRender
    scene.onAfterRender=finish

    const lens=n==='field'?field(t.event,s):n==='festival'?festival(s):n==='reeds'?reeds(s):
      n===1?harvest(s):n===2?sow(e,t,s):n===3?lake(t,s,low):migration(t,s)
    const back=smoothstep(s,returnAt[n],duration[n])
    const portrait=Math.max(1,1.2/Math.max(.52,camera.aspect))
    camera.fov=lerp(radToDeg(2*Math.atan(Math.tan(degToRad(lens*.5))*portrait)),fov,back)
    camera.zoom=lerp(1,zoom,back)
    const span=eye.distanceTo(position)
    // A remote survey across the map seam ends on a clean cut.
    if(span>80)camera.position.copy(back<.5?eye:position)
    else{
      camera.position.copy(eye).lerp(position,back)
      camera.position.y+=back*(1-back)*Math.max(n===5?7:4,.65*span)
    }
    camera.position.y=Math.max(camera.position.y,ground.height(camera.position.x,camera.position.z)+.34)
    camera.lookAt(target)
    camera.quaternion.slerp(rotation,span>80?Number(back>=.5):back)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if(sky){
      skyPosition.copy(sky.position)
      sky.position.copy(camera.position)
    }
    if(fill){
      lightColor.copy(fill.color)
      lightLevel=fill.intensity
      fill.color.lerp(n===3?cool:warm,(1-back)*.32)
      fill.intensity+=(1-back)*(hour<6||hour>18?.94:.29)
    }
    if(back<.42){
      if(pilot)pilot.visible=false
      if(lumi)lumi.visible=false
    }
  }
  return {reset,render}
}
