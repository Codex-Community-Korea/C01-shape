// Laboratory-only continuous collision detection. Each asset keeps its stock
// radius for A and a bound about its actual rotation centre for B.
const enabled='!g.mission && globalThis.__sfLab?.v?.hazards===true'
const physics=`
const labHull=5.5
export function labRockBound(geometry,x=1,y=1,z=1){
 const a=geometry.attributes.position
 let d=0
 for(let i=0;i<a.count;i++)d=max(d,(x*a.getX(i))**2+(y*a.getY(i))**2+(z*a.getZ(i))**2)
 return Math.sqrt(d)
}
// Earliest entry of a segment into an expanded sphere in the rock's frame.
// Cull by the swept box before doing a square root or allocating vectors.
function labEntry(a,b,c0,c1,r){
 const x=a.x-c0.x,y=a.y-c0.y,z=a.z-c0.z
 const Z=b.z-c1.z
 if((z>r&&Z>r)||(z< -r&&Z< -r))return Infinity
 const X=b.x-c1.x,Y=b.y-c1.y
 if((x>r&&X>r)||(x< -r&&X< -r)||(y>r&&Y>r)||(y< -r&&Y< -r))return Infinity
 const dx=X-x,dy=Y-y,dz=Z-z,c=x*x+y*y+z*z-r*r
 const dot=x*dx+y*dy+z*dz
 if(c<0)return 0
 if(dot>=0)return Infinity
 const disc=dot*dot-(dx*dx+dy*dy+dz*dz)*c
 if(disc<=0)return Infinity
 const t=c/(-dot+Math.sqrt(disc))
 return t<=1?t:Infinity
}
function labPulse(g,n,rock){
 g.labShieldHit={center:g.p.clone(),normal:n.clone().negate(),radius:rock?.labTerminal?labHull:hullRadius(g,labHull),at:g.time,rock}
}
export function labRockContact(g,previous,center,radius,velocity=null,previousCenter=center,rock=null){
 if(!(${enabled})||rock?.destroyed)return false
 const start=previous||g.p, r=radius+(rock?.labTerminal?labHull:hullRadius(g,labHull))
 const t=labEntry(start,g.p,previousCenter,center,r)
 if(!Number.isFinite(t))return false
 const normal=start.clone().sub(previousCenter).lerp(g.p.clone().sub(center),t)
 if(velocity)g.v.sub(velocity)
 if(normal.lengthSq()<1e-16){
  normal.copy(g.v).negate()
  if(normal.lengthSq()<1e-16)normal.set(0,0,1)
 }
 normal.normalize()
 // Place the ship on the entry face, including the rock's remaining motion.
 // If a restored state already overlaps, allow an outward escape.
 const gap=g.p.clone().sub(center).dot(normal)-r
 if(gap>=0&&t===0&&g.v.dot(normal)>=0){
  if(velocity)g.v.add(velocity)
  return false
 }
 g.p.copy(center).addScaledVector(normal,r)
 const terminal=rock?.labTerminal===true
 if(terminal){
  // Only a confirmed off-route intercept can end the protected mission.
  labPulse(g,normal,rock)
  g.protection=0
  if(g.trial&&!g.story){g.shields=0;g.damage.hull=1}
  g.lastStrike=min(g.lastStrike,g.time-.33)
 }
 impact(g,normal,0,g.route===0?'ice':'rock',velocity,rock)
 if(velocity)g.v.add(velocity)
 // The crash cinematic freezes the incoming object in world space.
 if(g.story&&g.contactEvent||g.wreck)resolveContact(g.v,normal,0)
 g.speed=g.v.length()
 return true
}
// A live A/B switch can start inside two expanded, overlapping hulls. If
// successive normal projections alternate, exit their union along the nearest
// clear axis. Each step moves beyond one sphere and cannot re-enter it.
function labClearOverlap(g,fields){
 let closest=Infinity,exit
 const offset=V()
 for(const axis of [V(1,0,0),V(-1,0,0),V(0,1,0),V(0,-1,0),V(0,0,1),V(0,0,-1)]){
  const point=g.p.clone()
  let moved
  do{
   moved=false
   for(const field of fields)if(field)for(const rock of field){
    if(rock.destroyed)continue
    const r=(rock[2]??rock[1])+hullRadius(g,labHull)
    offset.subVectors(point,rock[0])
    const depth=r*r-offset.lengthSq()
    if(depth<=0)continue
    const along=offset.dot(axis)
    point.addScaledVector(axis,Math.sqrt(along*along+depth)-along+.0001)
    moved=true
   }
  }while(moved&&point.distanceToSquared(g.p)<closest)
  const distance=point.distanceToSquared(g.p)
  if(distance===0)return
  if(distance<closest){closest=distance;exit=point}
 }
 if(exit)g.p.copy(exit)
}
// Only installBelt's immutable trailing instances have fixed positions and
// radii. Keep live references so destruction/restoration is checked per tick.
const labSlices=new WeakMap(),labEmpty=[]
function labFixedCandidates(g,start){
 const fixed=g.labBelt?.fixed
 if(!fixed?.length||!g.labBelt.enabled||!g.rocks)return null
 const cell=Math.floor(start.z/96)
 // A long or reverse crossing can visit many cells. A linear sweep keeps
 // original tie ordering without joining, sorting or duplicating candidates.
 if(cell!==Math.floor(g.p.z/96))return null
 const offset=g.rocks.length-fixed.length
 if(offset<0||g.rocks[offset]!==fixed[0]||g.rocks.at(-1)!==fixed.at(-1))return null
 let index=labSlices.get(fixed)
 if(!index||index.field!==g.rocks||index.count!==fixed.length){
  const bins=new Map()
  for(let i=0;i<fixed.length;i++){
   const rock=fixed[i]
   if(g.rocks[offset+i]!==rock)return null
   const z=rock[0].z,r=(rock[2]??rock[1])+labHull
   const low=Math.floor((z-r)/96),high=Math.floor((z+r)/96)
   if(!Number.isSafeInteger(low)||!Number.isSafeInteger(high)||high-low>128)return null
   for(let j=low;j<=high;j++){
    let group=bins.get(j)
    if(!group)bins.set(j,group=[])
    group.push(rock)
   }
  }
  index={field:g.rocks,count:fixed.length,bins}
  labSlices.set(fixed,index)
 }
 return index.bins.get(cell)??labEmpty
}
function labStaticContacts(g,previous){
 let start=previous||g.p
 const hull=hullRadius(g,labHull)
 const fields=[g.rocks,null,g.labDust]
 // Resolve the first rock on the path, then check adjacent overlap at rest.
 for(let pass=0;pass<4;pass++){
  let first=null,time=Infinity
  fields[1]=labFixedCandidates(g,start)
  for(let k=0;k<fields.length;k++){
   const field=fields[k]
   if(!field)continue
   const count=k===0&&fields[1]?field.length-g.labBelt.fixed.length:field.length
   for(let i=0;i<count;i++){
    const rock=field[i],p=rock[0],r=rock[2]??rock[1]
    if(rock.destroyed)continue
    const t=labEntry(start,g.p,p,p,r+hull)
    if(t<time){time=t;first=rock}
   }
  }
  if(!first)return
  labRockContact(g,start,first[0],first[2]??first[1],null,first[0],first)
  if(g.wreck||g.story&&g.contactEvent)return
  start=g.p
 }
 labClearOverlap(g,[g.rocks,g.labDust])
}
`

export default function shield(file,code){
 function change(before,after){
  const parts=code.split(before)
  if(parts.length!==2)throw Error(`[lab shield] ${file}: expected one "${before}", found ${parts.length-1}`)
  code=parts.join(after)
 }
 function after(anchor,extra){change(anchor,anchor+extra)}
 function use(names){code=`import {${names}} from './flight.mjs'\n`+code}
 if(file==='src/orbit/flight.mjs'){
  after('export function initPilot(g){',`
 if(g.labShieldHit)g.labShieldHit=null
 if(g.labRockStart)g.labRockStart=null`)
  change(' g.p.addScaledVector(v,dt)',` if(${enabled})(g.labRockStart??=V()).copy(g.p)
 g.p.addScaledVector(v,dt)`)
  const impact="export function impact(g,normal,depth,kind='metal',surfaceVelocity=null,rock=null){"
  change(impact,physics+impact)
  after(' const incoming=g.v.dot(normal)',`
 if(${enabled}&&(kind==='rock'||kind==='ice')){
  const charge=g.trial&&!g.story&&g.protection<=0&&g.shields>0&&incoming<=-12
  if(g.protection>0||charge){
   g.p.addScaledVector(normal,depth+.0001)
   resolveContact(g.v,normal,0)
   g.speed=g.v.length()
   if(charge)chargeBarrier(g,normal,rock)
   if(incoming<=-12||incoming<0&&(!g.labShieldHit||g.labShieldHit.rock!==rock)){
    g.msg='방어막 충격 흡수';g.flash=.78
    labPulse(g,normal,rock)
   }
   return
  }
 }`)
  // A terminal chase ends on actual contact, including a glancing blow. Keep
  // its measured speed and velocity in the report, without injecting a kick.
  change(' if(incoming>=0)return',' if(incoming>=0&&!rock?.labTerminal)return')
  change('(g.story||g.trial) && incoming<=-32 ?', '(g.story||g.trial) && (incoming<=-32||rock?.labTerminal) ?')
  change('speed:-incoming,normal:normal.toArray()', 'speed:rock?.labTerminal?g.v.length():-incoming,normal:normal.toArray()')
  change('strike(g,normal,-incoming,kind)','strike(g,normal,rock?.labTerminal?max(32,g.v.length(),event?.speed||0):-incoming,kind)')
  change('export function rocks(g){',`export function rocks(g,previous=g.labRockStart){
 if(${enabled})return labStaticContacts(g,previous)`)
 }
 if(file==='src/orbit/main.js'){
  after(' game.drifters=[]','\n game.labDust=[]')
  after(' const a=g.attributes.position','\n let labBound=0')
  after('  a.setXYZ(i,x*f,y*f*(.57+k*.047),z*f*.86)','\n  labBound=Math.max(labBound,Math.hypot(a.getX(i),a.getY(i),a.getZ(i)))')
  change('if(sz>1.1)game.rocks.push([d.position.clone(),sz*.81])',
   'if(sz>1.1)game.rocks.push([d.position.clone(),sz*.81,sz*labBound]);else if(!game.mission)game.labDust.push([d.position.clone(),0,sz*labBound])')
 }
 if(file==='src/orbit/cinema.js'){
  use('labRockBound')
  after('const bulk=add(scene,new T.InstancedMesh(geo,m,49)),d=new T.Object3D()','\n const labBound=labRockBound(geo,1,1.15,.77)')
  change('g.rocks.push([d.position.clone(),r*.88])','g.rocks.push([d.position.clone(),r*.88,r*labBound])')
 }
 if(file==='src/orbit/traffic.js'){
  use('labRockBound')
  after(' asteroid.computeVertexNormals()','\n const labBound=labRockBound(asteroid)')
  after('  if(!junk)o.scale.setScalar(m.rad)','\n  if(!junk)m.labRadius=labBound*m.rad')
 }
 if(file==='src/orbit/circuits.mjs'){
  use('labRockContact,rocks')
  after('function moving(g){',`\n const labPrevious=${enabled}&&g.route!==6?V():null`)
  change('  moveHazard(m,g.time)',`  if(labPrevious)labPrevious.copy(m.pos)
  moveHazard(m,g.time)
  if(labPrevious)labRockContact(g,g.labRockStart,m.pos,m.labRadius??m.rad,m.velocity,labPrevious,m)
  if(m.destroyed)continue`)
  change('  if(d.lengthSq()>1500)continue','  if(labPrevious||d.lengthSq()>1500)continue')
  code+=`
export function labPracticeContacts(g){
 if(!(${enabled}))return
 const saved=g.protection
 g.protection=max(saved||0,1)
 if(g.movers?.length)moving(g)
 rocks(g)
 g.protection=saved
}
`
 }
 if(file==='src/orbit/lesson.js'){
  code="import {labPracticeContacts} from './circuits.mjs'\n"+code
  for(const keys of ['input','guided'])after(`pilot(g,stats,${keys},dt);`,'\n    labPracticeContacts(g);')
 }
 if(file==='src/orbit/approach.js'){
  use('labRockContact,labRockBound')
  after('    geo.computeVertexNormals();','\n    const labScale=labRockBound(geo);')
  change('return { obj, v:new T.Vector3() };','return { obj, v:new T.Vector3(), labScale };')
  change('    m.obj.position.addScaledVector(m.v,dt);',`    const labPrevious=${enabled}?m.obj.position.clone():null;
    m.obj.position.addScaledVector(m.v,dt);`)
  after('    m.obj.rotation.x += dt*.33;',`
    if(labPrevious){
      labRockContact(g,g.labRockStart,m.obj.position,m.radius*(m.labScale??1),m.v,labPrevious,m);
      if(g.contactEvent)break;
      continue;
    }`)
 }
 return code
}
