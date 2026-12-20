// All aim points are fixed at the beginning of the warning. A pilot can leave
// the indicated line without a projectile turning back towards the new position.
export function queenAttack(queen, g, volley) {
  if (queen.attackPhase !== g.phase) {
    queen.attackPhase = g.phase
    queen.round = 0
  }
  const n = queen.round++
  const { x, y } = g.ship
  const shoot = (gun, dx, dy, delay, speed) => {
    // Keep warnings on the playable plane, allowing a grazing hit at its edge.
    if (Math.abs(x + dx) <= 13.2 && Math.abs(y + dy) <= 7.2)
      volley(gun, x + dx, y + dy, delay, speed)
  }

  if (g.phase === 1) {
    // Opposite wing sockets fire crossing diagonals in succession. Destroying
    // a pod during its warning cancels that blade in the normal hazard loop.
    queen.fireAt = queen.age + (n === 0 ? 2.2 : 2.02)
    const pods = g.enemies.filter(e => e.kind === 'pod' && !e.dead)
    if (!pods.length) return
    const lead = pods[n % pods.length]
    const distance = p => Math.hypot(p.x - lead.x, p.y - lead.y)
    const other = pods.reduce((a, b) => distance(a) > distance(b) ? a : b)
    const slope = n % 2 ? -1 : 1
    for (const k of [0, -1, 1]) {
      shoot(lead, k * 3.1, k * slope * 2.25, .55, 33)
      if (other !== lead) shoot(other, k * 3.1, -k * slope * 2.25, .7, 28)
    }
    return
  }

  if (g.phase === 2) {
    // The open wedge rotates, alternating the winding of the spiral. Faster
    // inner shots and slower outer shots make the pattern unfold in depth.
    queen.fireAt = queen.age + (n === 0 ? 1.92 : 1.68)
    const winding = n % 2 ? -1 : 1
    const gap = n * Math.PI * .6
    shoot(queen, 0, 0, .61, 35)
    for (let i = 2; i <= 10; i++) {
      const angle = gap + winding * i * Math.PI / 6
      const r = 3.35 + (i - 2) * .27
      shoot(queen, 1.22 * r * Math.cos(angle), r * Math.sin(angle), .61, 40 - i)
    }
    return
  }

  // Each wing sweeps across the opposite side. Omit one lane, favouring
  // a gap towards the centre if the pilot is backed against the edge.
  queen.fireAt = queen.age + (n === 0 ? 1.56 : 1.23)
  const gap = Math.abs(x) > 7 ? -Math.sign(x) : (n % 2 ? -1 : 1)
  const slope = (n % 2 ? -1 : 1) * .46
  for (const side of [-1, 1]) {
    const wing = {
      x: queen.x + side * 6.7, y: queen.y + (n % 2 ? -3.6 : 3.6), z: queen.z + 3,
      get dead() { return queen.dead },
      get charge() { return queen.charge },
      set charge(value) { queen.charge = value },
      get lastSound() { return queen.lastSound },
      set lastSound(value) { queen.lastSound = value }
    }
    const first = side === gap ? 0 : 1
    for (let i = first; i <= 5; i++) {
      const k = -side * i
      if (k !== gap) shoot(wing, k * 2.5, k * slope, .58, 37)
    }
  }
}
