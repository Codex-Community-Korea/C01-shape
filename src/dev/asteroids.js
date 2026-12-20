import { Color, IcosahedronGeometry, InstancedMesh, Line3, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three'

const limit=240, grace=5, flight=1.45, radius=19
const deadline=30, contactDistance=radius+5.5
const enabled=()=>globalThis.__sfLab?.v?.hazards===true

// Draw and collide with the same bounded rock. Max radius is exactly one;
// the crags are baked into the geometry, not a larger invisible collider.
function crag(){
  const geo=new IcosahedronGeometry(1,2), p=geo.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const h=.93+.06*Math.sin(6*x+3*z)*Math.cos(8*y)+.04*Math.sin(13*z-5*x)
    p.setXYZ(i,x*h,y*h*.9,z*h*.96)
  }
  let extent=0
  for(let i=0;i<p.count;i++)extent=Math.max(extent,Math.hypot(p.getX(i),p.getY(i),p.getZ(i)))
  geo.scale(1/extent,1/extent,1/extent)
  geo.computeVertexNormals()
  return geo
}

// Real gate segments drive the chase logic. Extend only the scenery behind
// launch and beyond the finish so a turn or a missed gate never reveals a seam.
function coverage(g,segments,track){
  const legs=[]
  let p=new Vector3(0,0,1590)
  function through(next){legs.push(new Line3(p,next));p=next}
  for(let i=5;i>=0;i--)through(new Vector3(0,0,i*265))
  if(g.free){
    for(let i=0;i<20;i++)through(track(125+i*265))
  }else for(const s of segments)through(s.end)
  for(let i=0;i<3;i++)through(p.clone().add(new Vector3(0,0,-265)))
  return legs
}
function populate(g,scene,segments,material,track){
  let seed=1409+g.route*7919
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const fixed=[],near=new Vector3(),dummy=new Object3D(),tint=new Color()
  const legs=coverage(g,segments,track)
  const stations=legs.map(s=>Math.ceil(s.distance()/21))
  const mesh=new InstancedMesh(crag(),material,stations.reduce((a,b)=>a+b,0)*10)
  mesh.name='Lab asteroid belt'
  // Bin by depth once while building the field. A candidate only needs to
  // test rocks whose bounds reach the same slice, even on a hairpin turn.
  const slices=new Map(),cell=z=>Math.floor(z/96)
  function add(rock){
    const [p,r,b=r]=rock
    for(let k=cell(p.z-b-1);k<=cell(p.z+b+1);k++){
      if(!slices.has(k))slices.set(k,[])
      slices.get(k).push(rock)
    }
  }
  function overlap(p,r){
    for(let k=cell(p.z-r-1);k<=cell(p.z+r+1);k++){
      const bucket=slices.get(k)
      if(bucket)for(const rock of bucket){
        const q=rock[0],d=r+(rock[2]??rock[1])+2
        if(Math.abs(p.x-q.x)<d&&Math.abs(p.y-q.y)<d&&p.distanceToSquared(q)<d*d)return true
      }
    }
    return false
  }
  for(const rock of g.rocks)add(rock)
  for(const [i,leg] of legs.entries()){
    const axis=leg.delta(new Vector3()).normalize()
    const right=new Vector3(1,0,0).projectOnPlane(axis).normalize()
    const up=right.clone().cross(axis)
    for(let j=0;j<stations[i];j++)for(let k=0;k<10;k++){
      // Interleave small foreground fragments, medium boulders and broad
      // silhouettes. Do not put them into concentric rings around the gates.
      const outer=k>=6
      const angle=(k%6)*2.39996323+(i*13+j)*1.731+rand()*.85
      const r=outer?13+rand()**1.8*52:3.2+rand()**2*17
      const p=leg.at((j+rand())/stations[i],new Vector3())
      const dock=g.free&&Math.abs(p.z+548)<320
      const lateral=(dock?210:outer?108:50)+r+rand()**1.35*(outer?270:61)
      p.addScaledVector(right,Math.cos(angle)*lateral).addScaledVector(up,Math.sin(angle)*lateral)
      if(g.free&&Math.abs(p.z+548)<205+r&&Math.hypot(p.x,p.y)<200+r)continue
      if(legs.some(s=>s.closestPointToPoint(p,true,near).distanceToSquared(p)<(50+r)**2)||overlap(p,r))continue
      dummy.position.copy(p)
      dummy.rotation.set(rand()*6,rand()*6,rand()*6)
      dummy.scale.setScalar(r);dummy.updateMatrix()
      const index=fixed.length
      mesh.setMatrixAt(index,dummy.matrix)
      const light=.54+rand()*.47
      mesh.setColorAt(index,tint.setRGB(light,light*(.83+rand()*.16),light*(.73+rand()*.28)))
      const rock=Object.assign([p,r],{mesh,index})
      fixed.push(rock)
      add(rock)
    }
  }
  mesh.count=fixed.length
  mesh.computeBoundingSphere()
  scene.add(mesh)
  return {mesh,fixed}
}

export function installBelt(g,scene,tex,contact,track=z=>new Vector3(0,0,-z)){
  if(g.labBelt || !g.rocks || !(g.free||g.gates?.length))return
  const segments=g.gates.map((gate,i)=>new Line3(i?g.gates[i-1].position:new Vector3(),gate.position))
  const material=new MeshStandardMaterial({map:tex('diff.jpg'),normalMap:tex('nor_gl.jpg',false),
    roughness:.88,metalness:.08,color:0xe4d7ca})
  const {mesh,fixed}=populate(g,scene,segments,material,track)
  const original=g.rocks,dense=original.concat(fixed)
  const obj=new Mesh(mesh.geometry,material.clone())
  obj.name='Lab intercept asteroid'
  obj.material.emissive.setHex(0x542811)
  obj.scale.setScalar(radius);scene.add(obj)
  const incoming={pos:obj.position,velocity:new Vector3(),rad:radius,obj,destroyed:true,labTerminal:true}
  const nearest=new Vector3(),relative=new Vector3(),prior=new Vector3(),motion=new Vector3()
  let on=false,lost=0,remaining=0,distance=0
  function setOn(value){
    on=value;mesh.visible=on;g.rocks=on?dense:original
  }
  function clear(){
    lost=remaining=distance=0
    incoming.destroyed=true;incoming.reason=null;obj.visible=false
    obj.position.set(0,0,0);incoming.velocity.set(0,0,0)
    obj.rotation.set(0,0,0)
  }
  function sync(){
    if(on!==enabled()){setOn(!on);clear();g.textureRefresh=true}
  }
  function advance(prev,dt){
    sync()
    if(!on||!dt||!(g.story||g.trial)||g.lesson||g.sortie?.active||g.wreck||g.impact||g.result||
       g.time<=0||g.state!=='run'||!segments[g.next])return false
    // 3,600 additions of 1/120 can leave the clock a picosecond short.
    if(g.story&&g.time<deadline&&deadline-g.time<1e-9)g.time=deadline
    if(!remaining){
      const due=g.story&&g.time>=deadline-flight
      if(!due){
        if(g.story&&g.pass>=3){lost=0;return false}
        segments[g.next].closestPointToPoint(g.p,true,nearest)
        relative.subVectors(g.p,nearest)
        distance=relative.length()
        // Returning to a missed gate is allowed even from far beyond its plane.
        const returning=motion.subVectors(g.p,prev).dot(relative)<-8*dt*distance
        if(distance<limit||returning){lost=0;return false}
        lost+=dt
        if(lost+1e-8<grace)return false
      }
      remaining=due?Math.max(dt,deadline-g.time):flight
      incoming.reason=due?'deadline':'lost'
      incoming.destroyed=false
      obj.visible=true
      obj.position.set(50,26,-325).applyQuaternion(g.attitude).add(g.p)
      if(!due||g.time<deadline)return false
    }
    // Once launched, close the relative gap at a constant rate. Keep both
    // endpoints so even a boosted ship gets the actual swept contact normal.
    prior.copy(obj.position)
    relative.subVectors(prior,prev)
    // Target the shield surface (not the ship's centre) at exactly 30 s.
    // The tiny margin avoids a floating-point touch one physics tick early.
    let next=Math.max(0,remaining-dt)
    if(incoming.reason==='deadline')next=Math.max(0,deadline-g.time)
    if(g.story&&g.time>=deadline)next=0
    const gap=contactDistance+.01
    const range=next?gap+(relative.length()-gap)*(next/remaining):contactDistance-.5
    obj.position.copy(g.p).addScaledVector(relative.normalize(),range)
    incoming.velocity.subVectors(obj.position,prior).divideScalar(dt)
    obj.rotation.x+=dt*.73;obj.rotation.y+=dt*.52
    remaining=next
    if(contact(g,prev,obj.position,radius,incoming.velocity,prior,incoming)){
      incoming.destroyed=true;obj.visible=false
      lost=remaining=0
      return true
    }
    return false
  }
  function warn(ctx,w,h){
    if(!on||(!lost&&!remaining)||g.state!=='run'||g.impact||g.result||g.wreck)return
    const safe=globalThis.__sfLab?.safeArea,scale=w/(globalThis.innerWidth||w)
    const l=(safe?.left||0)*scale, r=w-(safe?.right||0)*scale
    const x=(l+r)/2,y=Math.max(62,h*.16),span=Math.min(r-l-12,374)
    if(span<80)return
    const label=remaining?(incoming.reason==='deadline'?'운석 접근 · 충돌 임박':'추적 운석 접근 · 충돌 임박'):
      '항로 이탈 '+Math.round(distance)+' m · '+(Math.ceil((grace-lost)*10)/10).toFixed(1)+'초 안에 복귀하세요'
    ctx.save()
    ctx.fillStyle='#1b0f09f5';ctx.fillRect(x-span/2,y-20,span,34)
    ctx.fillStyle=remaining?'#ff8268':'#ffd09b'
    ctx.fillRect(x-span/2,y+11,span*(remaining?1:lost/grace),3)
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 16px sans-serif'
    ctx.fillText(label,x,y-4,span-12)
    ctx.restore()
  }
  g.labBelt={
    fixed,incoming,segments,sync,advance,warn,
    get enabled(){return on},
    get deadline(){return g.story&&on?deadline:null},
    get remainingSeconds(){return g.story&&on?Math.max(0,deadline-g.time):null},
    reset(){setOn(enabled());clear()},
    snapshot(){return {on,lost,remaining,distance,reason:incoming.reason,pos:obj.position.toArray(),
      velocity:incoming.velocity.toArray(),rotation:obj.rotation.toArray()}},
    restore(s){
      setOn(s.on);lost=s.lost;remaining=s.remaining;distance=s.distance
      incoming.reason=s.reason
      obj.position.fromArray(s.pos);incoming.velocity.fromArray(s.velocity)
      obj.rotation.fromArray(s.rotation)
      obj.visible=on&&remaining>0;incoming.destroyed=!obj.visible
    }
  }
  g.labBelt.reset()
}
