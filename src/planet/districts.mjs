// Keep distances relative to the landing pad when the landing site moves.
const center=144
const locate=(east,south)=>({x:(center+east+1536)%1536,z:(center+south+1536)%1536})
const region=(id,name,east,south)=>Object.freeze({id,name,...locate(east,south)})
export const districts=Object.freeze([
  region('polar','극지 빙원',-361,-582),
  region('sea','고대 바다',89,-353),
  region('volcano','화산 칼데라',472,-491),
  region('basalt','현무암 산맥',-532,-102),
  region('lava','용암 동굴',385,28),
  region('red','붉은 황무지',-81,310),
  region('storm','모래폭풍 회랑',333,566)
])

// An unvisited district provides a bearing, never its name or exact location.
export function signal(player,seen){
  const delta=n=>n-1536*Math.round(n/1536)
  let nearest=Infinity,heading
  for(const site of districts){
    if(seen(site.id))continue
    const x=delta(site.x-player.x),z=delta(site.z-player.z)
    const d=Math.hypot(x,z)
    if(d>=nearest)continue
    nearest=d
    heading=Math.round(Math.atan2(x,-z)*4/Math.PI)
  }
  if(heading===undefined)return '탐사지 7곳 발견'
  const direction=['북','북동','동','남동','남','남서','서','북서'][(heading+8)%8]
  return '미확인 신호 · '+direction+'쪽 약 '+Math.max(1,Math.round(nearest/50))*50+'m'
}
