import {button,dialog,el} from './ui.mjs'
import {costs,deposits,labels,modules,recipe} from '../surface/economy.mjs'
import {suitMax,supplyLimit} from '../surface/suit.mjs'
import './workbench.css'

const plans={
  water:{name:'물',amount:12,yield:2,cost:{ice:1},
    icon:'<path d="M17 5h14v6H17zM18 11v3l-7 7v18l4 4h18l4-4V21l-7-7v-3"/><path d="M11 25q6-3 13 0t13 0v14l-4 4H15l-4-4Z" fill="currentColor" opacity=".35"/><path d="M16 24v12m5 2h10"/>'},
  oxygen:{name:'비상 산소',amount:60,yield:1,cost:{quartz:1},
    icon:'<path d="M21 11V5h7v6m0-4h6m0-3v6"/><rect x="12" y="11" width="24" height="32" rx="9"/><path d="M12 21h24v13H12z" fill="currentColor" opacity=".35"/><circle cx="22" cy="27" r="4"/><path d="m29 28 2 1-2 3h3"/>'},
  kit:{name:'응급 키트',amount:45,yield:1,cost:{dust:1,iron:1},
    icon:'<path d="M16 13V9q0-3 3-3h10q3 0 3 3v4"/><rect x="4" y="13" width="40" height="28" rx="5"/><path d="M9 19v16m30-16v16"/><path d="M21 19h6v5h5v6h-5v5h-6v-5h-5v-6h5z" fill="currentColor"/>'}
}

const materials=[...new Set(deposits.map(node=>node.kind))]
const stock=n=>Number.isSafeInteger(n)&&n>0?n:0
const unlimitedBatch=25

// Reserve the outstanding bills against unmined deposits first. Rover rewards
// are optional, and the emergency repair must stay payable from the bag.
function protectedStock(e){
  const reserve={}
  function add(bill){
    for(const [key,n] of Object.entries(bill))reserve[key]=(reserve[key]??0)+n
  }
  for(const id of modules){
    for(const level of [0,1]){
      if(level>=(e.upgrades?.[id]??0))add(recipe({upgrades:{[id]:level}},id))
    }
  }
  for(const id of ['solar','hab','greenhouse']){
    if(!e.buildings?.some(b=>b.kind===id))add(costs[id])
  }
  const mined=new Set(e.depleted)
  for(const {id,kind} of deposits){
    if(reserve[kind]>0&&!mined.has(id))reserve[kind]--
  }
  if(!e.repaired)add(costs.repair)
  return reserve
}

function product([kind,plan]){
  return `<button type="button" data-kind="${kind}">
    <svg viewBox="0 0 48 48" aria-hidden="true">${plan.icon}</svg>
    <span>${plan.name}<small>보유 <b></b>개</small></span>
  </button>`
}

const body=`<div id="workbench">
  <div class="wb-plans">${Object.entries(plans).map(product).join('')}</div>
  <div class="wb-detail">
    <div class="wb-top"><strong></strong><span><b></b><small></small></span><button type="button" data-use>1개 사용</button></div>
    <table>
      <thead><tr><th>재료</th><th>보유</th><th>보호</th><th>필요</th></tr></thead>
      <tbody></tbody>
    </table>
    <div class="wb-controls">
      <div class="wb-count">
        <button type="button" data-minus aria-label="제작 횟수 줄이기">−</button>
        <b></b>
        <button type="button" data-plus aria-label="제작 횟수 늘리기">+</button>
      </div>
      <button type="button" data-craft>제작<small></small></button>
      <button type="button" data-max>최대 제작<small></small></button>
    </div>
  </div>
  <div class="wb-status" role="status"></div>
  <div class="wb-stock">
    <div><strong>재료 가방</strong><span></span></div>
    <ul></ul>
  </div>
</div>`

export function workbench(work,suit){
  dialog('KITE 01　 /　 WORKBENCH','제작과 가방',body,button('close','닫기','Esc'),true)
  const root=el('workbench')
  const find=selector=>root.querySelector(selector)
  const products=root.querySelectorAll('[data-kind]')
  const minus=find('[data-minus]'),plus=find('[data-plus]')
  const craft=find('[data-craft]'),max=find('[data-max]'),use=find('[data-use]')
  const status=find('.wb-status')
  let kind='water',quantity=1

  function budget(){
    const e=work.economy,plan=plans[kind]
    const unlimited=e.unlimited===true
    const reserve=unlimited?null:protectedStock(e)
    const room=Math.floor((supplyLimit-suit.state.items[kind])/plan.yield)
    const rows=Object.entries(plan.cost).map(([key,n])=>{
      const have=stock(e.bag[key])
      if(unlimited)return {key,n:0,have,keep:0,available:unlimitedBatch}
      const keep=Math.min(have,reserve[key]??0)
      return {key,n,have,keep,available:Math.floor((have-keep)/n)}
    })
    const limit=Math.min(room,...rows.map(row=>row.available))
    return {rows,room,limit,unlimited}
  }

  function render(result){
    const focused=document.activeElement
    const plan=plans[kind],items=suit.state.items
    const {rows,room,limit,unlimited}=budget()
    quantity=Math.max(1,Math.min(quantity,limit))
    const batch=n=>n+'회 · '+n*plan.yield+'개'
    for(const choice of products){
      const key=choice.dataset.kind
      choice.setAttribute('aria-pressed',key===kind)
      choice.querySelector('b').textContent=items[key]
    }
    find('.wb-top strong').textContent=plan.name+' × '+plan.yield
    const oxygen=kind==='oxygen'
    const label=oxygen?'산소':'체력'
    const current=oxygen?suit.state.oxygen:suit.state.health
    const full=current>=suitMax
    const before=Math.round(current*10)/10
    const after=Math.min(suitMax,Math.round((current+plan.amount)*10)/10)
    const gain=Math.round((after-before)*10)/10
    find('.wb-top b').textContent=label+' +'+(!full&&!gain?'0.1 미만':gain)
    find('.wb-top small').textContent=full?suitMax+' / '+suitMax:(gain?before+' ':'')+'→ '+after
    const blocked=suit.state.health<=0?'구조 중':!items[kind]?'보유 없음':
      full?label+' 최대':''
    use.disabled=!!blocked
    use.textContent=blocked||'1개 사용'
    use.title=plan.name+' · '+use.textContent+' · '+label+' 최대 +'+plan.amount
    find('tbody').innerHTML=rows.map(({key,n,have,keep,available})=>
      `<tr><th scope="row">${labels[key]}</th><td>${have}</td><td>${keep}</td>
      <td class="${available<quantity?'wb-missing':''}">${n*quantity}</td></tr>`).join('')
    find('.wb-count b').textContent=quantity+'회'
    minus.disabled=quantity<=1
    plus.disabled=quantity>=limit
    craft.disabled=max.disabled=limit<1
    const held=items[kind]+'/'+supplyLimit+'개'
    const space=supplyLimit-items[kind]
    craft.querySelector('small').textContent=room?batch(quantity):held
    max.querySelector('small').textContent=room?batch(limit):space?(plan.yield-space)+'칸 부족':'한도 도달'
    const bag=work.economy.bag
    find('.wb-stock span').textContent=unlimited?'자원 무제한 · 한 번에 최대 '+unlimitedBatch+'회':'수리·강화·건설에 필요한 자원은 보호됩니다.'
    find('.wb-stock ul').innerHTML=materials.filter(key=>Object.hasOwn(bag,key)).map(key=>
      `<li class="${key in plan.cost?'wb-active':''}">${labels[key]}<b>${stock(bag[key])}</b></li>`).join('')

    const shortage=rows.find(row=>row.available<1)
    status.classList.toggle('wb-missing',result?!result.ok:!limit)
    if(result)status.textContent=result.message
    else if(!room&&space)status.textContent=plan.name+' '+held+' · 한 번에 '+plan.yield+'개 제작 · '+(plan.yield-space)+'칸 부족'
    else if(!room)status.textContent=plan.name+' '+held+' · 보유 한도에 도달했습니다.'
    else if(shortage)status.textContent=labels[shortage.key]+(shortage.keep
      ?' '+shortage.keep+'개는 임무에 필요해 남겨 둡니다.'
      :' '+shortage.n+'개가 필요합니다.')
    else status.textContent=(unlimited?'재료 소모 없음':rows.map(r=>labels[r.key]+' '+r.n*quantity+'개').join(' + '))+
      ' → '+plan.name+' '+quantity*plan.yield+'개 · 제작 후 총 '+(items[kind]+quantity*plan.yield)+'개'
    if(focused?.disabled&&root.contains(focused)){
      const next=(focused===plus||focused===minus)&&limit?craft:find('[aria-pressed=true]')
      next.focus({preventScroll:true})
    }
  }

  function make(all){
    const {rows,limit,unlimited}=budget()
    const times=all?limit:quantity
    if(times<1||times>limit)return render()
    const count=times*plans[kind].yield
    const result=suit.give(kind,count)
    if(!result.ok)return render(result)
    if(!unlimited){
      for(const {key,n} of rows)work.economy.bag[key]-=times*n
    }
    quantity=1
    render({ok:true,message:plans[kind].name+' '+count+'개 제작 완료 · 총 '+suit.state.items[kind]+'개 보유'})
  }

  for(const choice of products)choice.onclick=()=>{
    kind=choice.dataset.kind
    quantity=1
    render()
  }
  minus.onclick=()=>{quantity--;render()}
  plus.onclick=()=>{quantity++;render()}
  craft.onclick=()=>make(false)
  max.onclick=()=>make(true)
  use.onclick=()=>render(suit.use(kind))
  render()
}
