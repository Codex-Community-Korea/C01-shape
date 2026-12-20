// C01 owns the two journey slots and their conflict checks. Save companion
// orders inside the same checkpoint, never into another tab or mission slot.
const validAction = action => action==='follow' || action==='home'
const validSide = side => side===1 || side===-1 ? side : 0

export function createEscortSave(saved,orders){
  const pending=new Map(), roster=new Map()
  if(Array.isArray(saved?.members)){
    for(const m of saved.members){
      if(!Number.isInteger(m?.index) || m.index<0 || m.index>2 ||
         !validAction(m.action) || ![m.hx,m.hz,m.trim].every(Number.isFinite))continue
      const {index,trim,hx,hz,action,x,z,facing}=m
      const record={index,trim,hx,hz,action,side:validSide(m.side)}
      if([x,z,facing].every(Number.isFinite))Object.assign(record,{x,z,facing})
      pending.set(index,record)
    }
  }

  // Resolve an order once, after the settlement has assigned its real crew.
  // An earlier role or a relocated home must never inherit the assignment.
  function attach(c,pilot,radius,space,home){
    if(roster.get(c.index)?.resident===c)return
    roster.set(c.index,{resident:c,home})
    const m=pending.get(c.index)
    pending.delete(c.index)
    if(!m || m.trim!==c.role.trim || m.hx!==home.x || m.hz!==home.z)return
    orders.set(c,{action:m.action,side:m.side})
    // Keep the settlement's safe spawn if the saved spot has become blocked.
    const {x,z,facing}=m
    if(![x,z,facing].every(Number.isFinite) || Math.hypot(x-home.x,z-home.z)>120 ||
       Math.hypot(x-pilot.x,z-pilot.z)<radius || !space(x,z,c))return
    Object.assign(c,{x,z,facing})
  }
  function save(){
    // A flight can resume or save before the first surface render.
    const members=Array.from(pending.values(),m=>({...m}))
    for(const [index,{resident:c,home}] of roster){
      const order=orders.get(c)
      if(!order || !validAction(order.action))continue
      const member={index,trim:c.role.trim,hx:home.x,hz:home.z,
        action:order.action,side:validSide(order.side)}
      const {x,z,facing}=c
      if([x,z,facing].every(Number.isFinite))Object.assign(member,{x,z,facing})
      members.push(member)
    }
    return {members}
  }
  function dispose(){
    roster.clear()
    pending.clear()
  }
  return {attach,save,dispose}
}
