import {BoxGeometry, InstancedMesh, MeshBasicMaterial, Object3D, ConeGeometry, MeshStandardMaterial, Color} from 'three'
import {build, costs, labels, resources, tickBase} from './economy.mjs'
import {affordable} from './work.mjs'
import {button, dialog} from '../interface/ui.mjs'
import {distance, random} from '../planet/terrain.mjs'

export const plots = Object.freeze({
  solar:{x:151,z:145}, hab:{x:152,z:140}, greenhouse:{x:147,z:136}
})
const order=Object.keys(plots)
const descriptions=['발전 6 kW · 축전지 충전','주민 2명 · 전력 2 kW','주민 1명 추가 · 전력 3 kW']
const loads=[0,0,2,5]
const capacity=150 // kJ, 30 s of essential loads with both buildings at night
const daylight=h=>h>=6&&h<18
const percent=v=>Math.floor((v??0)*100)
const residents=e=>[0,0,2,3][e.buildings.length]

function placementError(ground,site,{player,park,posts=[]}){
  if(player&&distance(site,player)<1.95)return '추천 부지에서 두 걸음 물러나세요.'
  if(park&&distance(site,park)<3.2)return '추천 부지의 로버를 옮겨 주세요.'
  if(posts.some(post=>distance(site,post)<2.1))return '추천 부지의 보급소를 먼저 회수하세요.'
  let low=Infinity,high=-Infinity
  for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
    const h=ground.height(site.x+i*.5,site.z+j*.5)
    low=Math.min(low,h)
    high=Math.max(high,h)
  }
  if(!Number.isFinite(high-low)||high-low>=.55)return '추천 부지의 경사가 너무 가파릅니다.'
}

// Ground-level conduit segments, lit windows, and low grass beyond the dome's planter.
// Matrices are rebuilt only on a change of layout. Growth reveals the same seeded meadow.
function infrastructure(scene,ground){
  function batch(geometry,material,n){
    const m=new InstancedMesh(geometry,material,n)
    m.count=0
    m.visible=false
    scene.add(m)
    return m
  }
  const box=new BoxGeometry()
  const pipes=batch(box,new MeshStandardMaterial({color:0x384550,metalness:.15}),128)
  const guides=batch(box,new MeshBasicMaterial({color:0xffebaa}),144)
  const grass=batch(new ConeGeometry(.09,1,4),new MeshStandardMaterial({flatShading:true}),768)
  const pose=new Object3D(),tint=new Color()
  let signature='',blades=0
  function place(batch,x,y,z,w,h,d,yaw,tilt=0){
    pose.position.set(x,y,z)
    pose.rotation.set(0,yaw,tilt,'YXZ')
    pose.scale.set(w,h,d)
    pose.updateMatrix()
    batch.setMatrixAt(batch.count++,pose.matrix)
  }
  function layout(sites){
    pipes.count=guides.count=grass.count=0
    for(let i=1;i<sites.length;i++){
      const a=sites[i-1],b=sites[i]
      const length=distance(a,b),angle=Math.atan2(b.x-a.x,b.z-a.z)
      const n=Math.min(64,Math.ceil(length/.36))
      for(let j=0;j<n;j++){
        const f=(j+.5)/n
        const x=a.x+(b.x-a.x)*f,z=a.z+(b.z-a.z)*f
        const y=ground.height(x,z)
        place(pipes,x,y+.04,z,.12,.09,length/n+.025,angle)
        if(j%3===0)place(guides,x,y+.091,z,.06,.012,.105,angle)
      }
    }
    const hab=sites[1],dome=sites[2]
    if(hab){
      for(let i=1;i<12;i++){
        const angle=i*Math.PI/6
        place(guides,hab.x+1.21*Math.sin(angle),ground.height(hab.x,hab.z)+1.27,
          hab.z+1.21*Math.cos(angle),.37,.41,.027,angle)
      }
    }
    if(dome){
      const rng=random(ground.seed+711)
      for(let i=0;i<256;i++){
        const a=i*2.4,r=3.28+Math.sqrt(i/256)*4.5+rng()*.5
        const x=dome.x+Math.cos(a)*r,z=dome.z+Math.sin(a)*r
        if(sites.some(s=>distance(s,{x,z})<2)||resources.some(s=>distance(s,{x,z})<1))continue
        if(distance({x,z},{x:144,z:144})<5||ground.slope(x,z)>.28)continue
        const y=ground.height(x,z),h=.14+rng()*.37
        for(let k=0;k<3;k++){
          const tilt=(k-1)*.64
          place(grass,x,y+h*.31,z,1,h,1,a,tilt)
          grass.setColorAt(grass.count-1,tint.setHSL(.22+rng()*.18,.6,.25+rng()*.23))
        }
      }
      if(grass.instanceColor)grass.instanceColor.needsUpdate=true
    }
    blades=grass.count
    for(const mesh of [pipes,guides,grass]){
      mesh.instanceMatrix.needsUpdate=true
      mesh.computeBoundingSphere()
    }
  }
  function reset(){
    signature=''
    pipes.visible=guides.visible=grass.visible=false
    pipes.count=guides.count=grass.count=blades=0
  }
  function render(e,time,hour){
    const key=e.buildings.map(b=>[b.kind,b.x,b.z].join('/')).join(',')
    if(signature!==key){layout(e.buildings);signature=key}
    pipes.visible=pipes.count>0
    guides.visible=guides.count>0&&e.power>0
    guides.material.color.set(daylight(hour)?0x74e3dc:0xffc275).multiplyScalar(.98+.055*Math.cos(time*2))
    grass.count=3*Math.floor(e.green*blades/3)
    grass.visible=grass.count>0
  }
  return {reset,render}
}

export function createBase(scene,ground){
  const {reset,render}=infrastructure(scene,ground)
  // Adjacent seeds can put the eastern cliff across the habitat pad.
  // Choose the backup before checking occupancy so a parked rover cannot move a blueprint.
  const sites={...plots}
  if(placementError(ground,sites.hab,{}))sites.hab={x:149,z:140}
  function step(e,dt,hour){
    const count=e.buildings.length
    if(!count||!Number.isFinite(dt)||dt<=0)return
    const load=loads[count]
    const stored=Number.isFinite(e.reserve)?Math.min(capacity,Math.max(e.reserve,0)):capacity
    const sun=daylight(hour)
    // The final partial second on backup must never advance crops past exhaustion.
    const active=sun?dt:load?Math.min(dt,stored/load):0
    e.reserve=sun?Math.min(capacity,stored+(6-load)*dt):Math.max(0,stored-load*dt)
    e.power=6-load
    if(active>0)tickBase(e,active)
    if(!sun&&(!load||e.reserve===0))e.power=0
  }
  function menu(work){
    const e=work.economy,n=e.buildings.length,id=order[n]
    const row=(a,b)=>'<div class="row"><span>'+a+'</span><strong>'+b+'</strong></div>'
    const charge=n?percent((e.reserve??capacity)/capacity):0
    let content=row('잔여 전력 · 축전지',(e.power??0)+' kW · '+charge+'%')
      +row('주민 · 관개 · 녹화',residents(e)+'명 · '+percent(e.water)+'% · '+percent(e.green)+'%')
    let choices=''
    if(!e.repaired)content+='<p>기체를 수리하면 루미가 착륙장 동쪽에 기지 건설을 시작합니다.</p>'
    else if(id){
      const site=sites[id], canBuild=affordable(e,id)
      content+='<p>'+labels[id]+'　'+descriptions[n]+'<br>추천 부지　'+site.x+' E / '+site.z+' S</p>'
      for(const [key,amount] of Object.entries(costs[id]))content+=row(labels[key],e.bag[key]+' / '+amount)
      choices=canBuild?button('base-build-'+id,labels[id]+' 건설','자재 사용','primary'):
        button('base-track-'+id,'부족한 재료 추적','Q 목표 보기','primary')
    }else{
      const seconds=Math.ceil(Math.max(0,.25-e.water)*8+(1-e.green)*20)
      content+='<p>'+(e.green>=1?'녹화 완료 · 온실에서 자란 식물이 주변 모래밭까지 퍼졌습니다.':
        e.power>0?'얼음이 녹고 있습니다. 관개 25%부터 식물이 퍼집니다. 녹화까지 약 '+seconds+'초 남았습니다.':
        '축전지가 소진됐습니다. 해가 뜨면 온실이 다시 작동합니다. T로 낮으로 전환하세요.')+'</p>'
    }
    if(order.includes(work.tracking))choices+=button('base-stop','건설 재료 추적 해제')
    dialog('OUTPOST   /   '+n+' OF 3','기지 건설',content,choices+button('close','돌아가기','Esc'))
  }
  function act(action,work,occupants={}){
    const e=work.economy,id=order[e.buildings.length]
    const fail=message=>({ok:false,changed:false,message})
    if(!e.repaired)return fail('먼저 기체를 수리하세요.')
    if(action==='base-stop'){
      work.track(null)
      return {ok:true,changed:false,message:'추적을 해제했습니다.'}
    }
    if(!id)return fail('기지 건설이 완료됐습니다.')
    if(action==='base-track-'+id){
      work.track(id)
      return {ok:true,changed:false,message:labels[id]+' 재료 추적 · 준비되면 B로 건설하세요.'}
    }
    if(action!=='base-build-'+id)return fail('건설 순서를 다시 확인하세요.')
    const p=sites[id]
    const blocked=placementError(ground,p,occupants)
    if(blocked)return fail(blocked)
    const result=build(e,id,p.x,p.z)
    if(result.ok){
      e.reserve??=capacity
      work.track(null)
    }
    return {...result,changed:result.ok}
  }
  function snapshot(e){
    return {buildings:e.buildings.length,residents:residents(e),green:e.green,water:e.water??0,power:e.power??0,reserve:e.reserve??0}
  }
  return {reset,step,render,menu,act,snapshot,plots:sites}
}
