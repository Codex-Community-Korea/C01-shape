import {wrap, distance} from './terrain.mjs'
export function mapPainter(ground) {
  let backdrop=''
  for(let z=0;z<288;z+=6)for(let x=0;x<288;x+=6){
    const level=Math.min(.74,Math.max(0,ground.height(x,z)/35))
    backdrop+='<rect x="'+x+'" y="'+z+'" width="6" height="6" fill="#ed9879" opacity="'+level.toFixed(2)+'"/>'
  }
  function dot(p,r,color) {return '<circle cx="'+wrap(p.x)+'" cy="'+wrap(p.z)+'" r="'+r+'" fill="'+color+'"/>'}
  function marker(p,content) {
    return '<g transform="translate('+wrap(p.x)+' '+wrap(p.z)+')">'+content+'</g>'
  }
  return (el,p,state,anchor,{ship,rover,sites=[],animals=[]}={})=>{
    let lines=''
    state.trail.forEach((s,i)=>{
      const a=state.trail[i-1]
      if(!a || s.start || distance(a,s)>6 || Math.hypot(s.x-a.x,s.z-a.z)>6) return
      lines+='<path d="M'+a.x+' '+a.z+' L'+s.x+' '+s.z+'" stroke="'+(s.rover?'#ffa369':'#81ffdf')+'" stroke-width="2"/>'
    })
    const deposits=sites.map(s=>marker(s,'<circle r="6" fill="none" stroke="#73cfff" stroke-width="1.5"/>')).join('')
    const wildlife=animals.length?animals.map((a,i)=>a.anchor?marker(a.anchor,
      '<circle r="5" fill="'+(a.observed?'#8dfbd3':'#ffcf64')+'" stroke="#251d2b"/>'+
      '<text text-anchor="middle" y="2.6" font-size="8" font-weight="bold" fill="#181526">'+(i+1)+'</text>'):'').join(''):anchor?dot(anchor,3,'#ffc056'):''
    const stations=state.posts.map(s=>marker(s,'<path stroke="#69ffe3" stroke-width="3" d="M-5 0H5M0 -5V5"/>')).join('')
    const lander=ship?marker(ship,'<path d="M0 -6L5 4H-5Z" fill="#ff924a" stroke="#4d2521"/>'):''
    const truck=rover?marker(rover,'<rect x="-4" y="-4" width="8" height="8" fill="#78caff" stroke="#14273e"/>'):''
    el.innerHTML=backdrop+lines+deposits+wildlife+lander+truck+stations+marker(p,'<circle r="2.8" fill="white" stroke="#0b1a2c"/>')
  }
}
