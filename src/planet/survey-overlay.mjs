const width=1536
const wrap=n=>n-width*Math.floor(n/width)
const delta=n=>wrap(n+width/2)-width/2
const landing={x:144,z:144}
const meters=(a,b)=>Math.ceil(Math.hypot(delta(a.x-b.x),delta(a.z-b.z)))
const valid=p=>Number.isFinite(p?.x)&&Number.isFinite(p.z)
function shape(parent,tag,attrs={},label){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value)
  if(label!=null)node.textContent=label
  parent.append(node)
  return node
}

// A signal represents an entire 192 m survey square. Only its coarse centre
// reaches the SVG, even in titles and accessibility labels.
function signals(svg,districts,known){
  const layer=shape(svg,'g',{class:'survey-signals','pointer-events':'none',fill:'#ffcc70',stroke:'#ffcc70'})
  const terrain=svg.querySelector(':scope > image')
  if(terrain)terrain.after(layer)
  const cells=new Set()
  for(const site of districts){
    if(!valid(site)||known.has(site.id))continue
    const x=192*Math.floor(wrap(site.x)/192)+96
    const z=192*Math.floor(wrap(site.z)/192)+96
    const key=x+width*z
    if(cells.has(key))continue
    cells.add(key)
    // The radius covers the square's corners and continues across map seams.
    const copies=c=>c<140?[c,c+width]:c>width-140?[c,c-width]:[c]
    for(const cx of copies(x))for(const cy of copies(z)){
      shape(layer,'circle',{cx,cy,r:140,'fill-opacity':.09,'stroke-dasharray':'7 5',
        'stroke-width':1.6,'vector-effect':'non-scaling-stroke'})
    }
  }
  return cells.size
}

export function addSurveyOverlay(svg,p,ground,state,known,onPin,pin){
  if(ground.size!==width)return
  const info=svg.closest('.chart-layout')?.querySelector('.chart-info')
  svg.querySelectorAll('.survey-signals,.survey-stops').forEach(node=>node.remove())
  info?.querySelector('.survey-destinations')?.remove()
  const undiscovered=signals(svg,ground.districts??[],known??new Set())
  const layer=shape(svg,'g',{class:'survey-stops'})
  const marker=svg.querySelector('.survey-pin')
  if(marker)marker.before(layer)
  const panel=document.createElement('section')
  panel.className='survey-destinations'
  panel.innerHTML='<h3>귀환과 보급 <small>선택하여 핀 지정</small></h3>'+
    (undiscovered?'<p>노란 점선 원 안에 미확인 신호가 있습니다.</p>':'')+
    '<ul class="chart-sites" style="max-height:190px;overflow:auto;touch-action:pan-y"></ul>'
  const list=panel.querySelector('ul')
  const stops=[]
  const anchor=info?.querySelector('.chart-tools,.chart-network')
  if(anchor)(info.querySelector('.chart-tools')??anchor).after(panel)
  else info?.append(panel)

  function stop(point,name,number){
    const home=point===landing
    const active=home||point.active!==false
    const status=home?'귀환 경로 안내':active?'가동 중 · 산소와 전력 충전':'가동 중지 · 충전 불가'
    const color=home?'#ffab76':active?'#81ffdf':'#ff9889'
    const distance=meters(p,point)+' m'
    const x=wrap(point.x),z=wrap(point.z)
    const selected=home?!!pin?.home:!!point.id&&pin?.postId===point.id
    const destination=home?{x,z,name,home:true}:{x,z,y:point.y,name,postId:point.id}
    const pick=()=>onPin?.(selected?null:destination)
    const mark=shape(layer,'g',{transform:'translate('+x+' '+z+')',cursor:onPin?'pointer':'default'})
    shape(mark,'title',{},name+' · '+status+' · '+distance)
    const icon=shape(mark,'g',{style:'transform:scale(calc(6 / var(--atlas-zoom, 6)))'})
    shape(icon,'circle',{r:7,fill:'transparent'})
    if(home){
      shape(icon,'path',{d:'M-7 3L0 -7L7 3M-5 2V7H5V2',fill:'none',stroke:color,'stroke-width':1.5})
    }else{
      const right=x<width-68
      shape(icon,'circle',{r:5,fill:'#132337',stroke:color,'stroke-width':1.2})
      shape(icon,'path',{d:active?'M-3 0H3M0 -3V3':'M-2 -2L2 2M-2 2L2 -2',stroke:color,'stroke-width':1.6})
      shape(icon,'text',{x:right?7:-7,y:2.6,'text-anchor':right?'start':'end',fill:color,
        'font-size':8,'font-weight':700,'paint-order':'stroke',stroke:'#0a1421','stroke-width':2},number)
    }
    if(onPin)mark.addEventListener('click',e=>{e.stopPropagation();pick()})
    const row=document.createElement('li')
    const button=document.createElement('button')
    button.type='button'
    button.dataset.stop=home?'landing':number
    button.setAttribute('aria-pressed',String(selected))
    button.disabled=!onPin
    button.innerHTML='<b></b><strong></strong><span></span>'
    button.querySelector('b').textContent=name
    button.querySelector('b').style.color=color
    button.querySelector('strong').textContent=selected?'핀 해제':distance
    button.querySelector('span').textContent=status
    button.addEventListener('click',pick)
    row.append(button)
    list.append(row)
    // Route previews need the same ID, precise position and height as a tap.
    stops.push({destination,mark,button,status})
  }
  stop(landing,'착륙지')
  const posts=(state.posts??[]).map((post,index)=>({post,index})).filter(({post})=>valid(post))
  posts.sort((a,b)=>meters(p,a.post)-meters(p,b.post))
  for(const {post,index} of posts){
    const number=post.name?.match(/\d+/)?.[0]??String(index+1).padStart(2,'0')
    stop(post,post.name||'보급소 '+number,number)
  }
  return stops
}
