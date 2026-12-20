export const el = id => document.getElementById(id)
export const show = (id,value=true) => {el(id).hidden = !value}
const paths={
  volume:'<path d="M3 9v6h4l5 4V5L7 9zM16 8q4 4 0 8m3-11q7 7 0 14"/>',
  mute:'<path d="M3 9v6h4l5 4V5L7 9zM16 9l6 6m0-6-6 6"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M10 2h4l.8 2.6 2.4 1.3 2.7-.5 2 3.6-1.9 2v2l1.9 2-2 3.6-2.7-.5-2.4 1.3L14 22h-4l-.8-2.6-2.4-1.3-2.7.5-2-3.6 1.9-2v-2L2.1 9l2-3.6 2.7.5 2.4-1.3z"/>',
  pause:'<path stroke-width="4" d="M8 5v14M16 5v14"/>'
}
export function icon(id,key=id){
  el(id).innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+paths[key]+'</svg>'
}
export function button(action,label,detail='',cls=''){
  return '<button data-act="'+action+'" class="'+cls+'">'+label+(detail?'<small>'+detail+'</small>':'')+'</button>'
}
export function dialog(kicker,title,body,actions,wide=false){
  el('sheet').innerHTML='<div class="dialog '+(wide?'wide':'')+'" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><div class="eyebrow">'+kicker+'</div><h2 id="modalTitle">'+title+'</h2>'+body+'<div class="actions">'+actions+'</div></div>'
  show('sheet')
  el('sheet').querySelector(el('chart')?'.actions button:not(:disabled)':'button:not(:disabled)')?.focus({preventScroll:true})
}
let dismiss
export function toast(message){
  el('toast').textContent=message
  show('toast')
  clearTimeout(dismiss)
  dismiss=setTimeout(()=>show('toast',false),2400)
}
export function bindMenu(act,radio){
  const choices=()=>Array.from(el('menu').querySelectorAll('button:not([hidden])'))
  let selected
  function select(next,sound=true){
    if(!next || selected===next) return
    if(sound)radio.play('click')
    selected?.classList.remove('selected')
    selected=next
    next.classList.add('selected')
  }
  for(const id of ['volume','gear','pause']) icon(id)
  el('menu').addEventListener('pointerover',e=>select(e.target.closest('button')))
  el('menu').addEventListener('focusin',e=>select(e.target.closest('button')))
  el('game').addEventListener('click',e=>{
    if(el('game').inert)return
    const btn=e.target.closest('button[data-act]')
    if(!btn || btn.disabled) return
    btn.blur()
    act(btn.dataset.act)
    if(btn.matches('.chart-stop button')&&!el('sheet').hidden){
      el('sheet').querySelector('[data-act="'+btn.dataset.act+'"]')?.focus()
    }
  })
  document.addEventListener('keydown',e=>{
    if(el('game').inert)return
    if(e.target.closest?.('input,textarea,select,[data-debug]')||e.metaKey||e.ctrlKey||e.altKey)return
    if(!el('sheet').hidden){
      const buttons=Array.from(el('sheet').querySelectorAll('button:not(:disabled)'))
      if(e.code==='KeyR'&&el('sheet').querySelector('[data-act="retry"]')){
        if(!e.repeat)act('retry')
      }else if(/^Digit[1-6]$/.test(e.code)&&el('sheet').querySelector('.hangar')){
        if(!e.repeat)act('ship-'+(Number(e.code.slice(-1))-1))
      }else if(el('chart')&&/^Digit[1-3]$/.test(e.code)){
        if(!e.repeat)el('sheet').querySelector('[data-hotkey="'+e.code+'"]')?.click()
      }else if(e.code==='KeyY'&&el('chart')){
        if(!e.repeat)act('record')
      }else if(el('chart')&&['KeyB','KeyM','KeyX','KeyZ'].includes(e.code)){
        const command={KeyB:'base',KeyM:'maintenance',KeyX:'relay',KeyZ:'tow'}[e.code]
        if(!e.repeat&&el('sheet').querySelector('[data-act="'+command+'"]'))act(command)
      }else if(e.code==='Escape'||(e.code==='KeyN'&&el('chart'))){
        if(!e.repeat)act('close')
      }else if(el('chart')&&e.code==='Tab'){
        const order=Array.from(el('sheet').querySelectorAll('button:not(:disabled),[tabindex="0"]'))
          .filter(item=>item.matches('button')||item.scrollHeight>item.clientHeight+1)
        const d=e.shiftKey?-1:1
        order[(order.indexOf(document.activeElement)+d+order.length)%order.length]?.focus()
      }else if(['ArrowDown','ArrowUp','Tab'].includes(e.code)){
        if(el('chart')&&document.activeElement.matches('[tabindex="0"]'))return
        const d=e.code==='ArrowUp'||e.shiftKey?-1:1
        buttons[(buttons.indexOf(document.activeElement)+d+buttons.length)%buttons.length]?.focus()
      }else if(e.code==='Enter'||e.code==='Space'){
        if(!e.repeat&&e.code==='Enter'&&buttons.includes(document.activeElement))document.activeElement.click()
      }else return
    }else if(!el('intro').hidden){
      const items=choices()
      if(['ArrowLeft','ArrowRight','KeyA','KeyD'].includes(e.code)){
        const d=e.code==='ArrowRight'||e.code==='KeyD'?1:-1
        const next=items[items.indexOf(selected)+d]
        // A lone full-width first button has no horizontal neighbour.
        if(next&&next.offsetTop===selected.offsetTop){
          select(next)
          if(el('menu').contains(document.activeElement))selected.focus()
        }
      }else if(['ArrowDown','ArrowUp','KeyW','KeyS'].includes(e.code)){
        const d=e.code==='ArrowDown'||e.code==='KeyS'?1:-1
        select(items[(items.indexOf(selected)+d+items.length)%items.length])
        if(el('menu').contains(document.activeElement))selected.focus()
      }else if(['Space','Enter'].includes(e.code)&&!e.target.closest('button')){
        if(!e.repeat)selected.click()
      }else return
    }else return
    e.preventDefault()
    e.stopImmediatePropagation()
  },true)
  return (canResume=false)=>{
    show('resume',canResume)
    select(choices()[0],false)
  }
}
