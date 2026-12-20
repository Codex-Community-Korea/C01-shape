import { dt } from './mission.mjs'
import { route } from './route.mjs'

const lookahead = Math.round(1.5 / dt)
const tracking = (g, target) => target.proxy && g.missiles?.some(m => m.target === target.proxy)

// The ship decelerates for a few frames after releasing the controls. With
// no input the geometric sum below also gives the final clamped position.
function drift(g, ticks) {
  const response = (g.handling?.response ?? 16) * dt
  return -Math.expm1(-ticks * response) * dt / Math.expm1(response)
}

export function incoming(g) {
  if (g.mode !== 'play' || g.chapter < 4 || g.chapter > 6) return null
  const p = g.ship
  const limit = route[g.chapter][1]
  let nearest = null
  let maxTicks = lookahead
  for (const o of g.enemies) {
    if ((o.kind !== 'ice' && o.kind !== 'rock') || o.dead || o.hp <= 0 ||
        !(o.vz > 0 && o.z < 0) || -o.z > o.vz * dt * maxTicks + 1e-8) continue
    // Match moveEnemy and pass exactly. The collision plane is z >= 0, not
    // the first sphere contact; rounding to the wrong tick moves fast ice.
    let x = o.x, y = o.y, z = o.z, ticks = 0
    const vx = (o.vx || 0) * dt, vy = (o.vy || 0) * dt, vz = o.vz * dt
    while (ticks < maxTicks && z < 0) {
      x += vx
      y += vy
      z += vz
      ticks++
    }
    if (z < 0) continue
    const seconds = ticks * dt
    // The final clock runs before movement. The earlier chapters switch after it.
    if (g.chapter === 6 ? g.t + seconds >= limit : g.t + seconds - dt + 1e-8 >= limit) continue
    if (g.inv > seconds || p.protection > seconds) continue
    const coast = drift(g, ticks)
    const dx = x - Math.max(-12, Math.min(12, p.x + (g.vx || 0) * coast))
    const dy = y - Math.max(-6, Math.min(6, p.y + (g.vy || 0) * coast))
    if (Math.hypot(dx,dy) >= o.radius + .72) continue
    const locked = g.lock === o && p.ammo > 0 && !tracking(g,o)
    nearest = { target:o, seconds, dx, dy, locked }
    maxTicks = ticks - 1
    if (!maxTicks) break
  }
  return nearest
}

function missileState(g, warning) {
  if (tracking(g,warning.target)) return '요격 중'
  if (!g.ship.ammo) return 'K 탄약 없음'
  if (!warning.locked) return g.lock && !g.lock.dead ? 'K 다른 표적' : 'K 잠금 없음'
  if (g.ship.cooldown > dt + 1e-9) return 'K 재장전'
  return 'K 잠금'
}

// All positions are in the HUD's logical pixels. Arrow and text point to
// danger at the crossing plane, not the side a meteor was spawned on.
export function drawWarning(ctx,g,w,h,y = w < 860 || w < h ? 172 : 134) {
  const threat = incoming(g)
  if (!threat) return
  const {target,seconds,dx,dy} = threat
  const hazard = target.kind === 'rock' ? '암석' : target.rain ? '운석' : '혜성'
  const centered = Math.hypot(dx,dy) < .2
  const angle = Math.atan2(-dy,dx)
  const direction = centered ? '정면' : ['오른쪽','오른쪽 아래','아래','왼쪽 아래',
    '왼쪽','왼쪽 위','위','오른쪽 위'][(8+Math.round(angle*4/Math.PI))%8]
  const state = missileState(g,threat)
  const red = '#ff657a', amber = '#ffad50', cyan = '#65fff3'
  const alarm = seconds <= .6 ? red : amber
  const status = state === 'K 잠금' || state === '요격 중' ? cyan : '#ffffff'
  const width = Math.min(346,w-26), left = (w-width)/2
  ctx.save()
  ctx.translate(left,y)
  ctx.fillStyle = '#06111ef0'
  ctx.fillRect(0,-15,width,30)
  ctx.fillStyle = alarm
  ctx.fillRect(0,-15,3,30)
  ctx.fillRect(0,14,width*seconds/1.5,2)
  ctx.save()
  ctx.translate(21,0)
  ctx.rotate(centered ? 0 : angle)
  ctx.beginPath()
  if (centered) {
    ctx.arc(0,0,6,0,Math.PI*2)
    ctx.moveTo(3,0)
    ctx.arc(0,0,3,0,Math.PI*2,true)
  } else {
    ctx.moveTo(8,0)
    ctx.lineTo(-5,-7)
    ctx.lineTo(-2,0)
    ctx.lineTo(-5,7)
  }
  ctx.fill()
  ctx.restore()
  ctx.textBaseline = 'middle'
  ctx.font = '700 14px Arial,"Malgun Gothic",sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(hazard+' '+direction,36,0,width*.47-40)
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.fillText(seconds.toFixed(2)+'초',width*.56,0,width*.19)
  ctx.fillStyle = status
  ctx.textAlign = 'right'
  ctx.fillText(g.touch?state.replace(/^K /,'유도탄 '):state,width-14,0,width*.31)
  ctx.restore()
  return true
}
