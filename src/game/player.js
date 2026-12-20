import { cargoDavit } from '../render/chapter-cargo.js';
import { ChapterVista } from './chapter-vista.js';
// The astronaut: movement, camera, mining, building blocks, shooting, survival stats, LUMI drone.
import * as THREE from 'three';
import { G, has } from '../core/state.js';
import { REACH, clamp, damp, wdelta, near, rand } from '../core/constants.js';
import { BLOCKS, B } from '../data/blocks.js';
import { ITEMS } from '../data/content.js';
import { repairReserveWarning } from './placement-cost.js';
import { TERRAIN } from '../world/smooth.js';
import { foldBoard, rideBoard } from './water-board.js';
import { poseBoard } from '../render/water-board.js';
import { fieldAt } from './regions.js';
import { moveSuit } from './movement.js';
import { EYE_HEIGHT, waterDepth, underWater, isSwimming, suitAir } from './immersion.js';
import { collides, support, sweepCamera, cameraPlane } from './physics.js';
import { traceStructure } from './contact-grid.js';
import { shotCover, jellyHit } from './entities.js';
import { groundContact } from './ground-contact.js';
import { createAstronaut, createDrone, glowSprite } from '../render/characters.js';
import { contactShadow } from '../render/contact-shadow.js';
import { curveObject, curveU } from '../render/curve.js';
import { bakeModel } from '../render/bake.js';
import { treeAt, isLeaf } from '../world/trees.js';
import { blockColor } from '../render/atlas.js';
import { terrainU } from '../render/terrainmat.js';
import { SITES } from '../world/worldgen.js';
import { cut } from '../cuts.js';
import { CarriedItem } from '../render/carried-item.js';
import { DrillContact } from '../render/drill-contact.js';
import { lumiDanger, lumiGuidePin } from './survey.js';

const smoothStep=t=>THREE.MathUtils.smoothstep(t,0,1);
const HW = 0.3, HH = 1.8;
const SUFFOCATION = 7, STORM_DRAIN = 1.5;

// Check a real floor and full suit clearance, including the parked rover.
function clearSpawnNear(cx,cz,baseY,prefer){
  let fallback;
  for(let r=0;r<=7;r++)for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
    if(Math.max(Math.abs(i),Math.abs(j))!==r)continue;
    const x=Math.floor(cx+i)+.5,z=Math.floor(cz+j)+.5,y=G.world.floorY(x,z)+1;
    if(G.world.get(Math.floor(x),y-1,Math.floor(z))===B.BARRIER || y<(G.water?.level??-Infinity) || Math.abs(y-baseY)>3 ||
       !Number.isFinite(support(G.world,x,y,z,HW)) || collides(G.world,x,y,z,HW,HH)) continue;
    const spot={x,y,z};
    if(!prefer || prefer(spot))return spot;
    fallback??=spot;
  }
  return fallback;
}

export class Player {
  constructor(scene) {
    this.p = new THREE.Vector3(SITES.crash.x + 6, 40, SITES.crash.z + 5);
    this.v = new THREE.Vector3();
    this.body = { p: this.p, v: this.v, hw: HW, h: HH, grounded: false, step: true };
    this.yaw = Math.PI * 0.75; this.pitch = -0.15; this.bodyYaw = this.yaw;
    this.hp = 100; this.maxHp = 100; this.o2 = 100; this.maxO2 = 100; this.jet = 100; this.maxJet = 100;
    this.inLS = false; this.dead = false; this.iframes = 0; this.camMode = 0; this.camDist = 5.2;
    this.mine = { key: null, prog: 0, x: 0, y: 0, z: 0, tick: 0 };
    this.shootCd = 0; this.stepT = 0; this.jumpT = 0; this.jetting = false; this.target = null; this.lookBuilding = null;
    this.camPos = new THREE.Vector3(); this.pivotY = this.p.y;
    this.speed = 0; this.aimFace = 0;
    // model
    this.model = createAstronaut({ scarf: true, batchShell: true });
    bakeModel(this.model.group, this.model.parts, 'player', this.model.anim);
    this.carried = new CarriedItem(this.model, G.atlas);
    this.shadow=contactShadow(1.12,.85,.57);
    this.model.group.add(this.shadow);
    curveObject(this.model.group); scene.add(this.model.group);
    this.drone = createDrone(); curveObject(this.drone.group); scene.add(this.drone.group);
    this.dronePos = this.p.clone().add(new THREE.Vector3(-1, 2.4, 0));
    // headlamp
    this.lamp = new THREE.SpotLight(0xdff6ff, 0, 34, 0.62, 0.5, 1.2);
    this.fill = new THREE.PointLight(0xffe2c4, 0, 11, 1.4); scene.add(this.fill);
    scene.add(this.lamp, this.lamp.target);
    // Draw the logical voxel even where the smoothed rock face cuts through it.
    // Only a reachable, unobstructed raycast can activate the selection.
    this.precise=false;
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)), new THREE.LineBasicMaterial({ color:0xffebbd, transparent:true, opacity:.92, depthTest:false, depthWrite:false, toneMapped:false }));
    this.outline.renderOrder=15;
    this.face=new THREE.Mesh(new THREE.PlaneGeometry(1,1),
      new THREE.MeshBasicMaterial({color:0xffc580,transparent:true,opacity:.18,depthTest:false,depthWrite:false,side:THREE.DoubleSide}));
    this.face.renderOrder=14;this.outline.add(this.face);
    curveObject(this.outline); this.outline.visible = false; scene.add(this.outline);
    if(cut(3))this.contactFX=new DrillContact(scene,this.face);
    this.jetGlow = glowSprite('#8fe8ff', 1.6); this.jetGlow.visible = false; scene.add(this.jetGlow);
    this.drillLoop = null; this.jetLoop = null;
  }

  get eye() { return new THREE.Vector3(this.p.x, this.p.y + EYE_HEIGHT, this.p.z); }
  forward() { const cp = Math.cos(this.pitch); return new THREE.Vector3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); }

  spawnAt(x, y, z) {
    if (this.boarding) foldBoard(this);
    this.p.set(x, y, z); this.v.set(0, 0, 0); this.pivotY = y;
    this.body.grounded=false;
    this.coyote=this.jumpBuf=this.jumpT=this.camRise=this.camDip=this.footOff=this.squash=0;
    this.camD=this.jetCeiling=null; this.jumpHeld=this.jetting=false;
    this.swimming=this.submerged=this.climbingOut=false;
    this.diveTime=0;
  }
  // Offsets are measured from the habitat wall. Inspect the fully assembled
  // contact meshes too: a panel can overhang an otherwise walkable block.
  enterBase(hab) {
    const world = G.world;
    const from = new THREE.Vector3(), back = new THREE.Vector3();
    let best = null;
    for (const angle of [0, Math.PI/2, -Math.PI/2, Math.PI, Math.PI/4, -Math.PI/4, 3*Math.PI/4, -3*Math.PI/4]) {
      const sx = Math.sin(angle), cz = Math.cos(angle);
      const wall = .5 * Math.min(hab.w/Math.abs(sx), hab.d/Math.abs(cz));
      for (const margin of [6.5, 5.5, 7.5, 4.5, 8.5, 3.5]) {
        const x = near(hab.cx + sx*(wall+margin), this.p.x);
        const z = near(hab.cz + cz*(wall+margin), this.p.z);
        const y = world.floorY(x,z)+1;
        if (y < G.water.level || Math.abs(y-hab.y)>3 || world.get(Math.floor(x),y-1,Math.floor(z))===B.BARRIER ||
            collides(world,x,y,z,HW,HH) || !Number.isFinite(support(world,x,y,z,HW))) continue;
        let room=0;
        for (let step=.5;step<=4;step+=.5) {
          const px=x-sx*step,pz=z-cz*step;
          if (collides(world,px,y,pz,HW,HH) || !Number.isFinite(support(world,px,y,pz,HW))) break;
          room=step;
        }
        from.set(x+.62*cz, y+1.84, z-.62*sx);
        back.set(sx,.12,cz).normalize();
        const dist=sweepCamera(world,from,back,5.2);
        const score=room*2+dist;
        if (!best || score>best.score) best={x,y,z,angle,score};
        if (room===4 && dist>=5.19) break;
      }
      if (best?.score>=13.19) break;
    }
    if (!best) return false;
    this.spawnAt(best.x,best.y,best.z);
    this.yaw=best.angle; this.pitch=-.12;
    return true;
  }

  // Resolve once before the hatch animation. The vehicle may still be
  // parked on the service apron when a later flight returns to the wreck.
  crashSpawn(x,z,prefer) {
    const y=G.world.groundY(x,z)+1.05;
    if(y<(G.water?.level??-Infinity) || collides(G.world,x,y,z,HW,HH) ||
       !Number.isFinite(support(G.world,x,y,z,HW)) || (prefer && !prefer({x,y,z}))){
      const spot=clearSpawnNear(x,z,G.buildings?.get('wreck')?.y??y,prefer);
      if(spot)return spot;
    }
    return {x,y,z};
  }

  respawn() {
    const hab = G.buildings?.get('hab');
    if (!hab || !this.enterBase(hab)) {
      const x=near(SITES.crash.x+2,this.p.x), z=near(SITES.crash.z+12,this.p.z);
      const spot=this.crashSpawn(x,z);
      this.spawnAt(spot.x,spot.y,spot.z);
    }
    this.hp = this.maxHp; this.o2 = this.maxO2; this.dead = false; this.iframes = 2;
    this.lowO2 = false; this.checkResume = 0;
  }

  resumeChapter() {
    this.respawn();
    const n=has('blue_mars')?6:has('ch4')?5:has('ch3')?4:has('ch2')?3:has('ch1')?2:1;
    if(G.noSave) {
      this.vista=new ChapterVista(n);
      if(n>=3) G.buildings.farm?.preset(n);
    }
    // A wide view down the stepped avenue. Keep the normal safe spawn if
    // a generated prop occupies the overlook on a different world size.
    const hab=G.buildings.get('hab');
    if(this.vista && hab && (n===2 || n===3)) this.vista.hoist=cargoDavit(hab);
    let wide=false;
    if (has('blue_mars') && G.noSave) {
      this.spawnAt(124.5,G.world.floorY(124,89)+1,89.5);
      this.yaw=0; this.pitch=-.135;
      wide=true;
    } else if (!hab) { this.yaw=.15; this.pitch=-.16; }
    else {
      const x=near(107.5,this.p.x), z=near(100.5,this.p.z);
      const y=G.world.floorY(x,z)+1;
      if (Math.abs(y-hab.y)<=3 && y>=G.water.level && !collides(G.world,x,y,z,HW,HH)
          && Number.isFinite(support(G.world,x,y,z,HW))) {
        this.spawnAt(x,y,z);
        this.yaw=[.19,-.16,.085,-.22][n-2] ?? 0; this.pitch=n>=4 ? -.22 : -.14;
        wide=true;
      }
    }
    this.bodyYaw=this.yaw+Math.PI;
    this.camMode=wide ? 1 : 0; this.camDist=wide ? 9.5 : 5.2; this.camClose=false; this.hidden=false;
    this.helmetPopped=has('breathable') && !has('first_breath_pending');
    this.maxO2=this.o2=has('o2tank') ? 200 : 100;
    const sin=Math.sin(this.yaw), cos=Math.cos(this.yaw);
    this.dronePos.set(this.p.x-1.1*cos+.3*sin,this.p.y+2.3,this.p.z+1.1*sin+.3*cos);
    this.drone.group.position.copy(this.dronePos);
    this.model.group.position.copy(this.p);
    this.model.group.rotation.y=this.bodyYaw;
    this.updateCamera(0);
  }

  // Called once on resume, after the vehicle, relay positions and any
  // new buildings have been restored. A dying save must still be playable.
  recoverSuit(){
    const hab=G.buildings.list.find(b=>b.type==='hab'&&!b.damaged);
    const base=hab||G.buildings.get('wreck');
    let returned=false;
    if(base){
      // The normal respawn point can be occupied by a rover, building or
      // player placed block. Check headroom and the actual collision floor.
      const cx=base.cx+(hab?0:2),cz=base.cz+(hab?base.d/2+3.5:12);
      const spot=clearSpawnNear(cx,cz,base.y);
      if(spot){
        this.spawnAt(spot.x,spot.y,spot.z);
        this.yaw=Math.atan2(spot.x-base.cx,spot.z-base.cz);
        this.bodyYaw=this.yaw+Math.PI;
        this.pitch=-.12;
        returned=true;
      }
    }
    this.hp=Math.max(this.hp,20);
    this.o2=Math.max(this.o2,35);
    this.iframes=2;
    G.ui.toast(returned?'루미가 구조했습니다. 기지에서 다시 출발하세요.':'비상 산소 공급 중 · R로 로버에 탑승하거나 T로 회수하세요.');
  }
  damage(n, src) {
    if (this.dead || this.iframes > 0 || G.mode !== 'play') return;
    if (has('armor')) n *= 0.75;
    this.hp -= n; this.iframes = 0.35;
    G.post.u.uDamage.value = Math.min(1, G.post.u.uDamage.value + 0.5 + n / 40);
    G.fx.shake = Math.min(1.2, G.fx.shake + n / 40);
    G.audio.play('hurt', { volume: 0.8 });
    if (src) { const dx = wdelta(this.p.x, src.x), dz = wdelta(this.p.z, src.z); const l = Math.hypot(dx, dz) || 1; this.v.x += dx / l * 6; this.v.z += dz / l * 6; this.v.y += 3; }
    if (this.hp <= 0) this.die();
  }
  die() {
    if (this.boarding) foldBoard(this);
    if(G.expedition?.riding) G.expedition.park();
    this.hp = 0; this.dead = true; G.stats.deaths++;
    G.audio.play('death');
    // End a story attempt on suit failure. Keep the last good checkpoint.
    if(G.flight) G.mode='dead';
    G.ui.showDeath();
    if (this.drillLoop) { this.drillLoop.stop(); this.drillLoop = null; }
    if (this.jetLoop) { this.jetLoop.stop(); this.jetLoop = null; }
    if(G.mode!=='dead') setTimeout(() => { this.respawn(); G.ui.hideDeath(); }, 4200);
  }

  survival(dt) {
    this.iframes = Math.max(0, this.iframes - dt);
    const depth = waterDepth(this.p.y, G.water?.level);
    const riding = !!G.expedition?.riding;
    this.swimming = !riding && isSwimming(depth);
    this.submerged = !riding && underWater(depth, this.submerged);
    this.diveTime = this.submerged ? (this.diveTime || 0) + dt : 0;
    this.inLS = riding || (!this.submerged && (G.buildings.lifeSupportAt(this.p.x, this.p.z) ||
      !!G.expedition?.supplies(this.p) || !!G.routeAtlas?.supplies(this.p)));
    this.airSource = suitAir(this.submerged, riding, has('breathable'), this.inLS);
    if (!this.dead && G.mode === 'play') {
      const breathable = this.airSource === 'air';
      // Sky and power are evaluated after the pilot. Wait for the restored
      // time of day and generator load before trusting an oxygen field.
      if(this.checkResume && dt>0 && --this.checkResume===0 && !this.inLS && !breathable &&
          this.o2/STORM_DRAIN+this.hp/SUFFOCATION<5) this.recoverSuit();
      if (this.inLS || breathable) { this.o2 = Math.min(this.maxO2, this.o2 + (breathable ? 30 : 14) * dt); this.hp = Math.min(this.maxHp, this.hp + 2.5 * dt); }
      else this.o2 = Math.max(0, this.o2 - (!this.submerged && G.env.storm > 0.5 ? STORM_DRAIN : 1) * dt);
      if (this.o2 <= 0 && !this.checkResume) { this.hp -= SUFFOCATION * dt; if (this.hp <= 0) this.die(); }
    }
    this.lowO2 = !this.dead && this.o2 < this.maxO2 * 0.25;
    G.post.u.uO2.value = damp(G.post.u.uO2.value, this.lowO2 ? 1 - this.o2 / (this.maxO2 * 0.25) : 0, 3, dt);
    G.post.u.uDamage.value = damp(G.post.u.uDamage.value, 0, 2.5, dt);
    // speed streaks when sprinting hard, jetting or falling fast
    const vmag = this.v.length();
    G.post.u.uSpeed.value = damp(G.post.u.uSpeed.value, this.dead ? 0 : Math.min(1, Math.max(0, (vmag - 6.8) / 8)), 4, dt);
  }

  update(dt) {
    const inp = G.input;
    if (dt<=0) { this.stopDrill(); return; }
    if(this.contactFX)this.contactFX.decal.visible=false;
    this.maxO2 = (has('o2tank') ? 200 : 100) + (has('shard15') ? 30 : 0);
    if(G.expedition?.riding && G.mode==='play'){
      this.contactFX?.chips.update(dt,this.p);
      terrainU.uTgt.value.w=0;
      this.survival(dt);
      return;
    }
    const canAct = G.mode === 'play' && !G.menu && inp.fieldKeys && !this.dead;
    // look
    if (canAct) {
      const s = 0.0022 * G.settings.sens;
      this.yaw -= inp.mouse.dx * s;
      this.pitch -= inp.mouse.dy * s * (G.settings.invertY ? -1 : 1);
      this.pitch = clamp(this.pitch, -1.35, 1.25);
    }
    if (this.boarding && (G.mode !== 'play' || G.buildings.ghost)) foldBoard(this);
    const level = G.water?.level ?? -Infinity;
    const gliding = this.boarding && rideBoard(this, G.world, inp, canAct, dt, level);
    if (gliding) this.region = fieldAt(this.p);
    const res = gliding ? { swim:false } : moveSuit(this, G.world, inp, canAct, dt, level);
    if (res.jumped) { G.audio.play('jump', { volume: 0.5 }); this.squash = -0.12; }
    const swim = res.swim;
    if (res.landed && !swim) {
      const lv = -res.landV;
      if (lv > 6) { G.fx.puff(this.p.x, this.p.y + 0.1, this.p.z, this.dustColor(), 10, 0.6); G.audio.play('land', { volume: Math.min(1, lv / 14) }); }
      if (lv > 3) { this.squash = Math.min(0.32, lv * 0.018); this.camDip = Math.min(0.55, lv * 0.035); }
      if (lv > 12) G.fx.shake = Math.max(G.fx.shake || 0, Math.min(0.6, (lv - 12) * 0.06));
      if (lv > 17) this.damage((lv - 17) * 3.5);
    }
    if (this.p.y < -20) { this.respawn(); }
    this.speed = Math.hypot(this.v.x, this.v.z);
    // footsteps
    if (!swim && this.body.grounded && this.speed > 1) {
      this.stepT += dt * this.speed;
      if (this.stepT > 2.2) {
        this.stepT = 0; G.audio.play('step', { volume: 0.25, pitch: rand(0.85, 1.15) });
        if (G.env.terra < 0.6) G.fx.burst(this.p.x,this.p.y+.035,this.p.z,{
          n:4,speed:.68,life:.36,size:.105,size1:.29,color:this.dustColor(),
          gravity:1.2,drag:1.7,additive:false,alpha:.43,up:true
        });
      }
    }
    this.survival(dt);
    // facing
    const busy = canAct && (inp.mouse.left || inp.mouse.right);
    if (busy) this.aimFace = 0.6; else this.aimFace = Math.max(0, this.aimFace - dt);
    let targetYaw = this.bodyYaw;
    if (this.aimFace > 0 || this.camMode === 2) targetYaw = this.yaw + Math.PI;
    else if (this.speed > 0.5) targetYaw = Math.atan2(this.v.x, this.v.z);
    let dy = targetYaw - this.bodyYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.bodyYaw += dy * (1 - Math.exp(-dt * 16));

    this.updateCamera(dt);
    if (canAct) this.selectHotbar();
    if(canAct && inp.hit('KeyC') && this.drillTier===3 && G.inv.selected()==='drill' && !G.buildings.ghost){
      this.precise=!this.precise;this.stopDrill();
      G.ui.toast(this.precise?'정밀 채굴 · 한 블록':'넓게 채굴 · 3×3');
    }
    this.updateTarget();
    if (canAct) this.actions(dt); else this.stopDrill();
    // Upload new cuttings on the frame that shows the first crack.
    this.contactFX?.chips.update(dt,this.p);

    // model
    const g = this.model.group;
    g.position.copy(this.p); g.rotation.y = this.bodyYaw;
    // feet on the visible smooth surface rather than the block top it rests on
    const ground=G.world.get(Math.floor(this.p.x),Math.floor(this.p.y-.02),Math.floor(this.p.z));
    const sy = this.body.grounded && TERRAIN[ground] ? groundContact(G.world, this.p.x, this.p.y + 0.6, this.p.z) : null;
    if (!TERRAIN[ground] && this.body.grounded) this.footOff=0;
    this.footOff = damp(this.footOff || 0, sy != null ? clamp(sy - this.p.y, -0.55, 0.24) : 0, this.body.grounded ? 12 : 6, dt);
    g.position.y += this.footOff;
    this.shadow.visible=this.body.grounded;
    g.visible = this.camMode !== 2 && !this.hidden && !this.camClose;
    // landing squash / take-off stretch
    this.squash = damp(this.squash || 0, 0, 9, dt);
    g.scale.set(1 + this.squash * 0.45, 1 - this.squash, 1 + this.squash * 0.45);
    const sel = G.inv.selected();
    const held = G.buildings.ghost ? null : sel;
    const carrying = ITEMS[held]?.kind === 'block' || ITEMS[held]?.kind === 'use';
    this.carried?.update(carrying ? held : null);
    this.model.anim(dt, {
      t: G.t, speed: this.boarding ? 0 : this.speed, grounded: this.boarding || this.body.grounded, mining: this.mine.key != null && inp.mouse.left && canAct,
      aiming: sel === 'blaster' && inp.mouse.left && canAct, aimPitch: this.pitch, tool: held, carrying,
      jet: this.jetting, swimming: this.swimming, helmetOff: !!this.helmetPopped && !this.swimming, lamp: G.sky.night > 0.3,
    });
    if (this.boarding) poseBoard(this, G.t);
    if(this.contactFX?.decal.visible){
      const stroke=this.mine.prog*(.048+.021*Math.sin(61*G.t));
      this.model.parts.drill.position.z-=stroke;
      this.model.parts.bit.position.z-=stroke*.55;
    }
    // jet effects
    if (this.jetting) {
      for (const sx of [-0.15, 0.15]) {
        const back = new THREE.Vector3(Math.sin(this.bodyYaw) * -0.42, 0, Math.cos(this.bodyYaw) * -0.42);
        const side = new THREE.Vector3(Math.cos(this.bodyYaw) * sx, 0, -Math.sin(this.bodyYaw) * sx);
        G.particles.emit({ x: this.p.x + back.x + side.x, y: this.p.y + 0.75, z: this.p.z + back.z + side.z, vx: rand(-0.5, 0.5), vy: -7 + rand(-1, 1), vz: rand(-0.5, 0.5), life: 0.35, size: 0.45, size1: 0.1, color: [1.2, 2.4, 3.2], color1: [2.5, 0.8, 0.3], drag: 2 });
      }
      this.jetGlow.visible = true; this.jetGlow.position.set(this.p.x, this.p.y + 0.5, this.p.z);
      if (!this.jetLoop) this.jetLoop = G.audio.loop('jetpack', { volume: 0.5 });
    } else {
      this.jetGlow.visible = false;
      if (this.jetLoop) { this.jetLoop.stop(0.2); this.jetLoop = null; }
    }
    this.updateHeadlamp(dt);
    // drone
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const want = new THREE.Vector3(this.p.x - 1.1*cos + .3*sin,
      this.p.y + 2.3 + Math.sin(G.t * 1.7) * .15, this.p.z + 1.1*sin + .3*cos);
    const task=this.lumiTask;
    const survey=cut(4);
    const alert=survey?lumiDanger(this):this.lowO2 || G.events?.danger;
    if(survey && alert && task?.kind==='guide' && !task.auto){
      // Danger temporarily takes over both the drone and its route marker.
      task.start+=dt;task.until+=dt;
    }
    const helping=task && G.t<task.until && G.mode==='play' && !this.hidden;
    let face=this.yaw+Math.sin(G.t*.7)*.4;
    if(helping){
      const amount=smoothStep(G.t-task.start)*smoothStep(task.until-G.t);
      if(task.kind==='guide'){
        const pin=survey?lumiGuidePin(task):G.rally?.waypoint()||task.target;
        if(pin){
          const dx=wdelta(pin.x,this.p.x),dz=wdelta(pin.z,this.p.z),d=Math.hypot(dx,dz)||1;
          const lead=Math.min(3.45,d*.68);
          const guide=this.p.clone().add(new THREE.Vector3(dx/d*lead+.78*dz/d,2.15,-.78*dx/d+dz/d*lead));
          want.lerp(guide,amount);face=Math.atan2(dx,dz);
        }
      }else if(task.kind==='scan'){
        want.y+=amount*.97;face+=Math.PI*2*smoothStep((G.t-task.start)*.22);
      }else{
        want.y-=amount*.52;want.x-=sin*.76*amount;want.z-=cos*.76*amount;
        face=Math.atan2(this.p.x-want.x,this.p.z-want.z);
      }
    }else this.lumiTask=null;
    this.dronePos.lerp(want, 1 - Math.exp(-dt * (helping?5.2:3.4)));
    // Constrain the follower to the same clear space as the shoulder camera.
    const eye=this.eye,ray=this.dronePos.clone().sub(eye),len=ray.length();
    if(len>.001){
      ray.divideScalar(len);
      const reach=sweepCamera(G.world,eye,ray,len);
      if(reach<len)this.dronePos.copy(eye).addScaledVector(ray,Math.max(0,reach-.13));
    }
    this.drone.group.position.copy(this.dronePos);
    this.drone.group.visible = !this.hidden && this.dronePos.distanceTo(eye)>.58 && this.dronePos.distanceTo(G.camera.position) > (this.camMode===2?.8:2.2);
    this.drone.group.rotation.set(0,face,0);
    this.drone.anim(dt, { t: G.t, talking: helping || G.ui?.talking, alert });
  }

  updateHeadlamp(dt) {
    const { p, lamp, fill } = this, f = this.forward();
    const sky = G.world.skyAt(Math.floor(p.x), Math.floor(p.y + 1.6), Math.floor(p.z)) / 15;
    const night = G.sky.night > .2;
    let beam = 75 * (night ? 1 : clamp((.85 - sky) / .5, 0, 1)), dimRate = 12;
    lamp.position.set(p.x, p.y + 1.85, p.z);
    lamp.target.position.set(p.x + f.x * 10, p.y + 1.6 + f.y * 10, p.z + f.z * 10);

    // Keep full light in caves and while drilling.
    if (night && sky >= .8 && f.y > -.6 && this.mine.key == null) {
      const hab = this.lookBuilding;
      if (hab?.type === 'hab' && hab.build === 1 && !hab.hidden) {
        // Only a direct hit on the rounded shell warrants dimming. The
        // scorched hatch needs more light than the restored ivory paint.
        const dx = wdelta(hab.cx, p.x), dz = wdelta(hab.cz, p.z), dy = hab.y - p.y;
        const range = Math.sqrt(dx*dx + dy*dy + dz*dz) - hab.w * .5;
        if (range < 6.5) {
          const close = (hab.damaged ? 15 : 4) * Math.max(.65, range) ** lamp.decay;
          beam = Math.min(beam, 75 + (close - 75) * smoothStep((6.5-range)/2));
          dimRate = 96; // Catch the sudden change of finish on the first frames after repair.
        }
      } else for (const b of G.buildings.list) {
        // The wide beam can hit greenhouse glass even when the reticle
        // catches grass in front of the sill.
        if (b.type !== 'greenhouse' || b.hidden || b.damaged || b.build < 1) continue;
        if (this.lookBuilding && this.lookBuilding !== b) continue;
        const dx = wdelta(b.cx, p.x), dz = wdelta(b.cz, p.z), dy = b.y + 1.5 - lamp.position.y;
        const w = b.w * .5, d = b.d * .5;
        const range = Math.sqrt(Math.max(0, Math.abs(dx) - w) ** 2 + Math.max(0, Math.abs(dz) - d) ** 2
          + Math.max(0, Math.abs(dy) - 1.5) ** 2);
        if (range >= 10) continue;
        // Project the beam onto the bed, including the ends of the long
        // pane. Fade through the penumbra and when looking down at a tool.
        const along = dx*f.x + dy*f.y + dz*f.z;
        if (along <= 0) continue;
        const x = dx + clamp(f.x*along - dx, .5-w, w-.5);
        const z = dz + clamp(f.z*along - dz, .5-d, d-.5);
        const facing = (x*f.x + dy*f.y + z*f.z) / Math.sqrt(x*x + dy*dy + z*z);
        const edge = Math.cos(lamp.angle), core = Math.cos(lamp.angle * (1 - lamp.penumbra));
        const weight = THREE.MathUtils.smoothstep(facing, edge, core) * smoothStep((10-range)/4) * smoothStep((f.y+.6)/.32);
        // Compensate falloff at the near wall. Keep the beam stronger
        // when the strips are on standby so the pilot can inspect the bed.
        const close = (b.eff > .3 ? 1.05 : 2.3) * Math.max(.65, range) ** lamp.decay;
        beam = Math.min(beam, 75 + (close - 75) * weight);
      }
    }
    // Cut glare promptly on a turn and keep the usual recovery in darkness.
    lamp.intensity = damp(lamp.intensity, beam, night && beam < lamp.intensity ? dimRate : 4, dt);
    fill.intensity = damp(fill.intensity, clamp((.8 - sky) / .5, 0, 1) * 9, 4, dt);
    fill.position.set(p.x, p.y + 2.2, p.z);
  }

  assistDrone(kind,target){
    this.lumiTask={kind,target,start:G.t,until:G.t+(kind==='guide'?16:kind==='scan'?4.5:1.9)};
  }

  dustColor() { const id = G.world.get(Math.floor(this.p.x), Math.floor(this.p.y - 0.5), Math.floor(this.p.z)); const c = blockColor(id); return [c[0] * 0.9, c[1] * 0.8, c[2] * 0.75]; }

  updateCamera(dt) {
    const cam = G.camera;
    if (G.mode === 'cinematic' || G.mode === 'ending') return;
    const inp = G.input;
    if (inp.hit('KeyV') && !G.menu) { this.camRise=0; this.camMode = (this.camMode + 1) % 3; }
    const dist = this.camMode === 0 ? 5.2 : this.camMode === 1 ? 9.5 : 0;
    // The first-person cut parks the boom at the eye, even on a quick V double tap.
    if (this.camMode === 2) this.camDist = this.camD = this.camRise = 0;
    else this.camDist = damp(this.camDist, dist, 8, dt);
    this.pivotY = Math.abs(this.pivotY - this.p.y) > 3 ? this.p.y : damp(this.pivotY, this.p.y, 14, dt);
    this.camDip = damp(this.camDip || 0, 0, 7, dt);
    const pivot = new THREE.Vector3(this.p.x, this.pivotY + 1.62 - this.camDip, this.p.z);
    const f = this.forward();
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const eye = this.eye, up = new THREE.Vector3(0, 1, 0);
    const vertical = right.clone().cross(f);
    const plane = cameraPlane(G.world, cam, f, right);
    const reach = (o, dir, max) => plane.fit(o, dir, sweepCamera(G.world, o, dir, max));
    let pos;
    if (this.camMode === 2 || this.camDist < 0.6) {
      // The smoothed height can remain above a thin canopy after landing.
      const dy = pivot.y + .08 - eye.y;
      const direction = dy < 0 ? up.negate() : up;
      pos = eye.clone().addScaledVector(direction, reach(eye, direction, Math.abs(dy)));
    } else {
      // An offset shoulder can round a low overhang and lose sight of
      // the pilot. Under cover, sweep directly back from helmet height.
      const low = collides(G.world, this.p.x, this.p.y + HH, this.p.z, HW, .6);
      const shoulder = pivot.clone().add(right.clone().multiplyScalar(0.62 * Math.min(1, this.camDist / 5))).add(new THREE.Vector3(0, 0.22, 0));
      const back = f.clone().multiplyScalar(-1);
      const offset = shoulder.clone().sub(pivot);
      const length = offset.length();
      offset.normalize();
      const clear = reach(pivot, offset, length);
      shoulder.copy(pivot).addScaledVector(offset, clear);
      if (low) {
        back.multiplyScalar(this.camDist).add(shoulder).sub(eye).normalize();
        shoulder.copy(eye);
      } else if (clear < length) {
        // Raise a squeezed shoulder just enough to see over the helmet.
        const side = Math.abs(offset.dot(right)) * clear;
        if (side < .45) {
          // The curved world already lowers a distant helmet on screen.
          const bend = curveU.uCurve.value * (this.camDist * vertical.y) ** 2;
          const lift = Math.max(0, .22 - bend) * smoothStep((.45 - side) / .23);
          shoulder.y += reach(shoulder, up, lift);
        }
      }
      let d = reach(shoulder, back, this.camDist), rise = 0;
      if (!low && d < this.camDist * 0.75) {
        // in a pit or against a wall: crane up above the player before pulling in
        const room = reach(shoulder, up, 1.1 + 3.9 * smoothStep((-this.pitch - .45) / .55)) - .1;
        if (room > .8) {
          const above = shoulder.clone().addScaledVector(up, room);
          const d2 = reach(above, back, this.camDist);
          if (d2 > d + .6) {
            const sight = above.addScaledVector(back, d2).sub(eye);
            const length = sight.length();
            if (reach(eye, sight.normalize(), length) >= length) { d = d2; rise = room; }
          }
        }
      }
      // A post can catch just the offset shoulder. At a wall, raising
      // a short boom can put the entire pilot below the frame. Check
      // the direct path from the helmet before giving up the view.
      const shortLift = rise > 0 && d < 2;
      if (!low && (d < this.camDist * .75 || rise > 0) && this.camDist > 2.6) {
        const span = shortLift ? d : this.camDist;
        const minRoom = shortLift || d < .8 ? 1.25 : 2.6;
        const ray = shoulder.clone().addScaledVector(back, span).sub(eye);
        if (shortLift) ray.y += .24;
        const length = ray.length();
        let direct = reach(eye, ray.normalize(), length);
        if (direct < length - .01) {
          // Keep the reticle above the helmet even on steep downhill views.
          const center = back.clone().multiplyScalar(span).addScaledVector(vertical, .72);
          const centerLength = center.length();
          const room = reach(eye, center.normalize(), centerLength);
          if (room > direct + .15) { direct = room; ray.copy(center); }
        }
        if (direct >= minRoom) {
          // Leave a near-plane margin on close, angled views of a wall.
          d = shortLift ? direct - cam.near : direct;
          rise = 0;
          shoulder.copy(eye);
          back.copy(ray);
        }
      }
      this.camRise = damp(this.camRise || 0, rise, rise > (this.camRise || 0) ? 10 : 4, dt);
      this.camRise = low ? 0 : reach(shoulder, up, this.camRise);
      const lift = shoulder.clone().addScaledVector(up, this.camRise);
      if (this.camRise !== rise) d = reach(lift, back, d);
      // Keep the entire return path on a clear line from the helmet. Easing
      // only the length of the shoulder boom can hide the pilot on a ledge.
      const sight = lift.addScaledVector(back, d).sub(eye);
      const distance = sight.length();
      sight.normalize();
      d = reach(eye, sight, distance);
      // Anticipate a post while strafing or turning. Vertical velocity is
      // already handled by the pivot and would put the probe below ground.
      const turn = this.yaw - cam.rotation.y;
      const moving = this.v && Math.hypot(this.v.x, this.v.z) > .05;
      if (dt > 0 && this.camD > .65 && (Math.abs(turn) > .001 || moving)) {
        let room = d;
        const next = sight.clone(), ahead = eye.clone();
        for (const lead of [.08, .16]) {
          if (room <= .65) break;
          next.copy(sight).applyAxisAngle(up, clamp(lead * turn / dt, -.28, .28));
          if (moving) { ahead.x = eye.x + lead * this.v.x; ahead.z = eye.z + lead * this.v.z; }
          const available = reach(ahead, next, room);
          if (available > 0) room = available;
        }
        if (room < this.camD) d = Math.min(d, damp(this.camD, Math.max(.65, room), 15, dt));
      }
      this.camD = this.camD == null || d < this.camD ? d : damp(this.camD, d, 5, dt);
      if (this.camD < distance) this.camD = plane.fit(eye, sight, this.camD);
      pos = eye.clone().addScaledVector(sight, this.camD);
    }
    const sh = G.fx.shake, steady = sh > 0 ? pos.clone() : null;
    if (sh > 0) pos.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(sh * 0.35));
    if (steady) {
      const kick = pos.sub(steady), length = kick.length();
      kick.normalize();
      pos.multiplyScalar(reach(steady, kick, length)).add(steady);
    }
    // A damped endpoint can land between the boom's discrete samples.
    if (collides(G.world,pos.x,pos.y-.12,pos.z,.12,.24) || plane.blocked(pos)) {
      const ray = pos.sub(eye), length = ray.length();
      ray.normalize();
      pos.multiplyScalar(reach(eye, ray, length)).add(eye);
    }
    // A compressed shoulder can put the helmet or drill across the reticle
    // even when the camera is several metres away.
    const offset = pos.clone().sub(eye);
    const margin = this.camClose ? .035 : 0;
    const across = Math.abs(offset.dot(right)), above = offset.dot(vertical);
    const headLift = Math.max(0, (this.footOff || 0) - EYE_HEIGHT * (this.squash || 0));
    const bend = curveU.uCurve.value * (offset.x * offset.x + offset.z * offset.z);
    const extent = -offset.dot(f) * plane.slope;
    const coversAim = across < .28 + .21 * Math.abs(f.y) + margin &&
      above + bend * vertical.y < .25 + .55 * f.y * f.y + margin + headLift;
    this.camClose = this.camMode !== 2 && (pos.distanceTo(pivot) < 1.05 + margin || coversAim ||
      Math.max(across / cam.aspect, Math.abs(above)) > extent);
    cam.position.copy(pos);
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camPos.copy(pos);
  }

  updateTarget() {
    const cam = G.camera; const f = this.forward();
    const eye = this.eye;
    // a craned camera (in pits / against walls) sits high above the suit: cast from the camera itself, further
    const craned = (this.camRise || 0) > 0.3;
    const t0 = craned ? 0 : Math.max(0, eye.clone().sub(cam.position).dot(f) - 0.4);
    // An angled shoulder can look through a foreground post if we skip
    // the near segment. Let it block the drill, never select it behind us.
    const block = id => id !== B.AIR && id !== B.BARRIER && !isLeaf(id);
    const from = cam.position;
    const masked = t0 > 0 && (G.world.raycast(from.x,from.y,from.z,f.x,f.y,f.z,t0,block) ||
      traceStructure(G.world,from,f,t0));
    const o = from.clone().addScaledVector(f,t0);
    const length=REACH+3+(craned?from.distanceTo(eye)+2:0);
    const hit=masked ? null : G.world.raycast(o.x,o.y,o.z,f.x,f.y,f.z,length,block);
    const structure=masked ? null : traceStructure(G.world,o,f,Math.min(hit?.dist??length,9+o.distanceTo(eye)));
    this.target = null; this.lookBuilding = null;
    if (structure) this.lookBuilding=structure.def?structure:null;
    else if (hit) {
      const c = new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      const d = c.distanceTo(eye);
      if (d <= REACH + 0.6) this.target = hit;
    }
    this.aimPoint = hit ? o.clone().add(f.clone().multiplyScalar(hit.dist)) : o.clone().add(f.clone().multiplyScalar(60));
    const selected = G.inv.selected();
    if (selected === 'blaster' && !masked && G.critters?.list.length) {
      const jelly = jellyHit(o, f, hit?.dist ?? 60);
      if (jelly && !shotCover(o, f, jelly.t)) this.aimPoint.copy(o).addScaledVector(f, jelly.t);
    }
    const drill = selected === 'drill';
    const placing = ITEMS[selected]?.kind === 'block';
    const show = this.target && G.mode === 'play' && !G.buildings.ghost && !G.menu && !this.dead;
    const dest = this.placement = show && placing ? this.blockDestination(selected) : null;
    this.outline.visible = !!(show && (drill || dest));
    terrainU.uTgt.value.w = 0;
    if (!this.outline.visible) return;

    // The drill marks solid material. A held block marks the adjoining cell.
    const { nx, ny, nz, id } = this.target;
    const { x, y, z } = dest || this.target;
    if (drill) terrainU.uTgt.value.set(x + .5, y + .5, z + .5, 1);
    const normal = this.face.position.set(nx, ny, nz);
    this.face.visible = normal.lengthSq() > 0;
    if (this.face.visible) this.face.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    normal.multiplyScalar(.505);
    this.outline.position.set(x + .5, y + .5, z + .5);
    const span = drill && this.wideDig ? 3 : 1;
    this.outline.scale.set(nx ? 1 : span, ny ? 1 : span, nz ? 1 : span);
    const blocked = dest ? dest.blocked : BLOCKS[id].hard === Infinity || this.drillTier < (BLOCKS[id].tier || 1);
    this.outline.material.color.setHex(blocked ? 0xff6745 : dest ? 0x7bf4cf : 0xffebbd);
    this.face.material.color.setHex(blocked ? 0xff6745 : dest ? 0x7bf4cf : 0xffc580);
  }

  get drillTier(){return has('drill3')?3:has('drill2')?2:1;}
  get wideDig(){return this.drillTier===3 && !this.precise;}
  stopDrill() {
    if(this.contactFX)this.contactFX.decal.visible=false;
    if (this.drillLoop) { this.drillLoop.stop(0.15); this.drillLoop = null; }
    terrainU.uTgtProg.value = 0; this.mine.key = null; this.mine.prog = 0;
  }

  selectHotbar() {
    const inp = G.input, inv = G.inv;
    for (let i = 0; i < 9; i++) if (inp.hit('Digit' + (i + 1))) inv.sel = i;
    if (inp.mouse.wheel) {
      const step=Math.sign(inp.mouse.wheel);
      for(let i=1;i<=9;i++){
        const slot=(inv.sel+step*i+9)%9;
        if(inv.hotbar[slot]){inv.sel=slot;break;}
      }
    }
  }

  actions(dt) {
    const inp = G.input, inv = G.inv;
    const sel = inv.selected();
    // building ghost takes over the mouse
    if (G.buildings.ghost) { this.stopDrill(); G.buildings.updateGhost(dt, this); return; }
    if (!this.swimming && !this.boarding && G.buildings.farm?.action(this,inp)) {
      this.stopDrill();
      this.face.visible=this.outline.visible=false;
      terrainU.uTgt.value.w=0;
      return;
    }
    // scanner
    if (inp.hit('KeyQ')) G.entities.scan(this.p);
    // interact
    if (inp.hit('KeyF')) { this.interact(); if (G.menu) { this.stopDrill(); return; } }
    // shooting
    this.shootCd -= dt;
    if (sel === 'blaster' && has('blaster')) {
      this.stopDrill();
      if (inp.mouse.left && this.shootCd <= 0) this.shoot();
    } else if (sel === 'drill' && inp.mouse.left && this.target) {
      // mining
      const t = this.target;
      const def = BLOCKS[t.id];
      if (def.hard === Infinity) { this.stopDrill(); }
      else {
        const key = t.x + ',' + t.y + ',' + t.z;
        const metal=this.contactFX&&t.id===B.SCRAP;
        if(metal && this.mine.key===null)this.mine.tick=0;
        if (this.mine.key !== key) { this.mine.key = key; this.mine.prog = 0; this.mine.x = t.x; this.mine.y = t.y; this.mine.z = t.z; }
        const speed = (has('drill3') ? 2.8 : has('drill2') ? 1.7 : 1) * (has('shard10') ? 1.25 : 1);
        // tool tiers: meteorite and crystal need drill Mk II, titanium needs Mk III
        const tierNeed=def.tier||1, tierHave=this.drillTier;
        if (tierHave < tierNeed) {
          this.stopDrill();
          if (!this.tierWarn || G.t - this.tierWarn > 3) { this.tierWarn = G.t;
            const hint=G.rally?(tierNeed===2?'응급 수리 후 획득':'기체 부품 2회 강화'):'E → 장비';
            G.ui.toast(`드릴 Mk.${tierNeed===2?'II':'III'} 필요 · ${hint}`, 'bad'); G.audio.play('ui_error'); }
          return;
        }
        this.mine.prog += dt * speed * (this.region?.drill??1) / Math.max(0.05, def.hard);
        this.mine.tick -= dt;
        const hp = new THREE.Vector3(t.x + 0.5 + t.nx * 0.52, t.y + 0.5 + t.ny * 0.52, t.z + 0.5 + t.nz * 0.52);
        if(metal)this.contactFX.press(t,hp,this.mine.prog,this.mine.tick<=0,this.wideDig);
        if (this.mine.tick <= 0) {
          this.mine.tick = 0.07;
          const c = blockColor(t.id);
          G.particles.emit({ x: hp.x, y: hp.y, z: hp.z, vx: t.nx * 3 + rand(-1.5, 1.5), vy: 2 + rand(0, 2), vz: t.nz * 3 + rand(-1.5, 1.5), life: 0.6, size: 0.18, size1: 0.1, color: c, gravity: 12, additive: false, alpha: 1 });
          if(!metal)G.fx.sparks(hp.x, hp.y, hp.z, [3, 2, 0.8], 2, 4);
          G.audio.play('mine_hit', { volume: 0.35, pitch: 0.8 + Math.random() * 0.4 });
        }
        if (!this.drillLoop) this.drillLoop = G.audio.loop('drill', { volume: 0.35 });
        this.drillLoop.setPitch(0.9 + this.mine.prog * 0.5);
        terrainU.uTgtProg.value = Math.min(1, this.mine.prog);
        if (this.mine.prog >= 1) {
          if (this.wideDig) this.bigDig(t);
          else this.breakBlock(t.x, t.y, t.z, t.id, true);
          this.updateTarget();
          this.mine.key = null; this.mine.prog = 0; terrainU.uTgtProg.value = 0;
        }
      }
    } else this.stopDrill();
    // A press spends at most one item. Switching slots during a hold is free.
    if ((!inp.mouse.leftDown && !inp.mouse.rightDown) || !sel) return;
    const kind = ITEMS[sel]?.kind;
    if (kind === 'use' && inv.count(sel)) this.useItem(sel);
    else if (kind === 'block' && this.target) this.placeBlock(ITEMS[sel].block, sel);
  }

  breakBlock(x, y, z, id, byPlayer, opts) {
    const def = BLOCKS[id];
    const branch = treeAt(G.world,x,z);
    const cut = branch && y >= branch.base-1 && y <= branch.top;
    const wood = cut ? branch.top - Math.max(y,branch.base) + 1 : 0;
    if (byPlayer !== false && G.fate) G.fate.onMine(x, y, z, id);
    if (G.rigid && def && def.hard !== Infinity) { const c = blockColor(id); G.rigid.chunks(near(x + 0.5, this.p.x), y + 0.6, near(z + 0.5, this.p.z), [c[0] * 0.85, c[1] * 0.8, c[2] * 0.78], 2 + (Math.random() < 0.4 ? 1 : 0)); }
    G.world.set(x, y, z, B.AIR, opts);
    if (wood && branch.leaf) {
      const tint = branch.leaf === B.LEAVES2 ? [.17,.46,.32] : [.71,.24,.12];
      for (let i=0;i<15;i++) {
        const a=i*2.4, r=rand(.4,1.8);
        G.particles.emit({x:x+.5+r*Math.cos(a), y:branch.top+rand(-.42,.85), z:z+.5+r*Math.sin(a),
          vx:rand(-.8,.8), vy:rand(-.4,.55), vz:rand(-.8,.8), gravity:4.7, life:rand(.6,1.4),
          color:tint, size:rand(.08,.2), size1:.02, additive:false, alpha:.87});
      }
    }
    // plants on top fall too
    const above = G.world.get(x, y + 1, z);
    if (BLOCKS[above].render === 'cross') G.world.set(x, y + 1, z, B.AIR, opts);
    const bc = blockColor(id);
    G.particles.debrisBurst(x + 0.5, y + 0.5, z + 0.5, bc, 10);
    if (G.debris) G.debris.burst(x + 0.5, y + 0.5, z + 0.5, bc, 6);
    G.fx.puff(x + 0.5, y + 0.6, z + 0.5, [bc[0] * 0.8, bc[1] * 0.8, bc[2] * 0.8], 4, 0.9);
    // mining streak: quick consecutive breaks climb in pitch
    const now = G.t; this.streak = now - (this.lastBreak || -9) < 1.6 ? Math.min(10, (this.streak || 0) + 1) : 0; this.lastBreak = now;
    G.audio.play('block_break', { volume: 0.6, pitch: rand(0.95, 1.05) * (1 + this.streak * 0.045) });
    if (def.light) G.fx.burst(x + 0.5, y + 0.5, z + 0.5, { n: 14, speed: 4, life: 0.8, size: 0.25, size1: 0.02, color: id === B.METEORITE ? [3, 1.2, 0.3] : [1.4, 0.8, 3.2], gravity: 3, up: true });
    if (byPlayer) {
      G.stats.mined++;
      if (wood && id !== B.LOG) G.entities.spawnDrop('log',wood,x+.5,y+1,z+.5);
      if (def.drop) {
        let n = id === B.LOG ? wood || 1 : 1;
        const ore = ['iron_ore', 'ti_ore', 'crystal', 'iridium', 'silica'].includes(def.drop);
        if (ore && Math.random() < 0.25) n = 2;
        // occasional lucky find on top of the normal drop (required amounts never depend on it)
        if (id !== B.LOG && Math.random() < 0.07 + Math.min(0.05, (this.streak || 0) * 0.006)) {
          n += 2; G.audio.play('pickup_rare', { volume: 0.6, pitch: 1.2 });
          G.fx.burst(x + 0.5, y + 0.8, z + 0.5, { n: 22, speed: 5, life: 0.8, size: 0.25, size1: 0.02, color: [3, 2.3, 0.7], gravity: 3, up: true });
          G.ui.toast(`✨ 럭키! ${ITEMS[def.drop] ? ITEMS[def.drop].name : ''} +2`);
        }
        G.entities.spawnDrop(def.drop, n, x + 0.5, y + 0.5, z + 0.5, n > 1 && id !== B.LOG);
      }
      G.quests.event('mine', id);
    }
  }
  bigDig(t) {
    // Keep centre-first drops, events and settling. All nine edits share
    // one light propagation pass, also when the drill crosses a world seam.
    const batch = { noLight: true };
    this.breakBlock(t.x, t.y, t.z, t.id, true, batch);
    const axes = t.nx ? [[0, 1, 0], [0, 0, 1]] : t.ny ? [[1, 0, 0], [0, 0, 1]] : [[1, 0, 0], [0, 1, 0]];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      if (!a && !b) continue;
      const x = t.x + axes[0][0] * a + axes[1][0] * b, y = t.y + axes[0][1] * a + axes[1][1] * b, z = t.z + axes[0][2] * a + axes[1][2] * b;
      const id = G.world.get(x, y, z);
      if (id === B.AIR || BLOCKS[id].hard === Infinity || BLOCKS[id].render === 'none') continue;
      this.breakBlock(x, y, z, id, true, batch);
    }
    G.world.relightArea(t.x - 1, t.z - 1, t.x + 1, t.z + 1);
  }
  blockDestination(item = G.inv.selected()) {
    const t = this.target;
    const x = t.x + t.nx, y = t.y + t.ny, z = t.z + t.nz;
    const cur = G.world.get(x, y, z);
    const p = this.p;
    const blocked = y < 1 || y >= 63 || (cur !== B.AIR && BLOCKS[cur].render !== 'cross') ||
      (Math.abs(wdelta(x + .5, p.x)) < .5 + HW && Math.abs(wdelta(z + .5, p.z)) < .5 + HW &&
        y + 1 > p.y && y < p.y + HH) ||
      collides(G.world, x + .5, y, z + .5, .5, 1) ||
      G.entities.blockOccupied(x, y, z) || !!G.expedition?.intersects(x + .5, z + .5, 1, 1, y, 1);
    const reason = !blocked && repairReserveWarning({ [item]: 1 });
    if (reason) return { x, y, z, blocked: true, reason };
    return { x, y, z, blocked };
  }
  placeBlock(blockId, item) {
    const { x, y, z, blocked, reason } = this.blockDestination(item);
    if (reason) return G.ui.toast(reason, 'warn');
    if (blocked || !G.inv.remove(item, 1)) return;
    G.world.set(x, y, z, blockId);
    this.updateTarget();
    G.stats.placed++;
    G.audio.play('place', { volume: 0.6 });
    G.fx.puff(x + 0.5, y + 0.2, z + 0.5, blockColor(blockId), 4, 0.4);
    G.quests.event('place', blockId);
  }
  useItem(k) {
    // Survival can end the expedition after this frame's click was sampled.
    const oxygen = k === 'o2can';
    if (this.dead || (!oxygen && k !== 'medkit')) return;
    const current = oxygen ? this.o2 : this.hp, max = oxygen ? this.maxO2 : this.maxHp;
    if (current >= max - 1) {
      const label = oxygen ? '산소가' : '체력이';
      return G.ui.toast(label + (current >= max ? ' 이미 가득합니다' : ' 거의 가득합니다'));
    }
    if (!G.inv.remove(k, 1)) return;
    const restored = Math.min(max, current + 60);
    if (oxygen) { this.o2 = restored; this.lowO2 = restored < max * 0.25; }
    else this.hp = restored;
    G.audio.play('heal');
    G.fx.burst(this.p.x, this.p.y + 1, this.p.z, { n: 24, speed: 2, life: 1, size: 0.25, size1: 0.02, color: oxygen ? [0.6, 2, 3] : [3, 0.8, 1], gravity: -2, up: true });
  }
  shoot() {
    const mk2 = has('blaster2');
    this.shootCd = mk2 ? 0.2 : 0.18;
    // Input can switch tools and fire before this frame's model animation.
    this.model.restoreToolPose?.();
    const m = new THREE.Vector3(); this.model.parts.muzzle.getWorldPosition(m);
    // Movement and respawn precede the model update. Carry the restored
    // grip with the suit, including a turn entered on the firing frame.
    const rig = this.model.group;
    if (rig) {
      m.sub(rig.position);
      const turn = this.bodyYaw - rig.rotation.y;
      if (turn && G.input.mouse.dx) m.applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
      m.add(this.p);
      m.y += this.footOff || 0;
    }
    const aim = this.aimPoint.clone();
    // A thin post or the corner of a voxel can lie entirely behind the tip.
    const chest = new THREE.Vector3(this.p.x, this.p.y + 1, this.p.z);
    const barrel = m.clone().sub(chest), cover = shotCover(chest, barrel, 1);
    if (cover) m.copy(chest).addScaledVector(barrel, Math.max(0, cover.dist - .001));
    const forward = this.forward();
    // The interaction ray is short. A lowered barrel aimed at its distant
    // fallback can hit the ground before the point under the reticle.
    const depth = aim.clone().sub(chest).dot(forward);
    if (aim.y < m.y && depth > REACH + 3) {
      const start = aim.clone().addScaledVector(forward, -depth);
      const surface = shotCover(start, forward, depth);
      if (surface) aim.copy(start).addScaledVector(forward, surface.dist);
    }
    const dir = aim.clone().sub(m).normalize();
    const shots = mk2 ? [-0.06, 0, 0.06] : [0];
    // A close wall can put the reticle behind the muzzle. Retract only if
    // that keeps the whole burst on target. A raised camera can see behind
    // the suit itself, in which case fire along the viewing direction.
    const margin = Math.sin(Math.abs(shots[0]));
    if (dir.dot(forward) <= margin) {
      dir.subVectors(aim, chest).normalize();
      if (dir.dot(forward) > margin) m.copy(chest);
      else dir.copy(forward);
    }
    for (const s of shots) {
      const d = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), s);
      G.entities.spawnBolt(m.x, m.y, m.z, d, { dmg: mk2 ? 19 : 12, from: 'player', color: [0.6, 2.6, 3.2] });
    }
    G.fx.burst(m.x, m.y, m.z, { n: 6, speed: 3, life: 0.15, size: 0.35, size1: 0.05, color: [1.5, 3, 3.5] });
    G.fx.flash(m.x, m.y, m.z, 0x5ff3ff, 8, 8, 0.08);
    G.audio.play('laser', { volume: 0.5, pitch: rand(0.95, 1.05) });
    this.pitch += 0.006;
  }
  nearbyWreck(p=this.p) {
    const ship = G.buildings.get('wreck');
    if (!ship || ship.hidden || Math.abs(p.y - ship.y) >= 9) return null;
    const dx = wdelta(SITES.crash.x, p.x), dz = wdelta(SITES.crash.z, p.z);
    return Math.hypot(dx, dz) < 10 ? ship : null;
  }
  interact() {
    const crate = G.entities.crateInReach(this.p);
    if (crate) return G.entities.openCrate(crate);
    const building = this.lookBuilding || this.nearbyWreck();
    if (building) return G.buildings.interact(building);
    if(!G.critters?.tryPet())G.ui.openLumi();
  }
}
export { collides };
