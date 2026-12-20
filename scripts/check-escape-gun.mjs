import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Vector3} from 'three';
import {createEscapeEnemies} from '../src/orbit/escape-enemies.js';
import {gunStats} from '../src/orbit/escape-gun.js';
import {armRace, intercept, targetRock} from '../src/orbit/breakout.mjs';
import {initPilot} from '../src/orbit/flight.mjs';
import {initSystems} from '../src/orbit/damage.mjs';
import {flightState, restoreFlight} from '../src/dev/flight-state.js';

const dt=1/60, idle=new Set(), fire=new Set(['KeyJ']);
function flight(level=2){
  const g={mission:'escape',state:'run',surveyStarted:true,shipIndex:0,time:0,
    trial:{levels:{salvo:level}},p:new Vector3(),v:new Vector3(),gates:[],movers:[],zoneTargets:[]};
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

function until(g,keys,condition,label){
  for(let i=0;i<900&&!condition();i++)tick(g,keys);
  assert.ok(condition(),label);
}

// Copy vector components so mutation of a live bolt cannot mask a replay error.
function readGun({gun}){
  return {mode:gun.mode,scatter:gun.ammo.scatter,laser:gun.ammo.laser,
    heat:gun.heat,locked:gun.locked,
    bolts:gun.bolts.map(({p,v,life})=>({p:p.toArray(),v:v.toArray(),life}))};
}

test('gun loadout scales with each salvo level, including the stock ship',()=>{
  assert.deepEqual(gunStats(),gunStats(0));
  for(const level of [0,1,2]){
    const stats=gunStats(level);
    assert.equal(stats.scatter,6+level*4);
    assert.equal(stats.laser,3+level*2);
    assert.equal(stats.power,1+level*.15);
    const {gun}=flight(level);
    assert.equal(gun.ammo.scatter,stats.scatter);
    assert.equal(gun.ammo.laser,stats.laser);
    assert.equal(gun.mode,'pulse');
  }
});

test('digit selection and one R cycle per press work before the first encounter',()=>{
  const g=flight();
  for(const [key,mode] of [['Digit3','laser'],['Digit2','scatter'],['Digit1','pulse']]){
    tick(g,new Set([key]));
    assert.equal(g.gun.mode,mode);
    tick(g);
  }
  const cycle=new Set(['KeyR']);
  for(const mode of ['scatter','laser','pulse']){
    for(let i=0;i<8;i++)tick(g,cycle);
    assert.equal(g.gun.mode,mode);
    tick(g);
  }
});

test('held J emits multiple pulses, locks on overheat and resumes after cooling',()=>{
  const g=flight(0), rounds=readGun(g);
  assert.equal(g.ammo,0);
  assert.equal(targetRock(g),null);
  until(g,fire,()=>g.gun.bolts.length>=2,'pulse cannon did not repeat');
  assert.ok(g.gun.heat>0);
  until(g,fire,()=>g.gun.locked,'continuous fire did not overheat');
  const hot=readGun(g), saved=flightState(g);
  assert.ok(hot.heat>0);
  tick(g,fire);
  assert.ok(g.gun.locked);
  assert.ok(g.gun.bolts.length<=hot.bolts.length);
  until(g,idle,()=>!g.gun.locked&&!g.gun.bolts.length,'cannon did not cool down');
  assert.ok(g.gun.heat<hot.heat);
  until(g,fire,()=>g.gun.bolts.length>0,'pulse fire did not resume');
  assert.equal(g.gun.ammo.scatter,rounds.scatter);
  assert.equal(g.gun.ammo.laser,rounds.laser);
  assert.ok(restoreFlight(g,saved));
  assert.deepEqual(readGun(g),hot);
});

test('scatter and laser each consume their own magazine, independently of K missiles',()=>{
  const g=flight(), missiles=g.ammo, original=readGun(g);
  for(const [key,mode] of [['Digit2','scatter'],['Digit3','laser']]){
    tick(g,new Set([key]));
    assert.equal(g.gun.mode,mode);
    until(g,fire,()=>g.gun.ammo[mode]<original[mode],mode+' did not fire');
    assert.equal(g.gun.ammo[mode],original[mode]-1);
    assert.equal(g.ammo,missiles);
    assert.equal(g.shots.length,0);
    if(mode==='scatter')assert.equal(g.gun.ammo.laser,original.laser);
    tick(g);
  }
  g.p.z=-g.escapeEnemies.find(m=>m.kind==='dart').from;
  until(g,idle,()=>targetRock(g)!==null,'no first wave missile target');
  tick(g,new Set(['KeyK']));
  assert.equal(g.ammo,missiles-1);
  assert.equal(g.gun.ammo.scatter,original.scatter-1);
  assert.equal(g.gun.ammo.laser,original.laser-1);
});

test('replay restores weapon selection, ammunition and the next frame of flying projectiles',()=>{
  const g=flight();
  tick(g,new Set(['Digit2']));
  until(g,fire,()=>g.gun.bolts.length>0,'scatter produced no projectiles');
  const live=readGun(g), saved=flightState(g);
  assert.equal(live.mode,'scatter');
  tick(g);
  const moved=readGun(g);
  assert.notDeepEqual(moved.bolts,live.bolts);
  g.flock.reset();
  assert.equal(g.gun.bolts.length,0);
  assert.equal(g.gun.mode,'pulse');
  assert.ok(restoreFlight(g,saved));
  assert.deepEqual(readGun(g),live);
  tick(g);
  assert.deepEqual(readGun(g),moved);
});
