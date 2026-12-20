const QUIET = .8;
const REPLY = 1.2;

// Observation records belong to the species. A greeting belongs to one
// individual, even when the same species lives at two different sites.
export function createContact(key) {
  let calm = 0, replyTime = 0;
  let nearby = false, returned = false, canGreet = false;

  function reset() {
    calm = replyTime = 0;
    nearby = returned = canGreet = false;
  }

  function step(range, dt, canStand, observed) {
    const visible = Number.isFinite(range);
    let pose;
    if (!visible || range > 7) pose = 'forage';
    else if (!canStand || range < 1.65) pose = 'shelter';
    else if (range > 5.5) pose = 'watch';
    else pose = 'listen';

    calm = pose === 'listen' ? Math.min(QUIET, calm + dt) : 0;
    if (calm >= QUIET - 1e-9) pose = 'reveal';

    if (!observed) {
      nearby = returned = false;
      replyTime = 0;
    } else if (dt > 0) {
      replyTime = Math.max(0, replyTime - dt);
      // Infinity also means an occluded animal. Only a measured departure
      // past seven metres arms the next greeting.
      if (visible && range <= 5.5) nearby = true;
      if (visible && nearby && range > 7) {
        nearby = false;
        returned = true;
        replyTime = 0;
      }
    }
    canGreet = returned && pose === 'reveal';
    return {pose, canGreet, reply:replyTime > 0 ? 1 - replyTime / REPLY : 0};
  }

  function greet() {
    if (!canGreet) return false;
    canGreet = returned = false;
    replyTime = REPLY;
    return true;
  }

  function snapshot() {
    return {calm, replyTime, nearby, returned, canGreet};
  }

  function restore(data) {
    if (!data) return reset();
    ({calm, replyTime, nearby, returned, canGreet} = data);
  }

  return {step, greet, reset, snapshot, restore};
}
