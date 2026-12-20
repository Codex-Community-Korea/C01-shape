// Cinematics: the crash intro, the helmet-off moment and the launch ending with the planet seen from space.
import * as THREE from 'three';
import { G, flag, has } from '../core/state.js';
import { W, CURVE, clamp, lerp, near, rand, smooth } from '../core/constants.js';
import { studyOn } from '../study.js';
import { firstBreathExpression } from '../render/pilot-portrait.js';
import { curveU } from '../render/curve.js';
import { callsign } from './recovery.js';
import { titleView } from '../render/title.js';
import { cut } from '../cuts.js';
import { flightLog } from '../orbit/orbit-pass.js';
import { homecoming } from '../orbit/homecoming.js';
import { collides, sweepCamera } from './physics.js';
import { Departure } from './departure.js';
import { Descent } from './descent.js';
import { blockColor } from '../render/atlas.js';
import { BLOCKS } from '../data/blocks.js';

const pendingBreath = 'first_breath_pending';
const ease = THREE.MathUtils.smoothstep;

function breathe() {
  G.flags.delete(pendingBreath);
  G.player.helmetPopped = true;
  const { helmet, face } = G.player.model.parts;
  helmet.visible = false;
  face.visible = true;
}

// Frame a shoulder-height portrait from the open side of the suit. A tunnel
// can leave no room to lift the helmet or place a lens. Keep control there.
function portrait(p) {
  const at = p.model.group.position.clone();
  if (collides(G.world, at.x, at.y + 1.8, at.z, .32, .4)) return;
  at.y += 1.55;
  let best;
  for (const offset of [.52, -.52, 0, 1, -1]) {
    const yaw = p.bodyYaw + offset;
    const dir = new THREE.Vector3(Math.sin(yaw), -.045, Math.cos(yaw)).normalize();
    const room = sweepCamera(G.world, at, dir, 3);
    if (room > (best?.room ?? 1.15)) best = { at, dir, room, side:Math.sign(offset) };
    if (room === 3) break;
  }
  return best;
}

// Both campaigns frame the same pilot on solid ground, even in first person.
class FirstBreath {
  constructor(shot) {
    this.kind = 'helmet';
    this.t = 0;
    this.endTime = 6.5;
    this.holdPilot = true;
    this.shot = shot;
    const { player:p, camera:cam } = G;
    this.view = { pos:cam.position.clone(), rot:cam.quaternion.clone(), fov:cam.fov };
    this.headY = p.model.parts.head.position.y;
    this.lamp = p.lamp.intensity;
    this.fill = { pos:p.fill.position.clone(), intensity:p.fill.intensity };
    const { group, parts } = p.model;
    this.visible = [group, p.drone.group, p.outline, p.carried.mesh, parts.drill, parts.blaster]
      .map(obj => [obj, obj.visible]);
    G.ui.hud(false);
    G.ui.cineEl.classList.add('departure');
    G.ui.cineText('테라포밍 완료', '루미　/　선장님, 헬멧을 벗어도 돼요.');
  }

  pose(dt) {
    const { t } = this, { model } = G.player;
    const { torso, head, helmet, face } = model.parts;
    const reach = ease(t, .48, 1.42);
    const lift = ease(t, 1.52, 2.14);
    const lower = ease(t, 2.12, 3.57);
    const inhale = ease(t, 3.23, 4.38) - ease(t, 4.38, 5.97);
    model.anim(dt, { t:G.t+t, grounded:true, lamp:G.sky.night > .3 && !lift });
    torso.position.y += .019 * inhale;
    torso.rotation.set(.06 * reach - .115 * inhale, 0, 0);
    head.position.y = this.headY - .056 * lift + .032 * lower;
    head.rotation.set(.19 * lift - .07 * lower - .34 * inhale, -.12 * inhale, 0);
    face.visible = lift > 0;

    // Solve both gloves to the locking tabs. Lift clear of the crown before
    // swinging forward, then cradle the shell at chest height during the breath.
    const arc = 2.03 * lower;
    const radius = .249 + .314 * lift - .13 * lower;
    const elbow = -Math.acos((radius*radius - .277**2 - .295**2) / (2*.277*.295));
    const shoulder = arc - Math.PI - Math.atan2(.295*Math.sin(elbow), .277+.295*Math.cos(elbow));
    for (const { arm, forearm, side } of model.joints.arms) {
      arm.rotation.set(lerp(.07, shoulder, reach), 0, side*.12*(1-reach));
      forearm.rotation.x = lerp(-.21, elbow, reach);
    }
    const tilt = .38 * lower;
    helmet.rotation.x = tilt;
    helmet.position.set(0, .425 + radius*Math.cos(arc) - .12*Math.cos(tilt),
      radius*Math.sin(arc) - .12*Math.sin(tilt));
  }

  update(dt) {
    const { t, shot, view } = this;
    const { camera:cam, player:p, post:{ u } } = G;
    const { group, parts } = p.model;
    // Cut under a brief fade. Never orbit through a wall or the pilot's head.
    u.uLetter.value = ease(t, 0, .48) - ease(t, 6.02, 6.5);
    u.uFade.value = ease(t, 0, .2) - ease(t, .2, .54) + ease(t, 5.9, 6.2) - ease(t, 6.2, 6.5);
    if (t < .2) return;
    if (t >= 3.18 && t < 5.54) {
      this.expression ??= firstBreathExpression(parts.face);
      // One slow blink as the chest rises. Pass through the resting
      // expression at 4.4 s, then lift the corners on the exhale.
      const blink = ease(t, 3.45, 3.64) - ease(t, 4.02, 4.33);
      const smile = 2 * ease(t, 3.8, 5) - ease(t, 3.18, 3.55) - ease(t, 5, 5.54);
      this.expression?.pose(blink, .6 * smile);
    } else if (this.expression) {
      this.expression.restore();
      this.expression = null;
    }
    if (t >= 6.2) {
      if (!this.restored) {
        this.restored = true;
        parts.head.position.y = this.headY;
        parts.head.add(parts.helmet);
        parts.helmet.position.set(0, 0, 0);
        parts.helmet.rotation.x = 0;
        for (const [obj, visible] of this.visible) obj.visible = visible;
        p.model.anim(.4, { t:G.t, grounded:true, aimPitch:p.pitch, helmetOff:true,
          tool:G.inv.selected(), carrying:p.carried.mesh.visible, lamp:G.sky.night > .3 });
        breathe();
        p.lamp.intensity = this.lamp;
        p.fill.position.copy(this.fill.pos);
        p.fill.intensity = this.fill.intensity;
        cam.position.copy(view.pos);
        cam.quaternion.copy(view.rot);
        cam.fov = view.fov;
        cam.updateProjectionMatrix();
        G.ui.cineText(null);
        G.ui.cineEl.classList.add('hidden');
        G.ui.cineEl.classList.remove('departure');
      }
      if (t < this.endTime) return;
      G.mode = 'play';
      G.ui.hud(true);
      return true;
    }
    if (!this.ready) {
      this.ready = true;
      for (const [obj] of this.visible) obj.visible = obj === group;
      parts.torso.add(parts.helmet);
      p.lamp.intensity = 0;
      p.fill.position.copy(shot.at).addScaledVector(shot.dir, .94);
      p.fill.position.y += .51;
      p.fill.intensity = 1.3 + G.sky.night * 2.1;
    }
    this.pose(dt);
    if (!this.popped && t >= 1.52) {
      this.popped = p.helmetPopped = true;
      G.flags.delete(pendingBreath);
      const seal = parts.head.getWorldPosition(new THREE.Vector3());
      G.fx.burst(seal.x, seal.y, seal.z, { n:12, speed:.34, life:.6, spread:.08,
        size:.036, size1:.16, color:[.8,.91,1], alpha:.17, gravity:-.24, up:true });
      G.audio.play('whoosh', { volume:.24, pitch:1.35 });
    }
    if (!this.caption && t > 3.08) {
      this.caption = true;
      G.ui.cineText('첫 숨');
      G.audio.play('heal', { volume:.52, pitch:.85 });
    }
    const close = ease(t, 2.02, 3.91), pull = ease(t, 4.32, 6.2);
    const halfHeight = .74 - .29 * close + .55 * pull;
    const distance = Math.min(shot.room, halfHeight * 3);
    cam.position.copy(shot.at).addScaledVector(shot.dir, distance);
    const lead = shot.side * (.04 + .09 * close);
    cam.lookAt(shot.at.x - shot.dir.z * lead, shot.at.y + .09 - .12 * pull, shot.at.z + shot.dir.x * lead);
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfHeight / distance));
    cam.updateProjectionMatrix();
  }
}

export class Cine {
  constructor(scene) { this.scene = scene; this.cur = null; }
  get active() { return !!this.cur; }

  intro(onDone,report=G.flight,repeat=false) {
    G.mode='cinematic';
    this.cur=new Descent(this.scene,onDone,report,repeat);
  }
  departure(kind,onDone){
    G.ui.closeAll(false);G.ui.hud(false);
    G.mode='cinematic';G.input.unlock();
    this.cur=new Departure(this.scene,kind,onDone);
  }
  skip() {
    const c=this.cur;
    if(c?.kind==='orbit')G.cover?.skip?.();
    if(c?.endTime){
      c.t=c.endTime;
      if(c.kind==='intro')c.skipped=true;
    }
    if(c?.kind==='ending' && c.t>4)c.t=Math.max(c.t,22);
  }

  helmetOff() {
    // Advance on simulation time. Keep the seal closed in water and let
    // the player park the rover rather than ejecting them over a lake.
    flag(pendingBreath);
    this.helmetDelay = 3.5;
  }
  updateHelmet(dt) {
    if (G.mode !== 'play' || !dt || this.cur || G.rally?.flying || G.paused || G.menu ||
        G.quests?.waiting || !has(pendingBreath)) return;
    // A save during a drive or flight carries the pending cue. Older
    // breathable saves have already taken the helmet off and never replay.
    const p = G.player;
    if (this.helmetDelay == null) {
      p.helmetPopped = false;
      p.model.parts.helmet.visible = true;
      p.model.parts.face.visible = false;
      this.helmetOff();
    }
    this.helmetDelay = Math.max(0,this.helmetDelay-dt);
    if (this.helmetDelay > 0 || p.swimming || G.expedition?.riding || p.dead || !p.body.grounded ||
        p.hidden || p.submerged || p.jetting || p.speed > .5 || Math.abs(p.squash) > .01 || G.events.danger ||
        G.buildings.ghost || G.input.mouse.left || G.input.mouse.right) return;
    this.helmetDelay = null;
    const shot = portrait(p);
    if (!shot || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      breathe();
      G.ui.toast('첫 숨 · 이제 화성에서 숨 쉴 수 있어요.', 'ok');
      return;
    }
    G.mode = 'cinematic';
    this.cur = new FirstBreath(shot);
  }

  ending() {
    // Mid-flight saves are blocked. Keep the last serviced pad until victory.
    if (!G.testMode && !G.noSave && !G.save.save()) G.ui.toast('발사 전 진행 기록을 저장하지 못했어요.', 'warn');
    flag('launched');
    const pad = G.buildings.get('launchpad');
    G.mode = 'ending'; G.menu = null; G.input.unlock();
    G.ui.closeAll(); G.ui.hud(false);
    G.player.hidden = true;
    const rocket = pad.rocket.group;
    const parked = rocket.position.clone();
    const view = { position: G.camera.position.clone(), rotation: G.camera.quaternion.clone() };
    const wp = new THREE.Vector3(); rocket.getWorldPosition(wp);
    pad.model.group.remove(rocket); this.scene.add(rocket); rocket.position.copy(wp);
    this.cur = { kind: 'ending', t: 0, pad, rocket, parked, view, base: wp.clone(), y: wp.y, vy: 0, planet: null };
    G.audio.setMusic('finale');
    G.ui.cineText(callsign() + '　/　발사', '스타 코어 신호 송출 · 지구 귀환 항로 확보', 0);
    this.launchLoop = G.audio.loop('rocket', { volume: 0 });
  }

  returnStages(c) {
    this.launchLoop?.stop(.2);
    this.launchLoop = null;
    G.ui.cineText(null);
    G.startStage({
      stage: 1, shipIndex: G.recovery?.ix ?? G.flight?.shipIndex ?? 0, test: false,
      onFinish: result => {
        if (result?.win) {
          c.returned = true;
          G.fate.markSeen('escape');
          G.stats.playTime += result.time;
          G.events.clearAll?.();
          G.entities.clearAliens();
          G.mode = 'ending';
          return;
        }
        // No completion or save deletion when the pilot leaves mid-flight.
        this.cur = null;
        c.pad.model.group.add(c.rocket);
        c.rocket.position.copy(c.parked);
        G.flags.delete('launched');
        G.camera.position.copy(c.view.position);
        G.camera.quaternion.copy(c.view.rotation);
        curveU.uCurve.value = CURVE;
        G.post.u.uFade.value = G.post.u.uSpeed.value = 0;
        G.mode = 'play';
        G.player.hidden = false;
        G.audio.setMusic('explore');
        G.ui.hud(true);
        G.ui.openBuilding(c.pad);
      },
    });
  }

  orbitFinish(report){
    G.mode='ending';G.player.hidden=true;
    this.cur={kind:'orbit',t:0};
    G.recovery.damage.restore({hull:true,shield:true,engines:true},true);
    G.cover=cut(10)&&report?.previousRecord===null
      ? homecoming(G.recovery,G.orbit.studioLight(),G.ui.root,report)
      : titleView(G.recovery,G.orbit.studioLight(),true);
    G.ui.ending('escape');
    if(cut(10))flightLog(G.ui.root,G.rally,report);
  }
  returnToSite(){
    G.cover.dispose();G.cover=null;
    curveU.uCurve.value=CURVE;
    G.recovery.damage.restore({},true);
    this.cur=null;
    G.mode='play';G.player.hidden=false;
    G.ui.hud(true);G.audio.setMusic('explore');G.ui.openRally();
  }

  buildPlanet() {
    const cw = 384, ch = 192;
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d'); const img = ctx.createImageData(cw, ch);
    const wl = G.water.level;
    for (let v = 0; v < ch; v++) for (let u = 0; u < cw; u++) {
      const x = Math.floor((u / cw) * W), z = Math.floor((v / ch) * W);
      const y = G.world.groundY(x, z); const id = G.world.get(x, y, z);
      let c = BLOCKS[id] && BLOCKS[id].tex ? blockColor(id, 0) : [0.6, 0.3, 0.2];
      const shade = 0.75 + (y - 30) / 60;
      c = [c[0] * shade, c[1] * shade, c[2] * shade];
      if (y < wl) c = [0.08, 0.32, 0.52];
      const i = (v * cw + u) * 4; img.data[i] = Math.min(255, c[0] * 255); img.data[i + 1] = Math.min(255, c[1] * 255); img.data[i + 2] = Math.min(255, c[2] * 255); img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // upscale with a soft blur (tiled sideways so the seam stays continuous), then add fine grain:
    // the block map reads as continents and coastlines instead of pixels
    const big = document.createElement('canvas'); big.width = 1536; big.height = 768;
    const b = big.getContext('2d'); b.imageSmoothingEnabled = true; b.imageSmoothingQuality = 'high';
    b.filter = 'blur(5px)';
    for (const ox of [-1536, 0, 1536]) b.drawImage(cv, ox, 0, 1536, 768);
    b.filter = 'none';
    const d = b.getImageData(0, 0, 1536, 768), px = d.data;
    for (let i = 0; i < px.length; i += 4) {
      const n = 1 + (Math.random() - 0.5) * 0.12 + Math.sin(i * 0.000731) * 0.03;
      px[i] = Math.min(255, px[i] * n); px[i + 1] = Math.min(255, px[i + 1] * n); px[i + 2] = Math.min(255, px[i + 2] * n);
    }
    b.putImageData(d, 0, 0);
    const tex = new THREE.CanvasTexture(big); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const g = new THREE.Group();
    const planet = new THREE.Mesh(new THREE.SphereGeometry(30, 64, 48), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    g.add(planet);
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(31.6, 64, 48), new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Color(0.35, 0.75, 1.0) } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix*viewMatrix*wp; }',
      fragmentShader: 'uniform vec3 uC; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(max(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0), 3.0); gl_FragColor = vec4(uC * f * 2.0, f); }',
    }));
    g.add(atmo);
    const light = new THREE.DirectionalLight(0xffffff, 3); light.position.set(-60, 30, 40); g.add(light);
    return { g, planet };
  }

  update(dt) {
    const c = this.cur; if (!c) return;
    c.t += dt;
    const cam = G.camera, P = G.post.u;
    if (c.kind === 'intro' || c instanceof Departure || c instanceof FirstBreath) {
      if(c.update(dt)){
        this.cur=null;
        c.onDone?.();
      }
      return;
    }
    if (c.kind === 'ending') {
      const t = c.t; const r = c.rocket;
      const fire = clamp(t / 3, 0, 1);
      if (this.launchLoop) this.launchLoop.setVolume(Math.min(1, t / 3) * (t > 26 ? Math.max(0, 1 - (t - 26) / 3) : 1));
      if (t < 4.2) {
        const n = 3 - Math.floor(t * 0.75);
        if (c.count !== n && n >= 1) { c.count = n; G.ui.bigCount(n); G.audio.play('ui_click'); }
      } else if (!c.lift) { c.lift = 1; G.ui.cineText(null); G.ui.bigCount('발사!'); G.audio.play('rocket_launch', { volume: 1 }); G.fx.shake = 1.2; }
      if (t > 4.2) { c.vy += dt * (4 + (t - 4.2) * 6); c.y += c.vy * dt; }
      G.post.u.uSpeed.value = t > 4.2 && t < 14 ? Math.min(0.8, c.vy / 60) : Math.max(0, G.post.u.uSpeed.value - dt);
      r.position.y = c.y;
      if (c.pad.rocket.update) c.pad.rocket.update(dt, { t: G.t, dt, fire: t > 1 ? 1 : fire, launchTime:t });
      const ex = r.position.x, ez = r.position.z;
      const nflame = t > 4.2 ? 10 : Math.floor(fire * 4);
      for (let k = 0; k < nflame; k++) G.particles.emit({ x: ex + rand(-0.8, 0.8), y: c.y + rand(-0.5, 0.5), z: ez + rand(-0.8, 0.8), vx: rand(-2, 2), vy: -18 + rand(-4, 4), vz: rand(-2, 2), life: 0.7, size: 2.4, size1: 0.6, color: [2.4, 3.4, 5], color1: [0.3, 0.7, 2.6], drag: 1.5 });
      if (t < 8) for (let k = 0; k < 2 * fire; k++) { const a = rand(0, Math.PI * 2); G.particles.emit({ x: ex + Math.cos(a) * 2, y: c.base.y + 0.5, z: ez + Math.sin(a) * 2, vx: Math.cos(a) * rand(8, 14), vy: rand(0.5, 2), vz: Math.sin(a) * rand(8, 14), life: 3, size: 1.5, size1: 4.2, color: [0.66, 0.48, 0.35], drag: 1, additive: false, alpha: 0.22 }); }
      G.fx.flash(ex, c.y - 2, ez, 0xffb060, 80 * fire, 60, 0.1);
      // camera
      if (t < 4.2) { cam.position.set(ex + 15, c.base.y + 5, ez + 15); cam.lookAt(ex, c.base.y + 5, ez); }
      else if (t < 13) {
        const k = smooth(clamp((t - 4.2) / 8.8, 0, 1));
        cam.position.set(ex + lerp(18, 40, k), c.base.y + lerp(6, 60, k) + Math.max(0, c.y - c.base.y) * 0.55, ez + lerp(18, 40, k));
        cam.lookAt(ex, c.y + 4, ez);
        curveU.uCurve.value = lerp(CURVE, 0.02, k);
      } else if (t < 21) {
        const k = smooth(clamp((t - 13) / 8, 0, 1));
        curveU.uCurve.value = lerp(0.02, 0.06, k);
        cam.position.set(ex + 40, c.base.y + lerp(60, 300, k), ez + 40 + k * 60);
        cam.lookAt(ex, c.base.y - k * 40, ez);
        P.uFade.value = clamp((t - 19.5) / 1.5, 0, 1);
      } else {
        if (!c.returned) return this.returnStages(c);
        if (!c.planet) {
          c.planet = this.buildPlanet();
          G.chunks.root.visible = false; G.water.mesh.visible = false;
          for (const b of G.buildings.list) b.model.group.visible = false;
          r.visible = false;
          c.planet.g.position.set(cam.position.x, cam.position.y, cam.position.z - 110);
          this.scene.add(c.planet.g);
          this.trail = [];
          G.ui.ending(); G.ui.cineText(null); G.env.aurora = 0;
        }
        P.uFade.value = Math.max(0, 1 - (t - 21) / 2);
        const pg = c.planet.g; pg.rotation.y += dt * 0.05; G.env.aurora = 0;
        cam.lookAt(pg.position.x, pg.position.y - 26, pg.position.z);
        // the escape ship: a bright point leaving the planet
        const k = (t - 21) * 6;
        const sp = new THREE.Vector3(pg.position.x + 10 + k, pg.position.y + 34 + k * 0.6, pg.position.z + 8 + k * 0.4);
        G.particles.emit({ x: sp.x, y: sp.y, z: sp.z, life: 2.5, size: 2.6, size1: 0.2, color: [3, 2.4, 1.6], color1: [0.5, 0.8, 2] });
        G.chunks.root.visible = false;
      }
      if (studyOn() && t < 8) {
        // Keep both the launch deck and gantry in the frame through ignition.
        // Follow the midpoint of the gap until handing off to the chase shot.
        const rise = Math.max(0, c.y - c.base.y);
        const handoff = smooth(clamp((t - 6.35) / 1.65, 0, 1));
        const dx = 10 + .18*rise, dz = 21 + .5*rise;
        const drop = (dx*dx + dz*dz) * curveU.uCurve.value;
        cam.position.set(lerp(ex+dx, cam.position.x, handoff),
          lerp(c.base.y + 8.5 + .2*rise, cam.position.y, handoff),
          lerp(ez+dz, cam.position.z, handoff));
        cam.lookAt(ex, lerp(c.base.y + 6.3 + .5*rise - drop, c.y + 4, handoff), ez);
      }
    }
  }
}
