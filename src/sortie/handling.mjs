// Rail motion is in camera-plane metres. Compare unmodified hulls to VECTOR 27
// so the launcher's engine and gyro levels are applied just once on this plane.
export function handling(ship, ships) {
  const reference = ships[1]
  const hull = ships[ship.index]
  const { engine, gyro } = ship.modules
  const cruise = hull.maxSpeed / reference.maxSpeed
  const thrust = hull.acceleration / reference.acceleration
  const turn = hull.turn / reference.turn
  const grip = hull.grip / reference.grip

  // Grip controls release drift, acceleration sets the burst, and a responsive
  // hull recentres earlier. Compress cruise differences for the narrow corridor.
  return {
    speed: (14 + engine) * (.25 + .75 * cruise),
    response: (14 + 2 * gyro) * (.66 * grip + .34 * turn),
    dashSpeed: (33 + 3 * engine) * (.4 * cruise + .6 * thrust),
    dashCooldown: (1.42 + .09 * (1 - gyro)) / (.5 * turn + .5 * thrust)
  }
}
