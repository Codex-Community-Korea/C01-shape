// STARFALL — entry point: renderer, world, systems, game loop, title / new game / continue / chapter select.
import * as THREE from 'three';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/800-italic.css';
import '@fontsource/barlow-condensed/900-italic.css';
import './ui/style.css';
import './ui/kit.css';
import { G, has } from './core/state.js';
import { CURVE, DAY_LENGTH, CS, H, lerp } from './core/constants.js';
import { Input } from './core/input.js';
import { RenderBudget } from './core/render-budget.js';
import { fitSurfaceOutput } from './render/shared-output.js';
import { planet, restartOnLargerPlanet } from './core/world-size.js';
import { World } from './world/world.js';
import { generateAsync, regenerateAsync, SITES } from './world/worldgen.js';
import { runSteps } from './world/terrain-work.js';
import { ChunkRenderer } from './world/chunks.js';
import { buildAtlas } from './render/atlas.js';
import { outpostLight } from './render/outpost-light.js';
import { loadTerrainTextures, terrainU } from './render/terrainmat.js';
import { Sky } from './render/sky.js';
import { prepareEntry, releaseEntry } from './render/flight-prewarm.js';
import { titleView } from './render/title.js';
import { Water } from './render/water.js';
import { Particles } from './render/particles.js';
import { FX } from './render/fx.js';
import { Debris } from './render/debris.js';
import { Playground } from './game/playground.js';
import { Critters } from './game/critters.js';
import { Wildlife } from './game/wildlife.js';
import { UtilityLinks } from './render/utility-links.js';
import { Scatter } from './render/scatter.js';
import { Progress } from './game/progress.js';
import { Happenings } from './game/happenings.js';
import { Fate } from './game/fate.js';
import { Rigid } from './game/rigid.js';
import { Post } from './render/post.js';
import { curveU } from './render/curve.js';
import { AudioEngine } from './audio/audio.js';
import { Skid } from './render/skid.js';
import { Inventory } from './game/inventory.js';
import { Player } from './game/player.js';
import { BuildingSystem, WRECK } from './game/buildings.js';
import { wreckPlacement } from './game/wreck-site.js';
import { Entities } from './game/entities.js';
import { Events } from './game/events.js';
import { Terraform } from './game/terraform.js';
import { Quests, setupChapter } from './game/quests.js';
import { Cine } from './game/cine.js';
import { Expedition } from './game/expedition.js';
import { Rally } from './game/rally.js';
import { updateAtlas } from './game/atlas-route.js';
import { updateSurvey } from './game/survey.js';
import { cut } from './cuts.js';
import { Save } from './game/save.js';
import { createOrbit } from './orbit/main.js';
import { prepareHull } from './game/recovery.js';
import { waterDepth } from './game/immersion.js';
import { UI } from './ui/hud.js';
import { loading } from './ui/loading.js';
import { readTestStart, installTestDeck } from './ui/test-deck.js';
import { testFlight } from './game/test-checkpoints.js';

// Yield between indivisible setup tasks without waiting for a visible tab.
async function stage(value, label) {
  loading.progress(value, label);
  if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
  else await new Promise(resolve => setTimeout(resolve, 0));
}

function range(from, to, label) {
  loading.progress(from, label);
  return fraction => loading.progress(from + (to - from) * fraction);
}

async function loadFont() {
  try {
    await Promise.race([document.fonts.load('italic 900 64px "Barlow Condensed"'),
      new Promise(resolve => setTimeout(resolve, 1500))]);
  } catch { /* livery falls back to system fonts */ }
}

async function boot() {
  const test = readTestStart();
  G.save = Save; Save.loadSettings();
  G.renderBudget = new RenderBudget(navigator);
  G.audio = new AudioEngine();
  const canvas = document.getElementById('game');
  await stage(.01, '그래픽 장치 준비 중');
  // renderer
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  G.renderBudget.configureRenderer(renderer);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  G.scene = scene;
  const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, 2600);
  camera.position.set(SITES.crash.x, 80, SITES.crash.z + 60);
  Object.assign(G, { renderer, scene, camera });
  G.input = new Input(canvas);

  await stage(.03, '블록 재질 준비 중');
  G.atlas = buildAtlas();
  const world = new World(); G.world = world;
  let saved = test ? null : await Save.readAsync(range(.04, .06, '저장 기록 확인 중'));

  // Decoding can overlap the survey. Both jobs report their own completed
  // work, so finishing either one first cannot move the bar backwards.
  await stage(.06, '화성 지형과 표면 재질 준비 중');
  let terrain = 0, packed = 0;
  const report = () => loading.progress(.06 + .33 * terrain + .11 * packed);
  [G.terrainTex] = await Promise.all([
    loadTerrainTextures(p => { packed = p; report(); }),
    generateAsync(world, p => { terrain = p; report(); }, !saved || saved.hasPass === true),
    loadFont(),
  ]);
  if (saved) {
    try {
      await Save.applyWorldAsync(saved, range(.50, .61, '저장한 지형 복원 중'));
    } catch (error) {
      console.warn('bad save, ignoring', error);
      saved = null;
      await regenerateAsync(world, range(.61, .63, '새 지형 생성 중'));
    }
  } else await world.finishTerrainAsync(range(.50, .61, '지표면 밝기 계산 중'));
  const fromSave = G.worldFromSave = !!saved;
  await stage(.63, '하늘과 수면 준비 중');
  // render systems
  G.sky = new Sky(scene);
  // Allocate the two terrain arrays on separate loading frames. Waiting
  // until the first material samples them would stall the landing.
  renderer.initTexture(G.terrainTex.alb);
  // Compile the first material variants for the actual shadow settings.
  G.sky.sun.castShadow = G.renderTier === 'high';
  G.water = new Water(scene);
  G.particles = new Particles(scene); G.particles.solid = (x, y, z) => world.solidAt(x, y, z);
  G.fx = new FX(scene, G.particles);
  G.debris = new Debris(scene, (x, y, z) => world.solidAt(x, y, z));
  G.chunks = new ChunkRenderer(scene, world, G.atlas, G.terrainTex);
  const first = G.chunks.startup(SITES.crash.x, SITES.crash.z, fromSave);
  await runSteps(G.chunks.rebuildSteps(first), range(.65, .86, '착륙 지점 구성 중'));
  world.dirty.clear(); world.growthDirty.clear();
  await stage(.86, '탐사 장비 준비 중');
  renderer.initTexture(G.terrainTex.nrh);
  G.post = new Post(renderer, scene, camera);
  // game systems
  G.inv = new Inventory();
  G.player = new Player(scene);
  Expedition.prepareLight(scene);
  G.buildings = new BuildingSystem(scene);
  G.entities = new Entities(scene);
  G.events = new Events(scene);
  G.terraform = new Terraform();
  G.play = new Playground(scene);
  G.critters = new Critters(scene);
  G.wildlife = new Wildlife(scene);
  G.scatter = new Scatter(scene);
  G.utilityLinks = new UtilityLinks(scene);
  G.skid = new Skid(scene);
  G.progress = new Progress();
  G.happen = new Happenings(scene);
  G.fate = new Fate(scene);
  G.rigid = new Rigid(scene);
  G.quests = new Quests();
  G.cine = new Cine(scene);
  await stage(.90, '계기판 준비 중');
  G.ui = new UI();
  G.applyQuality = applyQuality;
  G.orbit = createOrbit(G, async (report,hull) => {
    G.input.enabled = true;
    if(!report)releaseEntry(G.scene);
    if(G.cine.cur?.inFlight){
      G.mode='play';applyQuality();G.cine.finishLaunch(report);
      return loop(last,true);
    }
    if(G.rally?.flying){
      G.mode='play';applyQuality();G.rally.returnFromFlight(report);
      return loop(last,true);
    }
    if(G.returnToMars && !report){
      G.returnToMars=false;
      G.mode='play';applyQuality();G.ui.hud(true);G.ui.openPause();
      return loop(last,true);
    }
    G.mode = report ? 'landing' : 'title';
    G.ui.titleEl.inert = false;
    if (!report && planet.pending) return location.reload();
    if (!report) {
      if (G.showcase===1) { G.showcase=0; G.noSave=false; }
      G.ui.titleEl.style.visibility = '';
    }
    applyQuality();
    if (!report) return loop(last,true);
    await prepareHull(report,hull);
    await start('land', null, saved);
    // Resizing the shared canvas clears its buffer. Draw the first entry
    // frame before the browser can present that empty canvas.
    if((G.flight?.mission==='survey'||cut(11))&&G.mode==='cinematic')loop(last,true);
  });
  // Decode the prefiltered reflection map before the first title frame.
  // A surface checkpoint doesn't need the hangar's studio lighting.
  if (!test) {
    await stage(.92, '기체 조명 준비 중');
    G.orbit.studioLight();
  }
  await stage(.93, '우주선 준비 중');
  await prepareHull(test ? testFlight(test.ship) : saved?.flight || null);
  if (!fromSave || !saved.flight || !saved.buildings.list.some(b => b.type === 'launchpad')) placeWreck();
  world.recordEdits = true;
  G.player.respawn();
  await stage(.96, '화면 효과 준비 중');
  // The shared star field belongs to the very first atmospheric frame.
  // Upload once here, while the progress screen is still being drawn.
  const galaxy = G.sky.u.uGalactic.value;
  if (galaxy.image && galaxy.version) renderer.initTexture(galaxy);
  applyQuality();
  // Seat salvage before the first frame. Compiling this unfinished scene
  // for the canvas would prime different programs than the HDR colour pass.
  G.chunks.place(SITES.crash.x, SITES.crash.z);
  G.chunks.seatScrap(G.scatter);
  await stage(.98, test ? '시작 지점 준비 중' : planet.pending ? '격납고 준비 중' : '시작 화면 준비 중');
  window.addEventListener('resize', () => { G.renderBudget.reset(); resize(); });
  document.addEventListener('visibilitychange', () => {
    last=performance.now();
    G.renderBudget.reset();
    idleAt=0;
  });
  canvas.addEventListener('mousedown', () => {
    G.audio.init(); G.audio.resume();
    if (G.mode === 'play' && !G.menu && !G.input.locked && !G.player.dead) G.input.lock();
  });
  document.addEventListener('keydown', () => { G.audio.resume(); }, { once: false });
  G.testDeck = installTestDeck(test, placeWreck);
  const autosave = () => {
    if (!G.noSave && !G.testMode && G.mode === 'play' && !G.player.dead) Save.save();
  };
  window.addEventListener('beforeunload', autosave);
  // The campaign stays paused behind a separate test tab. Closing its
  // original tab must still keep unsaved progress from before the pause.
  setInterval(() => { if (!G.testDeck.paused) autosave(); }, 60000);
  // title
  G.mode = 'title'; G.ui.hud(false);
  if (test) {
    await G.testDeck.start();
  } else {
    G.cover=titleView(G.recovery,G.orbit.studioLight());
    G.ui.title(saved, (what, arg) => start(what, arg, saved));
    if (planet.pending) start(planet.pending, null, null);
  }
  requestAnimationFrame(loop);
  G.chunks.warmRemaining();
}

function placeWreck() {
  const { x0, z0, y } = wreckPlacement(G.world, SITES.crash, WRECK);
  G.buildings.place('wreck', x0, z0, 0, { y, noFlatten: true, instant: true, silent: true });
}
// Keep the existing slot and world intact through every cancellable frame.
// Once the survey collision commits the landing, reuse those buffers while
// the orbital renderer is still presenting the damaged ship.
async function rebuildSurface(progress) {
  const w = G.world, Bs = G.buildings;
  w.recordEdits = false;
  const wr = Bs.get('wreck'); if (wr) Bs.remove(wr);
  G.chunks.stream?.cancelIdle();
  G.chunks.pending.clear();
  await regenerateAsync(w, progress ? p => loading.progress(.68 * p) : undefined);
  if (progress) placeWreck();
  await runSteps(G.chunks.resetSteps(SITES.crash.x, SITES.crash.z),
    progress ? range(.68, .97, '착륙 지점 구성 중') : undefined);
  G.water.bedWorld = null;
  w.dirty.clear(); w.growthDirty.clear(); w.recordEdits = true;
  G.worldFromSave = false;
}

function prepareLanding(game) {
  if (!G.worldFromSave || game.preparingSurface || !game.impact || game.mission!=='survey') return;
  game.preparingSurface = true;
  rebuildSurface(false).then(() => { game.preparingSurface = false; }, failLoading);
}

async function freshWorld(what, arg) {
  G.mode = 'loading';
  G.input.enabled = false;
  try {
    loading.begin('새 화성 지형 생성 중');
    if (what === 'chapter') G.input.lock(); // keep the button's user activation
    await rebuildSurface(true);
    G.input.enabled = true;
    enterSurface(what, arg);
  } catch (error) { failLoading(error); }
}

function failLoading(error) {
  G.mode = 'loading';
  G.input.enabled = false;
  G.input.unlock();
  loading.fail(error);
}

function start(what, arg, saved) {
  if (restartOnLargerPlanet(what)) return;
  G.audio.init(); G.audio.resume();
  G.audio.setVolumes({ master: G.settings.volume, music: G.settings.music, sfx: G.settings.sfx });
  if (what === 'chapter') {
    G.showcase=arg;
    G.noSave=true;
    if (arg===1) what='flyIn';
  }
  if (what === 'flyIn' || what === 'new' || what === 'training' || what === 'classic') {
    G.raceStory=what==='new';
    G.mode = 'orbit';
    G.ui.titleEl.inert = true;
    G.ui.titleEl.style.visibility = 'hidden';
    G.input.enabled = false;
    G.orbit.open(what !== 'training', G.flight?.shipIndex, what==='flyIn');
    return;
  }
  G.cover?.dispose(); G.cover=null;
  G.ui.closeAll(false); G.ui.hideTitle();
  if (what === 'chapter') G.flight = null;
  if (what !== 'continue' && G.worldFromSave) return freshWorld(what, arg);
  if (what === 'land') {
    const oldWreck = G.buildings.get('wreck');
    if (oldWreck) G.buildings.remove(oldWreck);
    placeWreck();
  }
  enterSurface(what, arg, saved);
}

function enterSurface(what, arg, saved) {
  curveU.uCurve.value = CURVE;
  if (what === 'land') {
    G.stats.playTime=G.flight.time; G.t = 0; G.dayTime = 0.065; G.stats.startTime = Date.now();
    if (G.flight.gates) G.inv.add('medkit', Math.min(3, G.flight.gates), { silent: true });
    // Resolve the spawn on the current terrain before the hatch opens. The
    // final steps of the exit blend into this player's actual position.
    const survey = G.flight.mission === 'survey';
    if (survey) G.player.respawn();
    G.cine.intro(() => {
      G.mode = 'play'; G.ui.hud(true);
      if (!survey) G.player.respawn();
      G.player.yaw = 0.15; G.player.pitch = -0.08;
      if(G.raceStory){G.rally=new Rally();G.rally.start();G.rally.faceScrap();}
      else G.quests.startChapter(0);
      G.expedition=new Expedition(G.scene);
      if (!G.noSave && !Save.save()) G.ui.toast('불시착 기록을 저장하지 못했어요.', 'warn');
      G.audio.setMusic('explore');
    });
    return;
  }
  G.mode = 'play'; G.ui.hud(true);
  if (what === 'continue' && saved) {
    try { Save.applyGame(saved); } catch (e) { console.error(e);
      G.noSave=true;
      G.ui.toast('저장 기록을 복원하지 못해 자동 저장을 껐습니다.', 'warn');
      G.quests.startChapter(0); }
  } else if (what === 'chapter') {
    // Reuse the settlement and blue planet snapshots without renumbering saves.
    arg = arg===2 ? 3 : 5;
    G.dayTime = 0.3; G.t = arg * 400;
    setupChapter(arg + 1);
    if (arg >= 3) G.flags.add('o2tank');
    G.player.resumeChapter();
    G.quests.startChapter(arg, { keepTime: true, resume: true });
    if (G.showcase===2) {
      // Look north across a free lot toward the skyline, leaving the farm clear.
      const p=G.player;
      p.spawnAt(113.5,G.world.floorY(113,122)+1,122.5);
      p.yaw=.08; p.pitch=-.23; p.bodyYaw=p.yaw+Math.PI;
      p.updateCamera(0);
      G.buildings.startGhost('house');
    }
    // The chapter button itself is a user gesture. Reuse it for controls.
    G.input.endFrame();
    G.input.lock();
  }
  G.expedition=new Expedition(G.scene,what==='continue'?saved?.expedition:null);
  G.audio.setMusic('explore');
}

function applyQuality() {
  const flight=G.mode==='orbit';
  G.renderBudget.select(flight?'orbit':'surface');
  G.sky.applyQuality?.();
  G.renderBudget.reset();
  idleAt=0;
  if (flight) {
    // Flight has its own render targets on this canvas. Give back the
    // surface MSAA, depth, bloom and AO allocations until we land again.
    if (G.post.beauty.width !== 1 || G.post.beauty.height !== 1) G.post.setSize(1, 1);
    G.orbit?.applyQuality?.();
    return;
  }
  G.renderer.toneMappingExposure=1.18;
  const { sun } = G.sky;
  sun.castShadow = G.renderTier === 'high';
  if (!sun.castShadow && sun.shadow.map) {
    sun.shadow.dispose();
    sun.shadow.map = sun.shadow.mapPass = null;
  }
  resize();
}
function resize() {
  if (G.mode === 'orbit') return;
  const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);
  const {width,height}=fitSurfaceOutput(G,w,h,devicePixelRatio);
  G.camera.aspect=w/h;
  G.camera.updateProjectionMatrix();
  G.post.setSize(width,height);
  G.particles.setScale(height);
  idleAt=0;
}
function tune(now,scene,playing,fallbackOnly=false) {
  const budget=G.renderBudget;
  if(budget.select(scene))applyQuality();
  if(!playing || document.hidden || G.filmMode){budget.reset();return;}
  if(budget.frame(now,G.settings.quality==='auto',fallbackOnly))applyQuality();
}
function idleFrame(now,hz,dt) {
  if(idleAt && now-idleAt<1000/hz-.5){
    G.audio.update(dt);
    G.input.endFrame();
    return true;
  }
  idleStep=idleAt?Math.min(.1,(now-idleAt)/1000):dt;
  idleAt=now;
  return false;
}

// music
let moodT = 0;
function updateMusic(dt) {
  moodT -= dt; if (moodT > 0) return; moodT = 1.5;
  const A = G.audio;
  if (G.mode === 'title') return A.setMusic('title');
  if (G.mode === 'ending' || G.mode === 'cinematic') return;
  const boss = G.entities.aliens.some((a) => a.kind === 'queen' && a.hp > 0);
  let mood = 'explore';
  if (boss) mood = 'boss';
  else if (G.events.danger || G.events.siege) mood = 'danger';
  else if (G.sky.night > 0.6) mood = 'night';
  else if (has('ch4')) mood = 'city';
  else if (has('ch3')) mood = 'terraform';
  A.setMusic(mood);
  A.setAmbience({ wind: has('breathable') ? 0.25 : 0.5, storm: G.env.storm, rain: G.env.rain, alarm: G.player.o2 < G.player.maxO2 * 0.2 && !G.player.dead ? 1 : 0 });
}

// loop
let last=performance.now(),idleAt=0,idleStep=0;
const focus = new THREE.Vector3();
const groundPlane = new THREE.Vector3();
function placeTerrain(x, z) {
  const { chunks, camera: cam } = G;
  const flight = G.cine.cur;
  if (chunks.stream && flight?.kind === 'intro' && flight.t < 7.4 && !G.photoCam) {
    // The coarse horizon starts 50 m away. It covers the entire visible
    // ground if even the highest terrain inside that radius is below frame.
    const n = groundPlane.set(0, cam.projectionMatrix.elements[5], -1).applyQuaternion(cam.quaternion);
    // Maximise r*slope - k*r² on [0,50] for the curved terrain.
    const slope = Math.hypot(n.x, n.z) / n.y;
    const k = curveU.uCurve.value;
    const r = Math.min(50, slope / (2 * k));
    if (n.y > 0 && cam.position.y - H > r * (slope - k * r)) {
      // Prime the pad for a skip before warming the approach from +X.
      const ax = Math.min(x, flight.wreck.cx + (flight.t < 2.5 ? 0 : 3 * CS));
      const az = flight.wreck.cz;
      // Spend the immediate handoff frame drawing the new sky and ship.
      // The first tick can prepare the invisible pad once that frame exists.
      const survey = G.flight?.mission === 'survey';
      if (!survey || flight.t > 0) {
        chunks.flush(ax, az, flight.t < .85 ? 1 : 4);
        chunks.stream.tick(ax, az);
      }
      chunks.horizon.update(x, z);
      for (const c of chunks.stream.live) c.group.visible = false;
      return survey ? flight.t : Infinity;
    }
  }
  chunks.flush(x, z, 4, 1);
  chunks.place(x, z);
  return Infinity;
}

function loop(now, immediate=false) {
  if(!immediate)requestAnimationFrame(loop);
  if (!loading.waiting) return frame(now, immediate);
  try { frame(now, immediate); }
  catch (error) { failLoading(error); }
}

function frame(now, immediate) {
  const rdt = immediate ? 0 : Math.max(0, Math.min(0.05, (now - last) / 1000 || 0.016)); last = now;
  if (G.mode === 'loading' || G.testDeck.paused || (document.hidden && G.mode!=='orbit')) {
    if (G.mode === 'orbit') G.orbit.suspend();
    G.renderBudget.reset(); G.input.endFrame(); return;
  }
  if (G.mode === 'title' || G.cine.cur?.kind==='orbit') {
    const title=G.mode==='title';
    tune(now, 'surface', title && !G.menu && !immediate,true);
    if(title && idleFrame(now,G.menu?12:30,rdt))return;
    curveU.uCurve.value=0;
    const sceneDt=title?idleStep:rdt;
    updateMusic(sceneDt);
    G.post.render(sceneDt);
    loading.finish();
    G.audio.update(rdt); G.input.endFrame();
    return;
  }
  if (G.mode === 'orbit') {
    const game=G.orbit.game;
    tune(now,'orbit',game?.viewsReady && game.state==='run' && !game.impact);
    const drawn =
      G.orbit.loop(now);
    if (drawn && game?.viewsReady && game.mission==='survey' && G.mode==='orbit') {
      prepareEntry(G, game, Expedition);
      if (G.worldFromSave && game.impact) prepareLanding(game);
    }
    // A direct hangar reload can still be fetching its model. Leave the
    // hangar's own error dialog and retry controls accessible on failure.
    if (drawn || (loading.waiting && document.getElementById('orbit')?.shadowRoot?.querySelector('#dialog[open]'))) loading.finish();
    G.audio.update(rdt); G.input.endFrame();
    return;
  }
  if (G.mode === 'landing' || G.mode==='dead') return;
  if(G.mode==='play' && G.menu!=='pause' && G.menu!=='settings' && !document.hidden) G.stats.playTime+=rdt;
  const paused = G.paused || (G.menu && G.mode === 'play');
  const landing = G.mode==='cinematic' && G.cine.cur?.kind==='intro';
  tune(now,'surface',(G.mode==='play' || landing) && !paused && !immediate,landing);
  if(paused && !immediate && idleFrame(now,12,rdt))return;
  if(!paused)idleAt=0;
  const dt = paused ? 0 : rdt;
  G.input.edgeTurn(rdt);
  const cam = G.camera;
  if (G.mode === 'play' && !paused) { G.t += dt; G.dayTime = (G.dayTime + dt / DAY_LENGTH) % 1; }
  terrainU.uTime.value += rdt;
  const rain = G.mode === 'play' ? G.env.rain || 0 : 0;
  const bed = terrainU.uSoilRain;
  if (G.mode !== 'play' || (rain === 0 && bed.value < .001)) bed.value = 0;
  else bed.value += (rain - bed.value) * Math.min(1, rdt * (rain > bed.value ? .9 : .12));
  // simulation
  if (G.mode === 'play') {
    G.expedition?.update(dt);
    G.player.update(dt);
    G.testDeck?.limit?.();
    if(G.mode==='dead') return;
    G.buildings.update(dt);
    G.entities.update(dt);
    G.events.update(dt);
    G.play.update(dt);
    G.critters.update(dt);
    if(!G.rally){G.progress.update(dt);G.happen.update(dt);G.fate.update(dt);}
    G.rigid.update(dt);
    G.terraform.update(dt);
    G.wildlife.update(dt);
    if(G.mode==='play' && dt>0) {
      G.quests.update(dt);
      G.cine.updateHelmet(dt);
    }
    focus.copy(G.player.p);
  } else if (G.mode === 'cinematic' || G.mode === 'ending') {
    if(!G.cine.cur?.holdPilot)G.player.update(rdt);
    G.buildings.update(rdt);
    if (G.mode === 'cinematic') G.entities.update(0);
    G.cine.update(rdt);
    if(G.mode==='orbit'||G.mode==='landing')return;
    G.rigid.update(rdt);
    G.fate.outro(rdt);
    focus.set(G.mode === 'ending' ? G.player.p.x : cam.position.x, G.player.p.y, G.mode === 'ending' ? G.player.p.z : cam.position.z);
    if (G.cine.cur && G.cine.cur.kind === 'helmet') focus.copy(G.player.p);
  }
  updateSurvey(dt);
  updateAtlas(dt);
  const hand=G.walkCamera;
  if(hand&&G.mode==='play'){
    hand.time+=rdt;
    const k=1-THREE.MathUtils.smoothstep(hand.time,0,.72);
    cam.position.lerp(hand.pos,k);
    cam.quaternion.slerp(hand.rot,k);
    if(k===0||G.input.locked)G.walkCamera=null;
  }
  const camp = G.testSettlement;
  if (camp?.shot && !camp.shot(dt)) camp.shot = null;
  // photo camera (journey captures): a fixed aerial view while the world keeps simulating
  if (G.photoCam) { cam.position.copy(G.photoCam.pos); cam.lookAt(G.photoCam.look); cam.updateMatrixWorld(); focus.copy(G.photoCam.look); }
  // world presentation
  G.sky.update(rdt, G.t + now / 1000, G.dayTime, cam, focus, G.env);
  outpostLight.update(G.buildings.list, cam.position, G.sky.night);
  G.sky.updateEnv(G.renderer, rdt);
  G.water.update(dt, now / 1000, cam, G.sky);
  G.particles.update(rdt);
  G.fx.update(rdt);
  G.debris.update(rdt);
  // A skip, photo view or visible surface always gets a complete update.
  const hiddenTime = placeTerrain(focus.x, focus.z);
  G.player.model.syncSuit();
  G.scatter.update(rdt, hiddenTime === 0 ? 0 : hiddenTime < 1.25 ? 6 : Infinity);
  if (hiddenTime >= .2) G.skid.update();
  if (hiddenTime >= .1) G.chunks.seatScrap(G.scatter);
  G.utilityLinks.update();
  updateMusic(rdt);
  G.audio.update(rdt);
  // post
  const P = G.post.u;
  // Tint the view at the camera waterline. Air consumption follows the
  // astronaut's intake independently in all three camera modes.
  const waterAtLens = waterDepth(cam.position.y, G.water.level);
  P.uUnder.value = THREE.MathUtils.smoothstep(waterAtLens, -.06, .15);
  P.uSat.value = lerp(1.12, 1.22, G.env.terra || 0);
  if(G.mode==='play' && P.uFade.value>0)P.uFade.value=Math.max(0,P.uFade.value-rdt*2.6);
  if (G.mode !== 'cinematic') P.uFlash.value = Math.max(0, P.uFlash.value - rdt * 1.6);
  if (G.mode === 'play' && G.post.u.uLetter.value > 0 && !G.cine.cur) P.uLetter.value = Math.max(0, P.uLetter.value - rdt * 2);
  G.ui.update(rdt);
  if (G.filmMode) G.testDeck.renderFilm(rdt);
  else G.post.render(rdt);
  if(G.cine.cur?.atHandoff)G.cine.capturePadFrame(G.renderer.domElement);
  if (G.mode==='cinematic') releaseEntry(G.scene);
  loading.finish();
  G.input.endFrame();
}

boot().catch(error => loading.fail(error));
window.G = G;
