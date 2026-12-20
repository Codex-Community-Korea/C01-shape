import {wrap, distance} from './terrain.mjs'
export function mapPainter(ground) {
  let backdrop=''
  for(let z=0;z<288;z+=6)for(let x=0;x<288;x+=6){
    const level=Math.min(.74,Math.max(0,ground.height(x,z)/35))
    backdrop+='<rect x="'+x+'" y="'+z+'" width="6" height="6" fill="#ed9879" opacity="'+level.toFixed(2)+'"/>'
  }
  function dot(p,r,color) {return '<circle cx="'+wrap(p.x)+'" cy="'+wrap(p.z)+'" r="'+r+'" fill="'+color+'"/>'}
  return (el,p,state,anchor)=>{
    let lines=''
    state.trail.forEach((s,i)=>{
      const a=state.trail[i-1]
      if(!a || s.start || distance(a,s)>6 || Math.hypot(s.x-a.x,s.z-a.z)>6) return
      lines+='<path d="M'+a.x+' '+a.z+' L'+s.x+' '+s.z+'" stroke="'+(s.rover?'#ffa369':'#81ffdf')+'" stroke-width="2"/>'
    })
    el.innerHTML=backdrop+lines+state.posts.map(s=>dot(s,5,'#69ffe3')).join('')+(anchor?dot(anchor,3,'#ffc056'):'')+dot(p,3,'white')
  }
}
