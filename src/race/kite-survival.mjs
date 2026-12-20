// A sortie owns its damage, including the one emergency repair. Never write
// into the flight ticket or upgrade levels shared with the next launch.
const failed=.75
const hazards={rock:'암석',ice:'얼음',metal:'금속 잔해'}
const fraction=n=>Math.max(0,Math.min(n,1))

function systems(r) {
  const s=r.ship
  if (!r.beacons || !s.kiteFrame || r.practice || r.result || r.wreck) return
  s.damage??={left:0,right:0,engine:0,hull:0}
  s.intactTurn??=s.turn
  s.spares??=1
  s.repair??=0
  return s
}

function updateOutput(s,time) {
  const {engine,left,right}=s.damage
  const lost=Number(left>=failed)+Number(right>=failed)
  s.turn=s.intactTurn*(1-.19*(left+right))
  // The drive applies the reduced speed ceiling and rejects boost. Here the
  // remaining engines can still sputter under normal thrust.
  const phase=12.8*time+.67*Math.sin(28*time)
  const stall=engine>=failed && Math.sin(phase)>.58
  s.engineOutput=(1-engine/2)*(1-lost*.13)
  if (stall) s.engineOutput*=.17
  if (s.overheat) s.engineOutput*=.34
  if (s.repair) s.engineOutput*=.28
}

export function stepKiteSystems(r,input={},dt=0) {
  const s=systems(r)
  if (!s) return
  const d=s.damage
  if (input.repair && s.spares && (d.hull || d.engine)) {
    s.repair+=dt/1.5
    if (s.repair>=1-1e-9) {
      const kit={hull:.48,engine:.68,left:.36,right:.36}
      for (const [part,amount] of Object.entries(kit)) {
        if ((part==='left' || part==='right') && d[part]>=failed) continue
        d[part]=fraction(d[part]-amount)
      }
      s.spares--
      s.repair=0
      s.alarm='응급 수리 완료 · 수리 키트 소진'
      s.noticeUntil=r.elapsed+1.7
    }
  } else s.repair=0
  updateOutput(s,r.elapsed)
  if (d.left!==d.right && (input.z>0 || input.boost)) {
    const trim=(d.left-d.right)*(input.assist===false?1:.47)*dt
    r.roll+=.40*trim
    if (!input.align) s.bearing-=.102*trim
  }
}

// Called after hitFlight has applied the impulse. Only velocity INTO the
// surface counts. A fast glancing pass is not a full-speed frontal crash.
export function impactKite(r,rock,side) {
  const s=systems(r)
  if (!s || s.protection>0) return false
  const hit=rock.impact??{}
  const at=hit.at??r.elapsed
  if (s.lastStrike!==undefined && at-s.lastStrike<.32) return false
  const speed=hit.speed??s.speed/.55
  const vx=speed*Math.sin(s.course), vz=-speed*Math.cos(s.course)
  const dx=rock.x-(hit.x??s.x), dy=rock.y-(hit.y??s.y), dz=rock.z-(hit.z??s.z)
  const length=Math.hypot(dx,dy,dz)
  const nx=length?dx/length:Math.sin(s.course)
  const ny=length?dy/length:0
  const nz=length?dz/length:-Math.cos(s.course)
  const closing=(vx-(rock.vx??0))*nx-(rock.vy??0)*ny+(vz-(rock.vz??0))*nz
  if (closing<12) return false

  const lateral=Math.abs(nx*Math.cos(s.bearing)+nz*Math.sin(s.bearing))
  const aft=nz*Math.cos(s.bearing)-nx*Math.sin(s.bearing)
  const wing=side<0?'left':'right'
  const kind=rock.kind??rock.material
  const load=Math.min(1.23,Math.pow((closing-10)/157,1.18))*(kind==='ice'?.91:1)
  const d=s.damage
  const detached=d[wing]>=failed, stalled=d.engine>=failed
  const frontal=Math.max(0,-aft)
  d.hull=fraction(d.hull+load*(s.damageScale??1)*(.46+.08*Math.abs(ny)+.29*frontal))
  d.engine=fraction(d.engine+load*(.22+.49*frontal+.87*Math.max(0,aft)))
  for (const spar of ['left','right']) {
    d[spar]+=load*(.11+(spar===wing?1.09*lateral:0))
    if (d[spar]>=failed) d[spar]=1
  }
  s.lastStrike=at
  s.repair=0
  if (d.engine>=failed) s.boosting=false
  if (d.hull===1) {
    // Preserve the contact before catastrophic damage saturates every part.
    r.wreck={part:lateral>.48?wing:aft>.48?'engine':'hull',hazard:hazards[kind]??'잔해',
      speed:closing,direction:[side<0?-lateral:lateral,ny,aft],
      velocity:[vx,0,vz],normal:[-nx,-ny,-nz]}
    d.left=d.right=d.engine=1
    s.speed=s.engineOutput=0
    s.boosting=false
    return true
  }
  const label=side<0?'왼쪽':'오른쪽'
  if (!detached && d[wing]===1) s.alarm=label+' 날개 이탈 · 기체 기울기 보정'
  else if (!stalled && d.engine>=failed) s.alarm='엔진 출력 불안정 · 부스트 사용 불가'
  else if (d.hull>.65) s.alarm='선체 파손 위험 · 충돌 회피'
  else s.alarm=lateral>.48?label+' 날개 손상':'충돌로 선체 손상'
  s.noticeUntil=at+1.7
  updateOutput(s,at)
  return false
}
