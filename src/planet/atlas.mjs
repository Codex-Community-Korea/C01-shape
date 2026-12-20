const world=1536, local=256, closest=96
const clamp=(n,max,min=0)=>Math.min(max,Math.max(min,n))
const cameras=new WeakMap()
const wrap=n=>n-world*Math.floor(n/world)
const shift=(n,center)=>-world*Math.round((n-center)/world)
const near=(n,center)=>n+shift(n,center)
let layerId=0

// Reuse only the ground, regions and paths. Each marker remains a single live
// DOM target in the copy nearest the viewport, including across both seams.
function repeatGround(svg,markers){
  const ground=document.createElementNS(svg.namespaceURI,'g')
  ground.id='atlas-ground-'+(++layerId)
  for(const child of [...svg.children]){
    if(!markers.has(child)&&!child.matches('.survey-stops'))ground.append(child)
  }
  svg.prepend(ground)
  const copies=[]
  for(const dx of [-world,0,world])for(const dz of [-world,0,world]){
    if(!dx&&!dz)continue
    const copy=document.createElementNS(svg.namespaceURI,'use')
    copy.setAttribute('href','#'+ground.id)
    copy.setAttribute('x',dx)
    copy.setAttribute('y',dz)
    copy.setAttribute('pointer-events','none')
    copy.setAttribute('aria-hidden','true')
    ground.before(copy)
    copies.push({dx,dz,copy})
  }
  return (x,z,size)=>{
    for(const {dx,dz,copy} of copies){
      const visible=x<dx+world&&x+size>dx&&z<dz+world&&z+size>dz
      copy.style.display=visible?'':'none'
    }
  }
}

// Pin selection and recording rebuild the dialog while the same sheet stays open.
function cameraFor(sheet,p){
  if(cameras.has(sheet))return cameras.get(sheet)
  const camera={x:p.x-local/2,z:p.z-local/2,size:local}
  if(sheet){
    cameras.set(sheet,camera)
    const observer=new MutationObserver(()=>{
      if(!sheet.hidden&&sheet.querySelector('#chart'))return
      cameras.delete(sheet)
      observer.disconnect()
    })
    observer.observe(sheet,{childList:true,attributeFilter:['hidden']})
  }
  return camera
}

function toolbar(field){
  const controls=document.createElement('div')
  controls.className='atlas-controls'
  controls.setAttribute('role','group')
  controls.setAttribute('aria-label','지도 범위')
  controls.innerHTML=`  <button type="button" data-atlas="all" title="전체 지도 보기">전체</button>
  <button type="button" data-atlas="home" title="내 위치 주변 256 m 보기">내 위치</button>
  <button type="button" data-atlas="out" aria-label="지도 축소">−</button>
  <span title="화면에 보이는 지도의 폭"></span>
  <button type="button" data-atlas="in" aria-label="지도 확대">+</button>`
  const title=field.closest('.dialog')?.querySelector('#modalTitle')
  if(title){
    const heading=document.createElement('div')
    heading.className='atlas-heading'
    title.style.margin='0'
    title.before(heading)
    heading.append(title,controls)
  }else field.before(controls)
  return controls
}

export function enableAtlas(svg,p,onPin,navigation,newPin){
  if(svg.viewBox.baseVal.width!==world||svg.classList.contains('atlas'))return
  const plot=svg.closest('.chart-plot')??svg
  const field=svg.closest('.chart-field')??plot
  svg.classList.add('atlas')
  plot.classList.add('atlas')
  plot.style.touchAction='none'
  plot.style.overflow='hidden'
  const controls=toolbar(field)
  const [global,home,out,into]=controls.querySelectorAll('button')
  const scale=controls.querySelector('span')
  const camera=cameraFor(svg.closest('#sheet'),p)
  // The initial label side was chosen for the entire planet. Re-evaluate it
  // around the local field, retaining each marker's original clearance.
  const anchors=[...svg.querySelectorAll('.chart-region,.chart-target')]
  const labels=[...field.querySelectorAll('.chart-tag')].map(tag=>{
    const {left,right,top}=tag.style
    const end=world*(left?parseFloat(left):100-parseFloat(right))/100
    const mark=anchors.find(el=>el.querySelector('title')?.textContent.startsWith(tag.textContent+' '))
    const x=mark?.cx?.baseVal.value??mark?.transform?.baseVal[0]?.matrix.e??end
    return {tag,x,z:world*parseFloat(top)/100,gap:Math.abs(end-x)}
  })
  // Keep labels, buttons and the pilot legible without enlarging physical areas.
  const groups=[...svg.querySelectorAll(':scope > g[transform],:scope > .survey-stops > g[transform]')]
  const marks=groups.map(g=>{
    const {e:x,f:z}=g.transform.baseVal[0].matrix
    const resize=g.matches('.chart-target,.survey-pin,.chart-field-point,:has(> circle[r="2.8"])')
    return {g,x,z,resize,position:g.getAttribute('transform')}
  })
  for(const path of svg.querySelectorAll(':scope > path'))path.setAttribute('vector-effect','non-scaling-stroke')
  const repeat=repeatGround(svg,new Set(groups))
  const limit=(size)=>clamp(size,world,closest)
  const origin=(n,size)=>size===world?0:wrap(n+size/2)-size/2
  const homeX=wrap(p.x)-local/2,homeZ=wrap(p.z)-local/2
  const cell=navigation?.cursor
  // Assign the keyboard cursor to its nearest visible copy at either seam.
  function outside(){
    if(!cell)return false
    const {x,z,size}=camera
    const u=near(cell.x,x+size/2),v=near(cell.z,z+size/2)
    return u<Math.floor(x)||u>=x+size||v<Math.floor(z)||v>=z+size
  }
  function cursor(){
    const {x,z,size}=camera
    const read=key=>parseFloat(plot.style.getPropertyValue(key))*world/100
    const u=read('--pin-x'),v=read('--pin-z')
    if(!Number.isFinite(u)||!Number.isFinite(v))return
    plot.style.setProperty('--atlas-x',100*(x-shift(u,x+size/2))/world+'%')
    plot.style.setProperty('--atlas-z',100*(z-shift(v,z+size/2))/world+'%')
    return {u:near(u,x+size/2),v:near(v,z+size/2)}
  }
  function show(left,top,size){
    const x=origin(left,size),z=origin(top,size)
    const cx=x+size/2,cz=z+size/2
    Object.assign(camera,{x,z,size})
    if(outside()){
      cell.x=wrap(Math.floor(cx))
      cell.z=wrap(Math.floor(cz))
      navigation.move()
    }
    svg.setAttribute('viewBox',`${x} ${z} ${size} ${size}`)
    repeat(x,z,size)
    cursor()
    plot.style.setProperty('--atlas-zoom',world/size)
    for(const mark of marks){
      const {g,position,resize}=mark
      const dx=shift(mark.x,cx),dz=shift(mark.z,cz)
      const factor=resize?size/local*(g.matches('.chart-target')&&size>500 ? .68 : 1):1
      const transform=position+(dx||dz?` translate(${dx} ${dz})`:'')+(factor!==1?` scale(${factor})`:'')
      if(mark.current!==transform)g.setAttribute('transform',mark.current=transform)
    }
    for(const label of labels){
      const u=(near(label.x,cx)-x)/size,v=(near(label.z,cz)-z)/size
      const gap=label.gap/size
      const right=u>=.5 ? u+gap<=.78 : 1-u+gap>.78
      const inset=(right?u:1-u)+gap
      label.tag.hidden=size>340||u<0||u>1||inset>.78||v<.04||v>.96
      if(label.tag.hidden)continue
      label.tag.style.left=right?100*inset+'%':''
      label.tag.style.right=right?'':100*inset+'%'
      label.tag.style.top=100*v+'%'
    }
    global.setAttribute('aria-pressed',size===world)
    home.setAttribute('aria-pressed',size===local&&x===homeX&&z===homeZ)
    if(svg.dataset.atlasSize===String(size))return
    svg.dataset.atlasSize=size
    scale.textContent=Math.round(size)+' m'
    into.disabled=size===closest
    out.disabled=size===world
  }
  function zoom(size){
    const step=(camera.size-limit(size))/2
    show(camera.x+step,camera.z+step,limit(size))
  }
  global.onclick=()=>show(0,0,world)
  home.onclick=()=>show(homeX,homeZ,local)
  out.onclick=()=>zoom(camera.size*2)
  into.onclick=()=>zoom(camera.size/2)
  if(newPin&&outside())show(cell.x-camera.size/2,cell.z-camera.size/2,camera.size)
  else show(camera.x,camera.z,camera.size)

  // pinControls owns the keyboard coordinates. Follow its cursor after each step.
  function follow(){
    const point=cursor()
    if(!point)return
    const {u:x,v:z}=point
    const {size}=camera
    if(size===world)return
    // Pan by the overflow only. A one-cell step at the edge must not jump
    // half a viewport or reset the camera on the other axis.
    const margin=size*.04
    const followAxis=(start,point)=>clamp(start,point-margin,point-size+margin)
    const left=followAxis(camera.x,x),top=followAxis(camera.z,z)
    if(left!==camera.x||top!==camera.z)show(left,top,size)
  }
  if(cell)plot.addEventListener('keydown',e=>{if(e.defaultPrevented&&e.code.startsWith('Arrow'))follow()})

  // Keep the point under the wheel or the midpoint of a pinch stationary.
  function move(from,to,ratio){
    const m=svg.getScreenCTM()
    if(!m)return
    const size=limit(camera.size*ratio),r=size/camera.size
    show(camera.x*r+((from.x-m.e)-(to.x-m.e)*r)/m.a,
         camera.z*r+((from.y-m.f)-(to.y-m.f)*r)/m.d,size)
  }
  plot.addEventListener('wheel',e=>{
    if(!e.deltaY)return
    e.preventDefault()
    move(e,e,Math.exp(e.deltaY*(e.deltaMode ? .05 : .002)))
  },{passive:false})

  const pointers=new Map()
  let dragged=false
  function gesture(){
    const [a,b=a]=pointers.values()
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,gap:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
  }
  // Route labels are siblings of the plot. A drag starting on a label
  // should pan normally instead of activating that expedition on release.
  field.addEventListener('pointerdown',e=>{
    if(e.button!==0||pointers.size>=2)return
    dragged=pointers.size>0
    pointers.set(e.pointerId,e)
    // Retain the actual route/site/pin child as the target of a tap.
    e.target.setPointerCapture(e.pointerId)
  })
  field.addEventListener('pointermove',e=>{
    const start=pointers.get(e.pointerId)
    if(!start||!dragged&&Math.hypot(e.x-start.x,e.y-start.y)<5)return
    dragged=true
    const from=gesture()
    pointers.set(e.pointerId,e)
    const to=gesture()
    move(from,to,from.gap/to.gap)
  })
  const release=e=>pointers.delete(e.pointerId)
  for(const type of ['pointerup','pointercancel','lostpointercapture'])field.addEventListener(type,release)
  field.addEventListener('click',e=>{
    if(!e.detail&&!e.pointerType&&e.target===plot)return
    if(dragged&&(e.detail||e.pointerType)){
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    if(!onPin||e.target.closest('[data-route],.survey-pin,.chart-field-point,.survey-stops'))return
    const matrix=svg.getScreenCTM()
    if(!matrix)return
    const {x,y}=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse())
    // Reject taps released beyond the visible terrain before pinControls
    // wraps them. Negative coordinates inside a seam-crossing view are valid.
    const view=svg.viewBox.baseVal
    if(x>=view.x&&x<view.x+view.width&&y>=view.y&&y<view.y+view.height)return
    e.preventDefault()
    e.stopImmediatePropagation()
  },true)
}
