// C01 src/campaign/demo.mjs supplied the field radius and repair/launch
// links. The team's STARFALL checkpoints use the landed hull as the origin.
export const demoStages = Object.freeze({ '1':'egress', repair:'repair', launch:'escape' });
export const demoRadius = 24;

export function demoId(params) {
  const id = params.get('demo');
  return Object.hasOwn(demoStages, id) && params.get('lab') !== '1' && !globalThis.__sfLab ? id : null;
}

export function demoURL(href, id) {
  if (!Object.hasOwn(demoStages, id)) throw new Error('Unknown demo stage');
  const url = new URL(href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('demo', id);
  return url;
}

// Test mode has no shared save, so changing demo stages reloads a fresh field.
// Keep the rover just inside the circle so every door has disembarkation room.
export function demoBoundary(game, collides) {
  const safe = new WeakMap();
  let nextNotice = 0;
  return () => {
    if (game.mode !== 'play' || game.player.dead) return;
    const wreck = game.buildings.get('wreck');
    if (!wreck) return;
    const rover = game.expedition?.riding ? game.expedition : null;
    const actor = rover || game.player;
    const {p, v, body} = actor;
    const dx = p.x - wreck.cx, dz = p.z - wreck.cz;
    const distance = Math.hypot(dx,dz);
    const radius = demoRadius - (rover ? 3.5 : 0);
    if (distance <= radius) {
      if (!safe.has(actor)) safe.set(actor,p.clone());
      else safe.get(actor).copy(p);
      return;
    }
    const before = safe.get(actor);
    const x = p.x, z = p.z, y = p.y;
    if (Number.isFinite(distance)) {
      p.x = wreck.cx + dx * radius / distance;
      p.z = wreck.cz + dz * radius / distance;
      // Only cancel outward momentum. Walking along the perimeter still works.
      const outward = Math.max(0, (v.x*dx + v.z*dz) / (distance*distance));
      v.x -= outward * dx;
      v.z -= outward * dz;
    } else {
      p.x = wreck.cx+2;
      p.z = wreck.cz+8;
      v.x = v.z = 0;
    }
    if (before && collides(game.world,p.x,p.y,p.z,body.hw,body.h,body.ignore)) {
      p.copy(before);
      v.x = v.z = 0;
    }
    if (rover) {
      rover.speed = 0;
      rover.sync();
    }
    const model = actor.model.group.position;
    model.x = p.x;
    model.z = p.z;
    model.y += p.y - y;
    const camera = game.camera.position;
    if (Number.isFinite(distance)) {
      camera.x += p.x - x;
      camera.z += p.z - z;
      camera.y += p.y - y;
    }
    if (game.t >= nextNotice) {
      nextNotice = game.t + 4;
      game.ui.toast('데모 구역 끝 · 기체에서 반경 24m 안에서 탐사하세요.');
    }
  };
}
