import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Vector3} from 'three';
import {createEscapeEnemies} from '../src/orbit/escape-enemies.js';
import {armRace, intercept, raceTick, targetRock} from '../src/orbit/breakout.mjs';
import {PHYSICS_STEP} from '../src/core/constants.js';
import {initPilot} from '../src/orbit/flight.mjs';
import {initSystems} from '../src/orbit/damage.mjs';
import {flightState, restoreFlight} from '../src/dev/flight-state.js';

const dt=1/60, idle=new Set(), fire=new Set(['KeyK']);
function flight(){
  const g={mission:'escape',state:'run',surveyStarted:true,shipIndex:0,time:0,
    trial:{levels:{salvo:2}},p:new Vector3(),v:new Vector3(),gates:[],movers:[],zoneTargets:[]};
  initPilot(g);
  initSystems(g);
  armRace(g,[250,75,1,1]);
  g.flock=createEscapeEnemies(new Scene(),g);
  g.flock.reset();
  return g;
}

function tick(g,keys=idle){
  g.time+=dt;
  g.flock.step(dt,keys);
  intercept(g,keys,dt);
}

function until(g,condition){
  for(let i=0;i<600&&!condition();i++)tick(g);
  assert.ok(condition(),'flight event did not occur within ten seconds');
}

function enter(g,kind){
  const enemy=g.escapeEnemies.find(m=>m.kind===kind);
  g.p.z=-enemy.from;
  tick(g);
  assert.ok(enemy.active&&enemy.root.visible);
  return enemy;
}

test('escape encounters enter in order and retire even without ammunition',()=>{
  const g=flight();
  g.ammo=0;
  assert.equal(targetRock(g),null);
  let last=0;
  for(const kind of ['dart','sky','mantis','space']){
    const m=enter(g,kind);
    assert.ok(m.from>=last&&m.to>m.from);
    assert.ok(g.escapeEnemies.every(e=>e.active===(e.kind===kind)));
    assert.ok(m.pos.z<g.p.z);
    assert.equal(g.zoneTargets[m.i],m);
    g.escapeTarget=m;
    last=m.to;
    g.p.z=-last;
    tick(g);
    assert.equal(g.escapeTarget,null);
    assert.ok(!m.active&&!m.root.visible&&!m.beam.visible&&!m.destroyed);
  }
});

test('K missiles defeat both bosses once and a retry restores them',()=>{
  for(const kind of ['sky','space']){
    const g=flight(),m=enter(g,kind);
    assert.ok(m.maxHp>1);
    g.ammo=m.maxHp;
    for(let hp=m.maxHp;hp>0;hp--){
      until(g,()=>!g.launchCd&&targetRock(g)===m);
      tick(g,fire);
      assert.equal(g.shots[0].m,m);
      until(g,()=>!g.shots.length);
      assert.equal(m.hp,hp-1);
      assert.equal(g.kills,hp===1?1:0);
    }
    tick(g);
    assert.ok(m.destroyed&&!m.active&&!m.root.visible);
    assert.equal(targetRock(g),null);
    g.flock.hit(m);
    assert.equal(g.kills,1);
    g.flock.reset();
    assert.ok(!m.active&&!m.destroyed&&!m.aim&&!m.warning);
    assert.equal(m.hp,m.maxHp);
    assert.equal(g.zoneTargets.length,g.escapeEnemies.length);
  }
});

test('restoring a warning permits evasion of the same unshielded strike',()=>{
  const g=flight(),m=enter(g,'sky');
  until(g,()=>m.warning>0);
  const saved=flightState(g),aim=m.aim.clone();
  until(g,()=>m.attacks>0);
  assert.ok(g.damage.hull>0);
  assert.equal(g.contactEvent.kind,m.kind);
  g.flock.stop();
  assert.ok(restoreFlight(g,saved));
  assert.ok(m.active&&m.root.visible&&m.warning>0&&!m.beam.visible);
  assert.deepEqual(m.aim,aim);
  assert.equal(m.attacks,0);
  g.p.x=aim.x+2*m.radius;
  until(g,()=>m.attacks>0);
  assert.equal(g.damage.hull,0);
  assert.equal(g.contactEvent,null);
});

test('a replayed guided round keeps the live flyer target and the same result',()=>{
  const g=flight();
  enter(g,'dart');
  const m=targetRock(g);
  assert.equal(m.kind,'dart');
  tick(g,fire);
  const saved=flightState(g);
  until(g,()=>m.destroyed);
  assert.ok(restoreFlight(g,saved));
  assert.equal(g.shots[0].m,m);
  assert.ok(!m.destroyed&&m.root.visible);
  assert.equal(g.kills,0);
  until(g,()=>m.destroyed);
  assert.equal(g.kills,1);
});

const forward=new Vector3(0,0,-1), primary=new Set(['KeyJ']);
test('four escape ticks preserve targeting and draw the final volley only once',()=>{
  const full=flight(),batched=flight();
  for(const g of [full,batched]){
    Object.assign(g,{route:1,rocks:[],next:0,sling:0,hit:0,flash:0,steer:0,fuel:1});
    const boss=enter(g,'space');
    until(g,()=>boss.warning>.8);
    g.attitude.setFromUnitVectors(forward,boss.core.clone().sub(g.p).normalize());
  }
  const boss=batched.escapeEnemies.find(m=>m.active);
  const pose=boss.root.children[0].instanceMatrix;
  const path=boss.root.parent.children.find(o=>o.isLineSegments&&o.visible).geometry.attributes.position;
  const before=[pose.version,path.version];
  for(let i=0;i<4;i++){
    raceTick(full,primary,PHYSICS_STEP);
    raceTick(batched,primary,PHYSICS_STEP,i===3);
    assert.deepEqual(flightState(batched),flightState(full));
  }
  assert.equal(batched.gun.target,boss);
  assert.deepEqual([pose.version,path.version],before.map(n=>n+1));
  const reference=full.escapeEnemies.find(m=>m.active);
  assert.deepEqual(pose.array,reference.root.children[0].instanceMatrix.array);
  const lines=reference.root.parent.children.find(o=>o.isLineSegments&&o.visible);
  assert.deepEqual(path.array,lines.geometry.attributes.position.array);
});

function aimAndFire(g,enemy){
  const aim=enemy.weak&&enemy.core?enemy.core:enemy.pos;
  g.attitude.setFromUnitVectors(forward,aim.clone().sub(g.p).normalize());
  tick(g,primary);
}

for(const [digit,mode] of [['Digit1','pulse'],['Digit3','laser']]){
  test(mode+' clears the opening dart formation and another wave arrives while stationary',()=>{
    const g=flight(), missiles=g.ammo;
    g.p.z=-260;
    tick(g,new Set([digit]));
    assert.equal(g.gun.mode,mode);
    const first=g.escapeEnemies.filter(m=>m.active&&m.kind==='dart');
    assert.ok(first.length>=2);
    let fired=false;
    for(let frame=0;frame<360&&g.kills<first.length;frame++){
      const m=first.find(e=>e.active&&!e.destroyed);
      assert.ok(m,'a flyer retired before the formation was defeated');
      aimAndFire(g,m);
      fired ||= mode==='pulse'?g.gun.bolts.length>0:g.gun.ray>0;
    }
    assert.ok(fired);
    assert.equal(g.kills,first.length);
    assert.ok(first.every(m=>m.destroyed&&!m.active));
    assert.ok(g.gun.reward>0);
    assert.equal(g.ammo,missiles);
    const saved=flightState(g);
    function reinforcement(){
      for(let frame=1;frame<=180;frame++){
        tick(g);
        const next=g.escapeEnemies.filter(m=>m.active&&!m.destroyed);
        if(!next.length)continue;
        assert.equal(next.length,3);
        assert.ok(next.every(m=>m.kind==='bell'));
        assert.equal(g.p.z,-260);
        return {frame,wave:next.map(m=>[m.i,m.kind,m.hp])};
      }
      assert.fail('no replacement formation within three seconds');
    }
    const wave=reinforcement();
    assert.ok(restoreFlight(g,saved));
    assert.ok(g.gun.reward>0);
    assert.deepEqual(reinforcement(),wave);
    until(g,()=>g.gun.reward===0);
  });
}

test('J breaks the sky boss windup and replay repeats the interruption',()=>{
  const g=flight();
  g.p.z=-1640;
  tick(g);
  const m=g.escapeEnemies.find(e=>e.kind==='sky'&&e.active);
  assert.ok(m);
  until(g,()=>m.warning>0&&m.weak);
  const shield=m.guard, saved=flightState(g);
  assert.ok(shield>=3&&shield<=4);
  function interrupt(){
    for(let frame=1;frame<=180;frame++){
      aimAndFire(g,m);
      assert.equal(m.attacks,0,'the boss fired before the interruption');
      if(!(g.gun.interrupt>0))continue;
      assert.ok(m.stagger>0);
      assert.ok(m.active&&!m.destroyed);
      assert.equal(g.damage.hull,0);
      return {frame,hp:m.hp,stagger:m.stagger,interrupt:g.gun.interrupt};
    }
    assert.fail('J did not interrupt the attack');
  }
  const result=interrupt();
  assert.ok(restoreFlight(g,saved));
  assert.equal(m.guard,shield);
  assert.ok(m.warning>0&&m.weak);
  assert.deepEqual(interrupt(),result);
});

test('slower three-ship schools limit fire to two flanks and retire cleanly',()=>{
  const g=flight();
  for (const [base,kind] of [['dart','bell'],['mantis','ray']]) {
    const opener=enter(g,base);
    assert.ok(opener.windup>=1.39);
    const wing=g.escapeEnemies.filter(e=>e.kind===kind);
    until(g,()=>wing.some(e=>e.active));
    assert.equal(wing.filter(e=>e.active).length,3);
    until(g,()=>wing.filter(e=>e.attacks>0).length===2);
    assert.equal(wing.find(e=>e.side===2).warning,0);
    assert.equal(wing.find(e=>e.side===2).attacks,0);
    g.p.z=-opener.to;
    tick(g);
    assert.ok(wing.every(e=>!e.active&&!e.root.visible));
  }
});
