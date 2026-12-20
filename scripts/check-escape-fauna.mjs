import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Vector3} from 'three';
import {createEscapeEnemies} from '../src/orbit/escape-enemies.js';
import {armRace, intercept, targetRock} from '../src/orbit/breakout.mjs';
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
  g.flock.step(dt);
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
