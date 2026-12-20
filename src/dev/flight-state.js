import { Quaternion, Vector3 } from 'three';

// An anchor belongs to one live flight. Only the input tape can be imported.
const anchors = new WeakMap();
const flight = [
  'state', 'time', 'speed', 'penalty', 'pass', 'next', 'bonus', 'fuel', 'sling',
  'steer', 'hit', 'flash', 'msg', 'power', 'brake', 'reverse', 'assist', 'strafe',
  'lift', 'roll', 'rollV', 'turnHold', 'turnKey', 'manualBearing', 'align', 'thrust',
  'boost', 'boostLock', 'boostBurn', 'boostCooldown', 'precision', 'docked', 'stopDist', 'deltaV', 'keysDown', 'bank',
  'cockpit', 'shot', 'cutAt', 'outro', 'minimal', 'retried', 'returnView',
  'engineOutput', 'repair', 'spares', 'wreck', 'protection', 'lastStrike', 'alarm',
  'noticeUntil', 'losses', 'shields', 'ammo', 'launchCd', 'reentry', 'kills',
  'heat', 'overheat', 'turbulence', 'gravity', 'alt', 'ceiling', 'plume', 'lightning',
  'eruptionWarning', 'flares', 'fast', 'respawns', 'shieldTime', 'lastGate', 'wave', 'release',
  'surveyStarted', 'signalCount', 'signalIndex', 'offCourse', 'sector', 'sectorLabel', 'zoneFog', 'lumiTalking',
  'signalMask', 'lastSignalIndex', 'lastSignalTime', 'scanProgress',
  'alignHeld', 'alignLeft', 'alignYaw', 'alignPitch'
];
const camera = ['roll', 'power', 'timer', 'shade', 'labTime', 'labCP', 'labZoom', 'labInput', 'labSteer'];
const chase = ['active', 'range', 'result', 'running', 'timer', 'tracked', 'travel', 'speed', 'lock', 'ended'];
const parts = ['left', 'right', 'engine', 'hull'];
const modules = ['drive', 'trim', 'guard', 'salvo'];
const vectors = ['p', 'v', 'attitude', 'rates', 'wind', 'tempQ'];

// The three altitude bands use their own target numbers. Missiles and the
// threat indicator must point to the live object, even when two ids coincide.
function targetIndex(g, target) {
  const index = g.movers.indexOf(target);
  if (index >= 0) return index;
  const zone = g.zoneTargets?.indexOf(target) ?? -1;
  return zone < 0 ? -1 : g.movers.length + zone;
}
function targetAt(g, index) {
  return g.movers[index] ?? g.zoneTargets?.[index - g.movers.length];
}

function fields(obj, names) {
  const data = {};
  for (const name of names) {
    const value = obj[name];
    // Surface routes use Infinity for unrestricted altitude outside the tunnel.
    if ((name === 'alt' || name === 'ceiling') && value === Infinity) data[name] = 'Infinity';
    else if (Number.isFinite(value) || typeof value === 'string' || typeof value === 'boolean') data[name] = value;
  }
  return data;
}

function applyFields(obj, data, names) {
  for (const name of names) {
    if (!Object.hasOwn(data, name)) delete obj[name];
    else obj[name] = (name === 'alt' || name === 'ceiling') && data[name] === 'Infinity' ? Infinity : data[name];
  }
}

function freeze(data) {
  for (const value of Object.values(data)) if (value && typeof value === 'object') freeze(value);
  return Object.freeze(data);
}

export function flightState(g) {
  if (g?.state !== 'run' || g.lesson || g.sortie?.active || g.impact || g.result) return null;
  const state = {
    shipIndex: g.shipIndex, route: g.route, free: !!g.free, story: !!g.story, trial: !!g.trial,
    ...fields(g, flight),
    gates: g.gates.map(gate => gate.visible !== false),
    damage: fields(g.damage, parts),
    fx: g.fx ? fields(g.fx, camera) : null,
    movers: (g.movers || []).map(m => ({
      ...fields(m, ['i', 'destroyed']),
      pos: m.pos.toArray(), velocity: m.velocity.toArray(), axis: m.axis.toArray()
    })),
    zones: (g.zoneTargets || []).map(m => ({
      ...fields(m, ['i', 'destroyed', 'active', 'duration']),
      ...('released' in m ? { released: m.released } : {}),
      pos: m.pos.toArray(), velocity: m.velocity.toArray()
    })),
    threat: g.threat ? { index: targetIndex(g, g.threat.m), eta: g.threat.eta } : null,
    shots: g.shots?.map(s => ({
      index: targetIndex(g, s.m), p: s.p.toArray(), v: s.v.toArray(), life: s.life
    })) ?? null,
    shower: g.shower?.map(m => ({
      ...fields(m, ['radius', 'expires']), v: m.v.toArray(), visible: m.obj.visible,
      position: m.obj.position.toArray(), scale: m.obj.scale.toArray(), rotation: m.obj.rotation.toArray()
    })) ?? null
  };
  if (g.mission) {
    state.mission = g.mission;
    state.attempt = g.attempt;
    state.guide = g.surveyGuide ? { ...g.surveyGuide } : null;
    state.warning = g.zoneWarning ? fields(g.zoneWarning, ['text', 'eta', 'side']) : null;
    state.target = g.missionTarget?.toArray() ?? null;
  }
  for (const key of vectors) if (g[key]) state[key] = g[key].toArray();
  if (g.fx?.v) state.fx.v = g.fx.v.toArray();
  if (g.trial?.levels) state.levels = fields(g.trial.levels, modules);
  if (g.stats) state.stats = g.stats.slice(0, 4);
  if (g.entryStats) state.entryStats = g.entryStats.slice(0, 4);
  if (g.flip) state.flip = { start: g.flip.start.toArray(), t: g.flip.t };
  if (g.scar) state.scar = { direction: g.scar.direction.toArray(), severity: g.scar.severity };
  if (g.mission === 'escape') {
    state.pointer = g.pointer ? fields(g.pointer, ['x', 'y']) : null;
    // Gun aim is sampled before the first camera update of a resumed clip.
    // Save its view, never the live camera or the scene it belongs to.
    const c = g.aimCamera;
    if (c) state.aimView = {position:c.position.toArray(), rotation:c.quaternion.toArray(), fov:c.fov};
  }
  if (g.joystick) state.joystick = fields(g.joystick, ['id', 'x', 'y', 'ox', 'oy', 'fine']);
  if (g.dockInfo) state.dockInfo = fields(g.dockInfo, ['range', 'bank', 'facing', 'approach', 'depth']);
  if (g.pursuit) state.pursuit = { ...fields(g.pursuit, chase),
    position: g.pursuit.position.toArray(), velocity: g.pursuit.velocity.toArray() };
  if (g.contactEvent) {
    const { speed, kind, normal, velocity } = g.contactEvent;
    state.contactEvent = { speed, kind, normal: normal.slice(), velocity: velocity.slice() };
  }
  if (g.flock) state.flock = g.flock.snapshot();
  if (g.labBelt) state.asteroids = g.labBelt.snapshot();
  if (!anchors.has(g)) anchors.set(g, new WeakSet());
  anchors.get(g).add(freeze(state));
  return state;
}

export function restoreFlight(g, state) {
  // Check ownership before reading any property of an untrusted object.
  if (!anchors.get(g)?.has(state) || g.shipIndex !== state.shipIndex || g.route !== state.route ||
      !!g.free !== state.free || !!g.story !== state.story || !!g.trial !== state.trial ||
      (g.mission || undefined) !== state.mission || (g.mission && g.attempt !== state.attempt) ||
      g.lesson || g.sortie?.active || g.gates?.length !== state.gates.length ||
      !g.damage || (state.fx && !g.fx) || (state.fx?.v && !g.fx.v) ||
      (state.levels && !g.trial?.levels) || (state.pursuit && !g.pursuit) ||
      vectors.some(key => state[key] && !g[key]?.fromArray) ||
      (g.movers?.length ?? 0) !== state.movers.length || (g.shower?.length ?? 0) !== (state.shower?.length ?? 0) ||
      state.movers.some((m, i) => m.i !== g.movers[i].i) ||
      (g.zoneTargets?.length ?? 0) !== state.zones.length ||
      state.zones.some((m, i) => m.i !== g.zoneTargets[i].i) ||
      (state.threat && !targetAt(g, state.threat.index)) || state.shots?.some(s => !targetAt(g, s.index))) return false;

  applyFields(g, state, flight);
  for (const key of vectors) if (state[key]) g[key].fromArray(state[key]);
  applyFields(g.damage, state.damage, parts);
  if (state.fx) {
    applyFields(g.fx, state.fx, camera);
    if (state.fx.v) g.fx.v.fromArray(state.fx.v);
  }
  if (state.levels) applyFields(g.trial.levels, state.levels, modules);
  if (state.stats) g.stats = state.stats.slice();
  if (state.entryStats) g.entryStats = Object.freeze(state.entryStats.slice());
  else delete g.entryStats;
  g.result = g.impact = null;
  if (!g.docked) { delete g.capturePose; delete g.capturePos; }
  g.flip = state.flip ? { start: new Quaternion().fromArray(state.flip.start), t: state.flip.t } : null;
  g.scar = state.scar ? { direction: new Vector3().fromArray(state.scar.direction), severity: state.scar.severity } : null;
  if (g.mission === 'escape') {
    g.pointer = state.pointer ? { ...state.pointer } : null;
    const c = g.aimCamera, view = state.aimView;
    if (c && view) {
      c.position.fromArray(view.position);
      c.quaternion.fromArray(view.rotation);
      c.fov = view.fov;
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
    }
  }
  g.joystick = state.joystick ? { ...state.joystick } : null;
  g.dockInfo = state.dockInfo ? { ...state.dockInfo } : null;
  g.contactEvent = state.contactEvent ? { ...state.contactEvent,
    normal: state.contactEvent.normal.slice(), velocity: state.contactEvent.velocity.slice() } : null;
  if (state.pursuit) {
    applyFields(g.pursuit, state.pursuit, chase);
    g.pursuit.position.fromArray(state.pursuit.position);
    g.pursuit.velocity.fromArray(state.pursuit.velocity);
  }
  state.gates.forEach((visible, i) => { g.gates[i].visible = visible; });
  state.movers.forEach((data, i) => {
    const m = g.movers[i];
    applyFields(m, data, ['destroyed']);
    m.pos.fromArray(data.pos);m.velocity.fromArray(data.velocity);m.axis.fromArray(data.axis);
  });
  state.zones.forEach((data, i) => {
    const m = g.zoneTargets[i];
    applyFields(m, data, ['destroyed', 'active', 'released', 'duration']);
    m.pos.fromArray(data.pos);m.velocity.fromArray(data.velocity);
  });
  g.threat = state.threat ? { m: targetAt(g, state.threat.index), eta: state.threat.eta } : null;
  if (state.shots) g.shots = state.shots.map(s => ({
    m: targetAt(g, s.index), p: new Vector3().fromArray(s.p), v: new Vector3().fromArray(s.v), life: s.life
  }));
  state.shower?.forEach((data, i) => {
    const m = g.shower[i];
    applyFields(m, data, ['radius', 'expires']);
    m.v.fromArray(data.v);m.obj.visible = data.visible;
    m.obj.position.fromArray(data.position);m.obj.scale.fromArray(data.scale);m.obj.rotation.fromArray(data.rotation);
  });
  // Discard one-shot effects from the previous run. Their timers are private
  // to the renderer, and must not leak into the next camera or damage pass.
  g.contact?.reset?.();
  g.fracture?.reset?.();
  if (state.mission) {
    g.surveyGuide = state.guide ? { ...state.guide } : null;
    g.zoneWarning = state.warning ? { ...state.warning } : null;
    g.missionTarget = state.target ? (g.missionTarget ?? new Vector3()).fromArray(state.target) : null;
    g.motion?.reset?.();
    g.lumi?.reset?.();
    g.expedition?.seek?.();
    if (state.flock) g.flock.restore(state.flock);
  }
  if (g.panel) delete g.panel.stamp;
  if (state.asteroids) g.labBelt?.restore(state.asteroids);
  return true;
}
