import {wrap,distance,SIZE} from './terrain.mjs'
import {pitch} from './coverage.mjs'

// The host inserts area overlays immediately after the last terrain rect.
function terrainTiles(ground){
  const tiles=[]
  const rect=(x,z,w,color)=>'<rect x="'+x+'" y="'+z+'" width="'+(w+.1)+'" height="'+(w+.1)+'" fill="'+color+'"/>'
  const H=ground.height
  function tint(x,z,w,surveyed){
    const level=H(x,z)
    const shade=(H(x+w,z+w)-H(x-w,z-w))/w
    const t=Math.max(0,Math.min(1,(level+3)/24+.22*shade))
    const low=surveyed?[78,41,46]:[19,35,54]
    const high=surveyed?[230,146,86]:[69,96,119]
    return 'rgb('+low.map((n,i)=>Math.round(n+t*(high[i]-n))).join(',')+')'
  }
  for(let z=0;z<SIZE;z+=pitch)for(let x=0;x<SIZE;x+=pitch){
    const w=pitch/2
    const orbital=rect(x,z,pitch,tint(x+w,z+w,w,false))
    let relief=''
    for(let j=z;j<z+pitch;j+=w)for(let i=x;i<x+pitch;i+=w){
      relief+=rect(i,j,w,tint(i+w/2,j+w/2,1,true))
    }
    tiles.push({x,z,orbital,relief})
  }
  return tiles
}
export function mapPainter(ground) {
  let tiles
  function dot(p,r,color) {return '<circle cx="'+wrap(p.x)+'" cy="'+wrap(p.z)+'" r="'+r+'" fill="'+color+'"/>'}
  function marker(p,content) {
    return '<g transform="translate('+wrap(p.x)+' '+wrap(p.z)+')">'+content+'</g>'
  }
  return (el,p,state,anchor,{ship,rover,sites=[],animals=[]}={})=>{
    tiles??=terrainTiles(ground)
    let backdrop=''
    for(const t of tiles)backdrop+=!state.coverage||state.coverage.known(t.x,t.z)?t.relief:t.orbital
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
