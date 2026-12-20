// Map the live mouse stick only. Recordings already contain its final x/y values.
export default function pointer(file,code){
 if(file!=='src/orbit/main.js')return code
 const change=(anchor,after)=>{
  const parts=code.split(anchor)
  if(parts.length!==2)throw Error(`[lab pointer] ${file}: expected one ${anchor}, found ${parts.length-1}`)
  code=parts[0]+after+parts[1]
 }
 const move=' dragStick(j,e.clientX-j.ox,j.oy-e.clientY,r,G.settings)'
 change(move,move+`
 if(e.pointerType!=='mouse')return
 const value=globalThis.__sfLab?.v?.pointer
 if(!Number.isFinite(value)||value===1)return
 const sensitivity=Math.max(.2,Math.min(1.5,value))
 // y = sensitivity * x + (1 - sensitivity) * x² keeps full deflection at the edge.
 const amount=Math.min(1,Math.hypot(j.x,j.y))
 const gain=sensitivity+(1-sensitivity)*amount
 j.x*=gain
 j.y*=gain`)
 const lost="flight.addEventListener('lostpointercapture',e=>{if(game?.joystick?.id===e.pointerId)game.joystick=null})"
 change(lost,lost+`
 for(const type of ['pointerup','pointercancel'])flight.addEventListener(type,e=>{
  const value=globalThis.__sfLab?.v?.pointer
  if(e.pointerType==='mouse'&&Number.isFinite(value)&&value!==1&&game?.joystick?.id===e.pointerId)game.joystick=null
 })`)
 return code
}
