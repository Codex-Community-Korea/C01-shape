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
  const shortcut=/^(?:Esc|Enter|Backspace|[A-Z])$/.test(detail)?(detail==='Esc'?'Escape':detail):''
  const attr=shortcut?' aria-keyshortcuts="'+shortcut+'"':''
  if((shortcut||detail==='₩'||detail==='Shift + ₩')&&globalThis.document?.body?.classList?.contains('touch'))detail=''
  return '<button data-act="'+action+'" class="'+cls+'"'+attr+'>'+label+(detail?'<small>'+detail+'</small>':'')+'</button>'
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

const chartKeys={KeyY:'record',KeyB:'base',KeyM:'maintenance',KeyJ:'maintenance',KeyX:'relay',KeyZ:'tow',KeyN:'close'}
const lumiKeys={KeyQ:'point',KeyJ:'maintenance',KeyN:'chart',KeyB:'base',KeyI:'workbench',KeyV:'close'}

// Use the rendered rows. The title and pause menus can both change column count.
function neighbor(items,current,code){
  const index=items.indexOf(current)
  if(index<0)return items[0]
  const sameRow=item=>item.offsetTop===current.offsetTop
  if(['ArrowLeft','ArrowRight','KeyA','KeyD'].includes(code)){
    const next=items[index+(['ArrowRight','KeyD'].includes(code)?1:-1)]
    return next&&sameRow(next)?next:current
  }
  const down=code==='ArrowDown'||code==='KeyS'
  const first=items.findIndex(sameRow)
  const next=items[down?items.findLastIndex(sameRow)+1:first-1]??items[down?0:items.length-1]
  return items.filter(item=>item.offsetTop===next.offsetTop)[index-first]??next
}

function moveFocus(sheet,code,shift){
  const tab=code==='Tab'
  const controls=tab?'button,a[href],input,select,textarea,[tabindex="0"]':'button'
  const order=Array.from(sheet.querySelectorAll(controls)).filter(item=>
    !item.disabled&&item.tabIndex>=0&&item.getClientRects().length&&
    (item.matches('button,a[href],input,select,textarea')||item.scrollHeight>item.clientHeight+1))
  const i=order.indexOf(document.activeElement)
  const backwards=tab?shift:code==='ArrowUp'
  const next=i<0?(backwards?order.length-1:0):(i+(backwards?-1:1)+order.length)%order.length
  order[next]?.focus()
}

export function bindMenu(act,radio){
  const menu=el('menu'), sheet=el('sheet')
  const choices=()=>Array.from(menu.querySelectorAll('button:not([hidden]):enabled'))
  const command=action=>sheet.querySelector('[data-act="'+action+'"]:enabled')
  let selected
  function select(next,sound=true){
    if(!next||selected===next)return
    if(sound)radio.play('click')
    selected?.classList.remove('selected')
    selected=next
    next.classList.add('selected')
  }
  function back(){
    const parent=sheet.querySelector('.dialog')?.dataset.pausePage
    act(parent?'pause':'close')
    if(parent)command(parent)?.focus()
  }
  for(const id of ['volume','gear','pause'])icon(id)
  el('volume').setAttribute('aria-pressed',String(!radio.muted))
  menu.addEventListener('pointerover',e=>{
    select(e.target.closest('button'))
    if(menu.contains(document.activeElement))selected?.focus({preventScroll:true})
  })
  menu.addEventListener('focusin',e=>select(e.target.closest('button')))
  el('game').addEventListener('click',e=>{
    if(el('game').inert)return
    const btn=e.target.closest('button[data-act]')
    if(!btn||btn.disabled||(!sheet.hidden&&!sheet.contains(btn)))return
    const action=btn.dataset.act
    if(action==='close')return back()
    const panel=btn.closest('.dialog')
    const setting=action==='quality'||action==='sound'
    const pausePage=setting?panel?.dataset.pausePage:
      panel&&(action==='settings'||action==='guide')?action:null
    if(!panel)btn.blur()
    act(action)
    if(!panel||sheet.hidden)return
    // Settings are redrawn on each toggle. Preserve both the source menu and the edited control.
    if(pausePage)sheet.querySelector('.dialog').dataset.pausePage=pausePage
    if(setting||btn.matches('.chart-stop button'))command(action)?.focus()
  })
  document.addEventListener('keydown',e=>{
    if(el('game').inert||e.defaultPrevented||e.isComposing||e.metaKey||e.ctrlKey||e.altKey)return
    const code=e.code==='NumpadEnter'?'Enter':e.code
    if(e.target.closest?.('[data-debug],[contenteditable=true]'))return
    if(!sheet.hidden){
      const focused=document.activeElement
      if(code==='Tab')moveFocus(sheet,code,e.shiftKey)
      else if(code==='Escape'){
        if(!e.repeat)back()
      }else if(focused.matches('input,textarea,select,a[href]'))return
      else if(code.startsWith('Arrow')&&command('guide')){
        const actions=Array.from(sheet.querySelectorAll('.actions button:enabled'))
        neighbor(actions,focused,code)?.focus()
      }
      else if(code==='Enter'||code==='Space'){
        if(!e.repeat&&sheet.contains(focused)&&focused.matches('button:enabled'))focused.click()
      }else if(['ArrowDown','ArrowUp','PageDown','PageUp','Home','End'].includes(code)){
        const manual=sheet.querySelector('.manual-list')
        if(manual){
          const jump={ArrowUp:-48,ArrowDown:48,PageUp:-manual.clientHeight,PageDown:manual.clientHeight,
            Home:-manual.scrollHeight,End:manual.scrollHeight}
          manual.scrollTop+=jump[code]
        }else if(!code.startsWith('Arrow')||focused.matches('[tabindex="0"]'))return
        else moveFocus(sheet,code,false)
      }else{
        let button
        if(code==='KeyR')button=command('retry')||command('pursuit-retry')||command('practice-restart')
        else if(code==='KeyM'&&command('academy-routes'))button=command('academy-routes')
        else if(code==='Backspace')button=command('practice-rewind')||sheet.querySelector('[data-act="abort"][aria-keyshortcuts="Backspace"]')
        else if(code==='KeyC')button=command('end-pursuit')||sheet.querySelector('[data-act="abort"][aria-keyshortcuts="C"]')
        else if(/^Digit[1-6]$/.test(code)&&sheet.querySelector('.hangar')){
          if(!e.repeat)act('ship-'+(Number(code.at(-1))-1))
          e.preventDefault()
          e.stopImmediatePropagation()
          return
        }else if(el('chart'))button=chartKeys[code]?command(chartKeys[code]):sheet.querySelector('[data-hotkey="'+code+'"]')
        else if(lumiKeys[code]&&sheet.querySelector('.lumi'))button=command(lumiKeys[code])
        else if(code==='KeyI'&&el('workbench'))button=command('close')
        else if(code==='KeyJ'&&sheet.querySelector('.service'))button=command('close')
        else return
        if(!button)return
        if(!e.repeat)button.click()
      }
    }else if(!el('intro').hidden){
      if(e.target.closest?.('input,textarea,select'))return
      const items=choices()
      if(!items.length)return
      if(code.startsWith('Arrow')||['KeyA','KeyD','KeyW','KeyS'].includes(code)){
        select(neighbor(items,selected,code))
        selected.focus({preventScroll:true})
      }else if(['Space','Enter'].includes(code)){
        if(!e.repeat)(e.target.closest('button')??selected).click()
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
