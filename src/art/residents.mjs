import * as T from 'three'
import {delta} from '../planet/terrain.mjs'

const roles = [
  {trim:0xffa229, pace:1.49, home:[1.45,1.74]},
  {trim:0x3ddabc, pace:1.26, home:[-1.58,1.67]},
  {trim:0xff664d, pace:1.34, home:[-2.24,-.59]}
]
const turns = [0,.43,-.43,.84,-.84,1.28,-1.28,1.71,-1.71,2.21,-2.21,Math.PI]
const gap = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)
const angle = (a,b) => Math.atan2(b.x-a.x,b.z-a.z)
const point = (site,x,z) => ({x:site.x+x,z:site.z+z,site})

// Each stop is outside the equipment footprint. Walk the service side of the
// array, away from the lander. The gardener approaches the dome from dry soil.
function schedule(hab,solar,dome){
  const home = roles.map(r=>point(hab,...r.home))
  return [
    [home[0],point(solar,1.92,-1.18),point(solar,0,-2.22),home[1]],
    [home[1],point(solar,-2.16,-.73),point(solar,-2.34,.68),
      ...(dome?[point(dome,1.12,2.1)]:[point(hab,-2.43,-.53)])],
    dome && [home[2],point(dome,.17,2.23),point(dome,-1.52,1.68),point(hab,-2.57,.51)]
  ].filter(Boolean)
}

// A whole shift shares three draw calls. Axes are local to each suit, facing +Z.
function uniforms(scene,ground){
  const fabric=new T.MeshStandardMaterial({roughness:.61})
  const lamps=new T.MeshBasicMaterial({toneMapped:false})
  const positions=roles.map(()=>new T.Vector3())
  function batch(geo,material,capacity){
    const mesh=new T.InstancedMesh(geo,material,capacity)
    mesh.name='Settlement · crew'
    mesh.matrixAutoUpdate=false // Instance matrices are already in world coordinates.
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.castShadow=mesh.receiveShadow=material===fabric
    mesh.count=0
    mesh.visible=false
    scene.add(mesh)
    return mesh
  }
  const sphere=new T.SphereGeometry(1,10,7), cube=new T.BoxGeometry()
  const oval=batch(sphere,fabric,48), block=batch(cube,fabric,75), lamp=batch(cube,lamps,12)
  const batches=[oval,block,lamp]
  let roster=-1, evening=false, repaint=true
  const tint=new T.Color()
  let px,py,pz,cosYaw,sinYaw
  // Compose yaw and pitch directly in the instance buffer. Torso, boots
  // and helmet need no per-part trigonometry or general matrix product.
  function part(mesh,color,x,y,z,w,h,d,s=0,c=1){
    const a=mesh.instanceMatrix.array,i=mesh.count*16
    a[i]=cosYaw*w; a[i+1]=0; a[i+2]=-sinYaw*w; a[i+3]=0
    a[i+4]=sinYaw*h*s; a[i+5]=h*c; a[i+6]=cosYaw*h*s; a[i+7]=0
    a[i+8]=sinYaw*d*c; a[i+9]=-d*s; a[i+10]=cosYaw*d*c; a[i+11]=0
    a[i+12]=px+cosYaw*x+sinYaw*z; a[i+13]=py+y; a[i+14]=pz-sinYaw*x+cosYaw*z; a[i+15]=1
    if(repaint)mesh.setColorAt(mesh.count,tint.setHex(color))
    mesh.count++
  }
  const bone=(color,x,y,z,endY,endZ,w)=>{
    const dy=endY-y,dz=endZ-z,len=Math.hypot(dy,dz)
    part(block,color,x,(endY+y)/2,(endZ+z)/2,w,len+.018,w,len?dz/len:0,len?dy/len:1)
  }
  const white=0xe8e7dc, black=0x18283d, rubber=0x283441, glow=0x8afff7
  function suit(c,time,night){
    const trim=c.role.trim, swing=Math.sin(c.phase)*c.gait
    const wave=c.greet>0?Math.sin(Math.PI*c.greet/1.68):0
    const task=c.wait>0&&!night?1-wave:0
    px=c.x; pz=c.z; py=ground.height(px,pz)
    cosYaw=Math.cos(c.facing); sinYaw=Math.sin(c.facing)
    positions[c.index].set(px,py+.8,pz)
    const hips=.657+Math.abs(swing)*.037
    const y=hips+Math.sin(2.6*time+c.index)*.008
    part(oval,black,0,hips,0,.198,.115,.14)
    part(oval,white,0,y+.226,0,.233,.264,.176)
    part(block,trim,0,y+.226,.144,.286,.202,.078)
    part(block,rubber,0,y+.216,.192,.178,.116,.028)
    part(lamp,glow,.02,y+.236,.21,.105,.019,.012)
    part(block,rubber,0,y+.211,-.181,.325,.46,.173)
    part(block,trim,0,y+.235,-.277,.267,.27,.032)
    part(block,white,0,y+.255,-.303,.102,.056,.019)
    part(block,black,0,y+.435,0,.302,.11,.283)
    part(oval,white,0,y+.636,0,.234,.242,.227)
    part(oval,black,0,y+.623,.095,.222,.172,.181)
    part(oval,0x195074,0,y+.613,.115,.206,.154,.169)
    part(lamp,night?0xffecad:glow,0,y+.797,.159,.159,night?.055:.024,.035)
    part(block,0x7298af,.069,y+.69,.259,.086,.027,.015)
    for(let side=-1;side<=1;side+=2){
      part(oval,trim,.219*side,y+.635,0,.048,.098,.094)
      const x=.104*side, z=side*.215*swing
      const lift=Math.max(0,side*Math.cos(c.phase))*c.gait
      const toe=ground.height(px+x*cosYaw+z*sinYaw,pz-x*sinYaw+z*cosYaw)-py+.104*lift
      const kneeY=(hips+toe)*.5+.025, kneeZ=z*.51+.047+lift*.087
      bone(black,x,hips-.01,0,kneeY,kneeZ,.141)
      bone(white,x,kneeY,kneeZ,toe+.113,z,.144)
      part(oval,trim,x,kneeY,kneeZ,.081,.091,.083)
      part(block,rubber,x,toe+.077,z+.035,.167,.153,.242)
      const a=side*.255, salute=side===1?wave:0
      const elbow=y+.068+.32*salute, reach=.012-side*swing*.108+.14*task
      const handY=elbow-.226+.462*salute+.178*task
      const handZ=reach+.09+.094*task+salute*.105*Math.sin(13*time)
      part(oval,trim,a,y+.323,0,.097,.116,.122)
      bone(white,a,y+.305,0,elbow,reach,.13)
      bone(rubber,a,elbow,reach,handY,handZ,.118)
      part(oval,white,a,handY,handZ,.078,.088,.086)
    }
  }
  return (staff,time,night)=>{
    repaint=roster!==staff.length||night!==evening
    roster=staff.length
    evening=night
    for(const b of batches)b.count=0
    for(const c of staff)suit(c,time,night)
    for(const b of batches){
      b.visible=b.count>0
      if(!b.visible)continue
      // Keep the initial sort centres but fit the radius to the current route.
      // A 1.18 m margin covers helmet, foot lift and the greeting gesture.
      if(!b.boundingSphere)b.computeBoundingSphere()
      let reach=0
      for(const c of staff)reach=Math.max(reach,b.boundingSphere.center.distanceToSquared(positions[c.index]))
      b.boundingSphere.radius=Math.sqrt(reach)+1.18
      b.instanceMatrix.needsUpdate=true
      if(repaint)b.instanceColor.needsUpdate=true
    }
  }
}

export function createResidents(scene,ground){
  const draw=uniforms(scene,ground), staff=[], hidden=[]
  const pilot={x:0,z:0,dx:0,dz:0,lookahead:0}
  let paths, barriers, layout, dark, hasPilot
  const same=(a,b)=>a?.x===b?.x&&a?.z===b?.z
  function reset(){
    staff.length=0
    layout=paths=barriers=hasPilot=dark=undefined
    draw(staff,0,false)
  }
  function rebuild(e){
    let hab,solar,dome
    for(const site of e.buildings){
      if(site.kind==='hab')hab??=site
      else if(site.kind==='solar')solar??=site
      else if(site.kind==='greenhouse')dome??=site
    }
    if(!hab||!solar){if(layout)reset();return}
    if(layout&&same(layout.hab,hab)&&same(layout.solar,solar)&&same(layout.dome,dome))return
    if(layout&&(!same(layout.hab,hab)||!same(layout.solar,solar)))reset()
    layout={hab,solar,dome}
    paths=schedule(hab,solar,dome)
    barriers=e.buildings.map(s=>({...s,r:s.kind==='solar'?2.03:1.87}))
    barriers.push({x:144,z:144,r:4.53})
    if(dome)barriers.push({x:dome.x+1.95,z:dome.z,r:1.13})
    staff.length=Math.min(staff.length,paths.length)
  }
  function space(x,z,who){
    for(const b of barriers)if((x-b.x)**2+(z-b.z)**2<b.r*b.r)return false
    for(const other of staff)if(other!==who&&(x-other.x)**2+(z-other.z)**2<.82**2)return false
    return true
  }
  function arrive(pilot,radius){
    while(staff.length<paths.length){
      const index=staff.length, start=paths[index][0]
      let position
      for(let i=0;i<24;i++){
        const r=i===0?0:1.6+i*.08
        const x=start.x+Math.cos(2.4*i)*r,z=start.z+Math.sin(2.4*i)*r
        if(space(x,z)&&Math.hypot(x-pilot.x,z-pilot.z)>radius+.24){position={x,z};break}
      }
      if(!position)break
      staff.push({...position,index,role:roles[index],facing:0,stop:0,
        wait:.25+.41*index,phase:0,gait:0,greet:0,cool:0,blocked:0})
    }
  }
  function tick(c,pilot,radius,dt){
    const route=paths[c.index]
    let goal=route[c.stop]
    c.cool=Math.max(0,c.cool-dt)
    c.greet=Math.max(0,c.greet-dt)
    // Aim across the path of an oncoming suit or rover, not directly away
    // from it. A static pilot only reserves the space around their boots.
    const range=gap(c,pilot), x=c.x-pilot.x,z=c.z-pilot.z
    const ahead=x*pilot.dx+z*pilot.dz, across=z*pilot.dx-x*pilot.dz
    const approaching=ahead>0&&ahead<pilot.lookahead&&Math.abs(across)<radius+.2
    const yielding=range<radius+.3||approaching
    if(!yielding&&range<4.6&&!c.cool&&radius<1.5){
      c.greet=1.68
      c.cool=16+c.index
    }
    if(gap(c,goal)<.12&&c.wait<=0){
      c.wait=dark?4.3:1.45+c.index*.6
    }
    if(c.wait>0&&!yielding&&!c.greet){
      c.wait=Math.max(0,c.wait-dt)
      if(!c.wait&&!dark){
        c.stop=(c.stop+1)%route.length
        goal=route[c.stop]
      }
    }
    let facing=angle(c,c.greet||yielding?pilot:goal.site)
    let moved=0
    if(yielding||(!c.greet&&!c.wait&&gap(c,goal)>.12)){
      const sideways=Math.atan2(-pilot.dz,pilot.dx)+(across<0?Math.PI:0)
      const want=approaching?sideways:yielding?angle(pilot,c)+.42:angle(c,goal)
      const evade=approaching?(radius>1.5?4.6:2.8):0
      const step=dt*(yielding?Math.max(c.role.pace,evade,Math.min(7,(radius+.3-range)*7)):c.role.pace)
      for(const turn of turns){
        const a=want+turn,dx=Math.sin(a),dz=Math.cos(a)
        const x=c.x+step*dx,z=c.z+step*dz
        if(!space(x,z,c))continue
        if(Math.hypot(x-pilot.x,z-pilot.z)<Math.min(radius,range))continue
        if(!yielding&&!space(c.x+dx*.31,c.z+dz*.31,c))continue
        if(Math.abs(ground.height(x,z)-ground.height(c.x,c.z))>step*.72)continue
        c.x=x
        c.z=z
        facing=a
        moved=step
        break
      }
      c.blocked+=dt
      if(c.blocked>9&&!dark){c.stop=(c.stop+1)%route.length;c.blocked=0}
    }else c.blocked=0
    c.phase+=moved*5.44
    c.gait=T.MathUtils.damp(c.gait,moved>0?1:0,14,dt)
    const diff=facing-c.facing
    c.facing+=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-7.5*dt))
  }
  function update({economy,player,time,dt,hour}){
    rebuild(economy)
    if(!paths)return
    const hab=layout.hab
    const x=hab.x+delta(player.x-hab.x),z=hab.z+delta(player.z-hab.z)
    const radius=player.riding?2.1:1.01
    const travel=hasPilot?Math.hypot(x-pilot.x,z-pilot.z):0
    if(travel>.001&&dt>0&&travel<dt*22){
      pilot.dx=(x-pilot.x)/travel
      pilot.dz=(z-pilot.z)/travel
      pilot.lookahead=radius+travel/dt*(player.riding?.82:.55)
    }else pilot.dx=pilot.dz=pilot.lookahead=0
    pilot.x=x
    pilot.z=z
    hasPilot=true
    arrive(pilot,radius)
    const night=hour<6||hour>=18
    if(dark!==night){
      dark=night
      for(const c of staff){if(dark)c.stop=0;c.wait=0;c.blocked=0}
    }
    let left=Math.min(.2,dt)
    while(left>0){
      const step=Math.min(left,1/30)
      for(const c of staff){
        if(!scene.userData.kiteEscort?.(c,pilot,radius,step,space,ground,paths[c.index],dark))
          tick(c,pilot,radius,step)
      }
      left-=step
    }
    draw(gap(pilot,hab)>120?hidden:staff,time,dark)
  }
  function near(x,z,radius){
    for(const c of staff)if(Math.hypot(delta(x-c.x),delta(z-c.z))<radius)return true
    return false
  }
  return {reset,update,near,get count(){return staff.length}}
}
