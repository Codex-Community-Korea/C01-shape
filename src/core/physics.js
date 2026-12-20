// Velocity in the surface's rest frame. Only an approaching contact imparts
// impulse. Both terrain fragments and ships lose tangential speed by friction.
export function resolveContact(velocity, normal, restitution, friction = 0) {
  const approach = -velocity.dot(normal);
  if (approach <= 0) return 0;
  const impulse = approach * (1 + restitution);
  if (friction <= 0) {
    velocity.addScaledVector(normal, impulse);
  } else {
    velocity.addScaledVector(normal, approach);
    const tangent = velocity.length();
    if (tangent > 0) velocity.multiplyScalar(Math.max(0, 1 - friction * impulse / tangent));
    velocity.addScaledVector(normal, approach * restitution);
  }
  return approach;
}
