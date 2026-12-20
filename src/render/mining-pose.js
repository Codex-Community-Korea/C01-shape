import { MathUtils, Quaternion, Vector3 } from 'three';

// Two rigid handles, no stretch. Work in torso space so player yaw, terrain
// offsets and the short landing squash apply to both hands and the tool alike.
export function createMiningPose(P, arms) {
  const right = arms.find(({ arm }) => arm === P.armR).forearm;
  const left = arms.find(({ arm }) => arm === P.armL).forearm;
  const { torso, head, armR, armL, drill } = P;
  const joints = [torso, head, armR, armL, right, left, drill];
  const base = joints.map(joint => joint.rotation.clone());
  const baseGrip = new Vector3();
  const xAxis = new Vector3(1, 0, 0);
  const down = new Vector3(0, -1, 0);
  const palm = new Vector3(0, -0.285, 0.032);
  const palmAxis = palm.clone().normalize();
  const gripRotation = new Quaternion().setFromAxisAngle(xAxis, Math.PI / 2);
  const wristRotation = gripRotation.clone().invert();
  const toHandle = palm.clone().applyQuaternion(wristRotation)
    .add(new Vector3(0.10, -0.04, 0.17));
  const rightLength = right.position.length(), leftLength = left.position.length();
  const tool = new Quaternion(), inverse = new Quaternion();
  const centre = new Vector3(), axis = new Vector3(), direction = new Vector3();
  const elbowR = new Vector3(), elbowL = new Vector3(), support = new Vector3();
  let applied = false, pressure = 0, aim = 0, moving = 0;

  // Intersection of two spheres. The supplied pole picks a point on the
  // intersection circle, keeping each elbow below and outside the sleeve.
  function bend(pole, target, upper, lower) {
    const distance = Math.max(1e-6, target.length());
    axis.copy(target).divideScalar(distance);
    const along = MathUtils.clamp((upper * upper + distance * distance - lower * lower) /
      (2 * distance), -upper, upper);
    pole.addScaledVector(axis, -pole.dot(axis)).normalize()
      .multiplyScalar(Math.sqrt(Math.max(0, upper * upper - along * along)))
      .addScaledVector(axis, along);
  }

  function pose(dt, o) {
    if (o.tool !== 'drill') {
      pressure = 0;
      moving = 0;
      return 0;
    }
    if (!applied) {
      for (let i = 0; i < joints.length; i++) base[i].copy(joints[i].rotation);
      baseGrip.copy(drill.position);
      applied = true;
    }
    const t = o.t || 0;
    if (o.mining) aim = MathUtils.clamp(o.aimPitch || 0, -1.35, 1.25);
    pressure = MathUtils.damp(pressure, o.mining ? 1 : 0, o.mining ? 17 : 10, dt);
    const activity = MathUtils.smoothstep(pressure, 0, 1);
    const pulse = activity * Math.sin(52 * t);
    const idle = -0.39 + 0.012 * Math.sin(2.1 * t) + 0.12 * base[0].z;
    const pitch = MathUtils.lerp(idle, aim, activity);
    // At steep angles the bit passes the leading knee. Reach forward and
    // open the right elbow for the whole stride to avoid a per-step wobble.
    const stride = o.grounded === false ? 1 : MathUtils.smoothstep(o.speed || 0, 0.2, 3.4);
    moving = MathUtils.damp(moving, stride, stride > moving ? 14 : 7, dt);
    const clearance = moving * MathUtils.smoothstep(-pitch, 0.78, 1.30);

    // The chest follows the thrust. Leave a little of the underlying gait,
    // then counter-rotate the head so the gaze stays near the work.
    torso.rotation.set(
      0.14 + base[0].x * 0.36 + activity * (0.079 - 0.55 * aim) - 0.003 * pulse + 0.055 * clearance,
      -0.51 + base[0].y * 0.29 - 0.055 * activity,
      -0.015 + base[0].z * 0.48 - 0.016 * activity
    );
    head.rotation.set(
      base[1].x - 0.68 * (torso.rotation.x - base[0].x) - 0.19 * activity * aim,
      base[1].y - 0.86 * (torso.rotation.y - base[0].y),
      base[1].z - 0.5 * (torso.rotation.z - base[0].z)
    );
    tool.copy(torso.quaternion).invert().multiply(inverse.setFromAxisAngle(xAxis, -pitch));

    // With a fixed wrist, the offset from right elbow to forward handle
    // is known. Move the elbow on its sphere to set the left arm's reach.
    const reach = 0.513 + 0.026 * activity - 0.004 * pulse + 0.012 * clearance;
    centre.subVectors(armL.position, armR.position)
      .sub(direction.copy(toHandle).applyQuaternion(tool));
    bend(elbowR.set(-0.12 + 0.06 * pitch - 0.36 * clearance, -1, 0.28), centre, rightLength, reach);
    armR.quaternion.setFromUnitVectors(down, direction.copy(elbowR).normalize());
    right.quaternion.copy(armR.quaternion).invert().multiply(tool).multiply(wristRotation);
    drill.position.copy(palm).applyQuaternion(right.quaternion).add(right.position);
    drill.quaternion.copy(right.quaternion).multiply(gripRotation);

    support.subVectors(elbowR, centre);
    bend(elbowL.set(0.95, -0.5, -0.18), support, leftLength, palm.length());
    armL.quaternion.setFromUnitVectors(down, direction.copy(elbowL).normalize());
    direction.subVectors(support, elbowL).normalize().applyQuaternion(inverse.copy(armL.quaternion).invert());
    left.quaternion.setFromUnitVectors(palmAxis, direction);
    return activity;
  }

  // Run before the next base animation, including on the first blaster frame.
  // Restoring Euler angles keeps the original smooth() inputs bit-for-bit.
  pose.restore = () => {
    if (!applied) return;
    for (let i = 0; i < joints.length; i++) joints[i].rotation.copy(base[i]);
    drill.position.copy(baseGrip);
    applied = false;
  };
  return pose;
}
