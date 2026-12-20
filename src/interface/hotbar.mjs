import './hotbar.css'

const slots=[
  {key:'1',action:'tool-1',label:'드릴',
    icon:'<path d="M3 7h10l3 2v7H7l-4-2zM5 16l-1 6h5l1-6m6-6h3v5h-3m3-2.5h4M6 10h4m-4 3h2" transform="rotate(-22 12 12)"/>'},
  {key:'2',action:'tool-2',label:'산소',item:'oxygen',
    icon:'<path d="M10 6V2h4v4m0-2h4m0-2v4"/><rect x="6" y="6" width="12" height="16" rx="4"/><circle cx="11" cy="14" r="2.4"/><path d="m15 14 1 .6-1 2h1.5" stroke-width="1"/>'},
  {key:'3',action:'tool-3',label:'키트',item:'kit',
    icon:'<rect x="2" y="6" width="20" height="15" rx="3"/><path d="M8 6V3h8v3"/><path d="M12 10v7M8.5 13.5h7" stroke-width="3"/>'},
  {key:'4',action:'tool-4',label:'물',item:'water',
    icon:'<path d="M12 2C9 7 4.5 11 4.5 15a7.5 7.5 0 0 0 15 0C19.5 11 15 7 12 2ZM8 15q0 3 3 3.5"/>'},
  {key:'I',action:'workbench',label:'가방',title:'제작과 가방',
    icon:'<path d="M9 5V2h6v3M5 21V10q0-5 5-5h4q5 0 5 5v11ZM2 13v6h3m17-6v6h-3M8 21v-7h8v7M10 9h4"/>'},
  {key:'V',action:'lumi',label:'루미',title:'루미 탐사 지원',
    icon:'<rect x="4" y="6" width="16" height="13" rx="5"/><path d="M2 11v4m20-4v4M12 6V3h2m-5 9v2m6-2v2M10 22h4"/>'}
]

export function createHotbar(work,suit,act){
  const hud=document.getElementById('hud')
  const bar=document.createElement('nav')
  bar.id='hotbar'
  bar.hidden=true
  bar.setAttribute('aria-label','탐사 단축바')
  const refresh=slots.map(({key,action,label,title=label,item,icon})=>{
    const button=document.createElement('button')
    button.type='button'
    button.dataset.hot=action
    button.setAttribute('aria-keyshortcuts',key)
    button.innerHTML=`<kbd>${key}</kbd><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span>${label}</span><b></b>`
    const count=button.querySelector('b')
    button.addEventListener('pointerdown',event=>event.preventDefault())
    button.addEventListener('click',()=>{
      button.blur()
      if(bar.hidden||hud.hidden||document.hidden||document.getElementById('sheet')?.hidden===false)return
      act(action)
    })
    bar.append(button)
    let last
    return ()=>{
      const value=item?suit.state.items[item]:key==='1'&&work.wide?'3×3':''
      if(value===last)return
      last=value
      count.textContent=value
      button.classList.toggle('empty',value===0)
      const detail=item?' · '+value+'개 보유':value?' · '+value:''
      button.title=key+'　'+title+detail
      button.setAttribute('aria-label',button.title)
    }
  })
  hud.append(bar)

  function update(visible){
    if(bar.hidden===visible)bar.hidden=!visible
    if(visible)for(const paint of refresh)paint()
  }
  function reset(){update(false)}
  return {update,reset}
}
