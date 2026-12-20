// Only the rebuilt KITE carries the selected equipment. A story impact,
// training and a terminal off-route intercept must retain their full volume.
function kit(g){
 return g.shipIndex===0&&!g.story ? g.trial?.kit : undefined
}
export function hullRadius(g,radius=1.8){
 return kit(g)?.frame==='compact'?radius*.8:radius
}
export function hullLoad(g){
 return kit(g)?.frame==='tank' && !(g.shields>0) ? .65 : 1
}
export function chargeBarrier(g,normal,rock){
 const mode=kit(g)?.barrier
 g.shields--
 g.protection=mode==='pulse' ? 2 : mode==='reflect' ? .6 : 1.05
 if(mode==='reflect'){
  // Moving objects already support destruction, replay and a burst. Static
  // scenery is instanced, so repel the ship instead of leaving a ghost rock.
  if(rock?.pos&&rock.active!==false&&!rock.destroyed&&!rock.labTerminal){
   rock.destroyed=true
   if(g.threat?.m===rock)g.threat=null
   g.kills=(g.kills||0)+1
   g.onBurst?.(rock)
  }else{
   g.v.addScaledVector(normal,Math.max(0,24-g.v.dot(normal)))
   g.speed=g.v.length()
  }
 }
 g.onShield?.(normal,mode||'ice')
}
