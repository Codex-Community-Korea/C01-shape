// Use the real descent, maintenance and launch flows with reproducible telemetry.
import { G } from '../core/state.js';
import { CURVE } from '../core/constants.js';
import { curveU } from '../render/curve.js';
import { MODULES } from '../orbit/breakout.mjs';
import { Inventory } from './inventory.js';
import { Rally, flightSummary } from './rally.js';
import { Expedition } from './expedition.js';
import { prepareHull, resampleHull } from './recovery.js';
import { installSettlement } from './test-settlement.js';
import { terraIndex, positionTerra } from '../campaign/terra-links.mjs';

export { checkpoints, resolveCheckpoint } from '../core/test-stages.js';

export function testFlight(shipIndex) {
  const velocity = [-28, -7, -188];
  return {
    shipIndex, velocity, speed: Math.hypot(...velocity), time: 30, gates: 0, mission:'survey', signalCount:0,
    part: 'engine', damage: { engine: .92, hull: .35, left: 0, right: 0 },
    normal: [0, 0, 1], direction: [0, 0, 1], roll: .36, spin: 2.28,
  };
}

// Replay the approach in place. Once the pilot has landed, even a stock
// rover carries route, battery and position state into the next checkpoint.
export function canRewind(initialEdits) {
  return G.testMode && !G.testSettlement && !G.expedition && !!G.cine.cur?.endTime &&
    G.world.edits.size === initialEdits && !G.stats.crafted && !G.stats.built && !G.stats.mined;
}

// Film-only views of ordinary buildings on the launch terrace. Coordinates
// follow the foundation, including the lower ground beneath the house.
// Each pair is the start and end of a slow camera move in local world axes.
const views = {
  window: { anchor: 'house', day: .743, fov: 47,
    eye: [[-3.98,2.88,5.14],[-1.14,2.01,4.54]], aim: [[-2.1,1.92,2.55],[-.31,1.91,2.58]] },
  garden: { anchor: 'greenhouse', day: .275, fov: 42,
    eye: [[-2.70,1.74,3.52],[-1.12,1.60,3.66]], aim: [[-1.4,1.38,1.15],[-.4,1.34,1.38]] },
  harvest: { anchor: 'greenhouse', day: .73, fov: 51,
    eye: [[-1.67,1.57,5.84],[.65,1.62,5.23]], aim: [[-.62,1.51,1.31],[.13,1.53,1.29]] },
  dawn: { anchor: 'hab', day: .008, fov: 46,
    eye: [[-16.5,4.5,-14.5],[-17.8,5.95,-12.7]], aim: [[-.5,3,-2.5],[-.65,2.65,-2.1]] },
  rain: { anchor: 'hab', day: .084, fov: 47, rain: 55,
    eye: [[-5.3,1.18,8.9],[-3.1,1.12,9.77]], aim: [[-1.5,2.25,-.4],[-.1,2.05,.4]] },
  aurora: { anchor: 'hab', day: .765, fov: 52,
    eye: [[-10.13,1.65,3.40],[-8.46,2,2.14]], aim: [[-.8,3.17,-5.5],[-3.1,7.39,-7.5]] },
};

export function campView(stage, key) {
  return stage.id === 'escape' && Object.hasOwn(views, key) ? key : null;
}

function filming() {
  const { input } = G;
  return G.filmMode && !G.menu && G.mode === 'play' && !input.locked &&
    !input.pressed.size && !input.keys.size && !input.mouse.wheel;
}

function closeUp(key, still) {
  const view = views[key], b = G.buildings.get(view.anchor);
  if (!b) return null;
  const cam = G.camera, origin = cam.position.clone().set(b.cx, b.y, b.cz);
  const track = pair => pair.map(v => origin.clone().fromArray(v).add(origin));
  const eyes = track(view.eye), targets = track(view.aim), look = origin.clone();
  G.dayTime = view.day;
  if (view.rain) G.events.startRain(view.rain);
  let time = 0;
  const pan = dt => {
    if (!filming()) return false;
    time += dt;
    const u = still ? .5 : .5 - .5 * Math.cos(time * Math.PI / 9);
    cam.position.lerpVectors(eyes[0], eyes[1], u);
    cam.lookAt(look.lerpVectors(targets[0], targets[1], u));
    return true;
  };
  pan.fov = view.fov;
  return pan;
}

// When recording from a preset, open on the terrain and glide down to the
// normal over-the-shoulder camera. Mid-game F8 just cleans the current view.
function establishingShot(id, view) {
  if (!G.filmMode) return null;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (view) return closeUp(view, still);
  if (still) return null;
  const large = id === 'escape', industrial = id === 'upgrade';
  const span = large ? 32 : industrial ? 30 : 25;
  const cx = large ? 107 : industrial ? 108 : 106, cz = large ? 88 : industrial ? 90 : 95;
  const cam = G.camera, ground = G.player.p.y;
  const position = cam.position.clone(), rotation = cam.quaternion.clone();
  let time = 0;
  return dt => {
    if (!filming()) return false;
    time += dt;
    const u = Math.min(1, time / 9);
    if (u === 1) return false;
    // The camera moves over the valley side, outside the service mast.
    const angle = .28 + .82 * u;
    position.copy(cam.position);
    rotation.copy(cam.quaternion);
    const lift = large ? 19 : industrial ? 15 : 10;
    cam.position.set(cx - Math.cos(angle) * span, ground + lift - u * 2.5, cz + Math.sin(angle) * span);
    cam.lookAt(cx, ground + 1.8, cz + (large ? 0 : 1.6));
    const k = Math.max(0, (u - .28) / .72);
    const blend = k * k * (3 - 2 * k);
    cam.position.lerp(position, blend);
    cam.quaternion.slerp(rotation, blend);
    return true;
  };
}

// A stage is a playable save-free world. Facilities are ordinary instances,
// so a replay must reload after the first foundation is placed.
function onSurface({id, patched, terra}, view) {
  const p = G.player;
  G.mode = 'play';
  p.respawn();
  p.yaw = .15;
  p.pitch = -.08;
  const ready = id === 'escape', crashed = ready || id === 'upgrade';
  const levels = ready ? Object.fromEntries(MODULES.map(m => [m.id, m.cost.length])) : {};
  G.rally = new Rally({
    repaired: crashed || !!patched,
    tries: crashed ? 1 : 0,
    last: crashed ? flightSummary({reason:'wreck',gates:2,score:13.4,part:G.flight.part,
      sector:'low',sectorLabel:'붉은 협곡',hazard:'암석'},levels) : null,
    levels,
  });
  G.rally.start();
  G.expedition ??= new Expedition(G.scene, ready ? { upgraded: true } : undefined);
  G.ui.hud(true);
  G.audio.setMusic('explore');
  if (id === 'egress') {
    G.rally.faceScrap();
    return;
  }
  // Stock enough local ore for a meaningful first choice even with the
  // optional unlimited supply turned off. No items are saved to the campaign.
  const stock = {
    repair: patched ? {} : G.rally.patch,
    upgrade: { brick: 8, glass: 3, log: 2, panel: 4, iron_ore: 4, silica: 2, ice: 3, iron: 4, circuit: 1 },
    escape: { brick: 5, glass: 2, log: 3, fuel: 4, cell: 2, crystal: 3, ti_ore: 4 }
  }[id];
  const rehearsal = terraIndex(id, terra);
  // Give the unlimited city sandbox real hotbar stacks as well as free costs.
  if (rehearsal === 5 && G.inv.unlimited) {
    for (const key of ['regolith','brick','glass','panel','lamp']) {
      G.inv.add(key, 64, {silent:true});
    }
  }
  for (const [key, count] of Object.entries({medkit:2, o2can:2, ...stock}))
    G.inv.add(key, count, { silent: true });
  G.dayTime = ready ? .402 : crashed ? .265 : .134;
  const camp = G.testSettlement = installSettlement(id, rehearsal);
  const { cx, cz } = G.buildings.get('wreck');
  p.spawnAt(cx + 2, G.world.groundY(cx + 2, cz + 8) + 1.05, cz + 8);
  p.yaw = Math.atan2(p.p.x - camp.center.x, p.p.z - camp.center.z);
  p.bodyYaw = p.yaw + Math.PI;
  // Return to the normal shoulder camera. The wide tactical camera
  // starts behind the parked rover at the repair and escape camps.
  p.pitch = ready ? -.14 : crashed ? -.13 : -.10;
  if (rehearsal) positionTerra(rehearsal);
  p.camMode = 0;
  p.camDist = p.camD = 5.2;
  camp.shot = establishingShot(id, view);
}

export async function startCheckpoint({ stage, ship, shot }, placeWreck) {
  const { cine, ui, player: p, input } = G;
  // Finish through the scene's normal cleanup, suppressing its next scene.
  // This returns the canopy, pilot and ship to their original parents.
  if (cine.cur) {
    cine.cur.onDone = null;
    cine.skip();
    cine.update(0);
  }
  G.mode = 'landing';
  G.raceStory = true;
  G.walkCamera = null;
  G.rally = null;
  G.flags.clear();
  G.wildlife?.restoreReplay();
  G.inv = new Inventory();
  G.t = 0;
  G.dayTime = .065;
  G.quests.active = false;
  G.buildings.cancelGhost();
  ui.closeAll(false);
  ui.hud(false);
  ui.cineText(null);
  ui.fieldTarget = null;
  // Scan positions and the drone task use the previous checkpoint's clock.
  p.lumiTask = null;
  for (const { s } of G.entities.scanMarks) {
    s.removeFromParent();
    s.material.dispose();
  }
  G.entities.scanMarks = [];
  G.entities.scanCd = 0;
  input.unlock();
  input.keys.clear();
  input.endFrame();
  input.enabled = true;
  p.stopDrill();
  p.jetLoop?.stop(.1);
  p.jetLoop = null;
  p.outline.visible = p.jetGlow.visible = false;
  p.camMode = 0;
  p.jet = p.maxJet;
  p.respawn();
  G.camera.fov = 68;
  G.camera.updateProjectionMatrix();
  curveU.uCurve.value = CURVE;
  G.fx.update(10);
  G.particles.update(10);
  for (const b of [...G.rigid.bodies]) G.rigid.remove(b);

  const report = testFlight(ship);
  if (G.recovery.ix !== ship) {
    await prepareHull(report);
    // The hull's contact grid and service fittings depend on the model.
    G.world.recordEdits = false;
    try {
      G.buildings.remove(G.buildings.get('wreck'));
      placeWreck();
    } finally { G.world.recordEdits = true; }
  }
  G.flight = report;
  G.stats.startTime = Date.now();
  G.stats.playTime = report.time;
  if (stage.time != null) {
    if (G.expedition) {
      G.expedition.model.group.visible = false;
      for (const site of [...G.expedition.sites, G.expedition.dock]) site.mesh.visible = false;
    }
    cine.intro(() => onSurface(stage), report, false);
    cine.cur.startAt(stage.time);
  } else {
    const wreck = G.buildings.get('wreck');
    wreck.model.parts.align(report);
    resampleHull(wreck);
    onSurface(stage, campView(stage, shot));
  }
}
